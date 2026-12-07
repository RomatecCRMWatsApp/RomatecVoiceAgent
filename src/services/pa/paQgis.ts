// v3.218.0 — Pacote QGIS do PA: um ZIP pronto para abrir no QGIS (e para o Claude comandar o QGIS via QGIS MCP).
// Leva os lotes (polígonos com associado, área, município, situação financeira, dossiê), os marcos (pontos com
// código), as demais camadas (perímetro, vila, estradas, reserva…) em GeoJSON WGS84 + um script PyQGIS que monta o
// projeto já colorido por situação, com rótulos, satélite Esri ao fundo e SIRGAS 2000 / UTM do projeto.
// Sem CPF e sem telefone (LGPD) — o arquivo pode ir para o computador do escritório e para o Claude Desktop.
import type { Writable } from 'node:stream';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import type { Archiver } from 'archiver';
import { PaErro } from './erros';
import { pool, rows, num } from './paDb';
import { buscarProjeto } from './paRepo';
import { buscarSubdivisao, vinculosParcelas, municipiosDosLotesMapa, geojsonSubdivisao } from './paMapas';
import { chaveLote, type MunicipioLote } from './municipioLote';
import { pontosColetora, TOL_VERTICE_M, type PontoColetora } from './paColetora';
import { foraDosServicos } from './paBloqueioFinanceiro';
import { extratoAssociados } from './paCaixa';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const archiver = require('archiver') as (formato: 'zip', opcoes?: { zlib?: { level?: number } }) => Archiver;

export type SituacaoQgis = 'FORA' | 'SEM_ASSOCIADO' | 'QUITADO' | 'EM_DIA' | 'EM_ATRASO' | 'SEM_PLANO' | 'VINCULADO';
export const ROTULO_SITUACAO: Record<SituacaoQgis, string> = {
  FORA: 'Fora dos serviços da Romatec', SEM_ASSOCIADO: 'Sem associado vinculado', QUITADO: 'Quitado',
  EM_DIA: 'Parcela em aberto (em dia)', EM_ATRASO: 'Em atraso', SEM_PLANO: 'Sem plano de pagamento', VINCULADO: 'Com associado',
};

/** Chave numérica do lote ("05", "5", "LT-05" → "5"); texto quando não é número. */
export const nLote = (s: string): string => { const t = String(s).replace(/^LT-?/i, '').trim(); const n = parseInt(t, 10); return Number.isFinite(n) && String(n) === t.replace(/^0+(?=\d)/, '') ? String(n) : t.toUpperCase(); };
const r7 = (v: number) => Math.round(v * 1e7) / 1e7;
const r2 = (v: number) => Math.round(v * 100) / 100;
const fechar = (c: number[][]) => (c.length && (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1]) ? [...c, c[0]] : c);
const primeiroUltimo = (nome: string | null) => { const p = String(nome ?? '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0] ?? ''; };

export function situacaoLote(o: { bloqueado: boolean; vinculado: boolean; fin: { situacao: string } | null; comFinanceiro: boolean }): SituacaoQgis {
  if (o.bloqueado) return 'FORA';
  if (!o.vinculado) return 'SEM_ASSOCIADO';
  if (!o.comFinanceiro) return 'VINCULADO';
  const s = o.fin?.situacao;
  return s === 'QUITADO' || s === 'EM_DIA' || s === 'EM_ATRASO' ? s : 'SEM_PLANO';
}

export interface EntradaQgis {
  parcelas: Array<{ lote: string; area_ha: number; area_util_ha?: number | null; perimetro_m?: number | null; vertices: Array<{ nome: string; E: number; N: number; lat: number; lon: number }> }>;
  beneficiarios: Record<string, { associado_id: number; nome: string; denominacao?: string | null; lote_vila: string }>;
  numeros: Map<number, string>;
  fora: Set<string>;
  financeiro: Map<number, { situacao: string; em_aberto: number; vencido: number }> | null;
  municipios: Record<string, MunicipioLote> | null;
  dossies: Map<string, { status: string; impresso: boolean }>;
  marcos: PontoColetora[];
  outras: Array<Record<string, unknown>>;
}

type FC = { type: 'FeatureCollection'; name: string; features: Array<Record<string, unknown>> };

/** Monta as três camadas (pura — testável). */
export function montarCamadasQgis(e: EntradaQgis): { lotes: FC; marcos: FC; outras: FC; resumo: Record<string, number> } {
  const marcosLote = e.marcos.filter((m) => m.origem === 'LOTE');
  const resumo: Record<string, number> = {};
  const ordem = (a: string, b: string) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b);
  const lotes = [...e.parcelas].sort((a, b) => ordem(a.lote, b.lote)).map((pc) => {
    const b = e.beneficiarios[pc.lote] ?? null;
    const fin = b && e.financeiro ? e.financeiro.get(b.associado_id) ?? null : null;
    const sit = situacaoLote({ bloqueado: e.fora.has(nLote(pc.lote)), vinculado: !!b, fin, comFinanceiro: !!e.financeiro });
    resumo[sit] = (resumo[sit] ?? 0) + 1;
    const ml = e.municipios?.[chaveLote(pc.lote)];
    const ds = e.dossies.get(nLote(pc.lote));
    // nome do vértice = código do marco no canto (até TOL_VERTICE_M), igual ao KML
    const nomes = pc.vertices.map((v) => {
      let melhor: { nome: string; d: number } | null = null;
      for (const m of marcosLote) { const d = Math.hypot(m.E - v.E, m.N - v.N); if (d <= TOL_VERTICE_M && (!melhor || d < melhor.d)) melhor = { nome: m.nome, d }; }
      return melhor?.nome ?? v.nome;
    });
    const props: Record<string, unknown> = {
      lote: pc.lote, rotulo: `LT-${pc.lote}`,
      associado: b?.nome ?? null, associado_curto: b ? primeiroUltimo(b.nome) : null, num_associado: b ? e.numeros.get(b.associado_id) ?? null : null,
      lote_vila: b?.lote_vila ?? null, chacara: b?.denominacao ?? null,
      area_ha: r7(pc.area_ha), area_util_ha: pc.area_util_ha == null ? null : r7(pc.area_util_ha), perimetro_m: pc.perimetro_m == null ? null : r2(pc.perimetro_m),
      municipio: ml?.nome ?? null, cep: ml?.cep ?? null,
      situacao: sit, situacao_txt: ROTULO_SITUACAO[sit],
      dossie: ds?.status ?? null, dossie_impresso: ds ? (ds.impresso ? 'SIM' : 'NAO') : null,
      vertices: nomes.join(' '), n_vertices: nomes.length,
    };
    if (e.financeiro) { props.em_aberto = fin ? r2(fin.em_aberto) : null; props.vencido = fin ? r2(fin.vencido) : null; }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [fechar(pc.vertices.map((v) => [r7(v.lon), r7(v.lat)]))] }, properties: props };
  });
  const marcos = e.marcos.map((m) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [r7(m.lon), r7(m.lat)] },
    properties: { nome: m.nome, tipo: m.tipo, origem: m.origem, lotes: m.lotes.map((l) => `LT-${l}`).join(' '), existente: m.existente ? 'SIM' : 'NAO', e_utm: Math.round(m.E * 1000) / 1000, n_utm: Math.round(m.N * 1000) / 1000 },
  }));
  return {
    lotes: { type: 'FeatureCollection', name: 'lotes', features: lotes },
    marcos: { type: 'FeatureCollection', name: 'marcos', features: marcos },
    outras: { type: 'FeatureCollection', name: 'outras_camadas', features: e.outras },
    resumo,
  };
}

/** EPSG do SIRGAS 2000 / UTM do fuso (sul: 31977…31985 = fusos 17…25 S). */
export const epsgSirgas = (fuso: number, hem: 'S' | 'N'): number => (hem === 'S' && fuso >= 17 && fuso <= 25 ? 31960 + fuso : hem === 'N' && fuso >= 17 && fuso <= 22 ? 31954 + fuso : 4674);

function lerScript(nome: string): string {
  const f = [path.resolve(__dirname, '../../public/qgis', nome), path.resolve(process.cwd(), 'dist/public/qgis', nome), path.resolve(process.cwd(), 'src/public/qgis', nome)].find((c) => existsSync(c));
  if (!f) throw new PaErro('SCRIPT_QGIS_AUSENTE', `Arquivo ${nome} do pacote QGIS não encontrado no servidor`, 500);
  return readFileSync(f, 'utf8');
}

export function leiaMe(o: { projeto: string; pasta: string; resumo: Record<string, number>; comFinanceiro: boolean; geradoEm: string }): string {
  const linhas = Object.entries(o.resumo).map(([k, v]) => `   - ${ROTULO_SITUACAO[k as SituacaoQgis] ?? k}: ${v}`).join('\r\n');
  return [
    `PACOTE QGIS — ${o.projeto}`,
    `Gerado pelo ZAYRA em ${o.geradoEm} · Romatec Consultoria Total`,
    '',
    'CONTEÚDO',
    '  lotes.geojson          lotes de produção (associado, área, município, situação, dossiê)',
    '  marcos.geojson         marcos com código (M-001…), tipo e lotes de cada marco',
    '  outras_camadas.geojson perímetro do PA, vila, estradas, reserva e demais camadas do DXF',
    '  projeto.json           nome do projeto e sistema de coordenadas (SIRGAS 2000 / UTM)',
    '  montar_projeto.py      monta tudo no QGIS, colorido e rotulado, com satélite ao fundo',
    '',
    'SITUAÇÃO DOS LOTES',
    linhas || '   (sem lotes)',
    o.comFinanceiro ? '' : '   (sem dados financeiros: seu perfil não vê o financeiro)',
    '',
    'COMO ABRIR NO QGIS (SEM CLAUDE)',
    `  1. Descompacte este ZIP numa pasta (ex.: Documentos\\QGIS\\${o.pasta}).`,
    '  2. QGIS › Complementos › Terminal Python › botão "Mostrar editor" › Abrir script › montar_projeto.py › Executar.',
    '  3. Pronto: camadas coloridas por situação, rótulo LT-NN + nome, marcos, satélite. O projeto é salvo na mesma pasta.',
    '',
    'COM O CLAUDE DESKTOP + QGIS MCP (servidor ligado em Complementos › QGIS MCP › Start Server)',
    `  "Define PASTA = r'C:\\...\\${o.pasta}' e roda o script montar_projeto.py dessa pasta no QGIS"`,
    '  "Quantos lotes estão em atraso? Lista com associado e valor vencido."',
    '  "Calcula a área de cada lote em SIRGAS 2000 UTM e compara com o area_ha da tabela."',
    '  "Mostra só os lotes do município de Itinga e exporta a lista em CSV."',
    '  "Dá zoom no LT-22 e gera uma imagem do mapa em PNG."',
    '  "Quais marcos não estão ligados a nenhum lote?"',
    '',
    'Coordenadas: GeoJSON em WGS84 (padrão do formato); o projeto do QGIS usa SIRGAS 2000 / UTM do PA.',
    'Sem CPF e sem telefone dos associados (LGPD).',
    '',
  ].join('\r\n');
}

/** Gera o ZIP do pacote QGIS no destino (resposta HTTP). */
export async function pacoteQgisZip(projetoId: number, comFinanceiro: boolean, destino: Writable): Promise<{ lotes: number; marcos: number }> {
  const p = await buscarProjeto(projetoId);
  const sub = await buscarSubdivisao(projetoId);
  if (!sub?.parcelas.length) throw new PaErro('SEM_LOTES', 'Envie primeiro o DXF da subdivisão (lotes) para gerar o pacote QGIS', 404);
  const [ben, muns, col, fora, geo, ds, ext] = await Promise.all([
    vinculosParcelas(projetoId).catch(() => ({} as Awaited<ReturnType<typeof vinculosParcelas>>)),
    municipiosDosLotesMapa(projetoId).catch(() => null),
    pontosColetora(projetoId).catch(() => null),
    foraDosServicos(projetoId).catch(() => []),
    geojsonSubdivisao(projetoId).catch(() => null),
    rows(pool, 'SELECT lote, status, impresso_em FROM pa_dossies WHERE projeto_id = ?', [projetoId]).catch(() => []),
    comFinanceiro ? extratoAssociados(projetoId).catch(() => null) : Promise.resolve(null),
  ]);
  const aids = Object.values(ben).map((b) => b.associado_id);
  const nums = aids.length ? await rows(pool, `SELECT id, numero FROM pa_associados WHERE id IN (${aids.map(() => '?').join(',')})`, aids).catch(() => []) : [];
  const camadas = montarCamadasQgis({
    parcelas: sub.parcelas.map((pc) => ({ lote: pc.lote, area_ha: pc.perimetro.area_ha, area_util_ha: pc.area_util_ha ?? null, perimetro_m: (pc.perimetro as { perimetro_m?: number }).perimetro_m ?? null, vertices: pc.perimetro.vertices })),
    beneficiarios: ben,
    numeros: new Map(nums.map((r) => [num(r.id), String(r.numero ?? '')])),
    fora: new Set(fora.map((f) => nLote(f.lote))),
    financeiro: ext ? new Map(ext.lista.map((x) => [x.associado_id, { situacao: x.situacao, em_aberto: x.em_aberto, vencido: x.vencido }])) : null,
    municipios: muns,
    dossies: new Map(ds.map((d) => [nLote(String(d.lote)), { status: String(d.status ?? ''), impresso: !!d.impresso_em }])),
    marcos: col?.pontos ?? [],
    outras: ((geo?.features ?? []) as Array<Record<string, unknown>>).filter((f) => (f.properties as { tipo?: string } | undefined)?.tipo !== 'LOTE'),
  });
  const pasta = `QGIS_${String(p.codigo || 'PA').replace(/[^A-Za-z0-9-]+/g, '_')}`;
  const geradoEm = new Date().toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' });
  const cfg = { projeto: p.nome, codigo: p.codigo ?? null, municipio: `${p.municipio}/${p.uf}`, epsg: epsgSirgas(sub.fuso, sub.hemisferio), fuso: sub.fuso, hemisferio: sub.hemisferio, gerado_em: geradoEm, com_financeiro: comFinanceiro, resumo: camadas.resumo };

  const zip = archiver('zip', { zlib: { level: 6 } });
  const fim = new Promise<void>((resolve, reject) => { destino.on('close', () => resolve()); destino.on('finish', () => resolve()); zip.on('error', reject); });
  zip.pipe(destino);
  const js = (o: unknown) => Buffer.from(JSON.stringify(o), 'utf8');
  zip.append(js(camadas.lotes), { name: `${pasta}/lotes.geojson` });
  zip.append(js(camadas.marcos), { name: `${pasta}/marcos.geojson` });
  zip.append(js(camadas.outras), { name: `${pasta}/outras_camadas.geojson` });
  zip.append(Buffer.from(JSON.stringify(cfg, null, 2), 'utf8'), { name: `${pasta}/projeto.json` });
  zip.append(Buffer.from(lerScript('montar_projeto.py'), 'utf8'), { name: `${pasta}/montar_projeto.py` });
  zip.append(Buffer.from(leiaMe({ projeto: p.nome, pasta, resumo: camadas.resumo, comFinanceiro, geradoEm }), 'utf8'), { name: `${pasta}/LEIA-ME.txt` });
  await zip.finalize();
  await fim;
  return { lotes: camadas.lotes.features.length, marcos: camadas.marcos.features.length };
}

export async function nomeZipQgis(projetoId: number): Promise<string> {
  const p = await buscarProjeto(projetoId);
  return `QGIS_${String(p.codigo || 'PA').replace(/[^A-Za-z0-9-]+/g, '_')}.zip`;
}
