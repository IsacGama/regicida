# Servidor de partidas

O servidor mantém as mesas em memória e decide se cada jogada é válida. O cliente usa Socket.IO 4 na mesma origem de HTTP. A porta padrão é 3001. O endpoint `GET /health` responde quando o serviço está ativo.

## Abrir o jogo no Linux

Na raiz do projeto, execute `./jogar.sh`. O lançador espera o módulo nativo já compilado para Unreal Engine 5.7.4. Por padrão ele procura o editor em `~/JellyGoNova/UE_5.7/Engine/Binaries/Linux/UnrealEditor`. Para escolher outra instalação ou um jogo empacotado, use uma das opções abaixo.

```sh
UE_ROOT=/caminho/UE_5.7 ./jogar.sh
REGICIDA_BIN=/caminho/Regicida.sh ./jogar.sh
```

A partida local requer Node.js, npm, curl e flock. Se faltar a pasta `node_modules`, o primeiro lançamento executa `npm ci`. O script só compila `shared` e `server` quando necessário. O cliente web é opcional e pode ser compilado separadamente com `npm run build -w client`.

O lançador usa `http://127.0.0.1:3097`. Para escolher outra porta, use `REGICIDA_PORT=3098 ./jogar.sh`. Abra o script em dois terminais com a mesma porta para testar duas janelas. Crie uma mesa em uma e informe o código na outra. O servidor automático termina quando a última janela local fecha. Um servidor Regicida já em execução nessa porta é reutilizado e continua ativo.

### Jogar em rede

Na máquina anfitriã, inicie a primeira janela com `REGICIDA_LAN=1 ./jogar.sh`. Essa opção faz o servidor escutar em todas as interfaces IPv4. Se já houver uma instância apenas local, feche as janelas locais primeiro ou escolha outra porta. Compartilhe o IP da máquina na rede e o código da sala. O anfitrião precisa manter uma janela aberta e permitir conexões TCP à porta escolhida na rede local.

Na outra máquina, substitua o IP do exemplo pelo endereço da máquina anfitriã.

```sh
REGICIDA_SERVER=http://192.168.1.20:3097 ./jogar.sh
```

Com `REGICIDA_SERVER`, o cliente se conecta diretamente ao endereço informado, sem iniciar um servidor. Também aceita um endereço HTTPS com proxy WebSocket configurado para `/socket.io/`. Para hospedar uma partida que continue mesmo com o anfitrião fora do jogo, inicie o servidor manualmente com `REGICIDA_BIND=0.0.0.0 PORT=3097 node server/dist/index.js` após a compilação.

## Rodar e testar

Execute na raiz do repositório, com as dependências instaladas via `npm ci`.

```sh
npm run build -w shared
npm run build -w server
node --test server/test/*.test.cjs
node server/dist/index.js
```

Os testes usam os pacotes `shared/dist` e `server/dist`. Os testes de rede sobem o serviço em uma porta local livre e usam conexões independentes.

## Integrar um cliente

O contrato TypeScript de mensagens fica em [events.ts](../shared/src/types/events.ts). [ClientGameState](../shared/src/types/state.ts) descreve a projeção privada que chega em `game_state`.

1. Conecte o Socket.IO e registre os ouvintes de `error`, `game_state` e `room_created`. Envie `create_room` com `displayName`, `isPublic` e, se desejar, `objective` ou `password`. Para entrar, envie `join_room` com `roomId`, `displayName` e a senha se houver.
2. O anfitrião pode mudar o objetivo com `change_objective`, adicionar uma IA por `add_bot` e iniciar com `start_game`. Envie `roomId` em todos os eventos de mesa. São necessários de dois a seis participantes, incluindo as IAs.
3. Em `EXPANSION`, habilite `play_expansion` quando `currentTurnPlayerId` for igual a `myId`. A pilha tem índice 0 a 2. `pileCounts` conta apenas as fichas ocultas. A ficha visível está em `visibleTiles`. A primeira posição é [5, 5] na grade virtual de 11 × 11. A fronteira cresce até um retângulo de 6 × 6. A [lógica compartilhada](../shared/src/logic/board.ts) calcula os destinos permitidos.
4. Em `INTRIGUE`, envie `play_intrigue` com `action: {posA, posB, flipPos}`. Todas as posições usam [linha, coluna]. `flipPos` indica onde estará a ficha que vai escurecer **depois** da troca. Use os IDs persistentes das fichas para animar apenas as alterações confirmadas pelo servidor.
5. A coroação é calculada ao terminar a última troca. Mostre o resultado de `coronationResult` na entrada de `ASSASSINATION`. A Casa Regente é pública, e a identidade de quem a representa permanece secreta até `FINISHED`.
6. Envie `vote_assassination` com `targetPlayerId` de outro jogador ou `neutral` quando `hasNeutralHouses` for verdadeiro. Bloqueie um segundo voto quando `hasVoted` for verdadeiro. Em `FINISHED`, leia `assassinationResult` para mostrar votos, eliminados e vencedores.

## Retomar e sair

Guarde `roomId`, nome e `reconnectToken` da própria sessão em armazenamento privado por janela. Ao reconectar, envie `join_room` incluindo o token. Atualize todos os IDs de jogadores com o novo `game_state`, pois `myId` muda. Os códigos `NO_ROOM` e `RECONNECT_FAILED` encerram a tentativa. Evite registrar o estado completo em logs, pois contém o token e a Casa do jogador.

Com outra pessoa conectada, uma interrupção reserva o lugar por 45 segundos. Depois disso a mesa de espera libera o assento. Em jogo, uma IA assume o turno ou voto pendente e `players[].isAutoPlaying` fica ativo até o retorno da pessoa. Sem pessoas conectadas, a partida pausa e expira em cinco minutos. Reiniciar o servidor encerra as mesas.

Em uma saída intencional, envie `leave_room` antes de apagar o token e voltar ao menu. O assento é liberado na sala de espera ou transferido à IA imediatamente durante uma partida com outras pessoas.
