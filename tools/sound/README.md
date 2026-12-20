# Áudio de Regicida

A trilha e os efeitos já estão em `native/assets/audio/`. Para refazê-los, instale o
`uv` e o FFmpeg com o codificador `libvorbis`. Na raiz do repositório, execute

```sh
uv run tools/sound/render.py
```

O programa sintetiza os sons sem samples externos e substitui os dez arquivos.
Também abre cada arquivo exportado para conferir a duração, o pico, o silêncio
nas extremidades dos efeitos e a transição entre o fim e o início da música.

## Uso

- `court.ogg` tem 16 compassos em 6/8. A peça de 64 segundos forma um ciclo
  contínuo, inclusive nas caudas de reverberação. Ative a repetição no player.
  O volume sugerido é −4 dB para a música e 0 dB para os efeitos.
- Toque `select.wav` ao escolher uma peça, `move.wav` ao levantar e
  `drop.wav` quando atingir a superfície. A batida de `flip.wav` já ocorre
  0,30 s depois do início do giro. Evite duplicá-la com outro impacto.
- `shuffle.wav` sonoriza três grupos de 12 peças em 1,72 s. O sinal
  `turn.wav` destaca a chegada da vez do jogador.
- `crown.wav`, `victory.wav` e `defeat.wav` são frases musicais curtas
  com o mesmo conjunto de instrumentos da trilha.
