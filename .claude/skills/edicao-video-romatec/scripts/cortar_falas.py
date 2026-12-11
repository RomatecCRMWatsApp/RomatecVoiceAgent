#!/usr/bin/env python3
"""Tira trechos da fala de um vídeo (vídeo e áudio juntos), com fade curto em cada emenda.

Uso:
  python3 cortar_falas.py entrada.mp4 saida.mp4 --manter 0-4.15 5.6-22.38 25.55-36.75 42.95-fim

Use para remover uma alegação que não pode ir ao ar (ex.: "pelo mesmo preço",
infraestrutura que ainda é projeto). Escolha os pontos de corte pelos tempos do
transcrever.py: corte no início da palavra seguinte, não no meio da sílaba.
Depois de cortar, transcreva a saída e confira se nenhuma palavra ficou mordida.
"""
import argparse
import subprocess
import sys


def duracao(arq: str) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arq],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("entrada")
    ap.add_argument("saida")
    ap.add_argument("--manter", nargs="+", required=True, help="intervalos a manter, ex.: 0-4.15 5.6-fim")
    a = ap.parse_args()
    total = duracao(a.entrada)
    keep = []
    for iv in a.manter:
        x, y = iv.split("-")
        keep.append((float(x), total if y == "fim" else float(y)))
    fc = ""
    for i, (x, y) in enumerate(keep):
        d = y - x
        fc += (f"[0:v]trim={x}:{y},setpts=PTS-STARTPTS[v{i}];"
               f"[0:a]atrim={x}:{y},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st={max(d - 0.04, 0):.3f}:d=0.04[a{i}];")
    fc += "".join(f"[v{i}][a{i}]" for i in range(len(keep))) + f"concat=n={len(keep)}:v=1:a=1[v][a]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.entrada, "-filter_complex", fc, "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-b:a", "192k", a.saida], check=True)
    print(f"ok: {a.saida} ({duracao(a.saida):.2f} s, era {total:.2f} s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
