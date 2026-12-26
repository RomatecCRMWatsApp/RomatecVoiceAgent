---
name: login-passkey
description: Coloca "Entrar com rosto ou digital" (passkey / WebAuthn) numa plataforma Romatec — AvalieImob (Python/FastAPI/Mongo), Romatec CRM e ZAYRA (Node/TypeScript/Express/MySQL). Cadastro do aparelho em Configurações, botão no login, lista e remoção de aparelhos, testes com um aparelho de software. Usar para "login com rosto", "login com digital", "Face ID", "biometria no login", "passkey", "chave de acesso".
---

# Entrar com rosto ou digital (passkey)

O celular ou o computador guarda a chave e confere o rosto/digital. A plataforma só recebe uma
**assinatura** e confere com a **chave pública** que guardou. Rosto, digital e senha do aparelho
**nunca** chegam ao servidor (bom para a LGPD: não é dado biométrico nosso).

Feito no AvalieImob (v1.4.1870), no Romatec CRM (v1.370.0) e na ZAYRA (v3.242.0). Esta skill é a receita para levar às outras plataformas.

## Regras (José, 26/12/2026)

- **Soma, não substitui.** E-mail, Google e CPF/código continuam. Passkey é mais uma forma.
- Botão **"Entrar com rosto ou digital"** no login, só quando o navegador aceita (`window.PublicKeyCredential`).
- Ativar em **Configurações** ("Ativar neste aparelho"), com lista dos aparelhos e botão de remover (segurar p/ confirmar).
- Texto para o cliente: "rosto ou digital", nunca "WebAuthn"/"FIDO2". Chame de **plataforma**.
- Bibliotecas só grátis e de código aberto: Python `webauthn` (BSD-3), Node `@simplewebauthn/server` e `@simplewebauthn/browser` (MIT).
- Conferir no celular de verdade (iPhone iOS 16+ e Android atual) antes de anunciar.

## Como funciona (4 chamadas)

| Rota | Quem | O que faz |
| --- | --- | --- |
| `POST /auth/passkey/cadastro/opcoes` | logado | gera o desafio de cadastro |
| `POST /auth/passkey/cadastro` | logado | confere e guarda a chave pública |
| `POST /auth/passkey/entrar/opcoes` | público, limite 20/min | gera o desafio de entrada (sem lista de chaves = o aparelho oferece as contas dele) |
| `POST /auth/passkey/entrar` | público, limite 10/min | confere a assinatura, atualiza o contador e devolve a MESMA sessão do login por e-mail |
| `GET /auth/passkey` · `DELETE /auth/passkey/:id` | logado | lista / remove (sempre filtrando pelo dono) |

Pontos que quebram se esquecer:

1. **RP ID = domínio registrável** (`romatecavalieimob.com.br`, `romateccrm.com`…), não o `www.`.
   Assim vale no `www.` e no domínio sem www. Origens aceitas: `https://www.<dominio>` e `https://<dominio>`.
   Em teste local, configurar por variável (`PASSKEY_RP_ID=localhost`, `PASSKEY_ORIGINS=http://localhost:3000`).
2. **Desafio guardado no banco, de uso único, vale 5 min.** Nunca em memória: há vários workers
   e o desafio criado num volta noutro. Apagar ao usar (`find_one_and_delete` / `DELETE ... RETURNING`).
3. Cadastro com `residentKey: required` e `userVerification: required` (é isso que pede rosto/digital
   e permite entrar sem digitar e-mail).
4. Guardar `sign_count` e atualizar a cada entrada (a biblioteca recusa contador que volta = clone).
5. `excludeCredentials` no cadastro com as chaves que a conta já tem (não ativar o mesmo aparelho 2x).
6. Rota de entrada pública precisa estar na lista de rotas públicas do interceptor 401 do front.
7. Conta bloqueada (força bruta) continua bloqueada também na passkey.

## AvalieImob (referência pronta — copiar a lógica)

- Back: `backend/services/passkey.py` (toda a regra), rotas no fim de `backend/routes/auth.py`,
  índices em `backend/db.py` (`passkeys.id` único, `passkeys.user_id`, TTL em `passkey_desafios.expira`).
- Front: `frontend/src/lib/passkey.js` (sem biblioteca: converte base64url ↔ ArrayBuffer),
  `components/auth/EntrarComPasskey.jsx` (login) e `components/auth/PasskeyCard.jsx` (Configurações).
- Teste: `backend/tests/test_passkey.py` — aparelho de SOFTWARE (chave EC P-256, atestado `none`)
  faz cadastro e entrada de verdade, prova uso único do desafio, recusa assinatura de outro aparelho
  e isola contas. Copie esse teste para a outra plataforma: é o que garante que funciona sem celular.

## Romatec CRM (referência Node pronta — v1.370.0)

- Servidor: `server/passkey.ts` (toda a regra) + rotas tRPC em `server/routers.ts` › `auth.passkey*`
  (`passkeyEntrarOpcoes`/`passkeyEntrar` públicas com limite; `passkeyCadastroOpcoes`, `passkeyCadastrar`,
  `passkeys`, `passkeyRemover` logadas). A entrada abre a MESMA sessão do login por senha/Google.
- Banco (4 lugares, skill romatec-migracao): `drizzle/schema.ts` (`passkeys`, `passkeyDesafios`),
  `server/_core/migrations/addPasskeys.ts`, chamada no `server/_core/index.ts`, espelho em `initSqlite.ts`.
- Telas: `client/src/components/acesso/EntrarComPasskey.tsx` (login) e `client/src/components/PasskeysConta.tsx`
  (Meu cadastro, que todos os perfis abrem).
- Teste: `server/passkey.test.ts` — aparelho de software em TypeScript (EC P-256, atestado `none`, CBOR pelo
  `isoCBOR` de `@simplewebauthn/server/helpers`). Copie para outra plataforma Node.

## ZAYRA (referência Express + mysql2 + HTML puro — v3.242.0)

- Servidor: `src/services/auth/passkey.ts` (regra + tabelas criadas na hora com `CREATE TABLE IF NOT EXISTS`)
  e rotas em `src/routes/auth.ts` (`/api/auth/passkey/...`). A entrada usa `abrirSessao()`, o mesmo núcleo do
  login Google (cookie `zayra_auth`, conta bloqueada continua bloqueada, `auth_logs`).
- **RP ID pelo host da requisição** (`rpDaRequisicao`): a ZAYRA está em `<nome>.up.railway.app` e `up.railway.app`
  é sufixo público, então a chave fica presa ao endereço completo. Domínio próprio: `PASSKEY_RP_ID`.
- Navegador sem bundler: `src/public/js/passkey.js` (base64url ↔ ArrayBuffer, `window.Passkey`), carregado
  ANTES do script da página. Botão no `login.html`; cartão em Configurações › Segurança (`renderCfgPasskeys` no `obras.html`).
- Teste: `src/test/passkey-v3.242.0.test.ts` — mesmo aparelho de software, com o `pool` trocado por um banco falso em memória.

## Outra plataforma Node + TypeScript + Express + MySQL

```bash
npm i @simplewebauthn/server @simplewebauthn/browser
```

Tabelas:

```sql
CREATE TABLE passkeys (
  id VARCHAR(255) PRIMARY KEY,          -- credential id (base64url)
  user_id VARCHAR(64) NOT NULL,
  public_key TEXT NOT NULL,             -- base64url
  sign_count INT NOT NULL DEFAULT 0,
  transports VARCHAR(255) NULL,
  nome VARCHAR(80) NOT NULL,            -- "iPhone", "Celular Android"…
  criado_em DATETIME NOT NULL, usado_em DATETIME NULL,
  INDEX (user_id)
);
CREATE TABLE passkey_desafios (
  id VARCHAR(64) PRIMARY KEY, challenge VARCHAR(255) NOT NULL,
  tipo ENUM('cadastro','entrada') NOT NULL, user_id VARCHAR(64) NULL, expira DATETIME NOT NULL
);
```

Servidor (resumo; tratar erro com mensagem em português e status 400/401):

```ts
import { generateRegistrationOptions, verifyRegistrationResponse,
         generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';

const RP_ID = process.env.PASSKEY_RP_ID ?? 'romateccrm.com';
const ORIGENS = [`https://www.${RP_ID}`, `https://${RP_ID}`, ...(process.env.PASSKEY_ORIGINS ?? '').split(',').filter(Boolean)];

// cadastro/opcoes (logado)
const opts = await generateRegistrationOptions({
  rpID: RP_ID, rpName: 'Romatec CRM', userName: user.email, userDisplayName: user.nome,
  userID: new TextEncoder().encode(String(user.id)),
  authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  excludeCredentials: chavesDaConta.map(c => ({ id: c.id })),
});
// gravar desafio { id, challenge: opts.challenge, tipo:'cadastro', user_id, expira: +5min } → devolver { desafio_id, opcoes: opts }

// cadastro (logado): apagar o desafio (uso único) e conferir
const v = await verifyRegistrationResponse({ response: credencial, expectedChallenge: d.challenge,
  expectedOrigin: ORIGENS, expectedRPID: RP_ID, requireUserVerification: true });
// v.registrationInfo.credential → { id, publicKey (Uint8Array → base64url), counter }

// entrar/opcoes (público)
const optsE = await generateAuthenticationOptions({ rpID: RP_ID, userVerification: 'required' });

// entrar (público): achar a chave por credencial.id, conferir, atualizar sign_count, abrir a sessão normal
const ve = await verifyAuthenticationResponse({ response: credencial, expectedChallenge: d.challenge,
  expectedOrigin: ORIGENS, expectedRPID: RP_ID, requireUserVerification: true,
  credential: { id: chave.id, publicKey: base64urlParaBytes(chave.public_key), counter: chave.sign_count } });
```

Navegador (React):

```ts
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
const { desafio_id, opcoes } = await api.post('/auth/passkey/cadastro/opcoes');
const credencial = await startRegistration({ optionsJSON: opcoes });
await api.post('/auth/passkey/cadastro', { desafio_id, credencial });
```

(Ou copiar o `lib/passkey.js` do AvalieImob, que faz o mesmo sem biblioteca.)

## Checklist de entrega

- [ ] Teste com aparelho de software passando (cadastro, entrada, uso único, outro aparelho recusado, isolamento).
- [ ] Rotas públicas com limite de tentativas; rotas de gestão filtrando pelo dono.
- [ ] Botão no login + card em Configurações conferidos em 390 px (skill de conferir tela da plataforma).
- [ ] Teste real em iPhone e Android no domínio de produção (passkey não funciona em IP nem em http, só em `https` ou `localhost`).
- [ ] Nota de atualização para o usuário (no AvalieImob: `backend/data/releases.json`).
