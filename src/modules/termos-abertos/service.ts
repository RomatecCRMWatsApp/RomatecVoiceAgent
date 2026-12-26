// v3.243.0 — Termos com link aberto (porta do Romatec CRM v1.371.0, ideia do Documenso, código nosso).
// O escritório escreve o termo uma vez (consentimento, ficha de cadastro, termo de participação…) e divulga
// o link /t/<slug>. Quem abre informa nome, CPF e WhatsApp: o sistema gera o PDF com a qualificação dessa
// pessoa e leva para /termo/<token>, onde ela lê, recebe o código de 6 números no WhatsApp e assina.
// Cada assinatura guarda o texto do momento: mudar o modelo depois não altera o que já foi assinado.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Modelo, Assinatura, TermosStore } from './store';
import { termoPdf, termoAssinadoPdf, soDigitos, ESCRITORIO } from './pdf';

export class TermoErro extends Error {
  constructor(public status: number, message: string, public codigo = 'ERRO') { super(message); this.name = 'TermoErro'; }
}

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const OTP_MIN = 10;
const OTP_TENTATIVAS = 5;
const OTP_ENVIOS = 8;
export const LIMITE_POR_TELEFONE_DIA = 5;

/** Dígitos verificadores do CPF; recusa sequências repetidas. */
export function cpfValido(cpf: unknown): boolean {
  const d = soDigitos(cpf).split('').map(Number);
  if (d.length !== 11 || new Set(d).size === 1) return false;
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += d[i] * (n + 1 - i);
    if (((s * 10) % 11) % 10 !== d[n]) return false;
  }
  return true;
}

/** WhatsApp com DDI 55 (só dígitos) ou null. */
export function foneWhats(v: unknown): string | null {
  const s = soDigitos(v);
  if (s.length < 10 || s.length > 13) return null;
  return s.startsWith('55') && s.length >= 12 ? s : `55${s}`;
}

export const mascararCpf = (cpf: string) => soDigitos(cpf).replace(/^(\d{3})\d{6}(\d{2})$/, '$1.***.***-$2');
export const mascararFone = (tel: string) => String(tel).replace(/^(\d{4})\d+(\d{4})$/, '$1*****$2');
const foneTela = (tel: string) => String(tel).replace(/^(\d{4})\d+(\d{4})$/, '($1) •••••-$2').replace(/^\((\d{2})(\d{2})\)/, '(+$1 $2)');

/** IP de quem chamou: o ÚLTIMO item do X-Forwarded-For (o que o proxy do Railway acrescentou). */
export function ipDaRequisicao(xff: unknown, remoto?: string | null): string {
  const lista = (Array.isArray(xff) ? xff.join(',') : String(xff ?? '')).split(',').map(x => x.trim()).filter(Boolean);
  return lista.pop() || remoto || '';
}

const pontosDe = (j: string | null | undefined): string[] => {
  try { const v = j ? JSON.parse(j) : []; return Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 12) : []; } catch { return []; }
};
const nomeArquivo = (titulo: string, sufixo: string) => `${String(titulo).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').slice(0, 60)}-${sufixo}.pdf`;

export interface ModeloEntrada { titulo: string; texto: string; pontos?: string[]; papel?: string; ativo?: boolean }

export interface TermosDeps {
  store: TermosStore;
  /** Base pública do app, sem barra no fim (ex.: https://zayra…). */
  baseUrl: () => string;
  enviarTexto: (telefone: string, texto: string) => Promise<unknown>;
  enviarPdf: (telefone: string, pdf: Buffer, nomeArquivo: string, legenda: string) => Promise<unknown>;
  avisarEscritorio?: (texto: string) => Promise<unknown>;
  agora?: () => number;
}

function validarModelo(m: ModeloEntrada) {
  const titulo = String(m.titulo ?? '').trim();
  const texto = String(m.texto ?? '').trim();
  if (titulo.length < 3) throw new TermoErro(400, 'Dê um título ao termo', 'TITULO');
  if (texto.length < 20) throw new TermoErro(400, 'Escreva o texto do termo', 'TEXTO');
  const papel = String(m.papel ?? '').trim().toUpperCase().slice(0, 60) || 'SIGNATÁRIO(A)';
  const pontos = (m.pontos ?? []).map(p => String(p).trim()).filter(Boolean).slice(0, 12);
  return { titulo: titulo.slice(0, 200), texto, papel, pontosJson: JSON.stringify(pontos) };
}

export class TermosAbertosService {
  constructor(private d: TermosDeps) {}
  private agora() { return this.d.agora ? this.d.agora() : Date.now(); }
  linkDoModelo(slug: string) { return `${this.d.baseUrl()}/t/${slug}`; }

  // ─── Modelos (escritório) ──────────────────────────────────────────────────

  async criarModelo(m: ModeloEntrada, autor: string | null) {
    const v = validarModelo(m);
    const slug = randomBytes(6).toString('hex');
    const id = await this.d.store.inserirModelo({ ...v, slug, ativo: m.ativo !== false, criadoPor: autor, criadoEm: this.agora() });
    return { id, slug, link: this.linkDoModelo(slug) };
  }

  async atualizarModelo(id: number, m: ModeloEntrada) {
    if (!(await this.d.store.modeloPorId(id))) throw new TermoErro(404, 'Termo não encontrado', 'NAO_ENCONTRADO');
    const v = validarModelo(m);
    await this.d.store.atualizarModelo(id, { ...v, ...(m.ativo === undefined ? {} : { ativo: !!m.ativo }), atualizadoEm: this.agora() });
    return { ok: true as const };
  }

  async ativarModelo(id: number, liga: boolean) {
    if (!(await this.d.store.modeloPorId(id))) throw new TermoErro(404, 'Termo não encontrado', 'NAO_ENCONTRADO');
    await this.d.store.atualizarModelo(id, { ativo: liga, atualizadoEm: this.agora() });
    return { ok: true as const };
  }

  async listarModelos() {
    const [ms, cont] = await Promise.all([this.d.store.listarModelos(), this.d.store.contagens()]);
    const n = (id: number, st: string) => cont.find(c => c.modeloId === id && c.status === st)?.n ?? 0;
    return ms.map(m => ({
      id: m.id, slug: m.slug, titulo: m.titulo, texto: m.texto, pontos: pontosDe(m.pontosJson), papel: m.papel, ativo: m.ativo,
      link: this.linkDoModelo(m.slug), assinados: n(m.id, 'assinado'), pendentes: n(m.id, 'aguardando'),
    }));
  }

  /** Quem assinou (ou começou) um modelo — CPF e telefone mascarados. */
  async assinaturasDoModelo(modeloId: number) {
    const xs = await this.d.store.listarAssinaturas(modeloId);
    return xs.map(x => ({
      id: x.id, nome: x.nome, cpf: mascararCpf(x.cpf), telefone: mascararFone(x.telefone), status: x.status,
      criadoEm: x.criadoEm, assinadoEm: x.assinadoEm, temPdf: !!(x.pdfAssinado || x.pdf),
    }));
  }

  /** PDF de uma assinatura para o escritório (o assinado, se houver). */
  async pdfDaAssinatura(id: number) {
    const x = await this.d.store.assinaturaPorId(id);
    return x ? this.pdfDe(x) : null;
  }

  // ─── Link aberto (/t/:slug) ────────────────────────────────────────────────

  private async modeloPorSlug(slug: string): Promise<Modelo | null> {
    if (!/^[a-f0-9]{12}$/.test(slug)) return null;
    return this.d.store.modeloPorSlug(slug);
  }

  async modeloPublico(slug: string) {
    const m = await this.modeloPorSlug(slug);
    if (!m) throw new TermoErro(404, 'Link inválido', 'LINK');
    return { titulo: m.titulo, pontos: pontosDe(m.pontosJson), papel: m.papel, ativo: m.ativo, escritorio: ESCRITORIO.fantasia };
  }

  /** Valida os dados, gera o PDF da pessoa e devolve o token da página /termo/:token. */
  async iniciar(slug: string, dados: { nome: unknown; cpf: unknown; telefone: unknown; email?: unknown }, ip: string) {
    const m = await this.modeloPorSlug(slug);
    if (!m) throw new TermoErro(404, 'Link inválido', 'LINK');
    if (!m.ativo) throw new TermoErro(409, 'Este termo não está mais recebendo assinaturas', 'STATUS');
    const nome = String(dados.nome ?? '').replace(/\s+/g, ' ').trim();
    const cpf = soDigitos(dados.cpf);
    const tel = foneWhats(dados.telefone);
    const email = String(dados.email ?? '').trim().slice(0, 160) || null;
    if (nome.split(' ').length < 2 || nome.length > 160) throw new TermoErro(400, 'Informe o nome completo', 'NOME');
    if (!cpfValido(cpf)) throw new TermoErro(400, 'CPF inválido', 'CPF');
    if (!tel) throw new TermoErro(400, 'Informe o WhatsApp com DDD', 'TELEFONE');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TermoErro(400, 'E-mail inválido', 'EMAIL');
    // Mesma pessoa no mesmo termo, ainda sem assinar: reaproveita o link (com os dados novos)
    const pend = await this.d.store.pendentePorCpf(m.id, cpf);
    const agora = this.agora();
    if (!pend && (await this.d.store.contarPorTelefoneDesde(tel, agora - 24 * 3600_000)) >= LIMITE_POR_TELEFONE_DIA) {
      throw new TermoErro(429, 'Limite de termos para este WhatsApp hoje. Tente amanhã ou fale com o escritório.', 'LIMITE');
    }
    const base = { titulo: m.titulo, texto: m.texto, papel: m.papel, nome, cpf, telefone: tel, email, criadoEm: agora };
    const pdf = await termoPdf(base);
    const campos = { ...base, pdf, pdfSha: sha(pdf), otpHash: null, otpExpira: null, otpTentativas: 0, ipCriacao: ip.slice(0, 64) };
    if (pend) {
      await this.d.store.atualizarAssinatura(pend.id, campos);
      return { token: pend.token };
    }
    const token = randomBytes(16).toString('hex');
    await this.d.store.inserirAssinatura({ ...campos, modeloId: m.id, token, status: 'aguardando', otpEnvios: 0 });
    return { token };
  }

  // ─── Página de assinatura (/termo/:token) ──────────────────────────────────

  async porToken(token: string): Promise<Assinatura | null> {
    if (!/^[a-f0-9]{32}$/.test(token)) return null;
    return this.d.store.assinaturaPorToken(token);
  }

  private async exigir(token: string): Promise<Assinatura> {
    const x = await this.porToken(token);
    if (!x) throw new TermoErro(404, 'Link inválido', 'LINK');
    return x;
  }

  async paginaPublica(token: string) {
    const x = await this.exigir(token);
    const m = await this.d.store.modeloPorId(x.modeloId);
    const pontos = pontosDe(m?.pontosJson);
    return {
      titulo: x.titulo, escritorio: ESCRITORIO.fantasia, status: x.status, papel: x.papel,
      primeiroNome: x.nome.split(/\s+/)[0] || 'Olá', telefone: foneTela(x.telefone),
      pontos: pontos.length ? pontos : ['Leia o documento até o fim antes de assinar.', 'Você assina com o código de 6 números que chega no seu WhatsApp.', 'Depois de assinar, a sua via em PDF chega no mesmo WhatsApp.'],
      assinadoEm: x.assinadoEm ? new Date(x.assinadoEm).toISOString() : null,
    };
  }

  private pdfDe(x: Assinatura) {
    const b = x.pdfAssinado || x.pdf;
    if (!b || !b.length) return null;
    return { buf: b, nome: nomeArquivo(x.titulo, x.status === 'assinado' ? 'assinado' : 'para-assinar') };
  }

  async pdfPublico(token: string) { return this.pdfDe(await this.exigir(token)); }

  private hashOtp(token: string, codigo: string) { return sha(`${token}:${codigo}`); }

  async enviarCodigo(token: string) {
    const x = await this.exigir(token);
    if (x.status === 'assinado') throw new TermoErro(409, 'Este termo já foi assinado', 'STATUS');
    if (x.otpEnvios >= OTP_ENVIOS) throw new TermoErro(429, 'Limite de códigos atingido. Fale com o escritório.', 'LIMITE');
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.d.store.atualizarAssinatura(x.id, { otpHash: this.hashOtp(x.token, codigo), otpExpira: this.agora() + OTP_MIN * 60_000, otpTentativas: 0, otpEnvios: x.otpEnvios + 1 });
    await this.d.enviarTexto(x.telefone, `Seu código para assinar "${x.titulo}" é:\n\n${codigo}\n\nVale por ${OTP_MIN} minutos. Volte à página do link, leia o documento até o fim, marque que concorda e digite este código. Não compartilhe.`);
    return { ok: true as const };
  }

  async assinar(token: string, codigoBruto: unknown, o: { aceite: boolean; ip: string; ua: string }) {
    const x = await this.exigir(token);
    const codigo = soDigitos(codigoBruto);
    if (x.status === 'assinado') throw new TermoErro(409, 'Este termo já foi assinado', 'STATUS');
    if (!o.aceite) throw new TermoErro(400, 'Marque que leu e concorda', 'ACEITE');
    if (!x.otpHash || !x.otpExpira || x.otpExpira < this.agora()) throw new TermoErro(400, 'Código expirado. Peça um novo.', 'CODIGO');
    if (x.otpTentativas >= OTP_TENTATIVAS) throw new TermoErro(429, 'Muitas tentativas. Peça um novo código.', 'CODIGO');
    await this.d.store.atualizarAssinatura(x.id, { otpTentativas: x.otpTentativas + 1 });
    const ok = /^\d{6}$/.test(codigo) && timingSafeEqual(Buffer.from(this.hashOtp(x.token, codigo)), Buffer.from(String(x.otpHash)));
    if (!ok) throw new TermoErro(400, 'Código incorreto', 'CODIGO');
    const em = this.agora();
    const ip = o.ip.slice(0, 64); const ua = o.ua.slice(0, 300);
    if (!(await this.d.store.marcarAssinado(x.id, { assinadoEm: em, ip, ua, otpHash: null }))) throw new TermoErro(409, 'Este termo já foi assinado', 'STATUS');
    let assinado: Buffer | null = null;
    try {
      assinado = await termoAssinadoPdf(x, {
        nome: x.nome, cpfMascarado: mascararCpf(x.cpf), telefoneMascarado: mascararFone(x.telefone), em, ip, ua,
        hashOriginal: String(x.pdfSha), papel: x.papel, aceite: `Li "${x.titulo}" e concordo.`,
      });
      await this.d.store.atualizarAssinatura(x.id, { pdfAssinado: assinado });
    } catch (e) { console.warn('[termos-abertos] PDF assinado:', (e as Error).message); }
    // Via assinada no WhatsApp de quem assinou e aviso ao escritório (sem travar a resposta)
    if (assinado) {
      this.d.enviarPdf(x.telefone, assinado, nomeArquivo(x.titulo, 'assinado'), `Sua via assinada de "${x.titulo}". Guarde este arquivo.`)
        .catch(e => console.warn('[termos-abertos] via:', (e as Error).message));
    }
    if (this.d.avisarEscritorio) {
      this.d.avisarEscritorio(`✍️ ${x.nome} assinou "${x.titulo}".`).catch(() => undefined);
    }
    return { ok: true as const };
  }
}
