// v3.226.0: material compartilhado entre obras, descrição exata da nota, selo da autorização e passo a passo.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
vi.mock('../database/connection', () => ({ default: { execute: vi.fn(), query: vi.fn() } }));
vi.mock('../services/reciboPdf', () => ({ getBaseUrl: () => 'https://app.exemplo.com.br' }));

describe('rateio entre obras', () => {
  it('uma obra só → sem rateio', async () => {
    const { normalizarRateio } = await import('../services/materiais/materiaisRegras');
    expect(normalizarRateio(1, [])).toEqual([]);
    expect(normalizarRateio(1, [1])).toEqual([]);
  });
  it('divide por igual (sobra do arredondamento na principal)', async () => {
    const { normalizarRateio } = await import('../services/materiais/materiaisRegras');
    expect(normalizarRateio(1, [2])).toEqual([{ obra_id: 1, percentual: 50 }, { obra_id: 2, percentual: 50 }]);
    const tres = normalizarRateio(1, [2, 3]);
    expect(tres.reduce((s, x) => s + x.percentual, 0)).toBeCloseTo(100, 2);
    expect(tres[0].percentual).toBe(33.34);
  });
  it('percentuais informados precisam somar 100', async () => {
    const { normalizarRateio } = await import('../services/materiais/materiaisRegras');
    expect(normalizarRateio(1, [2], { 1: '60', 2: '40' })).toEqual([{ obra_id: 1, percentual: 60 }, { obra_id: 2, percentual: 40 }]);
    expect(() => normalizarRateio(1, [2], { 1: 70, 2: 40 })).toThrow(/100%/);
  });
});

describe('descrição exata da nota', () => {
  it('guarda só quando difere do pedido', async () => {
    const { itensFornecidos } = await import('../services/materiais/materiaisRegras');
    const r = itensFornecidos([{ id: 1, descricao: 'Cimento 50 kg' }, { id: 2, descricao: 'Areia' }], [
      { id: 1, qtd_fornecida: 20, valor_unitario: 38, descricao_nota: 'CIMENTO CP II-F 32 VOTORAN 50KG' }, { id: 2, qtd_fornecida: 6, descricao_nota: 'areia' }]);
    expect(r[0]).toMatchObject({ qtd_fornecida: 20, valor_total: 760, descricao_nota: 'CIMENTO CP II-F 32 VOTORAN 50KG' });
    expect(r[1].descricao_nota).toBeNull();
  });
});

describe('selo da autorização', () => {
  it('muda se qualquer dado muda', async () => {
    const { seloAutorizacao } = await import('../services/materiais/materiaisObraRepo');
    const base = { hash: 'a'.repeat(64), assinatura_sha256: 'b'.repeat(64), cpf: '12345678901', aprovado_em: new Date('2026-12-09T19:00:00Z'), confirmacao: 'código via WhatsApp' };
    const s = seloAutorizacao(base);
    expect(s).toMatch(/^[a-f0-9]{64}$/);
    expect(seloAutorizacao({ ...base })).toBe(s);
    expect(seloAutorizacao({ ...base, cpf: '12345678900' })).not.toBe(s);
    expect(seloAutorizacao({ ...base, hash: 'c'.repeat(64) })).not.toBe(s);
    expect(seloAutorizacao({ ...base, confirmacao: null })).not.toBe(s);
  });
});

describe('requerimento em PDF (HTML)', () => {
  it('tem objeto, condições, assinatura centralizada, selo, trilha e logos', async () => {
    const { htmlAutorizacao } = await import('../services/materiais/materiaisPdf');
    const h = htmlAutorizacao({ numero: 'REQ-1', status: 'aprovada', obra_nome: 'Obra', loja_nome: 'Central Madeiras', valor_limite: 100, observacao: null, criado_por_nome: 'Romatec', criado_em: new Date(),
      aprovado_por_nome: 'Fulano', aprovado_por_cpf: '12345678901', aprovado_em: new Date(), aprovado_ip: '1.2.3.4', hash_conteudo: 'a'.repeat(64), codigo_validacao: 'b'.repeat(64), assinatura_png: null,
      acatado_por: null, acatado_em: null, nota_numero: null, nota_valor: null, nota_data: null, retirado_por_nome: null, nota_enviada_por: null, nota_enviada_em: null, retirantes: [], itens: [], alertas: [],
      rateio_txt: 'A (50%) + B (50%)', aprovado_confirmacao: 'código confirmado via WhatsApp', selo_autorizacao: 'c'.repeat(64), eventos: [{ tipo: 'AUTORIZADA', ator_nome: 'Fulano', detalhe: 'ok', criado_em: new Date() }] },
      { parceiros: [{ nome: 'Dacity', logo: 'data:image/png;base64,AAAA' }] });
    expect(h).toContain('REQUER');
    expect(h).toContain('AUTORIZA');
    expect(h).toContain('Lei nº 14.063/2020');
    expect(h).toContain('class="assin"');
    expect(h).toContain('c'.repeat(64));
    expect(h).toContain('Autorizado e assinado');
    expect(h).toContain('alt="Dacity"');
    expect(h).toContain('material compartilhado');
    expect(h).not.toContain('12345678901');
  });
});

describe('passo a passo', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let app: express.Express;
  beforeAll(async () => {
    vi.doMock('../services/materiais/materiaisAvisos', () => ({}));
    const mod = await import('../routes/materiaisPortal');
    app = express(); app.use('/materiais', mod.default);
  });
  it('página do empreendedor com prévia da Dacity', async () => {
    const r = await request(app).get('/materiais/guia/empreendedor').set('Host', 'h.com');
    expect(r.status).toBe(200);
    expect(r.text).toContain('og-empreendedor.jpg');
    expect(r.text).toContain('Passo a passo do Empreendedor');
  });
  it('página do vendedor', async () => {
    const r = await request(app).get('/materiais/guia/vendedor').set('Host', 'h.com');
    expect(r.text).toContain('og-vendedor.jpg');
  });
});

describe('PDF para o retirante (v3.226.1)', () => {
  it('texto lista os itens, a loja e pede documento com foto', async () => {
    vi.doUnmock('../services/materiais/materiaisAvisos');
    const av = await vi.importActual<typeof import('../services/materiais/materiaisAvisos')>('../services/materiais/materiaisAvisos');
    const t = av.textoRetirante('joão silva', { numero: 'REQ-9', obra_nome: '91-VAZ', loja_nome: 'Central Madeiras', valor_limite: 500, itens: [{ descricao: 'Cimento', unidade: 'SC', qtd_solicitada: 20 }] }, 'Eudemberto');
    expect(t).toContain('REQ-9');
    expect(t).toContain('Central Madeiras');
    expect(t).toContain('Cimento — 20 SC');
    expect(t).toContain('documento com foto');
  });
  it('sem telefone não tenta enviar', async () => {
    const av = await vi.importActual<typeof import('../services/materiais/materiaisAvisos')>('../services/materiais/materiaisAvisos');
    expect((await av.enviarPdf('', 'x', 'AAAA', 'a.pdf')).ok).toBe(false);
  });
});
