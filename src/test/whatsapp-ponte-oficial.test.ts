// v3.202.0 — Ponte para o WhatsApp oficial (CRM): assinatura, desvio só para terceiros e erro sem cair na Z-API.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';

const h = vi.hoisted(() => {
  process.env.ZAPI_INSTANCE_ID_ZAYRA = 'inst-teste';
  process.env.ZAPI_TOKEN_ZAYRA = 'tok-teste';
  process.env.CEO_WHATSAPP_PHONE = '5599991811246';
  return { post: vi.fn() };
});
vi.mock('axios', () => { const ax: Record<string, unknown> = { post: h.post, get: vi.fn(), interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } }; ax.create = () => ax; return { default: ax }; });
vi.mock('../agent/transcribe', () => ({ transcribeAudio: vi.fn() }));
vi.mock('../agent/think', () => ({ think: vi.fn() }));
vi.mock('../services/ragIngest', () => ({ ingerirPdf: vi.fn(), detectarCategoria: vi.fn() }));
vi.mock('../services/supabase', () => ({ supabaseConfigurado: () => false }));
vi.mock('../database/connection', () => ({ default: { query: vi.fn().mockResolvedValue([[]]), execute: vi.fn().mockResolvedValue([[]]) } }));

import { cabecalhosPonte, enviarPelaPonte, ehNumeroDoJose, chaveTelefone, __definirFetchPonte } from '../integrations/whatsappOficial';
import { sendReply, sendDocument, sendButtonActions } from '../integrations/whatsapp';

const SEGREDO = 'segredo-de-teste-0123456789abcdef';
const ok = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

describe('ponte WhatsApp oficial — assinatura', () => {
  it('HMAC-SHA256 hex de `${ts}.${conteudo}` com o segredo, origem zayra', () => {
    const corpo = JSON.stringify({ telefone: '99991112222', tipo: 'texto', texto: 'oi' });
    const c = cabecalhosPonte(corpo, 1764400000, SEGREDO);
    expect(c['X-Romatec-Origem']).toBe('zayra');
    expect(c['X-Romatec-Timestamp']).toBe('1764400000');
    expect(c['X-Romatec-Signature']).toBe(crypto.createHmac('sha256', SEGREDO).update(`1764400000.${corpo}`).digest('hex'));
  });
  it('reconhece o número do José com e sem 9, com e sem DDI', () => {
    expect(ehNumeroDoJose('(99) 99181-1246')).toBe(true);
    expect(ehNumeroDoJose('559991811246')).toBe(true); // sem o 9 depois do DDD
    expect(ehNumeroDoJose('99999112222')).toBe(false);
    expect(chaveTelefone('5599991811246')).toBe(chaveTelefone('99 9181-1246'));
  });
});

describe('ponte WhatsApp oficial — desvio dos envios', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    h.post.mockReset(); h.post.mockResolvedValue({ status: 200, data: { messageId: 'zapi-1' } });
    fetchMock = vi.fn(); __definirFetchPonte(fetchMock as unknown as typeof fetch);
    process.env.ROMATEC_CRM_PONTE_SECRET = SEGREDO;
  });
  afterEach(() => { delete process.env.WHATSAPP_VIA_PONTE; delete process.env.ROMATEC_CRM_PONTE_SECRET; __definirFetchPonte(null); });

  it('ponte desligada → Z-API, mesmo para terceiros', async () => {
    const r = await sendReply('99999112222', 'Aviso do PA');
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(String(h.post.mock.calls[0][0])).toContain('/send-text');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r.messageId).toBe('zapi-1');
  });
  it('ponte ligada + terceiro → POST /enviar assinado, sem Z-API', async () => {
    process.env.WHATSAPP_VIA_PONTE = '1';
    fetchMock.mockResolvedValue(ok({ ok: true, via: 'modelo', waId: 'wamid.X1' }));
    const r = await sendReply('(99) 99911-2222', 'Aviso do PA', { referencia: 'PA-2026-031' });
    expect(h.post).not.toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://romateccrm.com/api/integracoes/whatsapp-oficial/enviar');
    const corpo = JSON.parse(String(init.body));
    expect(corpo).toMatchObject({ telefone: '99999112222', tipo: 'texto', texto: 'Aviso do PA', referencia: 'PA-2026-031' });
    const hd = init.headers as Record<string, string>;
    expect(hd['X-Romatec-Signature']).toBe(crypto.createHmac('sha256', SEGREDO).update(`${hd['X-Romatec-Timestamp']}.${init.body}`).digest('hex'));
    expect(r.messageId).toBe('wamid.X1');
  });
  it('ponte ligada + número do José → continua na Z-API', async () => {
    process.env.WHATSAPP_VIA_PONTE = '1';
    await sendReply('5599991811246', 'Oi José');
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('documento vai como tipo documento com mime e nome', async () => {
    process.env.WHATSAPP_VIA_PONTE = '1';
    fetchMock.mockResolvedValue(ok({ ok: true, via: 'midia', waId: 'wamid.D1' }));
    await sendDocument('99999112222', Buffer.from('%PDF-1.4').toString('base64'), 'Dossie_LT-05.pdf');
    const corpo = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(corpo).toMatchObject({ tipo: 'documento', mime: 'application/pdf', nomeArquivo: 'Dossie_LT-05.pdf' });
    expect(h.post).not.toHaveBeenCalled();
  });
  it('botões viram opções numeradas em texto', async () => {
    process.env.WHATSAPP_VIA_PONTE = '1';
    fetchMock.mockResolvedValue(ok({ ok: true, via: 'texto', waId: 'wamid.B1' }));
    await sendButtonActions('99999112222', 'Escolha:', [{ id: 'a', label: 'Sim', type: 'REPLY' }, { id: 'b', label: 'Site', type: 'URL', url: 'https://x.com' }]);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).texto).toBe('Escolha:\n\n1. Sim\n2. Site — https://x.com');
  });
  it('erro 401/502 da ponte vira erro legível e NÃO cai na Z-API', async () => {
    process.env.WHATSAPP_VIA_PONTE = '1';
    fetchMock.mockResolvedValueOnce(ok({ ok: false, erro: 'assinatura inválida' }, 401));
    await expect(sendReply('99999112222', 'x')).rejects.toThrow('Ponte WhatsApp oficial HTTP 401: assinatura inválida');
    fetchMock.mockResolvedValueOnce(ok({ ok: false, erro: 'Meta recusou' }, 502));
    await expect(enviarPelaPonte({ telefone: '99999112222', texto: 'x' })).rejects.toThrow('HTTP 502: Meta recusou');
    expect(h.post).not.toHaveBeenCalled();
  });
  it('flag ligada sem segredo → ponte inativa (Z-API)', async () => {
    process.env.WHATSAPP_VIA_PONTE = '1'; delete process.env.ROMATEC_CRM_PONTE_SECRET;
    await sendReply('99999112222', 'x');
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
