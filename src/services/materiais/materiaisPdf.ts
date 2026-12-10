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
  itens: Array<{ descricao: string; unidade: string; qtd_solicitada: number; qtd_fornecida: number | null; valor_total: number | null; descricao_nota?: string | null }>;
  alertas: string[];
  // v3.226.0: requerimento formal — rateio, confirmação por código, selo, trilha e logos
  rateio_txt?: string | null; aprovado_confirmacao?: string | null; selo_autorizacao?: string | null; assinatura_sha256?: string | null; aprovado_agente?: string | null;
  eventos?: Array<{ tipo: string; ator_nome: string | null; detalhe: string | null; criado_em: unknown }>;
  finalidade?: string | null; // v3.227.0: 'empresa' = uso da equipe Romatec
}
export interface ExtrasPdf { logoRomatec?: string | null; parceiros?: Array<{ nome: string; logo: string }>; qr?: string | null }

const ROT_EV: Record<string, string> = {
  CRIADA: 'Requerimento criado', NOTA_GESTAO: 'Nota registrada pela Romatec', RETIRADA_CONFIRMADA: 'Loja confirmou a retirada', AUTORIZADA: 'Autorizado e assinado', RECUSADA: 'Recusado', VENDA_LIBERADA: 'Venda liberada pela loja', NOTA_ENVIADA: 'Nota enviada pela loja',
  NOTA_REENVIADA: 'Nota reenviada', CONFERIR: 'Nota conferida pela Romatec', DEVOLVER_NOTA: 'Nota devolvida para correção', CANCELAR: 'Cancelado', REENVIAR_APROVACAO: 'Reenviado para autorização',
  ITENS_ALTERADOS: 'Itens alterados', ACERTO: 'Incluído em acerto', INVENTARIO: 'Lançado no inventário', MENSAGEM: 'Mensagem',
};
const CSS_REQ = `
  .cab { display: flex; align-items: center; gap: 12px; border-bottom: 3px solid #C9A84C; padding-bottom: 8px; margin-bottom: 10px; }
  .cab img.lg { height: 46px; }
  .cab .t { flex: 1; }
  .cab .t .k { color: #8a7a45; letter-spacing: 2px; font-size: 8.5px; text-transform: uppercase; }
  .cab .t h1 { margin: 2px 0 0; font-size: 15.5px; color: #0C3320; line-height: 1.2; }
  .cab .n { text-align: right; font-weight: 800; color: #0C3320; font-size: 13px; }
  .cab .n small { display: block; font-weight: 600; color: #6a6656; font-size: 9px; }
  .sec { break-after: avoid; page-break-after: avoid; font-size: 11px; font-weight: 800; color: #0C3320; margin: 12px 0 5px; text-transform: uppercase; letter-spacing: .5px; border-bottom: 1px solid #d8d3c4; padding-bottom: 2px; }
  .txt { text-align: justify; }
  ol.cond { margin: 4px 0 0 16px; padding: 0; } ol.cond li { margin: 2px 0; text-align: justify; }
  .assin { break-inside: avoid; text-align: center; margin: 16px auto 4px; width: 70%; }
  .assin img { height: 78px; max-width: 300px; object-fit: contain; display: block; margin: 0 auto; }
  .assin .linha { border-top: 1px solid #1c1c18; margin: 2px auto 3px; width: 100%; }
  .assin b { font-size: 11.5px; }
  .aud { break-inside: avoid; border: 1px solid #C9A84C; border-radius: 8px; padding: 8px 10px; display: flex; gap: 10px; align-items: flex-start; background: #fbfaf5; }
  .aud .qr img { width: 92px; height: 92px; }
  .aud .d { flex: 1; font-size: 9px; }
  .aud .d div { margin: 1px 0; }
  .trilha td, .trilha th { font-size: 8.8px; }
  .parc { position: fixed; left: 0; right: 0; bottom: 0; border-top: 1px solid #d8d3c4; padding-top: 4px; display: flex; align-items: center; justify-content: center; gap: 18px; background: #fff; }
  .parc span { font-size: 7.5px; color: #8a7a45; letter-spacing: 2px; text-transform: uppercase; }
  .parc img { height: 26px; max-width: 110px; object-fit: contain; }
  .corpo { padding-bottom: 42px; }
`;

export function htmlAutorizacao(r: DadosAutorizacao, x: ExtrasPdf = {}): string {
  const link = `${getBaseUrl()}/materiais/v/${r.codigo_validacao}`;
  const temEntrega = r.itens.some((i) => i.qtd_fornecida != null);
  const obras = r.rateio_txt ? `${esc(r.rateio_txt)} <i>(material compartilhado — cada obra responde pelo seu percentual)</i>` : esc(r.obra_nome ?? '—');
  const limite = r.valor_limite != null ? `até o valor de <b>R$ ${fmtBRL(r.valor_limite)}</b>` : 'sem limite de valor definido';
  const autorizante = r.aprovado_por_nome ? `<b>${esc(r.aprovado_por_nome)}</b>, CPF ${cpfMask(r.aprovado_por_cpf)}` : 'o(a) EMPREENDEDOR(A) responsável pela obra';
  const eventos = (r.eventos ?? []).filter((e) => !['MENSAGEM', 'AVISO_AUTORIZACAO', 'LEMBRETE_AUTORIZACAO', 'PDF_AUTORIZANTE'].includes(e.tipo));
  const empresa = r.finalidade === 'empresa';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${CSS}${CSS_REQ}</style></head><body><div class="corpo">
  <div class="cab">${x.logoRomatec ? `<img class="lg" src="${x.logoRomatec}" alt="Romatec">` : ''}
    <div class="t"><div class="k">Romatec Consultoria Total · Gestão de Obra</div><h1>Requerimento e Autorização de Retirada de Material de Construção</h1></div>
    <div class="n">${esc(r.numero)}<small>${esc(ROTULO_STATUS[r.status as StatusRequisicao] ?? r.status)}</small></div></div>

  <div class="sec">I — Identificação</div>
  <div class="grade">
    <div><b>Obra(s):</b> ${obras}</div><div><b>Endereço:</b> ${esc([r.obra_endereco, r.obra_cidade].filter(Boolean).join(' · ') || '—')}</div>
    <div><b>Fornecedor:</b> ${esc(r.loja_nome)}${r.loja_cnpj ? ` · CNPJ ${esc(r.loja_cnpj)}` : ''}</div><div><b>Limite:</b> ${r.valor_limite != null ? 'R$ ' + fmtBRL(r.valor_limite) : 'sem limite de valor'}</div>
    <div><b>Requerente:</b> ${esc(r.criado_por_nome ?? 'Romatec')} — Romatec Consultoria Total (gestão da obra)</div><div><b>Data do requerimento:</b> ${dataHora(r.criado_em)}</div>
    ${r.observacao ? `<div style="grid-column:1/3"><b>Observação:</b> ${esc(r.observacao)}</div>` : ''}
  </div>

  <div class="sec">II — Objeto</div>
  ${empresa ? `<p class="txt">Pelo presente instrumento, a <b>ROMATEC CONSULTORIA TOTAL</b> <b>REQUER e AUTORIZA</b> o fornecedor <b>${esc(r.loja_nome)}</b> a vender-lhe os materiais e/ou ferramentas relacionados no item IV, ${limite}, entregando-os <b>exclusivamente</b> às pessoas relacionadas no item III. Trata-se de aquisição <b>para uso da própria empresa e de sua equipe</b>${r.obra_nome ? ` (referência de local: ${esc(r.obra_nome)})` : ''}, <b>sem ônus para o(a) proprietário(a) da obra</b> e fora do controle de materiais da obra; a cobrança é feita diretamente à Romatec.</p>` : `<p class="txt">Pelo presente instrumento, a <b>ROMATEC CONSULTORIA TOTAL</b>, na qualidade de gestora da execução da(s) obra(s) acima identificada(s), <b>REQUER</b> o fornecimento dos materiais relacionados no item IV, e ${autorizante}, na qualidade de <b>EMPREENDEDOR(A) / PROPRIETÁRIO(A)</b>, <b>AUTORIZA</b> o fornecedor <b>${esc(r.loja_nome)}</b> a entregá-los, ${limite}, <b>exclusivamente</b> às pessoas relacionadas no item III, para emprego na(s) obra(s) indicada(s).</p>`}

  <div class="sec">III — Pessoas autorizadas a retirar</div>
  <table><tr><th>Nome</th><th>CPF</th><th>Função</th></tr>
  ${r.retirantes.map((p) => `<tr><td>${esc(p.nome)}</td><td>${cpfMask(p.cpf)}</td><td>${esc(p.funcao ?? '—')}</td></tr>`).join('')}</table>

  <div class="sec">IV — Materiais</div>
  <table><tr><th>#</th><th>Descrição</th><th>Un</th><th class="r">Autorizado</th>${temEntrega ? '<th class="r">Entregue</th><th class="r">Valor</th>' : ''}</tr>
  ${r.itens.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.descricao)}${i.descricao_nota ? `<br><small style="color:#6a6656">Na nota: ${esc(i.descricao_nota)}</small>` : ''}</td><td>${esc(i.unidade)}</td><td class="r">${fmtQtd(i.qtd_solicitada)}</td>${temEntrega ? `<td class="r">${i.qtd_fornecida == null ? '—' : fmtQtd(i.qtd_fornecida)}</td><td class="r">${i.valor_total == null ? '—' : 'R$ ' + fmtBRL(i.valor_total)}</td>` : ''}</tr>`).join('')}</table>

  <div class="sec">V — Condições</div>
  <ol class="cond">
    <li>A entrega somente será feita às pessoas do item III, mediante conferência de documento oficial com foto; qualquer outra pessoa não está autorizada.</li>
    <li>Valores que excederem o limite autorizado, ou materiais não relacionados no item IV, não estão cobertos por esta autorização.</li>
    <li>A loja deverá emitir a nota fiscal da venda, assinada por quem retirou, e registrá-la no portal com descrição, quantidade e valor exatos.</li>
    <li>Esta autorização pode ser cancelada pela Romatec ou pelo(a) empreendedor(a) antes da retirada, com aviso imediato à loja pelo portal e WhatsApp.</li>
    <li>A assinatura eletrônica foi feita pelo próprio autorizante no portal, com confirmação por código pessoal enviado ao seu WhatsApp, e é admitida pelas partes como válida, nos termos do art. 10, § 2º, da MP nº 2.200-2/2001 e da Lei nº 14.063/2020, observado o art. 107 do Código Civil.</li>
    <li>Os dados pessoais são tratados apenas para o controle de materiais da obra (Lei nº 13.709/2018 — LGPD).</li>
  </ol>

  <div class="sec">VI — Assinatura do autorizante</div>
  ${empresa && r.aprovado_em ? `<div class="assin"><div class="linha"></div>
    <b>ROMATEC CONSULTORIA TOTAL</b><br>${esc(r.aprovado_por_nome)} · Gestão / Requerente e Autorizante<br>Autorização eletrônica emitida pelo sistema em Açailândia/MA, ${dataHora(r.aprovado_em)}</div>` : r.aprovado_em ? `<div class="assin">${r.assinatura_png ? `<img src="${esc(r.assinatura_png)}" alt="assinatura">` : ''}<div class="linha"></div>
    <b>${esc(r.aprovado_por_nome)}</b><br>CPF ${cpfMask(r.aprovado_por_cpf)} · Empreendedor(a) / Autorizante<br>Açailândia/MA, ${dataHora(r.aprovado_em)}</div>`
    : '<p style="text-align:center;color:#6a6656">Aguardando a assinatura do(a) empreendedor(a).</p>'}

  ${r.acatado_em || r.nota_numero || r.nota_valor != null ? `<div class="sec">VII — Atendimento pelo fornecedor</div><div class="grade">
    <div><b>Venda liberada por:</b> ${esc(r.acatado_por ?? '—')} em ${dataHora(r.acatado_em)}</div>
    <div><b>Nota fiscal:</b> ${esc(r.nota_numero ?? 's/n')} · ${data(r.nota_data)} · ${r.nota_valor != null ? 'R$ ' + fmtBRL(r.nota_valor) : '—'}</div>
    <div><b>Retirado por:</b> ${esc(r.retirado_por_nome ?? '—')}</div><div><b>Nota registrada por:</b> ${esc(r.nota_enviada_por ?? '—')} em ${dataHora(r.nota_enviada_em)}</div></div>` : ''}
  ${r.alertas.map((a) => `<div class="alerta">⚠ ${esc(a)}</div>`).join('')}

  <div class="sec">${r.acatado_em || r.nota_numero ? 'VIII' : 'VII'} — Autenticidade e trilha de auditoria</div>
  <div class="aud">${x.qr ? `<div class="qr"><img src="${x.qr}" alt="QR"></div>` : ''}<div class="d">
    <div><b>Verificação pública:</b> ${esc(link)}</div>
    ${r.aprovado_confirmacao ? `<div><b>Confirmação:</b> ${esc(r.aprovado_confirmacao)}</div>` : ''}
    ${r.aprovado_em ? `<div><b>Origem:</b> IP ${esc(r.aprovado_ip ?? '—')} · ${esc(String(r.aprovado_agente ?? '').slice(0, 90) || 'dispositivo não informado')}</div>` : ''}
    ${r.hash_conteudo ? `<div><b>Conteúdo autorizado (SHA-256):</b> <span class="hash">${esc(r.hash_conteudo)}</span></div>` : ''}
    ${r.assinatura_sha256 ? `<div><b>Imagem da assinatura (SHA-256):</b> <span class="hash">${esc(r.assinatura_sha256)}</span></div>` : ''}
    ${r.selo_autorizacao ? `<div><b>Selo criptográfico (HMAC-SHA256):</b> <span class="hash">${esc(r.selo_autorizacao)}</span></div>` : ''}
    <div style="color:#6a6656">O selo vincula conteúdo, assinatura, CPF, data/hora e confirmação por código; qualquer alteração posterior é detectada na verificação.</div>
  </div></div>
  ${eventos.length ? `<table class="trilha" style="margin-top:6px"><tr><th>Data/hora</th><th>Evento</th><th>Quem</th><th>Detalhe</th></tr>
    ${eventos.map((e) => `<tr><td>${dataHora(e.criado_em)}</td><td>${esc(ROT_EV[e.tipo] ?? e.tipo)}</td><td>${esc(e.ator_nome ?? '—')}</td><td>${esc(e.detalhe ?? '')}</td></tr>`).join('')}</table>` : ''}
  </div>
  <div class="parc"><span>Romatec Consultoria Total${x.parceiros?.length ? ' · Parceiros' : ''}</span>${x.logoRomatec ? `<img src="${x.logoRomatec}" alt="">` : ''}${(x.parceiros ?? []).map((p) => `<img src="${p.logo}" alt="${esc(p.nome)}">`).join('')}</div>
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

/** v3.226.0: logo da Romatec, logos dos parceiros ativos (rodapé) e QR da verificação para o requerimento. */
export async function extrasAutorizacao(codigoValidacao: string): Promise<ExtrasPdf> {
  const extras: ExtrasPdf = {};
  try {
    const { readFileSync, existsSync } = await import('node:fs');
    const path = await import('node:path');
    const f = [path.resolve(__dirname, '../../public/romatec-logo-removebg-preview.png'), path.resolve(process.cwd(), 'dist/public/romatec-logo-removebg-preview.png'), path.resolve(process.cwd(), 'src/public/romatec-logo-removebg-preview.png')].find((c) => existsSync(c));
    if (f) extras.logoRomatec = 'data:image/png;base64,' + readFileSync(f).toString('base64');
  } catch (e) { console.warn('[materiais-pdf] logo Romatec:', (e as Error).message); }
  try {
    const repo = await import('./materiaisObraRepo');
    const ps = await repo.listarParceiros(true);
    const logos = await Promise.all(ps.filter((p) => Number(p.tem_logo)).map(async (p) => {
      const l = await repo.logoParceiro(Number(p.id));
      return l ? { nome: String(p.nome), logo: `data:${l.mime};base64,${l.buf.toString('base64')}` } : null;
    }));
    extras.parceiros = logos.filter(Boolean) as Array<{ nome: string; logo: string }>;
  } catch (e) { console.warn('[materiais-pdf] logos dos parceiros:', (e as Error).message); }
  try {
    const QRCode = (await import('qrcode')).default;
    extras.qr = await QRCode.toDataURL(`${getBaseUrl()}/materiais/v/${codigoValidacao}`, { margin: 1, width: 240 });
  } catch (e) { console.warn('[materiais-pdf] QR:', (e as Error).message); }
  return extras;
}
