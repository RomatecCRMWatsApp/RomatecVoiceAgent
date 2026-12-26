// v3.243.0 — Termos com link aberto: API do escritório (/api/termos-abertos, login + admin/owner) e
// rotas públicas (/t/:slug — formulário do link; /termo/:token — leitura e assinatura com código).
// As públicas ficam FORA do /api (o apiAuthGate fecha o /api inteiro por omissão).
import express, { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { TermosAbertosService, TermoErro, ipDaRequisicao } from './service';

export interface TermosAbertosRouterOpts {
  service: TermosAbertosService;
  protegerApi: RequestHandler[];
  /** Pasta com termo-aberto.html e termo-assinar.html (padrão: dist/public ao lado do server). */
  pastaPublica?: string;
  /** Testes: desliga o rate limit por IP. */
  semLimite?: boolean;
}

type Handler = (req: Request, res: Response) => Promise<unknown>;

function responderErro(res: Response, e: unknown) {
  if (e instanceof TermoErro) { res.status(e.status).json({ ok: false, codigo: e.codigo, mensagem: e.message }); return; }
  console.error('[termos-abertos] falha:', (e as Error)?.message);
  res.status(500).json({ ok: false, codigo: 'ERRO', mensagem: 'Não foi possível concluir. Tente de novo em instantes.' });
}
const wrap = (fn: Handler) => (req: Request, res: Response, _next: NextFunction) => { fn(req, res).catch(e => responderErro(res, e)); };

const SEM_CACHE = { 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex, nofollow' };

function enviarPdf(res: Response, r: { buf: Buffer; nome: string } | null) {
  if (!r) { res.status(404).json({ ok: false, codigo: 'ARQUIVO', mensagem: 'Documento não encontrado' }); return; }
  res.set(SEM_CACHE);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${r.nome.replace(/"/g, '')}"`);
  res.end(r.buf);
}

const ipDe = (req: Request) => ipDaRequisicao(req.headers['x-forwarded-for'], req.socket?.remoteAddress ?? null);
const autorDe = (req: Request) => { const sub = (req as Request & { user?: { sub?: string | number } }).user?.sub; return sub == null ? null : String(sub); };

export function createTermosAbertosRouter(o: TermosAbertosRouterOpts): { api: Router; formulario: Router; assinatura: Router } {
  const s = o.service;
  const pasta = o.pastaPublica ?? path.join(__dirname, '..', '..', 'public');
  const json = express.json({ limit: '50kb' });
  const limite = (max: number, janelaMs: number): RequestHandler => (o.semLimite
    ? (_req, _res, next) => next()
    : rateLimit({ windowMs: janelaMs, max, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => ipDe(req), message: { ok: false, codigo: 'LIMITE', mensagem: 'Muitas tentativas. Aguarde alguns minutos.' } }));

  /* ───────────── API do escritório ───────────── */
  const api = Router();
  api.use(...o.protegerApi, json);
  const corpoModelo = (b: Record<string, unknown>) => ({
    titulo: String(b.titulo ?? ''), texto: String(b.texto ?? ''), papel: b.papel == null ? undefined : String(b.papel),
    pontos: Array.isArray(b.pontos) ? b.pontos.map(String) : typeof b.pontos === 'string' ? b.pontos.split('\n') : [],
    ativo: b.ativo === undefined ? undefined : !!b.ativo,
  });
  api.get('/modelos', wrap(async (_req, res) => { res.set(SEM_CACHE).json(await s.listarModelos()); }));
  api.post('/modelos', wrap(async (req, res) => { res.json(await s.criarModelo(corpoModelo(req.body ?? {}), autorDe(req))); }));
  api.put('/modelos/:id', wrap(async (req, res) => { res.json(await s.atualizarModelo(Number(req.params.id) || 0, corpoModelo(req.body ?? {}))); }));
  api.post('/modelos/:id/ativo', wrap(async (req, res) => { res.json(await s.ativarModelo(Number(req.params.id) || 0, !!req.body?.ativo)); }));
  api.get('/modelos/:id/assinaturas', wrap(async (req, res) => { res.set(SEM_CACHE).json(await s.assinaturasDoModelo(Number(req.params.id) || 0)); }));
  api.get('/assinaturas/:id/pdf', wrap(async (req, res) => { enviarPdf(res, await s.pdfDaAssinatura(Number(req.params.id) || 0)); }));

  /* ───────────── /t/:slug — formulário do link aberto ───────────── */
  const formulario = Router();
  formulario.get('/:slug', (req, res, next) => {
    if (!/^[a-f0-9]{12}$/.test(String(req.params.slug))) return next();
    res.set(SEM_CACHE).sendFile(path.join(pasta, 'termo-aberto.html'));
  });
  formulario.get('/:slug/dados', wrap(async (req, res) => { res.set(SEM_CACHE).json(await s.modeloPublico(String(req.params.slug))); }));
  formulario.post('/:slug/iniciar', limite(20, 15 * 60_000), json, wrap(async (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    // campo-isca: pessoas não veem, robôs preenchem
    if (String(b.site ?? '').trim()) throw new TermoErro(400, 'Não foi possível continuar', 'ISCA');
    res.json(await s.iniciar(String(req.params.slug), { nome: b.nome, cpf: b.cpf, telefone: b.telefone, email: b.email }, ipDe(req)));
  }));

  /* ───────────── /termo/:token — leitura e assinatura ───────────── */
  const assinatura = Router();
  assinatura.get('/:token', (req, res, next) => {
    if (!/^[a-f0-9]{32}$/.test(String(req.params.token))) return next();
    res.set(SEM_CACHE).sendFile(path.join(pasta, 'termo-assinar.html'));
  });
  assinatura.get('/:token/dados', wrap(async (req, res) => { res.set(SEM_CACHE).json(await s.paginaPublica(String(req.params.token))); }));
  assinatura.get('/:token/documento.pdf', wrap(async (req, res) => { enviarPdf(res, await s.pdfPublico(String(req.params.token))); }));
  assinatura.post('/:token/codigo', limite(10, 15 * 60_000), json, wrap(async (req, res) => { res.json(await s.enviarCodigo(String(req.params.token))); }));
  assinatura.post('/:token/assinar', limite(20, 15 * 60_000), json, wrap(async (req, res) => {
    res.json(await s.assinar(String(req.params.token), req.body?.codigo, { aceite: req.body?.aceite === true, ip: ipDe(req), ua: String(req.headers['user-agent'] ?? '') }));
  }));

  return { api, formulario, assinatura };
}
