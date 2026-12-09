// v3.223.0: "Esqueci minha senha" — link de 30 min pelo WhatsApp do cadastro.
// Roda as rotas reais de src/routes/auth.ts sobre um Express mínimo, com banco e WhatsApp em memória.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
process.env.PUBLIC_BASE_URL = 'https://zayra.teste';

type Reset = { id: number; user_id: number; token_hash: string; expira: number; used_at: number | null };
const db = {
  users: [{ id: 7, name: 'José Romário', email: 'ceo@romatec.com', phone: '5599991234567', password_hash: 'velho', failed_login_attempts: 3, locked_until: 'x', deleted_at: null }],
  resets: [] as Reset[],
};
const enviados: Array<{ to: string; msg: string }> = [];

vi.mock('../database/connection', () => {
  const execute = vi.fn(async (sql: string, p: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (/FROM users/i.test(s) && /SELECT/i.test(s)) {
      const alvo = String(p[0]);
      const u = db.users.filter((x) => x.email === alvo || x.phone.replace(/\D/g, '') === alvo.replace(/\D/g, ''));
      return [u, []];
    }
    if (/UPDATE password_resets SET used_at = NOW\(\) WHERE user_id/i.test(s)) {
      db.resets.forEach((r) => { if (r.user_id === p[0] && r.used_at == null) r.used_at = Date.now(); });
      return [{ affectedRows: 1 }, []];
    }
    if (/INSERT INTO password_resets/i.test(s)) {
      db.resets.push({ id: db.resets.length + 1, user_id: Number(p[0]), token_hash: String(p[1]), expira: Date.now() + 30 * 60_000, used_at: null });
      return [{ insertId: db.resets.length }, []];
    }
    if (/SELECT id, user_id FROM password_resets/i.test(s)) {
      const r = db.resets.filter((x) => x.token_hash === p[0] && x.used_at == null && x.expira > Date.now()).slice(-1);
      return [r, []];
    }
    if (/UPDATE password_resets SET used_at = NOW\(\) WHERE id/i.test(s)) {
      const r = db.resets.find((x) => x.id === p[0] && x.used_at == null);
      if (r) r.used_at = Date.now();
      return [{ affectedRows: r ? 1 : 0 }, []];
    }
    if (/UPDATE users SET password_hash/i.test(s)) {
      const u = db.users.find((x) => x.id === p[1]);
      if (u) { u.password_hash = String(p[0]); u.failed_login_attempts = 0; u.locked_until = null as never; }
      return [{ affectedRows: u ? 1 : 0 }, []];
    }
    return [[], []];
  });
  return { default: { execute, query: execute } };
});
vi.mock('../integrations/whatsapp', () => ({
  sendReply: vi.fn(async (to: string, msg: string) => { enviados.push({ to, msg }); return { phone: to }; }),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let app: any;
beforeAll(async () => {
  const router = (await import('../routes/auth')).default;
  app = express(); app.set('trust proxy', true); app.use(express.json()); app.use('/api/auth', router);
});
let ipN = 0;
const ip = () => `10.0.0.${++ipN}`; // cada teste com IP próprio: o limite de 5 pedidos/15 min não interfere
beforeEach(() => { enviados.length = 0; db.resets.length = 0; });

const tokenDoLink = () => /\?t=([a-f0-9]{64})/.exec(enviados[0]?.msg ?? '')?.[1] ?? '';

describe('POST /api/auth/esqueci-senha', () => {
  it('manda o link de 30 min no WhatsApp do cadastro', async () => {
    const r = await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', ip()).send({ login: 'ceo@romatec.com' });
    expect(r.status).toBe(200);
    expect(enviados).toHaveLength(1);
    expect(enviados[0].to).toBe('5599991234567');
    expect(enviados[0].msg).toContain('https://zayra.teste/redefinir-senha.html?t=');
    expect(enviados[0].msg).toContain('30 minutos');
    expect(db.resets[0].token_hash).not.toBe(tokenDoLink()); // no banco fica só o hash
  });
  it('resposta igual para quem não tem cadastro (não revela usuário) e não envia nada', async () => {
    const a = await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', ip()).send({ login: 'ninguem@x.com' });
    const b = await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', ip()).send({ login: 'ceo@romatec.com' });
    expect(a.status).toBe(200);
    expect(a.body).toEqual(b.body);
    expect(enviados).toHaveLength(1);
  });
  it('pedido novo invalida o link anterior', async () => {
    const x = ip();
    await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', x).send({ login: 'ceo@romatec.com' });
    const primeiro = tokenDoLink(); enviados.length = 0;
    await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', x).send({ login: 'ceo@romatec.com' });
    const r = await request(app).post('/api/auth/redefinir-senha').set('X-Forwarded-For', ip()).send({ token: primeiro, senha: 'NovaSenha123' });
    expect(r.status).toBe(400);
  });
});

describe('POST /api/auth/redefinir-senha', () => {
  it('troca a senha, destrava a conta e o link não serve de novo', async () => {
    await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', ip()).send({ login: 'ceo@romatec.com' });
    const t = tokenDoLink();
    const ok = await request(app).post('/api/auth/redefinir-senha').set('X-Forwarded-For', ip()).send({ token: t, senha: 'NovaSenha123' });
    expect(ok.status).toBe(200);
    expect(db.users[0].password_hash).not.toBe('velho');
    expect(db.users[0].failed_login_attempts).toBe(0);
    const de_novo = await request(app).post('/api/auth/redefinir-senha').set('X-Forwarded-For', ip()).send({ token: t, senha: 'OutraSenha123' });
    expect(de_novo.status).toBe(400);
  });
  it('recusa senha curta e link mal formado', async () => {
    expect((await request(app).post('/api/auth/redefinir-senha').set('X-Forwarded-For', ip()).send({ token: 'a'.repeat(64), senha: '123' })).status).toBe(400);
    expect((await request(app).post('/api/auth/redefinir-senha').set('X-Forwarded-For', ip()).send({ token: 'xyz', senha: 'NovaSenha123' })).status).toBe(400);
  });
  it('limita pedidos repetidos do mesmo aparelho (5 a cada 15 min)', async () => {
    const x = ip(); let ultimo = 0;
    for (let i = 0; i < 6; i++) ultimo = (await request(app).post('/api/auth/esqueci-senha').set('X-Forwarded-For', x).send({ login: 'ninguem@x.com' })).status;
    expect(ultimo).toBe(429);
  });
});
