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
import { existsSync } from 'node:fs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as repo from '../services/materiais/materiaisObraRepo';
import * as av from '../services/materiais/materiaisAvisos';
import { lerNumero, lerArquivoDataUrl, RegraErro, ROTULO_STATUS, type StatusRequisicao } from '../services/materiais/materiaisRegras';
import { htmlAutorizacao, htmlQuantitativo, pdfDeHtml, type DadosAutorizacao, type DadosQuantitativoPdf } from '../services/materiais/materiaisPdf';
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
router.get('/cadastro/:convite', pagina('materiais-cadastro.html'));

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
    if (!(await repo.obrasDoParticipante(p.id)).includes(Number(q.obra_id))) throw new RegraErro('SEM_ACESSO', 'Requisição de outra obra.', 403);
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
  return { tipo: p.tipo, nome: p.nome, email: p.email, cargo: p.cargo, status: p.status, loja: p.loja_nome, obras: p.obras_nomes, cpf_final: p.cpf.slice(-2), whatsapp_final: mascararFone(p.whatsapp) };
}));
router.post('/api/cadastro/:convite', h(async (req) => {
  const p = await repo.concluirCadastro(String(req.params.convite), req.body ?? {}, ip(req));
  const g = av.gestorFone();
  if (g) await av.enviar(g, `🆕 *Portal de Materiais*: ${p.nome} (${p.tipo}) completou o cadastro e aguarda você liberar o acesso.\n\n${av.linkPortal('').replace('/materiais', '/materiais-obra.html#pessoas')}`);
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

// Verificação pública da autorização (QR/link no PDF): só o essencial, sem CPF.
router.get('/v/:codigo', h(async (req, res) => {
  const q = await repo.obterRequisicao({ codigo: String(req.params.codigo) });
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const corpo = !q ? '<h1>❌ Autorização não encontrada</h1>' : `<h1>${q.aprovado_em ? '✅' : '⏳'} ${esc(q.numero)}</h1>
    <p><b>Obra:</b> ${esc(q.obra_nome)}<br><b>Loja:</b> ${esc(q.loja_nome)}<br><b>Situação:</b> ${esc(ROTULO_STATUS[q.status as StatusRequisicao] ?? q.status)}<br>
    <b>Autorizada por:</b> ${esc(q.aprovado_por_nome ?? '—')} ${q.aprovado_em ? 'em ' + new Date(q.aprovado_em as string).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' }) : ''}<br>
    <b>Podem retirar:</b> ${esc(q.retirantes_resumo)}<br><b>Itens:</b> ${q.itens.length}</p>`;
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
  return { id: p.id, tipo: p.tipo, nome: p.nome, loja: loja?.nome ?? null, obras: todas.map((o) => ({ id: o.id, nome: o.nome })), visualizacao: emVisualizacao(req), status: p.status };
}));

router.get('/api/requisicoes', h(async (req) => {
  const p = await participante(req);
  const lista = p.tipo === 'empreendedor'
    ? await repo.listarRequisicoes({ obras: await repo.obrasDoParticipante(p.id) })
    : (await repo.listarRequisicoes({ loja_id: Number(p.loja_id) })).filter((q) => STATUS_LOJA.includes(String(q.status)) || (q.status === 'cancelada' && q.aprovado_em));
  return { requisicoes: lista.map((q) => paraPortal(q)) };
}));
router.get('/api/requisicoes/:id', h(async (req) => {
  const p = await participante(req);
  const q = await requisicaoVisivel(p, id(req.params.id), { eventos: true, assinatura: true });
  return { requisicao: paraPortal(q) };
}));

router.post('/api/requisicoes/:id/autorizar', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'empreendedor') throw new RegraErro('SEM_ACESSO', 'Só o empreendedor autoriza.', 403);
  const rid = await repo.decidirEmpreendedor(p, id(req.params.id), 'aprovar', { assinatura_png: req.body?.assinatura, ip: ip(req), agente: String(req.headers['user-agent'] ?? '') });
  const q = await repo.obterRequisicao({ id: rid });
  const vs = q ? await repo.vendedoresDaLoja(Number(q.loja_id)) : [];
  const envios = await Promise.all(vs.map((v) => av.enviar(v.whatsapp, av.textoAutorizadaLoja(v, q as never, p.nome))));
  const g = av.gestorFone();
  if (q && g) await av.enviar(g, av.textoGestor(q as never, `✍️ Autorizada e assinada por ${p.nome}. ${vs.length ? `Loja avisada (${envios.filter((e) => e.ok).length}/${vs.length}).` : '⚠️ A loja não tem vendedor com acesso liberado.'}`));
  return { ok: true, lojas_avisadas: envios.filter((e) => e.ok).length, sem_vendedor: vs.length === 0 };
}));
router.post('/api/requisicoes/:id/recusar', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'empreendedor') throw new RegraErro('SEM_ACESSO', 'Só o empreendedor recusa.', 403);
  const rid = await repo.decidirEmpreendedor(p, id(req.params.id), 'recusar', { motivo: req.body?.motivo, ip: ip(req), agente: String(req.headers['user-agent'] ?? '') });
  const q = await repo.obterRequisicao({ id: rid });
  const g = av.gestorFone();
  if (q && g) await av.enviar(g, av.textoGestor(q as never, `❌ Recusada por ${p.nome}: ${String(req.body?.motivo ?? '')}`));
  return { ok: true };
}));
router.post('/api/requisicoes/:id/liberar', h(async (req) => {
  const p = await participante(req);
  if (p.tipo !== 'vendedor') throw new RegraErro('SEM_ACESSO', 'Só o vendedor da loja libera a venda.', 403);
  const rid = await repo.acatarVendedor(p, id(req.params.id), { obs: req.body?.obs ?? null, ip: ip(req) });
  const q = await repo.obterRequisicao({ id: rid });
  const g = av.gestorFone();
  if (q && g) await av.enviar(g, av.textoGestor(q as never, `🏪 ${q.loja_nome}: venda liberada por ${p.nome}.`));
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
    const g = av.gestorFone();
    if (g) await av.enviar(g, av.textoGestor(q as never, txt + '\nConfira no painel.'));
    for (const e of await repo.empreendedoresDaObra(Number(q.obra_id))) await av.enviar(e.whatsapp, av.textoMensagem(q as never, q.loja_nome as string, txt));
  }
  return { ok: true, alertas: q?.alertas ?? [] };
}));
router.post('/api/requisicoes/:id/mensagem', h(async (req) => {
  const p = await participante(req);
  const q = await requisicaoVisivel(p, id(req.params.id));
  const texto = String(req.body?.texto ?? '');
  await repo.adicionarMensagem(Number(q.id), p.tipo === 'empreendedor' ? 'proprietario' : 'loja', p.id, p.nome, texto);
  const destinos: Array<{ whatsapp: string; id: number }> = [];
  if (p.tipo === 'vendedor') destinos.push(...(await repo.empreendedoresDaObra(Number(q.obra_id))));
  else if (STATUS_LOJA.includes(String(q.status))) destinos.push(...(await repo.vendedoresDaLoja(Number(q.loja_id))));
  const de = `${p.nome}${p.tipo === 'vendedor' ? ` (${q.loja_nome})` : ' (empreendedor)'}`;
  const g = av.gestorFone();
  await Promise.all([...destinos.filter((d) => d.id !== p.id).map((d) => av.enviar(d.whatsapp, av.textoMensagem(q as never, de, texto))), g ? av.enviar(g, av.textoMensagem(q as never, de, texto)) : null]);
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
  const q = await requisicaoVisivel(p, id(req.params.id), { assinatura: true });
  const pdf = await pdfDeHtml(htmlAutorizacao(q as unknown as DadosAutorizacao));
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
