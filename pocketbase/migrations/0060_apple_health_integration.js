//
// 0060_apple_health_integration.js
//
// Integração Apple Saúde ( HealthKit ) — app iOS FUTURO:
//  - user_preferences.apple_health_connected: bool, SEMPRE false por enquanto —
//    a sincronização real só será ativada quando o app iOS existir;
//  - user_preferences.apple_health_last_sync: text (ISO local "AAAA-MM-DD HH:MM")
//    com a data da última sincronização bem-sucedida (vazio = nunca sincronizou);
//  - user_preferences.apple_health_share_authorized: bool — autorização
//    ESPECÍFICA do paciente para compartilhar os indicadores com a equipe da
//    Clínica SOUL (o toggle grava também a data em apple_health_authorized_at).
//  - user_preferences.apple_health_authorized_at: text (ISO local) da autorização.
//
// A coleção health_metrics JÁ tem a categoria "passos" (0056) — o resumo diário
// de passos é gravado lá (upsert por usuário + dia), sem coleção nova.
//
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('user_preferences')

    if (!col.fields.getByName('apple_health_connected')) {
      col.fields.add(new BoolField({ name: 'apple_health_connected' }))
    }
    if (!col.fields.getByName('apple_health_last_sync')) {
      col.fields.add(new TextField({ name: 'apple_health_last_sync', max: 40 }))
    }
    if (!col.fields.getByName('apple_health_share_authorized')) {
      col.fields.add(new BoolField({ name: 'apple_health_share_authorized' }))
    }
    if (!col.fields.getByName('apple_health_authorized_at')) {
      col.fields.add(new TextField({ name: 'apple_health_authorized_at', max: 40 }))
    }

    app.save(col)
    console.log('0060: campos Apple Saúde adicionados a user_preferences')
  },
  (app) => {
    const col = app.findCollectionByNameOrId('user_preferences')
    const names = [
      'apple_health_connected',
      'apple_health_last_sync',
      'apple_health_share_authorized',
      'apple_health_authorized_at',
    ]
    for (let i = 0; i < names.length; i++) {
      if (col.fields.getByName(names[i])) col.fields.removeByName(names[i])
    }
    app.save(col)
  },
)
