---
name: video-shotcraft
description: Biblioteca de 124 receitas de tomada (shot cards) para vídeos promocionais de produto a partir de telas reais, com som e corte na batida. Usar para vídeos de produto do AvalieImob/CRM quando o José pedir o "ShotCraft", ou para escolher tomadas, transições e sons de um vídeo de tela. Apache-2.0 (github.com/Vincentwei1021/video-shotcraft).
---

# video-shotcraft (atalho da Romatec)

A biblioteca completa tem ~100 MB (demos, áudios, template), então fica fora do repositório e é baixada na hora do uso.

1. **Baixar ou atualizar:**
   ```bash
   [ -d ~/video-shotcraft ] && git -C ~/video-shotcraft pull -q || git clone -q --depth 1 https://github.com/Vincentwei1021/video-shotcraft.git ~/video-shotcraft
   ```
2. **Ler** `~/video-shotcraft/SKILL.md` (está em chinês; os nomes de arquivo e o código são universais) e seguir o fluxo: receitas em `references/shots/`, som em `references/sound-design.md` e `references/sfx-sourcing.md`, regras visuais em `references/aesthetic-rules.md`, revisão em `references/final-review.md`.
3. **Projeto do vídeo** numa pasta do scratchpad, nunca dentro do repositório.

## Gratuito e código aberto (regra do José)
- A skill é Apache-2.0, mas o **Remotion**, que ela usa para renderizar, NÃO é código aberto: só é grátis para pessoa física ou empresa com até 3 pessoas.
- Por isso: **não renderizar com Remotion para a Romatec**. Use as receitas de tomada (`references/shots/`), o roteiro de som e as regras visuais como vocabulário e monte o vídeo com as ferramentas livres que já temos: **hyperframes** (HTML → vídeo), **cinematic-film** (Skia) ou o pipeline PIL + ffmpeg do `padrao-aprovado.md`.
- Sons do Freesound (`sfx-source.py`): só com licença CC0 ou CC-BY (registrar o crédito). Não usar `publish/upload_post.py` (publicação automática).


## Regras da Romatec (20/12/2026)
- Só ferramentas gratuitas e de código aberto (regra do José). Voz final: a aprovada (edge-tts pt-BR-FranciscaNeural); padrão de movimento em `.claude/skills/edicao-video-romatec/references/movimento.md` e `padrao-aprovado.md`.
- Todo vídeo termina com o selo @avalieimob (`bash .claude/skills/romatec-video-tutorial/scripts/marca_dagua.sh entrada.mp4 saida.mp4`).
- Preço, plano ou condição comercial só com os dados oficiais confirmados pelo José. Nunca dados reais de cliente.
- Nada é publicado sem a aprovação do José.
