# Catálogo de Repositórios dos Reels — Animação e Design

- **Origem:** dois Reels enviados pelo Romário em 26/12/2026
  - Reel 1 — @romuloacneres (animação com IA/Claude): https://www.instagram.com/reel/DhbKqMNTHcT/
  - Reel 2 — @fabianocarvalhojr (plugins de design pro Claude): https://www.instagram.com/reel/Dg03YEtxzuV/
- **Catalogado em:** 26/12/2026 (estrelas e datas conferidas nas páginas dos repositórios e em fontes secundárias na mesma data)

## ⚠️ Regra de uso (regra do Romário)

> Repositório de terceiros é **só referência**: ler, aprender a técnica e conferir a licença.
> **Nada aqui foi instalado nem executado.** Rodar qualquer um destes projetos exige o **OK específico do Romário** para aquele repositório.
> Onde a licença é restritiva ou não existe, o material serve apenas como **ideia** — não copiar código nem prompts.

> **Nota do Claude (26/12/2026):** nos 4 sistemas já estavam instaladas antes deste catálogo as skills `lemo-opuscar` (MIT, 20/12/2026) e `hallmark` (MIT, design de telas). Os demais repositórios seguem só como referência.

---

## Seção 1 — Animação (Reel 1 · @romuloacneres)

O Reel anuncia "8 repositórios": são 7 nomes, com o **PDoom em duas versões** (dois autores, mesma música) — totalizando os 8.

### 1. Lemo-Opuscar
- **Link:** https://github.com/lemomo-ai/lemo-opuscar
- **Autor:** Lemomo (LemoLab)
- **Estrelas:** ~28,9 mil · **Última atualização:** 26/11/2026
- **Licença:** **mista** — código sob MIT; os guias e prompts de estilo (STYLE.md etc.) sob **CC BY-NC 4.0**, com permissão adicional no LICENSE para usar os estilos nos próprios filmes, inclusive comerciais e para clientes; filmes de demonstração sob CC BY 4.0
- **O que é:** caixa de ferramentas de estilos de filme feitos 100% em código para o Claude Code: **99 estilos prontos** em 15 categorias (explainer de quadro branco e lousa, desenho de palito, motion suíço, aquarela, ukiyo-e, anime cel anos 80, newsreel anos 20 etc.). Cada estilo traz o prompt de estilo + um filme demo feito só com código, sem modelo de vídeo.
- **Utilidade pro Romário:** é a maior biblioteca de "caras" prontas pros vídeos dele — explainers da AvalieImob, aberturas e clipes da mascote ganham um estilo visual definido em vez de sair do zero a cada vídeo.

### 2. Mg-styles-15
- **Link:** https://github.com/Vincentwei1021/mg-styles-15
- **Autor:** Yihao (Vincent) Wei
- **Estrelas:** 5.109 · **Criado em:** 02/10/2026
- **Licença:** **MIT** (código, prompts, docs e filmes do projeto)
- **O que é:** **15 estilos de motion design**, cada um com um filme de 10 segundos feito pelo Claude escrevendo código a partir de **um prompt** — e o repositório publica tudo: o filme, as notas de estilo, o **prompt completo** e o código-fonte. Estilos: flat vector, line art, isométrico 2.5D, render 3D, cel frame a frame, colagem, liquid motion, shape morph, Bauhaus, synthwave, aurora/glass, sticker explainer, pixel art, HUD cyberpunk e **legendas de variedade em 9:16 (vertical)**. Inclui renderizador próprio e kit de áudio sintetizado.
- **Utilidade pro Romário:** os prompts são MIT e curtos — dá pra adaptar direto pros Reels: o estilo "Variety Captions 9:16" é exatamente o formato de legenda animada de programa de variedades usado em vídeo vertical, e o "Sticker Explainer" serve pros explainers rápidos do Bom Jardims.

### 3. ClaudeAnimationBase
- **Link:** https://github.com/JohnHeibel/ClaudeAnimationBase
- **Autor:** John Heibel
- **Estrelas:** ~3,8 mil · **Criado em:** 23/09/2026
- **Licença:** **MIT** — com uma ressalva do ecossistema: o personagem de exemplo (Clawd) é da Anthropic; o motor e o sistema de emoções são MIT, o personagem de exemplo não deve ser usado como mascote própria
- **O que é:** kit inicial para animar desenhos "pintados à mão" com o Claude (p5.js + p5.brush): um personagem com **31 emoções atuadas** (alegria, orgulho, susto, ideia, sono etc.), olhos, bocas, chapéus, danças, motor de pintura/timing/câmera e o guia `ANIMATION_GUIDE.md` com as regras de animação (nada fica parado, o rosto atua em vez de "pular" de expressão, sempre há transição, algo acontece em toda cena).
- **Utilidade pro Romário:** é o modelo perfeito pra **onça do Bom Jardims**: trocar o personagem de exemplo pela onça e manter o sistema — uma "folha de emoções" dela (joinha, orgulhosa, surpresa, chamando pro mapa) com regras de atuação consistentes em todos os vídeos.

### 4. Opus-video-prompts
- **Link:** https://github.com/joeseesun/opus-video-prompts
- **Autor:** joeseesun
- **Estrelas:** ~1,5 mil · **Última atualização:** 27/09/2026
- **Licença:** **sem licença declarada — uso restrito por padrão** (o próprio repo avisa: os direitos de cada prompt pertencem ao autor original)
- **O que é:** coleção de prompts completos, prontos pra colar, que já geraram vídeos reais com o Claude Opus escrevendo código: **18 prompts completos + 54 casos públicos** documentados (o Reel fala em "31 prompts e 54 exemplos" — o número documentado no repo é 18 completos; os 31 aparecem como contagem de uma categoria correlata). Destaque: os templates profissionais do @twoclipping (filme de lançamento de produto minimalista, com estrutura de insumos/direção/estrutura/montagem).
- **Utilidade pro Romário:** **só como referência de ideia** (sem licença): vale estudar a *estrutura* dos prompts profissionais — pedir os insumos antes, mostrar o roteiro na grade da batida antes de renderizar, lista de efeitos proibidos — e reescrever com as nossas palavras nos nossos templates.

### 5. PDoom-video — versão mexicat
- **Link:** https://github.com/mexicat/pdoom-video
- **Autor:** mexicat
- **Estrelas:** não exibido nas fontes consultadas · **Criado em:** 24/09/2026
- **Licença:** **MIT** (o código; **a música não é do repositório** — usar música própria)
- **O que é:** uma das duas versões do videoclipe da música "I'm Upping My P(doom)" renderizado inteiramente em código: **tipografia karaokê sincronizada palavra por palavra**, cada quadro é função determinística do tempo da música, exportação em 1080p60/4K60.
- **Utilidade pro Romário:** é a referência técnica do **esquema de letra sincronizada** — serve pros vídeos de música dele (ex.: as canções que ele gera) e pra qualquer Reel em que a palavra precisa entrar exatamente na batida/fala.

### 6. PDoomVideo — versão John Heibel
- **Link:** https://github.com/JohnHeibel/PDoomVideo
- **Autor:** John Heibel
- **Estrelas:** 3.133 · **Criado em:** 22/09/2026
- **Licença:** **sem licença identificada nos metadados do repositório — tratar como referência apenas**
- **O que é:** a outra versão do mesmo clipe: código-fonte completo de um videoclipe desenhado à mão (p5.js/p5.brush) em **9 capítulos**, com storyboard público (`STORYBOARD.md`) e bíblia de estilo; foi a base da qual nasceu o ClaudeAnimationBase (item 3).
- **Utilidade pro Romário:** **só referência de fluxo de trabalho**: o storyboard capítulo a capítulo (tempo × letra × cena × saída) é o modelo de como planejar um vídeo de mascote/música antes de gerar qualquer quadro.

### 7. awesome-opus5-5-videos
- **Link:** https://github.com/yihui-dev/awesome-opus5-5-videos
- **Autor:** Yihui (yihui-dev)
- **Estrelas:** 18.178 · **Criado em:** 27/09/2026
- **Licença:** **MIT** para a lista — mas **cada vídeo e prompt pertence ao criador original** (linkado em cada entrada)
- **O que é:** coleção de vídeos virais feitos com o Claude Opus escrevendo animação em código, cada um com o prompt do criador: **703 prompts**, **418 com remake ao vivo** lado a lado no site Skillry. Categorias: motion graphics (58), explainers (16), cenas 3D (14), jogos/interativos (12) e mais.
- **Utilidade pro Romário:** banco de inspiração testada: antes de inventar um esquema novo, procurar aqui um vídeo parecido que já viralizou, ver o remake e adaptar a ideia (com crédito ao criador) pro tema dele.

### 8. awesome-claude-5-5-videos
- **Link:** https://github.com/athemeroy/awesome-claude-5-5-videos
- **Autor:** athemeroy
- **Estrelas:** não exibido nas fontes consultadas · **Criado em:** 25/09/2026
- **Licença:** **CC BY 4.0** (com atribuição)
- **O que é:** mais que uma lista: um **guia de campo** de vídeos com Claude 5.5 — **597 posts verificados** (Opus, Sonnet e testes do Fable rotulados separadamente), com prompts publicados, comparativos lado a lado e **benchmarks de custo** (quanto custou gerar cada tipo de vídeo) e um estudo empírico de 1.119 arquivos.
- **Utilidade pro Romário:** serve pra **calibrar expectativa e custo**: quanto tempo/dinheiro um explainer, um 3D ou um clipe costuma levar nesse fluxo, antes de aprovar uma produção maior.

---

## Seção 2 — Design de sites (Reel 2 · @fabianocarvalhojr)

Estes são plugins/skills de **design de sites e interfaces** — úteis sobretudo pro trabalho do **Cláudio** (CRM, plataforma AvalieImob, páginas da Romatec). Ficam **só catalogados como referência**, fora do pacote de produção de vídeo.

### 1. Hallmark
- **Link:** https://github.com/Nutlope/hallmark
- **Autor:** Nutlope (Together AI)
- **Estrelas:** 72.939 · **Criado em:** 27/04/2026
- **Licença:** **MIT**
- **O que é:** skill de design "anti-AI-slop" pro Claude Code/Cursor/Codex: **50 temas** (materiais completos: papel, tipografia, cor, componentes), regras de qualidade em camadas (o que nunca pode sair, padrões e acabamento), lint do resultado num navegador real contra os "vícios de IA" (rótulo em caixa-alta sobre todo título, uma palavra colorida no headline, hero que não encaixa na tela etc.) e comandos de **redesign** e **auditoria** de páginas existentes.
- **Utilidade:** landing pages e páginas de campanha da Romatec/AvalieImob com cara de designer humano — e auditoria das páginas atuais.

### 2. Astryx
- **Link:** https://github.com/meta/astryx
- **Autor:** Meta
- **Estrelas:** ~37,8 mil · **Lançado em:** 18/06/2026 (beta)
- **Licença:** **MIT**
- **O que é:** o design system que a Meta usou por 8 anos em **13 mil+ aplicativos internos**, aberto como open source: **150+ componentes acessíveis** em React + StyleX, temas de marca, modo escuro, templates prontos, CLI e servidor MCP — desenhado para humanos e agentes de IA construírem do mesmo jeito, a partir da mesma referência.
- **Utilidade:** base sólida e gratuita se o Cláudio quiser padronizar componentes de telas novas do CRM/plataforma em React.

### 3. Hairline
- **Link:** https://github.com/lucasmarkes/hairline
- **Autor:** Lucas Marques
- **Estrelas:** ~5,2 mil
- **Licença:** **MIT**
- **O que é:** biblioteca de **33 figuras isométricas de linha** em SVG puro (sem dependências) que **reagem ao cursor** — um telefone que se desmonta em camadas, um cofre que gira o dial, um gráfico que levanta o histórico. Acompanha a skill `hairline-create`, que ensina ao agente as **10 regras de desenho** do estilo e gera figuras novas a partir de uma frase.
- **Utilidade:** ilustrações leves e elegantes pra páginas e apresentações (inclusive temas de topografia/agrimensura: terreno, camadas, medição) sem pesar o site.

### 4. 21st.dev MCP
- **Link:** https://github.com/21st-dev/magic-mcp (hoje o servidor se chama **21st MCP**)
- **Autor:** 21st.dev
- **Estrelas:** ~6,7 mil · **Criado em:** 19/02/2025
- **Licença:** **ISC** no repositório — atenção: o serviço atual é **hospedado** e exige conta/chave de API; a busca é gratuita e o código dos componentes tem limite diário no plano free
- **O que é:** servidor MCP que dá ao agente acesso a **10 mil+ componentes React/Tailwind** reais (com o código), temas, templates e logos: o agente procura, mostra opções, baixa o código do componente escolhido e confere a UI que ele mesmo escreveu.
- **Utilidade:** acelera telas novas do Cláudio reaproveitando componentes prontos em vez de desenhar tudo do zero.

### 5. Unslop
- **Link:** https://github.com/heydamir/unslop
- **Autor:** Damir Sokolovsky (@heydamir)
- **Estrelas:** ~34,1 mil · **Criado em:** 29/10/2026
- **Licença:** **CC BY 4.0** (uso comercial permitido, com crédito ao autor e link pro repositório)
- **O que é:** skill que pega uma interface "vibecoded" com cara de IA e **refatora tela por tela** como um designer fazendo revisão com caneta vermelha: primeiro lista todos os sinais de "slop" (gradientes roxos, brilhos, emojis como rótulo, textos gritados, espaçamento irregular), define uma direção a partir do produto e corrige passe a passe.
- **Utilidade:** revisão de qualidade das telas geradas por IA (páginas da Romatec, telas do app) antes de publicar.

---

## Resumo de licenças

| Item | Licença | Pode aproveitar como? |
|---|---|---|
| Lemo-Opuscar | MIT (código) + CC BY-NC 4.0 (guias/prompts, com permissão p/ filmes próprios incl. comerciais) | Técnica e estilos com crédito; não republicar os guias |
| Mg-styles-15 | MIT | Prompts e técnica, com crédito |
| ClaudeAnimationBase | MIT (personagem Clawd é da Anthropic) | Motor/emoções com personagem próprio |
| Opus-video-prompts | **Sem licença** | **Só ideia** — reescrever com palavras próprias |
| PDoom-video (mexicat) | MIT (música não incluída) | Técnica de karaokê/tipografia sincronizada |
| PDoomVideo (Heibel) | **Sem licença identificada** | **Só ideia** — fluxo/storyboard |
| awesome-opus5-5-videos | MIT (conteúdo é dos criadores) | Inspiração com crédito ao criador |
| awesome-claude-5-5-videos | CC BY 4.0 | Referência com atribuição |
| Hallmark | MIT | Referência (design — Cláudio) |
| Astryx | MIT | Referência (design — Cláudio) |
| Hairline | MIT | Referência (design — Cláudio) |
| 21st.dev MCP | ISC + serviço hospedado c/ conta | Referência (design — Cláudio) |
| Unslop | CC BY 4.0 | Referência (design — Cláudio) |

*Catálogo de referência — nenhum repositório foi instalado ou executado. Conferido em 26/12/2026.*
