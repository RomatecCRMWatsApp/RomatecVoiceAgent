---
name: openverse-midia
description: Busca e baixa imagens e sons de licença aberta no Openverse (WordPress, MIT) para vídeos, reels, artes e páginas, já com o crédito pronto. Usar quando faltar foto, textura, som de ambiente ou efeito e não houver material próprio, ou quando o José disser "acha uma imagem/som livre", "Openverse".
---

# Openverse: imagem e som livres, com crédito

O Openverse (openverse.org, código MIT do WordPress) indexa centenas de milhões de imagens e sons em
Creative Commons e domínio público. A busca é pela API pública `api.openverse.org/v1/` (sem conta).

## Passo a passo
1. Buscar (só licenças que permitem uso comercial, por padrão):
   `python3 .claude/skills/openverse-midia/scripts/openverse.py buscar imagem "chácara gramado drone" --n 10`
   `python3 .claude/skills/openverse-midia/scripts/openverse.py buscar audio "birds morning" --n 10`
   Mostra id, título, autor, licença e link de cada resultado.
2. Baixar os escolhidos para a pasta do projeto (no scratchpad, nunca no repositório):
   `python3 .claude/skills/openverse-midia/scripts/openverse.py baixar imagem <id> [<id>...] --pasta <dir>`
   Grava o arquivo e acrescenta a linha de crédito em `<dir>/CREDITOS.md`.
3. Abrir a imagem (Read) ou ouvir com `earshot describe` antes de usar.
4. Na entrega, mande o `CREDITOS.md` junto. Licença com **BY** exige o crédito na legenda, na descrição do
   post ou na tela final do vídeo; **CC0/PDM** dispensa, mas o crédito continua no arquivo.

## Cadastro grátis (feito em 27/12/2026)
- Busca anônima esbarra no limite (erro 429). O script usa o cadastro grátis de aplicativo do Openverse se achar
  `OPENVERSE_CLIENT_ID`/`OPENVERSE_CLIENT_SECRET` ou o arquivo `~/.config/openverse/registro.json` (fora do repositório,
  modo 600); o token de 12 h fica em `~/.config/openverse/token.json`.
- O cadastro foi feito com o e-mail contato@consultoriaromatec.com.br e só vale depois que alguém clica no link de
  confirmação que chega lá. Conferir: `/v1/rate_limit/` mostra `"verified": true`.
- Nunca grave client_id/client_secret no repositório nem em variável de ambiente em texto aberto.

## Regras da Romatec
- Licenças aceitas por padrão: CC0, PDM (domínio público), CC BY e CC BY-SA. **Nunca NC (não comercial) nem ND
  (sem modificação)** em peça de anúncio ou de venda; o script já filtra (`license_type=commercial,modification`).
- Foto de banco **não** é foto do empreendimento: nunca apresente imagem do Openverse como se fosse o Bom Jardims, um
  imóvel do cliente ou a obra. Serve de textura, fundo, ilustração ou som de ambiente.
- Pessoa reconhecível ou marca na imagem: não usar em anúncio (direito de imagem fica fora da licença CC).
- Dado de cliente nunca vai na busca.
- Se o site responder 403/ENOTFOUND uma vez, não insista: avise o José (a rede da sessão precisa liberar
  `api.openverse.org`).
- Vídeo final segue as regras de cada plataforma (vinheta, selo, voz aprovada).
