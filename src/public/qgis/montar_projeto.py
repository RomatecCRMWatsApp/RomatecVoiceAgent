# -*- coding: utf-8 -*-
"""
ZAYRA / Romatec — monta o projeto do PA no QGIS a partir do "Pacote QGIS" (v3.218.0).

Como rodar:
  - QGIS > Complementos > Terminal Python > "Mostrar editor" > abrir este arquivo > Executar; ou
  - pelo Claude Desktop com o QGIS MCP: "roda o script montar_projeto.py que esta em <pasta>".

O que faz (sem apagar nada que ja esteja aberto):
  - cria o grupo "PA <nome>" (se ja existir, troca pelo novo);
  - lotes coloridos por situacao, rotulo LT-NN + nome do associado;
  - marcos (pontos dourados, rotulo com o codigo a partir de 1:5.000);
  - perimetro, vila e demais camadas do DXF;
  - satelite Esri ao fundo;
  - SIRGAS 2000 / UTM do PA como sistema do projeto, zoom nos lotes;
  - salva o projeto na mesma pasta se ele ainda nao tiver arquivo.
"""
import os
import json
from urllib.parse import quote

from qgis.core import (
    Qgis,
    QgsProject,
    QgsVectorLayer,
    QgsRasterLayer,
    QgsCoordinateReferenceSystem,
    QgsCoordinateTransform,
    QgsCategorizedSymbolRenderer,
    QgsRuleBasedRenderer,
    QgsSingleSymbolRenderer,
    QgsRendererCategory,
    QgsFillSymbol,
    QgsLineSymbol,
    QgsMarkerSymbol,
    QgsPalLayerSettings,
    QgsTextFormat,
    QgsTextBufferSettings,
    QgsVectorLayerSimpleLabeling,
)
from qgis.PyQt.QtGui import QColor


def _pasta_do_pacote():
    g = globals()
    if g.get("PASTA") and os.path.isdir(g["PASTA"]):
        return g["PASTA"]
    f = g.get("__file__")
    if f and os.path.isfile(os.path.join(os.path.dirname(os.path.abspath(f)), "lotes.geojson")):
        return os.path.dirname(os.path.abspath(f))
    if os.path.isfile(os.path.join(os.getcwd(), "lotes.geojson")):
        return os.getcwd()
    try:
        from qgis.PyQt.QtWidgets import QFileDialog
        d = QFileDialog.getExistingDirectory(None, "Pasta do Pacote QGIS (onde esta o lotes.geojson)")
        if d:
            return d
    except Exception:
        pass
    raise RuntimeError("Nao achei a pasta do pacote. Defina PASTA = r'C:\\...\\QGIS_PA' e rode de novo.")


PASTA = _pasta_do_pacote()
with open(os.path.join(PASTA, "projeto.json"), encoding="utf-8") as fh:
    CFG = json.load(fh)

projeto = QgsProject.instance()
raiz = projeto.layerTreeRoot()
NOME_GRUPO = "PA " + str(CFG.get("projeto") or "Romatec")

# --- grupo (troca o anterior, se rodar de novo) ---
antigo = raiz.findGroup(NOME_GRUPO)
if antigo is not None:
    for no in antigo.findLayers():
        projeto.removeMapLayer(no.layerId())
    raiz.removeChildNode(antigo)
grupo = raiz.insertGroup(0, NOME_GRUPO)


def _camada(arquivo, nome):
    caminho = os.path.join(PASTA, arquivo)
    if not os.path.isfile(caminho):
        return None
    lay = QgsVectorLayer(caminho, nome, "ogr")
    if not lay.isValid():
        print("Camada invalida:", caminho)
        return None
    lay.setProviderEncoding("UTF-8")
    return lay


def _rotulo(lay, expressao, tamanho=9, cor="white", buffer="black", escala_max=None):
    pal = QgsPalLayerSettings()
    pal.fieldName = expressao
    pal.isExpression = True
    pal.enabled = True
    fmt = QgsTextFormat()
    fmt.setSize(tamanho)
    fmt.setColor(QColor(cor))
    buf = QgsTextBufferSettings()
    buf.setEnabled(True)
    buf.setSize(1.0)
    buf.setColor(QColor(buffer))
    fmt.setBuffer(buf)
    pal.setFormat(fmt)
    if escala_max:
        pal.scaleVisibility = True
        pal.minimumScale = escala_max  # mais afastado em que o rotulo aparece (1:escala_max)
        pal.maximumScale = 1
    lay.setLabeling(QgsVectorLayerSimpleLabeling(pal))
    lay.setLabelsEnabled(True)


# --- lotes: cor por situacao ---
CORES = [
    ("EM_ATRASO", "Em atraso", "239,68,68,110", "185,28,28"),
    ("EM_DIA", "Parcela em aberto (em dia)", "245,158,11,100", "180,83,9"),
    ("QUITADO", "Quitado", "132,204,22,90", "63,98,18"),
    ("SEM_PLANO", "Sem plano de pagamento", "148,163,184,90", "71,85,105"),
    ("VINCULADO", "Com associado", "59,130,246,80", "29,78,216"),
    ("SEM_ASSOCIADO", "Sem associado vinculado", "255,255,255,40", "120,120,120"),
    ("FORA", "Fora dos servicos da Romatec", "0,0,0,200", "220,38,38"),
]
lotes = _camada("lotes.geojson", "Lotes")
if lotes is not None:
    cats = []
    for valor, rot, cor, borda in CORES:
        s = QgsFillSymbol.createSimple({"color": cor, "outline_color": borda, "outline_width": "0.5"})
        cats.append(QgsRendererCategory(valor, s, rot))
    lotes.setRenderer(QgsCategorizedSymbolRenderer("situacao", cats))
    _rotulo(lotes, "\"rotulo\" || coalesce('\\n' || \"associado_curto\", '')", 9)
    projeto.addMapLayer(lotes, False)
    grupo.addLayer(lotes)

# --- marcos ---
marcos = _camada("marcos.geojson", "Marcos")
if marcos is not None:
    marcos.setRenderer(QgsSingleSymbolRenderer(QgsMarkerSymbol.createSimple(
        {"name": "circle", "color": "201,168,76", "outline_color": "0,0,0", "size": "2.2"})))
    _rotulo(marcos, "\"nome\"", 8, "white", "black", escala_max=5000)
    projeto.addMapLayer(marcos, False)
    grupo.insertLayer(0, marcos)

# --- perimetro, vila, estradas etc. ---
outras = _camada("outras_camadas.geojson", "Perimetro, vila e camadas do DXF")
if outras is not None and outras.featureCount() > 0:
    raiz_regra = QgsRuleBasedRenderer.Rule(None)
    estilos = [
        ("PERIMETRO", "\"tipo\" = 'PERIMETRO'", QgsFillSymbol.createSimple({"color": "0,0,0,0", "outline_color": "255,215,0", "outline_width": "1.2"})),
        ("Vila", "\"tipo\" = 'VILA'", QgsFillSymbol.createSimple({"color": "59,130,246,40", "outline_color": "59,130,246", "outline_width": "0.8"})),
        ("Areas fechadas", "\"tipo\" NOT IN ('PERIMETRO','VILA') AND geometry_type($geometry) = 'Polygon'",
         QgsFillSymbol.createSimple({"color": "34,197,94,35", "outline_color": "21,128,61", "outline_width": "0.5"})),
        ("Linhas", "geometry_type($geometry) = 'Line'", QgsLineSymbol.createSimple({"line_color": "250,250,250", "line_width": "0.6", "line_style": "dash"})),
    ]
    for rot, expr, sym in estilos:
        regra = QgsRuleBasedRenderer.Rule(sym, 0, 0, expr, rot)
        raiz_regra.appendChild(regra)
    outras.setRenderer(QgsRuleBasedRenderer(raiz_regra))
    projeto.addMapLayer(outras, False)
    grupo.addLayer(outras)

# --- satelite Esri (so uma vez) ---
NOME_SAT = "Satelite (Esri World Imagery)"
if not projeto.mapLayersByName(NOME_SAT):
    url = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
    sat = QgsRasterLayer("type=xyz&url=" + quote(url, safe=":/") + "&zmin=0&zmax=19", NOME_SAT, "wms")
    if sat.isValid():
        projeto.addMapLayer(sat, False)
        raiz.addLayer(sat)
    else:
        print("Satelite indisponivel (sem internet?) — as camadas do PA foram carregadas mesmo assim.")

# --- SIRGAS 2000 / UTM do PA + zoom ---
crs = QgsCoordinateReferenceSystem("EPSG:" + str(CFG.get("epsg") or 4674))
if crs.isValid():
    projeto.setCrs(crs)
try:
    canvas = iface.mapCanvas()  # noqa: F821 — "iface" existe no terminal do QGIS
    if lotes is not None and lotes.featureCount() > 0:
        tr = QgsCoordinateTransform(lotes.crs(), projeto.crs(), projeto)
        ext = tr.transformBoundingBox(lotes.extent())
        ext.scale(1.08)
        canvas.setExtent(ext)
        canvas.refresh()
except NameError:
    pass

if not projeto.fileName():
    destino = os.path.join(PASTA, "PA_Romatec.qgz")
    projeto.write(destino)
    print("Projeto salvo em", destino)

resumo = CFG.get("resumo") or {}
print("Pacote QGIS carregado:", CFG.get("projeto"), "| lotes por situacao:", resumo, "| QGIS", Qgis.version())
