// v3.207.0 — município/CEP de cada lote pela divisa (Açailândia × Itinga) e relatório por município.
import { describe, it, expect } from 'vitest';
import { calcularDivisa } from '../services/pa/divisa';
import { DIVISA_SALETE_MORENO } from '../services/pa/seeds/divisaSaleteMoreno';
import { montarMunicipiosLotes, chaveLote, separarMunicipio, municipioDoProjeto, cabecalhoDoLote, CEP_POR_IBGE, type MunicipioLote } from '../services/pa/municipioLote';
import { agruparPorMunicipio, htmlRelatorioMunicipios, type LinhaRelatorio } from '../services/pa/paRelatorioMunicipios';
import { htmlSubdivisao, type DadosMapaPA } from '../services/pa/mapasPdf';

const quadrado = (cx: number, cy: number, r = 150) => [{ x: cx - r, y: cy - r }, { x: cx + r, y: cy - r }, { x: cx + r, y: cy + r }, { x: cx - r, y: cy + r }];
const perimetro = DIVISA_SALETE_MORENO.perimetro_pdf!.map(([x, y]) => ({ x, y }));
const [itinga, acai] = DIVISA_SALETE_MORENO.municipios;

describe('município do lote pela divisa MT-03', () => {
  const r = calcularDivisa(perimetro, DIVISA_SALETE_MORENO, {
    lotes: [
      { lote: '05', pts: quadrado(itinga.ref[0], itinga.ref[1]) },
      { lote: '22', pts: quadrado(acai.ref[0], acai.ref[1]) },
      // atravessa a linha da divisa (vértice 252951.91, 9510325.23), com mais área do lado de Açailândia
      { lote: '30', pts: [{ x: 252800, y: 9510150 }, { x: 253250, y: 9510150 }, { x: 253250, y: 9510400 }, { x: 252800, y: 9510400 }] },
    ],
  });
  const m = montarMunicipiosLotes({ municipios: DIVISA_SALETE_MORENO.municipios, municipio_do_lote: r.municipio_do_lote, lotes_divididos: r.lotes_divididos });

  it('lote do lado de Itinga sai Itinga do Maranhão/MA com CEP 65939-000', () => {
    expect(m['05']).toMatchObject({ nome: 'Itinga do Maranhão/MA', municipio: 'Itinga do Maranhão', uf: 'MA', ibge: '2105427', cep: '65939-000', origem: 'DIVISA' });
  });
  it('lote do lado de Açailândia sai Açailândia/MA com CEP 65930-000', () => {
    expect(m['22']).toMatchObject({ nome: 'Açailândia/MA', ibge: '2100055', cep: '65930-000' });
  });
  it('lote cortado pela divisa fica no município da maior área e guarda as partes', () => {
    expect(m['30'].dividido).toBe(true);
    const partes = m['30'].partes!;
    const maior = partes.reduce((a, b) => (b.area_m2 > a.area_m2 ? b : a));
    expect(m['30'].nome).toBe(separarMunicipio(maior.nome).municipio + '/MA');
    expect(partes.reduce((s, p) => s + p.pct, 0)).toBeCloseTo(100, 0);
  });
});

describe('funções puras', () => {
  it('chaveLote normaliza os formatos do código', () => {
    expect(['5', '05', 'LT-05', 'lt 5', 'LT05'].map(chaveLote)).toEqual(['05', '05', '05', '05', '05']);
    expect(chaveLote('12a')).toBe('12A');
  });
  it('CEP por IBGE e município do projeto sem divisa', () => {
    expect(CEP_POR_IBGE['2105427']).toBe('65939-000');
    expect(municipioDoProjeto({ municipio: 'Açailândia', uf: 'MA', cep_padrao: '65930000' })).toMatchObject({ nome: 'Açailândia/MA', cep: '65930-000', origem: 'PROJETO' });
  });
  it('cabecalhoDoLote troca só o município do cabeçalho', () => {
    const d = { projeto: { nome: 'PA Salete Moreno', municipio: 'Açailândia', uf: 'MA', associacao: null }, rt: { nome: 'RT', registro: 'CFT' }, marca: { brasao: null, emblema: null }, data: '02/12/2026' } as DadosMapaPA;
    expect(cabecalhoDoLote(d, { municipio: 'Itinga do Maranhão', uf: 'MA' }).projeto).toMatchObject({ nome: 'PA Salete Moreno', municipio: 'Itinga do Maranhão' });
    expect(d.projeto.municipio).toBe('Açailândia');
  });
});

const D: DadosMapaPA = { projeto: { nome: 'Projeto de Assentamento Salete Moreno', municipio: 'Açailândia', uf: 'MA', associacao: null }, rt: { nome: 'José Romário Pinto Bezerra', registro: 'Técnico em Agrimensura · CFT 01209185369' }, marca: { brasao: null, emblema: null }, data: '02/12/2026' };
const mun = (nome: string, cep: string, extra: Partial<MunicipioLote> = {}): MunicipioLote => ({ ...separarMunicipio(nome), nome, ibge: null, cep, dividido: false, origem: 'DIVISA', ...extra });

describe('mapa e memorial do lote com o município da divisa', () => {
  it('memorial e cabeçalho do lote em Itinga saem com Itinga do Maranhão/MA', () => {
    const v = [{ nome: 'P1', E: 0, N: 0, lat: -4.9, lon: -47.7 }, { nome: 'P2', E: 100, N: 0, lat: -4.9, lon: -47.69 }, { nome: 'P3', E: 100, N: 100, lat: -4.89, lon: -47.69 }];
    const pc = { lote: '05', perimetro: { vertices: v, area_ha: 0.5, area_m2: 5000, perimetro_m: 341.42, datum: 'SIRGAS 2000', fuso: 23, hemisferio: 'S' }, lados: v.map((x, i) => ({ de: x.nome, para: v[(i + 1) % 3].nome, azimute: 90, distancia: 100, confrontante: 'Lote 06' })), tipos_vertice: ['M', 'M', 'M'], area_util_ha: null };
    const sub = { parcelas: [pc], marcos: 3, fuso: 23, hemisferio: 'S', camadas: [] } as unknown as Parameters<typeof htmlSubdivisao>[1];
    const html = htmlSubdivisao(D, sub, { lotes: ['05'], geral: false, perimetro: null, municipios: { '05': { municipio: 'Itinga do Maranhão', uf: 'MA' } } });
    expect(html).toContain('Itinga do Maranhão/MA');
    expect(html).not.toContain('Açailândia/MA');
  });
});

describe('relatório de lotes por município', () => {
  const linhas: LinhaRelatorio[] = [
    { lote: '05', associado: 'A', denominacao: null, area_ha: 10, municipio: mun('Itinga do Maranhão/MA', '65939-000'), emitido: true, situacao: 'x' },
    { lote: '22', associado: 'B', denominacao: 'Sítio', area_ha: 12.5, municipio: mun('Açailândia/MA', '65930-000'), emitido: true, situacao: 'y' },
    { lote: '30', associado: 'C', denominacao: null, area_ha: 8, municipio: mun('Açailândia/MA', '65930-000', { dividido: true, partes: [{ nome: 'Itinga do Maranhão/MA', area_m2: 20000, pct: 25 }, { nome: 'Açailândia/MA', area_m2: 60000, pct: 75 }] }), emitido: false, situacao: 'z' },
  ];
  const r = agruparPorMunicipio(linhas);
  it('agrupa, soma áreas e aponta só os lotes de Itinga já emitidos para reimprimir', () => {
    expect(r.grupos.map((g) => [g.nome, g.lotes.length, g.area_ha, g.cep])).toEqual([['Açailândia/MA', 2, 20.5, '65930-000'], ['Itinga do Maranhão/MA', 1, 10, '65939-000']]);
    expect(r.reimprimir.map((l) => l.lote)).toEqual(['05']);
    expect(r.divididos.map((l) => l.lote)).toEqual(['30']);
  });
  it('HTML traz os dois municípios, os CEPs e a lista de reimpressão', () => {
    const h = htmlRelatorioMunicipios(D, r, '02/12/2026 10:00');
    expect(h).toContain('Itinga do Maranhão/MA — CEP 65939-000');
    expect(h).toContain('Açailândia/MA — CEP 65930-000');
    expect(h).toContain('Reimprimir (1)');
    expect(h).toContain('25,00 %');
  });
});
