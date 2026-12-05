// src/routes/romatecMap.ts
// v3.213.0 — API do app RomatecMap (Android, associado): login por CPF + código de 6 dígitos no WhatsApp
// cadastrado e o mapa do próprio lote (contorno, marcos, vizinhos). Sem dados financeiros nesta versão.
// O app roda em https://localhost (Capacitor) → CORS liberado só para as origens do app.
import { Router, type Request, type Response, type NextFunction } from 'express';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { pool, one, registrarEvento } from '../services/pa/paDb';
import { PaErro } from '../services/pa/erros';
import { soDigitos, formatarCpf } from '../services/pa/validadores';

const router = Router();

const ORIGENS_APP = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost']);
router.use((req: Request, res: Response, next: NextFunction) => {
  const o = String(req.headers.origin ?? '');
  if (ORIGENS_APP.has(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// ─── token do app (HMAC, 365 dias) ────────────────────────────────────────
const segredo = () => process.env.JWT_SECRET || process.env.PA_PESQUISA_SEGREDO || 'romatec-map';
const assinar = (base: string) => createHmac('sha256', segredo()).update(`romatecmap|${base}`).digest('base64url').slice(0, 32);
export function gerarTokenApp(associadoId: number, agoraMs = Date.now(), dias = 365): string {
  const base = `${associadoId}.${Math.floor(agoraMs / 1000) + dias * 86400}`;
  return `${base}.${assinar(base)}`;
}
export function lerTokenApp(token: string, agoraMs = Date.now()): number {
  const m = /^(\d{1,9})\.(\d{9,11})\.([\w-]{32})$/.exec(String(token ?? ''));
  if (!m) throw new PaErro('NAO_AUTENTICADO', 'Entre de novo com o seu CPF', 401);
  const esperado = assinar(`${m[1]}.${m[2]}`);
  if (!timingSafeEqual(Buffer.from(esperado), Buffer.from(m[3]))) throw new PaErro('NAO_AUTENTICADO', 'Entre de novo com o seu CPF', 401);
  if (Number(m[2]) * 1000 < agoraMs) throw new PaErro('NAO_AUTENTICADO', 'Seu acesso venceu — entre de novo com o CPF', 401);
  return Number(m[1]);
}

// ─── códigos de acesso (memória, 10 min, 5 tentativas) ────────────────────
interface Codigo { codigo: string; aid: number; ate: number; tentativas: number }
const codigos = new Map<string, Codigo>();
const pedidos = new Map<string, number[]>(); // por CPF e por IP: no máximo 3 pedidos a cada 15 min
const DEZ_MIN = 10 * 60_000; const QUINZE_MIN = 15 * 60_000;
export function podePedir(chave: string, agora = Date.now()): boolean {
  const l = (pedidos.get(chave) ?? []).filter((t) => agora - t < QUINZE_MIN);
  if (l.length >= 3) { pedidos.set(chave, l); return false; }
  l.push(agora); pedidos.set(chave, l); return true;
}
export function guardarCodigo(cpf: string, aid: number, agora = Date.now()): string {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  codigos.set(cpf, { codigo, aid, ate: agora + DEZ_MIN, tentativas: 0 });
  return codigo;
}
export function conferirCodigo(cpf: string, codigo: string, agora = Date.now()): number {
  const c = codigos.get(cpf);
  if (!c || c.ate < agora) { codigos.delete(cpf); throw new PaErro('CODIGO_VENCIDO', 'Código vencido — peça um novo', 400); }
  c.tentativas++;
  const ok = c.codigo.length === codigo.length && timingSafeEqual(Buffer.from(c.codigo), Buffer.from(codigo));
  if (!ok) {
    if (c.tentativas >= 5) { codigos.delete(cpf); throw new PaErro('MUITAS_TENTATIVAS', 'Muitas tentativas — peça um código novo', 429); }
    throw new PaErro('CODIGO_ERRADO', 'Código não confere', 400);
  }
  codigos.delete(cpf);
  return c.aid;
}
export function mensagemCodigo(nome: string, codigo: string): string {
  const p = String(nome).trim().split(/\s+/)[0] ?? '';
  const pn = p ? p.charAt(0) + p.slice(1).toLowerCase() : '';
  return `🔐 ${pn ? pn + ', seu' : 'Seu'} código do app *RomatecMap*: *${codigo}*\n\nVale por 10 minutos. Não passe para ninguém — a Romatec nunca pede esse código.\n\n_Romatec Consultoria Total_`;
}
export const mascararFone = (n: string) => { const d = soDigitos(n); return d.length >= 4 ? `final ${d.slice(-4, -2)}-${d.slice(-2)}` : ''; };

// ─── helpers de rota ──────────────────────────────────────────────────────
const ip = (req: Request) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
function h(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try { res.json(await fn(req)); } catch (e) {
      if (e instanceof PaErro) { res.status(e.http).json({ erro: e.message, codigo: e.codigo }); return; }
      console.error('[romatecmap]', e);
      res.status(500).json({ erro: 'Erro no servidor — tente de novo' });
    }
  };
}
function aidDoPedido(req: Request): number {
  const a = String(req.headers.authorization ?? '');
  return lerTokenApp(a.startsWith('Bearer ') ? a.slice(7).trim() : '');
}
async function associadoAtivo(aid: number) {
  const a = await one(pool, `SELECT a.id, a.projeto_id, a.nome, a.numero, a.parcela, a.denominacao_terra, a.whatsapp_numero, a.whatsapp_status, a.ativo, p.nome AS projeto
    FROM pa_associados a JOIN pa_projetos p ON p.id = a.projeto_id WHERE a.id = ?`, [aid]);
  if (!a || Number(a.ativo) !== 1) throw new PaErro('NAO_AUTENTICADO', 'Cadastro não encontrado — fale com a Romatec: (99) 99181-1246', 401);
  return a;
}

router.post('/codigo', h(async (req) => {
  const cpfDig = soDigitos(req.body?.cpf);
  if (cpfDig.length !== 11) throw new PaErro('CAMPO_INVALIDO', 'Digite os 11 números do CPF', 400);
  if (!podePedir('ip:' + ip(req)) || !podePedir('cpf:' + cpfDig)) throw new PaErro('MUITOS_PEDIDOS', 'Muitos pedidos de código — aguarde 15 minutos', 429);
  const a = await one(pool, `SELECT id, nome, whatsapp_numero, whatsapp_status FROM pa_associados WHERE ativo = 1 AND (cpf = ? OR REPLACE(REPLACE(cpf,'.',''),'-','') = ?) ORDER BY id DESC LIMIT 1`, [formatarCpf(cpfDig), cpfDig]);
  if (!a) throw new PaErro('CPF_NAO_ENCONTRADO', 'CPF não encontrado entre os associados — fale com a Romatec: (99) 99181-1246', 404);
  const fone = String(a.whatsapp_numero ?? '');
  if (a.whatsapp_status !== 'VALIDO' || soDigitos(fone).length < 10) throw new PaErro('SEM_WHATSAPP', 'Seu cadastro está sem WhatsApp — fale com a Romatec para atualizar: (99) 99181-1246', 409);
  const codigo = guardarCodigo(cpfDig, Number(a.id));
  const wa = await import('../services/pa/paWhatsapp');
  await wa.enviarWhatsAppNumero(fone, mensagemCodigo(String(a.nome), codigo));
  return { ok: true, destino: mascararFone(fone) };
}));

router.post('/entrar', h(async (req) => {
  const cpfDig = soDigitos(req.body?.cpf);
  const codigo = soDigitos(req.body?.codigo);
  if (cpfDig.length !== 11 || codigo.length !== 6) throw new PaErro('CAMPO_INVALIDO', 'Digite o CPF e o código de 6 números', 400);
  const aid = conferirCodigo(cpfDig, codigo);
  const a = await associadoAtivo(aid);
  await registrarEvento(pool, { projeto_id: Number(a.projeto_id), associado_id: aid, usuario: 'app:romatecmap', tipo: 'APP_ROMATECMAP_LOGIN', dados: {} }).catch(() => undefined);
  return { token: gerarTokenApp(aid), nome: String(a.nome) };
}));

router.get('/meu-lote', h(async (req) => {
  const a = await associadoAtivo(aidDoPedido(req));
  const lote = a.parcela ? String(a.parcela).padStart(2, '0') : null;
  const base = { nome: String(a.nome), numero: String(a.numero), projeto: String(a.projeto), chacara: (a.denominacao_terra as string) ?? null, lote };
  if (!lote) return { ...base, geometria: null, aviso: 'Seu lote ainda não está no mapa — fale com a Romatec.' };
  const { associadosBloqueados } = await import('../services/pa/paBloqueioFinanceiro');
  if ((await associadosBloqueados(Number(a.projeto_id))).has(Number(a.id))) throw new PaErro('LOTE_BLOQUEADO', 'Este lote está bloqueado — fale com a Romatec: (99) 99181-1246', 403);
  const { geometriaLote } = await import('../services/pa/paKmlLote');
  const g = await geometriaLote(Number(a.projeto_id), lote).catch((e) => { if (e instanceof PaErro && e.http === 404) return null; throw e; });
  return { ...base, geometria: g, aviso: g ? null : 'Seu lote ainda não está no mapa — fale com a Romatec.', atualizado_em: new Date().toISOString() };
}));

export default router;
