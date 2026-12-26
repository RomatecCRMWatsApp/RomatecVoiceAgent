// v3.243.0 — Termos com link aberto: PDF do termo (com a qualificação de quem abriu o link),
// selo da assinatura e manifesto de evidências. pdf-lib com Helvetica (WinAnsi): caracteres
// fora da tabela (emoji, setas) são trocados antes de desenhar.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/** Dados confirmados da empresa (mesmos de shared/escritorio.ts do Romatec CRM). */
export const ESCRITORIO = {
  fantasia: 'Romatec Consultoria Total',
  razaoSocial: 'J R P Bezerra Ltda',
  cnpj: '17.261.987/0001-09',
  endereco: 'Rua São Raimundo, n.º 10, Centro, Açailândia/MA',
};

const VERDE = rgb(12 / 255, 51 / 255, 32 / 255);
const DOURADO = rgb(201 / 255, 168 / 255, 76 / 255);
const TINTA = rgb(0.11, 0.11, 0.09);
const CINZA = rgb(0.42, 0.4, 0.34);
const A4: [number, number] = [595.28, 841.89];
const MARGEM = 56;

// WinAnsi: Latin-1 imprimível + extras do cp1252.
const EXTRAS_WINANSI = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const TROCAS: Record<string, string> = { '→': '>', '←': '<', '≥': '>=', '≤': '<=', '✓': 'v', '✔': 'v', '\t': ' ', '\u00a0': ' ' };
export function textoSeguro(s: string): string {
  return Array.from(String(s ?? '')).map(c => {
    if (TROCAS[c] !== undefined) return TROCAS[c];
    const cp = c.codePointAt(0) ?? 0;
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || EXTRAS_WINANSI.has(c)) return c;
    return '';
  }).join('');
}

export const soDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
export const fmtCpf = (v: string) => soDigitos(v).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
export const dataBr = (t: number) => new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' });
export const dataHoraBr = (t: number) => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

type Trecho = { t: string; b?: boolean };

class Escritor {
  pagina!: PDFPage;
  y = 0;
  constructor(private doc: PDFDocument, private f: PDFFont, private fb: PDFFont, private rodape: string) { this.novaPagina(); }

  novaPagina() {
    this.pagina = this.doc.addPage(A4);
    this.y = A4[1] - MARGEM;
    const n = this.doc.getPageCount();
    this.pagina.drawLine({ start: { x: MARGEM, y: 40 }, end: { x: A4[0] - MARGEM, y: 40 }, thickness: 0.5, color: DOURADO });
    this.pagina.drawText(textoSeguro(`${this.rodape} · página ${n}`), { x: MARGEM, y: 28, size: 7.5, font: this.f, color: CINZA });
  }

  private espaco(h: number) { if (this.y - h < 60) this.novaPagina(); }

  cabecalho(titulo: string, sub: string) {
    const h = 64;
    this.pagina.drawRectangle({ x: 0, y: A4[1] - h, width: A4[0], height: h, color: VERDE });
    this.pagina.drawRectangle({ x: 0, y: A4[1] - h - 3, width: A4[0], height: 3, color: DOURADO });
    const linhas = this.quebrar([{ t: titulo, b: true }], A4[0] - 2 * MARGEM, 13);
    let y = A4[1] - 26;
    linhas.slice(0, 2).forEach(l => { this.desenharLinha(l, MARGEM, y, 13, rgb(1, 1, 1)); y -= 16; });
    this.pagina.drawText(textoSeguro(sub), { x: MARGEM, y: A4[1] - h + 10, size: 8, font: this.f, color: DOURADO });
    this.y = A4[1] - h - 28;
  }

  private quebrar(trechos: Trecho[], largura: number, tam: number): Trecho[][] {
    const palavras: Trecho[] = [];
    trechos.forEach(tr => textoSeguro(tr.t).split(/\s+/).filter(Boolean).forEach(p => palavras.push({ t: p, b: tr.b })));
    const linhas: Trecho[][] = [];
    let atual: Trecho[] = []; let w = 0;
    const esp = this.f.widthOfTextAtSize(' ', tam);
    palavras.forEach(p => {
      const pw = (p.b ? this.fb : this.f).widthOfTextAtSize(p.t, tam);
      if (atual.length && w + esp + pw > largura) { linhas.push(atual); atual = []; w = 0; }
      w += (atual.length ? esp : 0) + pw;
      atual.push(p);
    });
    if (atual.length) linhas.push(atual);
    return linhas;
  }

  private desenharLinha(l: Trecho[], x: number, y: number, tam: number, cor = TINTA) {
    // Palavras seguidas na mesma fonte vão num texto só, com os espaços dentro: o visualizador usa as
    // métricas dele para a Helvetica (não embutida) e, palavra por palavra, os espaços sumiam.
    const grupos: Trecho[] = [];
    l.forEach(p => {
      const ult = grupos[grupos.length - 1];
      if (ult && !!ult.b === !!p.b) ult.t += ` ${p.t}`; else grupos.push({ t: p.t, b: p.b });
    });
    let cx = x;
    grupos.forEach((g, i) => {
      const fonte = g.b ? this.fb : this.f;
      const t = i < grupos.length - 1 ? `${g.t} ` : g.t;
      this.pagina.drawText(t, { x: cx, y, size: tam, font: fonte, color: cor });
      cx += fonte.widthOfTextAtSize(t, tam);
    });
  }

  paragrafo(t: string | Trecho[], tam = 10) {
    const trechos = typeof t === 'string' ? [{ t }] : t;
    const linhas = this.quebrar(trechos, A4[0] - 2 * MARGEM, tam);
    linhas.forEach(l => { this.espaco(tam + 4); this.desenharLinha(l, MARGEM, this.y, tam); this.y -= tam + 4; });
    this.y -= 6;
  }

  clausula(t: string) {
    this.espaco(40);
    this.y -= 4;
    this.paragrafo([{ t: t.toUpperCase(), b: true }], 10.5);
  }

  /** Bloco de assinatura; `selo` (linhas) entra acima do traço depois de assinado. */
  assinatura(papel: string, nome: string, doc: string, local: string, selo?: string[]) {
    this.espaco(150);
    this.y -= 6;
    this.paragrafo(local);
    this.y -= 12;
    const largura = 300; const x = (A4[0] - largura) / 2;
    if (selo?.length) {
      const h = 14 + selo.length * 10;
      this.pagina.drawRectangle({ x, y: this.y - h + 6, width: largura, height: h, borderColor: VERDE, borderWidth: 1, color: rgb(0.95, 0.97, 0.94) });
      let y = this.y - 6;
      selo.forEach((s, i) => {
        this.pagina.drawText(textoSeguro(s), { x: x + 8, y, size: i === 0 ? 8.5 : 7, font: i === 0 ? this.fb : this.f, color: i === 0 ? VERDE : TINTA });
        y -= 10;
      });
      this.y -= h + 4;
    } else {
      this.y -= 30;
    }
    this.pagina.drawLine({ start: { x, y: this.y }, end: { x: x + largura, y: this.y }, thickness: 0.8, color: TINTA });
    this.y -= 13;
    const centro = (s: string, tam: number, fonte: PDFFont) => {
      const t = textoSeguro(s);
      this.pagina.drawText(t, { x: (A4[0] - fonte.widthOfTextAtSize(t, tam)) / 2, y: this.y, size: tam, font: fonte, color: TINTA });
      this.y -= tam + 3;
    };
    centro(nome, 10, this.fb); centro(doc, 9, this.f); centro(papel, 8.5, this.f);
  }

  linhaRotulo(rotulo: string, valor: string) {
    const larguraRot = 150; const tam = 9;
    const linhas = this.quebrar([{ t: valor }], A4[0] - 2 * MARGEM - larguraRot, tam);
    this.espaco(linhas.length * (tam + 3) + 6);
    this.pagina.drawText(textoSeguro(rotulo), { x: MARGEM, y: this.y, size: tam, font: this.fb, color: VERDE });
    linhas.forEach((l, i) => { this.desenharLinha(l, MARGEM + larguraRot, this.y - i * (tam + 3), tam); });
    this.y -= Math.max(1, linhas.length) * (tam + 3) + 5;
  }
}

export interface DadosTermo {
  titulo: string; texto: string; papel: string; nome: string; cpf: string; telefone: string; email?: string | null; criadoEm: number;
}

async function montar(x: DadosTermo, selo?: string[]): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.setTitle(textoSeguro(x.titulo)); doc.setAuthor(ESCRITORIO.fantasia); doc.setCreator('ZAYRA · Romatec');
  doc.setCreationDate(new Date(x.criadoEm)); doc.setModificationDate(new Date(x.criadoEm));
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Escritor(doc, f, fb, `${x.titulo} · ${ESCRITORIO.fantasia}`);
  w.cabecalho(x.titulo.toUpperCase(), `Assinatura eletrônica com código no WhatsApp · ${ESCRITORIO.fantasia}`);
  w.paragrafo([{ t: 'RESPONSÁVEL PELO DOCUMENTO: ', b: true }, { t: `${ESCRITORIO.razaoSocial} (${ESCRITORIO.fantasia}), inscrita no CNPJ sob o n.º ${ESCRITORIO.cnpj}, com sede na ${ESCRITORIO.endereco}.` }]);
  const qualif = [x.nome, `inscrito(a) no CPF sob o n.º ${fmtCpf(x.cpf)}`, `WhatsApp ${x.telefone}`, x.email ? `e-mail ${x.email}` : null].filter(Boolean).join(', ');
  w.paragrafo([{ t: `${x.papel}: `, b: true }, { t: `${qualif}.` }]);
  x.texto.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).forEach(bloco => {
    if (bloco.startsWith('# ')) w.clausula(bloco.slice(2).trim());
    else w.paragrafo(bloco.replace(/\s*\n\s*/g, ' '));
  });
  w.paragrafo(`${x.papel} declara que os dados informados são verdadeiros e assina eletronicamente, com o código enviado ao seu WhatsApp; o manifesto de evidências anexado (data, hora, IP, aparelho e código de integridade SHA-256) faz parte deste documento (Código Civil, art. 107; MP n.º 2.200-2/2001, art. 10, § 2.º; Lei n.º 14.063/2020).`);
  w.assinatura(x.papel, x.nome, `CPF ${fmtCpf(x.cpf)}`, `Açailândia/MA, ${dataBr(x.criadoEm)}.`, selo);
  return doc;
}

/** O termo com a qualificação de quem abriu o link (antes de assinar). */
export async function termoPdf(x: DadosTermo): Promise<Buffer> {
  return Buffer.from(await (await montar(x)).save());
}

export interface Evidencias {
  nome: string; cpfMascarado: string; telefoneMascarado: string; em: number; ip: string; ua: string; hashOriginal: string; papel: string; aceite: string;
}

export function seloAssinatura(nome: string, em: number, ip: string, hash: string): string[] {
  return [
    'ASSINADO ELETRONICAMENTE (código no WhatsApp)',
    `${nome} · ${dataHoraBr(em)} (Brasília)`,
    `IP ${ip || '-'} · SHA-256 do original ${hash.slice(0, 16)}...`,
  ];
}

/** Termo com o selo sobre o traço + página do manifesto de evidências. */
export async function termoAssinadoPdf(x: DadosTermo, ev: Evidencias): Promise<Buffer> {
  const doc = await montar(x, seloAssinatura(ev.nome, ev.em, ev.ip, ev.hashOriginal));
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Escritor(doc, f, fb, `${x.titulo} · manifesto de assinatura`);
  w.cabecalho('MANIFESTO DE ASSINATURA ELETRÔNICA', `${x.titulo} · ${ESCRITORIO.fantasia}`);
  w.paragrafo('Registro das evidências da assinatura deste documento, feita com o código de 6 números enviado ao WhatsApp de quem assinou.');
  w.linhaRotulo('Documento', x.titulo);
  w.linhaRotulo('Assinado por', `${ev.nome} (${ev.papel})`);
  w.linhaRotulo('CPF', ev.cpfMascarado);
  w.linhaRotulo('WhatsApp do código', ev.telefoneMascarado);
  w.linhaRotulo('Data e hora', `${dataHoraBr(ev.em)} (horário de Brasília)`);
  w.linhaRotulo('Endereço IP', ev.ip || '-');
  w.linhaRotulo('Aparelho (navegador)', ev.ua || '-');
  w.linhaRotulo('Declaração', ev.aceite);
  w.linhaRotulo('SHA-256 do original', ev.hashOriginal);
  w.paragrafo('Base legal: Código Civil, art. 107; MP n.º 2.200-2/2001, art. 10, § 2.º; Lei n.º 14.063/2020 (assinatura eletrônica avançada).', 8.5);
  return Buffer.from(await doc.save());
}
