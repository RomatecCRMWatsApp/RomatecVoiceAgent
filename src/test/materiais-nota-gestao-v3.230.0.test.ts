// v3.230.0: a Romatec retira e sobe a nota (foto/PDF); a loja confirma a retirada.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('../database/connection', () => ({ default: { execute: vi.fn(), query: vi.fn() } }));
vi.mock('../services/reciboPdf', () => ({ getBaseUrl: () => 'https://app.exemplo.com.br' }));

describe('transição nota_gestao', () => {
  it('só a gestão, a partir de aprovada/acatada/retirada, leva a retirada', async () => {
    const r = await import('../services/materiais/materiaisRegras');
    expect(r.exigirTransicao('nota_gestao', 'aprovada', 'gestao')).toBe('retirada');
    expect(r.exigirTransicao('nota_gestao', 'acatada', 'gestao')).toBe('retirada');
    expect(r.podeTransitar('nota_gestao', 'aguardando_aprovacao', 'gestao')).toBe(false);
    expect(r.podeTransitar('nota_gestao', 'aprovada', 'loja')).toBe(false);
    expect(r.podeTransitar('nota_gestao', 'aprovada', 'proprietario')).toBe(false);
  });
});

describe('texto para a loja confirmar', () => {
  it('pede a confirmação da retirada com link do portal', async () => {
    const av = await import('../services/materiais/materiaisAvisos');
    const t = av.textoConfirmarRetirada({ nome: 'Beto Silva' } as never, { id: 3, numero: 'RQ-6-001', obra_nome: '91-VAZ', loja_nome: 'Central Madeiras', retirantes_resumo: 'x', valor_limite: null, itens: [], nota_numero: '037228/01', retirado_por_nome: 'José Romário (Romatec)' } as never);
    expect(t).toContain('Romatec retirou');
    expect(t).toContain('037228/01');
    expect(t).toContain('/materiais/#req-3');
  });
});

describe('ligações', () => {
  const repo = readFileSync(join(__dirname, '../services/materiais/materiaisObraRepo.ts'), 'utf8');
  const obraHtml = readFileSync(join(__dirname, '../public/materiais-obra.html'), 'utf8');
  const portalHtml = readFileSync(join(__dirname, '../public/materiais-portal.html'), 'utf8');
  it('conferir exige a confirmação da loja quando a nota veio da gestão', () => { expect(repo).toContain('Aguardando a loja confirmar a retirada'); });
  it('painel tem câmera e galeria/PDF separados', () => {
    expect(obraHtml).toContain('id="ngCam" accept="image/*" capture="environment"');
    expect(obraHtml).toContain('id="ngArq" accept="image/*,application/pdf"');
  });
  it('portal da loja não força a câmera (deixa escolher PDF)', () => {
    expect(portalHtml).toContain('id="arq" accept="image/*,application/pdf" hidden');
    expect(portalHtml).toContain('acaoConfirmarRetirada');
  });
});
