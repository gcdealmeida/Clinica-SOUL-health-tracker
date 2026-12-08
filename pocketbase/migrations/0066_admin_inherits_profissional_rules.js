//
// 0066_admin_inherits_profissional_rules.js — o papel "admin" herda TODAS as
// permissões de "profissional" também nas regras de coleção.
//
// Em toda regra (list/view/create/update/delete) de toda coleção que contém
// `@request.auth.role = 'profissional'` e ainda não menciona 'admin', o trecho
// vira `(@request.auth.role = 'profissional' || @request.auth.role = 'admin')`.
// Nada é removido nem afrouxado para cliente ou profissional: admin só entra
// onde o profissional já entrava. Limpezas (hooks) continuam admin-only.
//
// O down() reverte exatamente essa substituição.
//
const PROF = "@request.auth.role = 'profissional'"
const ADMIN = "@request.auth.role = 'admin'"
const WRAPPED = '(' + PROF + ' || ' + ADMIN + ')'

function widen(rule) {
  if (typeof rule !== 'string' || rule.indexOf(PROF) === -1) return null
  if (rule.indexOf(ADMIN) !== -1) return null
  return rule.split(PROF).join(WRAPPED)
}

function narrow(rule) {
  if (typeof rule !== 'string' || rule.indexOf(WRAPPED) === -1) return null
  return rule.split(WRAPPED).join(PROF)
}

// Aplica uma transformação às cinco regras de uma coleção; devolve true se mudou.
function transformRules(c, fn) {
  let changed = false
  const list = fn(c.listRule)
  if (list !== null) {
    c.listRule = list
    changed = true
  }
  const view = fn(c.viewRule)
  if (view !== null) {
    c.viewRule = view
    changed = true
  }
  const create = fn(c.createRule)
  if (create !== null) {
    c.createRule = create
    changed = true
  }
  const update = fn(c.updateRule)
  if (update !== null) {
    c.updateRule = update
    changed = true
  }
  const del = fn(c.deleteRule)
  if (del !== null) {
    c.deleteRule = del
    changed = true
  }
  return changed
}

migrate(
  (app) => {
    const collections = app.findAllCollections()
    for (let i = 0; i < collections.length; i++) {
      const c = collections[i]
      if (transformRules(c, widen)) {
        app.save(c)
        console.log('0066: regras de ' + c.name + ' estendidas para admin')
      }
    }
  },
  (app) => {
    const collections = app.findAllCollections()
    for (let i = 0; i < collections.length; i++) {
      const c = collections[i]
      if (transformRules(c, narrow)) app.save(c)
    }
  },
)
