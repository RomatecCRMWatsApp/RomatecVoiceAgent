# Tour AvalieImob v2: telas nítidas em cima (rolagem com easing, zoom, wipe com motion blur), José embaixo,
# selo da seção na emenda (mask reveal), legenda palavra por palavra no ritmo da voz, grain leve.
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = os.path.dirname(os.path.abspath(__file__))
T = "/tmp/claude-0/-home-user/876842da-3100-5e65-8c77-15ab4e9f6e46/scratchpad/tour"
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
W, H, FPS, HT = 1080, 1920, 30, 960
DUR = 83.2
VERDE = (12, 51, 32); CREME = (243, 236, 214); OURO = (226, 190, 96)
PF = lambda s: ImageFont.truetype(f"{S}/../reel-bj/playfair.ttf", s)
INB = lambda s: ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-Bold.otf", s)

def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def prog(t, a, b): return clamp((t - a) / (b - a)) if b > a else 1.0
def eio(x): return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
def eout(x): return 1 - (1 - x) ** 3

PAG = {}
def pag(n):
    if n not in PAG:
        im = Image.open(f"{T}/{n}.png").convert("RGB")
        PAG[n] = im.resize((W, int(im.height * W / im.width)), Image.LANCZOS)
    return PAG[n]

# (início, fim, página, y inicial, y final, zoom inicial, zoom final, rótulo)
CENAS = [
    (0.0, 7.8, "f-dash", 0, 700, 1.0, 1.06, "PAINEL DO SISTEMA"),
    (7.8, 12.2, "f-ptam-lista", 0, 1250, 1.0, 1.0, "PTAM E LAUDOS"),
    (12.2, 22.5, "f-ptam-wiz", 250, 1750, 1.04, 1.0, "PTAM E LAUDOS"),
    (22.5, 31.4, "f-marca", 0, 1290, 1.0, 1.08, "SUA MARCA NO LAUDO"),
    (31.4, 47.8, "f-ptam-wiz", 2650, 4300, 1.06, 1.0, "SUA MARCA NO LAUDO"),
    (47.8, 63.4, "f-contratos", 0, 4300, 1.0, 1.0, "CONTRATOS"),
    (63.4, 67.2, "f-recibo-novo", 0, 1300, 1.0, 1.0, "RECIBOS E MAIS"),
    (67.2, 69.9, "f-propostas", 250, 1250, 1.0, 1.0, "RECIBOS E MAIS"),
    (69.9, 72.6, "s-tvi", 0, 0, 1.0, 1.12, "RECIBOS E MAIS"),
    (72.6, DUR, "f-dash", 0, 0, 1.12, 1.0, "TESTE GRÁTIS · 7 DIAS"),
]

def janela(i, t):
    a, b, n, y0, y1, z0, z1, _ = CENAS[i]
    p = eio(prog(t, a + 0.3, b - 0.3))
    im = pag(n); z = z0 + (z1 - z0) * p
    vh = HT / z; vw = W / z
    y = clamp(y0 + (y1 - y0) * p, 0, im.height - vh); x = (W - vw) / 2
    return im, x, y, vw, vh

def tela(i, t):
    im, x, y, vw, vh = janela(i, t)
    base = im.crop((int(x), int(y), int(x + vw), int(y + vh))).resize((W, HT), Image.BICUBIC).convert("RGBA")
    grifos(base, i, t, x, y, vw, vh)
    return base

# Grifagem: (tempo, cena, tipo, x, y, largura, altura) em coordenadas da página (OCR)
MARCAS = [
    (5.6, 0, "anel", 214, 848, 196, 28),
    (9.6, 1, "anel", 170, 900, 199, 27),
    (16.0, 2, "grifo", 534, 1411, 253, 41),
    (26.3, 3, "grifo", 171, 557, 465, 60),
    (28.4, 3, "anel", 190, 1241, 83, 35),
    (29.2, 3, "anel", 404, 1241, 100, 27),
    (33.2, 4, "grifo", 235, 2968, 140, 27),
    (39.0, 4, "grifo", 134, 3599, 321, 39),
    (52.0, 5, "anel", 224, 1132, 147, 37),
    (52.9, 5, "grifo", 225, 1421, 185, 29),
    (64.8, 6, "grifo", 342, 679, 195, 50),
    (67.8, 7, "grifo", 223, 1042, 206, 38),
]

def grifos(base, i, t, x, y, vw, vh):
    ov = Image.new("RGBA", base.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for (tm, ci, tipo, px, py, pw, ph) in MARCAS:
        if ci != i or t < tm: continue
        sx = W / vw; sy = HT / vh
        X0 = (px - x) * sx; Y0 = (py - y) * sy; X1 = (px + pw - x) * sx; Y1 = (py + ph - y) * sy
        if Y1 < 0 or Y0 > HT: continue
        if tipo == "grifo":       # marca-texto dourado que se desenha da esquerda para a direita
            k = eout(prog(t, tm, tm + 0.45))
            d.rounded_rectangle([X0 - 10, Y0 - 6, X0 - 10 + (X1 - X0 + 20) * k, Y1 + 8], radius=8, fill=OURO + (95,))
            d.line([X0 - 10, Y1 + 10, X0 - 10 + (X1 - X0 + 20) * k, Y1 + 10], fill=OURO + (255,), width=5)
        else:                     # anel de toque: pulsa e fica marcando
            cx, cy = (X0 + X1) / 2, (Y0 + Y1) / 2
            k = prog(t, tm, tm + 0.6); r = 26 + 60 * eout(k)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=OURO + (int(255 * (1 - k * 0.55)),), width=6)
            if k < 1: d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=OURO + (int(170 * (1 - k)),))
    base.alpha_composite(ov)

def cena_de(t):
    for i, c in enumerate(CENAS):
        if c[0] <= t < c[1]: return i
    return len(CENAS) - 1

def topo(t):
    i = cena_de(t); img = tela(i, t)
    # wipe com desfoque de movimento na troca de cena
    if i > 0:
        tc = CENAS[i][0]
        if t < tc + 0.35 and CENAS[i - 1][2] != CENAS[i][2] or (t < tc + 0.35 and CENAS[i - 1][7] != CENAS[i][7]):
            k = eio(prog(t, tc, tc + 0.35))
            if k < 1:
                antes = tela(i - 1, tc - 0.001); x = int(W * k)
                c = antes.copy(); c.paste(img.crop((W - x, 0, W, HT)), (0, 0))
                f = c.crop((max(0, x - 110), 0, min(W, x + 110), HT)).filter(ImageFilter.BoxBlur(16))
                c.paste(f, (max(0, x - 110), 0)); img = c
    return img

def selo_secao(c, t):
    i = cena_de(t); rot = CENAS[i][7]
    j = i
    while j > 0 and CENAS[j - 1][7] == rot: j -= 1
    t0 = CENAS[j][0]
    d = ImageDraw.Draw(c); f = PF(44)
    lw = int(d.textlength(rot, font=f)) + 70
    p = eout(prog(t, t0 + 0.15, t0 + 0.7))
    x0 = (W - lw) // 2; y0 = HT - 38
    lay = Image.new("RGBA", (lw, 76), (0, 0, 0, 0)); dl = ImageDraw.Draw(lay)
    dl.rounded_rectangle([0, 0, lw - 1, 75], radius=38, fill=VERDE + (240,), outline=OURO + (255,), width=3)
    off = int((1 - p) * 60)
    dl.text((lw // 2, 38 + off), rot, font=f, fill=OURO + (255,), anchor="mm")
    if p > 0: c.alpha_composite(lay, (x0, y0))

palavras = json.load(open(f"{S}/palavras.json"))
GRUPOS = []
_g = []
for w in palavras:
    _g.append(w)
    if len(_g) == 4 or w["w"][-1:] in ".,?": GRUPOS.append(_g); _g = []
if _g: GRUPOS.append(_g)

def legenda(c, t):
    atual = None
    for gr in GRUPOS:
        if gr[0]["t"] - 0.05 <= t <= gr[-1]["t"] + gr[-1]["d"] + 0.3: atual = gr
    if not atual: return
    f = INB(62); d = ImageDraw.Draw(c)
    larg = sum(d.textlength(w["w"] + " ", font=f) for w in atual)
    x = (W - larg) / 2; y = 1700
    pad = Image.new("RGBA", (int(larg) + 60, 100), (0, 0, 0, 0))
    ImageDraw.Draw(pad).rounded_rectangle([0, 0, pad.width - 1, 99], radius=26, fill=(0, 0, 0, 120))
    c.alpha_composite(pad, (int(x) - 30, y - 18))
    for w in atual:
        ap = eout(prog(t, w["t"] - 0.08, w["t"] + 0.12))
        if ap > 0:
            falada = w["t"] <= t <= w["t"] + w["d"] + 0.05
            d.text((x, y + int((1 - ap) * 22)), w["w"], font=f, fill=(OURO if falada else (255, 255, 255)) + (int(255 * ap),))
        x += d.textlength(w["w"] + " ", font=f)

JOSE = sorted(os.listdir(f"{S}/jose"))
rng = np.random.default_rng(5)
GR = [rng.normal(0, 6, (H // 2, W // 2)).astype(np.int16) for _ in range(5)]

def cta(c, t):
    p = eout(prog(t, 73.0, 73.8))
    if p <= 0: return
    lay = Image.new("RGBA", (W, HT), (6, 26, 16, int(200 * p))); d = ImageDraw.Draw(lay)
    y = int(300 + (1 - p) * 60)
    d.text((W // 2, y), "Teste grátis", font=PF(96), fill=CREME + (int(255 * p),), anchor="mm")
    d.text((W // 2, y + 120), "7 dias", font=PF(140), fill=OURO + (int(255 * p),), anchor="mm")
    d.rounded_rectangle([W // 2 - 260, y + 250, W // 2 + 260, y + 350], radius=50, fill=OURO + (int(255 * p),))
    d.text((W // 2, y + 300), "Link na bio · @avalieimob", font=INB(40), fill=VERDE + (int(255 * p),), anchor="mm")
    c.alpha_composite(lay, (0, 0))

def quadro(i):
    t = i / FPS
    c = Image.new("RGBA", (W, H), VERDE + (255,))
    c.paste(topo(t).convert("RGB"), (0, 0))
    if t >= 72.6: cta(c, t)
    j = Image.open(f"{S}/jose/{JOSE[min(i, len(JOSE) - 1)]}").convert("RGB")
    c.paste(j, (0, HT))
    ImageDraw.Draw(c).rectangle([0, HT - 2, W, HT + 2], fill=OURO + (255,))
    selo_secao(c, t); legenda(c, t)
    a = np.asarray(c.convert("RGB")).astype(np.int16)
    a = a + np.kron(GR[i % 5], np.ones((2, 2), dtype=np.int16))[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

if __name__ == "__main__":
    if len(sys.argv) > 2:
        for t in sys.argv[2:]: quadro(int(float(t) * FPS)).save(f"{OUT}/t{float(t):05.1f}.jpg", quality=88)
    else:
        n = int(DUR * FPS); ini = int(os.environ.get("INI", 0)); fim = min(n, int(os.environ.get("FIM", n)))
        for i in range(ini, fim): quadro(i).save(f"{OUT}/{i:05d}.jpg", quality=90)
