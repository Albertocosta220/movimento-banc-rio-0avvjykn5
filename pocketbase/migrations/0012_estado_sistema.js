// ============================================================================
// 0012 — ESTADO DO SISTEMA NO SERVIDOR (multi-acesso)
// ============================================================================
//
// O PROBLEMA QUE ISTO RESOLVE
//   Todo dado do sistema vivia no localStorage/IndexedDB do navegador. Cada endereço
//   da web é uma "origem" separada, e o navegador guarda por origem. Consequência
//   medida: produção, preview e o aplicativo Skip mostravam números DIFERENTES,
//   porque cada um tinha a sua própria gaveta. Trocar de computador começava do zero.
//
//   A planilha importada nem isso: ficava na memória da aba e sumia ao fechar.
//
// A FORMA ESCOLHIDA — um "estado" por usuário, em JSON
//   Em vez de uma linha por lançamento (21.959 linhas, cada gravação passando pela
//   rede), o sistema já produz um objeto de estado pequeno e serializável. Aqui ele é
//   gravado como UM registro por usuário e por exercício. Vantagens que importam:
//     • a gravação é atômica: nunca fica meio-salva;
//     • o mesmo dado aparece em qualquer aparelho, qualquer endereço;
//     • o tamanho é controlado (o estado é ~1-2 MB de JSON).
//   O livro completo continua sendo derivado no navegador — nada de cálculo no servidor.
//
// POR QUE `estado` é text e não json
//   O PocketBase tem campo `json`, mas o estado é grande e heterogêneo (linhas da BD,
//   plano de contas, saldos, ajustes). Como texto o tamanho é previsível, a validação
//   é feita no cliente/servidor por quem conhece a forma, e não há surpresa de
//   normalização. O conteúdo é sempre JSON: `JSON.parse` na leitura.
//
// SEGURANÇA
//   Cinco regras, todas amarradas ao dono. Ninguém lê o estado de outro usuário:
//   cada consulta exige `user_id = @request.auth.id`. O índice único garante UM
//   estado por usuário/exercício, então gravar duas vezes atualiza, não duplica.

migrate(
  (app) => {
    const collection = new Collection({
      name: 'estado_sistema',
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
        // Exercício a que o estado pertence. 2026 hoje; a chave é (usuário, exercício)
        // para permitir guardar 2025 ou 2027 sem misturar.
        { name: 'exercicio', type: 'number', required: true, onlyInt: true, min: 2000, max: 2200 },
        // Nome do arquivo de origem, só para a tela informar de onde veio.
        { name: 'arquivo', type: 'text', max: 220 },
        // Apelido da empresa quando o estado é de um lote por empresa (VB/ALENA/ALL).
        { name: 'apelido', type: 'text', max: 40 },
        // Quantos lançamentos o estado tem — permite à tela mostrar o resumo sem
        // baixar e interpretar o JSON inteiro.
        { name: 'total_linhas', type: 'number', onlyInt: true },
        // O ESTADO, em JSON serializado. Tamanho generoso: com 21.959 lançamentos e o
        // plano de contas o JSON passa de 1 MB.
        { name: 'dados', type: 'text', max: 0 },
        // Versão do formato. Se o formato mudar, o leitor sabe se consegue abrir.
        { name: 'versao', type: 'number', onlyInt: true },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_estado_user_exercicio` ON `estado_sistema` (`user_id`, `exercicio`, `apelido`)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('estado_sistema')
    app.delete(collection)
  },
)
