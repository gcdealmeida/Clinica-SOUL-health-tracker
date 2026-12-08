//
// clear-imports.js — "Limpar importações" (página Fontes, /sources).
//
// Ferramenta permanente de teste/higiene: apaga SOMENTE os registros de
// IMPORTAÇÃO do usuário logado — exams com type='importacao' dele, os
// exam_imports vinculados (via campo exam ou content_hash) e os
// profile_biomarkers PENDENTES criados pelo fluxo de importação (pendências de
// direcionamento: validation_status='pending' sem source_exam ou com
// source_exam apontando para um exam type='importacao' — os "órfãos" que o
// card de pendências de /sources lista). NUNCA toca em:
//   - exams com type diferente de 'importacao' (exames reais do usuário);
//   - registros de OUTROS usuários;
//   - health_metrics ou profile_biomarkers validados (dos exames reais).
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
// Resposta: { ok, dry_run, deleted: { exams, exam_imports, profile_biomarkers },
//             failed: [...], total_deleted, failures }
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
    // Somente administradores (users.role = 'admin') podem limpar importações.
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

    const deleted = { exams: 0, exam_imports: 0, profile_biomarkers: 0 }
    const failures = []
    // ids dos exams de importação deste usuário — usados para achar os
    // exam_imports vinculados também por exam (quando o hash divergir) e os
    // profile_biomarkers que apontam para eles.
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

    for (let i = 0; i < importExams.length; i++) {
      examIds[importExams[i].get('id')] = true
      const h = String(importExams[i].get('content_hash') || '')
      if (h) examHashes[h] = true
    }

    // helper local: profile_biomarkers de IMPORTAÇÃO do usuário — os "órfãos".
    // São: (a) qualquer biomarcador com source_exam apontando para um exam
    // type='importacao' (ex.: o exame de importação antigo já apagável) e
    // (b) pendências de direcionamento sem source_exam (validation_status=
    // 'pending') criadas pelos fluxos Apple/Garmin sem data — reenviar o
    // arquivo as recria, então apagar aqui não perde dado definitivo.
    // Biomarcadores VALIDADOS de exames reais nunca entram (source_exam deles
    // aponta para exams type != 'importacao').
    const findImportBiomarkers = function () {
      const out = []
      // (a) apontando para exams de importação
      try {
        const byExam = $app.findRecordsByFilter(
          'profile_biomarkers',
          "user = {:u} && source_exam != ''",
          '-created',
          0,
          0,
          { u: auth.id },
        )
        for (let i = 0; i < byExam.length; i++) {
          const se = byExam[i].get('source_exam')
          const seId = se && se.id ? se.id : String(se || '')
          if (examIds[seId]) out.push(byExam[i])
        }
      } catch (_) {}
      // (b) pendências sem source_exam (ou com referência quebrada — exam já
      // apagado em rodada anterior, que não casa no (a) nem é exame real).
      try {
        const loose = $app.findRecordsByFilter(
          'profile_biomarkers',
          "user = {:u} && validation_status = 'pending'",
          '-created',
          0,
          0,
          { u: auth.id },
        )
        for (let i = 0; i < loose.length; i++) {
          const se = loose[i].get('source_exam')
          const seId = se && se.id ? se.id : String(se || '')
          if (!seId) {
            out.push(loose[i])
            continue
          }
          if (examIds[seId]) continue // já coberto no (a)
          // exam desconhecido: se ainda existe e NÃO é importação, é exame
          // real — não toca; se não existe (referência quebrada), é órfão.
          let t = null
          try {
            t = String($app.findRecordById('exams', seId).get('type') || '')
          } catch (_) {}
          if (t === null || t === 'importacao') out.push(loose[i])
        }
      } catch (_) {}
      return out
    }

    if (dryRun) {
      // Prévia: conta também os exam_imports e biomarcadores vinculados.
      let linked = 0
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
      let pendingBio = 0
      try {
        pendingBio = findImportBiomarkers().length
      } catch (_) {}
      console.log(
        'clear-imports: DRY RUN usuário ' +
          auth.id +
          ' — ' +
          importExams.length +
          ' exam(ns) de importação, ' +
          linked +
          ' exam_imports vinculado(s), ' +
          pendingBio +
          ' profile_biomarkers de importação',
      )
      return e.json(200, {
        ok: true,
        dry_run: true,
        deleted: {
          exams: importExams.length,
          exam_imports: linked,
          profile_biomarkers: pendingBio,
        },
        failed: [],
        total_deleted: importExams.length + linked + pendingBio,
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
          // Guarda: só exames de importação. Exame arquivado real nunca é apagado.
          if (String(exam.get('type') || '') !== 'importacao') {
            throw new Error('exame não é de importação — preservado')
          }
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

      // ---------- 3. profile_biomarkers de importação (pendências + órfãos) ----------
      // Antes de apagar os exams: o filtro usa os ids coletados acima. Quando
      // o source_exam aponta para um exam já apagado em rodada anterior, sobra
      // o caso (a2): referência quebrada — tratado pela busca por validation_status.
      try {
        const bios = findImportBiomarkers()
        for (let i = 0; i < bios.length; i++) {
          try {
            $app.delete(bios[i])
            deleted.profile_biomarkers++
          } catch (delErr) {
            failures.push('profile_biomarkers/' + bios[i].get('id') + ': ' + delErr.message)
          }
        }
      } catch (_) {}
    } catch (err) {
      return e.json(500, {
        error: 'Falha ao apagar as importações: ' + err.message,
        code: 'DELETE_FAILED',
      })
    }

    const total = deleted.exams + deleted.exam_imports + deleted.profile_biomarkers
    console.log(
      'clear-imports: usuário ' +
        auth.id +
        ' — ' +
        deleted.exams +
        ' exam(ns) de importação, ' +
        deleted.exam_imports +
        ' exam_imports e ' +
        deleted.profile_biomarkers +
        ' profile_biomarkers de importação apagado(s)' +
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
