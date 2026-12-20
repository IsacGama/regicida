# Regicida · Guia de mesa

**Linux e Windows x64 · Unreal Engine 5.7.4 · 2 a 6 participantes**

## Primeira partida

Extraia o pacote inteiro antes de jogar. Os arquivos de release incluem o jogo, o servidor local, o cliente web e o Node.js. Mantenha todas as pastas juntas. A Unreal Engine e o npm só são necessários para desenvolvimento.

- **Linux** · Abra o terminal na pasta deste guia e execute `./Jogar.sh`. O jogo usa Vulkan. A mesa local requer `curl` e `flock`.
- **Windows** · Abra `Jogar.cmd` na pasta deste guia. Se faltarem componentes de execução, rode o instalador em `Windows\Engine\Extras\Redist\en-us`, quando incluído. Para jogar com o perfil máximo, abra o PowerShell nesta pasta e execute `.\Jogar.cmd -CourtUltra -CourtRTX`. Se houver incompatibilidade com DirectX 12, tente `.\Jogar.cmd -d3d11 -windowed -ResX=1440 -ResY=810`.

Os exemplos com `./Jogar.sh` neste guia usam o terminal Linux. No Windows, substitua por `.\Jogar.cmd`. Para definir uma variável, use, por exemplo, `$env:REGICIDA_LAN = '1'` no PowerShell antes de iniciar o jogo.

Escolha **Jogar contra a IA**. Você começa com dois adversários. Para mudar isso, entre antes em **Opções** e escolha de uma a cinco IAs. Essa opção usa as regras de uma mesa multijogador. Você também pode escolher o objetivo ou deixar o jogo sorteá-lo.

Sua Casa aparece à direita. Só você sabe qual é. Tente fazê-la chegar ao trono sem se denunciar. Se outra Casa ganhar, ainda dá para vencer descobrindo quem a representa.

## Imagem e desempenho

Entre em **Opções → Vídeo** pelo menu ou durante a partida. A primeira abertura usa a resolução do monitor em tela cheia sem bordas. Em uma tela 4K, selecione **3840 × 2160**, escolha **Ultra** e clique em **Aplicar**. Você tem 15 segundos para clicar em **Manter e salvar** ou pressionar **Enter**. **Esc** restaura a configuração anterior.

Para começar direto no perfil máximo, use o atalho local **Regicida Ultra** ou execute `./Jogar.sh -CourtUltra -CourtRTX`. Ele pede a resolução nativa em tela cheia e liga as sombras por hardware quando disponíveis. Para voltar a usar a última configuração que você salvou, inicie pelo atalho comum **Regicida**.

| Perfil | O que muda |
| --- | --- |
| Leve | Mantém as sombras principais com menos detalhe e desativa a névoa volumétrica. |
| Alto | Acrescenta luz volumétrica e sombras de contato. |
| Ultra | Acrescenta sombras locais das velas, reflexos de tela, sombras principais mais detalhadas e profundidade de campo no menu. |

Em **Sombras por ray tracing**, escolha **Ligadas** para calcular por hardware a sombra da luz principal. Essa opção depende da GPU, do driver e do suporte a Shader Model 6 em Vulkan ou DirectX 12. As velas usam mapas de sombra. Se o desempenho cair, experimente primeiro desligar o ray tracing e depois reduzir a resolução 3D para 2560 × 1440. Em tela cheia, o texto e os controles permanecem na resolução do monitor. No modo janela, o tamanho precisa caber na área disponível.

Para abrir uma janela menor uma única vez, execute `./Jogar.sh -windowed -ResX=1440 -ResY=810`. Se houver incompatibilidade ao iniciar, use `./Jogar.sh -sm5 -windowed -ResX=1440 -ResY=810` para abrir com o renderizador sem ray tracing.

## Como jogar

1. **Expansão** · Na sua vez, clique no topo de uma das três pilhas e escolha um destino marcado com **+**. Você pode jogar fichas de qualquer Casa. As 36 fichas formarão um quadrado de 6 × 6.
2. **Intriga** · Escolha duas fichas claras vizinhas, na horizontal ou na vertical. Clique novamente **na ficha que vai escurecer**. As duas trocam de lugar. A ficha escura fica bloqueada e continua pontuando. São três rodadas.
3. **Coroação** · Confira os pontos e a Casa Regente. Em empate, o jogo reaplica o objetivo contando apenas as fichas claras. Se persistir, vale a linha de sucessão da esquerda para a direita.
4. **Assassinato** · Vote em quem você acha que representa a Casa Regente. Escolha **Casa sem jogador** se achar que ela é neutra. A regência cai com um acerto em mesas de dois ou três participantes, ou dois acertos em mesas de quatro a seis. Entre quem acertou, vence a maior pontuação, com vitória compartilhada em empate. Se a regência sobreviver, vence seu representante. Se for neutra e sobreviver, ninguém vence.

| Objetivo | O que a sua Casa deve fazer |
| --- | --- |
| Centro | Colocar mais fichas nas 16 posições internas. |
| Bordas | Ocupar o perímetro do tabuleiro. |
| Maior grupo | Unir o máximo de fichas em um único grupo. |
| Dispersão | Formar o máximo de grupos separados. Uma ficha isolada já vale um grupo. |

Nos grupos, diagonais não conectam fichas.

## Controles

| Ação | Controle |
| --- | --- |
| Selecionar pilha | Clique ou teclas **1**, **2**, **3** |
| Colocar, trocar ou virar | Clique esquerdo |
| Cancelar seleção | Clique direito |
| Alternar vista aérea e perspectiva | **C** |
| Aproximar e afastar | Roda do mouse |
| Esconder ou revelar sua Casa | **H** |

Em **Opções → Mesa e som**, alterne entre os mapas **Costa do Reino** e **Mar das Estrelas**, reduza as animações ou ajuste a música e os efeitos. O mapa muda a aparência da sua mesa. O objetivo define como todos pontuam.

## Jogar com outras pessoas

**No mesmo computador** · Abra duas instâncias de `./Jogar.sh`. Na primeira, selecione **Criar mesa**, escolha privacidade, objetivo e senha opcional e clique em **Criar mesa**. Use **Copiar código** na sala de espera. Na outra janela, vá a **Entrar em mesa**, informe outro nome, cole o código e clique em **Entrar**. O anfitrião pode adicionar IAs antes de clicar em **Iniciar partida**. Use **H** para ocultar a identidade ao alternar janelas.

**Na mesma rede** · Feche as janelas da partida local. No computador anfitrião, execute

```bash
REGICIDA_LAN=1 ./Jogar.sh
```

Crie uma mesa e compartilhe o código e o endereço do anfitrião, por exemplo `http://192.168.1.20:3097`. Use o endereço real da máquina. A conexão precisa estar liberada na rede local. Mantenha o jogo do anfitrião aberto. O convidado pode abrir esse endereço no navegador ou usar **Entrar em mesa** no cliente 3D. Ao mudar o endereço, clique em **Conectar** antes de entrar.

**Pela internet** · Todos precisam acessar o mesmo servidor atualizado do Regicida, com HTTPS e suporte a WebSockets. O pacote não inclui hospedagem pública. Com um servidor já disponível, abra o jogo com o endereço dele, por exemplo

```bash
REGICIDA_SERVER=https://seu-dominio.example ./Jogar.sh
```

A lista de mesas públicas vale para o servidor escolhido. Chat de texto e voz estão disponíveis no cliente de navegador.

## Se a conexão cair

Mantenha a janela aberta para tentar reconectar. Se outra pessoa estiver na partida, o servidor reserva sua vaga por 45 segundos antes de uma IA assumir. Você pode retomar o controle ao reconectar. Sem pessoas conectadas, a sala em andamento expira em cinco minutos. Encerrar o servidor local fecha todas as salas. Se a porta estiver ocupada por outro programa, use `REGICIDA_PORT=3098 ./Jogar.sh` e ajuste o endereço dos convidados.

---

Adaptação do projeto de Isac Gama. Jogo de tabuleiro de [Roberto Pinheiro](https://pinheirobg.com/portfolio/regicida/). As fontes Cinzel e Lato acompanham as respectivas licenças em `Regicida/assets/fonts` dentro da pasta da plataforma.

Regicida usa Unreal® Engine. Unreal® é marca comercial ou registrada da Epic Games, Inc. nos Estados Unidos e em outros países.

Unreal® Engine, Copyright 1998 – 2026, Epic Games, Inc. All rights reserved.
