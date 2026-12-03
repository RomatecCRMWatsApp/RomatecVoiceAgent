// v3.204.0 — Proposta Segura: regras do link, rotas públicas/internas e renderização com marca d'água.
import { describe, it, expect } from 'vitest';
import express from 'express';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { statusDoLink, validarNovo, PropostaErro, PropostaSeguraService, type LinkRow } from '../modules/proposta-segura/service';
import { createPropostaSeguraRouter, mensagemProposta } from '../modules/proposta-segura/router';
import { svgMarca, renderizarPdf, paginaComMarca } from '../modules/proposta-segura/render';

const temPoppler = (() => { try { execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const base = { revogado_em: null, expira_em: new Date(Date.now() + 3600e3), max_aberturas: null, aberturas: 0, paginas_apagadas_em: null };

async function pdfDe(paginas: number): Promise<Buffer> {
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= paginas; i++) d.addPage([300, 400]).drawText(`Pagina ${i}`, { x: 40, y: 300, size: 20, font: f });
  return Buffer.from(await d.save());
}

describe('regras do link', () => {
  it('status: ativo, expirado, revogado, esgotado, páginas apagadas', () => {
    expect(statusDoLink(base)).toBe('ativo');
    expect(statusDoLink({ ...base, expira_em: new Date(Date.now() - 1) })).toBe('expirado');
    expect(statusDoLink({ ...base, revogado_em: new Date() })).toBe('revogado');
    expect(statusDoLink({ ...base, max_aberturas: 2, aberturas: 2 })).toBe('esgotado');
    expect(statusDoLink({ ...base, paginas_apagadas_em: new Date() })).toBe('expirado');
  });
  it('validação: obrigatórios, validade 1 h–90 dias, aberturas inteiras', () => {
    const ok = { codigo: 'PROP-1', titulo: 'T', clienteNome: 'Fulano', validadeHoras: 72 };
    expect(() => validarNovo(ok)).not.toThrow();
    expect(() => validarNovo({ ...ok, codigo: ' ' })).toThrow(PropostaErro);
    expect(() => validarNovo({ ...ok, validadeHoras: 0 })).toThrow(/Validade/);
    expect(() => validarNovo({ ...ok, validadeHoras: 24 * 91 })).toThrow(/Validade/);
    expect(() => validarNovo({ ...ok, maxAberturas: 1.5 })).toThrow(/aberturas/);
  });
  it('recusa arquivo que não é PDF', async () => {
    const s = new PropostaSeguraService({} as never, async () => [Buffer.from('x')]);
    await expect(s.criar({ pdf: Buffer.from('nao e pdf'), codigo: 'P', titulo: 'T', clienteNome: 'F', validadeHoras: 1 })).rejects.toThrow(/não é um PDF/);
  });
  it('mensagem do WhatsApp com o primeiro nome, código, link e prazo', () => {
    const m = mensagemProposta('Maria das Dores', 'PROP-2026-0111', 'https://x/p/abc', new Date('2026-12-03T15:00:00Z'));
    expect(m).toContain('Olá, Maria!'); expect(m).toContain('PROP-2026-0111'); expect(m).toContain('https://x/p/abc'); expect(m).toContain('03/12/2026');
  });
  it('marca d\'água escapa HTML e traz a faixa de confidencial', () => {
    const s = svgMarca(1000, 1400, ['<script>', '123.456.789-00']);
    expect(s).not.toContain('<script>'); expect(s).toContain('&lt;script&gt;'); expect(s).toContain('DOCUMENTO CONFIDENCIAL');
  });
});

describe.skipIf(!temPoppler)('renderização real (pdftoppm + sharp)', () => {
  it('PDF de 2 páginas vira 2 PNG e a marca d\'água mantém o tamanho', async () => {
    const pgs = await renderizarPdf(await pdfDe(2));
    expect(pgs).toHaveLength(2);
    expect(pgs[0].subarray(1, 4).toString()).toBe('PNG');
    const sharp = (await import('sharp')).default;
    const m = await paginaComMarca(pgs[0], ['FULANO', 'PROP-1']);
    const a = await sharp(pgs[0]).metadata(), b = await sharp(m).metadata();
    expect([b.width, b.height]).toEqual([a.width, a.height]);
  });
});

// Serviço em memória para as rotas
function fake() {
  const links: (LinkRow & { paginas: Buffer[] })[] = [];
  const sessoes = new Set<string>();
  const svc = {
    status: (l: LinkRow) => statusDoLink(l),
    porToken: async (t: string) => links.find((l) => l.token_hash === t) ?? null,
    abrir: async (l: LinkRow) => { if (statusDoLink(l) !== 'ativo') throw new PropostaErro(410, 'x'); l.aberturas++; const s = 'a'.repeat(31) + l.aberturas; sessoes.add(s); return s; },
    validarSessao: async (l: LinkRow, s: string) => sessoes.has(s) && statusDoLink({ ...l, aberturas: 0 }) === 'ativo',
    pagina: async (id: number, n: number) => links.find((l) => l.id === id)?.paginas[n - 1] ?? null,
    marcarPagina: async () => undefined,
    criar: async () => ({ id: 9, token: 'tok_'.padEnd(32, 'x'), expiraEm: new Date('2026-12-03T15:00:00Z'), paginas: 1 }),
  };
  return { links, svc: svc as unknown as PropostaSeguraService };
}
function servidor(svc: PropostaSeguraService, enviado: string[][] = []) {
  const r = createPropostaSeguraRouter({ pool: {} as never, baseUrl: () => 'https://app.teste', protegerApi: [(_q, _s, n) => n()], service: svc, enviarWhatsApp: async (t, x) => { enviado.push([t, x]); } });
  const app = express(); app.use('/api/ps', r.api); app.use('/p', r.publico);
  const srv = app.listen(0); const porta = (srv.address() as { port: number }).port;
  const req = (metodo: string, path: string, corpo?: Buffer, headers: Record<string, string> = {}) => new Promise<{ status: number; corpo: Buffer; h: http.IncomingHttpHeaders }>((ok) => {
    const q = http.request({ port: porta, path, method: metodo, headers }, (res) => { const b: Buffer[] = []; res.on('data', (d) => b.push(d)); res.on('end', () => ok({ status: res.statusCode ?? 0, corpo: Buffer.concat(b), h: res.headers })); });
    q.end(corpo);
  });
  return { srv, req };
}

describe('rotas', () => {
  it('cliente: link inválido 404, vencido 410 com botão do WhatsApp, ativo abre com CSP e no-store', async () => {
    const { links, svc } = fake();
    const png = (await import('sharp')).default({ create: { width: 200, height: 260, channels: 3, background: '#fff' } }).png().toBuffer();
    const p1 = await png;
    links.push({ ...base, id: 1, token_hash: 'T'.repeat(32), codigo: 'PROP-1', titulo: 'Proposta', cliente_nome: 'Fulano', cliente_doc: '123', cliente_fone: null, total_paginas: 1, primeira_abertura: null, criado_em: new Date(), paginas: [p1] } as never);
    links.push({ ...base, expira_em: new Date(Date.now() - 1000), id: 2, token_hash: 'V'.repeat(32), codigo: 'PROP-2', titulo: 'Velha', cliente_nome: 'X', total_paginas: 1, paginas: [p1] } as never);
    const { srv, req } = servidor(svc);
    try {
      expect((await req('GET', '/p/' + 'Z'.repeat(32))).status).toBe(404);
      const v = await req('GET', '/p/' + 'V'.repeat(32));
      expect(v.status).toBe(410); expect(v.corpo.toString()).toContain('wa.me/5599991811246');
      const a = await req('GET', '/p/' + 'T'.repeat(32));
      expect(a.status).toBe(200);
      expect(a.h['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(a.h['cache-control']).toContain('no-store');
      expect(a.corpo.toString()).toContain('Visualização exclusiva de <b>Fulano</b>');
      const sessao = /"sessao":"([a-f0-9]{32})"/.exec(a.corpo.toString())![1];
      // página: sem sessão 410, aberta direto na aba 403, com sessão devolve PNG marcado
      expect((await req('GET', `/p/${'T'.repeat(32)}/pg/1?s=${'b'.repeat(32)}`)).status).toBe(410);
      expect((await req('GET', `/p/${'T'.repeat(32)}/pg/1?s=${sessao}`, undefined, { 'sec-fetch-dest': 'document' })).status).toBe(403);
      const pg = await req('GET', `/p/${'T'.repeat(32)}/pg/1?s=${sessao}`);
      expect(pg.status).toBe(200); expect(pg.h['content-type']).toContain('image/jpeg'); expect(pg.corpo.equals(p1)).toBe(false);
      expect((await req('GET', `/p/${'T'.repeat(32)}/pg/2?s=${sessao}`)).status).toBe(404);
    } finally { srv.close(); }
  });
  it('interno: cria o link, devolve a URL e envia no WhatsApp do cliente quando pedido', async () => {
    const { svc } = fake(); const enviado: string[][] = [];
    const { srv, req } = servidor(svc, enviado);
    try {
      const fd = new FormData();
      fd.append('arquivo', new Blob([new Uint8Array(await pdfDe(1))], { type: 'application/pdf' }), 'p.pdf');
      for (const [k, v] of Object.entries({ codigo: 'PROP-9', titulo: 'T', clienteNome: 'Ana Souza', clienteFone: '(99) 98888-7777', enviarWhatsApp: '1' })) fd.append(k, v);
      const r = new Request('http://x', { method: 'POST', body: fd });
      const corpo = Buffer.from(await r.arrayBuffer());
      const res = await req('POST', '/api/ps/links', corpo, { 'content-type': r.headers.get('content-type')! });
      expect(res.status).toBe(201);
      const j = JSON.parse(res.corpo.toString());
      expect(j.url).toBe('https://app.teste/p/' + 'tok_'.padEnd(32, 'x'));
      expect(j.whatsapp).toEqual({ enviado: true });
      expect(enviado[0][0]).toBe('99988887777'); expect(enviado[0][1]).toContain('Olá, Ana!');
    } finally { srv.close(); }
  });
});
