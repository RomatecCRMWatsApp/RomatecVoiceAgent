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

## 2. Feitos na v3.232.0 (antes "próximos passos")

| # | O que | Onde |
|---|---|---|
| A | **Voz em pedaços paralelos**: resposta com mais de 400 caracteres é dividida por frase (blocos de até 320), gerada no Edge TTS até 4 ao mesmo tempo e emendada (mesmo formato MP3). Falhou um pedaço → gera o texto inteiro como antes. | `speak()` em `src/agent/speak.ts` (`dividirEmFrases`) |
| B | **Registro de ações**: toda tool executada vai para a tabela `zayra_acoes` (tool, quem pediu, sessão, argumentos e resultado **já filtrados**, sucesso, tempo). Consulta pela tool `ultimas_acoes` (só CEO/admin): "o que você fez hoje?". | `executeTool()` em `tools.ts`, `src/services/acoesLog.ts`, `src/database/migrations-acoes.ts` |
| C | **Agenda instantânea**: "minha agenda de hoje", "o que tenho pra hoje", "compromissos da semana" respondem direto do Google Calendar, sem IA, passando pela `executeTool` (respeita a permissão do papel; sem permissão ou erro → vai para a IA). | `respostaInstantaneaComDados()` em `src/agent/instant.ts`, chamada em `think()` |
| D | **Proteção da resposta**: anexos (imagem/PDF) vão direto para a IA e não dá para filtrar o arquivo; então o texto final da ZAYRA passa por `protegerResposta()`, que tira chaves do servidor, chaves de API e chave privada. Senha/código que o próprio José pediu para ler do anexo continuam. | `src/agent/redact.ts`, aplicado em `think()` |

Testes: `src/test/seguranca-instantaneas-v3.231.0.test.ts` (10). Suíte completa na v3.232.0: 2.442 passando.

### Ainda possível no futuro
- Fala em streaming de verdade (frase a frase enquanto a IA escreve) exige a cascata de IA em streaming; só vale com conversa por voz ao vivo.

**O que não se aplica à ZAYRA** (roda no Railway e conversa pelo WhatsApp): palavra de ativação, microfone,
orbe na tela, controle do PC, modelo local (Ollama). A confirmação antes de ações de risco a ZAYRA já tem
(rascunho + "pode mandar" nas tools de WhatsApp).

---

## 3. Regras para quem for mexer
- Versionar junto com o deploy (`npm version patch|minor --no-git-tag-version`), commit `vX.Y.Z: …`.
- `npm run typecheck` e os testes da área antes do push.
- Não enfraquecer o filtro de dados sensíveis sem pedido do José; se um dado legítimo estiver sendo escondido,
  ajustar o padrão específico e acrescentar teste do caso.
