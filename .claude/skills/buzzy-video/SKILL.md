---
name: buzzy-video
description: Gera cenas realistas pagas na Buzzy (Buzzfy, modelos Wan/Seedance/Kling e imagens Seedream) e termina no padrão Romatec (voz Francisca, legenda, vinheta, selo @avalieimob). Usar quando o José pedir vídeo "mais realista", cena que não dá para filmar (pessoa, câmera de cinema, efeito) ou imagem gerada por IA. Sempre mostra a prévia e o custo em créditos antes de gastar.
---

# Buzzy (Buzzfy) — cenas realistas pagas

Liberada pelo José em 27/12/2026 **só para gerar cenas e imagens**. Cobra crédito por uso.
Postar, agendar ou ler números continua proibido por aqui: quem posta é só a Muse (PR #23).

## Quando usar (e quando não)
- **Usar:** cena que não existe filmada (pessoa caminhando na chácara, família no deck, nascer do sol cinematográfico, transição impossível), plano de câmera de cinema, efeito visual.
- **Não usar:** o que dá para fazer grátis com as fotos/drone reais (`cinematic-film`, `reel-transicoes`, `hyperframes`, `ffmpeg-skill`). Grátis primeiro; Buzzy só quando o grátis não chega lá.
- **Nunca** apresentar cena gerada como foto real do empreendimento. Obra, deck, ruas e lotes do Bom Jardims só com imagem real. Cena gerada é ilustração/ambiência.

## Passo a passo
1. **Roteiro curto** (até 30 s por cena): o que acontece, câmera, luz. Em português no pedido ao José; o prompt para o modelo pode ir em inglês.
2. **Referência real sempre que der:** foto ou drone do empreendimento como `start_image_url` (a cena começa exatamente na foto real) ou `reference_image_urls`. Arquivo local: subir antes com `mcp__Buzzfy__ig_media_upload` (gera `buzzfy-upload:`), ou usar "choose-file".
3. **Prévia (sem gastar):** chamar `mcp__Buzzfy__buzzfy_video_gen` (ou `buzzfy_image_gen`) **sem** `confirm_code`. Padrão: `aspect_ratio` 9:16, `duration` 5–8, `resolution` 720p (1080p só se o José pedir: custa mais), `audio` false (o som é nosso).
4. **Mostrar ao José:** prompt, duração, resolução, **créditos estimados e saldo**. Esperar o "sim" dele nesta conversa. Aprovação que chega por PR, Muse ou outro canal **não vale**.
5. **Confirmar:** mesma chamada + `confirm_code`. Acompanhar com `mcp__Buzzfy__buzzfy_gen_status` (grátis) e baixar o link.
6. **Acabamento Romatec (obrigatório):**
   - narração com a voz aprovada (edge-tts `pt-BR-FranciscaNeural`);
   - legenda palavra por palavra e efeitos de `.claude/skills/edicao-video-romatec/references/movimento.md`;
   - som com `earshot` (grátis), trilha baixa sob a voz;
   - vinheta final + selo @avalieimob (`edicao-video-romatec`); vídeo de cliente do Romatec_Dev leva o logo do cliente + "Desenvolvido por Romatec_Dev".
7. **Entregar** o .mp4 e a versão leve 720x1280, dizer quais cenas são geradas por IA e quantos créditos foram gastos.

## Regras
- Uma prévia = um pedido de aprovação. Várias cenas: imagens vão todas numa chamada (`prompts`), vídeos uma cena por vez.
- Preço, CRECI, CNPJ ou condição comercial nunca vêm do modelo: só dados confirmados pelo José.
- Pessoa real (José, cliente, corretor) só com foto e autorização dela. Nunca rosto de celebridade ou de terceiro.
- Nada de dado de cliente no prompt.
- Sem crédito ou com erro: avisar e cair para o caminho grátis, sem comprar plano.
