// v3.242.0: entrar com rosto ou digital — aparelho de SOFTWARE (EC P-256, atestado "none") faz cadastro e entrada de verdade.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createHash, generateKeyPairSync, sign as assinar } from 'crypto';
import { isoBase64URL, isoCBOR } from '@simplewebauthn/server/helpers';

const tabelas: Record<string, any[]> = { passkeys: [], passkey_desafios: [] };
vi.mock('../database/connection', () => ({
  default: {
    async execute(sqlTxt: string, p: any[] = []) {
      const q = sqlTxt.replace(/\s+/g, ' ').trim();
      if (q.startsWith('CREATE TABLE')) return [{}];
      if (q.startsWith('DELETE FROM passkey_desafios WHERE expira <')) { tabelas.passkey_desafios = tabelas.passkey_desafios.filter(d => d.expira >= p[0]); return [{ affectedRows: 0 }]; }
      if (q.startsWith('INSERT INTO passkey_desafios')) { const [id, challenge, tipo, user_id, expira] = p; tabelas.passkey_desafios.push({ id, challenge, tipo, user_id, expira }); return [{ affectedRows: 1 }]; }
      if (q.startsWith('SELECT * FROM passkey_desafios')) return [tabelas.passkey_desafios.filter(d => d.id === p[0])];
      if (q.startsWith('DELETE FROM passkey_desafios WHERE id')) { const n = tabelas.passkey_desafios.length; tabelas.passkey_desafios = tabelas.passkey_desafios.filter(d => d.id !== p[0]); return [{ affectedRows: n - tabelas.passkey_desafios.length }]; }
      if (q.startsWith('SELECT id, transports FROM passkeys')) return [tabelas.passkeys.filter(c => c.user_id === p[0])];
      if (q.startsWith('SELECT id FROM passkeys WHERE id')) return [tabelas.passkeys.filter(c => c.id === p[0])];
      if (q.startsWith('INSERT INTO passkeys')) { const [id, user_id, public_key, sign_count, transports, nome, criado_em] = p; tabelas.passkeys.push({ id, user_id, public_key, sign_count, transports, nome, criado_em, usado_em: null }); return [{ affectedRows: 1 }]; }
      if (q.startsWith('SELECT * FROM passkeys WHERE id')) return [tabelas.passkeys.filter(c => c.id === p[0])];
      if (q.startsWith('UPDATE passkeys SET sign_count')) { const c = tabelas.passkeys.find(x => x.id === p[2]); if (c) { c.sign_count = p[0]; c.usado_em = p[1]; } return [{ affectedRows: c ? 1 : 0 }]; }
      if (q.startsWith('SELECT id, nome, criado_em, usado_em FROM passkeys')) return [tabelas.passkeys.filter(c => c.user_id === p[0])];
      if (q.startsWith('DELETE FROM passkeys')) { const n = tabelas.passkeys.length; tabelas.passkeys = tabelas.passkeys.filter(c => !(c.id === p[0] && c.user_id === p[1])); return [{ affectedRows: n - tabelas.passkeys.length }]; }
      throw new Error('SQL não previsto no teste: ' + q);
    },
  },
}));

let P: typeof import('../services/auth/passkey');
const RP = { rpID: 'localhost', origens: ['http://localhost:3000'] };
const ORIGEM = 'http://localhost:3000';
const sha = (b: Buffer) => createHash('sha256').update(b).digest();
const b64 = (b: Buffer | Uint8Array) => isoBase64URL.fromBuffer(new Uint8Array(b));

function novoAparelho() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk: any = publicKey.export({ format: 'jwk' });
  const credId = Buffer.from(Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)));
  let contador = 0;
  const cose = new Map<number, any>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const authData = (flags: number, comCred: boolean) => {
    const cnt = Buffer.alloc(4); cnt.writeUInt32BE(++contador);
    const partes = [sha(Buffer.from('localhost')), Buffer.from([flags]), cnt];
    if (comCred) { const len = Buffer.alloc(2); len.writeUInt16BE(credId.length); partes.push(Buffer.alloc(16), len, credId, Buffer.from(isoCBOR.encode(cose as any))); }
    return Buffer.concat(partes);
  };
  return {
    id: b64(credId),
    cadastrar(challenge: string) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge, origin: ORIGEM }));
      const att = isoCBOR.encode(new Map<string, any>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData(0x45, true)]]) as any);
      return { id: b64(credId), rawId: b64(credId), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(cd), attestationObject: b64(att), transports: ['internal'] } };
    },
    entrar(challenge: string, outroId?: string) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGEM }));
      const ad = authData(0x05, false);
      const sig = assinar('sha256', Buffer.concat([ad, sha(cd)]), privateKey);
      const id = outroId ?? b64(credId);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(cd), authenticatorData: b64(ad), signature: b64(sig) } };
    },
  };
}

beforeAll(async () => {
  P = await import('../services/auth/passkey');
});

describe('passkey (v3.242.0)', () => {
  const ap = novoAparelho();
  it('RP vem do host da requisição; localhost aceita http', () => {
    expect(P.rpDaRequisicao({ 'x-forwarded-host': 'romatecvoiceagent-production.up.railway.app' }).rpID).toBe('romatecvoiceagent-production.up.railway.app');
    expect(P.rpDaRequisicao({ host: 'localhost:3000' }).origens).toContain('http://localhost:3000');
  });
  it('cadastra o aparelho e lista só na conta dona', async () => {
    const { desafio_id, opcoes } = await P.opcoesCadastro(RP, { id: 1, email: 'um@teste.local', name: 'Um' });
    expect(opcoes.authenticatorSelection?.userVerification).toBe('required');
    const r = await P.cadastrar(RP, 1, desafio_id, ap.cadastrar(opcoes.challenge), 'Mozilla/5.0 (Linux; Android 14)');
    expect(r.nome).toBe('Celular Android');
    expect((await P.listar(1)).map(x => x.id)).toEqual([ap.id]);
    expect(await P.listar(2)).toEqual([]);
  });
  it('entra (devolve o dono) e o desafio é de uso único', async () => {
    const { desafio_id, opcoes } = await P.opcoesEntrada(RP);
    expect(await P.entrar(RP, desafio_id, ap.entrar(opcoes.challenge))).toBe(1);
    await expect(P.entrar(RP, desafio_id, ap.entrar(opcoes.challenge))).rejects.toThrow(/venceu/);
  });
  it('recusa assinatura de outro aparelho com o id do cadastrado', async () => {
    const e = await P.opcoesEntrada(RP);
    await expect(P.entrar(RP, e.desafio_id, novoAparelho().entrar(e.opcoes.challenge, ap.id))).rejects.toThrow(/confirmar/);
  });
  it('outra conta não remove; o dono remove', async () => {
    await expect(P.remover(2, ap.id)).rejects.toThrow(/não encontrado/);
    await P.remover(1, ap.id);
    expect(await P.listar(1)).toEqual([]);
  });
});
