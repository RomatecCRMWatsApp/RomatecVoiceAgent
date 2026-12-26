// v3.243.0 — Termos com link aberto: um link, muitas assinaturas com código no WhatsApp.
// Roda sem MySQL e sem WhatsApp: store em memória e envios dublês.
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PDFDocument } from 'pdf-lib';
import { TermosAbertosService, MemoriaTermosStore, createTermosAbertosRouter, cpfValido, foneWhats, ipDaRequisicao, textoSeguro } from '../modules/termos-abertos';

const TEXTO = '# 1. OBJETO\n\nAutorizo o atendimento e o uso dos meus dados para esta finalidade.\n\n# 2. DADOS\n\nOs dados seguem a LGPD → só para este fim.';
const CPF = '529.982.247-25'; // CPF de exemplo com dígitos válidos (não é de cliente)

let store: MemoriaTermosStore;
let msgs: { tel: string; txt: string }[];
let vias: { tel: string; pdf: Buffer }[];
let s: TermosAbertosService;

beforeEach(() => {
  store = new MemoriaTermosStore();
  msgs = []; vias = [];
  s = new TermosAbertosService({
    store, baseUrl: () => 'https://zayra.exemplo',
    enviarTexto: async (tel, txt) => { msgs.push({ tel, txt }); },
    enviarPdf: async (tel, pdf) => { vias.push({ tel, pdf }); },
  });
});

const codigoDaMensagem = () => msgs[msgs.length - 1].txt.match(/é:\n\n(\d{6})/)![1];

async function modelo(extra: Partial<{ ativo: boolean }> = {}) {
  return s.criarModelo({ titulo: 'Termo de consentimento', texto: TEXTO, pontos: ['Você autoriza o atendimento.'], papel: 'Paciente', ...extra }, 'u1');
}

describe('validadores', () => {
  it('CPF por dígito verificador, WhatsApp com 55, IP = último do X-Forwarded-For, texto WinAnsi', () => {
    expect(cpfValido(CPF)).toBe(true);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cpfValido('529.982.247-26')).toBe(false);
    expect(foneWhats('(99) 98123-4567')).toBe('5599981234567');
    expect(foneWhats('5599981234567')).toBe('5599981234567');
    expect(foneWhats('123')).toBeNull();
    expect(ipDaRequisicao('6.6.6.6, 10.0.0.1, 200.1.2.3', '127.0.0.1')).toBe('200.1.2.3');
    expect(ipDaRequisicao(undefined, '127.0.0.1')).toBe('127.0.0.1');
    expect(textoSeguro('a → b ✅ ção')).toBe('a > b  ção');
  });
});

describe('modelos do escritório', () => {
  it('cria com slug de 12 hex e link /t/<slug>; valida título e texto', async () => {
    const r = await modelo();
    expect(r.slug).toMatch(/^[a-f0-9]{12}$/);
    expect(r.link).toBe(`https://zayra.exemplo/t/${r.slug}`);
    await expect(s.criarModelo({ titulo: 'x', texto: TEXTO }, null)).rejects.toThrow(/título/);
    await expect(s.criarModelo({ titulo: 'Termo', texto: 'curto' }, null)).rejects.toThrow(/texto/);
    const [m] = await s.listarModelos();
    expect(m).toMatchObject({ titulo: 'Termo de consentimento', papel: 'PACIENTE', ativo: true, pontos: ['Você autoriza o atendimento.'], assinados: 0, pendentes: 0 });
  });
});

describe('link aberto', () => {
  it('valida os dados de quem abre o link', async () => {
    const { slug } = await modelo();
    await expect(s.iniciar(slug, { nome: 'Maria', cpf: CPF, telefone: '99981234567' }, '1.1.1.1')).rejects.toThrow(/nome completo/);
    await expect(s.iniciar(slug, { nome: 'Maria Silva', cpf: '111.111.111-11', telefone: '99981234567' }, '1.1.1.1')).rejects.toThrow(/CPF/);
    await expect(s.iniciar(slug, { nome: 'Maria Silva', cpf: CPF, telefone: '123' }, '1.1.1.1')).rejects.toThrow(/WhatsApp/);
    await expect(s.iniciar(slug, { nome: 'Maria Silva', cpf: CPF, telefone: '99981234567', email: 'sem-arroba' }, '1.1.1.1')).rejects.toThrow(/E-mail/);
    await expect(s.iniciar('ffffffffffff', { nome: 'Maria Silva', cpf: CPF, telefone: '99981234567' }, '1.1.1.1')).rejects.toThrow(/inválido/);
  });

  it('mesmo CPF com assinatura pendente reaproveita o token (com os dados novos)', async () => {
    const { slug } = await modelo();
    const a = await s.iniciar(slug, { nome: 'Maria da Silva', cpf: CPF, telefone: '(99) 98123-4567', email: 'maria@exemplo.com' }, '1.1.1.1');
    expect(a.token).toMatch(/^[a-f0-9]{32}$/);
    const b = await s.iniciar(slug, { nome: 'Maria da Silva Souza', cpf: '52998224725', telefone: '99981234567' }, '1.1.1.1');
    expect(b.token).toBe(a.token);
    expect(store.assinaturas).toHaveLength(1);
    expect(store.assinaturas[0].nome).toBe('Maria da Silva Souza');
  });

  it('no máximo 5 termos novos por WhatsApp em 24 h', async () => {
    const { slug } = await modelo();
    const cpfs = ['52998224725', '11144477735', '12345678909', '98765432100', '39053344705'];
    for (const cpf of cpfs) await s.iniciar(slug, { nome: 'Pessoa de Teste', cpf, telefone: '99981110000' }, '1.1.1.1');
    await expect(s.iniciar(slug, { nome: 'Pessoa de Teste', cpf: '07068093868', telefone: '99981110000' }, '1.1.1.1')).rejects.toThrow(/Limite/);
  });

  it('termo desligado não recebe novas assinaturas', async () => {
    const { slug, id } = await modelo();
    await s.ativarModelo(id, false);
    await expect(s.iniciar(slug, { nome: 'João Souza', cpf: CPF, telefone: '99981110000' }, '1.1.1.1')).rejects.toThrow(/não está mais/);
    expect((await s.modeloPublico(slug)).ativo).toBe(false);
  });
});

describe('assinatura com código no WhatsApp', () => {
  async function comecar() {
    const m = await modelo();
    const { token } = await s.iniciar(m.slug, { nome: 'Maria da Silva', cpf: CPF, telefone: '(99) 98123-4567', email: 'maria@exemplo.com' }, '1.1.1.1');
    return { ...m, token };
  }

  it('código errado é recusado; o certo assina, gera via com manifesto e manda no WhatsApp', async () => {
    const { token } = await comecar();
    const pag = await s.paginaPublica(token);
    expect(pag).toMatchObject({ status: 'aguardando', primeiroNome: 'Maria', pontos: ['Você autoriza o atendimento.'] });
    const pdf = (await s.pdfPublico(token))!;
    expect(pdf.buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.nome).toMatch(/para-assinar\.pdf$/);

    await expect(s.assinar(token, '123456', { aceite: true, ip: '2.2.2.2', ua: 'x' })).rejects.toThrow(/expirado/);
    await s.enviarCodigo(token);
    expect(msgs[0].tel).toBe('5599981234567');
    const codigo = codigoDaMensagem();
    // o código não fica no banco, só o hash
    expect(JSON.stringify(store.assinaturas[0])).not.toContain(`"${codigo}"`);
    await expect(s.assinar(token, codigo === '000000' ? '111111' : '000000', { aceite: true, ip: '2.2.2.2', ua: 'x' })).rejects.toThrow(/incorreto/);
    await expect(s.assinar(token, codigo, { aceite: false, ip: '2.2.2.2', ua: 'x' })).rejects.toThrow(/concorda/);
    expect(await s.assinar(token, codigo, { aceite: true, ip: '2.2.2.2', ua: 'Teste/1.0' })).toEqual({ ok: true });

    const x = store.assinaturas[0];
    expect(x).toMatchObject({ status: 'assinado', ip: '2.2.2.2', ua: 'Teste/1.0', otpHash: null });
    expect(x.pdfAssinado).toBeTruthy();
    const original = await PDFDocument.load(x.pdf!);
    const assinado = await PDFDocument.load(x.pdfAssinado!);
    expect(assinado.getPageCount()).toBe(original.getPageCount() + 1); // + página do manifesto
    expect((await s.pdfPublico(token))!.nome).toMatch(/assinado\.pdf$/);
    await new Promise(r => setTimeout(r, 10));
    expect(vias.map(v => v.tel)).toEqual(['5599981234567']);
    expect((await s.paginaPublica(token)).status).toBe('assinado');
  });

  it('já assinado: recusa nova assinatura e novo código', async () => {
    const { token } = await comecar();
    await s.enviarCodigo(token);
    const codigo = codigoDaMensagem();
    await s.assinar(token, codigo, { aceite: true, ip: '2.2.2.2', ua: 'x' });
    await expect(s.assinar(token, codigo, { aceite: true, ip: '2.2.2.2', ua: 'x' })).rejects.toThrow(/já foi assinado/);
    await expect(s.enviarCodigo(token)).rejects.toThrow(/já foi assinado/);
  });

  it('5 tentativas erradas bloqueiam até pedir outro código', async () => {
    const { token } = await comecar();
    await s.enviarCodigo(token);
    const errado = codigoDaMensagem() === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await expect(s.assinar(token, errado, { aceite: true, ip: '', ua: '' })).rejects.toThrow(/incorreto/);
    await expect(s.assinar(token, codigoDaMensagem(), { aceite: true, ip: '', ua: '' })).rejects.toThrow(/Muitas tentativas/);
  });

  it('editar o modelo não muda o que já foi assinado', async () => {
    const { token, id } = await comecar();
    await s.enviarCodigo(token);
    await s.assinar(token, codigoDaMensagem(), { aceite: true, ip: '2.2.2.2', ua: 'x' });
    await s.atualizarModelo(id, { titulo: 'Termo novo', texto: TEXTO + '\n\nCláusula extra.' });
    const x = (await s.porToken(token))!;
    expect(x.titulo).toBe('Termo de consentimento');
    expect(x.texto).toBe(TEXTO);
    const [m] = await s.listarModelos();
    expect(m).toMatchObject({ titulo: 'Termo novo', assinados: 1, pendentes: 0 });
    const lista = await s.assinaturasDoModelo(id);
    expect(lista[0]).toMatchObject({ nome: 'Maria da Silva', cpf: '529.***.***-25', telefone: '5599*****4567', status: 'assinado', temPdf: true });
  });
});

describe('rotas HTTP', () => {
  async function servidor(logado: boolean) {
    const app = express();
    const rt = createTermosAbertosRouter({
      service: s, semLimite: true,
      protegerApi: [(_req, res, next) => (logado ? next() : res.status(401).json({ error: 'Não autenticado' }))],
    });
    app.use('/api/termos-abertos', rt.api); app.use('/t', rt.formulario); app.use('/termo', rt.assinatura);
    const srv = http.createServer(app);
    await new Promise<void>(r => srv.listen(0, '127.0.0.1', () => r()));
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    return { url, fechar: () => new Promise(r => srv.close(r)) };
  }

  it('escritório exige login; público inicia, pede código e assina; IP é o último do X-Forwarded-For', async () => {
    const fora = await servidor(false);
    expect((await fetch(`${fora.url}/api/termos-abertos/modelos`)).status).toBe(401);
    await fora.fechar();

    const sv = await servidor(true);
    try {
      const cri = await (await fetch(`${sv.url}/api/termos-abertos/modelos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titulo: 'Ficha de cadastro', texto: 'Declaro que os dados acima são verdadeiros e atualizados.' }) })).json();
      expect(cri.slug).toMatch(/^[a-f0-9]{12}$/);
      expect((await (await fetch(`${sv.url}/t/${cri.slug}/dados`)).json()).titulo).toBe('Ficha de cadastro');
      const isca = await fetch(`${sv.url}/t/${cri.slug}/iniciar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'Carlos Lima', cpf: CPF, telefone: '99987654321', site: 'spam' }) });
      expect(isca.status).toBe(400);
      const ini = await (await fetch(`${sv.url}/t/${cri.slug}/iniciar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '9.9.9.9, 200.10.20.30' }, body: JSON.stringify({ nome: 'Carlos Lima Neto', cpf: CPF, telefone: '99987654321' }) })).json();
      expect(store.assinaturas[0].ipCriacao).toBe('200.10.20.30');
      const pdf = await fetch(`${sv.url}/termo/${ini.token}/documento.pdf`);
      expect(pdf.headers.get('content-type')).toBe('application/pdf');
      expect((await fetch(`${sv.url}/termo/${ini.token}/codigo`, { method: 'POST' })).status).toBe(200);
      const ruim = await fetch(`${sv.url}/termo/${ini.token}/assinar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: '00000', aceite: true }) });
      expect(ruim.status).toBe(400);
      expect((await ruim.json()).mensagem).toMatch(/incorreto/);
      const ok = await fetch(`${sv.url}/termo/${ini.token}/assinar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '1.1.1.1, 177.5.6.7' }, body: JSON.stringify({ codigo: codigoDaMensagem(), aceite: true }) });
      expect(ok.status).toBe(200);
      expect(store.assinaturas[0]).toMatchObject({ status: 'assinado', ip: '177.5.6.7' });
      const lista = await (await fetch(`${sv.url}/api/termos-abertos/modelos/${cri.id}/assinaturas`)).json();
      expect(lista[0]).toMatchObject({ status: 'assinado', cpf: '529.***.***-25' });
      expect((await fetch(`${sv.url}/api/termos-abertos/assinaturas/${lista[0].id}/pdf`)).headers.get('content-type')).toBe('application/pdf');
      expect((await fetch(`${sv.url}/termo/${'0'.repeat(32)}/dados`)).status).toBe(404);
    } finally { await sv.fechar(); }
  });
});
