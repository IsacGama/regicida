# Regicida

Jogo de estratégia e blefe para 2 a 6 participantes. O cliente 3D em Unreal Engine 5.7.4 e o cliente web compartilham o servidor de partidas. É possível jogar contra a IA ou combinar pessoas e bots na mesma mesa.

[![Testes no Linux e Windows](https://github.com/IsacGama/regicida/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/IsacGama/regicida/actions/workflows/ci.yml)

## Versão 3D

- **Downloads** · Consulte as [releases](https://github.com/IsacGama/regicida/releases). Quando uma versão estiver disponível, extraia o arquivo da sua plataforma e abra `Jogar.cmd` no Windows ou `./Jogar.sh` no Linux. Os arquivos “Source code” contêm apenas os fontes.
- **Primeira partida** · Selecione **Jogar contra a IA**. Consulte o [guia da mesa](native/Guia.md) para os controles, regras e convites.
- **Distribuição** · Veja como [criar e validar os pacotes nativos](native/RELEASES.md) com o GitHub Actions.
- **Desenvolvimento** · Consulte a [preparação do projeto Unreal](native/README.md) e o [protocolo de partidas](server/README.md). As instruções de instalação web abaixo continuam válidas.
- **Verificação** · Com as dependências instaladas, execute `npm test` para compilar os três workspaces e validar regras e conexões.

---

## Índice

- [Visão Geral](#visão-geral)
- [Mecânicas de Jogo](#mecânicas-de-jogo)
- [Arquitetura](#arquitetura)
- [Pré-requisitos](#pré-requisitos)
- [Instalação e Execução](#instalação-e-execução)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [Variáveis de Ambiente](#variáveis-de-ambiente)
- [Fluxo do Jogo](#fluxo-do-jogo)
- [Casas](#casas)
- [Objetivos](#objetivos)
- [Chat e Voz](#chat-e-voz)
- [Build para Produção](#build-para-produção)

---

## Visão Geral

**Regicida** é um jogo de estratégia e blefe em que cada jogador controla secretamente uma Casa (Avondale, Bearh, Drave, Gantis, Halvern ou Naghar). O objetivo é posicionar as fichas da sua Casa no tabuleiro de forma que sua Casa vença pelo critério do modo de jogo escolhido — sem que os outros jogadores descubram qual Casa você representa.

**Stack:**

- **Backend:** Node.js · Express · Socket.IO · TypeScript
- **Frontend:** React 18 · Vite · Socket.IO Client · TypeScript
- **Monorepo:** npm workspaces (`shared`, `server`, `client`)
- **Chat:** AES-256-GCM end-to-end encrypted via Web Crypto API
- **Voz:** WebRTC peer-to-peer com sinalização via Socket.IO

---

## Mecânicas de Jogo

### Fichas

- Existem **36 fichas** no total: 6 por Casa (A–F)
- Cada ficha tem **dois lados**: claro (face da Casa visível) e escuro (face virada)
- Uma ficha virada ao lado escuro é **imune** a ações de intriga futuras

### Formação do Tabuleiro

O tabuleiro **não tem moldura fixa** — ele se forma dinamicamente:

- A **primeira ficha não tem posição**: ela é simplesmente a origem do tabuleiro
- Cada ficha seguinte deve encostar (ortogonalmente) em alguma já colocada
- O retângulo que envolve as fichas **nunca pode passar de 6×6**: quando uma
  linha ou coluna atinge 6 fichas de extensão, aquela dimensão trava e o
  tabuleiro só cresce na outra
- Com as 36 fichas colocadas, o resultado é sempre um 6×6 completamente
  preenchido — e é sobre esse retângulo final que centro e borda são medidos

### Pilhas

- As fichas são embaralhadas em **3 pilhas** de 12 face para baixo
- A ficha do topo de cada pilha fica visível para todos os jogadores
- Na fase de Expansão, você escolhe uma pilha e coloca a ficha visível no tabuleiro

### Trilha de Pontuação

A pontuação fica ao redor do tabuleiro em 7 posições:

```
              [ 2 ]
  [ 3 ]                 [ 1 ]
  [ 4 ]    TABULEIRO    [ 0 ]

       [ 5 ]       [ 6 ]
```

A versão web mostra a pontuação em uma trilha. Na mesa 3D, os brasões à direita indicam a ordem de sucessão. A tela de coroação permite comparar os pontos de cada Casa, incluindo a contagem só de fichas claras.

---

## Arquitetura

```
regicida/
├── shared/   → Tipos TypeScript compartilhados (entidades, eventos, estado)
├── server/   → API + WebSocket (Express + Socket.IO)
├── client/   → Interface do jogo (React + Vite)
└── native/   → Cliente 3D Linux (Unreal Engine 5.7.4, C++)
```

O `shared` é compilado primeiro e os outros dois pacotes o consomem como dependência local via npm workspaces. Em desenvolvimento, o client aponta diretamente para o source TypeScript do shared via alias do Vite.

**Portas padrão:**

| Serviço | Porta |
|---------|-------|
| Server (HTTP + WebSocket) | 3001 |
| Client (Vite dev server) | 3000 |

O Vite faz proxy automático de `/socket.io` para `localhost:3001` em desenvolvimento — nenhuma configuração adicional é necessária.

---

## Pré-requisitos

- **Node.js** v18 ou superior
- **npm** v9 ou superior (suporte a workspaces)

---

## Instalação e Execução

### 1. Instalar dependências

Na raiz do projeto:

```bash
npm install
```

Ou, se preferir usar o script do monorepo:

```bash
npm run install:all
```

Isso instala as dependências de todos os workspaces (`shared`, `server`, `client`) de uma vez.

### 2. Rodar em desenvolvimento

```bash
npm run dev
```

Isso inicia server e client em paralelo com saída colorida:

Antes de subir os serviços, o script faz o build inicial do `shared` para garantir os arquivos em `shared/dist`.
Depois disso, ele inicia os três workspaces em paralelo com saída colorida:

- **Shared (watch)** → recompila tipos/artefatos compartilhados em tempo real
- **Server** → `http://localhost:3001`
- **Client** → `http://localhost:3000`

Para rodar separadamente:

```bash
npm run dev:server   # só o servidor
npm run dev:client   # só o cliente
```

### 3. Abrir o jogo

Acesse `http://localhost:3000` no navegador. Para jogar multiplayer local, outros jogadores acessam o mesmo endereço na mesma rede (substitua `localhost` pelo IP da máquina).

---

## Estrutura do Projeto

```
regicida/
│
├── package.json              # Workspace root (scripts: dev, build)
├── tsconfig.base.json        # Config TypeScript base compartilhada
│
├── shared/
│   └── src/
│       └── types/
│           ├── constants.ts  # BOARD_SIZE, HOUSES, HOUSE_NAMES, HOUSE_ASSET_NAMES
│           ├── entities.ts   # HouseId, AllyTile, Board, Objective, Player, GamePhase…
│           ├── events.ts     # Payloads e interfaces de eventos Socket.IO
│           └── state.ts      # ServerGameState, ClientGameState, CoronationResult…
│
├── server/
│   └── src/
│       ├── index.ts          # Entry point — Express + Socket.IO na porta 3001
│       ├── app.ts            # Configuração Express + CORS
│       ├── game/
│       │   ├── GameManager.ts     # Gerencia todas as salas ativas + limpeza automática
│       │   ├── GameInstance.ts    # Estado de uma sala + máquina de estados do jogo
│       │   ├── board.ts           # Utilitários do tabuleiro (BFS, adjacência, grupos)
│       │   ├── succession.ts      # Linha de sucessão (desempate)
│       │   └── phases/
│       │       ├── setup.ts       # Inicialização: fichas, pilhas, casas, ordem de turnos
│       │       ├── expansion.ts   # Colocar fichas das pilhas no tabuleiro
│       │       ├── intrigue.ts    # Trocar fichas adjacentes + virar lado escuro
│       │       ├── coronation.ts  # Calcular pontuação por objetivo
│       │       └── assassination.ts # Votação para eliminar o regente
│       └── socket/
│           ├── index.ts      # Handlers de todos os eventos Socket.IO
│           └── emitters.ts   # projectState() + emitAll() (projeção por jogador)
│
└── client/
    └── src/
        ├── App.tsx           # Componente raiz — lobby vs jogo
        ├── socket/
        │   └── socket.ts     # Instância do Socket.IO client
        ├── store/
        │   └── gameStore.ts  # useReducer com todas as ações do jogo
        ├── hooks/
        │   └── useVoiceChat.ts  # Hook WebRTC (peers, ICE, detecção de fala)
        ├── crypto/
        │   └── chat.ts       # AES-256-GCM encrypt/decrypt para chat E2EE
        ├── components/
        │   ├── lobby/        # Tela inicial: criar/entrar/buscar salas
        │   ├── hud/          # HUD, identidade da casa, sala de espera, jogadores
        │   ├── board/        # Tabuleiro 6×6, células, fichas, trilha de pontuação
        │   ├── phases/       # Painéis de cada fase (expansão, coroação, assassinato)
        │   ├── chat/         # Chat criptografado
        │   ├── voice/        # Widget de voz (WebRTC)
        │   └── shared/       # ErrorToast, PhaseMessage
        ├── styles/
        │   ├── global.css    # Variáveis, reset, lobby, componentes base
        │   ├── board.css     # Tabuleiro, células, trilha de pontuação
        │   ├── tiles.css     # Fichas (animações: entrada, flip, troca)
        │   ├── hud.css       # HUD, identidade, jogadores
        │   ├── phases.css    # Painéis de fase, pilhas
        │   ├── lobby_room.css # Sala de espera (casas, objetivo, código)
        │   ├── voice.css     # Widget de chat de voz
        │   └── chat.css      # Widget de chat
        └── public/
            └── assets/
                ├── board/    # Imagens de fundo por objetivo (center_control.jpg, etc.)
                ├── houses/   # Brasões das casas (avondale_house.png, etc.)
                └── tiles/    # Frente e verso das fichas (front_tile.png, back_tile.png)
```

---

## Variáveis de Ambiente

Crie um arquivo `.env` na pasta `server/` se precisar sobrescrever as portas padrão:

```env
# server/.env
PORT=3001
```

No cliente, o servidor é detectado automaticamente (mesma origem) por padrão. Só defina `VITE_SERVER_URL` se frontend e backend estiverem em domínios/hosts diferentes:

```env
# client/.env
VITE_SERVER_URL=https://seu-servidor.com
```

---

## Fluxo do Jogo

```
LOBBY → SETUP → EXPANSION → INTRIGUE → CORONATION → ASSASSINATION → FINISHED
```

| Fase | Descrição |
|------|-----------|
| **LOBBY** | Anfitrião cria sala, jogadores entram. Host escolhe objetivo e inicia. |
| **SETUP** | Servidor atribui casas, cria 36 fichas, monta 3 pilhas, sorteia ordem. |
| **EXPANSION** | Em turnos, cada jogador escolhe uma pilha e coloca a ficha no tabuleiro (adjacente a alguma existente, respeitando o limite dinâmico de 6×6). Repete até as 36 fichas estarem no tabuleiro. |
| **INTRIGUE** | Cada jogador recebe 3 ações. Uma ação = trocar duas fichas adjacentes + virar uma delas ao lado escuro. Fichas já no lado escuro são imunes. |
| **CORONATION** | Pontuação calculada pelo objetivo da partida. Vencedor é coroado regente. Desempate: pontuação só de fichas claras → ordem de sucessão. |
| **ASSASSINATION** | Cada participante indica quem representa a Casa Regente ou aponta uma regência neutra. Um acerto derruba o regente em mesas com até três pessoas, dois nas demais. Se cair, vence quem acertou e soma mais pontos, com vitória compartilhada em empate. Se sobreviver, vence seu representante. Se for neutra e sobreviver, ninguém vence. |
| **FINISHED** | Resultado final revelado a todos. |

### Regras de Pontuação por Objetivo

| Objetivo | Critério |
|----------|----------|
| **Controle do Centro** | Mais fichas na região interna 4×4 do tabuleiro |
| **Domínio das Bordas** | Mais fichas no perímetro (20 células da borda) |
| **Maior Grupo** | Maior grupo de fichas ortogonalmente conectadas |
| **Mais Dispersão** | Mais grupos isolados (3 fichas separadas = 3 pts; 1 grupo de 3 = 1 pt) |

### Linha de Sucessão

Sorteada ao início de cada partida, define a **ordem de desempate** na coroação. A trilha ao redor do tabuleiro mostra visualmente essa ordem: todas as fichas das Casas ficam na posição 0 antes do jogo começar; após a coroação, migram para as posições correspondentes às suas pontuações (0–6).

### Limpeza Automática de Salas

| Condição | Tempo |
|----------|-------|
| Sala vazia (todos desconectados) | 5 minutos |
| Partida finalizada | 15 minutos |

Com outra pessoa presente, o jogador tem 45 segundos para retomar seu lugar. Depois, a vaga na sala de espera é liberada ou uma IA assume na partida em andamento até o retorno. A sala vazia em andamento volta a funcionar se alguém reconectar dentro de cinco minutos. Veja os [detalhes de reconexão](server/README.md).

---

## Casas

| ID | Casa | Arquivo de Asset |
|----|------|-----------------|
| A | Avondale | `avondale_house.png` |
| B | Bearh | `bearh_house.png` |
| C | Drave | `drave_house.png` |
| D | Gantis | `gantis_house.png` |
| E | Halvern | `halvern_house.png` |
| F | Naghar | `naghar_house.png` |

Cada Casa tem uma cor associada (definida em `--house-a` … `--house-f` no CSS) usada em bordas, indicadores e trilha de pontuação.

---

## Objetivos

Os boards visuais ficam em `client/public/assets/board/`:

| Chave | Arquivo |
|-------|---------|
| `center_control` | `center_control.jpg` |
| `outer_border` | `outer_border.jpg` |
| `largest_group` | `largest_group.jpg` |
| `most_dispersion` | `most_dispersion.jpg` |

O board selecionado aparece como fundo do tabuleiro durante a partida. O objetivo pode ser escolhido na criação da sala ou alterado pelo anfitrião na sala de espera. Escolher "Aleatório" sorteia um objetivo imediatamente — todos veem qual foi sorteado.

---

## Chat e Voz

### Chat (E2EE)

- Mensagens são criptografadas no cliente com **AES-256-GCM** antes de sair da máquina
- A chave é derivada do `roomId` via **PBKDF2** — o servidor nunca tem acesso ao texto plano
- Ícone de cadeado confirma que a conversa é end-to-end encrypted

### Voz (WebRTC)

- Áudio **peer-to-peer** direto entre os jogadores (sem servidor de mídia)
- O Socket.IO serve apenas como canal de **sinalização** (troca de SDP offer/answer e candidatos ICE)
- Servidores STUN públicos do Google para travessia de NAT (~85% dos casos)
- Para ambientes com NAT restritivo, configure um servidor TURN externo (ex: Metered.ca, Cloudflare TURN) e sirva as credenciais via endpoint `/api/turn-credentials`
- Indicador de fala em tempo real via `AudioContext + AnalyserNode`

---

## Build para Produção

```bash
npm run build
```

Isso compila na ordem:

1. `shared` → `shared/dist/`
2. `server` → `server/dist/`
3. `client` → `client/dist/` (bundle estático servido pelo próprio Express)

Para rodar o servidor em produção:

```bash
node server/dist/index.js
```

O servidor Express também serve arquivos estáticos ou você pode configurar nginx/Caddy para servir o `client/dist/` e fazer proxy do Socket.IO para o Node.

### Deploy com Docker (imagem única: server + client)

O projeto inclui `Dockerfile` multi-stage e `docker-compose.yml` na raiz.

Arquitetura em produção:

- A imagem `regicida` contém **backend + frontend buildado**.
- O Node/Express escuta internamente na porta `3001` (não publicada externamente).
- O Caddy é o único ponto de entrada público (`80/443`) e faz proxy para `regicida:3001`.
- Frontend e backend ficam na **mesma origem** (incluindo Socket.IO), então não precisa expor `3000` em produção.

Configurar domínio (opcional):

1. Copie `.env.example` para `.env`
2. Defina `DOMAIN=seu-dominio.com`

Build da imagem:

```bash
npm run docker:build
```

Subir o container:

```bash
npm run docker:up
```

Parar/remover:

```bash
npm run docker:down
```

Após subir, acesse:

- Local: `http://localhost`
- Com domínio: `https://seu-dominio.com`

### Deploy no Kubernetes (cluster próprio)

Para o cluster single-node com ingress-nginx + cert-manager (`letsencrypt-prod`),
os manifests estão em `k8s/deploy.yaml` (Namespace + Deployment + Service +
Ingress com TLS em `regicida.isacgama.tech`).

Sem registry: a imagem é buildada local e importada direto no containerd do node:

```bash
docker build -t regicida:latest .
docker save regicida:latest -o /tmp/regicida.tar
sudo ctr -n k8s.io images import /tmp/regicida.tar
kubectl apply -f k8s/deploy.yaml
# em updates de imagem:
kubectl -n regicida rollout restart deployment/regicida
```

Réplica única por design (o estado das salas vive em memória no processo).

### Deploy no EasyPanel (Traefik externo)

Se o EasyPanel já gerencia domínio/HTTPS via Traefik, **não use o Caddy interno**.

Use o arquivo `docker-compose.easypanel.yml`, que sobe apenas o serviço `regicida` na porta interna `3001`.

Passos:

1. No EasyPanel, use o compose `docker-compose.easypanel.yml`.
2. Configure o domínio na UI do EasyPanel.
3. Defina a porta do app como `3001`.

Scripts locais equivalentes:

```bash
npm run docker:up:easypanel
npm run docker:down:easypanel
```

---

## Licença

Projeto privado. Todos os direitos reservados.
