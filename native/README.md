# Regicida em Unreal Engine 5.7.4

O cliente nativo usa a mesma mesa e as mesmas regras do cliente web. O jogo mantém o servidor autoritativo original em Node e os identificadores de ficha enviados em cada jogada. A cena e os controles são nativos da Unreal.

Para um pacote já compilado, leia o [guia de jogo](Guia.md). O pacote funciona sem o editor instalado. Para distribuir o jogo com o servidor e o Node.js incluídos, siga o [guia de releases Windows e Linux](RELEASES.md).

## Primeira execução a partir do projeto no Linux

Use a instalação compartilhada da Unreal. Por padrão os scripts procuram `$HOME/JellyGoNova/UE_5.7`. Para usar outra instalação, exporte `UE_ROOT` com a pasta que contém `Engine`. O projeto não contém uma cópia da engine.

Na raiz do repositório, com Node.js, npm e ImageMagick 7 (`magick`) disponíveis, execute

```bash
npm ci
native/Tools/prepare.sh
./jogar.sh
```

O primeiro comando instala as dependências dos três workspaces. O segundo compila o módulo do cliente e cria os materiais locais em `Content/Court`. Depois dessa preparação, basta rodar `./jogar.sh`. Passe `--materials` à preparação para reimportar as texturas após mudanças na arte. O script limita a compilação a duas ações simultâneas. Ajuste `UE_JOBS` se necessário.

As faces vêm de `client/public/assets/tiles`. A preparação lê a frente (JPEG com extensão .png) e o verso (PNG) e produz duas texturas PNG quadradas de 1024 pixels em `Intermediate/CourtArt`, preservando os originais. O material sobrepõe o brasão centralizado ao mapa claro. O mapa escuro recebe o brasão apenas quando uma ficha pública vira durante a Intriga. As duas faces das fichas ocultas ficam sem brasão, com aro neutro.

## Renderização

O pacote Linux inclui Vulkan SM6 e SM5. `Tools/optics.mjs` gera em tempo de preparação os mapas lineares de relevo, rugosidade e oclusão e o ambiente HDR usado nas reflexões. `Tools/materials.py` importa esses dados e cria os materiais. Após alterar a geração, execute `native/Tools/prepare.sh --materials`. Os dados intermediários e o cache de shaders podem ser reconstruídos.

O menu de vídeo oferece perfis de qualidade e um controle independente de sombras por hardware. O controle consulta as capacidades do dispositivo e da API em execução. A luz direcional principal usa sombras por ray tracing quando habilitada. As fontes locais preservam os mapas de sombra. A névoa volumétrica é calculada nos perfis Alto e Ultra. A profundidade de campo atua apenas no menu Ultra para manter todas as fichas em foco durante a partida. O monitor permanece no modo original do sistema. Em tela cheia, reduzir a resolução diminui a escala da cena 3D e mantém a interface nativa.

## Mesa

- **Jogar contra a IA** abre uma sala privada, com dois adversários por padrão. Em Opções, escolha entre um e cinco adversários, objetivo, mapa, câmera, música e movimento reduzido. Esta modalidade usa a regra multijogador com bots.
- **Criar mesa** abre uma sala de espera. Escolha a privacidade, o objetivo e a senha opcional. Compartilhe o mesmo endereço de servidor e o código. O anfitrião pode completar os lugares com bots.
- **Entrar em mesa** aceita o código de uma mesa privada ou a seleção na lista pública. Se trocar o endereço, clique em Conectar. Use Ctrl + V para colar o endereço completo.
- **Expansão** começa no centro da área virtual. Selecione o topo de uma das três pilhas, por clique ou pelas teclas 1, 2 e 3. Clique no sinal de adição do destino. A moldura de 6 × 6 se forma à medida que os aliados chegam.
- **Intriga** dura três rodadas. Selecione duas fichas claras vizinhas e clique outra vez na ficha que deve escurecer. O jogo envia ao servidor o destino dessa ficha após a troca. Ela fica imóvel, mas continua valendo pontos.
- **Coroação** ordena as seis Casas por objetivo. Se empatarem, o servidor calcula o mesmo objetivo só com as claras e depois usa a linha de sucessão.
- **Assassinato** recebe um voto secreto por participante. Para eliminar alguém são necessários um voto entre dois ou três participantes e dois votos entre quatro e seis. Se a regência for neutra, escolha a opção sem jogador. A Casa Regente sobrevivente vence. Se cair, ganha quem acertou o alvo e tem a maior pontuação entre os conspiradores, com vitória compartilhada se empatarem. As identidades são reveladas no desfecho.

**Atalhos.** C alterna a câmera, a roda do mouse muda o zoom, H esconde ou mostra a identidade. Botão direito cancela a escolha ou volta. F11 ou Alt + Enter dependem do modo de exibição da Unreal.

## Conexão

Por padrão o lançador abre o servidor local na porta 3097, restrito a este computador. Para aceitar pessoas na mesma rede, feche as janelas locais e inicie o anfitrião com

```bash
npm run build
REGICIDA_LAN=1 ./jogar.sh
```

O navegador de um convidado acessa `http://IP-DO-ANFITRIAO:3097`. Outro cliente nativo usa o mesmo endereço. Para um servidor já publicado com HTTPS e WebSockets, use `REGICIDA_SERVER=https://seu-dominio ./jogar.sh`. Todos devem usar o mesmo servidor atualizado. Veja [guia do servidor](../server/README.md). Nada é publicado automaticamente.

O assento do cliente nativo é recuperado após uma interrupção enquanto a sessão está aberta. Na saída voluntária a IA pode assumir a vaga em uma partida com outros humanos. O servidor mantém as salas em memória. Chat de texto e voz continuam no cliente web.

## Verificação

```bash
npm run build
node --test server/test/*.test.cjs
./jogar.sh -CourtTest -RenderOffscreen -Unattended -NoSound -stdout
```

O teste nativo de desenvolvimento inicia uma partida com duas IAs pelo servidor normal. Usa as mesmas ações de seleção, troca e voto do jogador e grava imagens em `Saved/Screenshots`. Encerra ao chegar ao resultado. Os testes de servidor cobrem os quatro objetivos, dois a seis jogadores, reconexão e desempates.

Para inspecionar o material no executável distribuído, rode `./Jogar.sh -CourtTest -CourtDetails -RenderOffscreen -ForceRes -Unattended` na pasta do pacote. O teste aproxima a câmera durante a Expansão e a Intriga e salva `expansao-detalhe.png` e `intriga-detalhe.png` em `~/.config/Epic/Regicida/Saved/Screenshots`. A partida continua automaticamente após cada captura.

Para comparar perfis na versão Shipping, forneça o caminho do pacote e uma pasta destinada ao diagnóstico. O script abre o mesmo lançador do jogo em modo fora da tela, sem alterar as preferências pessoais. Os dois primeiros comandos jogam uma partida inteira contra duas IAs. O terceiro alterna as opções pelo painel, aguarda a reversão automática e verifica o estado.

```bash
native/Tools/benchmark.sh /caminho/para/Regicida /pasta/dos/testes raster 3840 2160
native/Tools/benchmark.sh /caminho/para/Regicida /pasta/dos/testes rt 3840 2160
native/Tools/benchmark.sh /caminho/para/Regicida /pasta/dos/testes video 3840 2160
```

Cada execução cria um diretório isolado com um relatório em `Saved/benchmark.txt`, capturas em `Saved/Screenshots` e um resultado de partida ou de vídeo. O relatório mede o intervalo real entre chamadas ao HUD. Para comparar desempenho sem o custo de salvar imagens, use `COURT_TIMING_ONLY=1` antes dos comandos `raster` e `rt`. A taxa de quadros está limitada a 60. As medições incluem animações e esperas e podem refletir outras tarefas do computador. Os tempos não isolam a GPU nem representam a latência de exibição.

## Empacotamento Linux

Na raiz, após a preparação, execute `native/Tools/package.sh /caminho/para/Regicida`. Use uma pasta destinada apenas à saída do jogo. O script prepara a versão Shipping, empacota o servidor e o cliente web e cria `Jogar.sh` ao lado do guia. Distribua a pasta inteira. O servidor usa Node.js 18+ do sistema. Para o teste com duas instâncias, inicie uma com `-CourtTest -CourtHost` e a outra com `-CourtTest -CourtJoin=ABCDE`, substituindo ABCDE pelo código da sala. Ambas usam a mesma porta. A versão empacotada registra os resultados em `~/.config/Epic/Regicida/Saved/court-host.txt` e `court-peer.txt`.

## Recursos

A adaptação usa os brasões fornecidos em `client/public/assets/houses` e a lógica do repositório de Isac. O jogo de tabuleiro é de [Roberto Pinheiro](https://pinheirobg.com/portfolio/regicida/). Os mapas e o veio da madeira foram gerados para esta versão. As geometrias são construídas pelo código em `Source/Regicida`. A trilha e os efeitos têm um [gerador local](../tools/sound/). Cinzel e Lato acompanham as licenças OFL em `assets/fonts`.
