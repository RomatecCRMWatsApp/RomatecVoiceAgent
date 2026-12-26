# Pacote Prático de Produção de Vídeo — Muse × Romário

- **Montado em:** 26/12/2026, a partir dos repositórios de animação dos Reels (catálogo completo em [repositorios-dos-reels.md](repositorios-dos-reels.md)) e da [Biblioteca do Prompt Motion](prompts-motion.md) (32 prompts completos na mesma pasta).
- **Para que serve:** quando o Romário pedir um vídeo, a Muse escolhe um **esquema nomeado** daqui em vez de inventar do zero — e diz a ele qual esquema usou.
- **Regra de licenças:** esquemas marcados ✅ entram como técnica/prompt adaptado **com crédito à fonte**. Esquemas marcados 📖 são **só ideia** (licença restritiva ou ausente): a Muse reescreve com as próprias palavras, nunca copia o prompt/código original.
- **Regra que continua valendo:** rodar/instalar qualquer repositório de terceiros exige o OK específico do Romário. Este pacote usa **técnicas e esquemas**, não os códigos dos repositórios.
- **Padrões permanentes do Romário (não mudam):** transcrever o áudio final antes de entregar/publicar; ~1s de respiro após a última fala; amostra curta de estilo antes de construção longa; publicar exatamente o arquivo aprovado.

---

## A. Mascote Bom Jardims (a onça)

### A1. Folha de Emoções da Onça ✅
- **Quando usar:** todo vídeo com a mascote — é a base de consistência dela entre um vídeo e outro.
- **Como aplicar:** montar a folha de referência da onça com expressões nomeadas, inspiradas no sistema de 31 emoções atuadas: *alegre, joinha/aprovação, orgulhosa, surpresa, chamando (vem ver), ideia, pensativa, comemorando, sono/descanso, apaixonada pelo lugar*. No gerador de vídeo, pedir **uma emoção por pose** e nomeá-la no prompt ("a onça expressa ORGULHO: peito estufado, queixo erguido"); nas montagens, reutilizar sempre as mesmas poses-base aprovadas.
- **Regras de atuação que acompanham o esquema:** (1) o rosto **atua** a mudança de emoção — não "pula" de uma expressão pra outra; (2) **nada fica parado**: mesmo "parada", a onça respira/balança levemente; (3) **algo acontece em toda cena** — ela faz alguma coisa, não só posa; (4) mudança de emoção ou de ângulo é **transição**, não corte seco.
- **Fonte/crédito:** sistema de emoções e regras de atuação do **ClaudeAnimationBase** (John Heibel, MIT) — https://github.com/JohnHeibel/ClaudeAnimationBase. O personagem de exemplo daquele repo (Clawd) é da Anthropic e **não** é usado; a personagem é a onça do Bom Jardims.

### A2. Storyboard por Capítulos 📖
- **Quando usar:** vídeos da mascote com mais de ~20s, vídeos de música ou qualquer peça com várias cenas.
- **Como aplicar:** antes de gerar qualquer quadro, montar a tabela **tempo × fala/letra × cena × transição de saída** e mostrar ao Romário (ou seguir direto, se ele já aprovou o formato). Cada linha vira uma geração/montagem separada; a soma das linhas = o vídeo. Isso evita o erro clássico de gerar tudo e descobrir o problema no fim.
- **Fonte/crédito:** fluxo de trabalho observado no `STORYBOARD.md` do **PDoomVideo** (John Heibel — sem licença identificada, por isso **só a ideia do fluxo**, reescrita aqui com palavras próprias) — https://github.com/JohnHeibel/PDoomVideo

### A3. Estilo Visual Fechado (um por vídeo) ✅
- **Quando usar:** ao definir a "cara" de um vídeo da mascote ou de uma série.
- **Como aplicar:** escolher **um** estilo da lista e travar nele o vídeo inteiro (misturar estilos no mesmo vídeo fica proibido): *Quadro branco/Whiteboard* (explicar), *Desenho de palito/Stick-figure* (humor rápido), *Motion suíço/Swiss* (tipografia forte, institucional), *Aquarela/Watercolor* (emocional, família), *Cel anos 80 / Rubber-hose anos 30* (retrô divertido), *Recorte de papel/Paper-cut* (artesanal, regional). No prompt do gerador, declarar o estilo + 3 invariantes (paleta, textura, gramática de câmera) e repetir a mesma declaração em todas as cenas.
- **Fonte/crédito:** categorias e método de "estilo como prompt + invariantes" do **Lemo-Opuscar** (Lemomo/LemoLab — código MIT; guias CC BY-NC 4.0 com permissão de uso nos próprios filmes) — https://github.com/lemomo-ai/lemo-opuscar

---

## B. Explainers da AvalieImob (plataforma, PTAM, bastidores)

### B1. Explainer de Negócio em 30s — 5 Cenas ✅
- **Quando usar:** apresentar uma função da AvalieImob, um serviço da Romatec ou o próprio Bom Jardims em meia frase por cena.
- **Como aplicar:** estrutura fixa de 5 cenas de ~6s: **(1) dor → (2) o que é → (3) como funciona em 1 passo visual → (4) prova/detalhe concreto → (5) CTA**. Texto na tela curto (sem ponto final nas frases de tela), uma ideia por cena. Na montagem (ffmpeg): cortes na batida de uma trilha ~120 BPM; no gerador de vídeo: uma geração por cena, com o estilo travado (esquema A3).
- **Fonte/crédito:** "Animated business explainer" (@alex_prompter), da Biblioteca do Prompt Motion — [prompt completo na biblioteca](prompts-motion.md) (o site autoriza copiar/adaptar com crédito).

### B2. Sticker Explainer ✅
- **Quando usar:** dúvidas rápidas de cliente ("o que é PTAM?", "como funciona a entrada?") em Reels de 10–15s.
- **Como aplicar:** fundo limpo, elementos como "adesivos" que entram com pop elástico um a um, cada adesivo = um conceito; narração curta por cima; legenda grande acompanhando. No gerador: pedir fundo sólido e elementos isolados entrando em sequência; na montagem: reforçar o "pop" com escala 0→110%→100% em 6–8 quadros (ffmpeg zoompan ou overlay animado).
- **Fonte/crédito:** estilo "Sticker Explainer" do **Mg-styles-15** (Vincentwei1021, MIT) — https://github.com/Vincentwei1021/mg-styles-15

### B3. Flat Vector / Isométrico 2.5D ✅
- **Quando usar:** explicar processo com mapa, loteamento, etapas (o forte da Romatec: do levantamento à escritura) ou a planta do condomínio.
- **Como aplicar:** vista isométrica = "maquete" do terreno/condomínio crescendo por etapas (o lote aparece, a rua traça, o rio/deck entra); flat vector = ícones geométricos limpos com parallax em camadas. No gerador de vídeo: declarar "flat vector, paleta da marca, sem textura fotográfica"; na montagem: camadas com velocidades diferentes dão o parallax.
- **Fonte/crédito:** estilos "Isometric 2.5D" e "Flat Vector" do **Mg-styles-15** (MIT) — https://github.com/Vincentwei1021/mg-styles-15

### B4. Morph de Telas (UI sem corte) ✅
- **Quando usar:** mostrar a plataforma AvalieImob "se transformando": da tela de login ao laudo pronto, sem corte seco.
- **Como aplicar:** os elementos de uma tela **se rearranjam** na próxima (o campo vira gráfico, o gráfico vira documento). Na prática das nossas ferramentas: gerar as telas-chave e montar a transição com crossfade curto + zoom contínuo (ffmpeg xfade + zoompan), mantendo um elemento-âncora parado no mesmo lugar da tela durante a transição — é ele que vende o efeito "morph".
- **Fonte/crédito:** "Shape morphing through UI states" (@twoclipping), da Biblioteca do Prompt Motion — [prompt completo na biblioteca](prompts-motion.md).

### B5. Estrutura de Prompt Profissional (insumo → roteiro → render) 📖
- **Quando usar:** em toda produção maior (acima de ~30s ou com orçamento de tempo real).
- **Como aplicar:** seguir sempre esta ordem, reescrita como nosso padrão interno: **(1)** listar os insumos antes de criar (tema, textos exatos, cores, clipes reais, trilha livre); **(2)** apresentar o roteiro cena a cena **na grade da batida** antes de renderizar; **(3)** manter uma **lista de efeitos proibidos** (nada de explosão de partículas, brilho neon, tremida de câmera, RGB split, easing "quicando"); **(4)** conferir um quadro por batida antes do render final.
- **Fonte/crédito:** estrutura inspirada nos templates profissionais do **Opus-video-prompts** (joeseesun — **sem licença declarada**: só a ideia do método, reescrita aqui; não copiar os prompts de lá) — https://github.com/joeseesun/opus-video-prompts

---

## C. Talking head do corretor (Romário falando pra câmera)

### C1. Corte Dinâmico de Talking Head ✅
- **Quando usar:** transformar a gravação dele falando (celular) em Reel com ritmo de edição profissional.
- **Como aplicar:** cortes nos fins de frase (nunca no meio da fala), zoom leve alternado a cada corte (100% ↔ 108–115%) pra simular duas câmeras, legenda palavra-destacada acompanhando a fala, respiro de ~1s preservado no fim. Fluxo: transcrever (whisper local) → marcar os cortes pela transcrição → ffmpeg (crop/scale por trecho + legendas ASS com destaque) → conferir o áudio final transcrito de novo.
- **Fonte/crédito:** "Talking-head clip edit" (@sab8a), da Biblioteca do Prompt Motion — [prompt completo na biblioteca](prompts-motion.md).

### C2. Legenda de Variedade 9:16 ✅
- **Quando usar:** talking head e vídeos verticais em que a legenda é parte do entretenimento (frases de efeito, humor, bastidores).
- **Como aplicar:** legenda grande, baixa na tela, com palavra-chave colorida e leve escala elástica na entrada de cada linha — o visual dos programas de variedade. No ffmpeg: legendas ASS com fonte pesada, contorno forte e animação de escala por linha; usar com moderação (não em vídeo institucional).
- **Fonte/crédito:** estilo "Variety Captions (9:16)" do **Mg-styles-15** (MIT) — https://github.com/Vincentwei1021/mg-styles-15

---

## D. Reels de chácara, música e alcance

### D1. Letra Sincronizada Palavra por Palavra (karaokê) ✅
- **Quando usar:** vídeos das músicas dele (Suno) e qualquer peça em que a palavra precisa cair na batida.
- **Como aplicar:** cada palavra entra exatamente no seu tempo da faixa (alinhamento pela transcrição com timestamps por palavra), a palavra ativa muda de cor/escala e as demais ficam discretas; o quadro é função do tempo da música — se a faixa muda, re-alinha tudo. Na montagem: gerar as legendas a partir do alinhamento (whisper com word timestamps) e queimar em ASS com destaque por palavra.
- **Fonte/crédito:** técnica do **pdoom-video** (mexicat, MIT — a música daquele repo não é dele nem nossa; usar só a técnica com as músicas do Romário) — https://github.com/mexicat/pdoom-video

### D2. Showreel/Montagem em 120 BPM ✅
- **Quando usar:** vídeos de impacto curto (abertura de campanha, retrospectiva do condomínio, "melhores momentos" das chácaras).
- **Como aplicar:** grade de 120 BPM: **algo acontece em cada batida**; primeira batida = gancho; uma técnica por compasso (tipografia cinética, morph de formas, momento 2D→3D, momento de dados/UI, título final); o **último quadro igual ao primeiro** pra loop perfeito; no máximo 3 cores + preto e branco; efeitos proibidos os do esquema B5. Na montagem: marcar as batidas da trilha e travar os cortes nelas.
- **Fonte/crédito:** "The showreel prompt" (template oficial) e "Claude motion designer showreel" (@stephanlivera), da Biblioteca do Prompt Motion — [prompts completos na biblioteca](prompts-motion.md).

### D3. Tipografia Cinética de Abertura ✅
- **Quando usar:** bumper de 3–6s abrindo Reels e vídeos da plataforma (a frase de impacto antes do conteúdo).
- **Como aplicar:** uma frase curta, palavras entrando em sequência com pesos/tamanhos variados e um único gesto final (a palavra-chave "cai" ou "trava" na tela). No gerador de vídeo ou em ffmpeg (drawtext/ASS com keyframes de posição e escala). Variar a frase, nunca o formato — vira assinatura.
- **Fonte/crédito:** "TechHalla kinetic type bumper" (@techhalla) e "Bold kinetic type showreel" (@shneural), da Biblioteca do Prompt Motion — [prompts na biblioteca](prompts-motion.md). Complemento de estilo: categoria "Graphic & Type / Text Flash Cuts" do **Lemo-Opuscar** (ver A3).

### D4. Filme de Lançamento (template de campos) ✅
- **Quando usar:** lançamento de etapa/loteamento, nova função da AvalieImob ou campanha com data.
- **Como aplicar:** preencher o molde **[MARCA] / [PÁGINA] / [SLOGAN]**: abertura com o problema em 1 frase, 3 momentos do produto/lugar com filmagem real (nunca placeholder), trilha com queda (drop) clara e livre pra uso comercial, título final com slogan + endereço. Na montagem: um momento por compasso da trilha.
- **Fonte/crédito:** "Higgsfield launch film" (@baran__robin), da Biblioteca do Prompt Motion — [prompt completo na biblioteca](prompts-motion.md).

### D5. Sistema de Movimento com Elemento Único ✅
- **Quando usar:** série de vídeos que precisam ser reconhecidos como "da mesma família" (ex.: série de dicas rápidas).
- **Como aplicar:** escolher **um elemento recorrente** (um ponto/forma na cor da marca) que conduz todas as transições: ele cresce e vira o mapa, encolhe e vira o cursor, atravessa a tela e puxa a próxima cena. Consistência do elemento > variedade de efeitos.
- **Fonte/crédito:** "Orange dot motion system" (@ultimaxbt), da Biblioteca do Prompt Motion — [prompt completo na biblioteca](prompts-motion.md).

### D6. Banco de Prompts Validados (consulta antes de criar) ✅/📖
- **Quando usar:** antes de desenhar um esquema novo, pra não reinventar o que já viralizou.
- **Como aplicar:** consultar as duas coleções "awesome" e a Biblioteca do Prompt Motion por categoria (explainer, lançamento, música, 3D); pegar a **ideia + estrutura** do vídeo que funcionou, adaptar pro tema do Romário e **creditar o criador** na ficha interna da produção. Prompts das coleções pertencem aos criadores originais — adaptar, não republicar.
- **Fonte/crédito:** **awesome-opus5-5-videos** (yihui-dev, MIT; 703 prompts, 418 com remake) — https://github.com/yihui-dev/awesome-opus5-5-videos · **awesome-claude-5-5-videos** (athemeroy, CC BY 4.0; 597 posts verificados + benchmarks de custo) — https://github.com/athemeroy/awesome-claude-5-5-videos

---

## O que ficou SÓ como referência (e por quê)

| Material | Motivo |
|---|---|
| Prompts do **Opus-video-prompts** (joeseesun) | **Sem licença declarada** — direitos são dos autores originais. Entrou só o *método* (B5), reescrito. |
| Código/storyboard do **PDoomVideo** (John Heibel) | **Sem licença identificada** — entrou só a *ideia do fluxo* de storyboard (A2). |
| Guias STYLE.md do **Lemo-Opuscar** | **CC BY-NC 4.0** — técnica e categorias aproveitadas com crédito (A3/D3); os textos dos guias não são copiados nem republicados. |
| Personagem **Clawd** (ClaudeAnimationBase) | Marca/personagem da **Anthropic** — usamos o *sistema de emoções* (MIT) com a **onça**, nunca o Clawd. |
| Música do **PDoom** (ambas as versões) | **Não pertence aos repositórios** — técnica de sincronização sim (D1); música, só as do Romário ou livres. |
| Plugins de **design do Reel 2** (Hallmark, Astryx, Hairline, 21st MCP, Unslop) | São ferramentas de **sites/interfaces** (trabalho do Cláudio), não de vídeo — ficam só no [catálogo](repositorios-dos-reels.md). |

---

## Como a Muse usa este pacote

1. Romário pede um vídeo → a Muse identifica o tipo (mascote / explainer / talking head / Reel de alcance).
2. Escolhe **1 esquema principal** (+ no máximo 1 de apoio) e **avisa o nome do esquema** ao Romário junto da amostra/roteiro.
3. Aplica com as ferramentas atuais (gerador de vídeo, ffmpeg/montagem, legendas/transcrição) — **sem instalar nada** dos repositórios.
4. Se um esquema pedir um repositório rodando de verdade, a Muse para e pede o **OK específico** dele pra aquele repo.

*Pacote montado em 26/12/2026. Fontes completas e licenças no [catálogo de repositórios](repositorios-dos-reels.md) e na [Biblioteca do Prompt Motion](prompts-motion.md), nesta mesma pasta.*
