//
// apple_health.js — Integração Apple Saúde (HealthKit) da Clínica Soul.
//
// Endpoint autenticado para receber RESUMOS DIÁRIOS DE PASSOS de um app iOS
// FUTURO. O paciente é identificado pela SESSÃO autenticada (token PocketBase
// no header Authorization) — nunca credenciais administrativas no navegador ou
// no app iOS.
//
//   POST /backend/v1/health/apple/steps
//     corpo: { date: "AAAA-MM-DD", steps: 8421 }
//            (compat: { name: "passos", value: 8421 } também aceito)
//     → 200 { ok, mode: "created"|"updated", record_id, steps, date,
//             last_sync, source: "apple_health" }
//     → 401 UNAUTHENTICATED (sem sessão válida)
//     → 400 payload inválido (mensagem em pt-BR)
//
// Regras:
//   - Upsert por (usuário, dia): o MESMO dia sincronizado de novo ATUALIZA o
//     registro existente em health_metrics (category "passos"), nunca duplica.
//   - zero passos É dado: steps 0 grava numeric_value 0 — diferencia
//     "zero passos" de "sem registro" (dia nunca sincronizado).
//   - Grava a data da última sincronização bem-sucedida no user_preferences
//     do usuário (apple_health_last_sync, "AAAA-MM-DD HH:MM" local).
//   - "Conexão" permanece DESATIVADA: não existe integração real com o app iOS
//     ainda; o campo apple_health_connected continua false.
//
// JSVM (obrigatório): routerAdd('MÉTODO', '/caminho') em DOIS argumentos
// separados; helpers INLINE dentro do callback (declarações top-level do
// arquivo não são visíveis no pool de VM do callback).
//

routerAdd(
  'POST',
  '/backend/v1/health/apple/steps',
  (e) => {
    // ---------- helpers INLINE ----------
    const pad2 = (n) => String(n).padStart(2, '0')

    // "AAAA-MM-DD" local do momento (o app grava date_time como horário local).
    const localToday = () => {
      const n = new Date()
      return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate())
    }

    // "AAAA-MM-DD HH:MM" local (mesmo formato usado no app para date_time).
    const localNowDateTime = () => {
      const n = new Date()
      return localToday() + ' ' + pad2(n.getHours()) + ':' + pad2(n.getMinutes())
    }

    const isDateStr = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())

    // ---------- autenticação ----------
    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, {
        error:
          'Autenticação obrigatória — envie o token PocketBase do usuário no header Authorization.',
        code: 'UNAUTHENTICATED',
      })
    }

    // ---------- payload ----------
    const body = e.requestInfo().body || {}

    // Formato principal: { date, steps } ; compat: { name, value }.
    let stepsRaw = body.steps
    if (stepsRaw === undefined || stepsRaw === null) stepsRaw = body.value
    const compatName = String(body.name || '').toLowerCase()
    if (stepsRaw === undefined || stepsRaw === null) {
      return e.json(400, {
        error: 'Corpo obrigatório: { date: "AAAA-MM-DD", steps: número de passos do dia }.',
        code: 'MISSING_FIELDS',
      })
    }
    if (
      typeof stepsRaw !== 'number' ||
      !isFinite(stepsRaw) ||
      stepsRaw < 0 ||
      Math.floor(stepsRaw) !== stepsRaw
    ) {
      return e.json(400, {
        error:
          'Passos inválidos: envie um número inteiro maior ou igual a 0 (zero passos é um valor válido).',
        code: 'INVALID_STEPS',
      })
    }
    if (compatName && compatName !== 'passos' && compatName !== 'steps') {
      return e.json(400, {
        error:
          'Resumo não suportado: este endpoint aceita apenas o resumo diário de passos (name "passos").',
        code: 'UNSUPPORTED_METRIC',
      })
    }

    // Dia: enviado pelo app iOS ou, na ausência, o dia local de hoje.
    let day = typeof body.date === 'string' ? body.date.trim() : ''
    if (!day) day = localToday()
    if (!isDateStr(day)) {
      return e.json(400, {
        error: 'Data inválida: use o formato "AAAA-MM-DD" (ex.: "2026-12-02").',
        code: 'INVALID_DATE',
      })
    }
    // Sanidade: data real no calendário.
    const probe = new Date(day + 'T00:00:00')
    if (
      isNaN(probe.getTime()) ||
      pad2(probe.getDate()) !== day.slice(8, 10) ||
      pad2(probe.getMonth() + 1) !== day.slice(5, 7)
    ) {
      return e.json(400, {
        error: 'Data inexistente no calendário: verifique dia e mês enviados.',
        code: 'INVALID_DATE',
      })
    }
    if (day > localToday()) {
      return e.json(400, {
        error: 'Data futura: não é possível sincronizar resumos de dias que ainda não terminaram.',
        code: 'FUTURE_DATE',
      })
    }

    const steps = Math.floor(stepsRaw)

    // ---------- upsert por (usuário, dia) ----------
    let existing = null
    try {
      const found = $app.findRecordsByFilter(
        'health_metrics',
        'user = {:u} && category = {:c} && date_time >= {:start} && date_time <= {:end}',
        '-created',
        1,
        0,
        { u: auth.id, c: 'passos', start: day + ' 00:00', end: day + ' 23:59' },
      )
      if (found && found.length > 0) existing = found[0]
    } catch (findErr) {
      return e.json(500, {
        error: 'Erro ao procurar o registro do dia: ' + findErr.message,
        code: 'LOOKUP_FAILED',
      })
    }

    let recordId = ''
    let mode = 'created'
    try {
      if (existing) {
        existing.set('numeric_value', steps)
        existing.set('unit', 'passos')
        existing.set('text_value', '')
        existing.set('notes', 'Resumo diário de passos (Apple Saúde / HealthKit)')
        $app.save(existing)
        recordId = existing.id
        mode = 'updated'
      } else {
        // JSVM: o construtor Record exige o OBJETO Collection (não o nome em
        // string — com string o save panica e vira HTTP 500 genérico).
        const rec = new Record($app.findCollectionByNameOrId('health_metrics'))
        rec.set('user', auth.id)
        rec.set('category', 'passos')
        rec.set(
          'date_time',
          day + ' ' + pad2(new Date().getHours()) + ':' + pad2(new Date().getMinutes()),
        )
        rec.set('numeric_value', steps)
        rec.set('unit', 'passos')
        rec.set('text_value', '')
        rec.set('notes', 'Resumo diário de passos (Apple Saúde / HealthKit)')
        $app.save(rec)
        recordId = rec.id
        mode = 'created'
      }
    } catch (saveErr) {
      return e.json(500, {
        error: 'Erro ao gravar o resumo de passos: ' + saveErr.message,
        code: 'SAVE_FAILED',
      })
    }

    // ---------- last_sync no user_preferences ----------
    const lastSync = localNowDateTime()
    try {
      let prefs = null
      const foundPrefs = $app.findRecordsByFilter(
        'user_preferences',
        'user = {:u}',
        '-created',
        1,
        0,
        { u: auth.id },
      )
      if (foundPrefs && foundPrefs.length > 0) prefs = foundPrefs[0]
      if (prefs) {
        prefs.set('apple_health_last_sync', lastSync)
        $app.save(prefs)
      } else {
        // JSVM: idem — objeto Collection, nunca o nome em string.
        const rec = new Record($app.findCollectionByNameOrId('user_preferences'))
        rec.set('user', auth.id)
        rec.set('apple_health_last_sync', lastSync)
        $app.save(rec)
      }
    } catch (prefErr) {
      // A gravação do resumo já aconteceu; loga e segue (last_sync pode ser
      // recuperado na próxima sincronização).
      console.log(
        'apple_health: falha ao gravar apple_health_last_sync para ' +
          auth.id +
          ': ' +
          prefErr.message,
      )
    }

    console.log(
      'apple_health: ' +
        auth.id +
        ' — ' +
        mode +
        ' resumo de passos de ' +
        day +
        ' = ' +
        steps +
        ' (last_sync ' +
        lastSync +
        ')',
    )

    return e.json(200, {
      ok: true,
      mode: mode,
      record_id: recordId,
      date: day,
      steps: steps,
      unit: 'passos',
      last_sync: lastSync,
      source: 'apple_health',
      connected: false,
    })
  },
  $apis.requireAuth(),
)
