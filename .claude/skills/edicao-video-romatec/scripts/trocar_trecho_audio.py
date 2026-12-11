#!/usr/bin/env python3
"""Troca um trecho da fala por um áudio regravado (ex.: valor falado errado), sem refazer o vídeo todo.

Uso:
  python3 trocar_trecho_audio.py fala.mp4 trecho-corrigido.mp3 --de 40.2 --ate 52.3 --saida fala_v2.mp4

- O vídeo do trecho é esticado/encolhido para durar o mesmo que o áudio novo (+0,1 s de folga).
- O volume do áudio novo é igualado ao do original (média em dB).
- Ao final, imprime quanto o vídeo cresceu: some esse valor aos tempos dos segmentos
  seguintes na configuração da montagem (mesclar_pip.py).
Confira depois com transcrever.py que o valor certo é falado no lugar.
"""
import argparse
import re
import subprocess
import sys


def duracao(arq: str) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arq],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def volume_medio(arq: str, ss: float | None = None, t: float | None = None) -> float:
    cmd = ["ffmpeg", "-v", "info"]
    if ss is not None:
        cmd += ["-ss", str(ss), "-t", str(t)]
    cmd += ["-i", arq, "-af", "volumedetect", "-f", "null", "-"]
    err = subprocess.run(cmd, capture_output=True, text=True).stderr
    m = re.search(r"mean_volume: (-?[\d.]+) dB", err)
    return float(m.group(1)) if m else -20.0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("audio_novo")
    ap.add_argument("--de", type=float, required=True)
    ap.add_argument("--ate", type=float, required=True)
    ap.add_argument("--saida", required=True)
    a = ap.parse_args()
    velho = a.ate - a.de
    novo = duracao(a.audio_novo) + 0.1
    ganho = volume_medio(a.video, a.de, velho) - volume_medio(a.audio_novo)
    sr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=sample_rate",
                         "-of", "csv=p=0", a.video], capture_output=True, text=True).stdout.strip() or "48000"
    fc = (f"[0:v]trim=0:{a.de},setpts=PTS-STARTPTS[v0];"
          f"[0:v]trim={a.de}:{a.ate},setpts=(PTS-STARTPTS)*{novo / velho:.5f}[v1];"
          f"[0:v]trim={a.ate},setpts=PTS-STARTPTS[v2];[v0][v1][v2]concat=n=3:v=1:a=0[v];"
          f"[0:a]atrim=0:{a.de},asetpts=PTS-STARTPTS,afade=t=out:st={max(a.de - 0.05, 0):.3f}:d=0.05[a0];"
          f"[1:a]aresample={sr},volume={ganho:.1f}dB,apad=whole_dur={novo:.3f}[a1];"
          f"[0:a]atrim={a.ate},asetpts=PTS-STARTPTS,afade=t=in:d=0.05[a2];[a0][a1][a2]concat=n=3:v=0:a=1[a]")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.video, "-i", a.audio_novo, "-filter_complex", fc,
                    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-b:a", "192k",
                    a.saida], check=True)
    print(f"ok: {a.saida} · trecho {velho:.2f}s -> {novo:.2f}s · desloque os segmentos depois de {a.ate}s em +{novo - velho:.2f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
