// v3.235.0: "Entrar com Google" — conferência do ID token.
import { describe, expect, it } from 'vitest';
import { conferirCredencialGoogle } from '../services/auth/loginGoogle';

const TOKEN = 'a.b.c';
const ok = (extra: Record<string, unknown> = {}) => async () =>
  ({ iss: 'https://accounts.google.com', email: 'Fulano@Gmail.com', email_verified: true, name: 'Fulano', ...extra });

describe('conferirCredencialGoogle', () => {
  it('devolve o e-mail em minúsculo', async () => {
    expect(await conferirCredencialGoogle(TOKEN, ok())).toEqual({ email: 'fulano@gmail.com', nome: 'Fulano' });
  });
  it('recusa e-mail não verificado', async () => {
    await expect(conferirCredencialGoogle(TOKEN, ok({ email_verified: false }))).rejects.toThrow(/verificado/);
  });
  it('recusa emissor estranho', async () => {
    await expect(conferirCredencialGoogle(TOKEN, ok({ iss: 'evil' }))).rejects.toThrow();
  });
  it('recusa assinatura inválida', async () => {
    await expect(conferirCredencialGoogle(TOKEN, async () => { throw new Error('bad sig'); })).rejects.toThrow(/confirmar/);
  });
  it('recusa credencial mal formada', async () => {
    await expect(conferirCredencialGoogle('lixo', ok())).rejects.toThrow();
  });
});
