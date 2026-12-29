---
name: edicao-video-romatec
description: Edita vídeos de divulgação no padrão Romatec (AvalieImob) — junta a apresentadora/mascote que fala com um vídeo de telas (bolinha redonda com borda dourada), põe logo no topo, aviso de IA e cartão final com o WhatsApp, corta falas que não podem ir ao ar, troca um trecho de áudio regravado (valor falado errado), transcreve para conferir todos os números e exporta 1080x1920 e 720x1280. Usar para "junta esses dois vídeos", "mescla a apresentadora com as telas", "põe o logo em cima", "o rosto está cortado na bolinha", "troca o áudio do Plano X", "o valor falado está errado", "faz a versão leve para WhatsApp".
---

# Edição de vídeo — padrão Romatec

Repete as edições feitas no CRM em dez/2026 (vídeos da mascote: formas de pagamento e comparativo).
Tudo local com ffmpeg + Pillow + faster-whisper; nada de serviço pago.

## Recursos
- `scripts/mesclar_pip.py config.json` — a montagem completa (modelo: `templates/mescla.exemplo.json`).
- `scripts/transcrever.py arquivo` — fala com tempo por palavra; base de todo corte e conferência.
- `scripts/cortar_falas.py` — remove trechos da fala (vídeo e áudio juntos, com fade na emenda).
- `scripts/trocar_trecho_audio.py` — encaixa um áudio regravado no lugar de um trecho.
- `scripts/folha_quadros.py` — folha com quadros de vários tempos para olhar antes de entregar.
- `scripts/inspecionar_video.py`, `auditar_geometria.py`, `render_geometria.py` — conferência técnica e
  desenho de terrenos em mesma escala (ver `references/montagem-e-verificacao.md`).
- `references/perfil-avalieimob.md` — fontes de preço, marca e regras do AvalieImob. Ler quando o vídeo for dele.
- `references/direcao-criativa.md` — roteiro, comparação, revisões.
- `references/efeitos-21.md` — 21 efeitos de movimento (camadas, texto atrás, órbita, papel rasgado...) aplicados num vídeo com pessoa/mascote via `scripts/render_efeitos.py`. Ler quando pedirem efeitos, transições ou "deixar o vídeo mais dinâmico".

Dependências: `ffmpeg`, `python3`, `Pillow`, `numpy`, `faster-whisper` (instalar só o que faltar).

## Fluxo
1. **Guardar os originais** numa pasta de trabalho; nunca sobrescrever um vídeo aprovado (salvar `-v2`, `-v3`).
2. **Transcrever a fala** (`transcrever.py fala.mp4`) e anotar onde começa cada assunto/valor.
3. **Auditar o que é falado** antes de montar. Cortar ou pedir regravação quando a fala:
   - diz "mesmo preço" com totais diferentes, ou uma razão de preço por m² que só vale para parte da faixa;
   - trata como pronto o que é projeto ou está em implantação (portaria, segurança, lazer, infraestrutura);
   - fala preço, prazo ou condição fora da fonte aprovada (no AvalieImob: `backend/services/planos.py`);
   - promete resultado, valorização ou escassez sem prova.
   Corte com `cortar_falas.py` no início da palavra seguinte; se o trecho é essencial e só o número está errado,
   peça a regravação daquele trecho (mesma voz) e use `trocar_trecho_audio.py`.
4. **Conferir o vídeo de telas**: se ele traz contato de outra pessoa (rodapé "fale com o corretor", QR, outro
   telefone), recorte com `tela_recorte` e/ou termine antes daquele cartão, e use o cartão `fim` com o contato oficial.
5. **Montar** com `mesclar_pip.py` (ver detalhes abaixo).
6. **Conferir**: `folha_quadros.py` em 6–8 tempos (olhar a imagem de verdade) e `transcrever.py` no vídeo FINAL,
   comparando cada número falado com a fonte aprovada. Só entregar com tudo batendo.
7. **Entregar** as duas versões (1080x1920 e 720x1280) e dizer o que foi cortado/trocado e por quê.

## Montagem (`mesclar_pip.py`)
- A voz é sempre a da apresentadora. Cada segmento `pip` diz qual trecho das telas acompanha aquela fala
  (`"tela": [ini, fim]`); o trecho é acelerado ou desacelerado para caber. Casar o assunto da fala com a tela.
- **Bolinha**: 320 px, borda dourada `#C9A84C`, canto inferior direito `[736, 1560]`. Mover (`"posicao"`) quando
  cobrir texto — no slide de abertura usar o topo esquerdo `[40, 140]`.
- **Rosto na bolinha** (lição de 09/12): recortar o quadrado inteiro do topo da fala
  (`recorte_fala: [largura, largura, 0, 0]`, ex. `[720,720,0,0]` num vídeo 720x1280). Recorte menor dá zoom e,
  quando a apresentadora chega perto da câmera, o rosto "estoura" e some da bolinha.
- **Logo** (`"logo": true` no segmento): só onde o topo da tela estiver vazio; não pôr em tela que já tem logo.
- **Aviso de IA**: sempre que a apresentadora/mascote for gerada por IA.
- **Cartão final** (`modo: "fim"`): título, telefone oficial e linha de crédito (empresa · registro · responsável).
- Primeiro segmento em tela cheia (2–3 s) apresenta quem fala; último fecha com o contato.

## Armadilhas já vistas
- `faster-whisper` às vezes falha lendo MP4 direto: os scripts decodificam com ffmpeg para numpy.
- O whisper "small" troca palavras ("sem juros" → "100 juros"); confira números, não a grafia.
- Ao trocar um trecho de áudio o vídeo cresce: some a diferença aos tempos dos segmentos seguintes.
- Animações de número que sobe (contador) mostram valores intermediários num quadro solto — normal.
- Legendas queimadas no vídeo de telas não acompanham a fala nova; prefira telas sem legenda quando der.
- Rede da sessão na nuvem: se um site der 403/ENOTFOUND uma vez, não insista; peça o arquivo.

## Movimento (regra do José, 20/12/2026)
Todo vídeo, reel ou animação usa o vocabulário de `.claude/skills/edicao-video-romatec/references/movimento.md`: easing, motion blur, pullback, parallax, match cut, track matte, wipe, mask reveal, split text, grain, glow e som em cada movimento. Escolha os que servem à peça e diga quais usou na entrega.

## Padrão aprovado (20/12/2026)
Siga `.claude/skills/edicao-video-romatec/references/padrao-aprovado.md` (reel do Bom Jardims aprovado pelo José, para não ter cara de feito por IA): easing, pullback, parallax, mask reveal, legenda palavra por palavra, wipe com desfoque, track matte, grifagem nas telas, som em cada movimento, granulado e brilho. Modelos em `.claude/skills/edicao-video-romatec/templates/padrao-reel-2026-12/`.

Prompts prontos de animação (Prompt Motion, com crédito e as regras da Romatec): `.claude/skills/edicao-video-romatec/references/prompts-motion.md`. Tabela "Qual prompt usar" no topo.
- Esquemas nomeados para cada tipo de vídeo (mascote, explainer, talking head, Reel de alcance), montados pela Muse com crédito e licença: `references/pacote-producao-video.md`; catálogo dos repositórios dos Reels (só referência, nada instalado): `references/repositorios-dos-reels.md`.
- Ganchos dos 3 primeiros segundos (8 categorias, já com as regras da casa): `references/banco-de-ganchos.md`.
- **Roteiro que segura até o fim (regra do José, 29/12/2026):** todo roteiro de reel, tutorial ou anúncio passa pelos 4 passos do loop de dopamina (apostas, grande pergunta, finta, re-hook): `references/loop-dopamina.md`. Sem escassez ou prazo inventado.
