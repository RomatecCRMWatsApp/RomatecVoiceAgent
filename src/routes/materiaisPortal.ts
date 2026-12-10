// src/routes/materiaisPortal.ts
// v3.219.0 — Portal de Materiais da Obra (fora do /api — login próprio): EMPREENDEDOR (dono da obra) autoriza
// e ASSINA cada retirada; VENDEDOR (loja) libera a venda e envia a nota assinada por quem retirou.
//   GET  /materiais                         → app (login + painel)
//   GET  /materiais/cadastro/:convite       → página de cadastro (link enviado pelo gestor)
//   GET  /materiais/v/:codigo               → verificação pública da autorização (sem dados pessoais)
//   /materiais/api/*                        → JSON (login por CPF + código no WhatsApp; Bearer HMAC)
import { Router, type Request, type Response } from 'express';
import express from 'express';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as repo from '../services/materiais/materiaisObraRepo';
import * as av from '../services/materiais/materiaisAvisos';
import * as push from '../services/materiais/materiaisPush';
import { lerNumero, lerArquivoDataUrl, RegraErro, ROTULO_STATUS, type StatusRequisicao } from '../services/materiais/materiaisRegras';
import { htmlAutorizacao, extrasAutorizacao, htmlQuantitativo, pdfDeHtml, type DadosAutorizacao, type DadosQuantitativoPdf } from '../services/materiais/materiaisPdf';
import { podePedir, guardarCodigo, conferirCodigo, mascararFone } from './romatecMap';

const router = Router();
router.use(express.json({ limit: '20mb' }));

// ── páginas ──────────────────────────────────────────────────────────────────
function pagina(nome: string) {
  return (_req: Request, res: Response) => {
    const f = [path.resolve(__dirname, '../public', nome), path.resolve(process.cwd(), 'dist/public', nome), path.resolve(process.cwd(), 'src/public', nome)].find((c) => existsSync(c));
    if (!f) { res.status(404).send('Página não encontrada'); return; }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(f);
  };
}
router.get('/', pagina('materiais-portal.html'));

// v3.225.0: prévia do link no WhatsApp (Open Graph) por tipo + parceiro, e app instalável (manifest + service worker).
const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
export function parceiroDoConvite(p: { tipo: string; loja_nome?: string | null; obras_nomes?: string[] }): 'central-madeiras' | 'dacity' | null {
  if (p.tipo === 'vendedor' && /madeira/i.test(p.loja_nome ?? '')) return 'central-madeiras';
  if (p.tipo === 'empreendedor' && (p.obras_nomes ?? []).some((o) => /vaz|city/i.test(o))) return 'dacity';
  return null;
}
export function metasCadastro(base: string, p: { tipo: string; loja_nome?: string | null; obras_nomes?: string[] } | null): string {
  const par = p ? parceiroDoConvite(p) : null;
  const img = !p ? 'og-generico' : par === 'central-madeiras' ? 'og-vendedor' : par === 'dacity' ? 'og-empreendedor' : 'og-generico';
  const titulo = !p ? 'Cadastro — Portal de Materiais da Obra · Romatec'
    : p.tipo === 'vendedor' ? `Seu acesso de gerente/vendedor${p.loja_nome ? ' · ' + p.loja_nome : ''} — Romatec`
    : 'Seu acesso de empreendedor — Gestão de Requisições de Obra · Romatec';
  const desc = !p ? 'Gestão de requisições de material da obra: o gestor pede, o empreendedor aprova e a loja libera.'
    : p.tipo === 'vendedor' ? 'Receba as autorizações assinadas, libere a venda e envie a nota. Cadastro em 4 passos, com aviso no celular.'
    : 'Aprove e assine as requisições de material da sua obra pelo celular. Cadastro em 4 passos, com aviso no celular.';
  const url = `${base}/materiais/og/${img}.jpg`;
  return [
    `<meta property="og:type" content="website">`, `<meta property="og:site_name" content="Romatec · Gestão de Obra">`,
    `<meta property="og:title" content="${escHtml(titulo)}">`, `<meta property="og:description" content="${escHtml(desc)}">`,
    `<meta property="og:image" content="${url}">`, `<meta property="og:image:secure_url" content="${url}">`,
    `<meta property="og:image:type" content="image/jpeg">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`, `<meta name="description" content="${escHtml(desc)}">`,
  ].join('\n');
}
const baseDe = (req: Request) => {
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol ?? 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0].trim();
  return host ? `${proto === 'http' && !/^localhost|^127\./.test(host) ? 'https' : proto}://${host}` : '';
};
const arquivoPublico = (nome: string) => [path.resolve(__dirname, '../public', nome), path.resolve(process.cwd(), 'dist/public', nome), path.resolve(process.cwd(), 'src/public', nome)].find((c) => existsSync(c));
router.get('/cadastro/:convite', async (req: Request, res: Response) => {
  const f = arquivoPublico('materiais-cadastro.html');
  if (!f) { res.status(404).send('Página não encontrada'); return; }
  let p: Awaited<ReturnType<typeof repo.participantePorConvite>> = null;
  try { p = await repo.participantePorConvite(String(req.params.convite)); } catch (e) { console.warn('[materiais] prévia do convite:', (e as Error).message); }
  const html = readFileSync(f, 'utf8').replace('<!--OG-->', metasCadastro(baseDe(req), p));
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(html);
});
// v3.226.0: passo a passo para mandar ao empreendedor / vendedor (com prévia no WhatsApp).
router.get('/guia/:tipo', (req: Request, res: Response) => {
  const tipo = req.params.tipo === 'vendedor' ? 'vendedor' : 'empreendedor';
  const f = arquivoPublico('materiais-guia.html');
  if (!f) { res.status(404).send('Página não encontrada'); return; }
  const base = baseDe(req);
  const img = `${base}/materiais/og/${tipo === 'vendedor' ? 'og-vendedor' : 'og-empreendedor'}.jpg`;
  const titulo = tipo === 'vendedor' ? 'Passo a passo do Gerente/Vendedor — Materiais da Obra · Romatec' : 'Passo a passo do Empreendedor — Materiais da Obra · Romatec';
  const desc = tipo === 'vendedor' ? 'Como liberar a venda e enviar a nota pelo celular, em 7 passos.' : 'Como aprovar e assinar as requisições de material pelo celular, em 7 passos.';
  const metas = [`<meta property="og:type" content="website">`, `<meta property="og:title" content="${escHtml(titulo)}">`, `<meta property="og:description" content="${escHtml(desc)}">`,
    `<meta property="og:image" content="${img}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`, `<meta name="twitter:card" content="summary_large_image">`].join('\n');
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(readFileSync(f, 'utf8').replace('<!--OG-->', metas));
});
router.get('/manifest.webmanifest', (_req, res) => {
  res.type('application/manifest+json').setHeader('Cache-Control', 'no-cache');
  res.send(JSON.stringify({
    name: 'Materiais da Obra — Romatec', short_name: 'Materiais Obra', description: 'Requisições de material: aprovação do empreendedor e liberação da loja.',
    id: '/materiais', start_url: '/materiais', scope: '/materiais', display: 'standalone', orientation: 'portrait', background_color: '#0C3320', theme_color: '#0C3320', lang: 'pt-BR',
    // v3.226.2: ícone novo (bússola Romatec + caixa); maskable com a arte na zona segura
    icons: [192, 512].flatMap((s) => [{ src: `/materiais/icone-${s}.png?v=2`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any' }, { src: `/materiais/icone-${s}-mask.png?v=2`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'maskable' }]),
  }));
});
router.get('/sw.js', (_req, res) => {
  const f = arquivoPublico('materiais/sw.js');
  if (!f) { res.status(404).end(); return; }
  res.setHeader('Service-Worker-Allowed', '/materiais');
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/javascript').sendFile(f);
});

// ── sessão do portal (HMAC, 30 dias) ─────────────────────────────────────────
const segredo = () => process.env.JWT_SECRET || 'romatec-materiais';
const assinar = (base: string) => createHmac('sha256', segredo()).update(`materiais|${base}`).digest('base64url').slice(0, 32);
export function gerarSessao(pid: number, agoraMs = Date.now(), dias = 30): string {
  const base = `${pid}.${Math.floor(agoraMs / 1000) + dias * 86400}`;
  return `${base}.${assinar(base)}`;
}
export function lerSessao(t: string, agoraMs = Date.now()): number {
  const m = /^(\d{1,9})\.(\d{9,11})\.([\w-]{32})$/.exec(String(t ?? ''));
  const ok = m && timingSafeEqual(Buffer.from(assinar(`${m[1]}.${m[2]}`)), Buffer.from(m[3])) && Number(m[2]) * 1000 >= agoraMs;
  if (!m || !ok) throw new RegraErro('NAO_AUTENTICADO', 'Entre de novo com o seu CPF.', 401);
  return Number(m[1]);
}

// v3.224.0: modo "Ver como" do gestor — chave própria (outro prefixo no HMAC), curta (2 h) e SÓ LEITURA.
// Serve para a Romatec ver exatamente a tela do empreendedor/vendedor; quem autoriza, assina e envia nota são eles.
const assinarVer = (base: string) => createHmac('sha256', segredo()).update(`materiais-ver|${base}`).digest('base64url').slice(0, 32);
export function gerarVisualizacao(pid: number, agoraMs = Date.now(), horas = 2): string {
  const base = `${pid}.${Math.floor(agoraMs / 1000) + horas * 3600}`;
  return `v.${base}.${assinarVer(base)}`;
}
export function lerVisualizacao(t: string, agoraMs = Date.now()): number | null {
  const m = /^v\.(\d{1,9})\.(\d{9,11})\.([\w-]{32})$/.exec(String(t ?? ''));
  if (!m) return null;
  const ok = timingSafeEqual(Buffer.from(assinarVer(`${m[1]}.${m[2]}`)), Buffer.from(m[3])) && Number(m[2]) * 1000 >= agoraMs;
  if (!ok) throw new RegraErro('NAO_AUTENTICADO', 'A visualização venceu — abra de novo pelo painel da Romatec.', 401);
  return Number(m[1]);
}
const bearer = (req: Request) => { const a = String(req.headers.authorization ?? ''); return a.startsWith('Bearer ') ? a.slice(7).trim() : ''; };
const emVisualizacao = (req: Request) => bearer(req).startsWith('v.');

// Na visualização nada é gravado: autorizar, recusar, liberar, nota e mensagem ficam com o próprio participante.
router.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && emVisualizacao(req)) {
    res.status(403).json({ erro: 'Modo visualização: você está vendo a tela dele. Só ele pode autorizar, liberar ou enviar a nota.', codigo: 'SO_VISUALIZACAO' });
    return;
  }
  next();
});

const ip = (req: Request) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim().slice(0, 64);
const soDig = (v: unknown) => String(v ?? '').replace(/\D/g, '');
function h(fn: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const r = await fn(req, res);
      if (r !== undefined && !res.headersSent) res.json(r);
    } catch (e) {
      const x = e as { status?: number; http?: number; message?: string; codigo?: string };
      const st = e instanceof RegraErro ? e.status : typeof x.http === 'number' ? x.http : 500;
      if (st >= 500) console.error('[materiais-portal]', e);
      if (!res.headersSent) res.status(st).json({ erro: st >= 500 ? 'Erro no servidor — tente de novo.' : x.message, codigo: x.codigo });
    }
  };
}
async function participante(req: Request): Promise<repo.Participante> {
  const t = bearer(req);
  const ver = lerVisualizacao(t);
  if (ver != null) {
    const pv = await repo.obterParticipante(ver);
    if (!pv) throw new RegraErro('NAO_AUTENTICADO', 'Participante não encontrado.', 401);
    return pv; // visualização vale mesmo antes da liberação (para conferir a tela que ele vai ver)
  }
  const pid = lerSessao(t);
  const p = await repo.obterParticipante(pid);
  if (!p || p.status !== 'ativo') throw new RegraErro('NAO_AUTENTICADO', 'Seu acesso não está ativo — fale com a Romatec.', 401);
  return p;
}
const id = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new RegraErro('ID', 'Identificador inválido.', 400); return n; };

/** O que cada um enxerga: empreendedor = obras dele; vendedor = da loja dele, a partir de autorizada. */
const STATUS_LOJA = ['aprovada', 'acatada', 'retirada', 'conferida'];
async function requisicaoVisivel(p: repo.Participante, reqId: number, opts: { eventos?: boolean; assinatura?: boolean } = {}) {
  const q = await repo.obterRequisicao({ id: reqId }, opts);
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  if (p.tipo === 'empreendedor') {
    if (q.finalidade === 'empresa') throw new RegraErro('SEM_ACESSO', 'Requisição interna da Romatec.', 403); // v3.227.0
    const minhas = await repo.obrasDoParticipante(p.id);
    if (!(await repo.obrasDaRequisicao(Number(q.id), Number(q.obra_id))).some((o) => minhas.includes(o))) throw new RegraErro('SEM_ACESSO', 'Requisição de outra obra.', 403);
  } else if (Number(q.loja_id) !== Number(p.loja_id) || !STATUS_LOJA.includes(String(q.status)) && !(q.status === 'cancelada' && q.aprovado_em)) {
    throw new RegraErro('SEM_ACESSO', 'Requisição de outra loja ou ainda não autorizada.', 403);
  }
  return q;
}
/** Tira dados que não são de cada um (IP, CPF completo, hash interno). */
function paraPortal(q: Record<string, unknown>) {
  const { aprovado_ip: _ip, aprovado_por_cpf: _cpf, ...resto } = q;
  const rets = (q.retirantes as Array<Record<string, unknown>> | undefined) ?? [];
  return { ...resto, status_txt: ROTULO_STATUS[q.status as StatusRequisicao] ?? q.status, retirantes: rets.map((r) => ({ ...r, cpf: `***.${String(r.cpf).slice(3, 6)}.${String(r.cpf).slice(6, 9)}-**` })) };
}

// ── API pública (sem login) ──────────────────────────────────────────────────
router.get('/api/parceiros', h(async () => ({ parceiros: await repo.listarParceiros(true) })));
router.get('/api/parceiros/:id/logo', h(async (req, res) => {
  const l = await repo.logoParceiro(id(req.params.id));
  if (!l) { res.status(404).end(); return; }
  res.setHeader('Content-Type', l.mime); res.setHeader('Cache-Control', 'public, max-age=86400'); res.end(l.buf);
}));

router.get('/api/cadastro/:convite', h(async (req) => {
  const p = await repo.participantePorConvite(String(req.params.convite));
  if (!p) throw new RegraErro('CONVITE', 'Link de cadastro inválido ou já usado. Peça um novo à Romatec.', 404);
  return { tipo: p.tipo, nome: p.nome, email: p.email, cargo: p.cargo, status: p.status, loja: p.loja_nome, obras: p.obras_nomes, parceiro: parceiroDoConvite(p), cpf_final: p.cpf.slice(-2), whatsapp_final: mascararFone(p.whatsapp) };
}));
router.post('/api/cadastro/:convite', h(async (req) => {
  const p = await repo.concluirCadastro(String(req.params.convite), req.body ?? {}, ip(req));
  await av.avisarGestor(`🆕 *Portal de Materiais*: ${p.nome} (${p.tipo}) completou o cadastro e aguarda você liberar o acesso.\n\n${av.linkPortal('').replace('/materiais', '/materiais-obra.html#pessoas')}`, '🆕 Cadastro aguardando liberação', `${p.nome} (${p.tipo}) — toque para liberar.`);
  return { ok: true, status: p.status };
}));

router.post('/api/codigo', h(async (req) => {
  const cpf = soDig(req.body?.cpf);
  if (cpf.length !== 11) throw new RegraErro('CPF', 'Digite os 11 números do CPF.', 400);
  if (!podePedir('mat-ip:' + ip(req)) || !podePedir('mat-cpf:' + cpf)) throw new RegraErro('MUITOS', 'Muitos pedidos de código — aguarde 15 minutos.', 429);
  const ps = await repo.ativosPorCpf(cpf);
  if (!ps.length) throw new RegraErro('SEM_ACESSO', 'CPF sem acesso liberado. Use o link de cadastro que a Romatec enviou ou fale com o gestor da obra.', 404);
  const codigo = guardarCodigo('mat:' + cpf, ps[0].id);
  const e = await av.enviar(ps[0].whatsapp, av.textoCodigo(ps[0].nome, codigo));
  if (!e.ok) throw new RegraErro('WHATSAPP', 'Não consegui mandar o código no seu WhatsApp — fale com a Romatec.', 502);
  return { ok: true, destino: mascararFone(ps[0].whatsapp) };
}));
router.post('/api/entrar', h(async (req) => {
  const cpf = soDig(req.body?.cpf); const codigo = soDig(req.body?.codigo);
  if (cpf.length !== 11 || codigo.length !== 6) throw new RegraErro('CAMPOS', 'Digite o CPF e o código de 6 números.', 400);
  conferirCodigo('mat:' + cpf, codigo);
  const ps = await repo.ativosPorCpf(cpf);
  if (!ps.length) throw new RegraErro('SEM_ACESSO', 'Acesso não está ativo.', 401);
  await Promise.all(ps.map((p) => repo.registrarAcesso(p.id)));
  const lojas = await repo.listarLojas();
  return { perfis: ps.map((p) => ({ token: gerarSessao(p.id), tipo: p.tipo, nome: p.nome, loja: lojas.find((l) => Number(l.id) === Number(p.loja_id))?.nome ?? null })) };
}));

// v3.226.1: assim que o empreendedor assina, cada retirante recebe no WhatsApp o PDF da autorização para apresentar na loja.
export async function enviarPdfRetirantes(reqId: number, autorizou: string, o: { autorizante?: { nome: string; whatsapp: string | null } } = {}): Promise<{ enviados: number; sem_fone: number }> {
  let enviados = 0, semFone = 0;
  try {
    const q = await repo.obterRequisicao({ id: reqId }, { assinatura: true, eventos: true });
    if (!q || !q.aprovado_em) return { enviados, sem_fone: semFone };
    const pdf = await pdfDeHtml(htmlAutorizacao(q as unknown as DadosAutorizacao, await extrasAutorizacao(String(q.codigo_validacao))));
    const b64 = pdf.toString('base64'); const nome = `Autorizacao_${q.numero}.pdf`;
    for (const r of q.retirantes) {
      if (String(r.telefone ?? '').replace(/\D/g, '').length < 10) { semFone++; continue; }
      const e = await av.enviarPdf(String(r.telefone), av.textoRetirante(String(r.nome), q as never, autorizou), b64, nome);
      if (e.ok) enviados++;
    }
    await repo.registrarEvento(reqId, 'PDF_RETIRANTE', 'gestao', 'Sistema',
      `PDF da autorização enviado no WhatsApp de ${enviados} retirante(s)${semFone ? ` · ${semFone} sem telefone cadastrado` : ''}`);
    // v3.229.0: cópia da requisição assinada para quem assinou e para a gestão
    if (o.autorizante) {
      const ea = await av.enviarPdf(o.autorizante.whatsapp, av.textoCopiaAssinada(o.autorizante.nome, q as never), b64, nome);
      const g = av.gestorFone(); if (g) await av.enviarPdf(g, `📄 Requisição *${q.numero}* assinada por ${o.autorizante.nome} — cópia em PDF.`, b64, nome);
      await repo.registrarEvento(reqId, 'PDF_AUTORIZANTE', 'gestao', 'Sistema', `Requisição assinada (PDF) ${ea.ok ? 'enviada' : `NÃO enviada (${ea.erro ?? 'falha'})`} no WhatsApp de ${o.autorizante.nome}${g ? ' e da gestão' : ''}`);
    }
  } catch (e) { console.warn('[materiais] PDF para retirantes:', (e as Error).message); }
  return { enviados, sem_fone: semFone };
}

// v3.226.0: empreendedores de todas as obras da requisição (compartilhada), sem repetir.
async function empreendedoresDe(q: { [k: string]: unknown }) {
  const obras = await repo.obrasDaRequisicao(Number(q.id), Number(q.obra_id));
  const todos = (await Promise.all(obras.map((o) => repo.empreendedoresDaObra(o)))).flat();
  return todos.filter((x, i) => todos.findIndex((y) => y.id === x.id) === i);
}

// v3.225.0: login com CPF + senha (até 8 tentativas a cada 15 min por CPF e por IP).
const tentativasSenha = new Map<string, number[]>();
function podeTentarSenha(chave: string, agora = Date.now()): boolean {
  const l = (tentativasSenha.get(chave) ?? []).filter((t) => agora - t < 15 * 60_000);
  if (l.length >= 8) { tentativasSenha.set(chave, l); return false; }
  l.push(agora); tentativasSenha.set(chave, l); return true;
}
router.post('/api/entrar-senha', h(async (req) => {
  const cpf = soDig(req.body?.cpf); const senha = String(req.body?.senha ?? '');
  if (cpf.length !== 11 || !senha) throw new RegraErro('CAMPOS', 'Digite o CPF e a senha.', 400);
  if (!podeTentarSenha('ip:' + ip(req)) || !podeTentarSenha('cpf:' + cpf)) throw new RegraErro('MUITOS', 'Muitas tentativas — aguarde 15 minutos ou entre pelo código no WhatsApp.', 429);
  const ps = await repo.ativosPorCpfSenha(cpf, senha);
  if (!ps.length) throw new RegraErro('SENHA_ERRADA', 'CPF ou senha não conferem (ou o acesso ainda não foi liberado).', 401);
  await Promise.all(ps.map((p) => repo.registrarAcesso(p.id)));
  const lojas = await repo.listarLojas();
  return { perfis: ps.map((p) => ({ token: gerarSessao(p.id), tipo: p.tipo, nome: p.nome, loja: lojas.find((l) => Number(l.id) === Number(p.loja_id))?.nome ?? null })) };
}));

// Verificação pública da autorização (QR/link no PDF): só o essencial, sem CPF.
router.get('/v/:codigo', h(async (req, res) => {
  const q = await repo.obterRequisicao({ codigo: String(req.params.codigo) });
  const selo = q && q.aprovado_em ? await repo.conferirSelo(Number(q.id)).catch(() => null) : null; // v3.226.0
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const corpo = !q ? '<h1>❌ Autorização não encontrada</h1>' : `<h1>${q.aprovado_em ? '✅' : '⏳'} ${esc(q.numero)}</h1>
    <p><b>Obra:</b> ${esc(q.obra_nome)}<br><b>Loja:</b> ${esc(q.loja_nome)}<br><b>Situação:</b> ${esc(ROTULO_STATUS[q.status as StatusRequisicao] ?? q.status)}<br>
    <b>Autorizada por:</b> ${esc(q.aprovado_por_nome ?? '—')} ${q.aprovado_em ? 'em ' + new Date(q.aprovado_em as string).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' }) : ''}<br>
    <b>Podem retirar:</b> ${esc(q.retirantes_resumo)}<br><b>Itens:</b> ${q.itens.length}</p>${selo ? `<p>${selo.ok ? '🛡️' : '⚠️'} <b>Selo criptográfico:</b> ${esc(selo.motivo)}</p>` : ''}`;
  res.send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Autorização — Romatec</title>
    <style>body{font-family:system-ui;max-width:560px;margin:40px auto;padding:0 16px;background:#0C3320;color:#fff}div{background:#14472B;border:1px solid #C9A84C;border-radius:12px;padding:20px}h1{font-size:20px}</style></head>
    <body><div>${corpo}<p style="font-size:12px;color:#E3D19A">Romatec Consultoria Total · Gestão de Obra</p></div></body></html>`);
  return undefined;
}));

// ── API com login ────────────────────────────────────────────────────────────
router.get('/api/eu', h(async (req) => {
  const p = await participante(req);
  const obras = p.tipo === 'empreendedor' ? await repo.obrasDoParticipante(p.id) : [];
  const todas = obras.length ? (await repo.listarObras()).filter((o) => obras.includes(Number(o.id))) : [];
  const loja = p.loja_id ? await repo.obterLoja(p.loja_id) : null;
  const avisos_ativos = await push.aparelhosDe(p.id); // v3.229.0
  return { avisos_ativos, id: p.id, tipo: p.tipo, nome: p.nome, loja: loja?.nome ?? null, obras: todas.map((o) => ({ id: o.id, nome: o.nome })), parceiro: parceiroDoConvite({ tipo: p.tipo, loja_nome: loja?.nome ?? null, obras_nomes: todas.map((o) => String(o.nome)) }), visualizacao: emVisualizacao(req), status: p.status };
}));

// v3.225.0: avisos no celular (Web Push). Sem chaves VAPID → chave null e o app usa só o aviso com som.
router.get('/api/push/chave', h(async () => ({ chave: push.pushConfigurado() ? push.chavePublicaVapid() : null })));
router.post('/api/push/inscrever', h(async (req) => {
  const p = await participante(req);
  const s = push.lerInscricao(req.body?.inscricao);
  if (!s) throw new RegraErro('PUSH', 'Inscrição de aviso inválida.', 400);
  await push.inscrever(p.id, s, String(req.headers['user-agent'] ?? '') || null);
  return { ok: true };
}));
router.post('/api/push/testar', h(async (req) => {
  const p = await participante(req);
  const n = await push.pushPara(p.id, { titulo: '🔔 Avisos ativados', corpo: 'Pronto! Você vai ser avisado a cada requisição.', tag: 'teste' });
  return { ok: true, enviados: n };
}));

// v3.225.0: criar/trocar a senha já logado (quem entrou pelo código do WhatsApp).
router.post('/api/senha', h(async (req) => {
  const p = await participante(req);
  await repo.definirSenha(p.id, String(req.body?.senha ?? ''));
  return { ok: true };
}));

router.get('/api/requisicoes', h(async (req) => {
  const p = await participante(req);
  const lista = p.tipo === 'empreendedor'
    ? await repo.listarRequisicoes({ obras: await repo.obrasDoParticipante(p.id), finalidade: 'obra' })
    : (await repo.listarRequisicoes({ loja_id: Number(p.loja_id) })).filter((q) => STATUS_LOJA.includes(String(q.status)) || (q.status === 'cancelada' && q.aprovado_em));
  return { requisicoes: lista.map((q) => paraPortal(q)) };
}));
router.get('/api/requisicoes/:id', h(async (req) => {
  const p = await participante(req);
  const q = await requisicaoVisivel(p, id(req.params.id), { eventos: true, assinatura: true });
  return { requisicao: paraPortal(q) };
}));

// v3.226.0: antes de autorizar, código de 6 números no WhatsApp do empreendedor (vale 10 min, 5 tentativas).
router.post('/api/requisicoes/:id/codigo', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'empreendedor') throw new RegraErro('SEM_ACESSO', 'Só o empreendedor autoriza.', 403);
  const q = await requisicaoVisivel(p, id(req.params.id));
  if (q.status !== 'aguardando_aprovacao') throw new RegraErro('STATUS', 'Esta requisição não está aguardando autorização.', 409);
  if (!podePedir(`mat-aut:${p.id}:${q.id}`)) throw new RegraErro('MUITOS', 'Muitos pedidos de código — aguarde 15 minutos.', 429);
  const codigo = guardarCodigo(`mat-aut:${p.id}:${q.id}`, p.id);
  const e = await av.enviar(p.whatsapp, `🔐 Código para AUTORIZAR a *${q.numero}* (${q.obra_nome ?? 'obra'} · ${q.loja_nome}): *${codigo}*\n\nVale por 10 minutos. Só digite no portal se foi você que pediu.\n\n_Romatec Consultoria Total · Gestão de Obra_`);
  if (!e.ok) throw new RegraErro('WHATSAPP', 'Não consegui mandar o código no seu WhatsApp — fale com a Romatec.', 502);
  return { ok: true, destino: mascararFone(p.whatsapp) };
}));

router.post('/api/requisicoes/:id/autorizar', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'empreendedor') throw new RegraErro('SEM_ACESSO', 'Só o empreendedor autoriza.', 403);
  const reqId = id(req.params.id);
  const codigo = soDig(req.body?.codigo);
  if (codigo.length !== 6) throw new RegraErro('CODIGO', 'Digite o código de 6 números que chegou no seu WhatsApp.', 400);
  conferirCodigo(`mat-aut:${p.id}:${reqId}`, codigo);
  const confirmacao = `código confirmado via WhatsApp ${mascararFone(p.whatsapp)} em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}`;
  const rid = await repo.decidirEmpreendedor(p, reqId, 'aprovar', { assinatura_png: req.body?.assinatura, ip: ip(req), agente: String(req.headers['user-agent'] ?? ''), confirmacao });
  const q = await repo.obterRequisicao({ id: rid });
  const vs = q ? await repo.vendedoresDaLoja(Number(q.loja_id)) : [];
  const envios = await Promise.all(vs.map((v) => av.avisar(v, av.textoAutorizadaLoja(v, q as never, p.nome), { titulo: '✅ Autorização liberada para venda', corpo: `${(q as { numero?: string } | null)?.numero ?? ''} assinada por ${p.nome} — toque para liberar.`, tag: 'req-' + rid })));
  if (q) await av.avisarGestor(av.textoGestor(q as never, `✍️ Autorizada e assinada por ${p.nome}. ${vs.length ? `Loja avisada (${envios.filter((e) => e.ok).length}/${vs.length}).` : '⚠️ A loja não tem vendedor com acesso liberado.'}`), `✍️ ${q.numero} autorizada`, `Assinada por ${p.nome} · ${q.loja_nome}`);
  // v3.229.0: depois da assinatura, a requisição assinada (PDF) vai para quem retira, para quem assinou e para a gestão
  if (q) void enviarPdfRetirantes(rid, p.nome, { autorizante: p });
  return { ok: true, lojas_avisadas: envios.filter((e) => e.ok).length, sem_vendedor: vs.length === 0 };
}));
router.post('/api/requisicoes/:id/recusar', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'empreendedor') throw new RegraErro('SEM_ACESSO', 'Só o empreendedor recusa.', 403);
  const rid = await repo.decidirEmpreendedor(p, id(req.params.id), 'recusar', { motivo: req.body?.motivo, ip: ip(req), agente: String(req.headers['user-agent'] ?? '') });
  const q = await repo.obterRequisicao({ id: rid });
  if (q) await av.avisarGestor(av.textoGestor(q as never, `❌ Recusada por ${p.nome}: ${String(req.body?.motivo ?? '')}`), `❌ ${q.numero} recusada`, `${p.nome}: ${String(req.body?.motivo ?? '')}`);
  return { ok: true };
}));
router.post('/api/requisicoes/:id/liberar', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'vendedor') throw new RegraErro('SEM_ACESSO', 'Só o vendedor da loja libera a venda.', 403);
  const rid = await repo.acatarVendedor(p, id(req.params.id), { obs: req.body?.obs ?? null, ip: ip(req) });
  const q = await repo.obterRequisicao({ id: rid });
  if (q) await av.avisarGestor(av.textoGestor(q as never, `🏪 ${q.loja_nome}: venda liberada por ${p.nome}.`), `🏪 ${q.numero}: venda liberada`, `${q.loja_nome} · ${p.nome}`);
  return { ok: true };
}));
router.post('/api/requisicoes/:id/nota', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'vendedor') throw new RegraErro('SEM_ACESSO', 'Só o vendedor envia a nota.', 403);
  const b = req.body ?? {};
  const valor = lerNumero(b.nota_valor);
  const rid = await repo.enviarNotaVendedor(p, id(req.params.id), {
    retirado_por_id: Number(b.retirado_por_id), nota_numero: b.nota_numero ?? null, nota_valor: valor ?? 0, nota_data: b.nota_data ?? null,
    arquivo: lerArquivoDataUrl(b.arquivo, b.arquivo_nome), itens: b.itens, ip: ip(req),
  });
  const q = await repo.obterRequisicao({ id: rid });
  if (q) {
    const txt = `🧾 Nota ${q.nota_numero ?? 's/n'} de R$ ${Number(q.nota_valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} — retirado por ${q.retirado_por_nome}.${q.alertas.length ? '\n⚠️ ' + q.alertas.join('\n⚠️ ') : ''}`;
    await av.avisarGestor(av.textoGestor(q as never, txt + '\nConfira no painel.'), `🧾 ${q.numero}: nota para conferir`, txt);
    for (const e of await empreendedoresDe(q)) await av.avisar(e, av.textoMensagem(q as never, q.loja_nome as string, txt), { titulo: '🧾 Nota enviada pela loja', corpo: txt });
  }
  return { ok: true, alertas: q?.alertas ?? [] };
}));
router.post('/api/requisicoes/:id/mensagem', h(async (req) => {
  const p = await participante(req);
  const q = await requisicaoVisivel(p, id(req.params.id));
  const texto = String(req.body?.texto ?? '');
  await repo.adicionarMensagem(Number(q.id), p.tipo === 'empreendedor' ? 'proprietario' : 'loja', p.id, p.nome, texto);
  const destinos: Array<{ whatsapp: string; id: number }> = [];
  if (p.tipo === 'vendedor') destinos.push(...(await empreendedoresDe(q)));
  else if (STATUS_LOJA.includes(String(q.status))) destinos.push(...(await repo.vendedoresDaLoja(Number(q.loja_id))));
  const de = `${p.nome}${p.tipo === 'vendedor' ? ` (${q.loja_nome})` : ' (empreendedor)'}`;
  await Promise.all([...destinos.filter((d) => d.id !== p.id).map((d) => av.avisar(d, av.textoMensagem(q as never, de, texto), { titulo: `💬 Mensagem de ${de}`, corpo: texto })), av.avisarGestor(av.textoMensagem(q as never, de, texto), `💬 ${q.numero}: mensagem de ${de}`, texto)]);
  return { ok: true };
}));
// v3.230.0: vendedor confirma a retirada feita pela Romatec
router.post('/api/requisicoes/:id/confirmar-retirada', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'vendedor') throw new RegraErro('SEM_ACESSO', 'Só o vendedor da loja confirma a retirada.', 403);
  await requisicaoVisivel(p, id(req.params.id));
  const rid = await repo.confirmarRetiradaLoja(p, id(req.params.id), ip(req));
  const q = await repo.obterRequisicao({ id: rid });
  if (q) {
    const txt = `✅ ${q.loja_nome}: ${p.nome} confirmou que a mercadoria da ${q.numero} foi retirada (nota ${q.nota_numero ?? 's/n'} · retirou ${q.retirado_por_nome}).`;
    await av.avisarGestor(av.textoGestor(q as never, txt + '\nJá pode conferir a nota.'), `✅ ${q.numero}: loja confirmou a retirada`, txt);
    if (q.finalidade !== 'empresa') for (const e of await empreendedoresDe(q)) await av.avisar(e, av.textoMensagem(q as never, String(q.loja_nome), txt), { titulo: `✅ ${q.numero}: retirada confirmada pela loja`, corpo: txt, tag: 'req-' + q.id });
  }
  return { ok: true };
}));
router.get('/api/requisicoes/:id/nota', h(async (req, res) => {
  const p = await participante(req);
  const q = await requisicaoVisivel(p, id(req.params.id));
  const a = await repo.arquivoNota(Number(q.id));
  if (!a) throw new RegraErro('SEM_NOTA', 'Ainda sem nota.', 404);
  res.setHeader('Content-Type', a.mime); res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(a.nome)}"`); res.end(a.buf);
}));
router.get('/api/requisicoes/:id/autorizacao.pdf', h(async (req, res) => {
  const p = await participante(req);
  const q = await requisicaoVisivel(p, id(req.params.id), { assinatura: true, eventos: true });
  const pdf = await pdfDeHtml(htmlAutorizacao(q as unknown as DadosAutorizacao, await extrasAutorizacao(String(q.codigo_validacao))));
  res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `inline; filename="Autorizacao_${q.numero}.pdf"`); res.end(pdf);
}));
router.get('/api/retirantes/:rid/foto', h(async (req, res) => {
  const p = await participante(req);
  await requisicaoVisivel(p, id(req.query.req)); // a foto só aparece dentro de uma requisição que a pessoa vê
  const q = await repo.obterRequisicao({ id: id(req.query.req) });
  if (!q?.retirantes.some((r) => Number(r.id) === Number(req.params.rid))) throw new RegraErro('SEM_ACESSO', 'Foto fora desta requisição.', 403);
  const f = await repo.fotoRetirante(id(req.params.rid));
  if (!f) { res.status(404).end(); return; }
  if ('url' in f) { res.redirect(f.url); return; }
  res.setHeader('Content-Type', f.mime); res.setHeader('Cache-Control', 'private, max-age=3600'); res.end(f.buf);
}));
router.get('/api/quantitativo/:obraId.pdf', h(async (req, res) => {
  const p = await participante(req);
  const obra = id(req.params.obraId);
  if (p.tipo !== 'empreendedor' || !(await repo.obrasDoParticipante(p.id)).includes(obra)) throw new RegraErro('SEM_ACESSO', 'Relatório só para o empreendedor da obra.', 403);
  const d = await repo.dadosQuantitativo(obra);
  const pdf = await pdfDeHtml(htmlQuantitativo(d as unknown as DadosQuantitativoPdf));
  res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `inline; filename="Quantitativo_${obra}.pdf"`); res.end(pdf);
}));
router.get('/api/quantitativo/:obraId', h(async (req) => {
  const p = await participante(req);
  const obra = id(req.params.obraId);
  if (p.tipo !== 'empreendedor' || !(await repo.obrasDoParticipante(p.id)).includes(obra)) throw new RegraErro('SEM_ACESSO', 'Relatório só para o empreendedor da obra.', 403);
  const d = await repo.dadosQuantitativo(obra);
  return { ...d, linhas: undefined, resumo: await repo.resumoObra(obra) };
}));

export default router;
