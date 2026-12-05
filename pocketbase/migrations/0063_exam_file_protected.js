//
// 0063 — Privacidade: o campo `file` da coleção exams fica PROTEGIDO.
//
// O arquivo do exame é dado clínico do paciente: até esta migration, qualquer
// pessoa com a URL /api/files/pbc_2725752259/... baixava o PDF sem estar
// logada (confirmado em runtime — fetch anônimo devolveu 200 com o laudo).
// Com Protected=true, o PocketBase só serve o arquivo com um token de arquivo
// válido (files.getToken, 15 min) emitido para um usuário autorizado pela
// regra de visualização da coleção (dono do registro ou 'profissional').
//
// O frontend novo (examArchive.fetchExamFileBlob) já sempre busca com
// ?token= — nenhuma mudança de comportamento para o usuário logado.
//
// Idempotente; usa o parâmetro `app` do callback up() (padrão das 0002/0027).
//
migrate(
  (app) => {
    const exams = app.findCollectionByNameOrId('exams')
    const fileField = exams.fields.getByName('file')
    if (fileField && !fileField.protected) {
      fileField.protected = true
      app.save(exams)
    }
  },
  (app) => {
    const exams = app.findCollectionByNameOrId('exams')
    const fileField = exams.fields.getByName('file')
    if (fileField && fileField.protected) {
      fileField.protected = false
      app.save(exams)
    }
  },
)
