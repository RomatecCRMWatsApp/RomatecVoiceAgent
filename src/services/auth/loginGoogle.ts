// v3.235.0: "Entrar com Google" — confere o ID token do Google Identity Services.
import { google } from 'googleapis';

export const GOOGLE_CLIENT_ID_PADRAO =
  '688870857247-da6vat0qb7kqpshcfnmea0kji6jrka3h.apps.googleusercontent.com';

export function googleClientId(): string {
  return (process.env.GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID_PADRAO).trim();
}

export interface ContaGoogle { email: string; nome: string }

type Verificador = (credential: string, audience: string) =>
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
    dados = await verificar(credential, googleClientId());
  } catch {
    throw new Error('Não foi possível confirmar a conta Google.');
  }
  if (!dados || !['accounts.google.com', 'https://accounts.google.com'].includes(String(dados.iss))) {
    throw new Error('Não foi possível confirmar a conta Google.');
  }
  const email = String(dados.email || '').trim().toLowerCase();
  if (!email || dados.email_verified !== true) throw new Error('Essa conta Google não tem e-mail verificado.');
  return { email, nome: String(dados.name || email.split('@')[0]).trim() };
}
