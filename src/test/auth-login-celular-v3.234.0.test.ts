// v3.234.0: login pelo celular aceita o número com/sem 55, com/sem o 9 e com máscara.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);

const db = { users: [] as Array<Record<string, unknown>> };
vi.mock('../database/connection', () => {
  const execute = vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (/SELECT \* FROM users/i.test(s) && /IN \(/i.test(s)) {
      const alvos = p.slice(0, -1).map(String);
      return [db.users.filter((u) => alvos.includes(String(u.phone).replace(/\D/g, ''))), []];
    }
    if (/SELECT \* FROM users WHERE LOWER\(TRIM\(email\)\)/i.test(s)) {
      return [db.users.filter((u) => String(u.email).trim().toLowerCase() === p[0]), []];
    }
    if (/FROM tenant_users/i.test(s)) return [[{ tenant_id: 1, role: 'admin', equipe_id: null }], []];
    return [[], []];
  });
  return { default: { execute, query: execute } };
});
vi.mock('../integrations/whatsapp', () => ({ sendReply: vi.fn(async () => ({})) }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let app: any;
let variantesTelefone: (l: string) => string[];
beforeAll(async () => {
  db.users.push({
    id: 9, name: 'Daniele Teste', email: ' Daniele@Romatec.com ', phone: '+55 (99) 98888-7777',
    password_hash: await bcrypt.hash('senhaBoa123', 4), failed_login_attempts: 0, locked_until: null, deleted_at: null,
  });
  const mod = await import('../routes/auth');
  variantesTelefone = mod.variantesTelefone;
  app = express(); app.set('trust proxy', true); app.use(express.json()); app.use('/api/auth', mod.default);
});
let n = 0;
const ip = () => `10.9.0.${++n}`;

describe('variantesTelefone', () => {
  it('gera com/sem 55 e com/sem o 9, começando pelo digitado', () => {
    const v = variantesTelefone('(99) 98888-7777');
    expect(v[0]).toBe('99988887777');
    expect(v).toEqual(expect.arrayContaining(['5599988887777', '9988887777', '559988887777']));
  });
  it('tira o 55 quando a pessoa digita com DDI', () => {
    expect(variantesTelefone('+55 99 98888-7777')).toEqual(expect.arrayContaining(['99988887777', '9988887777']));
  });
  it('número sem o 9 também procura com o 9', () => {
    expect(variantesTelefone('99 8888-7777')).toContain('99988887777');
  });
});

describe('POST /api/auth/login', () => {
  for (const login of ['99988887777', '(99) 9 8888-7777', '5599988887777', '99 8888-7777', 'daniele@romatec.com', ' DANIELE@romatec.com']) {
    it(`entra com "${login}"`, async () => {
      const r = await request(app).post('/api/auth/login').set('X-Forwarded-For', ip()).send({ login, senha: 'senhaBoa123' });
      expect(r.status).toBe(200);
      expect(r.body.user.name).toBe('Daniele Teste');
    });
  }
  it('senha errada continua barrada', async () => {
    const r = await request(app).post('/api/auth/login').set('X-Forwarded-For', ip()).send({ login: '99988887777', senha: 'errada123' });
    expect(r.status).toBe(401);
  });
});
