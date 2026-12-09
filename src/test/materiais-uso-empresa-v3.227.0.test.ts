// v3.227.0: requisição "uso da empresa" — direto para a loja, fora do controle da obra.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('../database/connection', () => ({ default: { execute: vi.fn(), query: vi.fn() } }));
vi.mock('../services/reciboPdf', () => ({ getBaseUrl: () => 'https://app.exemplo.com.br' }));

const base = {
  numero: 'REQ-9', status: 'aprovada', obra_nome: '91-VAZ', loja_nome: 'Central Madeiras', valor_limite: null, observacao: null, criado_por_nome: 'José Romário', criado_em: new Date(),
  aprovado_por_nome: 'José Romário', aprovado_por_cpf: '', aprovado_em: new Date(), aprovado_ip: null, hash_conteudo: 'a'.repeat(64), codigo_validacao: 'b'.repeat(64), assinatura_png: null,
  acatado_por: null, acatado_em: null, nota_numero: null, nota_valor: null, nota_data: null, retirado_por_nome: null, nota_enviada_por: null, nota_enviada_em: null,
  retirantes: [], itens: [{ descricao: 'Furadeira de impacto', unidade: 'UN', qtd_solicitada: 1, qtd_fornecida: null, valor_total: null }], alertas: [],
};

describe('PDF da requisição de uso da empresa', () => {
  it('diz que é para a equipe Romatec, sem ônus ao proprietário, e assina como Romatec', async () => {
    const { htmlAutorizacao } = await import('../services/materiais/materiaisPdf');
    const h = htmlAutorizacao({ ...base, finalidade: 'empresa' });
    expect(h).toContain('para uso da própria empresa');
    expect(h).toContain('sem ônus para o(a) proprietário(a) da obra');
    expect(h).toContain('Gestão / Requerente e Autorizante');
    expect(h).not.toContain('Empreendedor(a) / Autorizante');
  });
  it('requisição de obra continua com o texto do empreendedor', async () => {
    const { htmlAutorizacao } = await import('../services/materiais/materiaisPdf');
    const h = htmlAutorizacao({ ...base, finalidade: 'obra', aprovado_por_nome: 'Eudemberto' });
    expect(h).toContain('EMPREENDEDOR(A) / PROPRIETÁRIO(A)');
    expect(h).not.toContain('para uso da própria empresa');
  });
});

describe('regras no banco e no portal', () => {
  const repo = readFileSync(join(__dirname, '../services/materiais/materiaisObraRepo.ts'), 'utf8');
  const portal = readFileSync(join(__dirname, '../routes/materiaisPortal.ts'), 'utf8');
  it('fica fora do resumo, quantitativo, acerto e inventário da obra', () => {
    expect(repo).toContain("WHERE q.finalidade = 'obra' AND ${DA_OBRA()}");
    expect(repo).toContain("soPrincipal: true, finalidade: 'obra'");
    expect(repo).toContain("status: ['retirada', 'conferida'], finalidade: 'obra' }");
    expect(repo).toContain("finalidade = 'obra' AND id IN");
    expect(repo).toContain('não entra no inventário da obra');
  });
  it('empreendedor não vê pedido interno da Romatec', () => {
    expect(portal).toContain("finalidade: 'obra' })");
    expect(portal).toContain("q.finalidade === 'empresa') throw new RegraErro('SEM_ACESSO'");
  });
  it('v3.228.0: uso da empresa tem acerto separado com a loja (AC-EMP)', () => {
    expect(repo).toContain('AC-EMP-');
    expect(repo).toContain("WHERE loja_id = ? AND finalidade = 'empresa' AND id IN");
    expect(repo).toContain("w.push('a.finalidade = ?')");
    const html = readFileSync(join(__dirname, '../public/materiais-obra.html'), 'utf8');
    expect(html).toContain('data-acf="empresa"');
    expect(html).toContain("/acertos/previa?finalidade=empresa");
  });
  it('tela tem a opção de uso da empresa', () => {
    const html = readFileSync(join(__dirname, '../public/materiais-obra.html'), 'utf8');
    expect(html).toContain('value="empresa"');
    expect(html).toContain('finalidade: fin()');
  });
});
