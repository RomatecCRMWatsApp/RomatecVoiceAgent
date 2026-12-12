// TTS da ZAYRA — cascata: Edge TTS (gratuito, default) → OpenAI tts-1 (fallback).
// Edge TTS retorna MP3 24kHz 48kbps mono — formato leve, ideal pra streaming.
// Set TTS_PROVIDER=openai pra forçar OpenAI (caso queira voz nova/echo/etc).

import OpenAI from 'openai';
import { speakEdge } from './speakEdge';

const PROVIDER = (process.env.TTS_PROVIDER || 'edge').toLowerCase();
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

async function speakOpenAI(text: string): Promise<Buffer> {
  if (!openai) throw new Error('OPENAI_API_KEY não configurada');
  const mp3 = await openai.audio.speech.create({
    model: 'tts-1',
    voice: (process.env.OPENAI_TTS_VOICE as 'nova' | 'alloy' | 'echo' | 'fable' | 'onyx' | 'shimmer') || 'nova',
    input: text,
  });
  return Buffer.from(await mp3.arrayBuffer());
}

/**
 * v3.232.0 (ideia do Open Ultron): resposta longa é falada em pedaços por frase, gerados EM PARALELO
 * (até 4 ao mesmo tempo) e emendados — o MP3 do Edge (mesmo formato) concatena sem corte.
 * Puro/testável: divide em blocos de até `max` caracteres sem quebrar frase.
 */
export function dividirEmFrases(texto: string, max = 320): string[] {
  const frases = texto.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) ?? [texto];
  const blocos: string[] = [];
  let atual = '';
  for (const f of frases) {
    if ((atual + f).length > max && atual) { blocos.push(atual.trim()); atual = ''; }
    atual += f;
  }
  if (atual.trim()) blocos.push(atual.trim());
  return blocos;
}

async function emParalelo<T, R>(itens: T[], limite: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (i < itens.length) { const k = i++; out[k] = await fn(itens[k]); }
  }));
  return out;
}

async function speakEdgeEmPedacos(text: string): Promise<Buffer> {
  const blocos = text.length > 400 ? dividirEmFrases(text) : [text];
  if (blocos.length < 2) return speakEdge(text);
  const partes = await emParalelo(blocos, 4, b => speakEdge(b));
  if (partes.some(p => p.length < 100)) throw new Error('Edge TTS: pedaço vazio');
  return Buffer.concat(partes);
}

export async function speak(text: string): Promise<Buffer> {
  if (PROVIDER === 'openai') return speakOpenAI(text);

  try {
    let buf: Buffer;
    try { buf = await speakEdgeEmPedacos(text); }
    catch (e) { console.warn('[TTS] pedaços falharam, tentando o texto inteiro:', (e as Error)?.message); buf = await speakEdge(text); }
    if (buf.length < 100) throw new Error('Edge TTS retornou áudio vazio');
    console.log(`[TTS] ✅ Edge gerou ${buf.length} bytes (${(buf.length/1024).toFixed(1)} KB)`);
    return buf;
  } catch (err) {
    const e = err as Error;
    const msg = e?.message || e?.toString() || 'erro sem mensagem';
    const stack = e?.stack?.split('\n').slice(0, 3).join(' | ') || '';
    console.warn(`[TTS] ⚠️ Edge falhou: ${msg} | ${stack}`);
    if (!openai) {
      console.error('[TTS] ❌ Edge falhou E OPENAI_API_KEY não configurada — sem fallback disponível');
      throw new Error(`TTS indisponível: Edge falhou (${msg}) e OpenAI não está configurada. Configure OPENAI_API_KEY ou TTS_PROVIDER no Railway.`);
    }
    try {
      const buf = await speakOpenAI(text);
      console.log(`[TTS] ✅ OpenAI fallback gerou ${buf.length} bytes`);
      return buf;
    } catch (oerr) {
      const oe = oerr as Error;
      console.error('[TTS] ❌ OpenAI fallback também falhou:', oe.message);
      throw new Error(`TTS falhou em ambos providers. Edge: ${msg}. OpenAI: ${oe.message}`);
    }
  }
}
