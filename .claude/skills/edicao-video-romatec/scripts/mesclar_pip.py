#!/usr/bin/env python3
"""Junta o vídeo da apresentadora/mascote (que fala) com um vídeo de telas (planos, comparativo, passo a passo).

A voz é sempre a do vídeo da apresentadora. As telas entram por trechos, aceleradas ou
desaceleradas para caber no tempo da fala, e a apresentadora aparece numa bolinha
redonda com borda dourada. Opcional: logo no topo das telas, aviso de IA, cartão final
com o WhatsApp oficial. Exporta 1080x1920 e a versão leve 720x1280 (WhatsApp).

Uso:
  python3 mesclar_pip.py config.json
Modelo de config: templates/mescla.exemplo.json (explicado lá).

Modos de segmento:
  "cheia"  apresentadora em tela cheia
  "pip"    telas (trecho "tela": [ini, fim] do vídeo de telas) + bolinha
  "fim"    apresentadora em tela cheia + cartão do contato (campo "cartao")
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

FONTES = [
    "/usr/share/fonts/truetype/liberation/LiberationSans-{}.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans{}.ttf",
]


def fonte(negrito: bool) -> str:
    for f in FONTES:
        p = Path(f.format("Bold" if negrito else "Regular") if "liberation" in f else f.format("-Bold" if negrito else ""))
        if p.exists():
            return str(p)
    achou = subprocess.run(["fc-match", "-f", "%{file}", "sans:bold" if negrito else "sans"], capture_output=True, text=True).stdout
    return achou or "DejaVuSans.ttf"


def esc(t: str) -> str:
    # texto para o drawtext do ffmpeg
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")


def mascara_e_anel(tam: int, borda_cor: str, pasta: Path) -> tuple[Path, Path]:
    s = 4  # desenha grande e reduz, para a borda sair lisa
    m = Image.new("L", (tam * s, tam * s), 0)
    ImageDraw.Draw(m).ellipse((0, 0, tam * s - 1, tam * s - 1), fill=255)
    m = m.resize((tam, tam), Image.LANCZOS)
    a_tam = tam + 16
    an = Image.new("RGBA", (a_tam * s, a_tam * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(an)
    cor = tuple(int(borda_cor.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    d.ellipse((0, 0, a_tam * s - 1, a_tam * s - 1), fill=cor + (255,))
    an = an.resize((a_tam, a_tam), Image.LANCZOS)
    pm, pa = pasta / "mask.png", pasta / "anel.png"
    m.save(pm)
    an.save(pa)
    return pm, pa


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True)


def main() -> int:
    cfg = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    base = Path(sys.argv[1]).resolve().parent
    rel = lambda p: str((base / p).resolve()) if p else None
    fala, tela = rel(cfg["fala"]), rel(cfg.get("tela"))
    saida = base / cfg.get("saida", "final")
    W, H = 1080, 1920
    pip = cfg.get("pip", {})
    tam = int(pip.get("tamanho", 320))
    px, py = pip.get("posicao", [736, 1560])
    rc = pip.get("recorte_fala")  # [w,h,x,y] na fala; padrão: quadrado do topo (rosto + boné)
    logo = cfg.get("logo") or {}
    aviso = cfg.get("aviso_ia")
    tela_crop = cfg.get("tela_recorte", [W, H, 0, 0])  # ex.: tira faixa de rodapé que não pode sair
    tmp = Path(tempfile.mkdtemp(prefix="mescla_"))
    try:
        mask, anel = mascara_e_anel(tam, pip.get("cor_borda", "#C9A84C"), tmp)
        fr, fb = fonte(False), fonte(True)
        rot = (f",drawtext=fontfile={fr}:text='{esc(aviso)}':fontcolor=white@0.75:fontsize=26:x=(w-tw)/2:y=h-60:"
               f"box=1:boxcolor=black@0.35:boxborderw=10") if aviso else ""
        if rc is None:
            pw = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width",
                                     "-of", "csv=p=0", fala], capture_output=True, text=True).stdout.strip())
            rc = [pw, pw, 0, 0]
        arqs = []
        for i, sg in enumerate(cfg["segmentos"]):
            t0, t1, modo = sg["de"], sg["ate"], sg["modo"]
            dur = t1 - t0
            out = tmp / f"seg{i:02d}.mp4"
            if modo in ("cheia", "fim"):
                extra = ""
                if modo == "fim" and sg.get("cartao"):
                    c = sg["cartao"]
                    y0 = int(sg.get("cartao_y", 1500))
                    extra = f",drawbox=x=0:y={y0}:w={W}:h=250:color=0x092618@0.88:t=fill"
                    linhas = [(c[0], fb, 46, "0xF2C04B", 30), (c[1], fb, 72, "white", 95)] + \
                             ([(c[2], fr, 24, "0xC9A84C", 195)] if len(c) > 2 else [])
                    for txt, f, sz, cor, dy in linhas:
                        extra += f",drawtext=fontfile={f}:text='{esc(txt)}':fontcolor={cor}:fontsize={sz}:x=(w-tw)/2:y={y0 + dy}"
                fc = f"[0:v]trim={t0}:{t1},setpts=PTS-STARTPTS,scale={W}:{H},fps=30{extra}{rot}[v]"
                cmd = ["ffmpeg", "-v", "error", "-y", "-i", fala, "-filter_complex", fc, "-map", "[v]"]
            else:
                a, b = sg["tela"]
                k = dur / (b - a)
                qx, qy = sg.get("posicao", [px, py])
                tw_, th_, tx_, ty_ = tela_crop
                fc = (f"[1:v]trim={a}:{b},setpts=(PTS-STARTPTS)*{k:.4f},fps=30,crop={tw_}:{th_}:{tx_}:{ty_},scale={W}:{H}[bg];"
                      f"[0:v]trim={t0}:{t1},setpts=PTS-STARTPTS,fps=30,crop={rc[0]}:{rc[1]}:{rc[2]}:{rc[3]},scale={tam}:{tam}[c];"
                      f"[2:v]format=gray[m];[c][m]alphamerge[cm];"
                      f"[bg][3:v]overlay={qx - 8}:{qy - 8}[b1];[b1][cm]overlay={qx}:{qy}[b2]")
                ins = ["-i", fala, "-i", tela, "-loop", "1", "-i", str(mask), "-loop", "1", "-i", str(anel)]
                ultimo = "b2"
                if sg.get("logo") and logo.get("arquivo"):
                    fc += f";[4:v]scale={int(logo.get('largura', 380))}:-1[lg];[b2][lg]overlay=(W-w)/2:{int(logo.get('y', 150))}[b3]"
                    ins += ["-loop", "1", "-i", rel(logo["arquivo"])]
                    ultimo = "b3"
                fc += f";[{ultimo}]null{rot}[v]"
                cmd = ["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", fc, "-map", "[v]"]
            run(cmd + ["-t", f"{dur:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                       "-pix_fmt", "yuv420p", "-an", str(out)])
            arqs.append(out)
        lista = tmp / "lista.txt"
        lista.write_text("".join(f"file '{a}'\n" for a in arqs))
        run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lista), "-c", "copy", str(tmp / "video.mp4")])
        f1080 = f"{saida}-1080x1920.mp4"
        run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp / "video.mp4"), "-i", fala, "-map", "0:v", "-map", "1:a",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", f1080])
        run(["ffmpeg", "-v", "error", "-y", "-i", f1080, "-vf", "scale=720:1280", "-c:v", "libx264", "-crf", "24",
             "-preset", "medium", "-c:a", "copy", "-movflags", "+faststart", f"{saida}-720x1280.mp4"])
        print(f"ok: {f1080} e {saida}-720x1280.mp4")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
