// Historico de importacoes da planilha: guarda o que foi carregado e quando.
migrate(
  (app) => {
    const collection = new Collection({
      name: 'importacoes',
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
        { name: 'arquivo', type: 'text', max: 200 },
        { name: 'total_linhas', type: 'number', onlyInt: true },
        { name: 'rotina1', type: 'number', onlyInt: true },
        { name: 'rotina2', type: 'number', onlyInt: true },
        { name: 'rotina3', type: 'number', onlyInt: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
    })
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('importacoes')
    app.delete(collection)
  },
)
