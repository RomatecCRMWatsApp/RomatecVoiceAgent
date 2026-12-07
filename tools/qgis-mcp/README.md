# QGIS + Claude Desktop (QGIS MCP) — Romatec

Liga o Claude Desktop ao QGIS do escritório ([jjsantos01/qgis_mcp](https://github.com/jjsantos01/qgis_mcp)).
Com isso, o Claude abre camadas, calcula área, filtra, roda ferramentas do Processamento e gera imagem do mapa.

## 1. Instalar (uma vez por computador)

No PowerShell (não precisa de administrador):

```powershell
irm https://raw.githubusercontent.com/RomatecCRMWatsApp/RomatecVoiceAgent/main/tools/qgis-mcp/instalar-qgis-mcp.ps1 | iex
```

O script faz o seguinte:
- instala o `uv`;
- baixa o `qgis_mcp` em `Documentos\qgis_mcp`;
- copia o complemento para o QGIS;
- grava o servidor `qgis` no `claude_desktop_config.json`, com cópia de segurança `.bak-AAAAMMDD-HHMMSS`.

Depois:
1. No QGIS, abra **Complementos › Gerenciar e instalar › Todos**, busque **QGIS MCP** e marque a caixa.
2. Abra **Complementos › QGIS MCP › QGIS MCP** e clique em **Start Server**. Isso precisa ser feito toda vez que abrir o QGIS.
3. Saia do Claude Desktop pela bandeja e abra de novo. O martelo 🔨 aparece com as ferramentas do QGIS.

## 2. Levar o PA para o QGIS: Pacote QGIS

No ZAYRA, abra **PA › Mapa** (ao lado do "DXF limpo") ou **PA › Dossiês** (caixa do KML) e clique em **🧭 Pacote QGIS**.

O ZIP traz:

| Arquivo | Conteúdo |
|---|---|
| `lotes.geojson` | Lotes com LT, associado, nº, lote da vila, chácara, área, perímetro, município/CEP, situação, dossiê e impresso. Valores em aberto e vencidos só vêm para quem tem permissão de financeiro. |
| `marcos.geojson` | Marcos com código, tipo, lotes, se já existe e E/N UTM. |
| `outras_camadas.geojson` | Perímetro do PA, vila e demais camadas do DXF. |
| `projeto.json` | Nome do PA, EPSG (SIRGAS 2000 / UTM) e resumo por situação. |
| `montar_projeto.py` | Script PyQGIS que monta o projeto: cores por situação, rótulos, satélite Esri, SIRGAS UTM e zoom. |
| `LEIA-ME.txt` | Passo a passo e exemplos de pedidos ao Claude. |

O pacote não leva CPF nem telefone (LGPD).

Cores dos lotes:

| Cor | Situação |
|---|---|
| 🔴 vermelho | em atraso |
| 🟠 laranja | parcela em aberto, em dia |
| 🟢 verde | quitado |
| ⚫ preto | fora dos serviços da Romatec |
| ⚪ branco | sem associado |

### Sem Claude

No QGIS, abra **Complementos › Terminal Python › Mostrar editor**, abra o `montar_projeto.py` e clique em **Executar**.

### Com Claude Desktop

Exemplos de pedidos:
- "Define PASTA = r'C:\Users\...\QGIS_PA' e roda o script montar_projeto.py dessa pasta no QGIS"
- "Quantos lotes estão em atraso? Lista com associado e valor vencido."
- "Recalcula a área de cada lote em SIRGAS 2000 UTM e compara com o area_ha."
- "Quais marcos não estão ligados a nenhum lote?"
- "Dá zoom no LT-22 e salva uma imagem do mapa em PNG."

⚠️ A ferramenta `execute_code` roda Python dentro do QGIS. Leia o que o Claude vai rodar antes de aprovar, principalmente quando for apagar ou sobrescrever arquivo.
