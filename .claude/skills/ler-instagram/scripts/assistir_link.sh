#!/usr/bin/env bash
# Assiste um link do Instagram (reel/post) ou vídeo local: baixa, tira quadros e transcreve a fala.
# Uso: bash assistir_link.sh "<link-ou-arquivo>" [pasta-de-saida]
# Saída: video.mp4, quadros/q_*.jpg (1 a cada ~6 s, até 16), folha.jpg (todos numa imagem só) e fala.txt
set -euo pipefail
LINK="$1"; OUT="${2:-./assistir-$(date +%H%M%S)}"; AQUI="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/quadros"
if [ -f "$LINK" ]; then cp "$LINK" "$OUT/video.mp4"
else
  # Tira o rastreio do link (?igsh=, ?jplx=...) e baixa
  URL="${LINK%%\?*}"
  yt-dlp -q --no-warnings -f "mp4/best" -o "$OUT/video.%(ext)s" "$URL"
  [ -f "$OUT/video.mp4" ] || ffmpeg -v error -y -i "$(ls "$OUT"/video.* | head -1)" "$OUT/video.mp4"
  yt-dlp -q --no-warnings --skip-download --print "%(uploader)s | %(title)s | %(duration)ss" "$URL" > "$OUT/info.txt" 2>/dev/null || true
fi
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/video.mp4")
N=$(python3 -c "print(max(4,min(16,int(float('$DUR')/6)+1)))")
for i in $(seq 0 $((N-1))); do
  T=$(python3 -c "print(round(float('$DUR')*($i+0.5)/$N,2))")
  ffmpeg -v error -y -ss "$T" -i "$OUT/video.mp4" -frames:v 1 -vf scale=360:-2 "$OUT/quadros/q_$(printf %02d $i)_${T}s.jpg"
done
python3 - "$OUT" <<'PY'
import sys, glob
from PIL import Image
o=sys.argv[1]; fs=sorted(glob.glob(o+'/quadros/*.jpg'))
ims=[Image.open(f) for f in fs]; w,h=ims[0].size; c=8 if len(ims)>8 else len(ims); r=(len(ims)+c-1)//c
W=Image.new('RGB',(w*c,h*r),'black')
for i,im in enumerate(ims): W.paste(im,((i%c)*w,(i//c)*h))
W.thumbnail((2000,2000)); W.save(o+'/folha.jpg',quality=82)
PY
python3 "$AQUI/transcrever.py" "$OUT/video.mp4" --frases > "$OUT/fala.txt" 2>/dev/null || echo "(sem fala ou transcrição falhou)" > "$OUT/fala.txt"
echo "OK: $OUT  (duração ${DUR}s, $N quadros)"; cat "$OUT/info.txt" 2>/dev/null || true
