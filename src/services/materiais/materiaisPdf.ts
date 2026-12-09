// v3.219.0 — PDFs do controle de materiais: Autorização de Retirada (com assinatura do empreendedor)
// e Relatório de Quantitativo e Investimento Real da obra.
import { getBaseUrl } from '../reciboPdf';
import { fmtBRL, fmtQtd, ROTULO_STATUS, type StatusRequisicao } from './materiaisRegras';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const dataHora = (d: unknown) => {
  if (!d) return '—';
  const t = new Date(d as string);
  return Number.isNaN(t.getTime()) ? esc(d) : t.toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const data = (d: unknown) => (d ? new Date(d as string).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—');
const cpfMask = (c: unknown) => { const d = String(c ?? '').replace(/\D/g, ''); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : '—'; };

const CSS = `
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font: 10.5px/1.45 'Inter', Arial, sans-serif; color: #1c1c18; margin: 0; }
  .topo { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #C9A84C; padding-bottom: 8px; margin-bottom: 12px; }
  .topo h1 { margin: 0; font-size: 17px; color: #0C3320; }
  .topo .k { color: #8a7a45; letter-spacing: 2px; font-size: 9px; text-transform: uppercase; }
  .topo .n { font-size: 15px; font-weight: 800; color: #0C3320; text-align: right; }
  h2 { font-size: 12px; color: #0C3320; margin: 14px 0 6px; border-bottom: 1px solid #d8d3c4; padding-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #d8d3c4; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #0C3320; color: #fff; font-size: 9.5px; text-transform: uppercase; letter-spacing: .4px; }
  td.r, th.r { text-align: right; }
  .grade { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; }
  .grade div b { color: #0C3320; }
  .ass { border: 1px solid #C9A84C; border-radius: 8px; padding: 10px; margin-top: 10px; display: flex; gap: 16px; align-items: center; }
  .ass img { height: 70px; max-width: 260px; object-fit: contain; border-bottom: 1px solid #333; }
  .alerta { background: #fff4e5; border: 1px solid #f59e0b; color: #92400e; padding: 6px 8px; border-radius: 6px; margin: 6px 0; }
  .tot { font-size: 13px; font-weight: 800; color: #0C3320; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 0; }
  .kpis div { border-top: 3px solid #14472B; background: #f6f4ec; padding: 6px; text-align: center; }
  .kpis b { display: block; font-size: 13px; color: #0C3320; }
  .rod { margin-top: 18px; font-size: 8.5px; color: #6a6656; border-top: 1px solid #d8d3c4; padding-top: 5px; }
  .hash { font-family: monospace; font-size: 8.5px; word-break: break-all; }
`;

export interface DadosAutorizacao {
  numero: string; status: string; obra_nome: string | null; obra_endereco?: string | null; obra_cidade?: string | null; loja_nome: string; loja_cnpj?: string | null;
  valor_limite: number | null; observacao: string | null; criado_por_nome: string | null; criado_em: unknown;
  aprovado_por_nome: string | null; aprovado_por_cpf: string | null; aprovado_em: unknown; aprovado_ip: string | null; hash_conteudo: string | null; codigo_validacao: string;
  assinatura_png: string | null; acatado_por: string | null; acatado_em: unknown; nota_numero: string | null; nota_valor: number | null; nota_data: unknown; retirado_por_nome: string | null; nota_enviada_por: string | null; nota_enviada_em: unknown;
  retirantes: Array<{ nome: string; cpf: string; funcao: string | null }>;
  itens: Array<{ descricao: string; unidade: string; qtd_solicitada: number; qtd_fornecida: number | null; valor_total: number | null }>;
  alertas: string[];
}

export function htmlAutorizacao(r: DadosAutorizacao): string {
  const link = `${getBaseUrl()}/materiais/v/${r.codigo_validacao}`;
  const temEntrega = r.itens.some((i) => i.qtd_fornecida != null);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${CSS}</style></head><body>
  <div class="topo"><div><div class="k">Romatec Consultoria Total · Gestão de Obra</div><h1>Autorização de Retirada de Material</h1></div>
    <div class="n">${esc(r.numero)}<div style="font-size:10px;font-weight:600;color:#6a6656">${esc(ROTULO_STATUS[r.status as StatusRequisicao] ?? r.status)}</div></div></div>
  <div class="grade">
    <div><b>Obra:</b> ${esc(r.obra_nome ?? '—')}</div><div><b>Endereço:</b> ${esc([r.obra_endereco, r.obra_cidade].filter(Boolean).join(' · ') || '—')}</div>
    <div><b>Loja:</b> ${esc(r.loja_nome)}${r.loja_cnpj ? ` · CNPJ ${esc(r.loja_cnpj)}` : ''}</div><div><b>Limite autorizado:</b> ${r.valor_limite != null ? 'R$ ' + fmtBRL(r.valor_limite) : 'sem limite de valor'}</div>
    <div><b>Solicitado por:</b> ${esc(r.criado_por_nome ?? 'Romatec')} em ${dataHora(r.criado_em)}</div><div><b>Observação:</b> ${esc(r.observacao ?? '—')}</div>
  </div>
  <h2>Pessoas autorizadas a retirar</h2>
  <table><tr><th>Nome</th><th>CPF</th><th>Função</th></tr>
  ${r.retirantes.map((x) => `<tr><td>${esc(x.nome)}</td><td>${cpfMask(x.cpf)}</td><td>${esc(x.funcao ?? '—')}</td></tr>`).join('')}</table>
  <h2>Materiais</h2>
  <table><tr><th>#</th><th>Descrição</th><th>Un</th><th class="r">Autorizado</th>${temEntrega ? '<th class="r">Entregue</th><th class="r">Valor</th>' : ''}</tr>
  ${r.itens.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.descricao)}</td><td>${esc(i.unidade)}</td><td class="r">${fmtQtd(i.qtd_solicitada)}</td>${temEntrega ? `<td class="r">${i.qtd_fornecida == null ? '—' : fmtQtd(i.qtd_fornecida)}</td><td class="r">${i.valor_total == null ? '—' : 'R$ ' + fmtBRL(i.valor_total)}</td>` : ''}</tr>`).join('')}</table>
  <h2>Autorização do empreendedor</h2>
  ${r.aprovado_em ? `<div class="ass">${r.assinatura_png ? `<img src="${esc(r.assinatura_png)}" alt="assinatura">` : ''}
    <div><b>${esc(r.aprovado_por_nome)}</b><br>CPF ${cpfMask(r.aprovado_por_cpf)}<br>Assinado em ${dataHora(r.aprovado_em)} · IP ${esc(r.aprovado_ip ?? '—')}<br>
    <span class="hash">Impressão digital do conteúdo autorizado (SHA-256): ${esc(r.hash_conteudo ?? '')}</span></div></div>`
    : '<p>Aguardando a autorização do empreendedor.</p>'}
  ${r.acatado_em || r.nota_numero || r.nota_valor != null ? `<h2>Loja</h2><div class="grade">
    <div><b>Venda liberada por:</b> ${esc(r.acatado_por ?? '—')} em ${dataHora(r.acatado_em)}</div>
    <div><b>Nota:</b> ${esc(r.nota_numero ?? 's/n')} · ${data(r.nota_data)} · ${r.nota_valor != null ? 'R$ ' + fmtBRL(r.nota_valor) : '—'}</div>
    <div><b>Retirado por:</b> ${esc(r.retirado_por_nome ?? '—')}</div><div><b>Nota enviada por:</b> ${esc(r.nota_enviada_por ?? '—')} em ${dataHora(r.nota_enviada_em)}</div></div>` : ''}
  ${r.alertas.map((a) => `<div class="alerta">⚠ ${esc(a)}</div>`).join('')}
  <div class="rod">Confira a autenticidade desta autorização em ${esc(link)} · Gerado pelo ZAYRA — Romatec Consultoria Total, Açailândia/MA.</div>
  </body></html>`;
}

export interface DadosQuantitativoPdf {
  obra: { nome: string; endereco: string | null; cidade: string | null; cliente: string | null };
  loja_nome?: string | null;
  materiais: Array<{ descricao: string; unidade: string; qtd: number; valor: number; retiradas: number; lojas: string[] }>;
  por_loja: Array<{ loja: string; valor: number; itens: number; notas: number }>;
  por_pessoa: Array<{ nome: string; retiradas: number; valor: number }>;
  notas: Array<{ numero: string; loja: string; nota: string | null; valor: number; data: unknown; retirado_por: unknown; autorizado_por: unknown; autorizado_em: unknown; vendedor: unknown; status: string; acerto: unknown }>;
  acertos: Array<{ numero: string; loja_nome: string; total: number; qtd_notas: number; pago_em: unknown; forma: string | null }>;
}

export function htmlQuantitativo(d: DadosQuantitativoPdf): string {
  const totalNotas = d.notas.reduce((s, x) => s + x.valor, 0);
  const pago = d.acertos.filter((a) => a.pago_em).reduce((s, a) => s + a.total, 0);
  const acertado = d.acertos.reduce((s, a) => s + a.total, 0);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${CSS}</style></head><body>
  <div class="topo"><div><div class="k">Romatec Consultoria Total · Gestão de Obra</div><h1>Quantitativo de Materiais e Investimento Real</h1></div>
    <div class="n">${esc(d.obra.nome)}<div style="font-size:10px;font-weight:600;color:#6a6656">${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' })}${d.loja_nome ? ' · ' + esc(d.loja_nome) : ''}</div></div></div>
  <div class="kpis"><div><b>R$ ${fmtBRL(totalNotas)}</b>investido (notas)</div><div><b>${d.notas.length}</b>retiradas</div><div><b>R$ ${fmtBRL(acertado)}</b>em acertos</div><div><b>R$ ${fmtBRL(pago)}</b>pago às lojas</div></div>
  <h2>Materiais (consolidado)</h2>
  <table><tr><th>Material</th><th>Un</th><th class="r">Quantidade</th><th class="r">Retiradas</th><th>Lojas</th><th class="r">Valor</th></tr>
  ${d.materiais.map((m) => `<tr><td>${esc(m.descricao)}</td><td>${esc(m.unidade)}</td><td class="r">${fmtQtd(m.qtd)}</td><td class="r">${m.retiradas}</td><td>${esc(m.lojas.join(', '))}</td><td class="r">R$ ${fmtBRL(m.valor)}</td></tr>`).join('') || '<tr><td colspan="6">Nenhuma retirada com nota ainda.</td></tr>'}</table>
  <h2>Por loja</h2>
  <table><tr><th>Loja</th><th class="r">Notas</th><th class="r">Itens</th><th class="r">Valor</th></tr>
  ${d.por_loja.map((x) => `<tr><td>${esc(x.loja)}</td><td class="r">${x.notas}</td><td class="r">${x.itens}</td><td class="r">R$ ${fmtBRL(x.valor)}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</table>
  <h2>Por quem retirou</h2>
  <table><tr><th>Nome</th><th class="r">Retiradas</th><th class="r">Valor</th></tr>
  ${d.por_pessoa.map((x) => `<tr><td>${esc(x.nome)}</td><td class="r">${x.retiradas}</td><td class="r">R$ ${fmtBRL(x.valor)}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>'}</table>
  <h2>Trilha das retiradas</h2>
  <table><tr><th>Requisição</th><th>Loja · NF</th><th>Autorizado por</th><th>Retirado por</th><th>Data</th><th class="r">Valor</th><th>Acerto</th></tr>
  ${d.notas.map((x) => `<tr><td>${esc(x.numero)}</td><td>${esc(x.loja)} · ${esc(x.nota ?? 's/n')}</td><td>${esc(x.autorizado_por ?? '—')}<br><small>${dataHora(x.autorizado_em)}</small></td><td>${esc(x.retirado_por ?? '—')}</td><td>${data(x.data)}</td><td class="r">R$ ${fmtBRL(x.valor)}</td><td>${x.acerto ? 'sim' : x.status === 'conferida' ? 'a acertar' : 'conferir'}</td></tr>`).join('') || '<tr><td colspan="7">—</td></tr>'}</table>
  ${d.acertos.length ? `<h2>Acertos com as lojas</h2><table><tr><th>Acerto</th><th>Loja</th><th class="r">Notas</th><th class="r">Total</th><th>Pagamento</th></tr>
  ${d.acertos.map((a) => `<tr><td>${esc(a.numero)}</td><td>${esc(a.loja_nome)}</td><td class="r">${a.qtd_notas}</td><td class="r">R$ ${fmtBRL(a.total)}</td><td>${a.pago_em ? `${data(a.pago_em)} · ${esc(a.forma ?? '')}` : 'em aberto'}</td></tr>`).join('')}</table>` : ''}
  <p class="tot">Investimento real em materiais: R$ ${fmtBRL(totalNotas)}</p>
  <div class="rod">Valores das notas enviadas pelas lojas, com autorização assinada do empreendedor em cada retirada. Gerado pelo ZAYRA — Romatec Consultoria Total, Açailândia/MA.</div>
  </body></html>`;
}

export async function pdfDeHtml(html: string): Promise<Buffer> {
  const { htmlToPdf } = await import('../../pdf/htmlToPdf');
  return htmlToPdf(html, { format: 'A4', printBackground: true, preferCSSPageSize: true });
}
