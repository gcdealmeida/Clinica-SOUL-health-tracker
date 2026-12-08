//
// 0064_admin_role.js — novo papel "admin" para as limpezas de /sources.
//
// O usuário pediu: os botões de limpeza ("Limpar importações" e "Limpar TUDO")
// deixam de ser acessíveis a todo papel 'profissional' e passam a exigir o
// papel 'admin'. Este migration:
//   1. Acrescenta 'admin' aos valores do select users.role (mantendo
//      'cliente' e 'profissional' — nada é removido);
//   2. Atualiza listRule/viewRule de users para reconhecer admin ALÉM de
//      profissional (mesma segurança de antes: usuário vê a si, admin e
//      profissional veem todos, cliente só a si — nada afrouxado);
//   3. Promove SOMENTE a conta dona (hwz1989ad5xtuxe /
//      guivemax.clinica@hotmail.com) para role='admin'. Idempotente: em
//      cópias do projeto em que a conta não existe, apenas não faz nada.
//      Nenhum outro usuário é tocado (Dra. Carolina permanece profissional).
//
// O down() restaura o estado anterior (select com dois valores, regras
// antigas, e devolve o dono a 'profissional' se ele estiver como 'admin').
//
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')

    // 1. select role ganha 'admin' (idempotente em cópias onde já existe).
    const roleField = users.fields.getByName('role')
    if (roleField) {
      const values = roleField.values || []
      if (values.indexOf('admin') === -1) {
        // No JSVM o campo expõe a propriedade `values` diretamente (não há .set).
        roleField.values = values.concat(['admin'])
        app.save(users)
      }
    } else {
      // Defensivo: cópias sem o campo (não deve acontecer — 0001 criou).
      users.fields.add(
        new SelectField({
          name: 'role',
          required: false,
          values: ['cliente', 'profissional', 'admin'],
          maxSelect: 1,
        }),
      )
      app.save(users)
    }

    // 2. Regras de list/view de users: admin também lista/vê todos os usuários.
    users.listRule =
      "@request.auth.id != '' && (id = @request.auth.id || @request.auth.role = 'profissional' || @request.auth.role = 'admin')"
    users.viewRule =
      "@request.auth.id != '' && (id = @request.auth.id || @request.auth.role = 'profissional' || @request.auth.role = 'admin')"
    app.save(users)

    // 3. Promove a conta do dono (somente ela) para 'admin'.
    try {
      const owner = app.findFirstRecordByFilter(
        'users',
        "id = 'hwz1989ad5xtuxe' && email = 'guivemax.clinica@hotmail.com'",
      )
      if (owner.getString('role') !== 'admin') {
        owner.set('role', 'admin')
        app.save(owner)
        console.log('0064: conta dona ' + owner.id + ' promovida para role=admin')
      }
    } catch (_) {
      // Conta não existe nesta cópia (banco vazio) — nada a promover.
      console.log('0064: conta dona não encontrada nesta cópia — promoção ignorada')
    }
  },
  (app) => {
    const users = app.findCollectionByNameOrId('users')

    // Volta o dono para 'profissional' (se a promoção aconteceu).
    try {
      const owner = app.findFirstRecordByFilter(
        'users',
        "id = 'hwz1989ad5xtuxe' && email = 'guivemax.clinica@hotmail.com'",
      )
      if (owner.getString('role') === 'admin') {
        owner.set('role', 'profissional')
        app.save(owner)
      }
    } catch (_) {}

    // Restaura regras e select originais.
    users.listRule =
      "@request.auth.id != '' && (id = @request.auth.id || @request.auth.role = 'profissional')"
    users.viewRule =
      "@request.auth.id != '' && (id = @request.auth.id || @request.auth.role = 'profissional')"
    const roleField = users.fields.getByName('role')
    if (roleField) {
      roleField.values = ['cliente', 'profissional']
      app.save(users)
    }
  },
)
