#!/usr/bin/env python3
"""Reel de corretor falando para a câmera com 10 efeitos (PIL + numpy + ffmpeg, tudo local e grátis).
Uso: python3 -I reel_corretor.py config.json [--previa t1 t2 ...]
Veja ../SKILL.md e ../exemplo-config.json."""
import sys, json, math, subprocess, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

W, H = 1080, 1920
CFG = json.load(open(sys.argv[1])); BASE = os.path.dirname(os.path.abspath(sys.argv[1]))
P = lambda p: p if os.path.isabs(p) else os.path.join(BASE, p)
FPS = CFG.get("fps", 30)
COR = tuple(CFG.get("cor_destaque", [201, 163, 76]))      # dourado Romatec
BRANCO = (255, 255, 255)
FONTES = ["/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf", "/usr/share/fonts/opentype/inter/InterDisplay-Black.otf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
FONTE = next((f for f in [CFG.get("fonte")] + FONTES if f and os.path.exists(f)), None)
clamp = lambda x: max(0.0, min(1.0, x))
ease = lambda x: (lambda u: u * u * (3 - 2 * u))(clamp(x))
eout = lambda x: 1 - (1 - clamp(x)) ** 3
def eback(x):
    x = clamp(x); c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2
_F = {}
def fnt(s):
    s = int(s)
    if s not in _F: _F[s] = ImageFont.truetype(FONTE, s)
    return _F[s]

def dur_video(p):
    o = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout
    return float(o.strip())

def carregar(p, w=None, h=None):
    im = Image.open(P(p)).convert("RGB")
    if w and h: im = ImageOps.fit(im, (w, h), Image.LANCZOS)
    return im

def cartao(im, borda=14, raio=26, sombra=True):
    """Foto com borda branca, cantos arredondados e sombra."""
    w, h = im.size; c = Image.new("RGBA", (w + 2 * borda + 60, h + 2 * borda + 60))
    if sombra:
        s = Image.new("L", c.size); ImageDraw.Draw(s).rounded_rectangle([30, 40, 30 + w + 2 * borda, 40 + h + 2 * borda], raio, fill=150)
        sh = Image.new("RGBA", c.size, (0, 0, 0, 255)); sh.putalpha(s.filter(ImageFilter.GaussianBlur(16))); c.alpha_composite(sh)
    m = Image.new("L", c.size); ImageDraw.Draw(m).rounded_rectangle([30, 30, 30 + w + 2 * borda, 30 + h + 2 * borda], raio, fill=255)
    b = Image.new("RGBA", c.size, BRANCO + (255,)); b.putalpha(m); c.alpha_composite(b)
    mi = Image.new("L", im.size); ImageDraw.Draw(mi).rounded_rectangle([0, 0, w - 1, h - 1], max(4, raio - borda), fill=255)
    f = im.convert("RGBA"); f.putalpha(mi); c.alpha_composite(f, (30 + borda, 30 + borda)); return c

def put(f, im, cx, cy, a=1.0, s=1.0, rot=0.0):
    if a <= 0.01 or s <= 0.01: return
    if s != 1: im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.BICUBIC)
    if rot: im = im.rotate(rot, Image.BICUBIC, expand=True)
    if a < 1: im = im.copy(); im.putalpha(im.split()[3].point(lambda v: int(v * a)))
    f.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))

def texto_img(s, tam, cor=BRANCO, contorno=0, sombra=True):
    ft = fnt(tam); bb = ft.getbbox(s); w, h = bb[2] - bb[0] + 60, bb[3] - bb[1] + 60
    im = Image.new("RGBA", (w, h))
    if sombra:
        m = Image.new("L", (w, h)); ImageDraw.Draw(m).text((30 - bb[0], 34 - bb[1]), s, font=ft, fill=170)
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 255)); sh.putalpha(m.filter(ImageFilter.GaussianBlur(8))); im.alpha_composite(sh)
    ImageDraw.Draw(im).text((30 - bb[0], 30 - bb[1]), s, font=ft, fill=cor + (255,), stroke_width=contorno, stroke_fill=(0, 0, 0, 255))
    return im

def mascara_texto(s, tam):
    ft = fnt(tam); bb = ft.getbbox(s); m = Image.new("L", (bb[2] - bb[0] + 20, bb[3] - bb[1] + 20))
    ImageDraw.Draw(m).text((10 - bb[0], 10 - bb[1]), s, font=ft, fill=255); return m

# ---------- recorte da pessoa (texto atrás), só quando um efeito pede ----------
_SESS = None; _MASK = {}
def mascara_pessoa(frame, i):
    global _SESS
    if i in _MASK: return _MASK[i]
    if _SESS is None:
        from rembg import new_session
        _SESS = new_session("u2net_human_seg")
    from rembg import remove
    peq = frame.convert("RGB").resize((360, 640))
    m = remove(peq, session=_SESS, only_mask=True).resize((W, H), Image.BILINEAR).filter(ImageFilter.GaussianBlur(2))
    _MASK.clear(); _MASK[i] = m; return m

# ---------- pré-carga dos efeitos ----------
EF = CFG["efeitos"]
for e in EF:
    t = e["tipo"]
    if t in ("cartoes_pb", "carrossel_3d", "grade_fotos"):
        tam = {"cartoes_pb": (300, 380), "carrossel_3d": (300, 380), "grade_fotos": (300, 300)}[t]
        fotos = [carregar(p, *tam) for p in e["fotos"]]
        if t == "cartoes_pb": fotos = [ImageOps.grayscale(f).convert("RGB") for f in fotos]
        e["_cards"] = [cartao(f, borda=12 if t != "grade_fotos" else 8, raio=18) for f in fotos]
    if t == "texto_foto":
        m = mascara_texto(e["texto"], e.get("tamanho", 300)); foto = carregar(e["foto"], m.width, m.height).convert("RGBA")
        foto.putalpha(m); im = Image.new("RGBA", (m.width + 60, m.height + 60))
        sh = Image.new("RGBA", im.size, (0, 0, 0, 255)); mm = Image.new("L", im.size); mm.paste(m, (30, 36))
        sh.putalpha(mm.filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.7))); im.alpha_composite(sh); im.alpha_composite(foto, (30, 30))
        e["_img"] = im
    if t == "cartao_mapa":
        mapa = carregar(e["mapa"], 620, 420); c = cartao(mapa, borda=14, raio=28)
        d = ImageDraw.Draw(c); ft = fnt(34)
        d.rounded_rectangle([60, c.height - 150, c.width - 60, c.height - 66], 20, fill=(255, 255, 255, 235))
        d.text((90, c.height - 138), e.get("titulo", ""), font=fnt(34), fill=(20, 30, 25)); d.text((90, c.height - 98), e.get("subtitulo", ""), font=fnt(26), fill=(90, 100, 95))
        e["_img"] = c
    if t in ("palavras_empilhadas",):
        e["_linhas"] = [texto_img(p, e.get("tamanho", 130), tuple(e.get("cor", BRANCO)) if i % 2 == 0 else COR) for i, p in enumerate(e["palavras"])]
    if t == "texto_atras":
        e["_img"] = texto_img(e["texto"], e.get("tamanho", 260), tuple(e.get("cor", BRANCO)), sombra=False)
    if t == "word_pop":
        e["_pal"] = [(p["t"], texto_img(p["texto"], e.get("tamanho", 150), COR if p.get("destaque") else BRANCO, contorno=0)) for p in e["palavras"]]

def ativo(e, t): return e["inicio"] <= t <= e["fim"] + 0.5

def aplicar(f, t, i):
    base = f
    for e in EF:
        if not ativo(e, t): continue
        tp, t0, t1 = e["tipo"], e["inicio"], e["fim"]; lt = t - t0
        out = 1 - ease((t - t1) / 0.35)
        cy = e.get("y", 700)
        if tp == "word_pop":            # 01 palavra que salta na fala
            atual = [x for x in e["_pal"] if x[0] <= t]
            if atual:
                tw, im = atual[-1]; s = 0.6 + 0.4 * eback((t - tw) / 0.25)
                put(f, im, W / 2, cy, out, s)
        elif tp == "cartoes_pb":        # 02 cartões em preto e branco ao lado da pessoa
            for k, c in enumerate(e["_cards"]):
                tk = t0 + 0.18 * k; p = eback((t - tk) / 0.5)
                lado = -1 if k % 2 == 0 else 1; x = W / 2 + lado * (300 + 40 * (k // 2)); y = cy - 120 + 160 * (k // 2)
                put(f, c, x + lado * 500 * (1 - p), y, clamp((t - tk) / 0.3) * out, 0.8 + 0.2 * p, lado * -8 + 3 * math.sin(t * 2 + k))
        elif tp == "texto_atras":       # 03 texto grande atrás da pessoa
            m = mascara_pessoa(base, i); fundo = f.copy()
            p = eout(lt / 0.6); put(fundo, e["_img"], W / 2, cy + 60 * (1 - p), clamp(lt / 0.4) * out, 0.9 + 0.1 * p)
            pessoa = base.copy(); pessoa.putalpha(m); fundo.alpha_composite(pessoa); f.paste(fundo)
        elif tp == "carrossel_3d":      # 04 carrossel girando à frente
            n = len(e["_cards"]); ang0 = lt * e.get("velocidade", 0.9); itens = []
            for k, c in enumerate(e["_cards"]):
                a = ang0 + 2 * math.pi * k / n; z = math.cos(a); x = W / 2 + 330 * math.sin(a)
                itens.append((z, c, x, 0.55 + 0.3 * (z + 1) / 2, 0.35 + 0.65 * (z + 1) / 2))
            for z, c, x, s, a in sorted(itens, key=lambda v: v[0]):
                put(f, c, x, e.get("y", 1250), a * clamp(lt / 0.4) * out, s * (0.7 + 0.3 * eback(lt / 0.6)))
        elif tp == "palavras_empilhadas":   # 05 palavras empilhadas, uma por vez
            for k, im in enumerate(e["_linhas"]):
                tk = t0 + e.get("intervalo", 0.35) * k; p = eout((t - tk) / 0.35)
                if t >= tk: put(f, im, W / 2 + (1 - p) * (-80 if k % 2 == 0 else 80), cy + k * e.get("tamanho", 130) * 0.95, clamp((t - tk) / 0.25) * out)
        elif tp == "texto_foto":        # 06 palavra preenchida com foto
            p = eback(lt / 0.6); put(f, e["_img"], W / 2, cy, clamp(lt / 0.3) * out, 0.85 + 0.15 * p)
        elif tp == "zoom_blur":         # 07 transição com zoom e desfoque radial
            p = 1 - abs(lt / max(0.01, t1 - t0) * 2 - 1)
            if p > 0:
                acc = np.asarray(f.convert("RGB"), np.float32); k = 6
                for j in range(1, k + 1):
                    z = 1 + 0.06 * p * j; im = f.resize((int(W * z), int(H * z)), Image.BILINEAR)
                    x0, y0 = (im.width - W) // 2, (im.height - H) // 2
                    acc += np.asarray(im.crop((x0, y0, x0 + W, y0 + H)).convert("RGB"), np.float32)
                f.paste(Image.fromarray((acc / (k + 1)).astype(np.uint8)).convert("RGBA"))
        elif tp == "cartao_mapa":       # 08 cartão de mapa com pino
            p = eback(lt / 0.6); put(f, e["_img"], W / 2, cy + 400 * (1 - p), clamp(lt / 0.3) * out, 0.85 + 0.15 * p, -3 * (1 - p))
            pd = eback((lt - 0.5) / 0.4); px, py = W / 2, cy - 90 - 120 * (1 - pd)
            if lt > 0.5:
                d = ImageDraw.Draw(f); r = 26
                d.ellipse([px - r, py - r, px + r, py + r], fill=(220, 60, 50, int(255 * out))); d.polygon([(px - 18, py + 14), (px + 18, py + 14), (px, py + 52)], fill=(220, 60, 50, int(255 * out)))
                d.ellipse([px - 9, py - 9, px + 9, py + 9], fill=(255, 255, 255, int(255 * out)))
        elif tp == "grade_fotos":       # 09 grade de fotos entrando em sequência
            cols = e.get("colunas", 3); n = len(e["_cards"])
            for k, c in enumerate(e["_cards"]):
                tk = t0 + 0.08 * k; p = eback((t - tk) / 0.45); r, cc = divmod(k, cols)
                x = W / 2 + (cc - (cols - 1) / 2) * 320; y = cy + (r - (math.ceil(n / cols) - 1) / 2) * 320
                put(f, c, x, y, clamp((t - tk) / 0.25) * out, 0.6 * (0.6 + 0.4 * p))
        elif tp == "flash_luz":         # 10 clarão de luz
            p = 1 - abs(lt / max(0.01, t1 - t0) * 2 - 1)
            if p > 0:
                arr = np.asarray(f.convert("RGB"), np.float32); arr = arr + (255 - arr) * (p ** 1.5) * 0.95
                f.paste(Image.fromarray(arr.astype(np.uint8)).convert("RGBA"))
    return f

def frames(src, ini=0.0, n=None):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(ini), "-i", src, "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    if n: cmd[cmd.index("-f"):cmd.index("-f")] = ["-frames:v", str(n)]
    pr = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    while True:
        b = pr.stdout.read(W * H * 3)
        if len(b) < W * H * 3: break
        yield Image.frombytes("RGB", (W, H), b).convert("RGBA")

if __name__ == "__main__":
    src = P(CFG["video"])
    if "--previa" in sys.argv:
        for ts in sys.argv[sys.argv.index("--previa") + 1:]:
            t = float(ts); fr = next(frames(src, t, 1))
            aplicar(fr, t, int(t * FPS)).convert("RGB").save(P(CFG.get("saida", "reel.mp4")).replace(".mp4", f"_previa_{t}.jpg"), quality=88)
        sys.exit()
    out = P(CFG.get("saida", "reel.mp4")); tmp = out.replace(".mp4", "_sem_audio.mp4")
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-crf", "19", "-preset", "medium", "-pix_fmt", "yuv420p", tmp], stdin=subprocess.PIPE)
    for i, fr in enumerate(frames(src)):
        ff.stdin.write(aplicar(fr, i / FPS, i).convert("RGB").tobytes())
    ff.stdin.close(); ff.wait()
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", tmp, "-i", src, "-map", "0:v", "-map", "1:a?", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-shortest", "-movflags", "+faststart", out], check=True)
    os.remove(tmp); print("OK:", out)
