// v3.24.0: PR A Auth Foundation — rotas /api/auth/*.
//
// Endpoints:
//   POST /api/auth/login   — body { login, senha }. Aceita email OU telefone.
//                            Set-Cookie httpOnly + retorna user info (sem token).
//   POST /api/auth/logout  — invalida JWT atual via blacklist (jti).
//   GET  /api/auth/me      — retorna user do JWT atual (testa que sessao tá viva).
//
// Rate limit aplicado APENAS em /login (5 tentativas/15min por IP).
// Pra limit por login (10/1h), check manual em auth_logs (mais barato que
// rate-limit store dedicado por key dinamica).
//
// Cada attempt (sucesso OU falha) loga em auth_logs sem senha. Motivo_falha
// preenchido pra debugging (usuario_nao_existe, senha_invalida, locked, etc).

import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '../database/connection';
import {
  verifyPassword,
  hashPassword,
  issueJWT,
  blacklistJti,
  buildAuthCookieOptions,
  COOKIE_NAME,
  type AuthRole,
} from '../services/auth';
import { requireAuth, type AuthedRequest } from '../middleware/auth';
import { sendReply } from '../integrations/whatsapp';

const router = Router();

// ─── Rate limit ───────────────────────────────────────────────────────
// 5 tentativas / 15 min por IP. Mensagem em pt-BR.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,  // só conta tentativas FALHADAS — boa pratica
  message: {
    error: 'Muitas tentativas de login deste IP. Aguarde 15 minutos.',
  },
});

// v3.235.3: retorno do Google (modo redirect) tem trava própria e, se travar, volta para o login com o aviso
// (antes mostrava o JSON cru na tela do celular). O token do Google já vem assinado — 20/15 min por IP basta.
const googleRedirectLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    res.redirect(303, '/login?erro_google=' + encodeURIComponent('Muitas tentativas. Aguarde alguns minutos e tente de novo.'));
  },
});

// ─── Helpers ──────────────────────────────────────────────────────────
async function registrarTentativa(input: {
  user_id: number | null;
  login_attempt: string;
  ip: string;
  user_agent: string | null;
  sucesso: boolean;
  motivo_falha?: string;
}): Promise<void> {
  try {
    await pool.execute(
      `INSERT INTO auth_logs (user_id, login_attempt, ip, user_agent, sucesso, motivo_falha)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.user_id,
        input.login_attempt.slice(0, 255),
        input.ip.slice(0, 45),
        input.user_agent ? input.user_agent.slice(0, 1000) : null,
        input.sucesso ? 1 : 0,
        input.motivo_falha?.slice(0, 100) ?? null,
      ],
    );
  } catch (err) {
    // Nao bloquear login se log falhar — apenas warn
    console.warn('[auth] falha registrar tentativa em auth_logs:', (err as Error).message);
  }
}

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  phone: string | null;
  failed_login_attempts: number;
  locked_until: Date | string | null;
  deleted_at: Date | string | null;
}

interface TenantUserRow extends RowDataPacket {
  tenant_id: number;
  role: AuthRole;
  equipe_id: number | null;
}

function isPhone(login: string): boolean {
  // 10-15 digitos (DDI opcional + DDD + numero). Tira tudo nao-digito antes.
  const digits = login.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

/**
 * v3.234.0: formas do mesmo celular que podem estar no cadastro.
 * O telefone foi gravado de jeitos diferentes ao longo do tempo (com/sem 55, com/sem o 9),
 * e a comparação exata barrava quem digitava de outro jeito ("Login ou senha inválidos"
 * com a senha certa). A primeira posição é sempre o que a pessoa digitou. Pura — testável.
 */
export function variantesTelefone(login: string): string[] {
  const d = login.replace(/\D/g, '');
  const nac = (d.length === 12 || d.length === 13) && d.startsWith('55') ? d.slice(2) : d;
  const out: string[] = [d];
  const add = (v: string) => { if (!out.includes(v)) out.push(v); };
  if (nac.length !== 10 && nac.length !== 11) return out;
  const nacionais = [nac];
  if (nac.length === 11 && nac[2] === '9') nacionais.push(nac.slice(0, 2) + nac.slice(3)); // sem o 9
  if (nac.length === 10 && /[6-9]/.test(nac[2])) nacionais.push(nac.slice(0, 2) + '9' + nac.slice(2)); // com o 9
  nacionais.forEach((n) => { add(n); add('55' + n); });
  return out;
}

async function buscarUserPorLogin(login: string): Promise<UserRow | null> {
  const isPhoneInput = isPhone(login);
  if (isPhoneInput) {
    const digits = login.replace(/\D/g, '');
    const variantes = variantesTelefone(login);
    const marcas = variantes.map(() => '?').join(', ');
    // Prefere o cadastro idêntico ao digitado; senão, qualquer variante do mesmo número.
    const [rows] = await pool.execute<UserRow[]>(
      `SELECT * FROM users
        WHERE phone IS NOT NULL
          AND REGEXP_REPLACE(phone, '[^0-9]', '') IN (${marcas})
          AND deleted_at IS NULL
        ORDER BY (REGEXP_REPLACE(phone, '[^0-9]', '') = ?) DESC, id ASC
        LIMIT 1`,
      [...variantes, digits],
    );
    if (rows[0]) return rows[0];
    // v3.169.0: equipe do PA entra com o CPF (login guardado como <cpf>@campo.romatec.local)
    if (digits.length === 11) {
      const [porCpf] = await pool.execute<UserRow[]>(
        `SELECT * FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
        [`${digits}@campo.romatec.local`],
      );
      return porCpf[0] || null;
    }
    return null;
  } else {
    const [rows] = await pool.execute<UserRow[]>(
      // v3.234.0: e-mail ditado/colado com espaço ou maiúscula (no digitado e no cadastro) não barra mais
      `SELECT * FROM users WHERE LOWER(TRIM(email)) = ? AND deleted_at IS NULL LIMIT 1`,
      [login.replace(/\s+/g, '').toLowerCase()],
    );
    return rows[0] || null;
  }
}

async function buscarTenantUser(user_id: number): Promise<TenantUserRow | null> {
  const [rows] = await pool.execute<TenantUserRow[]>(
    `SELECT tenant_id, role, equipe_id FROM tenant_users
      WHERE user_id = ? ORDER BY tenant_id ASC LIMIT 1`,
    [user_id],
  );
  return rows[0] || null;
}

// ─── POST /api/auth/login ─────────────────────────────────────────────
router.post('/login', loginLimiter, async (req: Request, res: Response) => {
  const ip = (req.ip || req.headers['x-forwarded-for'] || 'desconhecido').toString().slice(0, 45);
  const ua = (req.headers['user-agent'] as string | undefined) || null;
  const body = (req.body || {}) as { login?: string; senha?: string };
  const login = (body.login || '').trim();
  const senha = body.senha || '';

  if (!login || !senha) {
    res.status(400).json({ error: 'login e senha sao obrigatorios.' });
    return;
  }
  if (senha.length < 4) {
    // 4 e' deliberadamente baixo aqui pra nao revelar requisito real e ajudar fuzzers.
    // hashPassword valida >= 8 no signup.
    await registrarTentativa({ user_id: null, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'senha_muito_curta' });
    res.status(401).json({ error: 'Login ou senha invalidos.' });
    return;
  }

  let user: UserRow | null;
  try {
    user = await buscarUserPorLogin(login);
  } catch (err) {
    console.error('[auth] erro buscar user:', (err as Error).message);
    await registrarTentativa({ user_id: null, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'db_error' });
    res.status(500).json({ error: 'Erro interno. Tente novamente.' });
    return;
  }

  if (!user) {
    await registrarTentativa({ user_id: null, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'usuario_nao_existe' });
    res.status(401).json({ error: 'Login ou senha invalidos.' });
    return;
  }

  // Check locked_until — bloqueado por failed attempts (gerenciado em outro flow futuro)
  if (user.locked_until) {
    const lockedUntilDate = user.locked_until instanceof Date ? user.locked_until : new Date(user.locked_until);
    if (lockedUntilDate.getTime() > Date.now()) {
      await registrarTentativa({ user_id: user.id, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'locked' });
      res.status(403).json({
        error: `Conta temporariamente bloqueada ate ${lockedUntilDate.toISOString()}.`,
      });
      return;
    }
  }

  const ok = await verifyPassword(senha, user.password_hash);
  if (!ok) {
    await registrarTentativa({ user_id: user.id, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'senha_invalida' });
    // Incrementa failed_login_attempts. Se passar de 10 em 1h, bloqueia 1h.
    await pool.execute(
      `UPDATE users SET failed_login_attempts = failed_login_attempts + 1 WHERE id = ?`,
      [user.id],
    );
    res.status(401).json({ error: 'Login ou senha invalidos.' });
    return;
  }

  // Login OK — busca tenant + role
  const tu = await buscarTenantUser(user.id);
  if (!tu) {
    // User existe mas sem vinculo a tenant — caso de seed incompleto
    await registrarTentativa({ user_id: user.id, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'sem_tenant_user' });
    res.status(403).json({ error: 'Usuario sem vinculo a tenant. Contate o admin.' });
    return;
  }

  // Reset failed attempts + atualiza last_login
  await pool.execute(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL,
      last_login_at = CURRENT_TIMESTAMP, last_login_ip = ?
     WHERE id = ?`,
    [ip, user.id],
  );

  const { token, expiresIn } = issueJWT({
    sub: String(user.id),
    role: tu.role,
    tenant_id: tu.tenant_id,
    equipe_id: tu.equipe_id,
    name: user.name,
  });

  const cookieOpts = buildAuthCookieOptions(expiresIn);
  res.cookie(COOKIE_NAME, token, cookieOpts);
  const googleLigado = await ligarGooglePendente(req, res, user.id);

  await registrarTentativa({ user_id: user.id, login_attempt: login, ip, user_agent: ua, sucesso: true });

  // v3.169.0: equipe do PA (role viewer + perfil no PA) cai direto na Gestão de PA
  let destino: string | null = null;
  if (tu.role === 'viewer') {
    try {
      const { acessoPa } = await import('../services/pa/paEquipe');
      if ((await acessoPa(String(user.id))).perfil) destino = '/pa.html';
    } catch { /* sem módulo PA → fluxo normal */ }
  }

  res.json({
    ok: true,
    google_ligado: googleLigado,
    destino,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: tu.role,
      tenant_id: tu.tenant_id,
      equipe_id: tu.equipe_id,
    },
    expires_in: expiresIn,
  });
});

// ─── POST /api/auth/google ────────────────────────────────────────────
// v3.235.0: entrar com a conta Google. Só entra quem já tem cadastro (e-mail igual)
// e vínculo a tenant — o Google não cria usuário na ZAYRA.
// v3.235.5: Google com e-mail diferente do cadastro — liga o Google à conta depois de um login com senha.
async function garantirTabelaLoginGoogle(): Promise<void> {
  await pool.execute(`CREATE TABLE IF NOT EXISTS login_google (
    email VARCHAR(190) NOT NULL PRIMARY KEY,
    user_id INT NOT NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}
const COOKIE_GOOGLE_PENDENTE = 'g_pendente';
const opcoesGooglePendente = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, maxAge: 15 * 60 * 1000, path: '/' });

/** Depois do login com senha: se havia um Google não reconhecido há pouco neste aparelho, liga ao usuário */
async function ligarGooglePendente(req: Request, res: Response, userId: number): Promise<string | null> {
  const cred = String((req as Request & { cookies?: Record<string, string> }).cookies?.[COOKIE_GOOGLE_PENDENTE] || '');
  if (!cred) return null;
  res.clearCookie(COOKIE_GOOGLE_PENDENTE, { path: '/' });
  try {
    const { conferirCredencialGoogle } = await import('../services/auth/loginGoogle');
    const conta = await conferirCredencialGoogle(cred);
    await garantirTabelaLoginGoogle();
    await pool.execute(`INSERT INTO login_google (email, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)`, [conta.email, userId]);
    console.log(`[auth/google] ${conta.email} ligado ao usuario ${userId}`);
    return conta.email;
  } catch (err) {
    console.warn('[auth/google] nao foi possivel ligar o Google pendente:', (err as Error).message);
    return null;
  }
}

type ResultadoGoogle =
  | { ok: true; destino: string | null; user: Record<string, unknown>; expires_in: number | string }
  | { ok: false; status: number; error: string };

// v3.235.2: núcleo comum do login Google (popup = JSON; redirect = formulário do Google no app instalado)
async function entrarComGoogle(req: Request, res: Response, credential: string): Promise<ResultadoGoogle> {
  const ip = (req.ip || req.headers['x-forwarded-for'] || 'desconhecido').toString().slice(0, 45);
  const ua = (req.headers['user-agent'] as string | undefined) || null;
  let conta;
  try {
    const { conferirCredencialGoogle } = await import('../services/auth/loginGoogle');
    conta = await conferirCredencialGoogle(credential);
  } catch (err) {
    await registrarTentativa({ user_id: null, login_attempt: 'google', ip, user_agent: ua, sucesso: false, motivo_falha: 'google_invalido' });
    return { ok: false, status: 401, error: (err as Error).message };
  }
  const login = `google:${conta.email}`;
  let user: UserRow | null = null;
  try {
    const [rows] = await pool.execute<UserRow[]>(
      `SELECT * FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 1`,
      [conta.email],
    );
    user = rows[0] || null;
  } catch (err) {
    console.error('[auth/google] erro buscar user:', (err as Error).message);
    return { ok: false, status: 500, error: 'Erro interno. Tente novamente.' };
  }
  if (!user) {
    try {
      await garantirTabelaLoginGoogle();
      const [lig] = await pool.execute<UserRow[]>(
        `SELECT u.* FROM login_google g JOIN users u ON u.id = g.user_id WHERE g.email = ? AND u.deleted_at IS NULL LIMIT 1`,
        [conta.email],
      );
      user = lig[0] || null;
    } catch (err) {
      console.error('[auth/google] erro buscar vinculo:', (err as Error).message);
    }
  }
  if (!user) {
    await registrarTentativa({ user_id: null, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'usuario_nao_existe' });
    res.cookie(COOKIE_GOOGLE_PENDENTE, credential, opcoesGooglePendente());
    return { ok: false, status: 403, error: `O Google ${conta.email} ainda não está ligado a uma conta da ZAYRA. Entre uma vez com seu login e senha aqui embaixo: a ZAYRA liga este Google à sua conta e, nas próximas vezes, é só tocar no Google.` };
  }
  return abrirSessao(req, res, user, login);
}

// v3.242.0: abre a sessão (mesmo cookie do login por senha) — usado pelo Google e pela passkey
async function abrirSessao(req: Request, res: Response, user: UserRow, login: string): Promise<ResultadoGoogle> {
  const ip = (req.ip || req.headers['x-forwarded-for'] || 'desconhecido').toString().slice(0, 45);
  const ua = (req.headers['user-agent'] as string | undefined) || null;
  if (user.locked_until) {
    const ate = user.locked_until instanceof Date ? user.locked_until : new Date(user.locked_until);
    if (ate.getTime() > Date.now()) {
      return { ok: false, status: 403, error: `Conta temporariamente bloqueada ate ${ate.toISOString()}.` };
    }
  }
  const tu = await buscarTenantUser(user.id);
  if (!tu) {
    await registrarTentativa({ user_id: user.id, login_attempt: login, ip, user_agent: ua, sucesso: false, motivo_falha: 'sem_tenant_user' });
    return { ok: false, status: 403, error: 'Usuario sem vinculo a tenant. Contate o admin.' };
  }
  await pool.execute(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL,
      last_login_at = CURRENT_TIMESTAMP, last_login_ip = ?
     WHERE id = ?`,
    [ip, user.id],
  );
  const { token, expiresIn } = issueJWT({
    sub: String(user.id), role: tu.role, tenant_id: tu.tenant_id, equipe_id: tu.equipe_id, name: user.name,
  });
  res.cookie(COOKIE_NAME, token, buildAuthCookieOptions(expiresIn));
  await registrarTentativa({ user_id: user.id, login_attempt: login, ip, user_agent: ua, sucesso: true });
  let destino: string | null = null;
  if (tu.role === 'viewer') {
    try {
      const { acessoPa } = await import('../services/pa/paEquipe');
      if ((await acessoPa(String(user.id))).perfil) destino = '/pa.html';
    } catch { /* sem módulo PA */ }
  }
  return {
    ok: true, destino,
    user: { id: user.id, email: user.email, name: user.name, role: tu.role, tenant_id: tu.tenant_id, equipe_id: tu.equipe_id },
    expires_in: expiresIn,
  };
}

router.post('/google', loginLimiter, async (req: Request, res: Response) => {
  const r = await entrarComGoogle(req, res, String((req.body || {}).credential || ''));
  if (!r.ok) { res.status(r.status).json({ error: r.error }); return; }
  res.json(r);
});

// v3.235.2: modo redirect do Google (app instalado na tela do iPhone não recebe a resposta do popup).
// O Google manda um formulário com credential + g_csrf_token; conferimos o token duplo (cookie = corpo).
router.post('/google/redirect', googleRedirectLimiter, async (req: Request, res: Response) => {
  const corpo = (req.body || {}) as Record<string, unknown>;
  const csrfCorpo = String(corpo.g_csrf_token || '');
  const csrfCookie = String((req as Request & { cookies?: Record<string, string> }).cookies?.g_csrf_token || '');
  const voltar = (msg: string) => res.redirect(303, '/login?erro_google=' + encodeURIComponent(msg));
  if (!csrfCorpo || csrfCorpo !== csrfCookie) { voltar('Não foi possível confirmar o login do Google. Tente de novo.'); return; }
  const r = await entrarComGoogle(req, res, String(corpo.credential || ''));
  if (!r.ok) { voltar(r.error); return; }
  const role = String((r.user as { role?: unknown }).role || '');
  res.redirect(303, r.destino || (role === 'colaborador' ? '/minha-quinzena' : '/obras'));
});


// ─── Passkey: entrar com rosto ou digital (v3.242.0) ─────────────────
// Receita na skill login-passkey. Entrada pública com limite; gestão sempre filtrando pelo dono.
const passkeyOpcoesLimiter = rateLimit({
  windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde um minuto e tente de novo.' },
});
const passkeyEntrarLimiter = rateLimit({
  windowMs: 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde um minuto e tente de novo.' },
});

router.post('/passkey/entrar/opcoes', passkeyOpcoesLimiter, async (req: Request, res: Response) => {
  try {
    const P = await import('../services/auth/passkey');
    res.json(await P.opcoesEntrada(P.rpDaRequisicao(req.headers)));
  } catch (err) { res.status(400).json({ error: (err as Error).message }); }
});

router.post('/passkey/entrar', passkeyEntrarLimiter, async (req: Request, res: Response) => {
  const ip = (req.ip || req.headers['x-forwarded-for'] || 'desconhecido').toString().slice(0, 45);
  const ua = (req.headers['user-agent'] as string | undefined) || null;
  const body = (req.body || {}) as { desafio_id?: string; credencial?: unknown };
  try {
    const P = await import('../services/auth/passkey');
    const userId = await P.entrar(P.rpDaRequisicao(req.headers), String(body.desafio_id || ''), body.credencial);
    const [rows] = await pool.execute<UserRow[]>(`SELECT * FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [userId]);
    const user = rows[0];
    if (!user) { res.status(401).json({ error: 'Este acesso não está ativo. Fale com a Romatec.' }); return; }
    const r = await abrirSessao(req, res, user, `passkey:${user.id}`);
    if (!r.ok) { res.status(r.status).json({ error: r.error }); return; }
    res.json(r);
  } catch (err) {
    await registrarTentativa({ user_id: null, login_attempt: 'passkey', ip, user_agent: ua, sucesso: false, motivo_falha: 'passkey_invalida' });
    res.status(401).json({ error: (err as Error).message });
  }
});

router.post('/passkey/cadastro/opcoes', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = Number((req as AuthedRequest).user!.sub);
    const [rows] = await pool.execute<UserRow[]>(`SELECT * FROM users WHERE id = ? LIMIT 1`, [id]);
    const u = rows[0];
    if (!u) { res.status(404).json({ error: 'Usuário não encontrado.' }); return; }
    const P = await import('../services/auth/passkey');
    res.json(await P.opcoesCadastro(P.rpDaRequisicao(req.headers), { id, email: u.email, name: u.name }));
  } catch (err) { res.status(400).json({ error: (err as Error).message }); }
});

router.post('/passkey/cadastro', requireAuth, async (req: Request, res: Response) => {
  const body = (req.body || {}) as { desafio_id?: string; credencial?: unknown };
  try {
    const P = await import('../services/auth/passkey');
    const r = await P.cadastrar(P.rpDaRequisicao(req.headers), Number((req as AuthedRequest).user!.sub),
      String(body.desafio_id || ''), body.credencial, String(req.headers['user-agent'] || ''));
    res.json({ ok: true, ...r });
  } catch (err) { res.status(400).json({ error: (err as Error).message }); }
});

router.get('/passkey', requireAuth, async (req: Request, res: Response) => {
  try {
    const P = await import('../services/auth/passkey');
    res.json({ aparelhos: await P.listar(Number((req as AuthedRequest).user!.sub)) });
  } catch (err) { res.status(500).json({ error: (err as Error).message }); }
});

router.delete('/passkey/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const P = await import('../services/auth/passkey');
    res.json(await P.remover(Number((req as AuthedRequest).user!.sub), String(req.params.id)));
  } catch (err) { res.status(404).json({ error: (err as Error).message }); }
});

// ─── POST /api/auth/logout ────────────────────────────────────────────
// Invalida JWT atual via blacklist (jti). Limpa cookie.
router.post('/logout', requireAuth, (req: Request, res: Response) => {
  const user = (req as AuthedRequest).user;
  if (user?.jti && user.exp) {
    blacklistJti(user.jti, user.exp);
  }
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

// ─── GET /api/auth/me ─────────────────────────────────────────────────
// Retorna user atual baseado no JWT. Util pro front saber se a sessao ta viva.
router.get('/me', requireAuth, (req: Request, res: Response) => {
  const user = (req as AuthedRequest).user!;
  res.json({
    id: Number(user.sub),
    name: user.name,
    role: user.role,
    tenant_id: user.tenant_id,
    equipe_id: user.equipe_id,
  });
});

// ─── PIN secundario (v3.50.0) ─────────────────────────────────────────
// Roles admin/owner dispensam PIN em qualquer rota (bypass automatico),
// mas TODOS podem cadastrar PIN se quiserem usar o sistema com outros logins.
// Mudanca de PIN exige senha atual (confirma identidade).

router.get('/me/pin/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as AuthedRequest).user!;
    const { statusPin } = await import('../services/pinSecundario');
    const st = await statusPin(Number(user.sub));
    res.json({ ...st, role: user.role, bypass: user.role === 'admin' || user.role === 'owner' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/me/pin', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as AuthedRequest).user!;
    const { senha, pin } = (req.body || {}) as { senha?: string; pin?: string };
    if (!senha || typeof senha !== 'string') {
      res.status(400).json({ error: 'Senha atual obrigatoria pra cadastrar/trocar PIN' });
      return;
    }
    const { validarFormatoPin, definirPin } = await import('../services/pinSecundario');
    if (!validarFormatoPin(pin)) {
      res.status(400).json({ error: 'PIN deve ter exatamente 4 digitos numericos' });
      return;
    }
    // Confirma senha atual
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [Number(user.sub)],
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Usuario nao encontrado' });
      return;
    }
    const senhaOk = await verifyPassword(senha, String(rows[0].password_hash));
    if (!senhaOk) {
      res.status(403).json({ error: 'Senha atual incorreta' });
      return;
    }
    await definirPin(Number(user.sub), pin as string);
    res.json({ ok: true, message: 'PIN cadastrado/atualizado com sucesso' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/me/pin', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as AuthedRequest).user!;
    const { senha } = (req.body || {}) as { senha?: string };
    if (!senha || typeof senha !== 'string') {
      res.status(400).json({ error: 'Senha atual obrigatoria pra remover PIN' });
      return;
    }
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT password_hash FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [Number(user.sub)],
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Usuario nao encontrado' });
      return;
    }
    const senhaOk = await verifyPassword(senha, String(rows[0].password_hash));
    if (!senhaOk) {
      res.status(403).json({ error: 'Senha atual incorreta' });
      return;
    }
    const { removerPin } = await import('../services/pinSecundario');
    await removerPin(Number(user.sub));
    res.json({ ok: true, message: 'PIN removido' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── v3.223.0: Esqueci a senha (link de 30 min pelo WhatsApp do cadastro) ────────────
// /api/auth/* já é rota pública no apiAuthGate (ROTAS_PUBLICAS_API).

const esqueciLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitos pedidos deste aparelho. Aguarde 15 minutos.' },
});

// Endereço público do link (mesma ordem do reciboPdf.getBaseUrl, sem carregar módulos de PDF no login)
const baseUrlPublica = (): string => (process.env.PUBLIC_BASE_URL || process.env.BASE_URL || process.env.APP_URL
  || 'https://romatecvoiceagent-production.up.railway.app').replace(/\/+$/, '');
const RESET_MINUTOS = 30;
const MSG_ESQUECI = 'Se o login estiver cadastrado com WhatsApp, o link para criar uma senha nova chega em instantes. Ele vale por 30 minutos.';
const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

router.post('/esqueci-senha', esqueciLimiter, async (req: Request, res: Response) => {
  const ip = (req.ip || req.headers['x-forwarded-for'] || 'desconhecido').toString().slice(0, 45);
  const login = String((req.body || {}).login || '').trim();
  if (login.length < 3) {
    res.status(400).json({ error: 'Informe o e-mail, o celular ou o CPF.' });
    return;
  }
  try {
    const user = await buscarUserPorLogin(login);
    if (user && user.phone) {
      // invalida links anteriores ainda não usados
      await pool.execute(`UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`, [user.id]);
      const token = crypto.randomBytes(32).toString('hex');
      await pool.execute(
        `INSERT INTO password_resets (user_id, token_hash, expires_at, ip) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ${RESET_MINUTOS} MINUTE), ?)`,
        [user.id, hashToken(token), ip],
      );
      const primeiro = String(user.name || '').trim().split(/\s+/)[0] || 'tudo bem';
      const link = `${baseUrlPublica()}/redefinir-senha.html?t=${token}`;
      await sendReply(
        user.phone,
        `Olá, ${primeiro}! Você pediu para criar uma senha nova na ZAYRA (Romatec).\n\nToque no link para criar a senha (vale por ${RESET_MINUTOS} minutos):\n${link}\n\nSe não foi você, ignore esta mensagem.`,
        { referencia: 'esqueci-senha' },
      ).catch(err => console.error('[auth] esqueci-senha: falha no WhatsApp:', (err as Error).message));
    }
  } catch (err) {
    console.error('[auth] esqueci-senha:', (err as Error).message);
  }
  // resposta sempre igual: não revela quem tem cadastro
  res.json({ ok: true, mensagem: MSG_ESQUECI });
});

router.post('/redefinir-senha', esqueciLimiter, async (req: Request, res: Response) => {
  const body = (req.body || {}) as { token?: string; senha?: string };
  const token = String(body.token || '');
  const senha = String(body.senha || '');
  if (!/^[a-f0-9]{64}$/.test(token)) {
    res.status(400).json({ error: 'Link inválido. Peça um novo em "Esqueci minha senha".' });
    return;
  }
  if (senha.length < 8) {
    res.status(400).json({ error: 'A senha precisa ter pelo menos 8 caracteres.' });
    return;
  }
  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, user_id FROM password_resets
        WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()
        ORDER BY id DESC LIMIT 1`,
      [hashToken(token)],
    );
    const reset = rows[0];
    if (!reset) {
      res.status(400).json({ error: 'Este link venceu ou já foi usado. Peça um novo em "Esqueci minha senha".' });
      return;
    }
    const hash = await hashPassword(senha);
    // marca o link como usado ANTES de trocar a senha (não pode ser usado duas vezes)
    const [upd] = await pool.execute<ResultSetHeader>(
      `UPDATE password_resets SET used_at = NOW() WHERE id = ? AND used_at IS NULL`,
      [reset.id],
    );
    if (upd.affectedRows !== 1) {
      res.status(400).json({ error: 'Este link já foi usado. Peça um novo em "Esqueci minha senha".' });
      return;
    }
    // v3.235.6: a tabela users de produção nasceu no esquema antigo (coluna updatedAt, sem updated_at) —
    // setar updated_at dava "Unknown column" e o "Erro interno". updatedAt já se atualiza sozinho.
    try {
      await pool.execute(
        `UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL
          WHERE id = ? AND deleted_at IS NULL`,
        [hash, reset.user_id],
      );
    } catch (err) {
      // não queima o link se a troca falhar: a pessoa pode tentar de novo com o mesmo link
      await pool.execute(`UPDATE password_resets SET used_at = NULL WHERE id = ?`, [reset.id]).catch(() => undefined);
      throw err;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[auth] redefinir-senha:', (err as Error).message);
    res.status(500).json({ error: 'Erro interno. Tente novamente.' });
  }
});

export default router;
