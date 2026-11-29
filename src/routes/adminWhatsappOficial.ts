// v3.202.0 — Histórico do WhatsApp OFICIAL (mensagens que a ZAYRA enviou pela ponte do CRM + respostas).
// GET /api/admin/whatsapp-oficial?desde=ISO&telefone=&limite= — só admin/owner. Responder é no CRM.
import { Router, type Request, type Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { mensagensDaPonte, ponteAtiva } from '../integrations/whatsappOficial';

const router = Router();
router.use(requireAuth, requireRole('admin', 'owner'));

router.get('/whatsapp-oficial', async (req: Request, res: Response) => {
  try {
    const desdeQ = String(req.query.desde ?? '').trim();
    const desde = /^\d{4}-\d{2}-\d{2}/.test(desdeQ) ? desdeQ : new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const telefone = String(req.query.telefone ?? '').replace(/\D/g, '').slice(0, 13) || undefined;
    const limite = Math.min(2000, Math.max(1, Number(req.query.limite) || 500));
    const mensagens = await mensagensDaPonte({ desde, telefone, limite });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ativa: ponteAtiva(), desde, mensagens });
  } catch (e) {
    const msg = (e as Error).message;
    res.status(/não configurado/.test(msg) ? 503 : 502).json({ ok: false, ativa: ponteAtiva(), erro: msg });
  }
});

export default router;
