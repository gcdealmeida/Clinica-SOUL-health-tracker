//
// clear-patient-data.js — "Limpar TUDO (recomeçar do zero)" (página Fontes, /sources).
//
// Limpeza COMPLETA do paciente logado, para recomeçar um teste do zero. Apaga
// do usuário autenticado ($apis.requireAuth):
//   - os exams dele com type='importacao' (exames arquivados reais, type !=
//     'importacao', NÃO são apagados — nem o registro nem o arquivo no storage);
//   - TODOS os exam_imports dele (via campo exam OU content_hash, incl. órfãos);
//   - TODAS as linhas de health_metrics dele;
//   - TODOS os profile_biomarkers dele;
//   - TODOS os check-ins do diário emocional dele (emotional_logs, qualquer type);
//   - o registro de profile_lifestyle (sono típico, álcool, exercício, dieta…)
//     — sem ele o Score Preventivo continuava mostrando "Meta de sono",
//     "Uso de álcool", "Estilo de vida anti-inflamatório" e "Atividade física
//     consistente" com dados antigos;
//   - medical_records (cirurgias, alergias, doenças prévias, medicamentos
//     contínuos) e profile_conditions, profile_allergies, profile_vaccinations,
//     profile_events, profile_genetics, profile_care_providers;
//   - medications, meals, diets, ai_analyses e reminders;
//   - em user_preferences (o registro é ÚNICO e NÃO é apagado — ele guarda
//     dashboard_metrics que o painel usa): zera APENAS os campos de dados de
//     saúde — sleep_goal_hours, height_cm, weight_kg, birth_date, gender,
//     blood_type, contact_notes. dashboard_metrics, metrics_catalog_hidden e os
//     campos apple_health_* ficam intactos.
//
// NUNCA toca em: a conta/perfil do usuário (users), metas (health_goals),
// dashboard_metrics / metrics_catalog_hidden / apple_health_* de
// user_preferences e nenhum dado de outro usuário.
//
// Ordem de exclusão: primeiro o que referencia exams (profile_biomarkers,
// exam_imports), depois exams, depois o restante — evita conflito de cascade.
//
// Corpo: { dry_run?: boolean } — dry_run=true só conta por coleção (prévia do
// diálogo). Resposta: { ok, dry_run, deleted: {...}, total_deleted, failures,
// failures_count }. As chaves de `deleted` espelham
// src/services/clearPatientData.ts (interface ClearPatientDataResult).
//
// JSVM (obrigatório): helpers INLINE no callback do routerAdd — código top-level
// do arquivo não é visível dentro do callback (pool de VM separado).
//

routerAdd(
  'POST',
  '/backend/v1/patient/clear-all',
  (e) => {
    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { error: 'Autenticação obrigatória.', code: 'UNAUTHENTICATED' })
    }
    // Somente administradores (users.role = 'admin') podem limpar dados.
    // Profissional puro (p.ex. Dra. Carolina) recebe 403.
    if (auth.get('role') !== 'admin') {
      return e.json(403, {
        error: 'Apenas administradores podem usar esta ação.',
        code: 'FORBIDDEN',
      })
    }

    let body = {}
    try {
      body = e.requestInfo().body || {}
    } catch (_) {}
    const dryRun = body.dry_run === true

    // ---------- helpers (inline no callback — top-level não é visível) ----------
    // Todos os registros de "collection" do usuário logado. Retorna [] quando
    // a query falha (coleção inexistente, p.ex.).
    const allOf = function (collection) {
      try {
        return $app.findRecordsByFilter(collection, 'user = {:u}', '-created', 0, 0, { u: auth.id })
      } catch (_) {
        return []
      }
    }

    const del = function (record, failures) {
      try {
        $app.delete(record)
        return true
      } catch (err) {
        failures.push(String(record.get('id')) + ': ' + err.message)
        return false
      }
    }

    // Coleções inteiras apagadas (sempre filtrando por user = auth.id).
    // A ordem abaixo respeita as dependências (quem referencia exams vem antes).
    const wholeCollections = [
      'profile_biomarkers',
      'exam_imports',
      'exams',
      'health_metrics',
      'emotional_logs',
      'medical_records',
      'profile_conditions',
      'profile_allergies',
      'profile_vaccinations',
      'profile_events',
      'profile_genetics',
      'profile_care_providers',
      'profile_lifestyle',
      'medications',
      'meals',
      'diets',
      'ai_analyses',
      'reminders',
    ]

    // user_preferences: registro único, NÃO apagado — só os campos de dados de
    // saúde são zerados (dashboard_metrics, metrics_catalog_hidden e
    // apple_health_* permanecem).
    const prefHealthFields = [
      { name: 'sleep_goal_hours', kind: 'number' },
      { name: 'height_cm', kind: 'number' },
      { name: 'weight_kg', kind: 'number' },
      { name: 'birth_date', kind: 'text' },
      { name: 'gender', kind: 'text' },
      { name: 'blood_type', kind: 'text' },
      { name: 'contact_notes', kind: 'text' },
    ]

    const hasValue = function (record, field) {
      const v = record.get(field)
      if (v === undefined || v === null) return false
      if (typeof v === 'number') return v !== 0
      if (typeof v === 'string') return v !== ''
      return true
    }

    // Exames de importação do usuário (type='importacao') — únicos exams que
    // podem ser apagados por esta limpeza. Erro de consulta = nada apagado.
    const importExamsOf = function () {
      try {
        return $app.findRecordsByFilter(
          'exams',
          "user = {:u} && type = 'importacao'",
          '-created',
          0,
          0,
          { u: auth.id },
        )
      } catch (_) {
        return []
      }
    }

    // ---------- contagem (prévia) ----------
    const found = {}
    for (let c = 0; c < wholeCollections.length; c++) {
      found[wholeCollections[c]] = allOf(wholeCollections[c])
    }
    // exams: só importações. Exames arquivados reais e seus arquivos ficam.
    found.exams = importExamsOf()

    let prefRecord = null
    try {
      prefRecord = $app.findFirstRecordByFilter('user_preferences', 'user = {:u}', { u: auth.id })
    } catch (_) {
      prefRecord = null
    }
    let prefFields = 0
    if (prefRecord) {
      for (let i = 0; i < prefHealthFields.length; i++) {
        if (hasValue(prefRecord, prefHealthFields[i].name)) prefFields++
      }
    }

    if (dryRun) {
      const deleted = {}
      let total = 0
      for (let c = 0; c < wholeCollections.length; c++) {
        const key = wholeCollections[c]
        deleted[key] = found[key].length
        total += found[key].length
      }
      deleted.user_preferences_fields = prefFields
      total += prefFields

      const summary = []
      for (let c = 0; c < wholeCollections.length; c++) {
        const key = wholeCollections[c]
        if (deleted[key] > 0) summary.push(key + ' ' + deleted[key])
      }
      if (prefFields > 0) summary.push('user_preferences(campos de saúde) ' + prefFields)
      console.log(
        'clear-patient-data: DRY RUN usuário ' + auth.id + ' — ' + (summary.join(', ') || 'nada'),
      )

      return e.json(200, {
        ok: true,
        dry_run: true,
        deleted: deleted,
        total_deleted: total,
        failures: [],
        failures_count: 0,
      })
    }

    // ---------- execução ----------
    const deleted = {}
    let total = 0
    const failures = []

    for (let c = 0; c < wholeCollections.length; c++) {
      const key = wholeCollections[c]
      const records = found[key]
      deleted[key] = 0
      for (let i = 0; i < records.length; i++) {
        // Guarda: exames arquivados reais (type != 'importacao') nunca são apagados,
        // nem o registro nem o arquivo no storage.
        if (key === 'exams' && String(records[i].get('type') || '') !== 'importacao') continue
        if (del(records[i], failures)) deleted[key]++
      }
      total += deleted[key]
    }

    // user_preferences — zera APENAS os campos de dados de saúde do registro
    // único do usuário (o registro em si permanece).
    deleted.user_preferences_fields = 0
    if (prefRecord) {
      for (let i = 0; i < prefHealthFields.length; i++) {
        const f = prefHealthFields[i]
        if (!hasValue(prefRecord, f.name)) continue
        try {
          prefRecord.set(f.name, f.kind === 'number' ? 0 : '')
          deleted.user_preferences_fields++
        } catch (err) {
          failures.push('user_preferences.' + f.name + ': ' + err.message)
        }
      }
      if (deleted.user_preferences_fields > 0) {
        try {
          // $app.save direto no registro carregado (não usamos new Record(),
          // então não há Collection nem campo 'id' a tratar aqui).
          $app.save(prefRecord)
          total += deleted.user_preferences_fields
        } catch (err) {
          failures.push('user_preferences: ' + err.message)
          deleted.user_preferences_fields = 0
        }
      }
    }

    const summary = []
    for (let c = 0; c < wholeCollections.length; c++) {
      const key = wholeCollections[c]
      if (deleted[key] > 0) summary.push(key + ' ' + deleted[key])
    }
    if (deleted.user_preferences_fields > 0)
      summary.push('user_preferences(campos de saúde) ' + deleted.user_preferences_fields)
    console.log(
      'clear-patient-data: usuário ' +
        auth.id +
        ' — ' +
        (summary.join(', ') || 'nada') +
        (failures.length > 0 ? ' | falhas: ' + failures.join(' ; ') : ''),
    )

    return e.json(200, {
      ok: failures.length === 0,
      dry_run: false,
      deleted: deleted,
      total_deleted: total,
      failures: failures,
      failures_count: failures.length,
    })
  },
  $apis.requireAuth(),
)
