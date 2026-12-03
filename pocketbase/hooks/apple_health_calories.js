//
// apple_health_calories.js — Calorias ativas do Apple Saúde (HealthKit) da Clínica Soul.
//
// Mesmo padrão do endpoint de passos (apple_health.js), para o resumo diário de
// CALORIAS ATIVAS (categoria "calorias", unidade kcal) de um app iOS FUTURO.
// O paciente é identificado pela SESSÃO autenticada (token PocketBase no header
// Authorization) — nunca credenciais administrativas no navegador ou no app iOS.
//
//   POST /backend/v1/health/apple/active-calories
//     corpo: { date: "AAAA-MM-DD", calories: 512 }
//            (compat: { name: "calorias", value: 512 } também aceito)
//     → 200 { ok, mode: "created"|"updated", record_id, calories, unit, date,
//             last_sync, source: "apple_health" }
//     → 401 UNAUTHENTICATED (sem sessão válida)
//     → 400 payload inválido (mensagem em pt-BR)
//
// Regras:
//   - Upsert por (usuário, dia): o MESMO dia sincronizado de novo ATUALIZA o
//     registro existente em health_metrics (category "calorias"), nunca duplica.
//   - zero kcal É dado: grava numeric_value 0 — diferencia "zero" de "sem registro".
//   - Grava a data da última sincronização no user_preferences
//     (apple_health_last_sync, "AAAA-MM-DD HH:MM" local), campo compartilhado com passos.
//   - "Conexão" permanece DESATIVADA (apple_health_connected continua false).
//
// JSVM (obrigatório): routerAdd('MÉTODO', '/caminho') em DOIS argumentos
// separados; helpers INLINE dentro do callback.
//

routerAdd(
  'POST',
  '/backend/v1/health/apple/active-calories',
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

    // Formato principal: { date, calories } ; compat: { name, value }.
    let kcalRaw = body.calories
    if (kcalRaw === undefined || kcalRaw === null) kcalRaw = body.value
    const compatName = String(body.name || '').toLowerCase()
    if (kcalRaw === undefined || kcalRaw === null) {
      return e.json(400, {
        error:
          'Corpo obrigatório: { date: "AAAA-MM-DD", calories: calorias ativas do dia em kcal }.',
        code: 'MISSING_FIELDS',
      })
    }
    if (typeof kcalRaw !== 'number' || !isFinite(kcalRaw) || kcalRaw < 0) {
      return e.json(400, {
        error:
          'Calorias inválidas: envie um número maior ou igual a 0 (zero kcal é um valor válido).',
        code: 'INVALID_CALORIES',
      })
    }
    if (compatName && compatName !== 'calorias' && compatName !== 'calories') {
      return e.json(400, {
        error:
          'Resumo não suportado: este endpoint aceita apenas o resumo diário de calorias ativas (name "calorias").',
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

    const kcal = Math.round(kcalRaw)

    // ---------- upsert por (usuário, dia) ----------
    let existing = null
    try {
      const found = $app.findRecordsByFilter(
        'health_metrics',
        'user = {:u} && category = {:c} && date_time >= {:start} && date_time <= {:end}',
        '-created',
        1,
        0,
        { u: auth.id, c: 'calorias', start: day + ' 00:00', end: day + ' 23:59' },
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
        existing.set('numeric_value', kcal)
        existing.set('unit', 'kcal')
        existing.set('text_value', '')
        existing.set('notes', 'Calorias ativas do dia (Apple Saúde / HealthKit)')
        $app.save(existing)
        recordId = existing.id
        mode = 'updated'
      } else {
        // JSVM: o construtor Record exige o OBJETO Collection (não o nome em string).
        const rec = new Record($app.findCollectionByNameOrId('health_metrics'))
        rec.set('user', auth.id)
        rec.set('category', 'calorias')
        rec.set(
          'date_time',
          day + ' ' + pad2(new Date().getHours()) + ':' + pad2(new Date().getMinutes()),
        )
        rec.set('numeric_value', kcal)
        rec.set('unit', 'kcal')
        rec.set('text_value', '')
        rec.set('notes', 'Calorias ativas do dia (Apple Saúde / HealthKit)')
        $app.save(rec)
        recordId = rec.id
        mode = 'created'
      }
    } catch (saveErr) {
      return e.json(500, {
        error: 'Erro ao gravar o resumo de calorias: ' + saveErr.message,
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
        const rec = new Record($app.findCollectionByNameOrId('user_preferences'))
        rec.set('user', auth.id)
        rec.set('apple_health_last_sync', lastSync)
        $app.save(rec)
      }
    } catch (prefErr) {
      // A gravação do resumo já aconteceu; loga e segue.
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
        ' calorias ativas de ' +
        day +
        ' = ' +
        kcal +
        ' kcal (last_sync ' +
        lastSync +
        ')',
    )

    return e.json(200, {
      ok: true,
      mode: mode,
      record_id: recordId,
      date: day,
      calories: kcal,
      unit: 'kcal',
      last_sync: lastSync,
      source: 'apple_health',
      connected: false,
    })
  },
  $apis.requireAuth(),
)
