//
// 0057_health_goals.js
//
// Nova coleção health_goals: metas diárias de hábitos (atividades, bebidas,
// rotina de sono, etc.) que o cliente — ou a clínica em seu nome — cadastra.
// O cruzamento com o que foi lançado (health_metrics) é feito no app.
//
// Regras de acesso (mesmo padrão de reminders/health_metrics):
//  - cliente lê/edita/exclui as PRÓPRIAS metas;
//  - profissional lê TODAS (painel) e cria/edita/exclui as dos pacientes.
//
migrate(
  (app) => {
    let goals = null
    try {
      goals = app.findCollectionByNameOrId('health_goals')
    } catch (_) {
      goals = null
    }
    if (goals) return

    const collection = new Collection({
      name: 'health_goals',
      type: 'base',
      listRule:
        "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'profissional')",
      viewRule:
        "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'profissional')",
      createRule: "@request.auth.id != ''",
      updateRule:
        "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'profissional')",
      deleteRule:
        "@request.auth.id != '' && (user = @request.auth.id || @request.auth.role = 'profissional')",
      fields: [
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'created_by',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'category',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'agua',
            'atividade',
            'sono',
            'cafe',
            'meditacao',
            'alcool',
            'sauna',
            'passos',
            'calorias',
            'distancia',
          ],
        },
        { name: 'title', type: 'text', required: false, max: 120 },
        { name: 'target_value', type: 'number', required: true },
        { name: 'unit', type: 'text', required: false, max: 24 },
        {
          name: 'period',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['daily'],
        },
        { name: 'active', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_health_goals_user ON health_goals (user)',
        'CREATE INDEX idx_health_goals_user_active ON health_goals (user, active)',
      ],
    })
    app.save(collection)
    console.log('0057: coleção health_goals criada')
  },
  (app) => {
    try {
      const goals = app.findCollectionByNameOrId('health_goals')
      app.delete(goals)
    } catch (_) {
      // nada a reverter
    }
  },
)
