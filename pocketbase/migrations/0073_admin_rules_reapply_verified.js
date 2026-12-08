//
// 0073 — o papel "admin" tem as mesmas permissões de "profissional" nas regras
// das coleções de dados de saúde. Em cada regra que contém
// `@request.auth.role = 'profissional'` e ainda não menciona 'admin', o trecho
// vira `(@request.auth.role = 'profissional' || @request.auth.role = 'admin')`.
// Nada é removido nem afrouxado para cliente. Idempotente.
// Após salvar, a coleção é relida do banco e o resultado é registrado no log.
// Tudo dentro dos callbacks (JSVM não aceita declarações top-level).
//
migrate(
  (app) => {
    const PROF = "@request.auth.role = 'profissional'"
    const ADMIN = "@request.auth.role = 'admin'"
    const WRAPPED = '(' + PROF + ' || ' + ADMIN + ')'
    const names = [
      'health_metrics',
      'medical_records',
      'emotional_logs',
      'diets',
      'meals',
      'ai_analyses',
      'user_preferences',
      'medications',
      'profile_conditions',
      'profile_allergies',
      'profile_vaccinations',
      'profile_events',
      'profile_genetics',
      'profile_care_providers',
      'profile_lifestyle',
      'reminders',
      'exams',
      'profile_biomarkers',
      'exam_imports',
      'health_goals',
    ]
    const keys = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']
    for (let i = 0; i < names.length; i++) {
      const c = app.findCollectionByNameOrId(names[i])
      let changed = false
      for (let k = 0; k < keys.length; k++) {
        const r = c[keys[k]]
        if (typeof r === 'string' && r.indexOf(PROF) !== -1 && r.indexOf(ADMIN) === -1) {
          c[keys[k]] = r.split(PROF).join(WRAPPED)
          changed = true
        }
      }
      if (changed) {
        app.save(c)
        const back = app.findCollectionByNameOrId(names[i])
        const ok = [back.listRule, back.viewRule, back.updateRule, back.deleteRule]
          .filter((r) => typeof r === 'string' && r.indexOf(PROF) !== -1)
          .every((r) => r.indexOf(ADMIN) !== -1)
        console.log('0073: ' + names[i] + ' admin nas regras=' + ok)
      } else {
        console.log('0073: ' + names[i] + ' já sem alteração pendente')
      }
    }
  },
  (app) => {
    const PROF = "@request.auth.role = 'profissional'"
    const ADMIN = "@request.auth.role = 'admin'"
    const WRAPPED = '(' + PROF + ' || ' + ADMIN + ')'
    const names = [
      'health_metrics',
      'medical_records',
      'emotional_logs',
      'diets',
      'meals',
      'ai_analyses',
      'user_preferences',
      'medications',
      'profile_conditions',
      'profile_allergies',
      'profile_vaccinations',
      'profile_events',
      'profile_genetics',
      'profile_care_providers',
      'profile_lifestyle',
      'reminders',
      'exams',
      'profile_biomarkers',
      'exam_imports',
      'health_goals',
    ]
    const keys = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']
    for (let i = 0; i < names.length; i++) {
      const c = app.findCollectionByNameOrId(names[i])
      let changed = false
      for (let k = 0; k < keys.length; k++) {
        const r = c[keys[k]]
        if (typeof r === 'string' && r.indexOf(WRAPPED) !== -1) {
          c[keys[k]] = r.split(WRAPPED).join(PROF)
          changed = true
        }
      }
      if (changed) app.save(c)
    }
  },
)
