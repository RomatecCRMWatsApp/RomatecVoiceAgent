#!/usr/bin/env python3
"""Transcreve a fala de um vídeo/áudio com tempo de cada palavra (faster-whisper, CPU).

Uso:
  python3 transcrever.py video.mp4            # uma linha por frase: palavra@segundo
  python3 transcrever.py video.mp4 --frases   # só as frases com início-fim

Serve para: planejar cortes pelos tempos reais, achar onde cada valor é falado e
conferir, no vídeo FINAL, se todos os números falados batem com os aprovados.
Atenção: o modelo "small" erra palavras parecidas ("sem juros" -> "100 juros",
"terreno" -> "derrento"); confira números e nomes, não a grafia.
Instalar se faltar: pip install faster-whisper numpy
"""
import argparse
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel


def audio_16k(caminho: str) -> np.ndarray:
    # Decodifica com o ffmpeg (o leitor interno do faster-whisper falha em alguns MP4)
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", caminho, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
        capture_output=True, check=True,
    ).stdout
    return np.frombuffer(raw, np.float32)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("arquivo")
    ap.add_argument("--frases", action="store_true", help="só frases (sem tempo por palavra)")
    ap.add_argument("--modelo", default="small")
    a = ap.parse_args()
    m = WhisperModel(a.modelo, device="cpu", compute_type="int8")
    segs, _ = m.transcribe(audio_16k(a.arquivo), language="pt", word_timestamps=not a.frases, vad_filter=a.frases)
    for s in segs:
        if a.frases:
            print(f"[{s.start:6.2f}-{s.end:6.2f}] {s.text.strip()}")
        else:
            print(" ".join(f"{w.word.strip()}@{w.start:.1f}" for w in s.words))
    return 0


if __name__ == "__main__":
    sys.exit(main())
