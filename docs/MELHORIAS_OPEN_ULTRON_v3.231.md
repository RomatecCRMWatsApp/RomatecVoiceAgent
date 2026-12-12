# ZAYRA — melhorias adaptadas do Open Ultron (v3.231.0)

Origem: análise do repositório **thiruking/ultron-voice** ("Open Ultron"), derivado do **OpenJarvis**
(Hazy Research / Scaling Intelligence Lab, Stanford — https://github.com/open-jarvis/OpenJarvis),
licença **Apache-2.0**. Nenhum código foi copiado: as ideias foram reescritas em TypeScript para a ZAYRA,
com crédito nos comentários dos arquivos.

Pedido do José Romário em 12/12/2026: aproveitar o que serve para a ZAYRA.

---

## 1. O que já está implementado (no ar desde a v3.231.0)

### 1.1 Filtro de dados sensíveis nas tools — `src/agent/redact.ts`
- **Onde age:** `executeTool()` em `src/agent/tools.ts` virou um invólucro: chama `executeToolBruto()` e passa
  `data` e `error` por `ocultarEmDados()` / `ocultarSensiveis()` **antes** do resultado voltar para a IA.
- **O que esconde (vira `[oculto]`):**
  - chaves de API (OpenAI/Anthropic `sk-…`, Groq `gsk_…`, GitHub, AWS, Google `AIza…`, Slack, bot do Telegram, JWT, chave privada PEM);
  - valores das variáveis de ambiente do próprio servidor cujo nome tenha KEY, TOKEN, PASSWORD, SECRET ou SENHA (≥ 12 caracteres);
  - "senha: …", "PIN é …", "token = …", "api key …";
  - códigos de verificação ("código de verificação/acesso/segurança/confirmação/login é 482913", "OTP");
  - cartão de crédito (15–16 dígitos com dígito verificador Luhn válido).
- **O que NÃO esconde (de propósito):** CPF, CNPJ, telefone (55 + DDD), valores em R$, matrícula. Contratos,
  WhatsApp e CRM dependem desses dados.
- Falha do filtro nunca derruba a tool (try/catch devolve o resultado original).

### 1.2 Respostas instantâneas — `src/agent/instant.ts`
- **Onde age:** início de `think()` em `src/agent/think.ts`, antes de memória/RAG/IA. Só quando não há anexo.
- **Responde na hora, sem token:** "que horas são", "que dia é hoje", "que dia da semana é hoje", "qual a sua versão"
  (aceita "Zayra," / "Zaira," no começo, com ou sem acento e pontuação). Fuso: America/Fortaleza.
- Só casa a frase **inteira** e curta (≤ 60 caracteres). Qualquer coisa a mais vai para a IA normalmente.
- A conversa continua sendo salva (sessão + histórico), como nas respostas da IA.
- **Para acrescentar uma pergunta:** nova entrada em `REGRAS` (regex sobre o texto já sem acento e em minúsculas)
  + teste em `src/test/seguranca-instantaneas-v3.231.0.test.ts`.

### 1.3 Filtro de transcrição fantasma — `limparTranscricao()` em `src/agent/transcribe.ts`
- **Onde age:** fim de `transcribeAudio()` (Groq/OpenAI Whisper, `verbose_json`).
- Descarta o segmento que o Whisper marca como sem fala (`no_speech_prob > 0,6` **e** `avg_logprob < -1`)
  e frases que ele inventa no ruído: "Legendas pela comunidade Amara.org", "Obrigado por assistir",
  "Inscreva-se no canal", "Transcrição e legendas", "tchau tchau" sozinho, "obrigado" sozinho.
- Sem segmentos na resposta: só tira as frases fantasma do texto.

### 1.4 Testes
`src/test/seguranca-instantaneas-v3.231.0.test.ts` — 7 testes (ocultação, CPF/CNPJ/telefone intactos,
objetos aninhados, hora/data instantâneas, frase longa vai para a IA, segmentos sem fala e frases de legenda).
Suíte completa na v3.231.0: 2.439 testes passando.

---

## 2. Próximos passos opcionais (não implementados)

| # | Ideia | Quando vale | Onde mexer |
|---|---|---|---|
| A | **Fala em streaming frase a frase** — gerar o TTS de cada frase enquanto a IA ainda escreve | Só se a ZAYRA ganhar conversa por voz ao vivo (no WhatsApp o áudio vai pronto, não muda nada) | `src/agent/speakEdge.ts` + rota de voz |
| B | **Registro de ações** com o texto já filtrado (quem pediu, tool, argumentos, resultado resumido) | Auditoria do que a ZAYRA executou | `executeTool()` — gravar após o filtro |
| C | **Mais respostas instantâneas** usando dados locais sem IA (ex.: "quantos leads hoje", "minha agenda de hoje") | Se essas perguntas forem frequentes | `src/agent/instant.ts` — regra que chama a função do serviço direto |
| D | **Filtro também no texto de anexos** (PDF/e-mail lido antes de ir à IA) | Se anexos com senha/código forem comuns | ponto onde os anexos viram texto antes de `pensarEmCascata` |

**O que não se aplica à ZAYRA** (roda no Railway e conversa pelo WhatsApp): palavra de ativação, microfone,
orbe na tela, controle do PC, modelo local (Ollama). A confirmação antes de ações de risco a ZAYRA já tem
(rascunho + "pode mandar" nas tools de WhatsApp).

---

## 3. Regras para quem for mexer
- Versionar junto com o deploy (`npm version patch|minor --no-git-tag-version`), commit `vX.Y.Z: …`.
- `npm run typecheck` e os testes da área antes do push.
- Não enfraquecer o filtro de dados sensíveis sem pedido do José; se um dado legítimo estiver sendo escondido,
  ajustar o padrão específico e acrescentar teste do caso.
