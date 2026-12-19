// v3.237.0: Muse (agente) cria requisição de material da obra pela entrada /api/agentes/muse.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { ehRotaApiPublica } from '../middleware/apiAuthGate';

const TOKEN = 'muse-token-de-teste-com-mais-de-24-caracteres';

const criarRequisicao = vi.fn(async () => ({ id: 31, numero: 'OB7-REQ-0031' }));
vi.mock('../services/materiais/materiaisObraRepo', () => ({
  listarObras: vi.fn(async () => [
    { id: 7, nome: 'GBOX PRIME_02', cliente: 'Cliente A', status: 'em_andamento' },
    { id: 8, nome: 'Obra antiga', cliente: 'Cliente B', status: 'concluida' },
  ]),
  listarLojas: vi.fn(async () => [
    { id: 3, nome: 'Loja Ativa', cnpj: '00', whatsapp: '5599', ativo: 1, vendedores: 2 },
    { id: 4, nome: 'Loja Inativa', cnpj: '11', whatsapp: '5598', ativo: 0, vendedores: 0 },
  ]),
  listarRetirantes: vi.fn(async () => [{ id: 9, nome: 'Fábio', cpf: '12345678900', foto: 'x' }]),
  listarRequisicoes: vi.fn(async () => []),
  obterRequisicao: vi.fn(async () => null),
  criarRequisicao,
}));
const avisar = vi.fn(async () => [{ ok: true }, { ok: false }]);
vi.mock('../services/materiais/materiaisAvisoAutorizacao', () => ({ avisarEmpreendedoresDaRequisicao: avisar }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let app: express.Express;
beforeAll(async () => {
  const mod = await import('../routes/agenteMuse');
  app = express(); app.use(express.json()); app.use('/api/agentes/muse', mod.default);
});
beforeEach(() => { process.env.MUSE_API_TOKEN = TOKEN; criarRequisicao.mockClear(); avisar.mockClear(); });

const auth = { Authorization: `Bearer ${TOKEN}` };

describe('entrada da Muse', () => {
  it('passa pelo gate do /api (autentica pelo próprio token)', () => {
    expect(ehRotaApiPublica('POST', '/agentes/muse/obras/7/requisicoes')).toBe(true);
    expect(ehRotaApiPublica('GET', '/agentes/musebad')).toBe(false);
  });
  it('fica desligada sem MUSE_API_TOKEN e recusa token errado', async () => {
    delete process.env.MUSE_API_TOKEN;
    expect((await request(app).get('/api/agentes/muse/obras').set(auth)).status).toBe(503);
    process.env.MUSE_API_TOKEN = TOKEN;
    expect((await request(app).get('/api/agentes/muse/obras')).status).toBe(401);
    expect((await request(app).get('/api/agentes/muse/obras').set({ Authorization: 'Bearer outro-token-qualquer-de-tamanho-igual-xx' })).status).toBe(401);
  });
  it('lista só obras em andamento, lojas ativas e retirantes sem CPF', async () => {
    const o = await request(app).get('/api/agentes/muse/obras').set(auth);
    expect(o.body.obras.map((x: { id: number }) => x.id)).toEqual([7]);
    const l = await request(app).get('/api/agentes/muse/lojas').set(auth);
    expect(l.body.lojas).toEqual([{ id: 3, nome: 'Loja Ativa', vendedores: 2 }]);
    const r = await request(app).get('/api/agentes/muse/obras/7/retirantes').set(auth);
    expect(r.body.retirantes).toEqual([{ id: 9, nome: 'Fábio' }]);
  });
  it('cria requisição da obra e avisa o empreendedor', async () => {
    const res = await request(app).post('/api/agentes/muse/obras/7/requisicoes').set(auth).send({
      loja_id: 3, retirantes_ids: [9], itens: [{ descricao: 'Cimento CP-II 50 kg', unidade: 'SC', qtd_solicitada: 20 }], observacao: 'Fundação',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ numero: 'OB7-REQ-0031', status: 'aguardando_aprovacao', avisados: 1 });
    const [obraId, dados, usuario] = criarRequisicao.mock.calls[0] as unknown as [number, Record<string, unknown>, { nome: string }];
    expect(obraId).toBe(7);
    expect(dados.finalidade).toBe('obra');
    expect(String(dados.observacao)).toContain('Muse');
    expect(usuario.nome).toContain('Muse');
    expect(avisar).toHaveBeenCalledWith(31);
  });
  it('recusa uso da empresa e itens inválidos', async () => {
    const emp = await request(app).post('/api/agentes/muse/obras/7/requisicoes').set(auth).send({ finalidade: 'empresa', loja_id: 3, retirantes_ids: [9], itens: [{ descricao: 'X', qtd: 1 }] });
    expect(emp.status).toBe(400);
    const vazio = await request(app).post('/api/agentes/muse/obras/7/requisicoes').set(auth).send({ loja_id: 3, retirantes_ids: [9], itens: [] });
    expect(vazio.status).toBe(400);
    expect(criarRequisicao).not.toHaveBeenCalled();
  });
});
