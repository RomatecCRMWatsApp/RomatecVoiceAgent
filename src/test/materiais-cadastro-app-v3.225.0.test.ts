// v3.225.0: link de cadastro com prévia (WhatsApp), login com CPF + senha, app instalável e avisos no celular.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;

const convites: Record<string, unknown> = {
  ['a'.repeat(64)]: { id: 1, tipo: 'vendedor', nome: 'Gerente', loja_nome: 'Central Madeiras', obras_nomes: [], status: 'convidado', cpf: '12345678901', whatsapp: '99999999999' },
  ['b'.repeat(64)]: { id: 2, tipo: 'empreendedor', nome: 'Dono', loja_nome: null, obras_nomes: ['91-VAZ · Casa Qd 16 Lt 07'], status: 'convidado', cpf: '12345678901', whatsapp: '99999999999' },
};
vi.mock('../services/materiais/materiaisObraRepo', () => ({
  participantePorConvite: vi.fn(async (t: string) => convites[t] ?? null),
  ativosPorCpfSenha: vi.fn(async (cpf: string, senha: string) => (cpf === '12345678901' && senha === 'senha-certa' ? [{ id: 9, tipo: 'vendedor', nome: 'Gerente', loja_id: 3 }] : [])),
  listarLojas: vi.fn(async () => [{ id: 3, nome: 'Central Madeiras' }]),
  registrarAcesso: vi.fn(async () => undefined),
  listarParceiros: vi.fn(async () => []),
}));
vi.mock('../services/materiais/materiaisAvisos', () => ({}));
vi.mock('../services/materiais/materiaisPdf', () => ({}));
vi.mock('../services/materiais/materiaisPush', async (orig) => ({ ...(await orig<object>()) }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mod: any; let app: express.Express;
beforeAll(async () => {
  mod = await import('../routes/materiaisPortal');
  app = express(); app.use(express.json()); app.use('/materiais', mod.default);
});

describe('prévia do link de cadastro', () => {
  it('escolhe a imagem pelo parceiro', () => {
    expect(mod.parceiroDoConvite({ tipo: 'vendedor', loja_nome: 'Central Madeiras' })).toBe('central-madeiras');
    expect(mod.parceiroDoConvite({ tipo: 'empreendedor', obras_nomes: ['91-VAZ · Casa'] })).toBe('dacity');
    expect(mod.parceiroDoConvite({ tipo: 'vendedor', loja_nome: 'Outra' })).toBeNull();
  });
  it('injeta og:image do vendedor na página', async () => {
    const r = await request(app).get('/materiais/cadastro/' + 'a'.repeat(64)).set('Host', 'app.exemplo.com.br').set('X-Forwarded-Proto', 'https');
    expect(r.status).toBe(200);
    expect(r.text).toContain('og:image" content="https://app.exemplo.com.br/materiais/og/og-vendedor.jpg"');
    expect(r.text).toContain('Central Madeiras');
    expect(r.text).not.toContain('<!--OG-->');
  });
  it('empreendedor recebe a imagem da Dacity; link inválido usa a genérica', async () => {
    const r = await request(app).get('/materiais/cadastro/' + 'b'.repeat(64)).set('Host', 'h.com');
    expect(r.text).toContain('og-empreendedor.jpg');
    const g = await request(app).get('/materiais/cadastro/' + 'c'.repeat(64)).set('Host', 'h.com');
    expect(g.text).toContain('og-generico.jpg');
  });
  it('API do cadastro informa o parceiro', async () => {
    const r = await request(app).get('/materiais/api/cadastro/' + 'a'.repeat(64));
    expect(r.body.parceiro).toBe('central-madeiras');
  });
});

describe('login com senha', () => {
  it('entra com CPF + senha certa', async () => {
    const r = await request(app).post('/materiais/api/entrar-senha').set('X-Forwarded-For', '10.0.0.1').send({ cpf: '123.456.789-01', senha: 'senha-certa' });
    expect(r.status).toBe(200);
    expect(r.body.perfis[0].loja).toBe('Central Madeiras');
    expect(mod.lerSessao(r.body.perfis[0].token)).toBe(9);
  });
  it('senha errada → 401 e bloqueia depois de 8 tentativas', async () => {
    for (let i = 0; i < 8; i++) {
      const r = await request(app).post('/materiais/api/entrar-senha').set('X-Forwarded-For', '10.0.0.2').send({ cpf: '98765432100', senha: 'errada' });
      expect(r.status).toBe(401);
    }
    const r = await request(app).post('/materiais/api/entrar-senha').set('X-Forwarded-For', '10.0.0.2').send({ cpf: '98765432100', senha: 'errada' });
    expect(r.status).toBe(429);
  });
});

describe('app instalável e avisos', () => {
  it('manifest com escopo do portal e ícones', async () => {
    const r = await request(app).get('/materiais/manifest.webmanifest');
    const m = JSON.parse(r.text);
    expect(m.start_url).toBe('/materiais');
    expect(m.display).toBe('standalone');
    expect(m.icons.length).toBeGreaterThan(0);
  });
  it('service worker liberado para o escopo /materiais', async () => {
    const r = await request(app).get('/materiais/sw.js');
    expect(r.status).toBe(200);
    expect(r.headers['service-worker-allowed']).toBe('/materiais');
    expect(r.text).toContain("addEventListener('push'");
  });
  it('sem chaves VAPID o push fica desligado sem quebrar', async () => {
    const r = await request(app).get('/materiais/api/push/chave');
    expect(r.body.chave).toBeNull();
    const p = await import('../services/materiais/materiaisPush');
    expect(await p.pushPara(1, { titulo: 't', corpo: 'c' })).toBe(0);
    expect(p.lerInscricao({ endpoint: 'http://x', keys: { p256dh: 'a', auth: 'b' } })).toBeNull();
    expect(p.lerInscricao({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'a', auth: 'b' } })).not.toBeNull();
  });
});
