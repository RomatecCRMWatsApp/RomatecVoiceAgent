// src/routes/paViaAssinadaPublica.ts
// v3.203.1 — Download público do dossiê ASSINADO (A1) pelo link que o associado recebe no WhatsApp: /pa/via/<token>.
// Token = projeto.lote.expiração.HMAC (60 dias) — sem login; só quem recebeu o link baixa.
import { Router, type Request, type Response } from 'express';
import { PaErro } from '../services/pa/erros';
import { lerTokenViaAssinada, viasAssinadas } from '../services/pa/paEntrega';

const router = Router();
const pagina = (t: string, m: string) => `<!doctype html><html lang="pt-br"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t} — Romatec</title>
<style>body{margin:0;font-family:Arial,sans-serif;background:#f4f1e8;color:#1C1C18;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}
.c{background:#fff;border-radius:12px;padding:24px;max-width:420px;border-top:5px solid #C9A84C;box-shadow:0 2px 8px rgba(0,0,0,.08)}h1{color:#0C3320;font-size:19px;margin:0 0 8px}</style></head>
<body><div class="c"><h1>${t}</h1><p>${m}</p><p style="color:#6A6656;font-size:13px">Romatec Consultoria Total · (99) 99181-1246</p></div></body></html>`;

router.get('/:token', async (req: Request, res: Response) => {
  try {
    const { projetoId, lote } = lerTokenViaAssinada(String(req.params.token).replace(/\.pdf$/i, ''));
    const { pdf, nome } = await viasAssinadas(projetoId, lote);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${nome.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.end(pdf);
  } catch (err) {
    if (err instanceof PaErro) { res.status(err.http).type('html').send(pagina(err.http === 410 ? 'Link expirado' : 'Documento não encontrado', err.message)); return; }
    console.error('[pa-via-publica] falha:', err);
    res.status(500).type('html').send(pagina('Não foi possível abrir o documento', 'Tente de novo em alguns minutos ou fale com a Romatec.'));
  }
});

export default router;
