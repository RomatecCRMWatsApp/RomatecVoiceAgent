// v3.202.0 — Histórico do WhatsApp OFICIAL (mensagens que a ZAYRA enviou pela ponte do CRM + respostas).
// GET /api/admin/whatsapp-oficial?desde=ISO&telefone=&limite= — só admin/owner. Responder é no CRM.
import { Router, type Request, type Response, type NextFunction } from 'express';
import { requireAuth } from '../middleware/auth';
import { mensagensDaPonte, ponteAtiva } from '../integrations/whatsappOficial';

const router = Router();
// v3.202.3: admin/owner do ZAYRA OU perfil ADMIN da Equipe do PA (login do módulo PA)
export async function podeVerWhatsappOficial(user: { sub?: string; role?: string } | undefined): Promise<boolean> {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'owner') return true;
  if (!user.sub) return false;
  const { acessoPa } = await import('../services/pa/paEquipe');
  return (await acessoPa(String(user.sub))).perfil === 'ADMIN';
}
router.use(requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (await podeVerWhatsappOficial((req as Request & { user?: { sub?: string; role?: string } }).user)) { next(); return; }
    res.status(403).json({ ok: false, erro: 'Só administrador (ZAYRA ou ADMIN da Equipe do PA) vê o WhatsApp oficial.' });
  } catch (e) { next(e); }
});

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
