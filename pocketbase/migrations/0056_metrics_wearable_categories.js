// Novas categorias de métricas (relógios/apps) no catálogo + campo de customização
// da lista de métricas em user_preferences.
migrate(
  (app) => {
    const metrics = app.findCollectionByNameOrId('health_metrics')
    const cat = metrics.fields.getByName('category')
    const extra = [
      'passos',
      'fc',
      'fc_repouso',
      'freq_respiratoria',
      'vo2max',
      'temperatura',
      'body_battery',
      'sleep_score',
      'calorias',
      'distancia',
      'urinacao',
    ]
    for (const v of extra) {
      if (!cat.values.includes(v)) cat.values.push(v)
    }
    app.save(metrics)

    const prefs = app.findCollectionByNameOrId('user_preferences')
    if (!prefs.fields.getByName('metrics_catalog_hidden')) {
      prefs.fields.add(new JSONField({ name: 'metrics_catalog_hidden', maxSize: 200000 }))
    }
    app.save(prefs)
  },
  (app) => {
    const prefs = app.findCollectionByNameOrId('user_preferences')
    const f = prefs.fields.getByName('metrics_catalog_hidden')
    if (f) prefs.fields.remove(f)
    app.save(prefs)
  },
)
