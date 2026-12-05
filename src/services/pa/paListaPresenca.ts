// v3.211.0 — Lista de presença de reunião / cerimônia de entrega dos dossiês.
// Todos os associados ativos em ordem de lote, com assinatura, "apto a receber" (contrato + taxa de marcos quitados)
// e o quadro "recebeu as vias". Sem valores: a lista circula entre os presentes.
import { pool, rows, num, registrarEvento } from './paDb';
import { buscarProjeto } from './paRepo';
import { marcaArquivos } from './marcaProjeto';
import { arquivoBrand } from './paAta';
import { financeiro } from './paDossie';
import { associadosBloqueados } from './paBloqueioFinanceiro';

export interface OpcoesLista { titulo: string; data: string | null; hora: string | null; local: string | null; apto: boolean; extras: number }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function lerOpcoesLista(q: Record<string, unknown>): OpcoesLista {
  const s = (v: unknown, max: number) => { const t = String(v ?? '').trim(); return t ? t.slice(0, max) : null; };
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(q.data ?? '')) ? String(q.data) : null;
  const hora = /^\d{1,2}[:h]\d{2}$/.test(String(q.hora ?? '').trim()) ? String(q.hora).trim().replace('h', ':') : null;
  const ex = Number(q.extras);
  return {
    titulo: s(q.titulo, 140) ?? 'Reunião Extraordinária — Cerimônia de Entrega da Documentação Técnica',
    data, hora, local: s(q.local, 160), apto: String(q.apto ?? '1') !== '0',
    extras: Number.isFinite(ex) ? Math.max(0, Math.min(40, Math.round(ex))) : 10,
  };
}

/** "sábado, 05/12/2026" */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return `${DIAS[dt.getUTCDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
}

interface Linha { lote: string; vila?: string | null; numero: string; nome: string; terra: string | null; apto: boolean | null; bloqueado?: boolean }

async function linhas(projetoId: number, comApto: boolean): Promise<Linha[]> {
  // v3.211.2: LT = parcela do associado (lote de produção); pa_lotes.numero é o lote da VILA (vai em letra miúda)
  const r = await rows(pool, `SELECT a.id, a.numero, a.nome, a.denominacao_terra, a.parcela, lt.numero AS vila
    FROM pa_associados a LEFT JOIN pa_lotes lt ON lt.id = a.lote_id
    WHERE a.projeto_id = ? AND a.ativo = 1 ORDER BY a.parcela IS NULL, CAST(a.parcela AS UNSIGNED), a.parcela, a.nome`, [projetoId]);
  // v3.211.1: lote bloqueado (associado que saiu dos serviços da Romatec) → linha tarjada em preto, sem assinatura
  const bloq = await associadosBloqueados(projetoId);
  const lt = (v: unknown) => (v == null || String(v).trim() === '' ? '—' : String(v).trim().padStart(2, '0'));
  const out: Linha[] = [];
  for (const x of r) {
    if (bloq.has(num(x.id))) { out.push({ lote: lt(x.parcela), vila: x.vila ? String(x.vila) : null, numero: String(x.numero), nome: String(x.nome), terra: null, apto: null, bloqueado: true }); continue; }
    let apto: boolean | null = null;
    if (comApto) { const f = await financeiro(num(x.id)); apto = f.saldo <= 0.009 && f.marcos.pagos; }
    out.push({ lote: lt(x.parcela), vila: x.vila ? String(x.vila) : null, numero: String(x.numero), nome: String(x.nome), terra: (x.denominacao_terra as string) ?? null, apto });
  }
  return out;
}

export function htmlLista(p: { nome: string; codigo: string; municipio: string; uf: string; associacao_nome?: string | null }, o: OpcoesLista, ls: Linha[], imgs: { bras: string; logo: string }): string {
  const POR = 16;
  const todos: Array<Linha | null> = [...ls, ...Array.from({ length: o.extras }, () => null)];
  const folhas = Math.max(1, Math.ceil(todos.length / POR));
  const quando = [o.data ? dataPorExtenso(o.data) : null, o.hora ? `às ${o.hora.replace(':', 'h')}` : null].filter(Boolean).join(' ');
  const cab = `<div class="cab">${imgs.bras ? `<img class="bras" src="${imgs.bras}">` : '<span></span>'}<div class="ct"><div class="a1">${esc((p.associacao_nome || p.nome).toUpperCase())}</div><div class="a2">${esc(p.municipio)}/${esc(p.uf)} · ROMATEC CONSULTORIA TOTAL</div></div>${imgs.logo ? `<img class="logo" src="${imgs.logo}">` : '<span></span>'}</div><div class="faixa"></div>`;
  const tr = (l: Linha | null, i: number) => l && l.bloqueado
    ? `<tr class="bq"><td class="n">${i}</td><td class="lt">LT-${esc(l.lote)}</td><td class="nm" colspan="${o.apto ? 4 : 3}">FORA DOS SERVIÇOS DA ROMATEC</td></tr>`
    : l
    ? `<tr><td class="n">${i}</td><td class="lt">LT-${esc(l.lote)}<small>${l.vila ? `vila ${esc(l.vila)}` : esc(l.numero)}</small></td><td class="nm"><b>${esc(l.nome)}</b>${l.terra ? `<small>${esc(l.terra)}</small>` : ''}</td>${o.apto ? `<td class="ap">${l.apto ? '<span class="ok">SIM</span>' : '<span class="nao">—</span>'}</td>` : ''}<td class="as"></td><td class="cx"><i></i></td></tr>`
    : `<tr><td class="n">${i}</td><td class="lt"></td><td class="nm"><small>Nome:</small></td>${o.apto ? '<td class="ap"></td>' : ''}<td class="as"></td><td class="cx"><i></i></td></tr>`;
  const paginas: string[] = [];
  for (let k = 0; k < todos.length; k += POR) {
    paginas.push(`<section>${cab}<h1>LISTA DE PRESENÇA</h1><h2>${esc(o.titulo)}</h2>
      <div class="info">${quando ? `<span><b>Data:</b> ${esc(quando)}</span>` : ''}${o.local ? `<span><b>Local:</b> ${esc(o.local)}</span>` : ''}<span>folha ${k / POR + 1} de ${folhas}</span></div>
      <table><thead><tr><th class="n">Nº</th><th class="lt">Lote</th><th class="nm">Associado(a)</th>${o.apto ? '<th class="ap">Apto a<br>receber</th>' : ''}<th class="as">Assinatura</th><th class="cx">Recebeu<br>as vias</th></tr></thead>
      <tbody>${todos.slice(k, k + POR).map((l, j) => tr(l, k + j + 1)).join('')}</tbody></table>
      ${k + POR >= todos.length ? `<div class="rod"><div><div class="ln"></div>Responsável pela entrega — Romatec Consultoria Total</div><div><div class="ln"></div>Presidente da Associação</div></div>
      <p class="obs">${o.apto ? '“Apto a receber” = contrato e taxa dos marcos quitados na emissão desta lista. ' : ''}Quem não sabe assinar: a rogo, com o nome de quem assina e a impressão digital ao lado.</p>` : ''}</section>`);
  }
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Lista de presença — ${esc(p.nome)}</title><style>
    @page { size: A4; margin: 12mm 12mm 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #111; margin: 0; }
    section + section { page-break-before: always; }
    .cab { display: flex; align-items: center; justify-content: space-between; gap: 4mm; padding-bottom: 2mm; }
    .cab .bras { height: 16mm; } .cab .logo { height: 11mm; }
    .ct { text-align: center; flex: 1; } .a1 { font-weight: 800; font-size: 10pt; color: #0C3320; } .a2 { font-size: 8pt; color: #555; margin-top: .8mm; }
    .faixa { height: 1.2mm; background: #0C3320; border-bottom: .7mm solid #C9A84C; margin-bottom: 3mm; }
    h1 { text-align: center; font-size: 14pt; margin: 0; color: #0C3320; letter-spacing: 1pt; }
    h2 { text-align: center; font-size: 10pt; margin: 1mm 0 2mm; }
    .info { display: flex; justify-content: center; gap: 6mm; font-size: 8.5pt; color: #333; margin-bottom: 2.5mm; flex-wrap: wrap; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th { background: #0C3320; color: #fff; font-size: 7.5pt; padding: 1.5mm 1mm; text-transform: uppercase; border: .25mm solid #0C3320; }
    td { border: .25mm solid #999; height: 13.4mm; padding: .8mm 1.2mm; vertical-align: middle; }
    tbody tr:nth-child(even) td { background: #F6F3EA; }
    .n { width: 7mm; text-align: center; } .lt { width: 17mm; text-align: center; font-weight: 700; } .nm { width: 62mm; } .ap { width: 13mm; text-align: center; } .cx { width: 15mm; text-align: center; }
    td small { display: block; font-weight: 400; font-size: 7pt; color: #666; margin-top: .4mm; }
    .nm b { font-size: 8.5pt; }
    .ok { color: #0C6B2E; font-weight: 800; font-size: 8pt; } .nao { color: #999; }
    .cx i { display: inline-block; width: 5mm; height: 5mm; border: .35mm solid #333; border-radius: .6mm; }
    .rod { display: flex; gap: 12mm; margin-top: 12mm; font-size: 8.5pt; text-align: center; page-break-inside: avoid; } .rod > div { flex: 1; } .rod .ln { border-top: .3mm solid #111; margin-bottom: 1mm; }
    tr.bq td { background: #111 !important; color: #fff; border-color: #111; font-weight: 800; letter-spacing: .5pt; font-size: 8pt; }
    .obs { font-size: 7.5pt; color: #555; margin-top: 3mm; }
  </style></head><body>${paginas.join('')}</body></html>`;
}

export async function pdfListaPresenca(projetoId: number, o: OpcoesLista, usuario: string | null): Promise<{ pdf: Buffer; nome: string }> {
  const p = await buscarProjeto(projetoId);
  const ls = await linhas(projetoId, o.apto);
  const m = marcaArquivos(p.codigo);
  const b64 = (buf: Buffer | null, mime: string) => (buf ? `data:${mime};base64,${buf.toString('base64')}` : '');
  const html = htmlLista(p, o, ls, { bras: b64(arquivoBrand(m.brasao), 'image/png'), logo: b64(arquivoBrand('logo_romatec.jpg'), 'image/jpeg') });
  const { htmlToPdf } = await import('../../pdf/htmlToPdf');
  const pdf = await htmlToPdf(html, {
    format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:7pt;font-family:Arial;color:#777;padding:0 12mm;display:flex;justify-content:space-between"><span>Lista de presença — ${esc(p.nome)} · gerado pelo sistema ZAYRA · Romatec Consultoria Total</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
    margin: { top: '12mm', right: '12mm', bottom: '14mm', left: '12mm' },
  });
  await registrarEvento(pool, { projeto_id: projetoId, usuario, tipo: 'LISTA_PRESENCA', dados: { data: o.data, associados: ls.length, bloqueados: ls.filter((l) => l.bloqueado).length, aptos: ls.filter((l) => l.apto).length } });
  return { pdf, nome: `LISTA-PRESENCA-${p.codigo}${o.data ? '-' + o.data : ''}.pdf` };
}
