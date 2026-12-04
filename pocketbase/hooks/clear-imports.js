//
// clear-imports.js — "Limpar importações" (página Fontes, /sources).
//
// Ferramenta permanente de teste/higiene: apaga SOMENTE os registros de
// IMPORTAÇÃO do usuário logado — exams com type='importacao' dele e os
// exam_imports vinculados (via campo exam ou content_hash). NUNCA toca em:
//   - exams com type diferente de 'importacao' (exames reais do usuário);
//   - registros de OUTROS usuários;
//   - health_metrics, profile_biomarkers ou qualquer outra coleção.
//
// Limpar o content_hash junto é o que destrava o reenvio: o dedupe do
// import-assist (ai_features_import.js) procura por (user, content_hash) em
// exam_imports — sem o registro, o mesmo arquivo volta a ser importável.
//
// Arquivos no storage: o campo file de exams (uploads PDF/imagem do fluxo de
// exames) é removido automaticamente pelo PocketBase ao apagar o registro.
// Os fluxos Apple/Garmin NÃO sobem arquivo (só agregados em health_metrics).
//
// Corpo: { dry_run?: boolean } — dry_run=true só conta (prévia do diálogo).
// Resposta: { ok, dry_run, deleted: { exams, exam_imports }, failed: [...],
//             total_deleted, failures }
//
// JSVM (obrigatório): helpers INLINE no callback do routerAdd — código
// top-level do arquivo não é visível dentro do callback (pool de VM separado).
//

routerAdd(
  'POST',
  '/backend/v1/imports/clear',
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

    const deleted = { exams: 0, exam_imports: 0 }
    const failures = []
    // ids dos exams de importação deste usuário — usados para achar os
    // exam_imports vinculados também por exam (quando o hash divergir).
    const examIds = {}
    let examHashes = {}

    // ---------- 1. exams type='importacao' do usuário ----------
    let importExams = []
    try {
      importExams = $app.findRecordsByFilter(
        'exams',
        "user = {:u} && type = 'importacao'",
        '-created',
        0,
        0,
        { u: auth.id },
      )
    } catch (err) {
      return e.json(500, {
        error: 'Falha ao buscar as importações: ' + err.message,
        code: 'QUERY_FAILED',
      })
    }

    if (dryRun) {
      // Prévia: conta também os exam_imports vinculados, sem apagar nada.
      let linked = 0
      for (let i = 0; i < importExams.length; i++) {
        examIds[importExams[i].get('id')] = true
        const h = String(importExams[i].get('content_hash') || '')
        if (h) examHashes[h] = true
      }
      try {
        const imps = $app.findRecordsByFilter('exam_imports', 'user = {:u}', '-created', 0, 0, {
          u: auth.id,
        })
        for (let i = 0; i < imps.length; i++) {
          const examField = imps[i].get('exam')
          const examId = examField && examField.id ? examField.id : String(examField || '')
          const h = String(imps[i].get('content_hash') || '')
          if (examIds[examId] || (h && examHashes[h])) linked++
        }
      } catch (_) {}
      console.log(
        'clear-imports: DRY RUN usuário ' +
          auth.id +
          ' — ' +
          importExams.length +
          ' exam(ns) de importação, ' +
          linked +
          ' exam_imports vinculado(s)',
      )
      return e.json(200, {
        ok: true,
        dry_run: true,
        deleted: { exams: importExams.length, exam_imports: linked },
        failed: [],
        total_deleted: importExams.length + linked,
        failures: [],
      })
    }

    try {
      for (let i = 0; i < importExams.length; i++) {
        const exam = importExams[i]
        const id = exam.get('id')
        examIds[id] = true
        const h = String(exam.get('content_hash') || '')
        if (h) examHashes[h] = true

        try {
          // ---------- 1a. exam_imports vinculados (por exam OU content_hash) ----------
          const linked = []
          try {
            const byExam = $app.findRecordsByFilter(
              'exam_imports',
              'user = {:u} && exam = {:x}',
              '-created',
              0,
              0,
              { u: auth.id, x: id },
            )
            for (let k = 0; k < byExam.length; k++) linked.push(byExam[k])
          } catch (_) {}
          if (h) {
            try {
              const byHash = $app.findRecordsByFilter(
                'exam_imports',
                'user = {:u} && content_hash = {:h}',
                '-created',
                0,
                0,
                { u: auth.id, h: h },
              )
              for (let k = 0; k < byHash.length; k++) {
                let dup = false
                for (let m = 0; m < linked.length; m++) {
                  if (linked[m].get('id') === byHash[k].get('id')) {
                    dup = true
                    break
                  }
                }
                if (!dup) linked.push(byHash[k])
              }
            } catch (_) {}
          }
          for (let k = 0; k < linked.length; k++) {
            try {
              $app.delete(linked[k])
              deleted.exam_imports++
            } catch (delErr) {
              failures.push('exam_imports/' + linked[k].get('id') + ': ' + delErr.message)
            }
          }

          // ---------- 1b. o próprio exam (arquivo no storage vai junto) ----------
          $app.delete(exam)
          deleted.exams++
        } catch (delErr) {
          failures.push('exams/' + id + ': ' + delErr.message)
        }
      }

      // ---------- 2. exam_imports órfãos por hash (exame já apagado antes) ----------
      try {
        const orphans = $app.findRecordsByFilter(
          'exam_imports',
          "user = {:u} && exam = ''",
          '-created',
          0,
          0,
          { u: auth.id },
        )
        for (let i = 0; i < orphans.length; i++) {
          const h = String(orphans[i].get('content_hash') || '')
          if (h && examHashes[h]) {
            try {
              $app.delete(orphans[i])
              deleted.exam_imports++
            } catch (delErr) {
              failures.push('exam_imports/' + orphans[i].get('id') + ': ' + delErr.message)
            }
          }
        }
      } catch (_) {}
    } catch (err) {
      return e.json(500, {
        error: 'Falha ao apagar as importações: ' + err.message,
        code: 'DELETE_FAILED',
      })
    }

    const total = deleted.exams + deleted.exam_imports
    console.log(
      'clear-imports: usuário ' +
        auth.id +
        ' — ' +
        deleted.exams +
        ' exam(ns) de importação e ' +
        deleted.exam_imports +
        ' exam_imports apagado(s)' +
        (failures.length > 0 ? ' | falhas: ' + failures.join(' ; ') : ''),
    )

    return e.json(200, {
      ok: failures.length === 0,
      dry_run: false,
      deleted: deleted,
      failed: failures,
      total_deleted: total,
      failures: failures,
    })
  },
  $apis.requireAuth(),
)
