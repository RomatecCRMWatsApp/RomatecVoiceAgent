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

// ── v3.232.0: instantâneas com dados (agenda) — sem IA, mas pela executeTool (respeita permissão por papel) ──
type EventoAgenda = { titulo?: string; inicio?: string };
type ExecutarTool = (nome: string, input: Record<string, unknown>) => Promise<{ success: boolean; data?: unknown; error?: string }>;

const AGENDA_HOJE = /^(qual|como) (e|eh|esta|ta) (a )?(minha )?agenda( de)? hoje$|^(minha )?agenda (de )?hoje$|^(tenho|quais (sao )?(os )?(meus )?) ?compromissos? (para |pra )?hoje$|^o que (eu )?tenho (para |pra )?hoje$/;
const AGENDA_SEMANA = /^(minha )?agenda (da|desta|dessa) semana$|^(quais (sao )?(os )?(meus )?|tenho )compromissos? (da|desta|nesta|essa|nessa) semana$/;

export function formatarAgenda(eventos: EventoAgenda[], quando: 'hoje' | 'semana'): string {
  if (!eventos.length) return quando === 'hoje' ? 'Sua agenda está livre hoje.' : 'Sua agenda está livre nos próximos 7 dias.';
  const hora = (s?: string) => {
    const d = s ? new Date(s) : null;
    if (!d || isNaN(d.getTime())) return s ?? '';
    return quando === 'hoje' ? fmt(d, { hour: '2-digit', minute: '2-digit' }) : fmt(d, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  };
  const linhas = eventos.slice(0, 12).map(e => `• ${hora(e.inicio)} — ${e.titulo || 'Sem título'}`);
  const n = eventos.length;
  const cab = quando === 'hoje' ? `Hoje você tem ${n} compromisso${n > 1 ? 's' : ''}:` : `Nos próximos 7 dias você tem ${n} compromisso${n > 1 ? 's' : ''}:`;
  return [cab, ...linhas, n > 12 ? `…e mais ${n - 12}.` : ''].filter(Boolean).join('\n');
}

/** Agenda de hoje/da semana direto do calendário. null = não é pergunta de agenda (ou falhou → vai para a IA). */
export async function respostaInstantaneaComDados(mensagem: string, executar: ExecutarTool): Promise<string | null> {
  if (!mensagem || mensagem.length > 60) return null;
  const m = limpar(mensagem);
  const quando = AGENDA_HOJE.test(m) ? 'hoje' : AGENDA_SEMANA.test(m) ? 'semana' : null;
  if (!quando) return null;
  try {
    const r = await executar(quando === 'hoje' ? 'listar_eventos_hoje' : 'listar_eventos_semana', {});
    if (!r.success || !Array.isArray(r.data)) return null; // sem permissão ou erro: a IA explica
    return formatarAgenda(r.data as EventoAgenda[], quando);
  } catch { return null; }
}
