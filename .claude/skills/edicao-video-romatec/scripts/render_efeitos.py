# Aplica os 21 efeitos (efeitos_fx.py) num vídeo vertical com uma pessoa/mascote em destaque.
# Uso:
#   python3 render_efeitos.py --src entrada.mp4 --saida saida.mp4            # todos, 2,8 s cada
#   python3 render_efeitos.py --src entrada.mp4 --saida s.mp4 --efeitos 01,05,20 --seg 3.5
#   python3 render_efeitos.py --src entrada.mp4 --folha folha.jpg            # só a folha de conferência
#   --sem-chip  tira o selo "NN/21 Nome" do topo  ·  --nota ""  tira a nota de IA do rodapé
# Requer: pip install mediapipe opencv-python-headless pillow numpy ; apt-get install libegl1 libgles2 ffmpeg
# Imagens de apoio: EFEITOS_ASSETS=/pasta (padrão: client/public/bom-jardims do CRM).
import sys, subprocess, os, warnings, argparse, urllib.request
warnings.filterwarnings('ignore'); os.environ['GLOG_minloglevel'] = '3'
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
import efeitos_fx as fx
from efeitos_fx import W, H, fnt, F_B, F_MONOB, F_MED, DOURADO, BRANCO

MODELO_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'
MODELO = os.path.expanduser('~/.cache/romatec/selfie.tflite')

def modelo():
    if not os.path.exists(MODELO):
        os.makedirs(os.path.dirname(MODELO), exist_ok=True)
        print('baixando modelo de recorte...', flush=True)
        urllib.request.urlretrieve(MODELO_URL, MODELO)
    return MODELO

def criar_segmentador():
    import mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=modelo()),
        running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True))
    def mascara(fr, i, fps):
        r = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(fr)), int(i * 1000 / fps))
        m = np.squeeze(np.array(r.confidence_masks[0].numpy_view()))
        m = np.clip((m - .45) / .25, 0, 1)
        return Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.5))
    return mascara

def finalizar(img, pos, total, nome, t, chip, nota_img):
    o = img.convert('RGBA')
    if chip:
        f1 = fnt(F_MONOB, 20); f2 = fnt(F_B, 26); a = f'{pos:02d}/{total}'
        wa = f1.getlength(a); wb = f2.getlength(nome)
        ch = Image.new('RGBA', (int(wa + wb + 64), 52), (0, 0, 0, 0)); d = ImageDraw.Draw(ch)
        d.rounded_rectangle((0, 0, ch.width - 1, 51), radius=26, fill=(10, 18, 14, 215), outline=DOURADO, width=2)
        d.text((20, 26), a, font=f1, fill=DOURADO, anchor='lm'); d.text((wa + 40, 26), nome, font=f2, fill=BRANCO, anchor='lm')
        q = fx.eo(min(1, t * 6)); fx.cola(o, ch, W / 2, 46 - 60 * (1 - q), q, centro=True)
    if nota_img is not None:
        o.alpha_composite(nota_img, (16, H - 34))
    return o.convert('RGB')

def quadros(src, fps):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-vf',
                          f'fps={fps},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}',
                          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(W * H * 3)
        if len(b) < W * H * 3: break
        yield Image.frombytes('RGB', (W, H), b)
    p.kill()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src'); ap.add_argument('--saida'); ap.add_argument('--folha')
    ap.add_argument('--efeitos', default='todos', help='lista de números (01,05,+,20) ou "todos"')
    ap.add_argument('--seg', type=float, default=2.8); ap.add_argument('--fps', type=int, default=24)
    ap.add_argument('--sem-chip', action='store_true')
    ap.add_argument('--nota', default='Mascote: imagem gerada por IA')
    ap.add_argument('--listar', action='store_true')
    a = ap.parse_args()
    if a.listar:
        for num, nome, _ in fx.EFEITOS: print(num, nome)
        return
    lista = fx.EFEITOS if a.efeitos == 'todos' else [e for n in a.efeitos.split(',') for e in fx.EFEITOS if e[0] == n.strip()]
    if not lista: sys.exit('nenhum efeito encontrado — use --listar')
    if not a.src or not (a.saida or a.folha): sys.exit('informe --src e --saida ou --folha')
    seg = int(a.seg * a.fps); total = seg * len(lista); stores = [dict() for _ in lista]
    nota = fx.texto_img(a.nota, fnt(F_MED, 18), (235, 240, 236, 200)) if a.nota else None
    mascara = criar_segmentador()
    if a.folha:
        cols = min(7, len(lista)); linhas = -(-len(lista) // cols)
        folha = Image.new('RGB', (cols * 240, linhas * 427)); alvo = {k * seg + int(seg * .62): k for k in range(len(lista))}
    else:
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(a.fps),
                                '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', a.saida], stdin=subprocess.PIPE)
    n = 0
    for i, fr in enumerate(quadros(a.src, a.fps)):
        if i >= total: break
        n = i + 1; k = i // seg; t = (i % seg) / (seg - 1)
        if a.folha and i not in alvo:
            mascara(fr, i, a.fps); continue
        ctx = {'frame': fr, 'mask': mascara(fr, i, a.fps), 'i': i, 'store': stores[k]}
        num, nome, fn = lista[k]
        img = finalizar(fn(ctx, t), k + 1, len(lista), nome, t, not a.sem_chip, nota)
        if a.folha:
            folha.paste(img.resize((240, 427)), ((k % cols) * 240, (k // cols) * 427)); print('ok', nome, flush=True)
        else:
            enc.stdin.write(img.tobytes())
            if i % 48 == 0: print(f'{i}/{total}', flush=True)
    if a.folha: folha.save(a.folha, quality=85)
    else: enc.stdin.close(); enc.wait()
    if n < total: print(f'aviso: o vídeo de entrada acabou no quadro {n} de {total} — use um vídeo mais longo ou menos efeitos/--seg menor')

if __name__ == '__main__':
    main()
