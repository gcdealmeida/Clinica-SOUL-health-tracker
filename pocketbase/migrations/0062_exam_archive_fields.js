//
// 0062 — Passo 1 do novo fluxo de exames: guardar e ver exames.
//
// exams ganha os campos do módulo "Exames" da ficha do paciente:
//   - source_url: link para download (quando o exame é enviado como URL em vez
//     de arquivo);
//   - description: descrição em texto livre do envio;
//   - uploaded_by_name: nome de quem enviou (paciente ou profissional) no
//     momento do envio — os nomes podem mudar, o histórico não.
// A IMUTABILIDADE do original é garantida por two ways:
//   - regra update da coleção: se o payload tenta gravar `file`, o PocketBase
//     devolve 400 (o arquivo nunca é editado nem substituído; nova versão =
//     novo registro);
//   - frontend novo não oferece "substituir arquivo", só excluir.
// Idempotente; usa o parâmetro `app` do callback up() (padrão das 0002/0027 —
// nunca $app top-level, lição da 0051).
//
migrate(
  (app) => {
    const exams = app.findCollectionByNameOrId('exams')
    if (!exams.fields.getByName('source_url')) {
      exams.fields.add(new TextField({ name: 'source_url', max: 2000 }))
    }
    if (!exams.fields.getByName('description')) {
      exams.fields.add(new TextField({ name: 'description', max: 4000 }))
    }
    if (!exams.fields.getByName('uploaded_by_name')) {
      exams.fields.add(new TextField({ name: 'uploaded_by_name', max: 200 }))
    }

    // Trava de imutabilidade: update tentando gravar `file` → 400.
    exams.updateRule =
      "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'profissional') && @request.body.file:isset = false"
    app.save(exams)
  },
  (app) => {
    const exams = app.findCollectionByNameOrId('exams')
    for (const n of ['source_url', 'description', 'uploaded_by_name']) {
      if (exams.fields.getByName(n)) exams.fields.removeByName(n)
    }
    exams.updateRule =
      "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'profissional')"
    app.save(exams)
  },
)
