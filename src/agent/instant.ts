/**
 * Respostas instantâneas (v3.231.0) — inspirado no _INSTANT do Open Ultron (Apache-2.0).
 * Perguntas simples (hora, data, dia da semana, versão) são respondidas na hora, sem chamar a IA:
 * resposta em milissegundos e nenhum token gasto. Só casa a frase INTEIRA (curta); qualquer coisa
 * a mais vai para a IA normalmente.
 */
import { AGENT_IDENTITY } from './identity';

const TZ = 'America/Fortaleza';
const limpar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/^(zayra|zaira)[,\s]+/, '').replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();

const fmt = (agora: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...o }).format(agora);

const REGRAS: { re: RegExp; resposta: (agora: Date) => string }[] = [
  { re: /^(que|q) horas? (sao|e|eh)( agora)?$|^(me diz|me fala) (a|que) hora(s)?$|^horas?$/,
    resposta: a => `Agora são ${fmt(a, { hour: '2-digit', minute: '2-digit' })}.` },
  { re: /^(que|qual) (dia|data) (e|eh) hoje$|^(que|qual) (e|eh) a data( de hoje)?$|^data de hoje$|^hoje e que dia$/,
    resposta: a => `Hoje é ${fmt(a, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.` },
  { re: /^(que|qual) dia da semana (e|eh) hoje$|^hoje e (que|qual) dia da semana$/,
    resposta: a => `Hoje é ${fmt(a, { weekday: 'long' })}.` },
  { re: /^(qual|que) (e|eh) (a )?(sua|tua) versao$|^versao$/,
    resposta: () => `Estou na versão ${AGENT_IDENTITY.version}.` },
];

/** Resposta pronta ou null (vai para a IA). Mensagens longas nunca casam. */
export function respostaInstantanea(mensagem: string, agora: Date = new Date()): string | null {
  if (!mensagem || mensagem.length > 60) return null;
  const m = limpar(mensagem);
  for (const r of REGRAS) if (r.re.test(m)) return r.resposta(agora);
  return null;
}
