// src/routes/materiaisObra.ts
// v3.219.0 — Controle de materiais da obra: rotas do GESTOR (cookie zayra_auth). Prefixo /api/gestao-obra/materiais.
// Cadastros (lojas, empreendedores, vendedores, retirantes com foto, logos dos parceiros), requisições,
// conferência das notas, acerto com a loja e relatório de quantitativo/investimento real.
import { Router, type Request, type Response } from 'express';
import { requireAuth, type AuthedRequest } from '../middleware/auth';
import * as repo from '../services/materiais/materiaisObraRepo';
import * as av from '../services/materiais/materiaisAvisos';
import * as push from '../services/materiais/materiaisPush';
import { validarItens, lerNumero, lerArquivoDataUrl, RegraErro } from '../services/materiais/materiaisRegras';
import { gerarVisualizacao } from './materiaisPortal';
import { avisarEmpreendedoresDaRequisicao } from '../services/materiais/materiaisAvisoAutorizacao';
import { htmlAutorizacao, extrasAutorizacao, htmlQuantitativo, pdfDeHtml, type DadosAutorizacao, type DadosQuantitativoPdf } from '../services/materiais/materiaisPdf';

const router = Router();
router.use(requireAuth);

const usuario = (req: Request) => { const u = (req as AuthedRequest).user; return { sub: u?.sub ? String(u.sub) : null, nome: u?.name ? String(u.name) : null }; };
const id = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new RegraErro('ID', 'Identificador inválido.', 400); return n; };

function h(fn: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const r = await fn(req, res);
      if (r !== undefined && !res.headersSent) res.json(r);
    } catch (e) {
      if (e instanceof RegraErro) { res.status(e.status).json({ error: e.message, codigo: e.codigo }); return; }
      console.error('[materiais-gestao]', e);
      if (!res.headersSent) res.status(500).json({ error: 'Erro no servidor — tente de novo.' });
    }
  };
}
const arquivo = (res: Response, a: { nome: string; mime: string; buf: Buffer }) => {
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(a.nome)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(a.buf);
};

// ── Cadastros básicos ────────────────────────────────────────────────────────
router.get('/obras', h(async () => ({ obras: await repo.listarObras() })));
router.get('/lojas', h(async () => ({ lojas: await repo.listarLojas() })));
router.post('/lojas', h(async (req) => ({ id: await repo.salvarLoja(null, req.body ?? {}, usuario(req).nome) })));
router.put('/lojas/:id', h(async (req) => ({ id: await repo.salvarLoja(id(req.params.id), req.body ?? {}, usuario(req).nome) })));

// ── Empreendedores e vendedores (login no portal) ────────────────────────────
router.get('/participantes', h(async () => ({ participantes: await repo.listarParticipantes() })));

async function enviarConvite(pid: number, convite: string) {
  const p = await repo.obterParticipante(pid);
  if (!p) return { ok: false, erro: 'não encontrado' };
  let extra: string | null = null;
  if (p.tipo === 'vendedor' && p.loja_id) extra = (await repo.obterLoja(p.loja_id))?.nome ?? null;
  const e = await av.enviar(p.whatsapp, av.textoConvite(p, convite, extra));
  if (e.ok) await repo.marcarConviteEnviado(pid);
  return e;
}
router.post('/participantes', h(async (req) => {
  const r = await repo.salvarParticipante(null, req.body ?? {}, usuario(req));
  const envio = r.convite_token && req.body?.enviar !== false ? await enviarConvite(r.id, r.convite_token) : null;
  return { id: r.id, link_cadastro: r.convite_token ? av.linkPortal('/cadastro/' + r.convite_token) : null, envio };
}));
router.put('/participantes/:id', h(async (req) => ({ id: (await repo.salvarParticipante(id(req.params.id), req.body ?? {}, usuario(req))).id })));
router.post('/participantes/:id/convite', h(async (req) => {
  const pid = id(req.params.id);
  const t = await repo.novoConvite(pid);
  return { link_cadastro: av.linkPortal('/cadastro/' + t), envio: await enviarConvite(pid, t) };
}));
router.post('/participantes/:id/liberar', h(async (req) => {
  const p = await repo.liberarParticipante(id(req.params.id), true, usuario(req).nome, null);
  return { ok: true, envio: await av.enviar(p.whatsapp, av.textoLiberado(p)) };
}));
// v3.224.0: "Ver como" — abre o portal com a tela exata do empreendedor/vendedor, só leitura, por 2 h.
// O token vai no #hash (não passa por log de servidor nem pelo Referer).
router.post('/participantes/:id/ver', h(async (req) => {
  const p = await repo.obterParticipante(id(req.params.id));
  if (!p) throw new RegraErro('NAO_ENCONTRADO', 'Pessoa não encontrada.', 404);
  console.log(`[materiais] visualização: ${usuario(req).nome ?? usuario(req).sub} vendo como ${p.tipo} #${p.id}`);
  return { url: `/materiais/#ver=${gerarVisualizacao(p.id)}`, nome: p.nome, tipo: p.tipo };
}));
router.post('/participantes/:id/bloquear', h(async (req) => {
  await repo.liberarParticipante(id(req.params.id), false, usuario(req).nome, String(req.body?.motivo ?? ''));
  return { ok: true };
}));

// ── Retirantes autorizados por obra (com foto) ───────────────────────────────
router.get('/obras/:obraId/retirantes', h(async (req) => ({ retirantes: await repo.listarRetirantes(id(req.params.obraId)) })));
router.post('/obras/:obraId/retirantes', h(async (req) => ({ id: await repo.salvarRetirante(id(req.params.obraId), null, req.body ?? {}, usuario(req).nome) })));
router.put('/obras/:obraId/retirantes/:id', h(async (req) => ({ id: await repo.salvarRetirante(id(req.params.obraId), id(req.params.id), req.body ?? {}, usuario(req).nome) })));
router.get('/obras/:obraId/equipe', h(async (req) => ({ equipe: await repo.equipeParaImportar(id(req.params.obraId)) })));
router.post('/obras/:obraId/retirantes/importar', h(async (req) => repo.importarDaEquipe(id(req.params.obraId), Array.isArray(req.body?.ids) ? req.body.ids : [], usuario(req).nome)));
router.get('/retirantes/:id/foto', h(async (req, res) => {
  const f = await repo.fotoRetirante(id(req.params.id));
  if (!f) { res.status(404).end(); return; }
  if ('url' in f) { res.redirect(f.url); return; }
  arquivo(res, { nome: 'foto', mime: f.mime, buf: f.buf });
}));

// ── Logos dos parceiros (tela de login do portal) ────────────────────────────
router.get('/parceiros', h(async () => ({ parceiros: await repo.listarParceiros(false) })));
router.post('/parceiros', h(async (req) => ({ id: await repo.salvarParceiro(null, req.body ?? {}) })));
router.put('/parceiros/:id', h(async (req) => ({ id: await repo.salvarParceiro(id(req.params.id), req.body ?? {}) })));
router.delete('/parceiros/:id', h(async (req) => { await repo.excluirParceiro(id(req.params.id)); return { ok: true }; }));

// ── v3.229.0: avisos no celular da gestão ───────────────────────────────────
router.get('/push/chave', h(async () => ({ chave: push.pushConfigurado() ? push.chavePublicaVapid() : null })));
router.post('/push/inscrever', h(async (req) => {
  const s = push.lerInscricao(req.body?.inscricao);
  if (!s) throw new RegraErro('PUSH', 'Inscrição de aviso inválida.', 400);
  await push.inscreverGestor(usuario(req), s, String(req.headers['user-agent'] ?? '') || null);
  return { ok: true };
}));
router.post('/push/testar', h(async () => ({ ok: true, enviados: await push.pushGestores({ titulo: '🔔 Avisos da gestão ativados', corpo: 'Você vai ser avisado de autorizações, recusas, notas e mensagens.', tag: 'teste' }) })));

// ── Requisições ──────────────────────────────────────────────────────────────
router.get('/requisicoes', h(async (req) => {
  const obra = req.query.obra_id ? id(req.query.obra_id) : undefined;
  return { requisicoes: await repo.listarRequisicoes({ obra_id: obra }), resumo: obra ? await repo.resumoObra(obra) : null };
}));

// v3.229.0: WhatsApp + app para todos os empreendedores das obras, com passo a passo do app e registro na trilha.
const avisarEmpreendedores = (reqId: number) => avisarEmpreendedoresDaRequisicao(reqId);

router.post('/obras/:obraId/requisicoes', h(async (req) => {
  const b = req.body ?? {};
  const r = await repo.criarRequisicao(id(req.params.obraId), {
    loja_id: id(b.loja_id), retirantes_ids: Array.isArray(b.retirantes_ids) ? b.retirantes_ids : [],
    valor_limite: lerNumero(b.valor_limite), observacao: b.observacao ?? null, itens: validarItens(b.itens),
    obras_extras: Array.isArray(b.obras_extras) ? b.obras_extras : [], percentuais: b.percentuais && typeof b.percentuais === 'object' ? b.percentuais : undefined,
    finalidade: b.finalidade === 'empresa' ? 'empresa' : 'obra',
  }, usuario(req));
  if (b.finalidade === 'empresa') {
    // v3.227.0: uso da empresa → direto para o vendedor da loja (sem empreendedor) e PDF para quem vai retirar.
    const q = await repo.obterRequisicao({ id: r.id });
    const vs = q ? await repo.vendedoresDaLoja(Number(q.loja_id)) : [];
    const autorizou = String(q?.aprovado_por_nome ?? 'Romatec Consultoria Total');
    const envios = await Promise.all(vs.map((v) => av.avisar(v, av.textoAutorizadaLoja(v, q as never, `${autorizou} — Romatec (uso da empresa)`), { titulo: '🏢 Pedido da Romatec — uso da empresa', corpo: `${r.numero} — toque para liberar a venda.`, tag: 'req-' + r.id })));
    const { enviarPdfRetirantes } = await import('./materiaisPortal');
    void enviarPdfRetirantes(r.id, `${autorizou} (Romatec)`);
    return { ...r, empresa: true, lojas_avisadas: envios.filter((e) => e.ok).length, sem_vendedor: vs.length === 0 };
  }
  const envios = await avisarEmpreendedores(r.id);
  return { ...r, avisados: envios.filter((e) => e.ok).length, sem_empreendedor: envios.length === 0 };
}));
router.get('/requisicoes/:id', h(async (req) => {
  const q = await repo.obterRequisicao({ id: id(req.params.id) }, { eventos: true, assinatura: true });
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  return { requisicao: q };
}));
router.put('/requisicoes/:id/itens', h(async (req) => ({ id: await repo.editarItens(id(req.params.id), validarItens(req.body?.itens), usuario(req).nome) })));
router.post('/requisicoes/:id/acao', h(async (req) => {
  const acao = String(req.body?.acao ?? '');
  if (!['conferir', 'devolver_nota', 'cancelar', 'reenviar_aprovacao'].includes(acao)) throw new RegraErro('ACAO', 'Ação inválida.', 400);
  const rid = await repo.acaoGestao(id(req.params.id), acao as 'conferir', usuario(req).nome, req.body?.obs ?? null);
  const q = await repo.obterRequisicao({ id: rid });
  let envios: av.Envio[] = [];
  if (q && acao === 'reenviar_aprovacao') envios = await avisarEmpreendedores(rid);
  if (q && acao === 'devolver_nota') {
    const vs = await repo.vendedoresDaLoja(Number(q.loja_id));
    envios = await Promise.all(vs.map((v) => av.avisar(v, av.textoMensagem(q as never, 'Romatec', `Nota devolvida para correção: ${String(req.body?.obs ?? '')}`), { titulo: '↩️ Nota devolvida para correção', corpo: String(req.body?.obs ?? '') })));
  }
  if (q && acao === 'cancelar') {
    const vs = q.acatado_em || q.aprovado_em ? await repo.vendedoresDaLoja(Number(q.loja_id)) : [];
    envios = await Promise.all(vs.map((v) => av.avisar(v, av.textoMensagem(q as never, 'Romatec', `Requisição CANCELADA — não entregar. Motivo: ${String(req.body?.obs ?? '')}`), { titulo: '⛔ Requisição CANCELADA — não entregar', corpo: String(req.body?.obs ?? '') })));
  }
  return { ok: true, status: q?.status, avisados: envios.filter((e) => e.ok).length };
}));
// v3.230.0: a Romatec retirou e sobe a nota (foto ou PDF) — empreendedor e loja são avisados
router.post('/requisicoes/:id/nota-gestao', h(async (req) => {
  const b = req.body ?? {};
  const valor = lerNumero(b.nota_valor);
  const rid = await repo.registrarNotaGestao(id(req.params.id), {
    retirado_por_id: Number(b.retirado_por_id) > 0 ? Number(b.retirado_por_id) : null, nota_numero: b.nota_numero ?? null,
    nota_valor: valor != null && valor > 0 ? valor : null, nota_data: b.nota_data ?? null, arquivo: lerArquivoDataUrl(b.arquivo, b.arquivo_nome), itens: b.itens,
  }, usuario(req));
  const q = await repo.obterRequisicao({ id: rid });
  let avisados = 0;
  if (q) {
    const txt = `🧾 A Romatec registrou a nota ${q.nota_numero ?? 's/n'}${q.nota_valor != null ? ` de R$ ${Number(q.nota_valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : ''} — retirado por ${q.retirado_por_nome}.`;
    const obras = await repo.obrasDaRequisicao(Number(q.id), Number(q.obra_id));
    const emps = q.finalidade === 'empresa' ? [] : (await Promise.all(obras.map((o) => repo.empreendedoresDaObra(o)))).flat().filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i);
    const vs = await repo.vendedoresDaLoja(Number(q.loja_id));
    const envE = emps.map((p) => av.avisar(p, av.textoMensagem(q as never, 'Romatec', `${txt}\nA loja vai confirmar a retirada; você recebe o aviso.`), { titulo: `🧾 ${q.numero}: material retirado pela Romatec`, corpo: txt, tag: 'req-' + q.id }));
    const envV = vs.map((v) => av.avisar(v, av.textoConfirmarRetirada(v, q as never), { titulo: `📦 ${q.numero}: confirme a retirada`, corpo: `${q.retirado_por_nome} retirou — toque para confirmar.`, tag: 'req-' + q.id }));
    const env = await Promise.all([...envE, ...envV]);
    avisados = env.filter((e) => e.ok).length;
  }
  return { ok: true, avisados, alertas: q?.alertas ?? [] };
}));
router.post('/requisicoes/:id/mensagem', h(async (req) => {
  const rid = id(req.params.id);
  const q = await repo.obterRequisicao({ id: rid });
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  const texto = String(req.body?.texto ?? '');
  await repo.adicionarMensagem(rid, 'gestao', null, usuario(req).nome ?? 'Romatec', texto);
  const destinos = [...(await repo.empreendedoresDaObra(Number(q.obra_id))), ...(['aguardando_aprovacao', 'recusada'].includes(String(q.status)) ? [] : await repo.vendedoresDaLoja(Number(q.loja_id)))];
  const envios = req.body?.whatsapp === false ? [] : await Promise.all(destinos.map((p) => av.avisar(p, av.textoMensagem(q as never, 'Romatec', texto), { titulo: '💬 Mensagem da Romatec', corpo: texto })));
  return { ok: true, avisados: envios.filter((e) => e.ok).length };
}));
router.get('/requisicoes/:id/nota', h(async (req, res) => {
  const a = await repo.arquivoNota(id(req.params.id));
  if (!a) throw new RegraErro('SEM_NOTA', 'A loja ainda não enviou a nota.', 404);
  arquivo(res, a);
}));
router.post('/requisicoes/:id/inventario', h(async (req) => repo.lancarNoInventario(id(req.params.id), usuario(req).sub)));

// v3.226.1: reenviar o PDF da autorização para os retirantes (ex.: trocou o telefone)
router.post('/requisicoes/:id/pdf-retirantes', h(async (req) => {
  const q = await repo.obterRequisicao({ id: id(req.params.id) });
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  if (!q.aprovado_em) throw new RegraErro('STATUS', 'Só depois que o empreendedor assinar.', 409);
  if (q.finalidade === 'empresa') { const { enviarPdfRetirantes } = await import('./materiaisPortal'); return enviarPdfRetirantes(Number(q.id), `${String(q.aprovado_por_nome ?? 'Romatec')} (Romatec)`); }
  const { enviarPdfRetirantes } = await import('./materiaisPortal');
  return enviarPdfRetirantes(Number(q.id), String(q.aprovado_por_nome ?? 'o empreendedor'));
}));

export async function pdfAutorizacao(reqId: number): Promise<{ pdf: Buffer; nome: string }> {
  const q = await repo.obterRequisicao({ id: reqId }, { assinatura: true, eventos: true });
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  return { pdf: await pdfDeHtml(htmlAutorizacao(q as unknown as DadosAutorizacao, await extrasAutorizacao(String(q.codigo_validacao)))), nome: `Requerimento_${q.numero}.pdf` };
}
router.get('/requisicoes/:id/autorizacao.pdf', h(async (req, res) => {
  const r = await pdfAutorizacao(id(req.params.id));
  arquivo(res, { nome: r.nome, mime: 'application/pdf', buf: r.pdf });
}));

// ── Acerto com a loja ────────────────────────────────────────────────────────
// v3.228.0: ?finalidade=empresa → acertos das compras de uso da empresa (todas as obras, separados)
const finAc = (v: unknown): 'obra' | 'empresa' => (v === 'empresa' ? 'empresa' : 'obra');
router.get('/acertos', h(async (req) => {
  const fin = finAc(req.query.finalidade);
  return { acertos: await repo.listarAcertos({ obra_id: fin === 'obra' && req.query.obra_id ? id(req.query.obra_id) : undefined, finalidade: fin }) };
}));
router.get('/acertos/previa', h(async (req) => {
  const fin = finAc(req.query.finalidade);
  return repo.previaAcerto(fin === 'empresa' ? 0 : id(req.query.obra_id), id(req.query.loja_id), fin);
}));
router.post('/acertos', h(async (req) => {
  const b = req.body ?? {};
  const comp = b.comprovante ? lerArquivoDataUrl(b.comprovante, b.comprovante_nome) : null;
  const fin = finAc(b.finalidade);
  return repo.criarAcerto(fin === 'empresa' ? 0 : id(b.obra_id), id(b.loja_id), { ids: Array.isArray(b.ids) ? b.ids.map(Number) : [], pago_em: b.pago_em ?? null, forma: b.forma ?? null, observacao: b.observacao ?? null, comprovante: comp, finalidade: fin }, usuario(req));
}));
router.post('/acertos/:id/pago', h(async (req) => {
  const b = req.body ?? {};
  await repo.marcarAcertoPago(id(req.params.id), { pago_em: String(b.pago_em ?? ''), forma: b.forma ?? null, comprovante: b.comprovante ? lerArquivoDataUrl(b.comprovante, b.comprovante_nome) : null });
  return { ok: true };
}));
router.get('/acertos/:id/comprovante', h(async (req, res) => {
  const a = await repo.comprovanteAcerto(id(req.params.id));
  if (!a) throw new RegraErro('SEM_COMPROVANTE', 'Sem comprovante neste acerto.', 404);
  arquivo(res, a);
}));

// ── Quantitativo e investimento real ─────────────────────────────────────────
export async function pdfQuantitativo(obraId: number, lojaId?: number): Promise<{ pdf: Buffer; nome: string }> {
  const d = await repo.dadosQuantitativo(obraId, lojaId);
  const lojaNome = lojaId ? (await repo.obterLoja(lojaId))?.nome ?? null : null;
  const pdf = await pdfDeHtml(htmlQuantitativo({ ...(d as unknown as DadosQuantitativoPdf), loja_nome: lojaNome }));
  return { pdf, nome: `Quantitativo_${d.obra.nome.replace(/[^\w]+/g, '_')}.pdf` };
}
router.get('/obras/:obraId/quantitativo', h(async (req) => {
  const d = await repo.dadosQuantitativo(id(req.params.obraId), req.query.loja_id ? id(req.query.loja_id) : undefined);
  return { ...d, linhas: undefined };
}));
router.get('/obras/:obraId/quantitativo.pdf', h(async (req, res) => {
  const r = await pdfQuantitativo(id(req.params.obraId), req.query.loja_id ? id(req.query.loja_id) : undefined);
  arquivo(res, { nome: r.nome, mime: 'application/pdf', buf: r.pdf });
}));

export default router;
