//
// 0065_profissional_test_account.js
//
// Conta de teste com papel "profissional" para a Clínica Soul testar o app:
//  - email: profissional.soul@clinicasoul.com.br
//  - name:  "Profissional - Clinica Soul"
//  - role:  "profissional", verified=true
//  - senha: "Soul@Prof2026"
//
// Idempotente: cria a conta se não existir; se já existir, garante role/verified
// e reseta a senha para o valor definido. Não toca em nenhuma outra conta
// (guivemax.clinica@hotmail.com e dra.carolina@clinicasoul.com.br ficam intocadas).
// A senha nunca é gravada em texto puro — setPassword() hashea via bcrypt.
//
migrate(
  (app) => {
    const EMAIL = 'profissional.soul@clinicasoul.com.br'
    const PASSWORD = 'Soul@Prof2026'

    let conta = null
    try {
      conta = app.findAuthRecordByEmail('users', EMAIL)
    } catch (_) {
      conta = null
    }

    if (conta === null) {
      const users = app.findCollectionByNameOrId('users')
      const nova = new Record(users)
      nova.setEmail(EMAIL)
      nova.setPassword(PASSWORD)
      nova.setVerified(true)
      nova.set('name', 'Profissional - Clinica Soul')
      nova.set('role', 'profissional')
      nova.set('phone', '')
      nova.set('emailVisibility', true)
      app.save(nova)
      console.log(
        '0065: usuário profissional.soul@clinicasoul.com.br criado (role=profissional, verified=true)',
      )
    } else {
      // conta já existe: garante papel/verificação/nome e reseta a senha
      conta.set('role', 'profissional')
      conta.setVerified(true)
      conta.set('name', 'Profissional - Clinica Soul')
      conta.setPassword(PASSWORD)
      app.save(conta)
      console.log(
        '0065: usuário profissional.soul@clinicasoul.com.br já existia — papel/verificação garantidos e senha redefinida',
      )
    }
  },
  (app) => {
    // down: remove a conta criada por esta migration
    try {
      const conta = app.findAuthRecordByEmail('users', 'profissional.soul@clinicasoul.com.br')
      app.delete(conta)
    } catch (_) {
      // nada a reverter
    }
  },
)
