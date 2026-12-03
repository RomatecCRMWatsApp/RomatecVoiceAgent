// v3.210.0 — Proposta Segura: upload do PDF já preenche código, título e cliente; mensagem diz do que é a proposta.
import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { extrairDadosProposta, proximoCodigo, codigoDe, tituloDoArquivo } from '../modules/proposta-segura/leitura';
import { mensagemProposta } from '../modules/proposta-segura/router';

const TEXTO = `ROMATEC CONSULTORIA TOTAL
Tel. (99) 99181-1246
PROPOSTA TÉCNICA E COMERCIAL Nº PROP-2026-0111
Cliente: MARIA DAS DORES SILVA, CPF 123.456.789-09
Telefone: (99) 98877-6655
Objeto: Levantamento planialtimétrico georreferenciado
Valor total: R$ 3.500,00`;

describe('leitura do PDF da proposta', () => {
  it('acha código, título, cliente, CPF e WhatsApp do cliente (não o da Romatec)', () => {
    expect(extrairDadosProposta(TEXTO, 'qualquer.pdf')).toEqual({
      codigo: 'PROP-2026-0111', titulo: 'Levantamento planialtimétrico georreferenciado',
      clienteNome: 'Maria das Dores Silva', clienteDoc: '123.456.789-09', clienteFone: '99988776655', validaAte: null,
    });
  });
  it('rótulo sozinho na linha: nome vem na linha de baixo; sem objeto, título sai do nome do arquivo', () => {
    const d = extrairDadosProposta('Contratante:\nJoão Pereira Lima\nEndereço: Rua X', 'PROP-2026-12 Reforma da cozinha.pdf');
    expect(d.clienteNome).toBe('João Pereira Lima');
    expect(d.codigo).toBe('PROP-2026-0012');
    expect(d.titulo).toBe('Reforma da cozinha');
    expect(d.clienteDoc).toBeNull(); expect(d.clienteFone).toBeNull();
  });
  it('não inventa: texto sem dados devolve nulos', () => {
    expect(extrairDadosProposta('', '')).toEqual({ codigo: null, titulo: null, clienteNome: null, clienteDoc: null, clienteFone: null, validaAte: null });
    expect(extrairDadosProposta('Cliente: Romatec Consultoria', '').clienteNome).toBeNull();
  });
  it('modelo Romatec: assunto abaixo do número, "Destinatários" sem dois-pontos, os dois donos com CPF e validade', () => {
    const t = `PROPOSTA DE PRESTAÇÃO DE SERVIÇOS TÉCNICOS\nNº PROP-2026-0114\nREMEMBRAMENTO DE LOTES URBANOS — QUADRA 53 — LOTEAMENTO PARQUE DAS\nNAÇÕES\nProposta nº PROP-2026-0114\nValidade 15 (quinze) dias corridos — VÁLIDA ATÉ 18/12/2026\nProponente ROMATEC CONSULTORIA TOTAL (J R P Bezerra Ltda)\nDestinatários\nFULANO DE TAL SOUSA (CPF 111.222.333-44) e MARIA DO\nSOCORRO SOUSA (CPF 555.666.777-88)\n1. OBJETO`;
    expect(extrairDadosProposta(t, 'x.pdf')).toEqual({ codigo: 'PROP-2026-0114', titulo: 'Remembramento de Lotes Urbanos — Quadra 53 — Loteamento Parque das Nações', clienteNome: 'Fulano de Tal Sousa e Maria do Socorro Sousa', clienteDoc: '111.222.333-44 / 555.666.777-88', clienteFone: null, validaAte: '2026-12-18' });
  });
  it('código com revisão, próximo código automático e título do arquivo', () => {
    expect(codigoDe('', 'PROP-2026-0011-R2.pdf')).toBe('PROP-2026-0011-R2');
    expect(proximoCodigo(['PS-2026-0001', 'PS-2026-0009', 'PS-2025-0050'], 2026)).toBe('PS-2026-0010');
    expect(proximoCodigo([], 2026)).toBe('PS-2026-0001');
    expect(tituloDoArquivo('Proposta_Laudo_de_Avaliacao.pdf')).toBe('Proposta Laudo de Avaliacao');
    expect(tituloDoArquivo('PROP-2026-0114-REMEMBRAMENTO-QD53-PARQUE-DAS-NACOES.pdf')).toBe('Remembramento Qd53 Parque das Nacoes');
  });
  it('lê um PDF de verdade pelo pdf-parse', async () => {
    const doc = await PDFDocument.create(); const f = await doc.embedFont(StandardFonts.Helvetica);
    const pg = doc.addPage([595, 842]);
    ['PROPOSTA PROP-2026-0200', 'Cliente: Ana Souza Lima', 'CPF 987.654.321-00', 'Objeto: Laudo de avaliacao de imovel urbano']
      .forEach((t, i) => pg.drawText(t, { x: 50, y: 780 - i * 24, size: 12, font: f }));
    const { PDFParse } = await import('pdf-parse');
    const p = new PDFParse({ data: new Uint8Array(await doc.save()) });
    const texto = (await p.getText({ first: 3 })).text; await p.destroy();
    expect(extrairDadosProposta(texto, 'x.pdf')).toMatchObject({ codigo: 'PROP-2026-0200', clienteNome: 'Ana Souza Lima', clienteDoc: '987.654.321-00', titulo: 'Laudo de avaliacao de imovel urbano' });
  });
});

describe('vários donos (v3.210.1)', () => {
  it('separa os donos, mas não quebra sobrenome com "e"', async () => {
    const { pessoasDoBloco, juntarNomes } = await import('../modules/proposta-segura/leitura');
    expect(pessoasDoBloco('JOÃO SOUZA E SILVA (CPF 111.222.333-44)')).toEqual([{ nome: 'João Souza e Silva', doc: '111.222.333-44' }]);
    expect(pessoasDoBloco('Ana Lima e Pedro Costa').map((p) => p.nome)).toEqual(['Ana Lima', 'Pedro Costa']);
    expect(juntarNomes(['Ana Lima', 'Pedro Costa', 'Rui Melo'])).toBe('Ana Lima, Pedro Costa e Rui Melo');
  });
  it('mensagem cumprimenta os dois', () => {
    expect(mensagemProposta('Francisco Gomes de Oliveira e Maria do Socorro Cartaxo Oliveira', 'P', 'u', new Date())).toContain('Olá, Francisco e Maria!');
  });
});

describe('mensagem do WhatsApp', () => {
  it('diz do que é a proposta, quantas páginas, o link e o prazo', () => {
    const m = mensagemProposta('Maria das Dores', 'PROP-2026-0111', 'https://x/p/abc', new Date('2026-12-03T15:00:00Z'), 'Levantamento topográfico', 4);
    expect(m).toContain('Olá, Maria!'); expect(m).toContain('*PROP-2026-0111* — _Levantamento topográfico_ (4 páginas)');
    expect(m).toContain('https://x/p/abc'); expect(m).toContain('03/12/2026'); expect(m).toContain('sem precisar baixar');
  });
});

describe('robôs de prévia do link (v3.210.3)', () => {
  it('WhatsApp e Facebook são robôs; iPhone e Android não', async () => {
    const { ehRoboDePrevia, paginaPrevia } = await import('../modules/proposta-segura/viewer');
    expect(ehRoboDePrevia('WhatsApp/2.23.20.0')).toBe(true);
    expect(ehRoboDePrevia('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)')).toBe(true);
    expect(ehRoboDePrevia('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)')).toBe(false);
    expect(ehRoboDePrevia('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36')).toBe(false);
    const h = paginaPrevia({ codigo: 'PROP-2026-0114', titulo: 'Remembramento <QD53>', expira_em: new Date('2026-12-18T12:00:00Z') } as never);
    expect(h).toContain('og:title'); expect(h).toContain('Remembramento &lt;QD53&gt;'); expect(h).not.toContain('<canvas');
  });
});
