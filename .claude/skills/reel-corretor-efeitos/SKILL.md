---
name: reel-corretor-efeitos
description: Aplica 10 efeitos de edição em vídeo de corretor falando para a câmera (reel vertical 1080x1920) — palavra que salta, cartões em preto e branco, texto atrás da pessoa, carrossel 3D de fotos, palavras empilhadas, palavra preenchida com foto, zoom com desfoque, cartão de mapa com pino, grade de fotos e clarão de luz. Tudo local e grátis (PIL, numpy, ffmpeg, rembg). Usar quando pedirem "reel com efeitos", "os 10 efeitos", "edita meu vídeo falando", "texto atrás de mim", "carrossel de fotos no vídeo" ou ao editar vídeo de corretor/apresentador sobre imóvel ou empreendimento.
---

# Reel do corretor com 10 efeitos

A partir de um vídeo da pessoa falando (vertical, gravado no celular) e de um `config.json`, o script desenha os efeitos por cima, nos segundos escolhidos, e devolve o MP4 com o áudio original. Ideia tirada de um reel de referência (23/12/2026); a arte, o texto e o vídeo de terceiros não são copiados — só a técnica.

## Os 10 efeitos (`tipo` no config)

| # | tipo | O que faz | Campos |
|---|---|---|---|
| 01 | `word_pop` | Palavra grande salta (ease back) no tempo em que é falada; `destaque` pinta em dourado | `palavras: [{t, texto, destaque?}]`, `tamanho`, `y` |
| 02 | `cartoes_pb` | Fotos em preto e branco entram dos lados como cartões, girando leve | `fotos`, `y` |
| 03 | `texto_atras` | Palavra gigante ATRÁS da pessoa (recorte local com rembg, modelo `u2net_human_seg`) | `texto`, `tamanho`, `cor`, `y` |
| 04 | `carrossel_3d` | Fotos num anel girando em profundidade (as de trás menores e mais claras) | `fotos`, `velocidade`, `y` |
| 05 | `palavras_empilhadas` | Palavras entram uma embaixo da outra, alternando branco e dourado | `palavras`, `intervalo`, `tamanho`, `y` |
| 06 | `texto_foto` | Palavra grossa preenchida com uma foto (ex.: "VERDE" com a mata) | `texto`, `foto`, `tamanho`, `y` |
| 07 | `zoom_blur` | Transição: zoom com desfoque radial (pico no meio do intervalo) | `inicio`, `fim` (0,4–0,6 s) |
| 08 | `cartao_mapa` | Cartão com o mapa/vista aérea, nome e cidade; pino vermelho cai | `mapa`, `titulo`, `subtitulo`, `y` |
| 09 | `grade_fotos` | Grade de fotos entrando uma a uma | `fotos`, `colunas`, `y` |
| 10 | `flash_luz` | Clarão branco para trocar de assunto | `inicio`, `fim` (0,4–0,6 s) |

Todos têm `inicio` e `fim` em segundos do vídeo. `cor_destaque` (padrão dourado Romatec `[201,163,76]`) vale para o vídeo todo.

## Passo a passo

1. **Vídeo:** gravação vertical da pessoa falando (celular, 1080x1920 ou maior). O script corta/escala para 1080x1920 a 30 fps.
2. **Tempos:** transcreva com faster-whisper local (palavras com tempo) e marque em que segundo entra cada efeito — o efeito entra **na palavra falada**.
3. **Config:** copie `exemplo-config.json`, troque caminhos (absolutos ou relativos ao config), textos e tempos.
4. **Prévia:** `python3 -I scripts/reel_corretor.py config.json --previa 1.0 5.4 12` → abre os `.jpg` gerados ao lado da saída e confira.
5. **Render:** `python3 -I scripts/reel_corretor.py config.json` (~1 min a cada 10 s de vídeo; o `texto_atras` é o mais lento).
6. **Selo e versão leve:** selo do projeto (`marca_dagua.sh` / `selo_instagram.py` @avalieimob; na clínica, @dramarialeilane) e versão 720x1280 com `+faststart`.
7. **Entrega:** mostrar ao José (ou à Dra., na clínica) dizendo quais efeitos usou. Só publica com aprovação.

## Dependências
`pip install pillow numpy rembg onnxruntime` + ffmpeg. O rembg baixa o modelo `u2net_human_seg` (168 MB) do GitHub na primeira vez; só é usado se houver `texto_atras`.

## Regras
- Fotos só do próprio imóvel/empreendimento/cliente com autorização; nunca de terceiros. Nunca nome de proprietário no vídeo.
- Nada de preço, escassez ou promessa sem confirmação do dono. Bom Jardims: sempre "Condomínio de Chácaras Bom Jardims".
- Ferramentas só grátis e locais (nada de HeyGen, ElevenLabs, Remotion).
- Não usar os 10 efeitos no mesmo vídeo curto: escolha 4–6, um por ideia, para não cansar.
