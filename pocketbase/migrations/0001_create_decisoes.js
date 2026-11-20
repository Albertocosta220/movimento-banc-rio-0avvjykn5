// Decisoes tomadas na tela de revisao (rotina 3) e valores ja aplicados pelas rotinas 1 e 2.
// Cada registro e uma celula da BD: linha + campo -> valor.
migrate(
  (app) => {
    const collection = new Collection({
      name: 'decisoes',
      type: 'base',
      listRule: "@request.auth.id != '' && user_id = @request.auth.id",
      viewRule: "@request.auth.id != '' && user_id = @request.auth.id",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != '' && user_id = @request.auth.id",
      deleteRule: "@request.auth.id != '' && user_id = @request.auth.id",
      fields: [
        {
          name: 'user_id',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'linha', type: 'number', required: true, onlyInt: true, min: 1 },
        { name: 'campo', type: 'text', required: true, max: 40 },
        { name: 'valor', type: 'text', max: 500 },
        // rotina1 | rotina2 | manual
        { name: 'origem', type: 'text', max: 20 },
        // pendente | aplicado
        { name: 'estado', type: 'text', max: 20 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_decisoes_user_linha_campo` ON `decisoes` (`user_id`, `linha`, `campo`)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('decisoes')
    app.delete(collection)
  },
)
