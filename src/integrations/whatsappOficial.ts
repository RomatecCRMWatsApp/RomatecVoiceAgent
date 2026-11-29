// v3.202.0 — Ponte para o WhatsApp OFICIAL da Romatec (+55 99 9 9181-6426, WhatsApp Business API da Meta),
// através do CRM (https://romateccrm.com/api/integracoes/whatsapp-oficial). O CRM controla a janela de 24 h,
// os modelos aprovados (aviso_romatec) e o histórico. Só os avisos da ZAYRA para TERCEIROS (associados do PA,
// recibos, cobranças, clientes, equipe) passam por aqui; a conversa do José com a ZAYRA continua na Z-API.
//
// Liga com WHATSAPP_VIA_PONTE=1 + ROMATEC_CRM_PONTE_SECRET (mesmo valor de ZAYRA_INTEGRACAO_SECRET no CRM).
// Assinatura: HMAC-SHA256 hex de `${timestamp}.${conteudo}` — conteudo = corpo JSON bruto (POST) ou caminho+query (GET).
// Nunca registrar o segredo em log.
import crypto from 'node:crypto';

const CAMINHO = '/api/integracoes/whatsapp-oficial';
const raiz = () => (process.env.ROMATEC_CRM_PONTE_URL || 'https://romateccrm.com').replace(/\/+$/, '');
const segredo = () => (process.env.ROMATEC_CRM_PONTE_SECRET ?? '').trim();

/** Ponte ligada? (flag + segredo presentes) */
export const ponteAtiva = (): boolean => process.env.WHATSAPP_VIA_PONTE === '1' && !!segredo();

/** Cabeçalhos assinados da ponte (exportado para teste). */
export function cabecalhosPonte(conteudo: string, agoraSeg = Math.floor(Date.now() / 1000), chave = segredo()): Record<string, string> {
  const ts = String(agoraSeg);
  const sig = crypto.createHmac('sha256', chave).update(`${ts}.${conteudo}`).digest('hex');
  return { 'X-Romatec-Origem': 'zayra', 'X-Romatec-Timestamp': ts, 'X-Romatec-Signature': sig };
}

/** Só dígitos, com DDI 55 (mesma regra do envio Z-API). */
function soDigitos55(n: string): string {
  const d = String(n ?? '').replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? '55' + d : d;
}
/** Chave de comparação de telefone: DDD + 8 últimos dígitos (iguala com/sem o 9 e com/sem DDI). */
export function chaveTelefone(n: string): string {
  const d = soDigitos55(n);
  const semDdi = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
  return semDdi.length >= 10 ? semDdi.slice(0, 2) + semDdi.slice(-8) : semDdi;
}
/**
 * Números que continuam na Z-API (conversa do José com a ZAYRA): CEO_WHATSAPP_PHONE e, opcionalmente,
 * WHATSAPP_NUMEROS_ZAPI (lista separada por vírgula).
 */
export function numerosDoJose(): string[] {
  return [process.env.CEO_WHATSAPP_PHONE, ...(process.env.WHATSAPP_NUMEROS_ZAPI ?? '').split(',')]
    .map((x) => String(x ?? '').trim()).filter((x) => x.replace(/\D/g, '').length >= 10);
}
export function ehNumeroDoJose(telefone: string): boolean {
  const k = chaveTelefone(telefone);
  return numerosDoJose().some((n) => chaveTelefone(n) === k);
}
/** Este envio vai pela ponte? (ligada e destino ≠ José) */
export const usarPonte = (telefone: string): boolean => ponteAtiva() && !ehNumeroDoJose(telefone);

export type TipoPonte = 'texto' | 'documento' | 'imagem' | 'audio';
export interface EnvioPonte { telefone: string; tipo?: TipoPonte; texto?: string; arquivoBase64?: string; mime?: string; nomeArquivo?: string; legenda?: string; referencia?: string }
export interface RespostaPonte { ok: true; via: 'texto' | 'modelo' | 'midia' | 'pendente' | string; waId: string }

type FetchFn = typeof fetch;
let _fetch: FetchFn = (...a) => fetch(...a);
/** Só para testes. */
export function __definirFetchPonte(f: FetchFn | null): void { _fetch = f ?? ((...a) => fetch(...a)); }

export async function enviarPelaPonte(p: EnvioPonte): Promise<RespostaPonte> {
  if (!segredo()) throw new Error('Ponte WhatsApp oficial: ROMATEC_CRM_PONTE_SECRET não configurado');
  const corpo = JSON.stringify({ ...p, telefone: soDigitos55(p.telefone).replace(/^55/, '') });
  let r: Response;
  try {
    r = await _fetch(`${raiz()}${CAMINHO}/enviar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cabecalhosPonte(corpo) }, body: corpo, signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    throw new Error(`Ponte WhatsApp oficial: sem resposta do CRM (${(e as Error).message})`);
  }
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; erro?: string; via?: string; waId?: string };
  if (!r.ok || !j.ok) throw new Error(`Ponte WhatsApp oficial HTTP ${r.status}: ${j.erro ?? 'sem detalhe'}`);
  console.log(`[Ponte] via=${j.via} waId=${j.waId ?? '-'} ref=${p.referencia ?? '-'} tipo=${p.tipo ?? 'texto'}`);
  return j as RespostaPonte;
}

export interface MensagemPonte { id: number; telefone: string; nome: string | null; direcao: 'in' | 'out'; texto: string; status: string | null; erro: string | null; referencia: string | null; em: string }
export async function mensagensDaPonte(f: { desde?: string; telefone?: string; limite?: number } = {}): Promise<MensagemPonte[]> {
  if (!segredo()) throw new Error('Ponte WhatsApp oficial: ROMATEC_CRM_PONTE_SECRET não configurado');
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));
  const caminho = `${CAMINHO}/mensagens${q.toString() ? `?${q}` : ''}`;
  let r: Response;
  try { r = await _fetch(`${raiz()}${caminho}`, { headers: cabecalhosPonte(caminho), signal: AbortSignal.timeout(30_000) }); }
  catch (e) { throw new Error(`Ponte WhatsApp oficial: sem resposta do CRM (${(e as Error).message})`); }
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; erro?: string; mensagens?: MensagemPonte[] };
  if (!r.ok || !j.ok) throw new Error(`Ponte WhatsApp oficial HTTP ${r.status}: ${j.erro ?? 'sem detalhe'}`);
  return j.mensagens ?? [];
}

/** MP3 → OGG/Opus mono (mensagem de voz). Sem ffmpeg devolve null (manda o MP3 mesmo). */
export async function mp3ParaOggOpus(mp3: Buffer): Promise<Buffer | null> {
  const { spawn } = await import('node:child_process');
  return new Promise((resolve) => {
    try {
      const ff = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', 'pipe:1']);
      const out: Buffer[] = [];
      ff.stdout.on('data', (d: Buffer) => out.push(d));
      ff.on('error', () => resolve(null));
      ff.on('close', (c) => resolve(c === 0 && out.length ? Buffer.concat(out) : null));
      ff.stdin.on('error', () => resolve(null));
      ff.stdin.end(mp3);
    } catch { resolve(null); }
  });
}
