// v3.207.0 — Relatório dos lotes de produção por município (mapa de divisa MT-03: Açailândia × Itinga do Maranhão),
// com o CEP de cada um e a situação das peças técnicas já emitidas (para reimprimir as que saíram com o
// município errado). Montagem do HTML é pura (testável); a leitura do banco fica em dadosRelatorioMunicipios.
import { pool, rows } from './paDb';
import { buscarProjeto } from './paRepo';
import { buscarSubdivisao, vinculosParcelas, municipiosDosLotesMapa, dadosCabecalho } from './paMapas';
import { cabecalho, pdfDeHtml, type DadosMapaPA } from './mapasPdf';
import { chaveLote, municipioDoProjeto, type MunicipioLote } from './municipioLote';
import { haParaAlqueires } from './unidades';

export interface LinhaRelatorio {
  lote: string; associado: string | null; denominacao: string | null; area_ha: number;
  municipio: MunicipioLote;
  /** peças já emitidas antes da correção (dossiê enviado/entregue/assinado) */
  emitido: boolean;
  situacao: string;
}
export interface GrupoRelatorio { nome: string; cep: string | null; ibge: string | null; lotes: LinhaRelatorio[]; area_ha: number }
export interface RelatorioMunicipios { grupos: GrupoRelatorio[]; divididos: LinhaRelatorio[]; reimprimir: LinhaRelatorio[]; sem_divisa: boolean; total: number }

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const f4 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const f2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ordemLote = (a: { lote: string }, b: { lote: string }) => a.lote.localeCompare(b.lote, 'pt-BR', { numeric: true });

/** Agrupa os lotes por município (pura). O município do projeto (sede) vem primeiro só se não houver outro critério: ordena por nome. */
export function agruparPorMunicipio(linhas: LinhaRelatorio[], semDivisa = false): RelatorioMunicipios {
  const mapa = new Map<string, GrupoRelatorio>();
  for (const l of linhas) {
    const g = mapa.get(l.municipio.nome) ?? { nome: l.municipio.nome, cep: l.municipio.cep, ibge: l.municipio.ibge, lotes: [], area_ha: 0 };
    g.lotes.push(l); g.area_ha += l.area_ha;
    mapa.set(l.municipio.nome, g);
  }
  const grupos = [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  grupos.forEach((g) => { g.lotes.sort(ordemLote); g.area_ha = Math.round(g.area_ha * 10000) / 10000; });
  return {
    grupos, divididos: linhas.filter((l) => l.municipio.dividido).sort(ordemLote),
    reimprimir: linhas.filter((l) => l.emitido && l.municipio.origem === 'DIVISA' && !/^Açailândia/i.test(l.municipio.nome)).sort(ordemLote),
    sem_divisa: semDivisa, total: linhas.length,
  };
}

/** HTML do relatório (A4, pura). */
export function htmlRelatorioMunicipios(d: DadosMapaPA, r: RelatorioMunicipios, geradoEm: string): string {
  const resumo = r.grupos.map((g) => `<div class="q"><span>${esc(g.nome)}</span><b>${g.lotes.length} lote(s)</b>${f4(g.area_ha)} ha · ${f4(haParaAlqueires(g.area_ha))} alq.<br>CEP <b style="display:inline;font-size:9.5pt">${esc(g.cep ?? '—')}</b>${g.ibge ? ` · IBGE ${esc(g.ibge)}` : ''}</div>`).join('');
  const tabela = (g: GrupoRelatorio) => `<h2>${esc(g.nome)} — CEP ${esc(g.cep ?? '—')} · ${g.lotes.length} lote(s)</h2>
    <table><thead><tr><th>Lote</th><th>Associado(a)</th><th>Denominação</th><th class="n">Área (ha)</th><th>Município / CEP</th><th>Peças técnicas</th></tr></thead><tbody>
    ${g.lotes.map((l) => `<tr${l.municipio.dividido ? ' class="div"' : ''}><td><b>LT-${esc(l.lote)}</b></td><td>${esc(l.associado ?? '—')}</td><td>${esc(l.denominacao ?? '—')}</td><td class="n">${f4(l.area_ha)}</td>
      <td>${esc(l.municipio.nome)}<br><small>CEP ${esc(l.municipio.cep ?? '—')}${l.municipio.dividido ? ' · cortado pela divisa' : ''}</small></td><td class="sit">${esc(l.situacao)}</td></tr>`).join('')}
    <tr class="tot"><td colspan="3"><b>Total ${esc(g.nome)}</b></td><td class="n"><b>${f4(g.area_ha)}</b></td><td colspan="2">${f4(haParaAlqueires(g.area_ha))} alqueires</td></tr>
    </tbody></table>`;
  const divididos = r.divididos.length ? `<h2>Lotes cortados pela divisa municipal</h2>
    <p class="nota">O lote fica no município onde está a <b>maior parte da área</b>. Áreas aproximadas pela divisa IBGE (1:250.000, precisão ±125 m).</p>
    <table><thead><tr><th>Lote</th><th>Associado(a)</th><th>Município adotado</th><th>Partes</th></tr></thead><tbody>
    ${r.divididos.map((l) => `<tr><td><b>LT-${esc(l.lote)}</b></td><td>${esc(l.associado ?? '—')}</td><td>${esc(l.municipio.nome)}</td><td>${(l.municipio.partes ?? []).map((p) => `${esc(p.nome)}: ${f2(p.area_m2 / 10000)} ha (${f2(p.pct)} %)`).join('<br>')}</td></tr>`).join('')}
    </tbody></table>` : '';
  const reimp = r.reimprimir.length ? `<div class="alerta"><b>Reimprimir (${r.reimprimir.length}):</b> estes lotes ficam em Itinga do Maranhão/MA e já tiveram peças emitidas com o município do projeto (Açailândia/MA). Gere de novo o dossiê/capa/mapa/memorial no sistema — já saem corrigidos — e substitua as vias impressas:
    <b>${r.reimprimir.map((l) => `LT-${esc(l.lote)}`).join(', ')}</b>.</div>` : '';
  return `<!doctype html><html lang="pt-br"><head><meta charset="utf-8"><title>Lotes por município — ${esc(d.projeto.nome)}</title><style>
    @page{size:A4;margin:10mm}*{box-sizing:border-box}body{margin:0;font-family:'Liberation Sans',Arial,sans-serif;color:#1C1C18;font-size:9pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .cab{display:flex;align-items:center;gap:4mm;background:linear-gradient(120deg,#0C3320,#14472B);color:#fff;border-radius:2.5mm;padding:3mm 4mm;border-bottom:1.2mm solid #C9A84C}
    .cab .lg{background:#fff;border-radius:1.5mm;padding:1mm 2mm;height:13mm;display:flex;align-items:center}.cab .lg img{height:11mm}.cab .em{height:15mm;width:15mm;border-radius:50%;background:#fff;padding:.5mm}
    .cab h1{margin:0;font-size:13pt}.cab .s{color:#E3D19A;font-size:8pt;margin-top:.8mm}.cab .t{flex:1}
    h2{color:#0C3320;font-size:11pt;margin:5mm 0 2mm;border-bottom:.6mm solid #C9A84C;padding-bottom:1mm}
    table{width:100%;border-collapse:collapse;font-size:8.4pt}th{background:#0C3320;color:#fff;padding:1.4mm;text-align:left}td{border-bottom:1px solid #E3DCC6;padding:1.3mm;vertical-align:top}
    td.n,th.n{text-align:right}td:first-child{white-space:nowrap}tr.div td{background:#FFF6E5}tr.tot td{background:#F4F1E8}td.sit{font-size:7.8pt;color:#444}small{color:#6A6656}
    .quadros{display:flex;gap:3mm;margin-top:3mm}.q{flex:1;border:1px solid #C9A84C;border-radius:2mm;padding:2.5mm 3mm;background:#FBF8EE}.q span{display:block;font-size:7.5pt;color:#6A6656;text-transform:uppercase;font-weight:700}.q b{display:block;font-size:12pt;color:#0C3320}
    .nota{font-size:8pt;color:#555;margin:1mm 0 2mm}.alerta{border:1px solid #E0A33A;background:#FFF4E0;border-radius:2mm;padding:2.5mm 3mm;margin-top:3mm;font-size:8.6pt}
    .rod{margin-top:5mm;font-size:7.5pt;color:#6A6656;border-top:1px solid #E3DCC6;padding-top:1.5mm}
  </style></head><body>
    ${cabecalho(d, 'RELATÓRIO DE LOTES POR MUNICÍPIO — DIVISA MUNICIPAL')}
    ${r.sem_divisa ? '<div class="alerta">Este PA não tem mapa de divisa municipal cadastrado: todos os lotes foram considerados no município do projeto.</div>' : ''}
    <div class="quadros">${resumo}<div class="q"><span>Total</span><b>${r.total} lote(s)</b>${r.divididos.length} cortado(s) pela divisa</div></div>
    ${reimp}
    ${r.grupos.map(tabela).join('')}
    ${divididos}
    <div class="rod">Critério: lote de produção atribuído ao município onde está a maior área, pelo cruzamento da subdivisão GNSS (SIRGAS 2000 / UTM 23S) com a linha da divisa intermunicipal do IBGE (mapa MT-03). CEP geral da zona rural de cada município (Correios). Responsável técnico: ${esc(d.rt.nome)} — ${esc(d.rt.registro)}. Gerado em ${esc(geradoEm)} pelo sistema ZAYRA · Romatec Consultoria Total.</div>
  </body></html>`;
}

const SIT: Record<string, string> = { AGUARDANDO_PAGAMENTO: 'Dossiê aguardando pagamento', PRONTO: 'Dossiê pronto (não enviado)', ENVIADO: 'Dossiê enviado no WhatsApp', ENTREGUE: 'Vias entregues' };

export async function dadosRelatorioMunicipios(projetoId: number): Promise<{ d: DadosMapaPA; r: RelatorioMunicipios; codigo: string }> {
  const p = await buscarProjeto(projetoId);
  const [sub, vinc, muns, ds] = await Promise.all([
    buscarSubdivisao(projetoId), vinculosParcelas(projetoId), municipiosDosLotesMapa(projetoId),
    rows(pool, 'SELECT lote, status, enviado_em, entregue_em, assinado_em, via_assinada_enviada_em FROM pa_dossies WHERE projeto_id = ?', [projetoId]).catch(() => []),
  ]);
  const doss = new Map(ds.map((x) => [chaveLote(String(x.lote)), x]));
  const padrao = municipioDoProjeto(p);
  const linhas: LinhaRelatorio[] = (sub?.parcelas ?? []).map((pc) => {
    const k = chaveLote(pc.lote);
    const m = muns?.[k] ?? padrao;
    const dz = doss.get(k);
    const emitido = !!dz && (!!dz.enviado_em || !!dz.entregue_em || !!dz.assinado_em || !!dz.via_assinada_enviada_em || dz.status === 'ENVIADO' || dz.status === 'ENTREGUE');
    const base = dz ? SIT[String(dz.status)] ?? String(dz.status) : 'Sem dossiê';
    const situacao = emitido && m.origem === 'DIVISA' && !/^Açailândia/i.test(m.nome) ? `${base}${dz?.assinado_em ? ' · via assinada' : ''} — REIMPRIMIR (saiu como ${padrao.nome})` : `${base}${dz?.assinado_em ? ' · via assinada' : ''}`;
    return { lote: pc.lote, associado: vinc[pc.lote]?.nome ?? null, denominacao: vinc[pc.lote]?.denominacao ?? null, area_ha: pc.perimetro.area_ha, municipio: m, emitido, situacao };
  });
  return { d: dadosCabecalho(p), r: agruparPorMunicipio(linhas, !muns), codigo: p.codigo };
}

export async function pdfRelatorioMunicipios(projetoId: number): Promise<{ pdf: Buffer; nome: string }> {
  const { d, r, codigo } = await dadosRelatorioMunicipios(projetoId);
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return { pdf: await pdfDeHtml(htmlRelatorioMunicipios(d, r, agora)), nome: `RELATORIO-LOTES-POR-MUNICIPIO-${codigo}.pdf` };
}
