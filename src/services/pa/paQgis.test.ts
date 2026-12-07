// v3.218.0 — Pacote QGIS: camadas, situação dos lotes, EPSG e LEIA-ME.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
vi.mock('./paDb', () => ({ pool: {}, rows: vi.fn(), one: vi.fn(), exec: vi.fn(), num: (v: unknown) => Number(v), registrarEvento: vi.fn() }));
vi.mock('./paMapas', () => ({ buscarSubdivisao: vi.fn(), vinculosParcelas: vi.fn(), municipiosDosLotesMapa: vi.fn(), geojsonSubdivisao: vi.fn() }));
vi.mock('./paRepo', () => ({ buscarProjeto: vi.fn() }));
vi.mock('./paColetora', () => ({ pontosColetora: vi.fn(), TOL_VERTICE_M: 3 }));
vi.mock('./paBloqueioFinanceiro', () => ({ foraDosServicos: vi.fn() }));
vi.mock('./paCaixa', () => ({ extratoAssociados: vi.fn() }));
import { PassThrough } from 'node:stream';
import { montarCamadasQgis, situacaoLote, nLote, epsgSirgas, leiaMe, pacoteQgisZip, type EntradaQgis } from './paQgis';
import * as mapas from './paMapas';
import * as repo from './paRepo';
import * as db from './paDb';
import * as col from './paColetora';
import * as bloq from './paBloqueioFinanceiro';

const v = (nome: string, E: number, N: number, lat: number, lon: number) => ({ nome, E, N, lat, lon });
function entrada(comFin: boolean): EntradaQgis {
  return {
    parcelas: [
      { lote: '22', area_ha: 10.5, perimetro_m: 1400.123, vertices: [v('P1', 0, 0, -4.9, -47.4), v('P2', 100, 0, -4.9, -47.399), v('P3', 100, 100, -4.899, -47.399)] },
      { lote: '05', area_ha: 12, vertices: [v('P4', 0, 0, -4.9, -47.4), v('P5', 50, 0, -4.9, -47.3995), v('P6', 50, 50, -4.8995, -47.3995)] },
      { lote: '60', area_ha: 9, vertices: [v('P7', 0, 0, -4.9, -47.4), v('P8', 1, 0, -4.9, -47.39), v('P9', 1, 1, -4.89, -47.39)] },
      { lote: '70', area_ha: 8, vertices: [v('P10', 0, 0, -4.9, -47.4), v('P11', 1, 0, -4.9, -47.39), v('P12', 1, 1, -4.89, -47.39)] },
    ],
    beneficiarios: {
      '22': { associado_id: 1, nome: 'RAIMUNDO NONATO SILVA TAVARES', lote_vila: '30' },
      '05': { associado_id: 2, nome: 'EDILEIA SOUSA', lote_vila: '22', denominacao: 'Chácara Boa Vista' },
      '60': { associado_id: 3, nome: 'ANTONIO JOAQUIM MAIA SANTOS', lote_vila: '52' },
    },
    numeros: new Map([[1, '017'], [2, '005'], [3, '060']]),
    fora: new Set(['22']),
    financeiro: comFin ? new Map([[2, { situacao: 'QUITADO', em_aberto: 0, vencido: 0 }], [3, { situacao: 'EM_DIA', em_aberto: 350, vencido: 0 }]]) : null,
    municipios: null,
    dossies: new Map([['5', { status: 'ENTREGUE', impresso: true }]]),
    marcos: [{ nome: 'M-036', E: 101, N: 0.5, h: null, lat: -4.9, lon: -47.399, tipo: 'CONCRETO', lotes: ['22'], origem: 'LOTE', existente: false }],
    outras: [{ type: 'Feature', geometry: null, properties: { tipo: 'PERIMETRO' } }],
  };
}

describe('Pacote QGIS', () => {
  it('situação: bloqueado > sem associado > financeiro', () => {
    expect(situacaoLote({ bloqueado: true, vinculado: true, fin: { situacao: 'QUITADO' }, comFinanceiro: true })).toBe('FORA');
    expect(situacaoLote({ bloqueado: false, vinculado: false, fin: null, comFinanceiro: true })).toBe('SEM_ASSOCIADO');
    expect(situacaoLote({ bloqueado: false, vinculado: true, fin: { situacao: 'EM_ATRASO' }, comFinanceiro: true })).toBe('EM_ATRASO');
    expect(situacaoLote({ bloqueado: false, vinculado: true, fin: null, comFinanceiro: true })).toBe('SEM_PLANO');
    expect(situacaoLote({ bloqueado: false, vinculado: true, fin: null, comFinanceiro: false })).toBe('VINCULADO');
  });
  it('chave do lote ignora zeros e o prefixo LT-', () => {
    expect(nLote('05')).toBe('5'); expect(nLote('LT-05')).toBe('5'); expect(nLote('5')).toBe('5'); expect(nLote('ac-01')).toBe('AC-01');
  });
  it('lotes em ordem, polígono fechado, marco no vértice e sem CPF/telefone', () => {
    const c = montarCamadasQgis(entrada(true));
    expect(c.lotes.features.map((f) => (f.properties as { lote: string }).lote)).toEqual(['05', '22', '60', '70']);
    const lt22 = c.lotes.features[1] as { geometry: { coordinates: number[][][] }; properties: Record<string, unknown> };
    const anel = lt22.geometry.coordinates[0];
    expect(anel[0]).toEqual(anel[anel.length - 1]);
    expect(lt22.properties.situacao).toBe('FORA');
    expect(lt22.properties.vertices).toBe('P1 M-036 P3'); // P2 a 1,1 m do M-036
    expect(lt22.properties.perimetro_m).toBe(1400.12);
    const lt05 = c.lotes.features[0] as { properties: Record<string, unknown> };
    expect(lt05.properties).toMatchObject({ situacao: 'QUITADO', associado_curto: 'EDILEIA SOUSA', num_associado: '005', chacara: 'Chácara Boa Vista', dossie: 'ENTREGUE', dossie_impresso: 'SIM' });
    expect((c.lotes.features[2] as { properties: Record<string, unknown> }).properties).toMatchObject({ situacao: 'EM_DIA', em_aberto: 350, associado_curto: 'ANTONIO SANTOS' });
    expect((c.lotes.features[3] as { properties: Record<string, unknown> }).properties.situacao).toBe('SEM_ASSOCIADO');
    expect(c.resumo).toEqual({ QUITADO: 1, FORA: 1, EM_DIA: 1, SEM_ASSOCIADO: 1 });
    const texto = JSON.stringify(c);
    expect(texto).not.toMatch(/cpf|telefone/i);
    expect((c.marcos.features[0] as { properties: Record<string, unknown> }).properties).toMatchObject({ nome: 'M-036', lotes: 'LT-22', existente: 'NAO' });
    expect(c.outras.features).toHaveLength(1);
  });
  it('sem permissão de financeiro: sem valores', () => {
    const c = montarCamadasQgis(entrada(false));
    const p = (c.lotes.features[2] as { properties: Record<string, unknown> }).properties;
    expect(p.situacao).toBe('VINCULADO');
    expect('em_aberto' in p).toBe(false);
  });
  it('EPSG do SIRGAS 2000 / UTM', () => {
    expect(epsgSirgas(23, 'S')).toBe(31983);
    expect(epsgSirgas(22, 'S')).toBe(31982);
    expect(epsgSirgas(40, 'S')).toBe(4674);
  });
  it('LEIA-ME com o resumo e os comandos para o Claude', () => {
    const t = leiaMe({ projeto: 'PA Salete Moreno', pasta: 'QGIS_PA', resumo: { EM_ATRASO: 2 }, comFinanceiro: true, geradoEm: '07/12/2026' });
    expect(t).toContain('Em atraso: 2');
    expect(t).toContain('montar_projeto.py');
    expect(t).toContain('QGIS MCP');
  });
  it('script PyQGIS acompanha o pacote e lê os arquivos certos', () => {
    const py = readFileSync(path.resolve(__dirname, '../../public/qgis/montar_projeto.py'), 'utf8');
    for (const k of ['lotes.geojson', 'marcos.geojson', 'outras_camadas.geojson', 'projeto.json', '"situacao"', 'EM_ATRASO', 'FORA']) expect(py).toContain(k);
  });
  it('ZIP: pasta com os 6 arquivos', async () => {
    const e = entrada(true);
    vi.mocked(repo.buscarProjeto).mockResolvedValue({ nome: 'PA Teste', codigo: 'PA-01', municipio: 'Açailândia', uf: 'MA' } as never);
    vi.mocked(mapas.buscarSubdivisao).mockResolvedValue({ fuso: 23, hemisferio: 'S', parcelas: e.parcelas.map((p) => ({ lote: p.lote, area_util_ha: null, perimetro: { area_ha: p.area_ha, perimetro_m: 1, vertices: p.vertices } })) } as never);
    vi.mocked(mapas.vinculosParcelas).mockResolvedValue(e.beneficiarios as never);
    vi.mocked(mapas.municipiosDosLotesMapa).mockResolvedValue(null);
    vi.mocked(mapas.geojsonSubdivisao).mockResolvedValue({ features: [] } as never);
    vi.mocked(col.pontosColetora).mockResolvedValue({ pontos: e.marcos } as never);
    vi.mocked(bloq.foraDosServicos).mockResolvedValue([{ lote: '22', associado_id: 1, nome: null, numero: null, motivo: null }]);
    vi.mocked(db.rows).mockResolvedValue([] as never);
    const out = new PassThrough(); const partes: Buffer[] = []; out.on('data', (b: Buffer) => partes.push(b));
    const r = await pacoteQgisZip(1, false, out);
    expect(r).toEqual({ lotes: 4, marcos: 1 });
    const zip = Buffer.concat(partes).toString('latin1');
    for (const n of ['lotes.geojson', 'marcos.geojson', 'outras_camadas.geojson', 'projeto.json', 'montar_projeto.py', 'LEIA-ME.txt']) expect(zip).toContain('QGIS_PA-01/' + n);
  });
});
