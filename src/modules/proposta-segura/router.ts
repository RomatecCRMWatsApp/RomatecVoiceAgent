// v3.204.0 — Proposta Segura: API interna (/api/propostas-seguras, admin/owner) e rotas públicas do cliente (/p).
import express, { type Request, type Response, type NextFunction, type RequestHandler, Router } from 'express';
import multer from 'multer';
import type { Pool } from 'mysql2/promise';
import { PropostaSeguraService, PropostaErro, type LinkRow } from './service';
import { paginaComMarca } from './render';
import { paginaIndisponivel, paginaViewer } from './viewer';

export interface PropostaSeguraOpts {
  pool: Pool;
  baseUrl: () => string;              // ex.: https://app.romatecavalieimob.com.br
  protegerApi: RequestHandler[];      // requireAuth + papel
  whatsapp?: string;                  // número do botão "solicitar reabertura"
  enviarWhatsApp?: (telefone: string, texto: string) => Promise<unknown>;
  service?: PropostaSeguraService;    // testes
}

const SEG_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
const fmt = (d: Date) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short' });

/** Mensagem pronta para o WhatsApp do cliente (pura — testável). */
export function mensagemProposta(nome: string, codigo: string, url: string, expiraEm: Date): string {
  const primeiro = String(nome || '').trim().split(/\s+/)[0] || '';
  return `Olá${primeiro ? ', ' + primeiro : ''}! Segue a proposta *${codigo}* da Romatec Consultoria Total para sua análise:\n${url}\n\nO link fica disponível até ${fmt(expiraEm)}. Qualquer dúvida, estou à disposição.`;
}

export function createPropostaSeguraRouter(o: PropostaSeguraOpts): { api: Router; publico: Router; service: PropostaSeguraService } {
  const service = o.service ?? new PropostaSeguraService(o.pool);
  const wa = o.whatsapp ?? '5599991811246';
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 40 * 1024 * 1024, files: 1 },
    fileFilter: (_req, f, cb) => cb(null, f.mimetype === 'application/pdf' || /\.pdf$/i.test(f.originalname)),
  });

  /* ------------------------- API interna (autenticada) ------------------------- */
  const api = Router();
  api.use(...o.protegerApi, express.json({ limit: '100kb' }));

  // POST /links (multipart: arquivo=PDF, codigo, titulo, clienteNome, clienteDoc, clienteFone, validadeHoras, maxAberturas, enviarWhatsApp)
  api.post('/links', upload.single('arquivo'), wrap(async (req, res) => {
    if (!req.file) throw new PropostaErro(400, "Envie o PDF da proposta no campo 'arquivo'.");
    const b = req.body as Record<string, string>;
    const r = await service.criar({
      pdf: req.file.buffer,
      codigo: b.codigo, titulo: b.titulo, clienteNome: b.clienteNome,
      clienteDoc: b.clienteDoc || null, clienteFone: b.clienteFone || null,
      validadeHoras: Number(b.validadeHoras || 72),
      maxAberturas: b.maxAberturas ? Number(b.maxAberturas) : null,
      criadoPor: (req as Request & { user?: { name?: string; nome?: string; email?: string } }).user?.name ?? (req as Request & { user?: { email?: string } }).user?.email ?? null,
    });
    const url = `${o.baseUrl().replace(/\/$/, '')}/p/${r.token}`;
    const mensagemWhatsApp = mensagemProposta(b.clienteNome, b.codigo, url, r.expiraEm);
    let whatsapp: { enviado: boolean; erro?: string } | null = null;
    const fone = String(b.clienteFone || '').replace(/\D/g, '');
    if (b.enviarWhatsApp === '1' && o.enviarWhatsApp) {
      if (fone.length < 10) whatsapp = { enviado: false, erro: 'Telefone do cliente inválido' };
      else {
        try { await o.enviarWhatsApp(fone, mensagemWhatsApp); whatsapp = { enviado: true }; }
        catch (e) { whatsapp = { enviado: false, erro: (e as Error).message.slice(0, 200) }; }
      }
    }
    res.status(201).json({ id: r.id, url, expiraEm: r.expiraEm, paginas: r.paginas, mensagemWhatsApp, whatsapp });
  }));

  api.get('/links', wrap(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await service.listar(typeof req.query.codigo === 'string' && req.query.codigo ? req.query.codigo : undefined)); }));
  api.get('/links/:id/acessos', wrap(async (req, res) => { res.json(await service.acessos(Number(req.params.id))); }));
  api.post('/links/:id/revogar', wrap(async (req, res) => { await service.revogar(Number(req.params.id)); res.json({ ok: true }); }));
  api.post('/links/:id/prorrogar', wrap(async (req, res) => { res.json({ ok: true, expiraEm: await service.prorrogar(Number(req.params.id), Number(req.body?.horas)) }); }));

  /* ------------------------- Rotas públicas do cliente ------------------------- */
  const publico = Router();
  publico.use((_req, res, next) => { res.set(SEG_HEADERS); next(); });

  publico.get('/:token', wrap(async (req, res) => {
    const token = String(req.params.token);
    const link = await service.porToken(token);
    if (!link) return res.status(404).type('html').send(paginaIndisponivel('invalido', wa));
    const st = service.status(link);
    if (st !== 'ativo') return res.status(410).type('html').send(paginaIndisponivel(st, wa, link.codigo));
    try {
      const sessao = await service.abrir(link, req.ip ?? null, req.get('user-agent') ?? null);
      res.set('Content-Security-Policy', "default-src 'none'; img-src 'self' blob: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      res.type('html').send(paginaViewer(link, token, sessao, wa));
    } catch (e) {
      if (e instanceof PropostaErro) return res.status(410).type('html').send(paginaIndisponivel('esgotado', wa, link.codigo));
      throw e;
    }
  }));

  publico.get('/:token/pg/:n', wrap(async (req, res) => {
    const link = await service.porToken(String(req.params.token));
    const n = Number(req.params.n);
    const sessao = String(req.query.s ?? '');
    if (!link || !Number.isInteger(n) || n < 1 || n > link.total_paginas) return res.sendStatus(404);
    if (req.get('sec-fetch-dest') === 'document') return res.sendStatus(403); // bloqueia abrir a imagem direto na aba
    if (!(await service.validarSessao(link, sessao))) return res.sendStatus(410);
    const png = await service.pagina(link.id, n);
    if (!png) return res.sendStatus(410);
    const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
    const marcada = await paginaComMarca(png, [(link as LinkRow).cliente_nome.toUpperCase(), link.cliente_doc ?? link.codigo, agora, `sessão ${sessao.slice(0, 8)}`]);
    await service.marcarPagina(sessao, n);
    res.type('png').set('Content-Disposition', 'inline').send(marcada);
  }));

  publico.post('/:token/ping', wrap(async (req, res) => {
    const link = await service.porToken(String(req.params.token));
    const sessao = String(req.query.s ?? '');
    if (!link || !(await service.validarSessao(link, sessao))) return res.sendStatus(410);
    await service.marcarPagina(sessao, 0);
    res.sendStatus(204);
  }));

  /* ------------------------------ Erros ------------------------------ */
  const erro = (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof PropostaErro) return res.status(err.status).json({ erro: err.message });
    if (err instanceof multer.MulterError) return res.status(400).json({ erro: err.code === 'LIMIT_FILE_SIZE' ? 'PDF acima de 40 MB.' : `Upload inválido: ${err.message}` });
    console.error('[proposta-segura]', err);
    res.status(500).json({ erro: (err as Error)?.message?.startsWith('Falha ao renderizar') ? (err as Error).message : 'Erro interno ao processar a proposta.' });
  };
  api.use(erro);
  publico.use(erro);

  return { api, publico, service };
}
