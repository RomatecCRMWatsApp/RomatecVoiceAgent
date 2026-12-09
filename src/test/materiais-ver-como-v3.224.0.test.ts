// v3.224.0: "Ver como" do gestor no portal de materiais — vê a tela do empreendedor/vendedor, sem gravar nada.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);

vi.mock('../services/materiais/materiaisObraRepo', () => ({
  obterParticipante: vi.fn(async (id: number) => (id === 5 ? { id: 5, tipo: 'empreendedor', nome: 'Maria Dacity', status: 'convidado', loja_id: null } : null)),
  obrasDoParticipante: vi.fn(async () => [7]),
  listarObras: vi.fn(async () => [{ id: 7, nome: 'GBOX PRIME_02' }]),
  obterLoja: vi.fn(async () => null),
  listarParceiros: vi.fn(async () => []),
  registrarAcesso: vi.fn(async () => undefined),
}));
vi.mock('../services/materiais/materiaisAvisos', () => ({}));
vi.mock('../services/materiais/materiaisPdf', () => ({}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mod: any; let app: express.Express;
beforeAll(async () => {
  mod = await import('../routes/materiaisPortal');
  app = express(); app.use(express.json()); app.use('/materiais', mod.default);
});

describe('chave de visualização', () => {
  it('gera e lê de volta o participante', () => {
    const t = mod.gerarVisualizacao(5);
    expect(t.startsWith('v.')).toBe(true);
    expect(mod.lerVisualizacao(t)).toBe(5);
  });
  it('vence em 2 horas e não aceita assinatura trocada', () => {
    const agora = Date.now();
    const t = mod.gerarVisualizacao(5, agora);
    expect(mod.lerVisualizacao(t, agora + 1.5 * 3600 * 1000)).toBe(5);
    expect(() => mod.lerVisualizacao(t, agora + 3 * 3600 * 1000)).toThrow();
    const adulterada = t.replace(/^v\.5\./, 'v.6.');
    expect(() => mod.lerVisualizacao(adulterada)).toThrow();
  });
  it('não serve como sessão normal, e a sessão normal não serve como visualização', () => {
    expect(() => mod.lerSessao(mod.gerarVisualizacao(5))).toThrow();
    expect(mod.lerVisualizacao(mod.gerarSessao(5))).toBeNull();
  });
});

describe('portal em modo visualização', () => {
  it('mostra a tela dele (mesmo antes da liberação) marcando visualizacao', async () => {
    const r = await request(app).get('/materiais/api/eu').set('Authorization', 'Bearer ' + mod.gerarVisualizacao(5));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nome: 'Maria Dacity', tipo: 'empreendedor', visualizacao: true, obras: [{ id: 7 }] });
  });
  it('bloqueia autorizar, liberar, enviar nota e mensagem', async () => {
    const t = 'Bearer ' + mod.gerarVisualizacao(5);
    for (const acao of ['autorizar', 'recusar', 'liberar', 'nota', 'mensagem']) {
      const r = await request(app).post(`/materiais/api/requisicoes/1/${acao}`).set('Authorization', t).send({});
      expect(r.status).toBe(403);
      expect(r.body.codigo).toBe('SO_VISUALIZACAO');
    }
  });
  it('sessão normal de participante não liberado continua barrada', async () => {
    const r = await request(app).get('/materiais/api/eu').set('Authorization', 'Bearer ' + mod.gerarSessao(5));
    expect(r.status).toBe(401);
  });
});
