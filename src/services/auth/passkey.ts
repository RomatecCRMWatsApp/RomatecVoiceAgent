// v3.242.0: entrar com rosto ou digital (passkey / WebAuthn). Receita: skill login-passkey.
// O aparelho guarda a chave e confere o rosto/digital; a ZAYRA guarda só a CHAVE PÚBLICA e confere a assinatura.
// Rosto, digital e senha do aparelho nunca chegam ao servidor.
//
// RP ID: a ZAYRA roda em <nome>.up.railway.app (up.railway.app é sufixo público), então a chave fica
// presa ao endereço completo. PASSKEY_RP_ID / PASSKEY_ORIGINS sobrepõem (domínio próprio ou teste local).

import crypto from 'crypto';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import pool from '../../database/connection';

const VALIDADE_MS = 5 * 60 * 1000;

export interface RP { rpID: string; origens: string[] }

/** Monta o RP a partir do host que o navegador vê (atrás do proxy do Railway vem em X-Forwarded-Host) */
export function rpDaRequisicao(headers: Record<string, unknown>): RP {
  const hostComPorta = String(headers['x-forwarded-host'] ?? headers.host ?? '').split(',')[0].trim().toLowerCase();
  const host = hostComPorta.replace(/:\d+$/, '');
  const rpID = (process.env.PASSKEY_RP_ID || host || 'localhost').trim();
  const local = host === 'localhost' || host === '127.0.0.1';
  const extras = String(process.env.PASSKEY_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const origens = [`https://${hostComPorta}`, `https://${rpID}`, `https://www.${rpID}`, ...(local ? [`http://${hostComPorta}`] : []), ...extras];
  return { rpID, origens: Array.from(new Set(origens)) };
}

export function nomeDoAparelho(ua: string): string {
  const u = String(ua ?? '');
  if (/iPhone/i.test(u)) return 'iPhone';
  if (/iPad/i.test(u)) return 'iPad';
  if (/Android/i.test(u)) return 'Celular Android';
  if (/Macintosh|Mac OS X/i.test(u)) return 'Mac';
  if (/Windows/i.test(u)) return 'Computador Windows';
  if (/Linux/i.test(u)) return 'Computador Linux';
  return 'Aparelho';
}

let tabelasProntas = false;
export async function garantirTabelas(): Promise<void> {
  if (tabelasProntas) return;
  await pool.execute(`CREATE TABLE IF NOT EXISTS passkeys (
    id VARCHAR(255) NOT NULL PRIMARY KEY, user_id INT NOT NULL, public_key TEXT NOT NULL,
    sign_count INT NOT NULL DEFAULT 0, transports VARCHAR(255) NULL, nome VARCHAR(80) NOT NULL,
    criado_em BIGINT NOT NULL, usado_em BIGINT NULL, INDEX idx_passkeys_user (user_id))`);
  await pool.execute(`CREATE TABLE IF NOT EXISTS passkey_desafios (
    id VARCHAR(64) NOT NULL PRIMARY KEY, challenge VARCHAR(255) NOT NULL, tipo VARCHAR(10) NOT NULL,
    user_id INT NULL, expira BIGINT NOT NULL)`);
  tabelasProntas = true;
}

async function guardarDesafio(challenge: string, tipo: 'cadastro' | 'entrada', userId: number | null): Promise<string> {
  await garantirTabelas();
  await pool.execute(`DELETE FROM passkey_desafios WHERE expira < ?`, [Date.now()]);
  const id = crypto.randomUUID();
  await pool.execute(`INSERT INTO passkey_desafios (id, challenge, tipo, user_id, expira) VALUES (?, ?, ?, ?, ?)`,
    [id, challenge, tipo, userId, Date.now() + VALIDADE_MS]);
  return id;
}

/** Uso único: lê e apaga; só vale se o DELETE apagou (outro pedido não usou antes), é do tipo certo e não venceu */
async function consumirDesafio(id: string, tipo: 'cadastro' | 'entrada', userId: number | null): Promise<string> {
  await garantirTabelas();
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT * FROM passkey_desafios WHERE id = ? LIMIT 1`, [String(id ?? '')]);
  const d = rows[0];
  if (!d) throw new Error('O pedido venceu. Tente de novo.');
  const [del] = await pool.execute<ResultSetHeader>(`DELETE FROM passkey_desafios WHERE id = ?`, [d.id]);
  if (!del.affectedRows) throw new Error('O pedido venceu. Tente de novo.');
  if (d.tipo !== tipo || Number(d.expira) < Date.now()) throw new Error('O pedido venceu. Tente de novo.');
  if (tipo === 'cadastro' && Number(d.user_id) !== Number(userId)) throw new Error('O pedido venceu. Tente de novo.');
  return String(d.challenge);
}

export async function opcoesCadastro(rp: RP, usuario: { id: number; email: string; name: string }) {
  await garantirTabelas();
  const [minhas] = await pool.execute<RowDataPacket[]>(`SELECT id, transports FROM passkeys WHERE user_id = ?`, [usuario.id]);
  const opcoes = await generateRegistrationOptions({
    rpID: rp.rpID, rpName: 'ZAYRA · Romatec',
    userName: usuario.email || `usuario${usuario.id}`, userDisplayName: usuario.name || usuario.email || 'Usuário',
    userID: new TextEncoder().encode(String(usuario.id)),
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: minhas.map(c => ({ id: String(c.id), transports: c.transports ? String(c.transports).split(',') as never : undefined })),
  });
  const desafioId = await guardarDesafio(opcoes.challenge, 'cadastro', usuario.id);
  return { desafio_id: desafioId, opcoes };
}

export async function cadastrar(rp: RP, userId: number, desafioId: string, credencial: any, userAgent: string) {
  const challenge = await consumirDesafio(desafioId, 'cadastro', userId);
  let v;
  try {
    v = await verifyRegistrationResponse({ response: credencial, expectedChallenge: challenge, expectedOrigin: rp.origens, expectedRPID: rp.rpID, requireUserVerification: true });
  } catch (e) { throw new Error(`Não consegui conferir este aparelho: ${(e as Error).message}`); }
  if (!v.verified || !v.registrationInfo) throw new Error('Não consegui conferir este aparelho.');
  const c = v.registrationInfo.credential;
  const [ja] = await pool.execute<RowDataPacket[]>(`SELECT id FROM passkeys WHERE id = ? LIMIT 1`, [c.id]);
  if (ja[0]) throw new Error('Este aparelho já está ativado.');
  const nome = nomeDoAparelho(userAgent);
  const transports = ((credencial?.response?.transports ?? c.transports ?? []) as string[]).join(',') || null;
  await pool.execute(`INSERT INTO passkeys (id, user_id, public_key, sign_count, transports, nome, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [c.id, userId, isoBase64URL.fromBuffer(c.publicKey), c.counter || 0, transports, nome, Date.now()]);
  return { id: c.id, nome };
}

export async function opcoesEntrada(rp: RP) {
  const opcoes = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: 'required' });
  const desafioId = await guardarDesafio(opcoes.challenge, 'entrada', null);
  return { desafio_id: desafioId, opcoes };
}

/** Confere a assinatura e devolve o id do usuário (a rota abre a MESMA sessão do login por senha/Google) */
export async function entrar(rp: RP, desafioId: string, credencial: any): Promise<number> {
  const challenge = await consumirDesafio(desafioId, 'entrada', null);
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT * FROM passkeys WHERE id = ? LIMIT 1`, [String(credencial?.id ?? '')]);
  const chave = rows[0];
  if (!chave) throw new Error('Este aparelho não está ativado na ZAYRA. Entre com sua senha e ative em Configurações › Segurança.');
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response: credencial, expectedChallenge: challenge, expectedOrigin: rp.origens, expectedRPID: rp.rpID, requireUserVerification: true,
      credential: { id: String(chave.id), publicKey: isoBase64URL.toBuffer(String(chave.public_key)), counter: Number(chave.sign_count) || 0,
        transports: chave.transports ? String(chave.transports).split(',') as never : undefined },
    });
  } catch { throw new Error('Não consegui confirmar o rosto ou a digital. Tente de novo ou entre com a senha.'); }
  if (!v.verified) throw new Error('Não consegui confirmar o rosto ou a digital.');
  await pool.execute(`UPDATE passkeys SET sign_count = ?, usado_em = ? WHERE id = ?`, [v.authenticationInfo.newCounter, Date.now(), chave.id]);
  return Number(chave.user_id);
}

export async function listar(userId: number) {
  await garantirTabelas();
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, nome, criado_em, usado_em FROM passkeys WHERE user_id = ? ORDER BY criado_em DESC`, [userId]);
  return rows.map(r => ({ id: String(r.id), nome: String(r.nome), criado_em: Number(r.criado_em), usado_em: r.usado_em ? Number(r.usado_em) : null }));
}

export async function remover(userId: number, id: string) {
  await garantirTabelas();
  const [r] = await pool.execute<ResultSetHeader>(`DELETE FROM passkeys WHERE id = ? AND user_id = ?`, [String(id), userId]);
  if (!r.affectedRows) throw new Error('Aparelho não encontrado.');
  return { removido: true };
}
