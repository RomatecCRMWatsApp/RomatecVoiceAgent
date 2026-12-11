# Biblioteca de efeitos de vídeo Romatec (21 efeitos) — quadro a quadro, PIL + numpy.
# Cada efeito: fn(ctx, t) -> PIL.Image RGB 720x1280, com t de 0 a 1 dentro do trecho.
# ctx: frame (PIL RGB), mask (PIL L, recorte do apresentador), i (índice global), store (dict p/ estado)
import math, random, glob, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps, ImageChops, ImageEnhance

W, H = 720, 1280
VERDE = (12, 51, 32); VERDE2 = (31, 107, 64); DOURADO = (201, 168, 76); OURO2 = (232, 207, 138)
CREME = (247, 243, 232); PRETO = (10, 14, 12); BRANCO = (255, 255, 255)
IF = '/usr/share/fonts/opentype/inter/'
F_BLACK = IF + 'InterDisplay-Black.otf'; F_XB = IF + 'Inter-ExtraBold.otf'; F_B = IF + 'Inter-Bold.otf'
F_MED = IF + 'InterDisplay-Medium.otf'; F_MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
F_MONOB = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
F_SERIFB = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'; F_SERIF = '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'
_fc = {}
def fnt(p, s):
    k = (p, s)
    if k not in _fc: _fc[k] = ImageFont.truetype(p, s)
    return _fc[k]

# Pasta das imagens de apoio (drone, obra, portal). Troque com EFEITOS_ASSETS=/caminho/
BJ = os.environ.get('EFEITOS_ASSETS', '/home/user/Romatec_CRM_WhatsApp/client/public/bom-jardims/').rstrip('/') + '/'
def carregar(p, size=(W, H)):
    return ImageOps.fit(Image.open(p).convert('RGB'), size, Image.LANCZOS)
DRONE = None; FOTOS = None
def assets():
    global DRONE, FOTOS
    if DRONE is None:
        DRONE = [carregar(p, (900, 1600)) for p in sorted(glob.glob(BJ + 'voo/drone/*.webp'))]
        fs = sorted(glob.glob(BJ + 'obra/*.webp')) + [BJ + 'voo/deck-lado.webp', BJ + 'voo/portal.webp', BJ + 'voo/aerea.webp',
              BJ + 'stand-perspectiva.webp', BJ + 'portal-dia.webp', BJ + 'portal-noite.webp']
        FOTOS = [Image.open(p).convert('RGB') for p in fs]

# ---------- utilidades ----------
def cl(x, a=0., b=1.): return max(a, min(b, x))
def eo(t): t = cl(t); return 1 - (1 - t) ** 3          # ease out cubic
def eio(t): t = cl(t); return 3 * t * t - 2 * t * t * t
def back(t): t = cl(t); c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2
def seg(t, a, b): return cl((t - a) / (b - a)) if b > a else 1.

def recorte(frame, mask):
    im = frame.convert('RGBA'); im.putalpha(mask); return im

def contorno(mask, cor=DOURADO, esp=5):
    big = mask.filter(ImageFilter.MaxFilter(esp * 2 + 1))
    a = ImageChops.subtract(big, mask.point(lambda v: 255 if v > 128 else 0))
    lay = Image.new('RGBA', mask.size, cor + (0,)); lay.putalpha(a); return lay

def texto_img(txt, fonte, cor=BRANCO, pad=0):
    bb = fonte.getbbox(txt); w, h = bb[2] - bb[0] + pad * 2, bb[3] - bb[1] + pad * 2
    im = Image.new('RGBA', (max(1, w), max(1, h)), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((pad - bb[0], pad - bb[1]), txt, font=fonte, fill=cor); return im

def pilula(txt, fonte, fundo, cor, padx=22, pady=12, raio=None):
    bb = fonte.getbbox(txt); w, h = bb[2] - bb[0] + padx * 2, bb[3] - bb[1] + pady * 2
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=raio if raio is not None else h // 2, fill=fundo)
    d.text((padx - bb[0], pady - bb[1]), txt, font=fonte, fill=cor); return im

def cola(base, lay, x, y, alpha=1.0, centro=False):
    if lay is None: return
    if centro: x, y = x - lay.width // 2, y - lay.height // 2
    if alpha < 1:
        lay = lay.copy(); a = lay.getchannel('A').point(lambda v: int(v * cl(alpha))); lay.putalpha(a)
    base.alpha_composite(lay, (int(x), int(y))) if base.mode == 'RGBA' else base.paste(lay, (int(x), int(y)), lay)

def escala(im, s, resample=Image.BICUBIC):
    return im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), resample)

def zoom(im, s, cx=W / 2, cy=H / 2):
    """zoom centrado em (cx,cy) mantendo o tamanho do quadro"""
    w, h = im.size; nw, nh = w / s, h / s
    x0 = cl(cx - nw / 2, 0, w - nw); y0 = cl(cy - nh / 2, 0, h - nh)
    return im.crop((int(x0), int(y0), int(x0 + nw), int(y0 + nh))).resize((w, h), Image.BICUBIC)

def sombra(lay, raio=18, off=(0, 14), alpha=150):
    a = lay.getchannel('A').filter(ImageFilter.GaussianBlur(raio))
    s = Image.new('RGBA', (lay.width + 80, lay.height + 80), (0, 0, 0, 0))
    sh = Image.new('RGBA', lay.size, (0, 0, 0, 0)); sh.putalpha(a.point(lambda v: v * alpha // 255))
    s.alpha_composite(sh, (40 + off[0], 40 + off[1])); s.alpha_composite(lay, (40, 40)); return s

def bbox_mask(mask):
    b = mask.point(lambda v: 255 if v > 128 else 0).getbbox()
    return b or (120, 200, 600, 1280)

# ---------- 01 Vídeo em camadas ----------
def e01_camadas(c, t):
    assets(); bg = DRONE[2]; s = 1.0 + 0.08 * t
    b = zoom(bg, s, 450, 800).resize((W, H)).filter(ImageFilter.GaussianBlur(1))
    out = b.convert('RGBA')
    # camada do meio: palavra entre fundo e mascote
    f = fnt(F_BLACK, 118); txt = texto_img('NATUREZA', f, CREME)
    cola(out, txt, W / 2 + 40 - 80 * t, 300, 0.95 * eo(seg(t, 0, .3)), centro=True)
    sub = escala(recorte(c['frame'], c['mask']), .86); ct = escala(contorno(c['mask'], DOURADO, 5), .86)
    x = (W - sub.width) // 2; y = H - sub.height
    cola(out, ct, x, y, eo(seg(t, .15, .4)))
    out.alpha_composite(sub, (x, y))
    return out.convert('RGB')

# ---------- 02 Texto atrás ----------
def e02_texto_atras(c, t):
    assets(); out = zoom(DRONE[0], 1.05 + .05 * t, 450, 700).resize((W, H)).filter(ImageFilter.GaussianBlur(3)).convert('RGBA')
    out.alpha_composite(Image.new('RGBA', (W, H), (6, 24, 14, 110)))
    for k, (pal, y) in enumerate([('BOM', 250), ('JARDIMS', 420)]):
        p = eo(seg(t, .05 + .12 * k, .45 + .12 * k))
        im = texto_img(pal, fnt(F_BLACK, 230 if k == 0 else 150), CREME if k == 0 else DOURADO)
        cola(out, im, W / 2, y + 120 * (1 - p), p, centro=True)
    sub = escala(recorte(c['frame'], c['mask']), .8)
    out.alpha_composite(sub, ((W - sub.width) // 2, H - sub.height))
    return out.convert('RGB')

# ---------- 03 Cursor ----------
CURSOR = None
def cursor_img():
    global CURSOR
    if CURSOR is None:
        im = Image.new('RGBA', (60, 80), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        pts = [(6, 4), (6, 62), (20, 49), (31, 73), (41, 68), (30, 45), (49, 45)]
        d.polygon(pts, fill=BRANCO, outline=PRETO); d.line(pts + [pts[0]], fill=PRETO, width=3)
        CURSOR = sombra(im, 4, (2, 4), 110)
    return CURSOR
def e03_cursor(c, t):
    out = c['frame'].convert('RGBA')
    x0, y0 = 105, 330; x1, y1 = 545, 940
    p = eio(seg(t, .12, .6))
    cx, cy = x0 + (x1 - x0) * p, y0 + (y1 - y0) * p
    if t > .12:
        d = ImageDraw.Draw(out); d.rectangle((x0, y0, cx, cy), outline=DOURADO, width=4)
        d.ellipse((x0 - 9, y0 - 9, x0 + 9, y0 + 9), outline=DOURADO, width=4)
    if t > .55: cola(out, contorno(c['mask'], DOURADO, 4), 0, 0, eo(seg(t, .55, .75)))
    # cursor entra de fora até o ponto inicial, depois arrasta
    if t < .12:
        q = eo(seg(t, 0, .12)); px, py = 700 + (x0 - 700) * q, 1180 + (y0 - 1180) * q
    else: px, py = cx, cy
    cola(out, cursor_img(), px - 40, py - 44)
    lab = pilula('Romatec', fnt(F_B, 26), VERDE2, BRANCO, 18, 9)
    cola(out, lab, px + 34, py + 26, eo(seg(t, .2, .35)))
    return out.convert('RGB')

# ---------- 04 Zoom no título ----------
def e04_zoom_titulo(c, t):
    p = eo(seg(t, .35, .75)); s = 1 + .55 * p
    base = zoom(c['frame'], 1 + 0.25 * p, W / 2, 470).convert('RGBA')
    base.alpha_composite(Image.new('RGBA', (W, H), (0, 0, 0, int(110 * eo(seg(t, 0, .2))))))
    t1 = texto_img('Sua chácara', fnt(F_XB, 64), CREME)
    t2 = texto_img('BOM JARDIMS', fnt(F_BLACK, 76), DOURADO)
    a = eo(seg(t, 0, .25))
    cola(base, escala(t1, 1 + .25 * p), W / 2, 560 - 120 * p, a * (1 - p * .9), centro=True)
    s = min(s, (W - 50) / t2.width); z = escala(t2, s)
    cola(base, z, W / 2, 650 - 40 * p, a, centro=True)
    return base.convert('RGB')

# ---------- 05 Órbita ----------
def anel_txt(txt, raio, fonte, cor):
    D = raio * 2 + 80; im = Image.new('RGBA', (D, D), (0, 0, 0, 0)); cx = cy = D / 2
    n = len(txt)
    for k, ch in enumerate(txt):
        ang = 360 * k / n; g = texto_img(ch, fonte, cor)
        g = g.rotate(-ang, expand=True, resample=Image.BICUBIC)
        r = math.radians(ang - 90); x = cx + raio * math.cos(r); y = cy + raio * math.sin(r)
        im.alpha_composite(g, (int(x - g.width / 2), int(y - g.height / 2)))
    return im
ANEL = None
def e05_orbita(c, t):
    global ANEL
    if ANEL is None: ANEL = anel_txt('• CONDOMÍNIO DE CHÁCARAS • BOM JARDIMS • AÇAILÂNDIA ', 250, fnt(F_BLACK, 30), DOURADO)
    out = c['frame'].convert('RGBA')
    out.alpha_composite(Image.new('RGBA', (W, H), (0, 0, 0, 70)))
    rot = ANEL.rotate(-160 * t, resample=Image.BICUBIC)
    rot = rot.resize((rot.width, int(rot.height * .42)), Image.BICUBIC)   # vira elipse (inclinada)
    a = eo(seg(t, 0, .2)); cy = 560
    tras = rot.crop((0, 0, rot.width, rot.height // 2)); frente = rot.crop((0, rot.height // 2, rot.width, rot.height))
    cola(out, tras, W / 2 - rot.width / 2, cy - rot.height / 2, a * .75)
    out.alpha_composite(recorte(c['frame'], c['mask']))
    cola(out, frente, W / 2 - rot.width / 2, cy, a)
    return out.convert('RGB')

# ---------- 06 Dolly zoom ----------
def e06_dolly(c, t):
    assets(); p = eio(t)
    bg = zoom(DRONE[5], 1.0 + 0.9 * p, 450, 820).resize((W, H))
    out = bg.convert('RGBA')
    sub = recorte(c['frame'], c['mask'])
    s = 1.0 - 0.18 * p                      # mascote mantém tamanho ~, fundo "foge"
    z = escala(sub, s); out.alpha_composite(z, (int((W - z.width) / 2), H - z.height))
    v = Image.new('L', (W, H), 0); ImageDraw.Draw(v).ellipse((-200, -100, W + 200, H + 100), fill=255)
    vin = Image.new('RGBA', (W, H), (0, 0, 0, 160)); vin.putalpha(ImageOps.invert(v.filter(ImageFilter.GaussianBlur(120))).point(lambda x: x * 160 // 255))
    out.alpha_composite(vin)
    return out.convert('RGB')

# ---------- 07 Cartas de storyboard ----------
def carta(im, legenda, w=300):
    ph = ImageOps.fit(im, (w, int(w * 1.25)))
    card = Image.new('RGBA', (w + 24, ph.height + 74), CREME + (255,))
    card.paste(ph, (12, 12)); d = ImageDraw.Draw(card)
    d.text((16, ph.height + 24), legenda, font=fnt(F_MONOB, 22), fill=VERDE); return card
def e07_storyboard(c, t):
    assets(); st = c['store']
    if 'cards' not in st:
        cenas = [c['frame'].copy(), FOTOS[0], FOTOS[5], FOTOS[2]]
        nomes = ['CENA 1 · MASCOTE', 'CENA 2 · RUAS', 'CENA 3 · DECK', 'CENA 4 · CHÁCARAS']
        st['cards'] = [sombra(carta(im, n)) for im, n in zip(cenas, nomes)]
    out = Image.new('RGBA', (W, H), VERDE + (255,))
    d = ImageDraw.Draw(out)
    for yy in range(0, H, 48): d.line((0, yy, W, yy), fill=(18, 62, 40), width=1)
    cola(out, texto_img('STORYBOARD', fnt(F_BLACK, 56), DOURADO), W / 2, 150, eo(seg(t, 0, .2)), centro=True)
    alvo = [(-14, 215, 470), (9, 505, 520), (-7, 230, 900), (12, 500, 950)]
    for k, card in enumerate(st['cards']):
        p = back(seg(t, .08 + .13 * k, .38 + .13 * k))
        if p <= 0: continue
        ang, x, y = alvo[k]
        r = card.rotate(ang * p, expand=True, resample=Image.BICUBIC)
        r = escala(r, 0.55 + .45 * min(p, 1.1))
        cola(out, r, x, y - 300 * (1 - min(p, 1)), cl(p * 2), centro=True)
    return out.convert('RGB')

# ---------- 08 Retrato de código ----------
CH = ' .:-=+*#%@'
def e08_codigo(c, t):
    fr = c['frame']; cw, chh = 11, 18; cols, rows = W // cw, H // chh
    small = fr.resize((cols, rows)); ms = c['mask'].resize((cols, rows))
    lum = np.asarray(small.convert('L'), dtype=np.float32) / 255; mm = np.asarray(ms) > 110
    rgb = np.asarray(small)
    out = Image.new('RGB', (W, H), PRETO); d = ImageDraw.Draw(out); f = fnt(F_MONOB, 16)
    rnd = random.Random(c['i'])
    lim = int(rows * eio(seg(t, .05, .7)))           # varre de cima pra baixo
    for yy in range(rows):
        for xx in range(cols):
            if not mm[yy, xx]:
                if rnd.random() < .015: d.text((xx * cw, yy * chh), rnd.choice('01'), font=f, fill=(20, 70, 40))
                continue
            if yy > lim:
                continue
            ch = '01{}<>/;=' [rnd.randrange(9)] if lum[yy, xx] > .55 else CH[int(lum[yy, xx] * 9)]
            r, g, b = rgb[yy, xx]; cor = (int(r * .4 + 120), int(g * .5 + 110), int(b * .3 + 40))
            d.text((xx * cw, yy * chh), ch, font=f, fill=cor)
    # parte ainda não varrida: mostra a imagem real
    if lim < rows:
        y = (lim + 1) * chh; real = fr.crop((0, y, W, H)); out.paste(real, (0, y))
        ImageDraw.Draw(out).line((0, y, W, y), fill=DOURADO, width=3)
    return out

# ---------- 09 Desintegração ----------
def e09_desintegra(c, t):
    assets(); st = c['store']
    if 'noise' not in st:
        rs = np.random.RandomState(7)
        n = Image.fromarray((rs.rand(80, 45) * 255).astype('uint8')).resize((W, H), Image.BICUBIC)
        grad = np.tile(np.linspace(0, 1, W, dtype=np.float32), (H, 1))     # desfaz da direita
        st['noise'] = np.asarray(n, dtype=np.float32) / 255 * .5 + (1 - grad) * .5
        st['bg'] = zoom(DRONE[4], 1.1).resize((W, H))
    p = eio(seg(t, .1, .9))
    bg = st['bg'].convert('RGBA')
    m = np.asarray(c['mask'], dtype=np.float32) / 255
    vivo = (st['noise'] > p).astype(np.float32)
    borda = ((st['noise'] > p) & (st['noise'] < p + .05)).astype(np.float32)
    al = Image.fromarray((m * vivo * 255).astype('uint8'))
    sub = c['frame'].convert('RGBA'); sub.putalpha(al); bg.alpha_composite(sub)
    gl = Image.new('RGBA', (W, H), OURO2 + (0,)); gl.putalpha(Image.fromarray((m * borda * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(2)))
    bg.alpha_composite(gl)
    # partículas voando
    d = ImageDraw.Draw(bg); rnd = random.Random(3)
    for k in range(260):
        x0 = rnd.uniform(140, 620); y0 = rnd.uniform(250, 1250); st0 = rnd.uniform(0, .8)
        if p < st0 or st['noise'][int(y0) - 1, int(x0) - 1] > p + .1: continue
        q = (p - st0) / (1 - st0 + 1e-6)
        x = x0 + q * rnd.uniform(150, 420); y = y0 - q * rnd.uniform(60, 380)
        s = rnd.uniform(2, 6) * (1 - q)
        d.rectangle((x, y, x + s, y + s), fill=OURO2 + (int(255 * (1 - q)),))
    return bg.convert('RGB')

# ---------- + Comentário na tela ----------
def bolha_coment(nome, txt, tempo='2 min'):
    w = 600; im = Image.new('RGBA', (w, 150), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, 149), radius=30, fill=BRANCO)
    d.ellipse((22, 30, 92, 100), fill=VERDE2); d.text((57, 65), nome[0].upper(), font=fnt(F_BLACK, 34), fill=BRANCO, anchor='mm')
    d.text((110, 30), nome, font=fnt(F_B, 24), fill=PRETO); d.text((110 + fnt(F_B, 24).getlength(nome) + 12, 33), tempo, font=fnt(F_MED, 20), fill=(140, 140, 140))
    d.text((110, 66), txt, font=fnt(F_MED, 26), fill=(30, 30, 30))
    d.text((110, 108), 'Responder', font=fnt(F_B, 19), fill=(140, 140, 140))
    d.ellipse((w - 50, 52, w - 26, 76), outline=(200, 60, 80), width=3)
    return sombra(im, 16, (0, 10), 120)
def e10b_comentario(c, t):
    out = c['frame'].convert('RGBA'); st = c['store']
    if 'b' not in st:
        st['b'] = [bolha_coment('ana.paula', 'Quero saber o valor da chácara!'),
                   bolha_coment('marcos_lima', 'Tem visita no sábado?', '1 min')]
    for k, b in enumerate(st['b']):
        p = back(seg(t, .12 + .3 * k, .4 + .3 * k))
        if p <= 0: continue
        z = escala(b, cl(.6 + .4 * p, .1, 1.2)); y = 780 + 175 * k
        cola(out, z, W / 2, y, cl(p * 2), centro=True)
    return out.convert('RGB')

# ---------- 10 Onda de choque ----------
def e10_onda(c, t):
    fr = np.asarray(c['frame']); p = eo(seg(t, .15, .8)); st = c['store']
    if 'grid' not in st:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); st['grid'] = (yy, xx)
    yy, xx = st['grid']; cx, cy = W / 2, 560
    dx, dy = xx - cx, yy - cy; r = np.sqrt(dx * dx + dy * dy) + 1e-3
    R = p * 1100; larg = 70; amp = 38 * (1 - p)
    k = np.exp(-((r - R) / larg) ** 2) * amp
    sx = np.clip(xx + dx / r * k, 0, W - 1).astype(np.int32); sy = np.clip(yy + dy / r * k, 0, H - 1).astype(np.int32)
    out = fr[sy, sx]
    img = Image.fromarray(out).convert('RGBA')
    anel = Image.new('L', (W, H), 0)
    if 0 < R < 1300:
        ImageDraw.Draw(anel).ellipse((cx - R, cy - R, cx + R, cy + R), outline=255, width=6)
        lay = Image.new('RGBA', (W, H), OURO2 + (0,)); lay.putalpha(anel.filter(ImageFilter.GaussianBlur(5)).point(lambda v: int(v * (1 - p))))
        img.alpha_composite(lay)
    if t < .2:
        fl = Image.new('RGBA', (W, H), BRANCO + (int(160 * (1 - seg(t, .12, .2)) if t > .12 else 0),)); img.alpha_composite(fl)
    return img.convert('RGB')

# ---------- 11 Página de roteiro ----------
ROTEIRO = ['CENA 1 — EXT. BOM JARDIMS — DIA', '', 'A mascote caminha pela rua aberta', 'do condomínio. Sol de fim de tarde.', '',
           '              MASCOTE', '     Bem-vindo ao Bom Jardims!', '     Vem conhecer a sua chácara.', '', 'CORTA PARA:', '', 'CENA 2 — EXT. DECK — DIA']
def e11_roteiro(c, t):
    bg = c['frame'].filter(ImageFilter.GaussianBlur(10)).convert('RGBA')
    bg.alpha_composite(Image.new('RGBA', (W, H), (0, 0, 0, 120)))
    pg = Image.new('RGBA', (600, 860), (250, 248, 240, 255)); d = ImageDraw.Draw(pg)
    for k in range(3): d.ellipse((20, 120 + 300 * k, 38, 138 + 300 * k), fill=(210, 205, 195))
    d.text((300, 50), 'BOM JARDIMS', font=fnt(F_MONOB, 30), fill=PRETO, anchor='mm')
    d.text((300, 88), 'roteiro — versão final', font=fnt(F_MONO, 18), fill=(110, 110, 110), anchor='mm')
    total = sum(len(l) for l in ROTEIRO); n = int(total * eio(seg(t, .1, .9)))
    y = 150; f = fnt(F_MONO, 22)
    for l in ROTEIRO:
        mostrar = l[:max(0, n)]; n -= len(l)
        bold = l.isupper() and l.strip()
        d.text((60, y), mostrar, font=fnt(F_MONOB, 22) if bold else f, fill=(25, 25, 25)); y += 50
        if n < 0 and mostrar != l:
            x = 60 + (fnt(F_MONOB, 22) if bold else f).getlength(mostrar)
            if (c['i'] // 6) % 2 == 0: d.rectangle((x + 2, y - 50, x + 14, y - 22), fill=(25, 25, 25))
            break
    pg = sombra(pg, 24, (0, 18), 140)
    p = eo(seg(t, 0, .2))
    r = pg.rotate(-3 + 3 * p, expand=True, resample=Image.BICUBIC)
    cola(bg, r, W / 2, H / 2 + 300 * (1 - p), p, centro=True)
    return bg.convert('RGB')

# ---------- 12 Soltar arquivo ----------
def icone_arquivo(nome):
    im = Image.new('RGBA', (190, 240), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.polygon([(10, 10), (130, 10), (180, 60), (180, 230), (10, 230)], fill=BRANCO)
    d.polygon([(130, 10), (130, 60), (180, 60)], fill=(220, 220, 220))
    d.rounded_rectangle((26, 150, 112, 186), radius=6, fill=(200, 40, 40)); d.text((69, 168), 'PDF', font=fnt(F_BLACK, 24), fill=BRANCO, anchor='mm')
    for k in range(3): d.rectangle((30, 80 + 18 * k, 150, 88 + 18 * k), fill=(215, 215, 215))
    im = sombra(im, 10, (0, 8), 120)
    lab = texto_img(nome, fnt(F_B, 22), BRANCO)
    out = Image.new('RGBA', (max(im.width, lab.width + 20), im.height + 40), (0, 0, 0, 0))
    out.alpha_composite(im, ((out.width - im.width) // 2, 0)); out.alpha_composite(lab, ((out.width - lab.width) // 2, im.height - 20))
    return out
def e12_arquivo(c, t):
    out = c['frame'].convert('RGBA'); st = c['store']
    if 'ic' not in st: st['ic'] = icone_arquivo('planta-chacara.pdf')
    zx, zy, zw, zh = 110, 780, 500, 300
    zona = Image.new('RGBA', (zw, zh), (0, 0, 0, 0)); d = ImageDraw.Draw(zona)
    on = t > .62
    d.rounded_rectangle((0, 0, zw - 1, zh - 1), radius=28, fill=(12, 51, 32, 200 if on else 150))
    for k in range(0, zw * 2 + zh * 2, 26):    # borda tracejada
        pass
    d.rounded_rectangle((6, 6, zw - 7, zh - 7), radius=24, outline=OURO2 if on else (200, 200, 200), width=4)
    if t < .7:
        d.text((zw / 2, zh / 2 - 20), 'Solte o arquivo aqui', font=fnt(F_B, 30), fill=BRANCO, anchor='mm')
        d.text((zw / 2, zh / 2 + 24), 'enviamos pelo WhatsApp', font=fnt(F_MED, 22), fill=(210, 225, 215), anchor='mm')
    cola(out, zona, zx, zy, eo(seg(t, 0, .15)))
    p = eio(seg(t, .12, .62))
    ax, ay = 560 + (W / 2 - 560) * p, 300 + (900 - 300) * p
    if t < .7:
        ic = st['ic'].rotate(-12 * (1 - p), expand=True, resample=Image.BICUBIC)
        cola(out, escala(ic, 1 - .15 * p), ax, ay, 1, centro=True)
        cola(out, cursor_img(), ax + 10, ay + 30)
    else:
        q = back(seg(t, .7, .9)); ok = Image.new('RGBA', (120, 120), (0, 0, 0, 0)); dd = ImageDraw.Draw(ok)
        dd.ellipse((0, 0, 119, 119), fill=VERDE2); dd.line((32, 62, 52, 84, 90, 40), fill=BRANCO, width=11, joint='curve')
        cola(out, escala(ok, cl(q, .05, 1.2)), W / 2, zy + 120, 1, centro=True)
        cola(out, texto_img('Planta enviada!', fnt(F_XB, 32), OURO2), W / 2, zy + 240, eo(seg(t, .78, .9)), centro=True)
    return out.convert('RGB')

# ---------- 13 Vídeo de fundo ----------
def e13_video_fundo(c, t):
    assets(); n = len(DRONE); pos = t * (n - 1); a = int(pos); b = min(n - 1, a + 1); f = pos - a
    bg = Image.blend(DRONE[a], DRONE[b], f)
    bg = zoom(bg, 1.15 + .1 * t, 450 + 40 * t, 800).resize((W, H))
    out = bg.convert('RGBA')
    out.alpha_composite(Image.new('RGBA', (W, H), (8, 30, 18, 60)))
    cola(out, texto_img('VISTA DO DRONE', fnt(F_BLACK, 58), CREME), W / 2, 230, eo(seg(t, .05, .3)), centro=True)
    out.alpha_composite(recorte(c['frame'], c['mask']))
    return out.convert('RGB')

# ---------- 14 Rack focus ----------
def e14_rack(c, t):
    p = eio(seg(t, .3, .7))
    fr = c['frame']; bl1 = fr.filter(ImageFilter.GaussianBlur(14 * p)); bl2 = fr.filter(ImageFilter.GaussianBlur(14 * (1 - p)))
    # antes: mascote borrada, fundo nítido -> depois: mascote nítida, fundo borrado
    out = Image.composite(bl1, bl2, ImageOps.invert(c['mask']))
    o = out.convert('RGBA')
    lab1 = pilula('FOCO: PAISAGEM', fnt(F_B, 24), (0, 0, 0, 150), BRANCO); lab2 = pilula('FOCO: MASCOTE', fnt(F_B, 24), DOURADO + (230,), VERDE)
    cola(o, lab1, W / 2, 1040, 1 - p, centro=True); cola(o, lab2, W / 2, 1040, p, centro=True)
    return o.convert('RGB')

# ---------- 15 Chamada recebida ----------
def e15_chamada(c, t):
    bg = c['frame'].filter(ImageFilter.GaussianBlur(22)).convert('RGBA')
    bg.alpha_composite(Image.new('RGBA', (W, H), (0, 0, 0, 120)))
    d = ImageDraw.Draw(bg)
    d.text((W / 2, 150), 'chamada de vídeo do WhatsApp', font=fnt(F_MED, 24), fill=(220, 220, 220), anchor='mm')
    d.text((W / 2, 200), 'Bom Jardims', font=fnt(F_XB, 56), fill=BRANCO, anchor='mm')
    # avatar com a mascote
    av = ImageOps.fit(c['frame'], (220, 220), centering=(.5, .2)); mk = Image.new('L', (220, 220), 0); ImageDraw.Draw(mk).ellipse((0, 0, 219, 219), fill=255)
    pul = 1 + .06 * math.sin(t * 2 * math.pi * 3)
    for k in range(3):
        r = (130 + 30 * k) * pul; d.ellipse((W / 2 - r, 470 - r, W / 2 + r, 470 + r), outline=(255, 255, 255, 60 - 15 * k), width=3)
    bg.paste(av, (W // 2 - 110, 360), mk)
    aceito = t > .65
    if not aceito:
        yb = 1080; sh = 8 * math.sin(t * 40) if t > .25 else 0
        d.ellipse((150 - 55, yb - 55, 150 + 55, yb + 55), fill=(230, 60, 60))
        d.ellipse((W - 150 - 55 + sh, yb - 55, W - 150 + 55 + sh, yb + 55), fill=(52, 199, 89))
        d.text((150, yb + 90), 'Recusar', font=fnt(F_MED, 24), fill=BRANCO, anchor='mm'); d.text((W - 150, yb + 90), 'Aceitar', font=fnt(F_MED, 24), fill=BRANCO, anchor='mm')
        d.line((125, yb + 10, 175, yb + 10), fill=BRANCO, width=8); d.line((W - 172 + sh, yb, W - 128 + sh, yb), fill=BRANCO, width=8)
        if t > .45:
            q = eio(seg(t, .45, .62)); cola(bg, cursor_img(), W - 220 + 60 * q, 1240 - 160 * q)
        return bg.convert('RGB')
    q = eo(seg(t, .65, .85))      # tela cheia com a chamada atendida
    full = c['frame'].convert('RGBA')
    sz = int(220 + (W - 220) * q); vid = ImageOps.fit(c['frame'], (sz, int(sz * H / W)))
    out = bg; cola(out, vid.convert('RGBA'), W / 2, 470 + (H / 2 - 470) * q, 1, centro=True)
    d2 = ImageDraw.Draw(out); d2.text((W / 2, 112), '00:0%d' % int(1 + 4 * seg(t, .65, 1)), font=fnt(F_B, 28), fill=BRANCO, anchor='mm')
    return out.convert('RGB')

# ---------- 16 Cinema mudo ----------
def e16_mudo(c, t):
    st = c['store']; rnd = random.Random(c['i'])
    if t < .62:
        fr = ImageOps.grayscale(c['frame'])
        fr = ImageEnhance.Contrast(fr).enhance(1.35); fr = ImageEnhance.Brightness(fr).enhance(.92 + .1 * rnd.random())
        g = np.asarray(fr, dtype=np.int16) + np.random.RandomState(c['i']).randint(-28, 28, (H, W))
        fr = Image.fromarray(np.clip(g, 0, 255).astype('uint8')).convert('RGB')
        fr = fr.transform((W, H), Image.AFFINE, (1, 0, rnd.uniform(-3, 3), 0, 1, rnd.uniform(-4, 4)))
        d = ImageDraw.Draw(fr)
        for k in range(rnd.randint(1, 3)): x = rnd.randint(0, W); d.line((x, 0, x + rnd.randint(-8, 8), H), fill=(225, 225, 225), width=1)
        for k in range(6): x, y = rnd.randint(0, W), rnd.randint(0, H); d.ellipse((x, y, x + 3, y + 3), fill=(20, 20, 20))
    else:
        fr = Image.new('RGB', (W, H), (12, 12, 12)); d = ImageDraw.Draw(fr)
        d.rectangle((60, 380, W - 60, 900), outline=(220, 220, 210), width=4); d.rectangle((80, 400, W - 80, 880), outline=(220, 220, 210), width=1)
        a = eo(seg(t, .64, .76))
        col = tuple(int(220 * a) for _ in range(3))
        d.text((W / 2, 560), 'E a chácara', font=fnt(F_SERIFB, 54), fill=col, anchor='mm')
        d.text((W / 2, 640), 'dos seus sonhos', font=fnt(F_SERIFB, 54), fill=col, anchor='mm')
        d.text((W / 2, 730), 'estava em Açailândia...', font=fnt(F_SERIF, 36), fill=col, anchor='mm')
    vig = Image.new('L', (W, H), 0); ImageDraw.Draw(vig).ellipse((-120, -60, W + 120, H + 60), fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(110))
    fr = Image.composite(fr, Image.new('RGB', (W, H), (0, 0, 0)), vig)
    return fr

# ---------- 17 Teclado do celular ----------
TECLAS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
def e17_teclado(c, t):
    out = c['frame'].convert('RGBA')
    msg = 'Quero visitar sábado!'; n = int(len(msg) * eio(seg(t, .15, .8)))
    kb_y = H - 470
    painel = Image.new('RGBA', (W, 470), (209, 212, 219, 255)); d = ImageDraw.Draw(painel)
    atual = msg[n - 1].lower() if 0 < n <= len(msg) else ''
    atual = {'á': 'a'}.get(atual, atual)
    kw = 64; gap = 7
    for r, linha in enumerate(TECLAS):
        x0 = (W - (len(linha) * (kw + gap) - gap)) / 2
        for k, ch in enumerate(linha):
            x = x0 + k * (kw + gap); y = 120 + r * 92
            hot = ch == atual and t < .82
            d.rounded_rectangle((x, y, x + kw, y + 78), radius=10, fill=BRANCO if not hot else (170, 175, 185))
            d.text((x + kw / 2, y + 39 - (18 if hot else 0)), ch, font=fnt(F_MED, 34 if not hot else 44), fill=PRETO, anchor='mm')
    d.rounded_rectangle((150, 120 + 3 * 92, 570, 120 + 3 * 92 + 70), radius=10, fill=BRANCO); d.text((360, 120 + 3 * 92 + 35), 'espaço', font=fnt(F_MED, 26), fill=(90, 90, 90), anchor='mm')
    # campo de mensagem
    d.rounded_rectangle((20, 22, W - 110, 92), radius=35, fill=BRANCO)
    txt = msg[:n] + ('|' if (c['i'] // 8) % 2 == 0 else '')
    d.text((44, 57), txt, font=fnt(F_MED, 30), fill=PRETO, anchor='lm')
    d.ellipse((W - 92, 22, W - 22, 92), fill=(37, 211, 102)); d.polygon([(W - 70, 40), (W - 40, 57), (W - 70, 74)], fill=BRANCO)
    p = eo(seg(t, 0, .15)); cola(out, painel, 0, kb_y + 470 * (1 - p))
    if t > .85:   # mensagem enviada
        q = back(seg(t, .85, .97))
        bal = pilula(msg, fnt(F_MED, 30), (220, 248, 198), PRETO, 24, 16, 22)
        cola(out, escala(bal, cl(q, .1, 1.1)), W - bal.width / 2 - 30, kb_y - 70, 1, centro=True)
    return out.convert('RGB')

# ---------- 18 Mural de posts ----------
def e18_mural(c, t):
    assets(); st = c['store']
    if 'tiles' not in st:
        ims = FOTOS[:8] + [c['frame'].copy()] + FOTOS[8:11]
        st['tiles'] = [ImageOps.fit(im, (236, 236)) for im in ims[:12]]
    wall = Image.new('RGB', (3 * 240, 4 * 240), PRETO)
    for k, tl in enumerate(st['tiles']):
        wall.paste(tl if k != 8 else ImageOps.fit(c['frame'], (236, 236), centering=(.5, .25)), ((k % 3) * 240 + 2, (k // 3) * 240 + 2))
    # começa com zoom total no post 9 (mascote) e abre para o mural
    p = eio(seg(t, .1, .8)); s = 3.05 * (1 - p) + 1 * p
    cx = 120 + 2 * 240 * 0 + 240 * 2 - 360 * 0  # coluna 3 (k=8 -> col 2, row 2)
    cx0, cy0 = 2 * 240 + 120, 2 * 240 + 120
    cx, cy = cx0 * (1 - p) + 360 * p, cy0 * (1 - p) + 480 * p
    vw, vh = 720 / s, 1280 / s * (960 / 1280)
    out = Image.new('RGB', (W, H), PRETO)
    canvas = Image.new('RGB', (720, 960), PRETO); canvas.paste(wall, (0, 0))
    vw, vh = 720 / s, 960 / s
    crop = canvas.crop((int(cl(cx - vw / 2, 0, 720 - vw)), int(cl(cy - vh / 2, 0, 960 - vh)), int(cl(cx - vw / 2, 0, 720 - vw) + vw), int(cl(cy - vh / 2, 0, 960 - vh) + vh)))
    out.paste(crop.resize((720, 960)), (0, 200))
    d = ImageDraw.Draw(out)
    d.text((40, 90), '@bomjardims', font=fnt(F_XB, 40), fill=BRANCO, anchor='lm')
    d.text((40, 140), '12 publicações · Açailândia - MA', font=fnt(F_MED, 24), fill=(170, 170, 170), anchor='lm')
    d.rectangle((0, 1160, W, H), fill=PRETO)
    return out

# ---------- 19 Capa de jornal ----------
def jornal(foto):
    pg = Image.new('RGB', (620, 860), (238, 233, 220)); d = ImageDraw.Draw(pg)
    d.text((310, 60), 'ROMATEC NEWS', font=fnt(F_SERIFB, 58), fill=(25, 25, 25), anchor='mm')
    d.line((30, 100, 590, 100), fill=(25, 25, 25), width=3); d.line((30, 106, 590, 106), fill=(25, 25, 25), width=1)
    d.text((310, 124), 'AÇAILÂNDIA - MA  ·  EDIÇÃO ESPECIAL', font=fnt(F_SERIF, 16), fill=(60, 60, 60), anchor='mm')
    d.text((310, 190), 'Obras começam no', font=fnt(F_SERIFB, 44), fill=(20, 20, 20), anchor='mm')
    d.text((310, 244), 'Bom Jardims', font=fnt(F_SERIFB, 58), fill=(20, 20, 20), anchor='mm')
    d.text((310, 296), 'Ruas abertas e chácaras demarcadas no condomínio', font=fnt(F_SERIF, 17), fill=(60, 60, 60), anchor='mm')
    ph = ImageOps.grayscale(ImageOps.fit(foto, (560, 360))).convert('RGB'); pg.paste(ph, (30, 320))
    import textwrap
    corpo = ('O condomínio de chácaras Bom Jardims, em Açailândia, já tem ruas abertas e lotes demarcados. '
             'Visitas podem ser agendadas pelo WhatsApp do escritório da Romatec.')
    y = 700
    for col in range(2):
        txt = textwrap.wrap(corpo, 30)
        for k, l in enumerate(txt[col * 4: col * 4 + 4]): d.text((30 + col * 290, y + 24 * k), l, font=fnt(F_SERIF, 16), fill=(50, 50, 50))
    return pg
def e19_jornal(c, t):
    assets(); st = c['store']
    if 'pg' not in st: st['pg'] = sombra(jornal(FOTOS[0]).convert('RGBA'), 26, (0, 20), 170)
    bg = Image.new('RGBA', (W, H), (28, 24, 20, 255))
    p = eo(seg(t, 0, .55))
    r = st['pg'].rotate(720 * (1 - p), expand=True, resample=Image.BICUBIC)
    r = escala(r, .08 + .92 * p)
    cola(bg, r, W / 2, H / 2, cl(p * 3), centro=True)
    if t > .6:    # leve aproximação na manchete
        z = zoom(bg.convert('RGB'), 1 + .35 * eio(seg(t, .6, 1)), W / 2, 420); return z
    return bg.convert('RGB')

# ---------- 20 Papel rasgado ----------
def borda_rasgada(seed, w=W):
    rnd = random.Random(seed); pts = []; y = 0
    for x in range(0, w + 24, 24): y += rnd.uniform(-14, 14); y = cl(y, -30, 30); pts.append((x, y))
    return pts
def e20_rasgado(c, t):
    assets(); st = c['store']
    if 'b' not in st:
        st['b'] = borda_rasgada(5); st['dest'] = carregar(BJ + 'voo/portal.webp')
        d = st['dest'].convert('RGBA'); dd = ImageDraw.Draw(d)
        cola(d, texto_img('VEM CONHECER', fnt(F_BLACK, 76), CREME), W / 2, 880, 1, centro=True)
        cola(d, pilula('Agende sua visita', fnt(F_XB, 34), DOURADO, VERDE, 30, 16), W / 2, 990, 1, centro=True)
        st['dest'] = d.convert('RGB')
    p = eio(seg(t, .2, .85))
    out = st['dest'].copy()
    # metade de cima sobe e metade de baixo desce, com a borda rasgada
    meio = 640; abre = p * 760
    pts = st['b']
    topo = Image.new('L', (W, H), 0); ImageDraw.Draw(topo).polygon([(0, 0), (W, 0)] + [(W - x, meio + y) for x, y in reversed(pts)] if False else [(0, 0), (W, 0)] + [(x, meio + y) for x, y in reversed(pts)], fill=255)
    fr = c['frame']
    papel = Image.new('RGB', (W, H), (245, 240, 228))
    top = Image.composite(fr, Image.new('RGB', (W, H)), topo); topo_m = topo
    base_m = ImageOps.invert(topo)
    o = out.convert('RGBA')
    # borda branca de papel (fibra)
    for (m, dy) in ((topo_m, -abre), (base_m, abre)):
        fibra = m.filter(ImageFilter.MaxFilter(9)) if dy > 0 else m.filter(ImageFilter.MaxFilter(9))
        pap = Image.new('RGBA', (W, H), (245, 240, 228, 0)); pap.putalpha(fibra)
        lay = fr.convert('RGBA'); lay.putalpha(m)
        sh = Image.new('RGBA', (W, H), (0, 0, 0, 0)); sh.putalpha(fibra.filter(ImageFilter.GaussianBlur(14)).point(lambda v: v // 2))
        o.alpha_composite(sh, (0, int(dy + (12 if dy > 0 else -12))))
        o.alpha_composite(pap, (0, int(dy))); o.alpha_composite(lay, (0, int(dy)))
    return o.convert('RGB')

EFEITOS = [
    ('01', 'Vídeo em camadas', e01_camadas), ('02', 'Texto atrás', e02_texto_atras), ('03', 'Cursor de seleção', e03_cursor),
    ('04', 'Zoom no título', e04_zoom_titulo), ('05', 'Órbita', e05_orbita), ('06', 'Dolly zoom', e06_dolly),
    ('07', 'Cartas de storyboard', e07_storyboard), ('08', 'Retrato de código', e08_codigo), ('09', 'Desintegração', e09_desintegra),
    ('+', 'Comentário na tela', e10b_comentario), ('10', 'Onda de choque', e10_onda), ('11', 'Página de roteiro', e11_roteiro),
    ('12', 'Soltar arquivo', e12_arquivo), ('13', 'Vídeo de fundo', e13_video_fundo), ('14', 'Rack focus', e14_rack),
    ('15', 'Chamada recebida', e15_chamada), ('16', 'Cinema mudo', e16_mudo), ('17', 'Teclado do celular', e17_teclado),
    ('18', 'Mural de posts', e18_mural), ('19', 'Capa de jornal', e19_jornal), ('20', 'Papel rasgado', e20_rasgado),
]
