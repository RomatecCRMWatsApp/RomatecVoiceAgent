# Reel Bom Jardims com os efeitos de movimento (easing, pullback, parallax, mask reveal, split text,
# wipe com motion blur, track matte, grain, glow). Uso: python3 render.py <pasta_saida_frames> [so_tempos...]
import sys, os, json, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

S = os.path.dirname(os.path.abspath(__file__))
REPO = "/home/user/Romatec_CRM_WhatsApp"
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
W, H, FPS = 1080, 1920, 30
N0 = 2.4                       # narração começa aqui
T_FIM = 23.6
VERDE = (12, 51, 32); CREME = (243, 236, 214); OURO = (226, 190, 96)

PF = lambda s: ImageFont.truetype(f"{S}/playfair.ttf", s)
INB = lambda s: ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-Bold.otf", s)
INM = lambda s: ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-Medium.otf", s)

# ---------- easing ----------
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def prog(t, a, b): return clamp((t - a) / (b - a)) if b > a else 1.0
def ease_io(x): return x * x * (3 - 2 * x) if x < 1 else 1.0          # smoothstep
def ease_out(x): return 1 - (1 - x) ** 3
def ease_inout_cubic(x): return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2

# ---------- imagens ----------
DR = f"{REPO}/client/public/bom-jardims/voo/drone"
drone = [Image.open(f"{DR}/{i:02d}.webp").convert("RGB") for i in range(36)]
OB = f"{REPO}/client/public/bom-jardims/obra"
ruas = Image.open(f"{OB}/2026-10-28-abertura-das-ruas.webp").convert("RGB")
demarc = Image.open(f"{OB}/2026-10-28-chacaras-de-cima.webp").convert("RGB")
aerea = Image.open(f"{OB}/2026-10-28-demarcacao-das-chacaras.webp").convert("RGB")
ab = sorted(os.listdir(f"{S}/ab")); fe = sorted(os.listdir(f"{S}/fe"))
palavras = json.load(open(f"{S}/narr.mp3.json"))

def cover(img, w, h, zoom=1.0, cx=0.5, cy=0.5):
    iw, ih = img.size
    s = max(w / iw, h / ih) * zoom
    nw, nh = int(iw * s), int(ih * s)
    im = img.resize((nw, nh), Image.BICUBIC)
    x = int(clamp(cx * nw - w / 2, 0, nw - w)); y = int(clamp(cy * nh - h / 2, 0, nh - h))
    return im.crop((x, y, x + w, y + h))

_bgcache = {}
def fundo(img, key, dx):
    """Camada de trás do parallax: desfocada e escura, anda devagar."""
    if key not in _bgcache:
        b = cover(img, W + 200, H, 1.0).filter(ImageFilter.GaussianBlur(28))
        b = Image.blend(b, Image.new("RGB", b.size, (6, 26, 16)), 0.45)
        _bgcache[key] = b
    b = _bgcache[key]; x = int(100 + dx * 100)
    return b.crop((x, 0, x + W, H))

FG_Y, FG_H = 360, 1160
_mask = None
def mascara_fg():
    global _mask
    if _mask is None:
        m = Image.new("L", (W, FG_H), 255); d = ImageDraw.Draw(m)
        for i in range(140):       # bordas de cima e de baixo se dissolvem no fundo
            a = int(255 * ease_io(i / 140))
            d.line([(0, i), (W, i)], fill=a); d.line([(0, FG_H - 1 - i), (W, FG_H - 1 - i)], fill=a)
        _mask = m
    return _mask

def camada_frente(canvas, img, zoom, cx):
    """Camada da frente do parallax: nítida, anda mais rápido que o fundo."""
    fg = cover(img, W, FG_H, zoom, cx, 0.5)
    canvas.paste(fg, (0, FG_Y), mascara_fg())

def drone_em(u):
    """Voo do drone: interpola os 36 quadros (u de 0 a 35)."""
    u = clamp(u, 0, 35); i = int(u); f = u - i
    a = drone[i]; b = drone[min(35, i + 1)]
    return Image.blend(a, b, f) if f > 0.01 else a

# ---------- texto ----------
def glow_texto(canvas, xy, txt, font, cor, glow=OURO, raio=18, forca=0.9, anchor="mm"):
    lay = Image.new("RGBA", canvas.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    d.text(xy, txt, font=font, fill=glow + (255,), anchor=anchor)
    g = lay.filter(ImageFilter.GaussianBlur(raio))
    a = np.array(g); a[..., 3] = (a[..., 3] * forca).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(a))
    ImageDraw.Draw(canvas).text(xy, txt, font=font, fill=cor + (255,), anchor=anchor)

def mask_reveal(canvas, t, t0, linhas, y0, size=78, cor=CREME, gap=96):
    """Cada linha sobe de trás de uma linha dourada (mask reveal)."""
    f = PF(size)
    for k, ln in enumerate(linhas):
        p = ease_out(prog(t, t0 + 0.12 * k, t0 + 0.12 * k + 0.55))
        if p <= 0: continue
        y = y0 + k * gap
        lay = Image.new("RGBA", (W, gap + 40), (0, 0, 0, 0))
        off = int((1 - p) * (gap + 10))
        glow_texto(lay, (W // 2, gap // 2 + 8 + off), ln, f, cor, raio=14, forca=0.55)
        canvas.alpha_composite(lay.crop((0, 0, W, gap // 2 + 8 + int(size * 0.62))), (0, y - gap // 2))
    # a linha dourada de onde o texto sai
    lp = ease_out(prog(t, t0, t0 + 0.4))
    if lp > 0:
        L = int(420 * lp); yl = y0 + (len(linhas) - 1) * gap + int(size * 0.62) + 10
        ImageDraw.Draw(canvas).rectangle([W // 2 - L // 2, yl, W // 2 + L // 2, yl + 4], fill=OURO + (255,))

def legenda(canvas, t):
    """Split text: as palavras entram no ritmo da voz, a falada fica dourada."""
    tn = t - N0
    if tn < 0 or tn > palavras[-1]["t"] + 1.2: return
    # grupos de até 4 palavras, quebrando em pontuação
    grupos, g = [], []
    for w in palavras:
        g.append(w)
        if len(g) == 4 or w["w"][-1:] in ".,": grupos.append(g); g = []
    if g: grupos.append(g)
    atual = None
    for gr in grupos:
        if gr[0]["t"] - 0.05 <= tn <= gr[-1]["t"] + gr[-1]["d"] + 0.25: atual = gr
    if not atual: return
    f = INB(64); d = ImageDraw.Draw(canvas)
    txts = [w["w"] for w in atual]
    larg = sum(d.textlength(x + " ", font=f) for x in txts)
    x = (W - larg) / 2; y = 1640
    for w in atual:
        aparece = ease_out(prog(tn, w["t"] - 0.08, w["t"] + 0.12))
        if aparece <= 0: x += d.textlength(w["w"] + " ", font=f); continue
        falada = w["t"] <= tn <= w["t"] + w["d"] + 0.1
        cor = OURO if falada else (255, 255, 255)
        dy = int((1 - aparece) * 26)
        d.text((x + 3, y + dy + 3), w["w"], font=f, fill=(0, 0, 0, int(170 * aparece)))
        d.text((x, y + dy), w["w"], font=f, fill=cor + (int(255 * aparece),))
        x += d.textlength(w["w"] + " ", font=f)

# ---------- grain e vinheta ----------
rng = np.random.default_rng(7)
GRAOS = [rng.normal(0, 9, (H // 2, W // 2)).astype(np.int16) for _ in range(6)]
def grain(img, i):
    a = np.asarray(img).astype(np.int16)
    g = np.kron(GRAOS[i % 6], np.ones((2, 2), dtype=np.int16))[..., None]
    return Image.fromarray(np.clip(a + g, 0, 255).astype(np.uint8))

# ---------- cenas ----------
def cena_drone(t):
    c = Image.new("RGBA", (W, H), VERDE + (255,))
    # S1 (2.4–5.0): córrego, pullback  |  S2 (5.0–8.4): voo até o deck
    if t < 5.0:
        p = ease_inout_cubic(prog(t, 2.4, 5.0)); u = 0 + p * 12; zoom = 1.45 - 0.45 * p
    else:
        p = ease_inout_cubic(prog(t, 5.0, 8.4)); u = 12 + p * 23; zoom = 1.0 + 0.06 * p
    img = drone_em(u)
    c.paste(fundo(img, f"d{int(u)}", p * 0.5), (0, 0))
    camada_frente(c, img, zoom, 0.5 + 0.08 * (p - 0.5))
    if t < 5.0: mask_reveal(c, t, 2.7, ["O som", "do córrego"], 175)
    else: mask_reveal(c, t, 5.25, ["O deck já", "está pronto"], 175)
    return c

def cena_obra(t):
    """S3 (8.4–11.4): ruas abertas → (wipe com motion blur) → chácaras demarcadas."""
    c = Image.new("RGBA", (W, H), VERDE + (255,))
    T_WIPE = 9.85
    def quadro(img, key, a, b):
        p = ease_io(prog(t, a, b))
        c2 = Image.new("RGBA", (W, H), VERDE + (255,))
        c2.paste(fundo(img, key, p), (0, 0))
        camada_frente(c2, img, 1.08 - 0.06 * p, 0.35 + 0.3 * p)
        return c2
    A = quadro(ruas, "ruas", 8.4, 10.3); B = quadro(demarc, "dem", 9.6, 11.4)
    w = ease_inout_cubic(prog(t, T_WIPE - 0.25, T_WIPE + 0.25))
    if w <= 0: c = A
    elif w >= 1: c = B
    else:
        x = int(W * w)
        c = A.copy(); c.paste(B.crop((W - x, 0, W, H)), (0, 0))
        borda = c.crop((max(0, x - 120), 0, min(W, x + 120), H)).filter(ImageFilter.BoxBlur(18))   # motion blur no corte
        c.paste(borda, (max(0, x - 120), 0))
    mask_reveal(c, t, 8.6, ["Ruas abertas"], 205)
    mask_reveal(c, t, 10.0, ["chácaras demarcadas"], 1430, size=62, cor=OURO)
    return c

def cena_area(t):
    """S4 (11.4–15.2): track matte — o número vira janela da foto aérea."""
    c = Image.new("RGBA", (W, H), (6, 26, 16, 255))
    p = ease_out(prog(t, 11.45, 12.3))
    tex = cover(aerea, W, H, 1.25 - 0.15 * ease_io(prog(t, 11.4, 15.2)), 0.5, 0.5)
    m = Image.new("L", (W, H), 0); d = ImageDraw.Draw(m)
    sz = int(150 + 70 * p)
    d.text((W // 2, 820), "3.025", font=PF(int(sz * 1.6)), fill=255, anchor="mm")
    d.text((W // 2, 1060), "m²", font=PF(sz), fill=255, anchor="mm")
    # brilho dourado em volta das letras (glow)
    gl = m.filter(ImageFilter.GaussianBlur(22))
    gl_rgba = Image.new("RGBA", (W, H), OURO + (0,)); gl_rgba.putalpha(gl.point(lambda v: int(v * 0.7 * p)))
    c.alpha_composite(gl_rgba)
    c.paste(tex, (0, 0), m.point(lambda v: int(v * p)))
    contorno = m.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(3))
    ouro = Image.new("RGBA", (W, H), OURO + (0,)); ouro.putalpha(contorno.point(lambda v: int(min(255, v * 2) * p)))
    c.alpha_composite(ouro)
    mask_reveal(c, t, 12.3, ["de espaço,", "só seu"], 1330, size=70)
    return c

logo = Image.open(f"{REPO}/.claude/skills/videos-imobiliarios-narrados/templates/logo-bom-jardims.webp").convert("RGBA")
def cena_cta(t):
    """S5 (15.2–19.6): convite e contato."""
    c = Image.new("RGBA", (W, H), VERDE + (255,))
    p = ease_io(prog(t, 15.2, 19.6))
    c.paste(fundo(drone[33], "cta", p), (0, 0))
    lp = ease_out(prog(t, 15.3, 16.0))
    lg = logo.copy(); lw = int(640 * (0.85 + 0.15 * lp)); lg = lg.resize((lw, int(lg.height * lw / lg.width)))
    a = np.array(lg); a[..., 3] = (a[..., 3] * lp).astype(np.uint8); lg = Image.fromarray(a)
    c.alpha_composite(lg, ((W - lg.width) // 2, 330))
    mask_reveal(c, t, 15.6, ["Venha conhecer"], 900, size=84)
    mask_reveal(c, t, 16.6, ["Agende sua visita"], 1030, size=60, cor=OURO)
    bp = ease_out(prog(t, 17.0, 17.6))
    if bp > 0:
        d = ImageDraw.Draw(c); y = 1190 + int((1 - bp) * 40); al = int(255 * bp)
        d.rounded_rectangle([150, y, W - 150, y + 130], radius=65, fill=(37, 211, 102, al))
        d.text((W // 2, y + 65), "(99) 9 9181-1246", font=INB(60), fill=(255, 255, 255, al), anchor="mm")
        d.text((W // 2, y + 190), "José Romário · CRECI/MA 4.705", font=INM(40), fill=CREME + (al,), anchor="mm")
    return c

def vinheta(pasta, lista, t_local, fade_in=0.0, t=0):
    i = clamp(int(t_local * 30), 0, len(lista) - 1)
    return Image.open(f"{S}/{pasta}/{lista[int(i)]}").convert("RGBA").resize((W, H))

def quadro(t):
    if t < 2.6:
        c = vinheta("ab", ab, t)
        if t > 2.3:                                   # match cut: luz dourada fecha a vinheta e abre o córrego
            k = ease_io(prog(t, 2.3, 2.6))
            c = Image.blend(c, cena_drone(2.6).convert("RGBA"), k)
    elif t < 8.4: c = cena_drone(t)
    elif t < 11.4: c = cena_obra(t)
    elif t < 15.2: c = cena_area(t)
    elif t < 19.6: c = cena_cta(t)
    else: c = vinheta("fe", fe, t - 19.6 + (len(fe) / 30 - (T_FIM - 19.6)))
    # transições por wipe curtinho entre cenas (com desfoque de movimento)
    for tc, A, B in [(8.4, cena_drone, cena_obra), (11.4, cena_obra, cena_area), (15.2, cena_area, cena_cta)]:
        if tc - 0.2 <= t < tc + 0.2:
            k = ease_inout_cubic(prog(t, tc - 0.2, tc + 0.2))
            a = A(min(t, tc - 0.001)).convert("RGBA"); b = B(max(t, tc)).convert("RGBA")
            y = int(H * k); c = a.copy(); c.paste(b.crop((0, H - y, W, H)), (0, 0))
            faixa = c.crop((0, max(0, y - 90), W, min(H, y + 90))).filter(ImageFilter.BoxBlur(14))
            c.paste(faixa, (0, max(0, y - 90)))
    if 19.3 <= t < 19.6:
        k = ease_io(prog(t, 19.3, 19.6)); c = Image.blend(c.convert("RGBA"), vinheta("fe", fe, (len(fe) / 30 - (T_FIM - 19.6))), k)
    c = c.convert("RGBA")
    legenda(c, t)
    return c.convert("RGB")

if __name__ == "__main__":
    tempos = [float(x) for x in sys.argv[2:]]
    if tempos:
        for t in tempos: grain(quadro(t), int(t * 30)).save(f"{OUT}/t{t:05.2f}.jpg", quality=88)
    else:
        n = int(T_FIM * FPS)
        ini = int(os.environ.get("INI", 0)); fim = int(os.environ.get("FIM", n))
        for i in range(ini, fim):
            grain(quadro(i / FPS), i).save(f"{OUT}/{i:05d}.jpg", quality=92)
