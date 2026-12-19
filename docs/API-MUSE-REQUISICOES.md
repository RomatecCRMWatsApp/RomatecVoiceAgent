# Muse → ZAYRA: requisições de material da obra (v3.237.0)

Base: `https://<domínio do ZAYRA>/api/agentes/muse` · cabeçalho `Authorization: Bearer <MUSE_API_TOKEN>`.
Sem `MUSE_API_TOKEN` no Railway a entrada responde 503 (desligada).

## Fluxo
1. O José manda à Muse as imagens (lista, foto da prancheta, orçamento) e diz a obra.
2. A Muse lê as imagens e monta os itens (descrição, unidade, quantidade).
3. `GET /obras` → id da obra · `GET /lojas` → id da loja · `GET /obras/{id}/retirantes` → quem pode retirar.
4. `POST /obras/{id}/requisicoes` com:
   ```json
   { "loja_id": 3, "retirantes_ids": [9],
     "itens": [{ "descricao": "Cimento CP-II 50 kg", "unidade": "SC", "qtd_solicitada": 20 }],
     "observacao": "Fundação bloco B", "valor_limite": 1500 }
   ```
   Resposta: `{ id, numero, status: "aguardando_aprovacao", avisados }`.
5. O ZAYRA avisa o empreendedor da obra (WhatsApp/app) para AUTORIZAR. Só depois a loja libera.
6. Acompanhar: `GET /requisicoes?obra_id={id}` e `GET /requisicoes/{id}`.

## Limites (de propósito)
- Só requisição **da obra** (com aprovação do empreendedor). "Uso da empresa" é recusado: fica na tela da gestão.
- Não cancela, não confere nota, não faz acerto, não vê CPF/WhatsApp/foto de ninguém.
- Na dúvida sobre item, quantidade, loja ou retirante: perguntar ao José antes de enviar.
- Toda requisição criada pela Muse aparece como "Muse (agente) a pedido de José Romário" na trilha.
