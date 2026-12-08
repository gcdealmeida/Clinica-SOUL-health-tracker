//
// 0069 — o papel "admin" herda as regras de "profissional" em todas as coleções.
// Em cada regra (list/view/create/update/delete) que contém
// `@request.auth.role = 'profissional'` e ainda não menciona 'admin', o trecho
// vira `(@request.auth.role = 'profissional' || @request.auth.role = 'admin')`.
// Nada é removido nem afrouxado para cliente ou profissional.
// Idempotente. Tudo dentro dos callbacks (JSVM não aceita declarações top-level).
//
migrate(
  (app) => {
    const PROF = "@request.auth.role = 'profissional'"
    const ADMIN = "@request.auth.role = 'admin'"
    const WRAPPED = '(' + PROF + ' || ' + ADMIN + ')'
    const widen = (rule) => {
      if (typeof rule !== 'string') return null
      if (rule.indexOf(PROF) === -1 || rule.indexOf(ADMIN) !== -1) return null
      return rule.split(PROF).join(WRAPPED)
    }
    const cols = app.findAllCollections()
    for (let i = 0; i < cols.length; i++) {
      const c = app.findCollectionByNameOrId(cols[i].id)
      let changed = false
      const l = widen(c.listRule)
      if (l !== null) {
        c.listRule = l
        changed = true
      }
      const v = widen(c.viewRule)
      if (v !== null) {
        c.viewRule = v
        changed = true
      }
      const cr = widen(c.createRule)
      if (cr !== null) {
        c.createRule = cr
        changed = true
      }
      const u = widen(c.updateRule)
      if (u !== null) {
        c.updateRule = u
        changed = true
      }
      const d = widen(c.deleteRule)
      if (d !== null) {
        c.deleteRule = d
        changed = true
      }
      if (changed) {
        app.save(c)
        console.log('0069: regras de ' + c.name + ' estendidas para admin')
      }
    }
  },
  (app) => {
    const PROF = "@request.auth.role = 'profissional'"
    const ADMIN = "@request.auth.role = 'admin'"
    const WRAPPED = '(' + PROF + ' || ' + ADMIN + ')'
    const narrow = (rule) => {
      if (typeof rule !== 'string' || rule.indexOf(WRAPPED) === -1) return null
      return rule.split(WRAPPED).join(PROF)
    }
    const cols = app.findAllCollections()
    for (let i = 0; i < cols.length; i++) {
      const c = app.findCollectionByNameOrId(cols[i].id)
      let changed = false
      const l = narrow(c.listRule)
      if (l !== null) {
        c.listRule = l
        changed = true
      }
      const v = narrow(c.viewRule)
      if (v !== null) {
        c.viewRule = v
        changed = true
      }
      const cr = narrow(c.createRule)
      if (cr !== null) {
        c.createRule = cr
        changed = true
      }
      const u = narrow(c.updateRule)
      if (u !== null) {
        c.updateRule = u
        changed = true
      }
      const d = narrow(c.deleteRule)
      if (d !== null) {
        c.deleteRule = d
        changed = true
      }
      if (changed) app.save(c)
    }
  },
)
