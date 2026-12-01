//
// 0058_goal_reminders.js
//
// Lembrete/aviso por meta diária: quando ativo, o lembrete aparece no Painel
// Hoje do cliente com o horário e o que é para ser feito (título da meta).
//  - reminder_enabled: bool (não-required — false = sem lembrete);
//  - reminder_time: texto "HH:mm" (não-required; vazio quando desligado).
//
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('health_goals')

    if (!col.fields.getByName('reminder_enabled')) {
      col.fields.add(new BoolField({ name: 'reminder_enabled' }))
    }
    if (!col.fields.getByName('reminder_time')) {
      col.fields.add(new TextField({ name: 'reminder_time', max: 5 }))
    }

    app.save(col)
    console.log('0058: campos de lembrete adicionados a health_goals')
  },
  (app) => {
    const col = app.findCollectionByNameOrId('health_goals')
    if (col.fields.getByName('reminder_time')) col.fields.removeByName('reminder_time')
    if (col.fields.getByName('reminder_enabled')) col.fields.removeByName('reminder_enabled')
    app.save(col)
  },
)
