/**
 * Filtro de dados sensíveis (v3.231.0) — inspirado no jarvis_safety.py do OpenJarvis/Open Ultron
 * (Apache-2.0, https://github.com/open-jarvis/OpenJarvis). Roda em TODO resultado de tool antes de ir à IA:
 * e-mails, mensagens de terceiros e documentos podem trazer senhas, chaves de API, códigos de verificação ou
 * cartão. CPF, CNPJ e telefone PASSAM (contratos e WhatsApp precisam deles).
 */
export const OCULTO = '[oculto]';

const PADROES: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:sk|rk|pk)-[A-Za-z0-9_-]{16,}/g,              // OpenAI / Anthropic / Stripe
  /\bgsk_[A-Za-z0-9]{20,}/g,                          // Groq
  /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,                        // Google
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/g,                   // Slack
  /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}/g,                 // token de bot do Telegram
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWT
];
/** "senha: 1234", "PIN é 4821", "api key = abc" */
const ROTULADO = /\b(senha|password|passcode|pwd|pin|cvv|cvc|token|api[ _-]?key|chave de api|access[ _-]?token|secret)(\s*(?:é|eh|is|:|=|-)\s*)(\S+)/gi;
/** "Seu código de verificação é 482913", "OTP: 5521" */
const OTP = /\b(otp|c[óo]digo de (?:verifica[çc][ãa]o|acesso|seguran[çc]a|confirma[çc][ãa]o|login)|verification code|one[- ]time)([^.\n\d]{0,40}?)\b(\d{4,8})\b/gi;
/** Cartão: 15 ou 16 dígitos em grupos de 4 (com espaço/traço) ou corridos, e dígito verificador (Luhn) válido */
const CARTAO = /\b\d{4}([ -]?)\d{4}\1\d{4}\1\d{3,4}\b/g;

function luhn(d: string): boolean {
  let soma = 0, alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    soma += n; alt = !alt;
  }
  return soma % 10 === 0;
}

/** Valores das variáveis de ambiente secretas (chaves do próprio servidor) */
function segredosDoAmbiente(env: NodeJS.ProcessEnv = process.env): string[] {
  const palavras = ['KEY', 'TOKEN', 'PASSWORD', 'SECRET', 'SENHA'];
  return Array.from(new Set(Object.entries(env)
    .filter(([k, v]) => v && v.trim().length >= 12 && palavras.some(p => k.toUpperCase().includes(p)))
    .map(([, v]) => String(v).trim())))
    .sort((a, b) => b.length - a.length);
}

export function ocultarSensiveis(texto: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!texto) return texto;
  let t = texto;
  for (const v of segredosDoAmbiente(env)) t = t.split(v).join(OCULTO);
  for (const p of PADROES) t = t.replace(p, OCULTO);
  t = t.replace(ROTULADO, (_m, a, b) => `${a}${b}${OCULTO}`);
  t = t.replace(OTP, (_m, a, b) => `${a}${b}${OCULTO}`);
  t = t.replace(CARTAO, m => {
    const d = m.replace(/\D/g, '');
    if (d.startsWith('55') && d.length <= 13) return m; // telefone com DDI
    return (d.length === 15 || d.length === 16) && luhn(d) ? OCULTO : m;
  });
  return t;
}

/** Percorre objetos/arrays e oculta em todas as strings (resultado de tool) */
export function ocultarEmDados<T>(dado: T, env: NodeJS.ProcessEnv = process.env, prof = 0): T {
  if (prof > 12 || dado == null) return dado;
  if (typeof dado === 'string') return ocultarSensiveis(dado, env) as unknown as T;
  if (Array.isArray(dado)) return dado.map(x => ocultarEmDados(x, env, prof + 1)) as unknown as T;
  if (typeof dado === 'object' && !(dado instanceof Date) && !Buffer.isBuffer(dado)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dado as Record<string, unknown>)) out[k] = ocultarEmDados(v, env, prof + 1);
    return out as T;
  }
  return dado;
}

/**
 * v3.232.0: proteção da RESPOSTA da ZAYRA. Anexos (imagem/PDF) vão direto para a IA e não dá para filtrar o
 * arquivo; então o que nunca deve sair nas respostas — chaves do servidor, chaves de API, chave privada — é
 * tirado do texto final. Senha/código que o próprio José pediu para ler continuam (ele é o dono do anexo).
 */
export function protegerResposta(texto: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!texto) return texto;
  let t = texto;
  for (const v of segredosDoAmbiente(env)) t = t.split(v).join(OCULTO);
  for (const p of PADROES) t = t.replace(p, OCULTO);
  return t;
}
