// v3.193.0 — KML do lote para o associado navegar no celular, sem internet, com o Organic Maps:
// contorno do lote (linha fechada — o Organic Maps desenha linhas; polígono vai junto para o Google Earth)
// + um ponto em cada vértice com o código do marco. Vai junto com o dossiê no WhatsApp, com o passo a passo.
import type { Writable } from 'node:stream';
import type { Archiver } from 'archiver';
import { PaErro } from './erros';
import { pool, rows, exec, registrarEvento } from './paDb';
import { buscarProjeto } from './paRepo';
import { buscarSubdivisao, vinculosParcelas, municipiosDosLotesMapa } from './paMapas';
import { chaveLote, type MunicipioLote } from './municipioLote';
import { pontosColetora, TOL_VERTICE_M } from './paColetora';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const archiver = require('archiver') as (formato: 'zip', opcoes?: { zlib?: { level?: number } }) => Archiver;

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c] as string));
const slug = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

export interface VerticeKml { nome: string; lat: number; lon: number }

// v3.212.0: link curto do Organic Maps (formato ge0 do próprio app: https://omaps.app/<zoom+coord>/<nome>) —
// um toque no WhatsApp abre o app já no lote, sem precisar abrir o arquivo .kml.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function linkOrganicMaps(lat: number, lon: number, nome: string, zoom = 17): string {
  const MAX = 2 ** 30 - 1;
  const z = zoom <= 4 ? 0 : zoom >= 19.75 ? 63 : Math.floor((zoom - 4) * 4);
  const latX = ((lat + 90) / 180) * MAX;
  const latI = latX < 0 ? 0 : latX > MAX ? MAX : Math.floor(latX + 0.5);
  let lo = lon; while (lo >= 180) lo -= 360; while (lo < -180) lo += 360;
  const lonX = ((lo + 180) / 360) * (MAX + 1) + 0.5;
  const lonI = lonX <= 0 || lonX >= MAX + 1 ? 0 : Math.floor(lonX);
  let cod = B64[z];
  for (let i = 0, sh = 27; i < 9; i++, sh -= 3) {
    const a = Math.floor(latI / 2 ** sh) & 7; const b = Math.floor(lonI / 2 ** sh) & 7;
    cod += B64[((a >> 2) & 1) << 5 | ((b >> 2) & 1) << 4 | ((a >> 1) & 1) << 3 | ((b >> 1) & 1) << 2 | (a & 1) << 1 | (b & 1)];
  }
  const n = encodeURIComponent(String(nome).trim().replace(/_/g, ' ').replace(/\s+/g, '_')).replace(/%5F/gi, '_');
  return `https://omaps.app/${cod}${n ? '/' + n : ''}`;
}
/** Centro do lote (média dos vértices — basta para abrir o mapa no lugar certo). */
export function centroVertices(vs: Array<{ lat: number; lon: number }>): { lat: number; lon: number } | null {
  const ok = vs.filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lon));
  if (!ok.length) return null;
  return { lat: ok.reduce((s, v) => s + v.lat, 0) / ok.length, lon: ok.reduce((s, v) => s + v.lon, 0) / ok.length };
}
/** KML do lote (pura — testável). */
export function kmlDoLote(o: { lote: string; titulo: string; descricao: string; vertices: VerticeKml[] }): string {
  const c = (v: VerticeKml) => `${v.lon.toFixed(8)},${v.lat.toFixed(8)},0`;
  const anel = [...o.vertices, o.vertices[0]].map(c).join(' ');
  const pts = o.vertices.map((v, i) => `<Placemark><name>${esc(v.nome)}</name><description>${esc(`Vértice ${i + 1} do LT-${o.lote}`)}</description><styleUrl>#marco</styleUrl><Point><coordinates>${c(v)}</coordinates></Point></Placemark>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(o.titulo)}</name><description>${esc(o.descricao)}</description>
<Style id="limite"><LineStyle><color>ff0000ff</color><width>4</width></LineStyle><PolyStyle><color>3300ff00</color></PolyStyle></Style>
<Style id="marco"><IconStyle><color>ff00d7ff</color><scale>0.9</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>
<Placemark><name>${esc(`Limite do LT-${o.lote}`)}</name><description>${esc(o.descricao)}</description><styleUrl>#limite</styleUrl><LineString><tessellate>1</tessellate><coordinates>${anel}</coordinates></LineString></Placemark>
<Placemark><name>${esc(`Área do LT-${o.lote}`)}</name><styleUrl>#limite</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${anel}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
${pts}
</Document></kml>
`;
}

type Contexto = { p: Awaited<ReturnType<typeof buscarProjeto>>; sub: Awaited<ReturnType<typeof buscarSubdivisao>>; ben: Awaited<ReturnType<typeof vinculosParcelas>>; marcos: Array<{ nome: string; E: number; N: number }>; muns: Record<string, MunicipioLote> | null };
async function contexto(projetoId: number): Promise<Contexto> {
  const p = await buscarProjeto(projetoId);
  const sub = await buscarSubdivisao(projetoId);
  const ben = await vinculosParcelas(projetoId).catch(() => ({} as Awaited<ReturnType<typeof vinculosParcelas>>));
  const d = await pontosColetora(projetoId).catch(() => null);
  const muns = await municipiosDosLotesMapa(projetoId).catch(() => null); // v3.207.0
  return { p, sub, ben, marcos: (d?.pontos ?? []).filter((x) => x.origem === 'LOTE'), muns };
}
function kmlDoContexto(c: Contexto, lote: string): { kml: string; nome: string; link: string | null } {
  const { p, sub, marcos } = c;
  const pc = sub?.parcelas.find((x) => x.lote === lote);
  if (!pc) throw new PaErro('LOTE_NAO_ENCONTRADO', `LT-${lote} não está na subdivisão`, 404);
  const ben = c.ben[lote] ?? null;
  // nome de cada vértice = código do marco no canto (até 3 m); senão o nome do vértice do desenho
  const vertices = pc.perimetro.vertices.map((v) => {
    let melhor: { nome: string; dist: number } | null = null;
    for (const m of marcos) { const dist = Math.hypot(m.E - v.E, m.N - v.N); if (dist <= TOL_VERTICE_M && (!melhor || dist < melhor.dist)) melhor = { nome: m.nome, dist }; }
    return { nome: melhor?.nome ?? v.nome, lat: v.lat, lon: v.lon };
  });
  const area = pc.perimetro.area_ha.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const titulo = `LT-${lote}${ben ? ` — ${ben.nome}` : ''}`;
  const ml = c.muns?.[chaveLote(lote)];
  const descricao = `${p.nome} · ${ml ? ml.nome : `${p.municipio}/${p.uf}`}${ml?.cep ? ` · CEP ${ml.cep}` : ''} · ${area} ha · ${vertices.length} vértices${ben?.denominacao ? ` · ${ben.denominacao}` : ''} · SIRGAS 2000 · Romatec Consultoria Total`;
  const cv = centroVertices(vertices);
  const link = cv ? linkOrganicMaps(cv.lat, cv.lon, `LT-${lote}${ben ? ' ' + ben.nome.split(/\s+/)[0] : ''}`) : null;
  return { link, kml: kmlDoLote({ lote, titulo, descricao, vertices }), nome: `LT-${lote}${ben ? '_' + slug(ben.nome) : ''}_${slug(p.nome.replace(/Projeto de Assentamento/i, 'PA')).replace(/^Pa_/, 'PA_')}.kml` };
}
/** v3.213.0: geometria do lote para a tela "Meu lote" (mapa com GPS) — vértices com o código do marco, área e município. */
export async function geometriaLote(projetoId: number, lote: string) {
  const c = await contexto(projetoId);
  const pc = c.sub?.parcelas.find((x) => x.lote === lote);
  if (!pc) throw new PaErro('LOTE_NAO_ENCONTRADO', `LT-${lote} não está na subdivisão`, 404);
  const vertices = pc.perimetro.vertices.map((v) => {
    let melhor: { nome: string; dist: number } | null = null;
    for (const m of c.marcos) { const dist = Math.hypot(m.E - v.E, m.N - v.N); if (dist <= TOL_VERTICE_M && (!melhor || dist < melhor.dist)) melhor = { nome: m.nome, dist }; }
    return { nome: melhor?.nome ?? v.nome, lat: v.lat, lon: v.lon };
  });
  const ben = c.ben[lote] ?? null;
  const ml = c.muns?.[chaveLote(lote)];
  const cv = centroVertices(vertices);
  // vizinhos: só o contorno (sem nome/área), para o associado se localizar
  const vizinhos = (c.sub?.parcelas ?? []).filter((x) => x.lote !== lote).map((x) => ({ lote: x.lote, anel: x.perimetro.vertices.map((v) => [Number(v.lat.toFixed(7)), Number(v.lon.toFixed(7))] as [number, number]) }));
  return {
    lote, projeto: c.p.nome, municipio: ml ? ml.nome : `${c.p.municipio}/${c.p.uf}`,
    associado: ben?.nome ?? null, chacara: ben?.denominacao ?? null, area_ha: pc.perimetro.area_ha, perimetro_m: (pc.perimetro as { perimetro_m?: number }).perimetro_m ?? null,
    vertices, centro: cv, vizinhos,
    organic: cv ? linkOrganicMaps(cv.lat, cv.lon, `LT-${lote}${ben ? ' ' + ben.nome.split(/\s+/)[0] : ''}`) : null,
  };
}
export async function kmlLote(projetoId: number, lote: string): Promise<{ kml: string; nome: string; link: string | null }> {
  return kmlDoContexto(await contexto(projetoId), lote);
}

const ordemLote = (a: string, b: string) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b);
/** v3.197.0: todos os lotes da subdivisão (com associado, se houver) — para baixar o KML de qualquer lote. */
export async function lotesKml(projetoId: number): Promise<Array<{ lote: string; associado: string | null; lote_vila: string | null; area_ha: number }>> {
  const sub = await buscarSubdivisao(projetoId);
  if (!sub?.parcelas.length) return [];
  const ben = await vinculosParcelas(projetoId).catch(() => ({} as Awaited<ReturnType<typeof vinculosParcelas>>));
  return sub.parcelas.map((pc) => ({ lote: pc.lote, associado: ben[pc.lote]?.nome ?? null, lote_vila: ben[pc.lote]?.lote_vila ?? null, area_ha: pc.perimetro.area_ha }))
    .sort((a, b) => ordemLote(a.lote, b.lote));
}
/** v3.197.0: ZIP com o KML de todos os lotes (ou dos escolhidos), cada um no nome do associado. */
export async function kmlTodosZip(projetoId: number, lotes: string[] | null, destino: Writable): Promise<{ arquivos: number }> {
  const c = await contexto(projetoId);
  const todos = (c.sub?.parcelas ?? []).map((x) => x.lote).sort(ordemLote);
  const sel = lotes && lotes.length ? todos.filter((l) => lotes.includes(l)) : todos;
  if (!sel.length) throw new PaErro('SEM_LOTES', 'Nenhum lote na subdivisão para gerar KML', 404);
  const arqs = sel.map((l) => kmlDoContexto(c, l));
  const zip = archiver('zip', { zlib: { level: 6 } });
  const fim = new Promise<void>((resolve, reject) => { destino.on('close', () => resolve()); destino.on('finish', () => resolve()); zip.on('error', reject); });
  zip.pipe(destino);
  for (const a of arqs) zip.append(Buffer.from(a.kml, 'utf8'), { name: a.nome });
  await zip.finalize();
  await fim;
  return { arquivos: arqs.length };
}
/** Nome do ZIP: KML_Lotes_<codigo do projeto>.zip */
export async function nomeZipKml(projetoId: number): Promise<string> {
  const p = await buscarProjeto(projetoId);
  return `KML_Lotes_${String(p.codigo || 'PA').replace(/[^A-Za-z0-9-]+/g, '_')}.zip`;
}

export const LINK_ORGANIC_ANDROID = 'https://play.google.com/store/apps/details?id=app.organicmaps';
export const LINK_ORGANIC_IPHONE = 'https://apps.apple.com/app/id1567437057';
export function textoKml(nome: string, lote: string, link?: string | null): string {
  const p0 = nome.trim().split(/\s+/)[0] ?? '';
  const primeiro = p0.charAt(0).toUpperCase() + p0.slice(1).toLowerCase();
  return [
    `🗺️ *${primeiro ? primeiro + ', o' : 'O'} mapa do seu lote LT-${lote} no celular — funciona sem internet*`,
    '',
    '1️⃣ Instale o aplicativo gratuito *Organic Maps*:',
    `• Android: ${LINK_ORGANIC_ANDROID}`,
    `• iPhone: ${LINK_ORGANIC_IPHONE}`,
    '2️⃣ Ainda com internet, abra o Organic Maps e baixe o mapa do *Maranhão* (sem isso o mapa fica preto).',
    '3️⃣ Toque no arquivo *.kml* que vem a seguir e escolha *abrir com Organic Maps*.',
    '4️⃣ O *contorno do seu lote* e os *marcos* aparecem no mapa. Com o GPS ligado, você caminha pelo perímetro e confere as divisas, mesmo sem sinal.',
    // v3.212.1: o link ge0 do Organic Maps só carrega um ponto — deixar claro que a divisa vem no .kml
    ...(link ? ['', `📍 *Atalho:* este link marca só o *ponto do meio* do lote (a divisa vem no arquivo .kml): ${link}`] : []),
    '',
    '_Romatec Consultoria Total_',
  ].join('\n');
}

/** Envia o KML ao associado (texto + arquivo) e marca no dossiê. */
export async function enviarKmlLote(projetoId: number, lote: string, numero: string, nome: string, usuario: string | null) {
  const { kml, nome: arq, link } = await kmlLote(projetoId, lote);
  const wa = await import('./paWhatsapp');
  await wa.enviarDocumentoNumero(numero, Buffer.from(kml, 'utf8'), arq, textoKml(nome, lote, link));
  await exec(pool, 'UPDATE pa_dossies SET kml_enviado_em = NOW() WHERE projeto_id = ? AND lote = ?', [projetoId, lote]).catch(() => undefined);
  await registrarEvento(pool, { projeto_id: projetoId, associado_id: null, usuario, tipo: 'DOSSIE_KML_ENVIADO', dados: { lote, arquivo: arq } });
  return { lote, arquivo: arq };
}

/** Reenvio em lote: dossiês já enviados/entregues que ainda não receberam o KML (fila anti-bloqueio, em segundo plano). */
let reenvioRodando = false;
export async function reenviarKmlFinalizados(projetoId: number, usuario: string | null) {
  if (reenvioRodando) throw new PaErro('ENVIO_EM_ANDAMENTO', 'O envio dos KML já está em andamento — aguarde terminar', 409);
  const ds = await rows(pool, `SELECT d.lote, a.nome, a.whatsapp_numero FROM pa_dossies d JOIN pa_associados a ON a.id = d.associado_id
    WHERE d.projeto_id = ? AND d.status IN ('ENVIADO','ENTREGUE') AND d.kml_enviado_em IS NULL AND a.whatsapp_status = 'VALIDO' AND a.whatsapp_numero IS NOT NULL ORDER BY CAST(d.lote AS UNSIGNED)`, [projetoId]);
  if (!ds.length) return { fila: 0, lotes: [] as string[] };
  reenvioRodando = true;
  void (async () => {
    let ok = 0; const falhas: string[] = [];
    try {
      for (const d of ds) {
        try { await enviarKmlLote(projetoId, String(d.lote), String(d.whatsapp_numero), String(d.nome), usuario); ok++; }
        catch (e) { falhas.push(`LT-${d.lote}: ${(e as Error).message.slice(0, 120)}`); console.warn('[pa-kml]', d.lote, (e as Error).message); }
      }
      const { numeroCeo } = await import('./paDossie');
      const wa = await import('./paWhatsapp');
      await wa.enviarWhatsAppNumero(numeroCeo(), `🗺️ KML dos lotes finalizados: *${ok}* de ${ds.length} enviado(s).${falhas.length ? `\n⚠️ ${falhas.join(' | ').slice(0, 900)}` : ''}`).catch(() => undefined);
    } finally { reenvioRodando = false; }
  })();
  return { fila: ds.length, lotes: ds.map((d) => String(d.lote)) };
}
