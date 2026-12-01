//
// 0059_goal_reminder_recurrence.js
//
// Recorrência do lembrete da meta:
//  - reminder_recurrence: texto "diario" | "semanal" ("diario" = todos os dias;
//    registros antigos sem o campo continuam valendo como "diario");
//  - reminder_days: texto com JSON de dias selecionados (["1","3","5"]),
//    domingo=0 até sábado=6 — usado quando a recorrência é "semanal".
//
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('health_goals')

    if (!col.fields.getByName('reminder_recurrence')) {
      col.fields.add(
        new SelectField({
          name: 'reminder_recurrence',
          values: ['diario', 'semanal'],
          maxSelect: 1,
        }),
      )
    }
    if (!col.fields.getByName('reminder_days')) {
      col.fields.add(new TextField({ name: 'reminder_days', max: 30 }))
    }

    app.save(col)
    console.log('0059: campos de recorrência do lembrete adicionados a health_goals')
  },
  (app) => {
    const col = app.findCollectionByNameOrId('health_goals')
    if (col.fields.getByName('reminder_days')) col.fields.removeByName('reminder_days')
    if (col.fields.getByName('reminder_recurrence')) col.fields.removeByName('reminder_recurrence')
    app.save(col)
  },
)
