// 0061: Check-in Rápido do Diário Emocional.
// Novo campo `type` em emotional_logs: 'completo' | 'rapido'.
// 'completo' é o check-in atual (Vida 360º + humor/energia/estresse).
// 'rapido' mede humor/energia/estresse + emoções presentes + texto livre,
// pode ocorrer várias vezes no mesmo dia (sem unique por data).
// Backfill: registros existentes passam a 'completo' (comportamento preservado).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('emotional_logs')

    const addFieldIfMissing = (field) => {
      try {
        if (!col.fields.getByName(field.name)) {
          col.fields.add(field)
        }
      } catch (_) {
        col.fields.add(field)
      }
    }

    // Tipo do check-in. Registros antigos = completos.
    addFieldIfMissing(
      new TextField({
        name: 'type',
      }),
    )

    app.save(col)

    // Backfill simples: tudo que está vazio vira 'completo'
    const colAfter = app.findCollectionByNameOrId('emotional_logs')
    const records = app.findRecordsByFilter('emotional_logs', "type = ''", '-created', 0, 0)
    for (let i = 0; i < records.length; i++) {
      const rec = records[i]
      rec.set('type', 'completo')
      app.save(rec)
    }

    // Indexes por tipo de consulta (sem unique de date — rápidos repetem o dia)
    try {
      colAfter.indexes = [
        'CREATE INDEX idx_emotional_logs_user_date ON emotional_logs (user, date DESC)',
        'CREATE INDEX idx_emotional_logs_user_type_date ON emotional_logs (user, type, date DESC)',
      ]
      app.save(colAfter)
    } catch (_) {
      // indexes já existentes — segue
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('emotional_logs')
    try {
      const f = col.fields.getByName('type')
      if (f) col.fields.remove(f)
    } catch (_) {}
    app.save(col)
  },
)
