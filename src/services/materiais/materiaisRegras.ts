// v3.219.0 — Regras puras do controle de materiais da obra (testáveis, sem banco).
import { createHash } from 'crypto';

export const STATUS = ['aguardando_aprovacao', 'aprovada', 'recusada', 'acatada', 'retirada', 'conferida', 'cancelada'] as const;
export type StatusRequisicao = (typeof STATUS)[number];
export type Ator = 'gestao' | 'proprietario' | 'loja';

export const ROTULO_STATUS: Record<StatusRequisicao, string> = {
  aguardando_aprovacao: 'Aguardando o proprietário',
  aprovada: 'Aprovada — aguardando a loja',
  recusada: 'Recusada pelo proprietário',
  acatada: 'Loja acatou — aguardando retirada',
  retirada: 'Retirada — nota enviada',
  conferida: 'Nota conferida',
  cancelada: 'Cancelada',
};


/** Transições permitidas: de → [para], e quem pode fazer cada uma. */
export type Acao = 'aprovar' | 'recusar' | 'acatar' | 'enviar_nota' | 'conferir' | 'devolver_nota' | 'cancelar' | 'reenviar_aprovacao' | 'nota_gestao';
const TRANSICOES: Record<Acao, { de: StatusRequisicao[]; ator: Ator[] }> = {
  aprovar: { de: ['aguardando_aprovacao'], ator: ['proprietario'] },
  recusar: { de: ['aguardando_aprovacao'], ator: ['proprietario'] },
  acatar: { de: ['aprovada'], ator: ['loja'] },
  enviar_nota: { de: ['acatada', 'retirada'], ator: ['loja'] }, // reenvio permitido enquanto não conferida
  conferir: { de: ['retirada'], ator: ['gestao'] },
  devolver_nota: { de: ['retirada'], ator: ['gestao'] },
  cancelar: { de: ['aguardando_aprovacao', 'aprovada', 'acatada'], ator: ['gestao'] },
  reenviar_aprovacao: { de: ['aguardando_aprovacao', 'recusada'], ator: ['gestao'] },
  nota_gestao: { de: ['aprovada', 'acatada', 'retirada'], ator: ['gestao'] }, // v3.230.0: a Romatec retirou e registra a nota
};
export const DESTINO: Record<Acao, StatusRequisicao> = {
  aprovar: 'aprovada', recusar: 'recusada', acatar: 'acatada', enviar_nota: 'retirada',
  conferir: 'conferida', devolver_nota: 'acatada', cancelar: 'cancelada', reenviar_aprovacao: 'aguardando_aprovacao', nota_gestao: 'retirada',
};

export class RegraErro extends Error {
  constructor(public codigo: string, mensagem: string, public status = 409) { super(mensagem); }
}

export function podeTransitar(acao: Acao, atual: StatusRequisicao, ator: Ator): boolean {
  const t = TRANSICOES[acao];
  return !!t && t.de.includes(atual) && t.ator.includes(ator);
}
export function exigirTransicao(acao: Acao, atual: StatusRequisicao, ator: Ator): StatusRequisicao {
  if (!podeTransitar(acao, atual, ator)) {
    throw new RegraErro('TRANSICAO_INVALIDA', `Não dá para ${acao.replace('_', ' ')}: a requisição está "${ROTULO_STATUS[atual] ?? atual}".`);
  }
  return DESTINO[acao];
}

export interface ItemEntrada { descricao: string; unidade?: string; qtd_solicitada: number }
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
/** Aceita "1.234,56", "1234.56" ou número. */
export const lerNumero = (v: unknown): number | null => {
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim())) return Number(v.trim());
  return num(v);
};

export function validarItens(lista: unknown): ItemEntrada[] {
  if (!Array.isArray(lista)) throw new RegraErro('ITENS', 'Informe ao menos um material.', 400);
  const itens = lista.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const descricao = String(o.descricao ?? '').trim().slice(0, 300);
    const unidade = String(o.unidade ?? 'UN').trim().toUpperCase().slice(0, 10) || 'UN';
    const qtd = lerNumero(o.qtd_solicitada ?? o.qtd);
    return { descricao, unidade, qtd_solicitada: qtd ?? 0 };
  }).filter((i) => i.descricao);
  if (!itens.length) throw new RegraErro('ITENS', 'Informe ao menos um material.', 400);
  const ruim = itens.find((i) => !(i.qtd_solicitada > 0));
  if (ruim) throw new RegraErro('ITENS', `Quantidade inválida em "${ruim.descricao}".`, 400);
  if (itens.length > 200) throw new RegraErro('ITENS', 'Máximo de 200 materiais por requisição.', 400);
  return itens;
}

/**
 * Impressão digital do que o empreendedor autorizou (loja, quem pode retirar, limite, itens).
 * Guardada na autorização: se alguém mexer depois, o hash não bate.
 */
export function hashConteudo(r: { numero: string; obra_id: number; loja_id: number; retirantes: Array<{ nome: string; cpf: string }>; valor_limite: number | null; itens: Array<{ descricao: string; unidade: string; qtd_solicitada: number }> }): string {
  const base = JSON.stringify({
    n: r.numero, o: r.obra_id, l: r.loja_id,
    r: r.retirantes.map((x) => [x.cpf, x.nome.trim().toUpperCase()]).sort((a, b) => a[0].localeCompare(b[0])),
    v: r.valor_limite == null ? null : Number(r.valor_limite).toFixed(2),
    i: r.itens.map((i) => [i.descricao.trim(), i.unidade, Number(i.qtd_solicitada).toFixed(3)]),
  });
  return createHash('sha256').update(base).digest('hex');
}

/** "FÁBIO SILVA" → "Fábio Silva" (para o resumo e as mensagens). */
export const nomeProprio = (s: string) => s.trim().toLowerCase().replace(/(^|\s)(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\s(D[aeo]s?|E)\s/g, (m) => m.toLowerCase());
export const resumoRetirantes = (nomes: string[]) => nomes.map((x) => nomeProprio(x).split(/\s+/).slice(0, 2).join(' ')).join(', ').slice(0, 600);

/** Itens fornecidos pela loja: casa com os solicitados pelo id; calcula total da linha. */
export function itensFornecidos(solicitados: Array<{ id: number; descricao: string }>, enviados: unknown): Array<{ id: number; qtd_fornecida: number; valor_unitario: number | null; valor_total: number | null; descricao_nota: string | null }> {
  const lista = Array.isArray(enviados) ? enviados : [];
  const porId = new Map(lista.map((x) => { const o = (x ?? {}) as Record<string, unknown>; return [Number(o.id), o]; }));
  return solicitados.map((s) => {
    const o = porId.get(s.id) ?? {};
    const q = lerNumero(o.qtd_fornecida);
    const vu = lerNumero(o.valor_unitario);
    const vtInf = lerNumero(o.valor_total);
    const qtd = q == null ? 0 : Math.max(0, q);
    const vt = vtInf != null ? vtInf : vu != null ? Math.round(vu * qtd * 100) / 100 : null;
    // v3.226.0: descrição exatamente como está na nota da loja (vazia = mesma do pedido)
    const dn = String(o.descricao_nota ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    return { id: s.id, qtd_fornecida: qtd, valor_unitario: vu, valor_total: vt, descricao_nota: dn && dn.toUpperCase() !== s.descricao.trim().toUpperCase() ? dn : null };
  });
}

/** Alertas de conferência: passou do limite, item a mais que o pedido, total das linhas ≠ nota. */
export function alertasConferencia(r: { valor_limite: number | null; nota_valor: number | null; itens: Array<{ descricao: string; qtd_solicitada: number; qtd_fornecida: number | null; valor_total: number | null }> }): string[] {
  const a: string[] = [];
  if (r.valor_limite != null && r.nota_valor != null && r.nota_valor > r.valor_limite + 0.009) {
    a.push(`Nota de R$ ${fmtBRL(r.nota_valor)} passa do limite autorizado de R$ ${fmtBRL(r.valor_limite)}.`);
  }
  for (const i of r.itens) {
    if (i.qtd_fornecida != null && i.qtd_fornecida > i.qtd_solicitada + 0.0005) a.push(`"${i.descricao}": entregue ${fmtQtd(i.qtd_fornecida)}, autorizado ${fmtQtd(i.qtd_solicitada)}.`);
  }
  const soma = r.itens.reduce((s, i) => s + (i.valor_total ?? 0), 0);
  const temValores = r.itens.some((i) => i.valor_total != null);
  if (temValores && r.nota_valor != null && Math.abs(soma - r.nota_valor) > 0.05) {
    a.push(`Soma dos itens (R$ ${fmtBRL(soma)}) diferente do valor da nota (R$ ${fmtBRL(r.nota_valor)}).`);
  }
  return a;
}

export const fmtBRL = (v: number) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtQtd = (v: number) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** Número sequencial por obra: RQ-<obra>-<seq 3 dígitos>. */
export const numeroRequisicao = (obraId: number, seq: number) => `RQ-${obraId}-${String(seq).padStart(3, '0')}`;
export const numeroAcerto = (obraId: number, seq: number) => `AC-${obraId}-${String(seq).padStart(3, '0')}`;

/** Total do acerto: soma das notas (só requisições retiradas/conferidas sem acerto). */
export function totalAcerto(reqs: Array<{ status: string; nota_valor: number | null; acerto_id: number | null }>): { total: number; qtd: number; pendentes_conferencia: number } {
  const ok = reqs.filter((r) => (r.status === 'retirada' || r.status === 'conferida') && r.acerto_id == null && r.nota_valor != null);
  return {
    total: Math.round(ok.reduce((s, r) => s + Number(r.nota_valor), 0) * 100) / 100,
    qtd: ok.length,
    pendentes_conferencia: ok.filter((r) => r.status === 'retirada').length,
  };
}

/** Arquivo enviado por link público: data URL de imagem ou PDF, até ~12 MB. */
export function lerArquivoDataUrl(dataUrl: unknown, nome: unknown): { mime: string; b64: string; nome: string } {
  const m = /^data:(image\/(?:jpeg|png|webp|heic|heif)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl ?? ''));
  if (!m) throw new RegraErro('ARQUIVO', 'Envie foto (JPG/PNG) ou PDF da nota.', 400);
  const b64 = m[2].replace(/\s+/g, '');
  if (b64.length > 16_000_000) throw new RegraErro('ARQUIVO', 'Arquivo muito grande (máx. 12 MB).', 413);
  const mime = m[1].toLowerCase();
  const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1].replace('jpeg', 'jpg');
  const n = String(nome ?? '').replace(/[^\w.\- ]+/g, '').trim().slice(0, 120) || `nota.${ext}`;
  return { mime, b64, nome: n };
}

export interface LinhaQuantitativo { requisicao: string; loja: string; retirado_por: string; autorizado_por: string; data: string | null; descricao: string; unidade: string; qtd_solicitada: number; qtd_fornecida: number; valor_total: number | null }
const chaveMaterial = (d: string, u: string) => `${d.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()}|${u.toUpperCase()}`;
/** Quantitativo consolidado: por material (somando lojas), por loja e por quem retirou — com o investimento real. */
export function quantitativo(linhas: LinhaQuantitativo[]) {
  const mat = new Map<string, { descricao: string; unidade: string; qtd: number; valor: number; retiradas: number; lojas: Set<string> }>();
  const lojas = new Map<string, { loja: string; valor: number; itens: number; notas: Set<string> }>();
  const pessoas = new Map<string, { nome: string; retiradas: Set<string>; valor: number }>();
  for (const l of linhas) {
    if (!(l.qtd_fornecida > 0)) continue;
    const k = chaveMaterial(l.descricao, l.unidade);
    const m = mat.get(k) ?? { descricao: l.descricao.trim(), unidade: l.unidade.toUpperCase(), qtd: 0, valor: 0, retiradas: 0, lojas: new Set<string>() };
    m.qtd += l.qtd_fornecida; m.valor += l.valor_total ?? 0; m.retiradas++; m.lojas.add(l.loja); mat.set(k, m);
    const lj = lojas.get(l.loja) ?? { loja: l.loja, valor: 0, itens: 0, notas: new Set<string>() };
    lj.valor += l.valor_total ?? 0; lj.itens++; lj.notas.add(l.requisicao); lojas.set(l.loja, lj);
    const pk = l.retirado_por.trim().toUpperCase();
    const p = pessoas.get(pk) ?? { nome: l.retirado_por.trim(), retiradas: new Set<string>(), valor: 0 };
    p.retiradas.add(l.requisicao); p.valor += l.valor_total ?? 0; pessoas.set(pk, p);
  }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const materiais = Array.from(mat.values()).map((m) => ({ descricao: m.descricao, unidade: m.unidade, qtd: r3(m.qtd), valor: r2(m.valor), retiradas: m.retiradas, lojas: Array.from(m.lojas) }))
    .sort((a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao, 'pt-BR'));
  const porLoja = Array.from(lojas.values()).map((x) => ({ loja: x.loja, valor: r2(x.valor), itens: x.itens, notas: x.notas.size })).sort((a, b) => b.valor - a.valor);
  const porPessoa = Array.from(pessoas.values()).map((x) => ({ nome: x.nome, retiradas: x.retiradas.size, valor: r2(x.valor) })).sort((a, b) => b.valor - a.valor);
  return { materiais, por_loja: porLoja, por_pessoa: porPessoa, total_itens: r2(materiais.reduce((s, m) => s + m.valor, 0)) };
}

/** v3.226.0: material compartilhado entre obras. Devolve [] se for de uma obra só; senão a divisão em % (soma 100).
 *  Sem percentuais → divide por igual (a diferença do arredondamento fica na obra principal). */
export function normalizarRateio(principal: number, extras: unknown, percentuais?: unknown): Array<{ obra_id: number; percentual: number }> {
  const outras = Array.from(new Set((Array.isArray(extras) ? extras : []).map(Number).filter((x) => Number.isInteger(x) && x > 0 && x !== principal)));
  if (!outras.length) return [];
  const obras = [principal, ...outras];
  if (obras.length > 10) throw new RegraErro('RATEIO', 'Divida entre no máximo 10 obras.', 400);
  const pin = (percentuais && typeof percentuais === 'object' ? percentuais : {}) as Record<string, unknown>;
  const informados = obras.map((o) => lerNumero(pin[String(o)]));
  if (informados.every((x) => x != null)) {
    const v = informados as number[];
    if (v.some((x) => !(x > 0))) throw new RegraErro('RATEIO', 'Cada obra precisa de um percentual maior que zero.', 400);
    const soma = Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100;
    if (Math.abs(soma - 100) > 0.01) throw new RegraErro('RATEIO', `Os percentuais somam ${soma}% — precisam somar 100%.`, 400);
    return obras.map((o, i) => ({ obra_id: o, percentual: Math.round(v[i] * 100) / 100 }));
  }
  const base = Math.floor((100 / obras.length) * 100) / 100;
  const resto = Math.round((100 - base * obras.length) * 100) / 100;
  return obras.map((o, i) => ({ obra_id: o, percentual: i === 0 ? Math.round((base + resto) * 100) / 100 : base }));
}
