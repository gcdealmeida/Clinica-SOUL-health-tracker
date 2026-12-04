//
// clear-patient-data.js — "Limpar TUDO (recomeçar do zero)" (página Fontes, /sources).
//
// Limpeza COMPLETA do paciente logado, para recomeçar um teste de importação do
// zero. Apaga do usuário autenticado ($apis.requireAuth):
//   - TODOS os exams dele (qualquer type — inclusive exames reais);
//   - TODOS os exam_imports dele (via campo exam OU content_hash, incl. órfãos);
//   - TODAS as linhas de health_metrics dele;
//   - TODOS os profile_biomarkers dele;
//   - TODOS os check-ins do diário emocional dele (emotional_logs, qualquer type)
//     — sem eles o Score Emocional continua mostrando dados antigos.
//
// NUNCA toca em: a conta/perfil do usuário, metas (health_goals), lembretes
// (reminders), user_preferences, medicações, refeições e nenhum dado de outro
// usuário.
//
// profile_biomarkers tem source_exam → exams: apagar os biomarcadores ANTES dos
// exams evita conflito de cascade no SQLite. exam_imports.idem (exam → exams).
//
// Corpo: { dry_run?: boolean } — dry_run=true só conta por coleção (prévia do
// diálogo). Resposta: { ok, dry_run, deleted: { exams, exam_imports,
// health_metrics, profile_biomarkers, emotional_logs }, total_deleted, failures,
// failures_count }.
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
        failures.push(record.id() + ': ' + err.message)
        return false
      }
    }

    // ---------- contagem (prévia) ----------
    const exams = allOf('exams')
    const metrics = allOf('health_metrics')
    const biomarkers = allOf('profile_biomarkers')
    const imports = allOf('exam_imports')
    const emotional = allOf('emotional_logs')

    if (dryRun) {
      const deleted = {
        exams: exams.length,
        exam_imports: imports.length,
        health_metrics: metrics.length,
        profile_biomarkers: biomarkers.length,
        emotional_logs: emotional.length,
      }
      const total =
        deleted.exams +
        deleted.exam_imports +
        deleted.health_metrics +
        deleted.profile_biomarkers +
        deleted.emotional_logs
      console.log(
        'clear-patient-data: DRY RUN usuário ' +
          auth.id +
          ' — exams ' +
          deleted.exams +
          ', exam_imports ' +
          deleted.exam_imports +
          ', health_metrics ' +
          deleted.health_metrics +
          ', profile_biomarkers ' +
          deleted.profile_biomarkers +
          ', emotional_logs ' +
          deleted.emotional_logs,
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
    const deleted = {
      exams: 0,
      exam_imports: 0,
      health_metrics: 0,
      profile_biomarkers: 0,
      emotional_logs: 0,
    }
    const failures = []

    // 1. profile_biomarkers (referenciam exams via source_exam — apagar antes)
    for (let i = 0; i < biomarkers.length; i++) {
      if (del(biomarkers[i], failures)) deleted.profile_biomarkers++
    }

    // 2. exam_imports — TODOS do usuário (por exam OU content_hash incluídos;
    //    a busca por user já cobre os órfãos com exam vazio).
    for (let i = 0; i < imports.length; i++) {
      if (del(imports[i], failures)) deleted.exam_imports++
    }

    // 3. exams — TODOS do usuário (arquivos no storage vão junto: o PocketBase
    //    remove o campo file ao apagar o registro).
    for (let i = 0; i < exams.length; i++) {
      if (del(exams[i], failures)) deleted.exams++
    }

    // 4. health_metrics — TODAS as linhas do usuário
    for (let i = 0; i < metrics.length; i++) {
      if (del(metrics[i], failures)) deleted.health_metrics++
    }

    // 5. emotional_logs — TODOS os check-ins do diário emocional (qualquer type).
    for (let i = 0; i < emotional.length; i++) {
      if (del(emotional[i], failures)) deleted.emotional_logs++
    }
    const total =
      deleted.exams +
      deleted.exam_imports +
      deleted.health_metrics +
      deleted.profile_biomarkers +
      deleted.emotional_logs
    console.log(
      'clear-patient-data: usuário ' +
        auth.id +
        ' — exams ' +
        deleted.exams +
        ', exam_imports ' +
        deleted.exam_imports +
        ', health_metrics ' +
        deleted.health_metrics +
        ', profile_biomarkers ' +
        deleted.profile_biomarkers +
        ', emotional_logs ' +
        deleted.emotional_logs +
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
