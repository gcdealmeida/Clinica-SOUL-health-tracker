//
// 0074 — o papel "admin" tem as mesmas permissões de "profissional" nas regras
// das coleções de dados de saúde. A 0073 marcou como aplicada mas não alterou
// as regras: a leitura da regra não era reconhecida como string primitiva.
// Aqui a regra é convertida com String() antes do replace e a alteração é
// verificada. Em cada regra com `@request.auth.role = 'profissional'` sem
// 'admin', o trecho vira `(@request.auth.role = 'profissional' || @request.auth.role = 'admin')`.
// Nada é removido nem afrouxado para cliente. Idempotente.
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
        const raw = c[keys[k]]
        if (raw === null || raw === undefined) continue
        const r = String(raw)
        if (r.indexOf(PROF) !== -1 && r.indexOf(ADMIN) === -1) {
          const nova = r.split(PROF).join(WRAPPED)
          c[keys[k]] = nova
          changed = true
        }
      }
      if (changed) {
        app.save(c)
        const back = app.findCollectionByNameOrId(names[i])
        const lidas = [back.listRule, back.viewRule, back.updateRule, back.deleteRule]
        let ok = true
        for (let j = 0; j < lidas.length; j++) {
          if (lidas[j] === null || lidas[j] === undefined) continue
          const t = String(lidas[j])
          if (t.indexOf(PROF) !== -1 && t.indexOf(ADMIN) === -1) ok = false
        }
        console.log('0074: ' + names[i] + ' admin nas regras=' + ok)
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
        const raw = c[keys[k]]
        if (raw === null || raw === undefined) continue
        const r = String(raw)
        if (r.indexOf(WRAPPED) !== -1) {
          c[keys[k]] = r.split(WRAPPED).join(PROF)
          changed = true
        }
      }
      if (changed) app.save(c)
    }
  },
)
