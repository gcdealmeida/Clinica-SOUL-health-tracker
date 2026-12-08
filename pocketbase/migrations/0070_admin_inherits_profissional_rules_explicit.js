//
// 0070 — o papel "admin" herda as regras de "profissional" nas coleções de
// dados de saúde. Lista explícita de coleções (a varredura de 0069 não gravou).
// Em cada regra que contém `@request.auth.role = 'profissional'` e ainda não
// menciona 'admin', o trecho vira `(@request.auth.role = 'profissional' || @request.auth.role = 'admin')`.
// Nada é removido nem afrouxado para cliente ou profissional. Idempotente.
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
    for (let i = 0; i < names.length; i++) {
      const c = app.findCollectionByNameOrId(names[i])
      let changed = false
      const keys = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']
      for (let k = 0; k < keys.length; k++) {
        const r = c[keys[k]]
        if (typeof r === 'string' && r.indexOf(PROF) !== -1 && r.indexOf(ADMIN) === -1) {
          c[keys[k]] = r.split(PROF).join(WRAPPED)
          changed = true
        }
      }
      if (changed) {
        app.save(c)
        console.log('0070: regras de ' + names[i] + ' estendidas para admin')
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
    for (let i = 0; i < names.length; i++) {
      const c = app.findCollectionByNameOrId(names[i])
      let changed = false
      const keys = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']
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
