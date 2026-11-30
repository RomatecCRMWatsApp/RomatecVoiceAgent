// v3.203.0 — envio da via assinada (A1) no WhatsApp: texto e escolha do número.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ exec: vi.fn(), evento: vi.fn(), doc: vi.fn(), txt: vi.fn(), dossies: [] as Record<string, unknown>[] }));
vi.mock('../services/pa/paDb', () => ({
  pool: {}, num: Number, exec: h.exec, registrarEvento: h.evento,
  one: vi.fn(async (_p: unknown, sql: string) => /assinado_doc_id FROM/.test(sql) ? { assinado_doc_id: 9 } : { conteudo: Buffer.from('%PDF'), nome_original: 'VIAS-LT-03-ASSINADO.pdf' }),
}));
vi.mock('../services/pa/paDossie', () => ({ listarDossies: async () => h.dossies, pdfDossie: vi.fn() }));
vi.mock('../services/pa/paBoletoPdf', () => ({ baseUrlPublica: () => 'https://app.teste' }));
vi.mock('../services/pa/paDocumentos', () => ({ uploadDocumento: vi.fn() }));
vi.mock('../services/pa/paWhatsapp', () => ({
  enviarDocumentoNumero: h.doc, enviarWhatsAppNumero: h.txt,
  numeroDestino: (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 10 || d.length === 11 ? '55' + d : null; },
}));

import { enviarViaAssinada, textoViaAssinada, tokenViaAssinada, lerTokenViaAssinada } from '../services/pa/paEntrega';

beforeEach(() => { h.exec.mockReset(); h.evento.mockReset(); h.doc.mockReset(); h.txt.mockReset(); h.dossies = [{ lote: '18', associado_id: 8, nome: 'Leonardo', whatsapp_valido: true, whatsapp_cadastro: '5599988887777' }, { lote: '03', associado_id: 7, nome: 'Adeblando de Carvalho Sousa', whatsapp_valido: true, whatsapp_cadastro: '5599988887777' }]; });

describe('via assinada no WhatsApp', () => {
  it('texto cita o lote, a assinatura digital e o validador', () => {
    const t = textoViaAssinada('Adeblando de Carvalho', '03');
    expect(t).toContain('Adeblando'); expect(t).toContain('LT-03'); expect(t).toContain('validar.iti.gov.br');
  });
  it('sem número informado vai para o WhatsApp do cadastro', async () => {
    const r = await enviarViaAssinada(1, '03', 'u1');
    expect(h.doc).toHaveBeenCalledWith('5599988887777', expect.any(Buffer), 'VIAS-LT-03-ASSINADO.pdf', expect.stringContaining('LT-03'));
    expect(r.final).toBe('7777');
  });
  it('outro número: envia para ele e grava no cadastro só se pedir', async () => {
    await enviarViaAssinada(1, '03', 'u1', '(99) 91234-5678', true);
    expect(h.doc.mock.calls[0][0]).toBe('5599912345678');
    expect(h.exec.mock.calls.some((c) => /UPDATE pa_associados SET whatsapp_numero/.test(String(c[1])))).toBe(true);
  });
  it('número inválido ou sem WhatsApp no cadastro dá erro claro', async () => {
    await expect(enviarViaAssinada(1, '03', 'u1', '123')).rejects.toThrow(/inválido/);
    h.dossies[1].whatsapp_valido = false;
    await expect(enviarViaAssinada(1, '03', 'u1')).rejects.toThrow(/sem WhatsApp/);
    expect(h.doc).not.toHaveBeenCalled();
  });
  it('413 da ponte (PDF grande): manda só o texto com o link de download', async () => {
    h.doc.mockRejectedValueOnce(new Error('Falha ao enviar pelo WhatsApp do sistema: Ponte WhatsApp oficial HTTP 413: sem detalhe'));
    const r = await enviarViaAssinada(1, '18', 'u1');
    expect(r.modo).toBe('link');
    expect(h.txt).toHaveBeenCalledWith('5599988887777', expect.stringMatching(/https:\/\/app\.teste\/pa\/via\/1\.18\.\d+\.[\w-]{22}/));
  });
  it('token do link: válido, adulterado e expirado', () => {
    const t = tokenViaAssinada(3, '18', Date.UTC(2026, 10, 30));
    expect(lerTokenViaAssinada(t, Date.UTC(2026, 11, 1))).toEqual({ projetoId: 3, lote: '18' });
    expect(() => lerTokenViaAssinada(t.replace('3.18.', '3.19.'), Date.UTC(2026, 11, 1))).toThrow(/inválido/);
    expect(() => lerTokenViaAssinada(t, Date.UTC(2027, 2, 1))).toThrow(/expirou/);
  });
});
