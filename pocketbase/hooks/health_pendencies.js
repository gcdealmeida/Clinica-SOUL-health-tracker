//
// health_pendencies.js — Direcionamento de valores importados sem destino.
//
// Quando um CSV/xml importado (Garmin Connect, Apple Saúde) traz valores que o
// importador NÃO conseguiu rotear para uma categoria (ex.: resumo mensal do
// Garmin, "Jan 2026,Corrida,16", sem data por linha), o hook
// apple_health_import.js grava cada valor como profile_biomarker com
// validation_status='pending' — em vez de adivinhar e virar "Outros Marcadores".
//
// Este hook expõe o card de pendências de /sources:
//
//   GET /backend/v1/health/pendencies
//     → 200 { ok, total, items: [ { id, name, value, unit, evidence, created,
//                                   exam_id } ], exam_ids: [...] }
//     Lista os valores pendentes do usuário logado. Exames REAIS (type !=
//     'importacao') seguem o fluxo de revisão (ImportReviewPanel) e NÃO
//     aparecem aqui — só pendências soltas ou vindas do fluxo de importação.
//
//   POST /backend/v1/health/pendencies/direct
//     corpo: { items: [ { id, category, date: "AAAA-MM-DD", unit? } ] }
//     → 200 { ok, moved, failed: [ { id, error } ] }
//     Grava cada valor em health_metrics (upsert por usuário+categoria+dia,
//     MESMA regra do apple_health_import) e remove a pendência
//     (profile_biomarker apagado + contadores do exam_import ajustados).
//
// JSVM (obrigatório): helpers INLINE dentro do callback do routerAdd; Record
// exige OBJETO Collection; nada top-level fora dos routerAdd.
//

routerAdd(
  'GET',
  '/backend/v1/health/pendencies',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Autenticação obrigatória.', code: 'UNAUTHENTICATED' })
    }

    let bios = []
    try {
      bios = $app.findRecordsByFilter(
        'profile_biomarkers',
        'user = {:u} && validation_status = {:s}',
        '-created',
        0,
        0,
        { u: auth.id, s: 'pending' },
      )
    } catch (err) {
      return e.json(500, {
        error: 'Falha ao buscar as pendências: ' + err.message,
        code: 'QUERY_FAILED',
      })
    }

    const examTypeCache = {}
    const items = []
    const examIds = {}
    for (let i = 0; i < bios.length; i++) {
      const b = bios[i]
      const seRaw = b.get('source_exam')
      const seId = seRaw && typeof seRaw === 'object' && seRaw.id ? seRaw.id : String(seRaw || '')
      if (seId) {
        let t = examTypeCache[seId]
        if (t === undefined) {
          try {
            t = String($app.findRecordById('exams', seId).get('type') || '')
          } catch (_) {
            t = ''
          }
          examTypeCache[seId] = t
        }
        // Exames reais do usuário seguem o fluxo de revisão de exames — nunca
        // este card. Só pendências soltas ou do fluxo de importação aparecem.
        if (t !== 'importacao') continue
      }
      items.push({
        id: b.get('id'),
        name: String(b.get('name') || ''),
        value: b.get('value'),
        unit: String(b.get('unit') || ''),
        evidence: String(b.get('evidence') || ''),
        created: String(b.get('created') || ''),
        exam_id: seId,
      })
      if (seId) examIds[seId] = true
    }

    console.log('health_pendencies: usuário ' + auth.id + ' — ' + items.length + ' pendência(s)')
    return e.json(200, {
      ok: true,
      total: items.length,
      items: items,
      exam_ids: Object.keys(examIds),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/health/pendencies/direct',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Autenticação obrigatória.', code: 'UNAUTHENTICATED' })
    }

    // Mesmo mapa de categorias do apple_health_import.js (unidade + agregação).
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
      estresse: { unit: 'pts', aggregate: 'avg' },
      body_battery: { unit: 'pts', aggregate: 'avg' },
      sleep_score: { unit: 'score', aggregate: 'avg' },
      sono_horas: { unit: 'h', aggregate: 'avg' },
      atividade: { unit: 'min', aggregate: 'sum' },
      agua: { unit: 'ml', aggregate: 'sum' },
      cafe: { unit: 'xícara', aggregate: 'sum' },
      alcool: { unit: 'dose', aggregate: 'sum' },
      remedio: { unit: 'dose', aggregate: 'sum' },
      sauna: { unit: 'min', aggregate: 'sum' },
      meditacao: { unit: 'min', aggregate: 'sum' },
      pressao: { unit: 'mmHg', aggregate: 'avg' },
      glicemia: { unit: 'mg/dL', aggregate: 'avg' },
      urinacao: { unit: 'vezes', aggregate: 'sum' },
    }

    const pad2 = (n) => String(n).padStart(2, '0')
    const localToday = () => {
      const n = new Date()
      return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate())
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

    let body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {}
    const items = body.items
    if (!Array.isArray(items) || items.length === 0) {
      return e.json(400, {
        error: 'Corpo obrigatório: { items: [ { id, category, date } ] }.',
        code: 'MISSING_FIELDS',
      })
    }
    if (items.length > 200) {
      return e.json(400, {
        error: 'Lote muito grande: direcione no máximo 200 valores por requisição.',
        code: 'BATCH_TOO_LARGE',
      })
    }

    const results = { moved: 0, failed: [] }
    let metricsCol = null
    try {
      metricsCol = $app.findCollectionByNameOrId('health_metrics')
    } catch (colErr) {
      return e.json(500, {
        error: 'Coleção health_metrics indisponível: ' + colErr.message,
        code: 'COLLECTION_FAILED',
      })
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {}
      const id = String(it.id || '')
      const category = String(it.category || '').trim()
      const day = String(it.date || '').trim()
      const fail = (msg) => results.failed.push({ id: id, error: msg })

      if (!id) continue
      if (!CATEGORIES[category]) {
        fail('Categoria desconhecida: ' + (category || 'vazia'))
        continue
      }
      if (!isDateStr(day) || !isRealCalendarDate(day)) {
        fail('Data inválida (use AAAA-MM-DD).')
        continue
      }
      if (day > localToday()) {
        fail('Data no futuro — escolha uma data até hoje.')
        continue
      }

      let bio = null
      try {
        bio = $app.findRecordById('profile_biomarkers', id)
      } catch (_) {}
      if (!bio || String(bio.get('user') || '') !== auth.id) {
        fail('Pendência não encontrada.')
        continue
      }
      if (String(bio.get('validation_status') || '') !== 'pending') {
        fail('Este valor já foi direcionado.')
        continue
      }
      const value = Number(bio.get('value'))
      if (!isFinite(value)) {
        fail('O valor registrado não é numérico.')
        continue
      }
      const unit = String(it.unit || bio.get('unit') || CATEGORIES[category].unit || '')

      try {
        const found = $app.findRecordsByFilter(
          'health_metrics',
          'user = {:u} && category = {:c} && date_time >= {:start} && date_time <= {:end}',
          '-created',
          1,
          0,
          { u: auth.id, c: category, start: day + ' 00:00', end: day + ' 23:59' },
        )
        const notes = 'Direcionado manualmente em Fontes (valor pendente de importação)'
        if (found && found.length > 0) {
          const m = found[0]
          m.set('numeric_value', value)
          m.set('unit', unit)
          m.set('notes', notes)
          $app.save(m)
        } else {
          const rec = new Record(metricsCol)
          rec.set('user', auth.id)
          rec.set('category', category)
          rec.set('date_time', day + ' 12:00')
          rec.set('numeric_value', value)
          rec.set('unit', unit)
          rec.set('text_value', '')
          rec.set('notes', notes)
          $app.save(rec)
        }
      } catch (err) {
        fail('Falha ao gravar em health_metrics: ' + err.message)
        continue
      }

      // exam_imports do fluxo de importação: contabiliza como aprovado.
      const seRaw = bio.get('source_exam')
      const seId = seRaw && typeof seRaw === 'object' && seRaw.id ? seRaw.id : String(seRaw || '')
      if (seId) {
        try {
          const imps = $app.findRecordsByFilter(
            'exam_imports',
            'user = {:u} && exam = {:x}',
            '-created',
            1,
            0,
            { u: auth.id, x: seId },
          )
          if (imps && imps.length > 0) {
            const im = imps[0]
            const approved = Number(im.get('items_approved') || 0) + 1
            const rejected = Math.max(0, Number(im.get('items_rejected') || 0) - 1)
            im.set('items_approved', approved)
            im.set('items_rejected', rejected)
            im.set('review_state', 'approved')
            $app.save(im)
          }
        } catch (_) {}
      }

      try {
        $app.delete(bio)
        results.moved++
      } catch (dErr) {
        fail('Valor gravado, mas a pendência não pôde ser removida: ' + dErr.message)
      }
    }

    console.log(
      'health_pendencies: usuário ' +
        auth.id +
        ' — ' +
        results.moved +
        ' valor(es) direcionado(s), ' +
        results.failed.length +
        ' falha(s)',
    )
    return e.json(200, {
      ok: results.failed.length === 0,
      moved: results.moved,
      failed: results.failed,
    })
  },
  $apis.requireAuth(),
)
