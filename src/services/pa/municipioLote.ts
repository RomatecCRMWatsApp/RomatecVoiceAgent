// v3.207.0 — Município e CEP de cada lote de produção pelo mapa de divisa municipal (MT-03).
// O PA Salete Moreno fica parte em Açailândia/MA e parte em Itinga do Maranhão/MA: toda peça técnica
// do lote (mapa, memorial descritivo, planta/memorial SIGEF, capa, capa final, KML, protocolo) tem que
// sair com o município onde o lote está. Lote cortado pela divisa fica no município da maior área.
// Funções puras, sem banco.
import type { DadosMapaPA } from './mapasPdf';

/** CEP geral (zona rural) por código IBGE. Fonte: Correios — faixas 65930-000 (Açailândia) e 65939-000 a 65939-999 (Itinga). */
export const CEP_POR_IBGE: Readonly<Record<string, string>> = {
  '2100055': '65930-000', // Açailândia/MA
  '2105427': '65939-000', // Itinga do Maranhão/MA
};

export interface MunicipioLote {
  /** "Itinga do Maranhão/MA" */
  nome: string;
  /** "Itinga do Maranhão" */
  municipio: string;
  uf: string;
  ibge: string | null;
  /** "65939-000" */
  cep: string | null;
  /** cortado pela divisa (área relevante nos dois municípios) */
  dividido: boolean;
  /** área do lote em cada município (m²), na ordem de `nomes` — só quando dividido */
  partes?: Array<{ nome: string; area_m2: number; pct: number }>;
  /** de onde veio: mapa de divisa ou município do projeto (sem divisa cadastrada) */
  origem: 'DIVISA' | 'PROJETO';
}

const fmtCep = (v: string | null | undefined): string | null => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : null;
};

/** "Itinga do Maranhão/MA" → { municipio, uf }. */
export function separarMunicipio(nome: string, ufPadrao = 'MA'): { municipio: string; uf: string } {
  const m = String(nome).trim().match(/^(.*?)\s*[/-]\s*([A-Z]{2})$/);
  return m ? { municipio: m[1].trim(), uf: m[2] } : { municipio: String(nome).trim(), uf: ufPadrao };
}

/** "5", "05", "LT-05" → "05" (chave da subdivisão). */
export const chaveLote = (lote: string): string => {
  const m = String(lote).trim().match(/^(?:LT\s*-?\s*)?0*(\d+)([A-Z]?)$/i);
  return m ? m[1].padStart(2, '0') + m[2].toUpperCase() : String(lote).trim();
};

export interface EntradaMunicipios {
  municipios: Array<{ nome: string; ibge: string | null }>;
  municipio_do_lote: Record<string, number>;
  lotes_divididos: Array<{ lote: string; por_municipio: number[] }>;
}

/** Município de cada lote (chave = lote da subdivisão, ex. "05"). */
export function montarMunicipiosLotes(e: EntradaMunicipios): Record<string, MunicipioLote> {
  const div = new Map(e.lotes_divididos.map((l) => [l.lote, l.por_municipio]));
  const out: Record<string, MunicipioLote> = {};
  for (const [lote, idx] of Object.entries(e.municipio_do_lote)) {
    const m = e.municipios[idx];
    if (!m) continue;
    const { municipio, uf } = separarMunicipio(m.nome);
    const v = div.get(lote);
    const tot = v ? v.reduce((a, b) => a + b, 0) : 0;
    out[chaveLote(lote)] = {
      nome: `${municipio}/${uf}`, municipio, uf, ibge: m.ibge, cep: m.ibge ? CEP_POR_IBGE[m.ibge] ?? null : null,
      dividido: !!v, origem: 'DIVISA',
      ...(v ? { partes: v.map((a, i) => ({ nome: e.municipios[i]?.nome ?? `Município ${i + 1}`, area_m2: Math.round(a * 100) / 100, pct: tot ? Math.round((a / tot) * 10000) / 100 : 0 })) } : {}),
    };
  }
  return out;
}

/** Sem divisa (ou lote fora dela): município do projeto. */
export function municipioDoProjeto(p: { municipio: string; uf: string; cep_padrao?: string | null }): MunicipioLote {
  return { nome: `${p.municipio}/${p.uf}`, municipio: p.municipio, uf: p.uf, ibge: null, cep: fmtCep(p.cep_padrao), dividido: false, origem: 'PROJETO' };
}

/** Cabeçalho dos mapas com o município do lote no lugar do município do projeto. */
export function cabecalhoDoLote(d: DadosMapaPA, m: Pick<MunicipioLote, 'municipio' | 'uf'> | null | undefined): DadosMapaPA {
  return m ? { ...d, projeto: { ...d.projeto, municipio: m.municipio, uf: m.uf } } : d;
}

/** "Itinga do Maranhão/MA · CEP 65939-000" */
export const municipioComCep = (m: Pick<MunicipioLote, 'nome' | 'cep'>): string => (m.cep ? `${m.nome} · CEP ${m.cep}` : m.nome);
