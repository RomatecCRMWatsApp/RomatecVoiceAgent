# Padrão de vídeo aprovado pelo José (20/12/2026)

O reel do Bom Jardims de 20/12/2026 foi aprovado como "extraordinário". É o padrão para todo vídeo,
reel ou animação: o objetivo é não parecer vídeo "criado por IA", grosseiro.

## Sempre usar (ver references/movimento.md)
1. **Easing** em todo movimento (sai devagar, acelera, freia). Nada em velocidade constante.
2. **Pullback** na abertura (começa no detalhe e abre para o todo).
3. **Parallax**: fundo desfocado e escuro andando devagar + imagem nítida na frente andando mais rápido.
4. **Títulos com mask reveal**: cada linha sobe de trás de um filete dourado, em Playfair.
5. **Legenda palavra por palavra (split text)** no ritmo da voz, com a palavra falada em dourado
   (tempos das palavras: edge-tts com WordBoundary — templates/padrao-reel-2026-12/tts-com-palavras.py).
6. **Transições**: match cut na vinheta, wipe com desfoque de movimento entre cenas.
7. **Track matte** para números de destaque (o número com a foto por dentro, contorno e brilho dourado).
8. **Grifagem** em telas de sistema: anel dourado que pulsa no toque e marca-texto dourado que se desenha.
9. **Som em cada movimento**: whoosh nas transições, clique nos toques, "pop" nos grifos; música baixa
   que abaixa sozinha quando a voz entra (sidechain).
10. **Acabamento**: granulado leve, brilho dourado no que importa, loudnorm -14 LUFS, selo @avalieimob.

## Modelos prontos (templates/padrao-reel-2026-12/)
- `reel-imovel-render.py` — reel de imóvel/empreendimento com fotos e drone (Bom Jardims).
- `tela-dividida-render.py` — tela do sistema em cima (rolagem, zoom, grifos) e o José falando embaixo.
- `tts-com-palavras.py` — narração na voz aprovada com o tempo de cada palavra.

Entregar sempre a versão 1080×1920 e a leve 720×1280, e dizer quais efeitos foram usados.

## Filme cinematográfico (documentário, lançamento, explicação)
Para filmes narrados com um movimento de câmera contínuo sobre fotos, documentos, mapas, carimbos e números que sobem na palavra falada, use a skill `cinematic-film` (MIT), seguindo as regras da Romatec no fim do SKILL.md dela.
