# 21 efeitos de vídeo Romatec (`scripts/efeitos_fx.py` + `scripts/render_efeitos.py`)

Motor próprio (PIL + numpy + MediaPipe), sem cópia de arte de terceiros. Funciona em vídeo vertical 720x1280
com uma pessoa ou mascote em destaque; o recorte do fundo é automático (modelo selfie do MediaPipe, baixado
na 1ª vez para `~/.cache/romatec/selfie.tflite`).

## Instalar (1 vez por máquina)
    apt-get install -y libegl1 libgles2 ffmpeg
    pip install mediapipe opencv-python-headless pillow numpy

## Usar
    python3 scripts/render_efeitos.py --listar
    python3 scripts/render_efeitos.py --src entrada.mp4 --folha folha.jpg          # confere antes (1 quadro por efeito)
    python3 scripts/render_efeitos.py --src entrada.mp4 --saida saida.mp4 --efeitos 01,05,20 --seg 3
Depois junte a música (ffmpeg `-map 0:v -map 1:a -shortest`, fade in 0,5 s / fade out 2 s).
`--sem-chip` tira o selo "NN/21 Nome"; `--nota ""` tira a nota de IA (só se NÃO for imagem gerada por IA).
Imagens de apoio (drone/obra/portal): `EFEITOS_ASSETS=/pasta` — padrão é `client/public/bom-jardims` do CRM.

## Lista
| Nº | Efeito | Quando usar |
|---|---|---|
| 01 | Vídeo em camadas | palavra entre o fundo e a pessoa |
| 02 | Texto atrás | título grande atrás da pessoa |
| 03 | Cursor de seleção | destacar a pessoa/produto como no Figma |
| 04 | Zoom no título | abertura com nome do empreendimento |
| 05 | Órbita | texto girando em volta da pessoa |
| 06 | Dolly zoom | tensão / "olha isso" |
| 07 | Cartas de storyboard | mostrar etapas (obra, processo) |
| 08 | Retrato de código | visual tech (sistemas, AvalieImob) |
| 09 | Desintegração | transição de saída |
| + | Comentário na tela | prova social — só com comentário REAL |
| 10 | Onda de choque | batida da música / impacto |
| 11 | Página de roteiro | bastidores |
| 12 | Soltar arquivo | "planta enviada", entrega de documento |
| 13 | Vídeo de fundo | drone atrás da pessoa |
| 14 | Rack focus | troca de foco pessoa ↔ fundo |
| 15 | Chamada recebida | CTA "fale com a gente" |
| 16 | Cinema mudo | gancho nostálgico |
| 17 | Teclado do celular | mensagem sendo digitada |
| 18 | Mural de posts | perfil do Instagram |
| 19 | Capa de jornal | notícia/marco (texto neutro, sem preço) |
| 20 | Papel rasgado | revelação final + CTA |

## Regras
- Nunca escreva preço, número de lotes vendidos ou data de lançamento nos textos dos efeitos sem confirmação do José.
- Comentários (efeito +) e notícias (19) só com conteúdo real ou claramente ilustrativo.
- Mascote/imagem de IA: manter a nota "imagem gerada por IA".
- Para trocar textos (ROTEIRO, nomes nas bolhas, manchete), edite as constantes em `efeitos_fx.py`.
