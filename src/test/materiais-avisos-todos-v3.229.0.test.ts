// v3.229.0: pedido vai no WhatsApp de todos (empreendedor autoriza, loja pré-avisada, gestão), lembrete e avisos da gestão.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('../database/connection', () => ({ default: { execute: vi.fn(), query: vi.fn() } }));
vi.mock('../services/reciboPdf', () => ({ getBaseUrl: () => 'https://app.exemplo.com.br' }));

const req = { id: 7, numero: 'RQ-6-001', obra_nome: '91-VAZ', loja_nome: 'Central Madeiras', retirantes_resumo: 'Leonardo', valor_limite: null, itens: [{ descricao: 'Cimento', unidade: 'SC', qtd_solicitada: 10 }] };
const emp = { id: 1, nome: 'Eudemberto Sampaio', whatsapp: '99999999999' } as never;

describe('textos', () => {
  it('pedido ao empreendedor pede autorização pelo app e leva o passo a passo quando ele não ativou', async () => {
    const av = await import('../services/materiais/materiaisAvisos');
    const t = av.textoPedirAutorizacao(emp, req as never, { semApp: true });
    expect(t).toContain('autorizar e assinar');
    expect(t).toContain('/materiais/#req-7');
    expect(t).toContain('Ativar avisos com som');
    expect(t).toContain('/materiais/guia/empreendedor');
    expect(av.textoPedirAutorizacao(emp, req as never, { semApp: false })).not.toContain('Ativar avisos com som');
    expect(av.textoPedirAutorizacao(emp, req as never, { lembrete: 1 })).toContain('Lembrete');
  });
  it('loja recebe pré-aviso que NÃO libera a entrega', async () => {
    const av = await import('../services/materiais/materiaisAvisos');
    const t = av.textoPreAvisoLoja({ nome: 'Jose Carlos' } as never, req as never, 'Eudemberto');
    expect(t).toContain('aguardando a autorização');
    expect(t).toContain('Ainda NÃO entregue');
  });
  it('quem assinou recebe a cópia assinada', async () => {
    const av = await import('../services/materiais/materiaisAvisos');
    expect(av.textoCopiaAssinada('Eudemberto', { ...req, selo_autorizacao: 'f'.repeat(64) })).toContain('requerimento assinado em PDF');
  });
});

describe('lembrete', () => {
  it('só em horário comercial (07h–20h de Açailândia)', async () => {
    const m = await import('../services/materiais/materiaisAvisoAutorizacao');
    expect(m.horarioComercial(new Date('2026-12-10T12:00:00Z'))).toBe(true);  // 09h
    expect(m.horarioComercial(new Date('2026-12-10T02:00:00Z'))).toBe(false); // 23h
    expect(m.LEMBRETES_MAX).toBe(3);
  });
});

describe('ligações', () => {
  const portal = readFileSync(join(__dirname, '../routes/materiaisPortal.ts'), 'utf8');
  const obra = readFileSync(join(__dirname, '../routes/materiaisObra.ts'), 'utf8');
  const html = readFileSync(join(__dirname, '../public/materiais-obra.html'), 'utf8');
  it('PDF assinado vai também para quem assinou', () => { expect(portal).toContain('enviarPdfRetirantes(rid, p.nome, { autorizante: p })'); });
  it('gestão recebe push e tem botão de ativar avisos', () => {
    expect(obra).toContain("router.post('/push/inscrever'");
    expect(html).toContain('id="bAvisosG"');
    expect(portal).not.toContain('av.enviar(g, av.textoGestor');
  });
  it('lembrete ligado no boot', () => { expect(readFileSync(join(__dirname, '../server.ts'), 'utf8')).toContain('iniciarLembretesAutorizacao'); });
});
