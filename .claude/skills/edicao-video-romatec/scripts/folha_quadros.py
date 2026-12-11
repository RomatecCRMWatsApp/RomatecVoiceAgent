#!/usr/bin/env python3
"""Folha de conferência: tira um quadro de cada tempo pedido e junta lado a lado numa imagem.

Uso:
  python3 folha_quadros.py video.mp4 folha.jpg 1 9 16 20 29 33.5
Olhe a folha (Read na imagem) antes de entregar: bolinha cobrindo texto, rosto cortado,
logo sobrepondo, desenho sem terminar, cartão final, número errado na tela.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image


def main() -> int:
    if len(sys.argv) < 4:
        print(__doc__)
        return 1
    video, saida, tempos = sys.argv[1], sys.argv[2], sys.argv[3:]
    tmp = Path(tempfile.mkdtemp())
    ims = []
    for i, t in enumerate(tempos):
        p = tmp / f"q{i}.png"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", t, "-i", video, "-frames:v", "1", "-vf", "scale=270:-1", str(p)], check=True)
        ims.append(Image.open(p))
    w, h = ims[0].size
    cols = min(4, len(ims))
    rows = (len(ims) + cols - 1) // cols
    folha = Image.new("RGB", (w * cols, h * rows), "white")
    for i, im in enumerate(ims):
        folha.paste(im, ((i % cols) * w, (i // cols) * h))
    folha.save(saida, quality=88)
    print(f"ok: {saida}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
