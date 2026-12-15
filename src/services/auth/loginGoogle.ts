// v3.235.0: "Entrar com Google" — confere o ID token do Google Identity Services.
import { google } from 'googleapis';

export const GOOGLE_CLIENT_ID_PADRAO =
  '688870857247-da6vat0qb7kqpshcfnmea0kji6jrka3h.apps.googleusercontent.com';

// v3.235.4: GOOGLE_CLIENT_ID da ZAYRA é o cliente do Drive/Agenda (outro). O login usa GOOGLE_LOGIN_CLIENT_ID
// ou o padrão, e aceita os dois como público do token.
export function googleClientId(): string {
  return (process.env.GOOGLE_LOGIN_CLIENT_ID || GOOGLE_CLIENT_ID_PADRAO).trim();
}

function publicosAceitos(): string[] {
  return Array.from(new Set([googleClientId(), GOOGLE_CLIENT_ID_PADRAO]));
}

export interface ContaGoogle { email: string; nome: string }

type Verificador = (credential: string, audience: string | string[]) =>
  Promise<{ email?: string; email_verified?: boolean; name?: string; iss?: string } | undefined>;

const verificadorPadrao: Verificador = async (credential, audience) => {
  const cliente = new google.auth.OAuth2();
  const ticket = await cliente.verifyIdToken({ idToken: credential, audience });
  return ticket.getPayload();
};

export async function conferirCredencialGoogle(
  credential: string,
  verificar: Verificador = verificadorPadrao,
): Promise<ContaGoogle> {
  if (!credential || credential.split('.').length !== 3) throw new Error('Resposta do Google inválida.');
  let dados;
  try {
    dados = await verificar(credential, publicosAceitos());
  } catch (err) {
    console.warn('[auth/google] token recusado:', (err as Error).message);
    throw new Error('Não foi possível confirmar a conta Google.');
  }
  if (!dados || !['accounts.google.com', 'https://accounts.google.com'].includes(String(dados.iss))) {
    throw new Error('Não foi possível confirmar a conta Google.');
  }
  const email = String(dados.email || '').trim().toLowerCase();
  if (!email || dados.email_verified !== true) throw new Error('Essa conta Google não tem e-mail verificado.');
  return { email, nome: String(dados.name || email.split('@')[0]).trim() };
}
