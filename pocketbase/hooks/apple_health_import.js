//
// apple_health_import.js — Importação do export.xml do Apple Saúde (HealthKit).
//
// Chamado pelo FRONTEND (src/services/appleHealthImport.ts), que lê o XML em
// streaming no navegador, agrega cada <Record> por (categoria, dia) e envia
// resumos diários em lotes:
//
//   POST /backend/v1/health/apple/import
//     corpo: { entries: [ { category, date: "AAAA-MM-DD", value, unit, samples } ] }
//     → 200 { ok, created, updated, per_category: {cat: n}, skipped: {cat: n},
//             last_sync, source: "apple_health_import" }
//     → 401 UNAUTHENTICATED
//     → 400 payload inválido / categoria desconhecida / data inválida
//
// Regras:
//   - Upsert por (usuário, categoria, dia): MESMA regra dos endpoints de
//     passos/calorias (apple_health.js) — reenviar o mesmo dia ATUALIZA o
//     registro existente em health_metrics, nunca duplica.
//   - Métricas de SOMA (passos, calorias, distância): o lote enviado pelo
//     cliente já contém o total do dia; upsert substitui o valor.
//   - Métricas de MÉDIA (peso, FC, HRV, SpO2...): o cliente já agrega por
//     média; upsert substitui o valor do dia.
//   - zero É dado (diferencia "zero no dia" de "dia nunca sincronizado").
//   - Grava apple_health_last_sync no user_preferences do usuário.
//   - Aceita também token HMAC do app institucional (mesma sessão PB) e token
//     PB normal via header Authorization (requireAuth cuida disso).
//
// JSVM (obrigatório): routerAdd('MÉTODO', '/caminho') em DOIS argumentos;
// helpers INLINE dentro do callback; Record exige OBJETO Collection.
//

routerAdd(
  'POST',
  '/backend/v1/health/apple/import',
  (e) => {
    // ---------- helpers INLINE ----------
    const pad2 = (n) => String(n).padStart(2, '0')
    const localToday = () => {
      const n = new Date()
      return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate())
    }
    const localNowDateTime = () => {
      const n = new Date()
      return localToday() + ' ' + pad2(n.getHours()) + ':' + pad2(n.getMinutes())
    }
    const isDateStr = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())
    const isRealCalendarDate = (day) => {
      const probe = new Date(day + 'T00:00:00')
      return (
        !isNaN(probe.getTime()) &&
        pad2(probe.getDate()) === day.slice(8, 10) &&
        pad2(probe.getMonth() + 1) === day.slice(5, 7)
      )
    }
    // cat → { unit, aggregate } — aggregate 'sum' (totais diários) ou 'avg'.
    const CATEGORIES = {
      passos: { unit: 'passos', aggregate: 'sum' },
      calorias: { unit: 'kcal', aggregate: 'sum' },
      distancia: { unit: 'km', aggregate: 'sum' },
      peso: { unit: 'kg', aggregate: 'avg' },
      fc: { unit: 'bpm', aggregate: 'avg' },
      fc_repouso: { unit: 'bpm', aggregate: 'avg' },
      freq_respiratoria: { unit: 'irpm', aggregate: 'avg' },
      vo2max: { unit: 'ml/kg/min', aggregate: 'avg' },
      temperatura: { unit: '°C', aggregate: 'avg' },
      saturacao: { unit: '%', aggregate: 'avg' },
      hrv: { unit: 'ms', aggregate: 'avg' },
      // Categorias extras do CSV do Garmin Connect (mesmo endpoint/upsert):
      // estresse, body battery e sono vêm como MÉDIA do dia; minutos de
      // atividade (intensos/moderados/vigorosos) SOMAM no dia (atividade).
      estresse: { unit: 'pts', aggregate: 'avg' },
      body_battery: { unit: 'pts', aggregate: 'avg' },
      sleep_score: { unit: 'score', aggregate: 'avg' },
      sono_horas: { unit: 'h', aggregate: 'avg' },
      atividade: { unit: 'min', aggregate: 'sum' },
    }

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
    const entries = body.entries
    if (!Array.isArray(entries) || entries.length === 0) {
      return e.json(400, {
        error:
          'Corpo obrigatório: { entries: [ { category, date, value, unit, samples } ] } — nenhum registro recebido.',
        code: 'MISSING_FIELDS',
      })
    }
    if (entries.length > 500) {
      return e.json(400, {
        error: 'Lote muito grande: envie no máximo 500 registros por requisição.',
        code: 'BATCH_TOO_LARGE',
      })
    }

    const categories = CATEGORIES
    const perCategory = {}
    const skipped = {}
    let created = 0
    let updated = 0
    let pending = 0

    // Agrupa as entradas válidas por categoria (uma busca por categoria/dia
    // seria O(n) no banco; agrupar reduz a consultas por categoria-dia).
    const byDay = {} // key: category|day -> entry
    // exam_import do lote (rastreabilidade): o frontend envia import_id.
    const importId = String(body.import_id || '')
    let importRec = null
    if (importId) {
      try {
        importRec = $app.findRecordById('exam_imports', importId)
        if (String(importRec.get('user') || '') !== auth.id) importRec = null
      } catch (_) {
        importRec = null
      }
    }
    for (let i = 0; i < entries.length; i++) {
      const raw = entries[i] || {}
      const category = String(raw.category || '').trim()
      const day = String(raw.date || '').trim()
      const value = Number(raw.value)

      // SEM DATA: o importador (ex.: resumo mensal do Garmin) traz o valor mas
      // não o dia — grava como pendência de direcionamento em /sources em vez
      // de descartar (o painel Sources mostra o card "X valores precisam de
      // direcionamento" e o usuário escolhe a categoria de destino).
      if (category && categories[category] && !day) {
        try {
          const bio = new Record($app.findCollectionByNameOrId('profile_biomarkers'))
          bio.set('user', auth.id)
          bio.set('name', String(raw.name || category))
          if (importRec) bio.set('source_exam', importRec.get('exam'))
          bio.set('value', isFinite(value) ? value : null)
          bio.set('unit', String(raw.unit || categories[category].unit || ''))
          bio.set('evidence', String(raw.label || raw.evidence || category))
          bio.set('validation_status', 'pending')
          bio.set('status', 'otimo')
          bio.set(
            'notes',
            'Valor sem data vindo de importação (' +
              (body.source === 'garmin_csv' ? 'Garmin Connect (CSV)' : 'Apple Saúde') +
              ') — aguarda direcionamento em Fontes',
          )
          $app.save(bio)
          pending++
        } catch (pendErr) {
          console.log(
            'apple_health_import: falha ao gravar pendência ' + category + ': ' + pendErr.message,
          )
        }
        continue
      }
      if (!categories[category]) {
        skipped['__categoria_' + (category || 'vazia')] =
          (skipped['__categoria_' + (category || 'vazia')] || 0) + 1
        continue
      }
      if (!isDateStr(day) || !isRealCalendarDate(day)) {
        skipped[category] = (skipped[category] || 0) + 1
        continue
      }
      if (day > localToday()) {
        skipped[category] = (skipped[category] || 0) + 1
        continue
      }
      if (!isFinite(value) || value < 0) {
        skipped[category] = (skipped[category] || 0) + 1
        continue
      }
      byDay[category + '|' + day] = { category: category, day: day, value: value }
    }
    if (Object.keys(byDay).length === 0) {
      // Tudo virou pendência (valores sem data) — é um resultado válido.
      if (pending > 0) {
        return e.json(200, {
          ok: true,
          created: 0,
          updated: 0,
          pending: pending,
          per_category: {},
          skipped: skipped,
          last_sync: '',
          source: 'apple_health_import',
        })
      }
      return e.json(400, {
        error: 'Nenhuma entrada válida no lote (categorias/datas/valores inválidos).',
        code: 'NO_VALID_ENTRIES',
        skipped: skipped,
      })
    }

    // Cache de registros existentes por (categoria, dia) para reuso no lote.
    const existingCache = {}

    try {
      for (const key in byDay) {
        const item = byDay[key]
        const category = item.category
        const day = item.day
        const value = item.value
        const isAvg = categories[category].aggregate === 'avg'
        const unit = categories[category].unit
        const GARMIN_CATEGORIES = [
          'estresse',
          'body_battery',
          'sleep_score',
          'sono_horas',
          'atividade',
        ]
        const fromGarmin = GARMIN_CATEGORIES.includes(category) && body.source === 'garmin_csv'
        const notes = fromGarmin
          ? 'Importado do Garmin Connect (CSV)' + (isAvg ? ' — média do dia' : '')
          : 'Importado do Apple Saúde (export.xml, HealthKit)' + (isAvg ? ' — média do dia' : '')

        let existing = existingCache[key]
        if (existing === undefined) {
          const found = $app.findRecordsByFilter(
            'health_metrics',
            'user = {:u} && category = {:c} && date_time >= {:start} && date_time <= {:end}',
            '-created',
            1,
            0,
            { u: auth.id, c: category, start: day + ' 00:00', end: day + ' 23:59' },
          )
          existing = found && found.length > 0 ? found[0] : null
          existingCache[key] = existing
        }

        if (existing) {
          existing.set('numeric_value', value)
          existing.set('unit', unit)
          existing.set('text_value', '')
          existing.set('notes', notes)
          $app.save(existing)
          updated++
        } else {
          const rec = new Record($app.findCollectionByNameOrId('health_metrics'))
          rec.set('user', auth.id)
          rec.set('category', category)
          rec.set(
            'date_time',
            day + ' ' + pad2(new Date().getHours()) + ':' + pad2(new Date().getMinutes()),
          )
          rec.set('numeric_value', value)
          rec.set('unit', unit)
          rec.set('text_value', '')
          rec.set('notes', notes)
          $app.save(rec)
          existingCache[key] = rec
          created++
        }
        perCategory[category] = (perCategory[category] || 0) + 1
      }
    } catch (saveErr) {
      return e.json(500, {
        error: 'Erro ao gravar os resumos importados: ' + saveErr.message,
        code: 'SAVE_FAILED',
      })
    }

    // ---------- contadores do exam_import (rastreabilidade) ----------
    if (importRec) {
      try {
        importRec.set('items_extracted', created + updated + pending)
        importRec.set('items_approved', created + updated)
        importRec.set('items_rejected', 0)
        importRec.set(
          'status',
          pending > 0 && created + updated === 0 ? 'awaiting_review' : 'saved',
        )
        importRec.set('review_state', pending > 0 ? 'in_progress' : 'approved')
        importRec.set('error_message', '')
        $app.save(importRec)
        // exam pai acompanha o status da importação (aparece em review se
        // ainda houver pendências de direcionamento).
        try {
          const parentExam = $app.findRecordById('exams', importRec.get('exam'))
          parentExam.set(
            'analysis_status',
            pending > 0 && created + updated === 0 ? 'awaiting_review' : 'completed',
          )
          parentExam.set(
            'summary_results',
            JSON.stringify({
              source: 'garmin_csv',
              pending: pending,
              created: created,
              updated: updated,
            }),
          )
          $app.save(parentExam)
        } catch (_) {}
      } catch (impErr) {
        console.log('apple_health_import: falha ao atualizar exam_import: ' + impErr.message)
      }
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
      console.log(
        'apple_health_import: falha ao gravar apple_health_last_sync para ' +
          auth.id +
          ': ' +
          prefErr.message,
      )
    }

    console.log(
      'apple_health_import: ' +
        auth.id +
        ' — ' +
        created +
        ' criados, ' +
        updated +
        ' atualizados (' +
        lastSync +
        ')',
    )

    return e.json(200, {
      ok: true,
      created: created,
      updated: updated,
      pending: pending,
      per_category: perCategory,
      skipped: skipped,
      last_sync: lastSync,
      source: 'apple_health_import',
    })
  },
  $apis.requireAuth(),
)
