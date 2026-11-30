// Edge TTS — voz da ZAYRA via Microsoft Edge (zero custo, sem API key).
// Vozes pt-BR neurais: pt-BR-FranciscaNeural (feminina, default ZAYRA),
// pt-BR-AntonioNeural (masculina), pt-BR-BrendaNeural, pt-BR-LeticiaNeural.
//
// Mais rápido e gratuito vs OpenAI tts-1 ($0.015/1k chars). Mesmo formato
// (MP3) — drop-in replacement no /voice endpoint.

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const VOICE = process.env.EDGE_TTS_VOICE || 'pt-BR-FranciscaNeural';
const RATE  = process.env.EDGE_TTS_RATE  || '0%';   // -50% a +200%
const PITCH = process.env.EDGE_TTS_PITCH || '0Hz';  // -50Hz a +50Hz

// v3.202.1: msedge-tts 2.x (a Microsoft passou a exigir o token Sec-MS-GEC; a 1.3.4 levava 403/"Connect Error").
// toStream agora devolve { audioStream }, que termina com 'end' ou 'close'. Proxy opcional por EDGE_TTS_PROXY
// (produção não usa). Tempo limite proporcional ao texto (relatórios longos passavam de 15 s).
type ProxyAgentCtor = new (url: string) => unknown;
async function agenteProxy(): Promise<unknown | undefined> {
  const url = (process.env.EDGE_TTS_PROXY ?? '').trim();
  if (!url) return undefined;
  try {
    const m = await import('https-proxy-agent') as unknown as { HttpsProxyAgent?: ProxyAgentCtor; default?: ProxyAgentCtor };
    const C = m.HttpsProxyAgent ?? m.default;
    return C ? new C(url) : undefined;
  } catch { return undefined; }
}
export const tempoLimiteEdgeMs = (chars: number): number => Math.min(240_000, 15_000 + Math.ceil(chars / 1000) * 20_000);

export async function speakEdge(text: string): Promise<Buffer> {
  if (!text?.trim()) throw new Error('Edge TTS: texto vazio');

  let tts: MsEdgeTTS;
  try {
    const agent = await agenteProxy();
    tts = new MsEdgeTTS(agent ? { agent: agent as never } : undefined);
    await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  } catch (err) {
    throw new Error(`Edge TTS setMetadata: ${(err as Error)?.message || JSON.stringify(err) || String(err)}`);
  }

  let audioStream: NodeJS.ReadableStream;
  try {
    audioStream = tts.toStream(text, { rate: RATE, pitch: PITCH }).audioStream;
  } catch (err) {
    throw new Error(`Edge TTS toStream: ${(err as Error)?.message || String(err)}`);
  }

  const chunks: Buffer[] = [];
  const limite = tempoLimiteEdgeMs(text.length);
  return new Promise<Buffer>((resolve, reject) => {
    let timer: NodeJS.Timeout | null = null;
    let fim = false;
    const safeReject = (err: unknown) => {
      if (fim) return; fim = true;
      if (timer) clearTimeout(timer);
      try { tts.close(); } catch { /* ok */ }
      // err pode vir undefined em alguns errors do msedge-tts → coage pra Error
      if (err instanceof Error) reject(err);
      else if (typeof err === 'string') reject(new Error(err));
      else reject(new Error(`Edge TTS stream error: ${JSON.stringify(err) || 'desconhecido'}`));
    };
    const terminar = () => {
      if (fim) return; fim = true;
      if (timer) clearTimeout(timer);
      try { tts.close(); } catch { /* ok */ }
      resolve(Buffer.concat(chunks));
    };
    audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
    audioStream.on('end', terminar);
    audioStream.on('close', terminar);
    audioStream.on('error', safeReject);
    timer = setTimeout(() => safeReject(new Error(`Edge TTS timeout (${Math.round(limite / 1000)}s)`)), limite);
  });
}
