# ZAYRA / RomatecVoiceAgent — Guia Geral do Sistema

Documento mestre de convenções do projeto. Vale para qualquer pessoa ou agente
que mexa no código. **Leia a seção de release antes de cada `git push origin main`.**

## Identidade

- **Produto:** ZAYRA (Zona de Automação e Yield Romatec Agent) — assistente
  executivo da Romatec Consultoria Total.
- **CEO:** José Romário · **Local:** Açailândia/MA.
- **Stack:** Node.js 22 + TypeScript + Express + MySQL2.
- **Deploy:** Railway, automático a cada push na branch `main`.
- **Versão atual:** ver `package.json` (campo `version`) — fonte única da verdade.

## ⚠️ Regra de release — versionar SEMPRE junto com main/deploy

**Todo push para `main` (que dispara deploy no Railway) DEVE subir com o bump da
versão no mesmo commit.** Sem exceção. Commit que altera código de produção e não
mexe em `package.json` está incompleto.

Por quê: o badge de versão, a barra de status da gestão e o `buildTime` leem a
versão de `package.json`. Se a versão não muda, o time vê "deploy OK no Railway,
mas o app continua na versão antiga" e ninguém sabe se subiu. O Service Worker
também só invalida cache quando a versão muda.

### Fluxo obrigatório a cada deploy

```bash
cd "C:\Users\Ronicley Pinto\Documents\RomatecVoiceAgent"

# 1. Bump da versão (escolha o nível — ver Semver abaixo)
npm version patch --no-git-tag-version      # 3.61.1 -> 3.61.2
# npm version minor --no-git-tag-version    # 3.61.1 -> 3.62.0
# npm version major --no-git-tag-version    # 3.61.1 -> 4.0.0

# 2. Commit do código JUNTO com o package.json
git add -A
git commit -m "vX.Y.Z: descricao curta do que mudou"

# 3. Push -> deploy automatico no Railway
git push origin main
```

> `--no-git-tag-version` evita que o `npm version` crie tag/commit sozinho — o
> bump entra no mesmo commit das mudanças, do nosso jeito.

### Semver (X.Y.Z)

- **patch (Z):** correção de bug, ajuste pequeno, sem mudar comportamento esperado.
- **minor (Y):** funcionalidade nova retrocompatível (nova aba, novo endpoint, etc).
- **major (X):** mudança que quebra compatibilidade (schema, contrato de API, etc).

## Fonte única da versão

`package.json` → `readPackageVersion()` em `src/agent/identity.ts`
(`AGENT_IDENTITY.version`) → exposto em `/health` e `/api/version` (com `buildTime`
= horário do boot/deploy) → consumido pela barra de status (`obras.html`) e pelo
Service Worker. **Nunca** hardcode a versão em outro lugar; sempre puxe de
`package.json`. O teste `src/test/versao-fonte-unica.test.ts` protege isso.

## Padrões de código

- TypeScript estrito, `tsc --noEmit` limpo antes de commitar (`npm run typecheck`).
- Tratamento de erro em toda rota; nada de placeholder em produção.
- Chamadas `fetch` no front que batem em rota protegida usam
  `credentials: 'include'` (cookie httpOnly `zayra_auth`). Em 401, redireciona
  para `/login?next=<origem>`.
- Front estático em `src/public/` — o build copia para `dist/public`
  (`npm run build` = `tsc && cp -r src/public dist/public`).
- Comentários de mudança marcam a versão: `// vX.Y.Z: motivo`.

## Vídeo, reel e animação

Todo vídeo segue `.claude/skills/edicao-video-romatec/references/movimento.md` (vocabulário de
movimento) e `references/padrao-aprovado.md` (padrão do reel do Bom Jardims); diga na entrega quais
efeitos usou. Só ferramentas grátis e de código aberto (regra do José, 20/12/2026): `cinematic-film`
(filme com câmera sobre fotos e números), `lemo-opuscar` (99 estilos de filme em código, baixa a biblioteca
na hora), `manim-composer` + `manimce-best-practices` (animação de cálculo e medição), `video-shotcraft`
(receitas de tomada; nunca renderizar com Remotion, que é pago para empresa). Código: skill `ponytail`
(só o necessário). Edição local de vídeo: `ffmpeg-skill` (cortar, juntar, enquadrar, legendas, volume)
e `video-use` (editar conversando a partir do vídeo bruto; transcrição local grátis no lugar da ElevenLabs).

- **Som e mídia livres (pedido do José, 27/12/2026):** efeitos sonoros e ambiente → skill **earshot** (MIT, local, grátis; nunca a chave Gemini sem o José) e **real-sound** (trilha a partir de gravações licenciadas, sem Remotion); imagem ou som de licença aberta com crédito → skill **openverse-midia** (só CC0, domínio público, CC BY e CC BY-SA; nunca NC/ND em anúncio; foto de banco nunca passa por foto do empreendimento).
- **Buzzy liberada para cenas realistas (pedido do José, 27/12/2026):** cena ou imagem gerada por IA (pessoa, câmera de cinema, efeito) → skill **buzzy-video** (Buzzfy, paga por crédito). Sempre prévia com o custo e "sim" do José nesta conversa antes de gastar; grátis primeiro (fotos/drone reais); cena gerada nunca passa por foto real do empreendimento; termina com voz Francisca, vinheta e selo. Postar, agendar e ler números pelo Buzzfy continua proibido (quem posta é só a Muse).
## Pesquisa e marketing
- **Link do Instagram (regra do José, 30/12/2026):** toda mensagem com link instagram.com (/reel/, /p/, /tv/) ou vídeo .mp4/.mov abre na hora a skill **ler-instagram** e assiste o vídeo; nunca responder "não consigo abrir" sem rodar o script. Se a rede da sessão recusar o Instagram (403/ENOTFOUND), dizer qual host faltou e pedir o vídeo salvo pelo WhatsApp.
- **Supervisório compartilhado (regra do José, 26/12/2026):** o que o José pedir numa plataforma e servir para as outras é aplicado nas quatro: Romatec CRM, AvalieImob, ZAYRA e **Romatec_Dev** (painel de clientes, licença e cobrança, repositório `RomatecCRMWatsApp/Romatec_Dev_System_IA`). Vale para skills, agentes, regras e componentes. Antes de criar, ver se já existe em outra e copiar em vez de refazer.
- **Memória compartilhada (regra do José, 26/12/2026):** os 4 sistemas e a Muse usam uma memória única em markdown na pasta `memoria/` do repositório `RomatecCRMWatsApp/Romatec_CRM_WhatsApp` (ideia do ai-memory, MIT, sem servidor). Ao começar, ler `sistemas.md`, `passagens.md` e o assunto em `aprendizados.md`; ao terminar algo que outro sistema aproveite (lição, ferramenta nova, versão, recado), gravar 1 linha com data e sistema. Sem esse repositório na sessão: `gh api repos/RomatecCRMWatsApp/Romatec_CRM_WhatsApp/contents/memoria/<arquivo> -H "Accept: application/vnd.github.raw"`. Nunca dado de cliente, senha ou preço não confirmado. Regras em `memoria/README.md`.

- O que falaram de um tema nos últimos 30 dias → skill `last30days` (só fontes grátis, nunca login nem
  cookies de contas do José ou da Romatec).
- Texto de anúncio com psicologia de marketing → skill `marketing-psychology` (sem escassez ou prazo
  inventado; preço e condição só com dados confirmados; aprovação do José antes de publicar).
- Testar um negócio antes de lançar (conselho, painel de compradores simulados, preço, oferta, CFO, marketing, plano) → skills **founder-*** (MIT, Jakeschincariol/founder-skill, 26/12/2026): é simulação, nunca pesquisa real nem dado de anúncio; pasta `founder/` fora do repositório; preço só confirmado pelo José.
- Revisão de código (ECC, MIT, 21/12/2026): agentes `typescript-reviewer`, `code-reviewer`,
  `security-reviewer`, `database-reviewer`, `performance-optimizer` e skill `mysql-patterns`. Sem os ganchos do ECC.

## Comandos úteis

| Ação | Comando |
|------|---------|
| Dev (watch) | `npm run dev` |
| Build | `npm run build` |
| Start (prod) | `npm start` |
| Typecheck | `npm run typecheck` |
| Testes | `npm test` |

## Checklist antes do push para main

1. `npm run typecheck` limpo.
2. `npm test` passando (ou ao menos os testes da área alterada).
3. **Versão bumpada em `package.json`** (regra acima).
4. Mensagem de commit no formato `vX.Y.Z: ...`.
5. `git push origin main` → acompanhar o build no painel do Railway.
