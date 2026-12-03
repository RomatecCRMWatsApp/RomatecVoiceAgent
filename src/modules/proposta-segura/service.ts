// v3.204.0 — Proposta Segura: regras do link temporário (criar, abrir, sessão, revogar, prorrogar, acessos).
// Token aleatório (24 bytes) — só o hash SHA-256 fica no banco. Páginas PNG em proposta_link_pagina.
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { renderizarPdf } from './render';

export interface NovoLinkInput {
  pdf: Buffer;
  codigo: string;
  titulo: string;
  clienteNome: string;
  clienteDoc?: string | null;
  clienteFone?: string | null;
  validadeHoras: number;
  maxAberturas?: number | null;
  criadoPor?: string | null;
}

export interface LinkRow extends RowDataPacket {
  id: number; token_hash: string; codigo: string; titulo: string;
  cliente_nome: string; cliente_doc: string | null; cliente_fone: string | null;
  total_paginas: number; expira_em: Date; max_aberturas: number | null;
  aberturas: number; primeira_abertura: Date | null; revogado_em: Date | null; paginas_apagadas_em: Date | null; criado_em: Date;
}

export type StatusLink = 'ativo' | 'expirado' | 'revogado' | 'esgotado';

export class PropostaErro extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'PropostaErro'; }
}

/** Eventos: "primeira-abertura" (link, acesso) e "abertura" (link, acesso). */
export const propostaEventos = new EventEmitter();

export const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

/** Status do link (puro — testável). */
export function statusDoLink(l: Pick<LinkRow, 'revogado_em' | 'expira_em' | 'max_aberturas' | 'aberturas' | 'paginas_apagadas_em'>, agora = Date.now()): StatusLink {
  if (l.revogado_em) return 'revogado';
  if (l.paginas_apagadas_em || new Date(l.expira_em).getTime() <= agora) return 'expirado';
  if (l.max_aberturas != null && l.aberturas >= l.max_aberturas) return 'esgotado';
  return 'ativo';
}

/** Validação dos dados do link novo (pura — testável). */
export function validarNovo(inp: Omit<NovoLinkInput, 'pdf'>): void {
  if (!inp.codigo?.trim() || !inp.clienteNome?.trim() || !inp.titulo?.trim()) throw new PropostaErro(400, 'Código, título e nome do cliente são obrigatórios.');
  if (inp.codigo.trim().length > 40 || inp.titulo.trim().length > 255 || inp.clienteNome.trim().length > 160) throw new PropostaErro(400, 'Código, título ou nome grande demais.');
  if (!Number.isFinite(inp.validadeHoras) || inp.validadeHoras < 1 || inp.validadeHoras > 24 * 90) throw new PropostaErro(400, 'Validade deve ficar entre 1 hora e 90 dias.');
  if (inp.maxAberturas != null && (!Number.isInteger(inp.maxAberturas) || inp.maxAberturas < 1)) throw new PropostaErro(400, 'Máximo de aberturas inválido.');
}

type Renderizador = (pdf: Buffer) => Promise<Buffer[]>;

export class PropostaSeguraService {
  constructor(private pool: Pool, private renderizar: Renderizador = renderizarPdf) {}

  status(l: LinkRow): StatusLink { return statusDoLink(l); }

  async criar(inp: NovoLinkInput): Promise<{ id: number; token: string; expiraEm: Date; paginas: number }> {
    validarNovo(inp);
    if (!inp.pdf?.length || inp.pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new PropostaErro(400, 'O arquivo enviado não é um PDF.');
    const paginas = await this.renderizar(inp.pdf);
    if (paginas.length > 400) throw new PropostaErro(400, 'PDF com páginas demais (máx. 400).');
    const token = crypto.randomBytes(24).toString('base64url');
    const expiraEm = new Date(Date.now() + inp.validadeHoras * 3_600_000);
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.execute<ResultSetHeader>(
        `INSERT INTO proposta_link (token_hash,codigo,titulo,cliente_nome,cliente_doc,cliente_fone,total_paginas,expira_em,max_aberturas,criado_por,criado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [hashToken(token), inp.codigo.trim(), inp.titulo.trim(), inp.clienteNome.trim(), inp.clienteDoc?.trim() || null,
          inp.clienteFone?.replace(/\D/g, '') || null, paginas.length, expiraEm, inp.maxAberturas ?? null, inp.criadoPor ?? null, new Date()]);
      for (let i = 0; i < paginas.length; i++) {
        await conn.execute('INSERT INTO proposta_link_pagina (link_id, n, png) VALUES (?,?,?)', [r.insertId, i + 1, paginas[i]]);
      }
      await conn.commit();
      return { id: r.insertId, token, expiraEm, paginas: paginas.length };
    } catch (e) { await conn.rollback().catch(() => undefined); throw e; } finally { conn.release(); }
  }

  async porToken(token: string): Promise<LinkRow | null> {
    if (!/^[\w-]{20,64}$/.test(token)) return null;
    const [rows] = await this.pool.execute<LinkRow[]>('SELECT * FROM proposta_link WHERE token_hash=?', [hashToken(token)]);
    return rows[0] ?? null;
  }

  async pagina(linkId: number, n: number): Promise<Buffer | null> {
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT png FROM proposta_link_pagina WHERE link_id=? AND n=?', [linkId, n]);
    return rows[0] ? (rows[0].png as Buffer) : null;
  }

  /** Registra uma abertura e devolve a sessão de visualização. */
  async abrir(l: LinkRow, ip: string | null, ua: string | null): Promise<string> {
    const sessao = crypto.randomBytes(16).toString('hex');
    // v3.210.4: horários gravados pelo Node (não NOW() do MySQL, que roda em UTC e saía 3 h adiantado na tela)
    const agora = new Date();
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const [upd] = await conn.execute<ResultSetHeader>(
        `UPDATE proposta_link SET aberturas=aberturas+1, primeira_abertura=COALESCE(primeira_abertura,?)
         WHERE id=? AND revogado_em IS NULL AND paginas_apagadas_em IS NULL AND expira_em>? AND (max_aberturas IS NULL OR aberturas<max_aberturas)`, [agora, l.id, agora]);
      if (upd.affectedRows === 0) { await conn.rollback(); throw new PropostaErro(410, 'Link indisponível.'); }
      await conn.execute('INSERT INTO proposta_link_acesso (link_id,sessao,ip,user_agent,aberto_em,ultimo_ping) VALUES (?,?,?,?,?,?)', [l.id, sessao, ip?.slice(0, 45) ?? null, ua?.slice(0, 400) ?? null, agora, agora]);
      await conn.commit();
    } catch (e) { await conn.rollback().catch(() => undefined); throw e; } finally { conn.release(); }
    const acesso = { sessao, ip, ua, em: new Date() };
    propostaEventos.emit('abertura', l, acesso);
    if (!l.primeira_abertura) propostaEventos.emit('primeira-abertura', l, acesso);
    return sessao;
  }

  /** Sessão válida por 2 h a partir da abertura, e somente enquanto o link estiver no prazo e não revogado. */
  async validarSessao(l: LinkRow, sessao: string): Promise<boolean> {
    if (!/^[a-f0-9]{32}$/.test(sessao) || statusDoLink({ ...l, aberturas: 0 }) !== 'ativo') return false;
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      'SELECT id FROM proposta_link_acesso WHERE link_id=? AND sessao=? AND aberto_em > ?', [l.id, sessao, new Date(Date.now() - 2 * 3_600_000)]);
    return rows.length > 0;
  }

  async marcarPagina(sessao: string, pagina: number): Promise<void> {
    await this.pool.execute('UPDATE proposta_link_acesso SET ultimo_ping=?, paginas_vistas=GREATEST(paginas_vistas,?) WHERE sessao=?', [new Date(), pagina, sessao]);
  }

  async revogar(id: number): Promise<void> {
    const [r] = await this.pool.execute<ResultSetHeader>('UPDATE proposta_link SET revogado_em=? WHERE id=? AND revogado_em IS NULL', [new Date(), id]);
    if (r.affectedRows === 0) throw new PropostaErro(404, 'Link não encontrado ou já revogado.');
  }

  async prorrogar(id: number, horas: number): Promise<Date> {
    if (!Number.isFinite(horas) || horas < 1 || horas > 24 * 90) throw new PropostaErro(400, 'Prorrogação inválida (1 hora a 90 dias).');
    const [r] = await this.pool.execute<ResultSetHeader>(
      'UPDATE proposta_link SET expira_em = GREATEST(expira_em, ?) + INTERVAL ? HOUR WHERE id=? AND revogado_em IS NULL AND paginas_apagadas_em IS NULL', [new Date(), Math.round(horas), id]);
    if (r.affectedRows === 0) throw new PropostaErro(404, 'Link não encontrado, revogado ou com as páginas já apagadas.');
    const [rows] = await this.pool.execute<LinkRow[]>('SELECT expira_em FROM proposta_link WHERE id=?', [id]);
    return rows[0].expira_em;
  }

  /** v3.210.0: códigos já usados no ano (para o próximo PS-AAAA-NNNN automático). */
  async codigosDoAno(ano: number): Promise<string[]> {
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT codigo FROM proposta_link WHERE codigo LIKE ?', [`PS-${ano}-%`]);
    return rows.map((r) => String(r.codigo));
  }

  /** v3.210.0: link pelo id (painel interno). */
  async porId(id: number): Promise<LinkRow | null> {
    const [rows] = await this.pool.execute<LinkRow[]>('SELECT * FROM proposta_link WHERE id=?', [id]);
    return rows[0] ?? null;
  }

  async listar(codigo?: string) {
    const [links] = await this.pool.execute<LinkRow[]>(
      codigo ? 'SELECT * FROM proposta_link WHERE codigo=? ORDER BY criado_em DESC' : 'SELECT * FROM proposta_link ORDER BY criado_em DESC LIMIT 200',
      codigo ? [codigo] : []);
    return links.map((l) => ({
      id: l.id, codigo: l.codigo, titulo: l.titulo, cliente: l.cliente_nome, clienteFone: l.cliente_fone, status: statusDoLink(l),
      expiraEm: l.expira_em, aberturas: l.aberturas, maxAberturas: l.max_aberturas, paginas: l.total_paginas,
      primeiraAbertura: l.primeira_abertura, criadoEm: l.criado_em, criadoPor: l.criado_por ?? null,
    }));
  }

  async acessos(id: number) {
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT ip, user_agent, aberto_em, ultimo_ping, paginas_vistas, TIMESTAMPDIFF(SECOND, aberto_em, ultimo_ping) AS segundos_visualizando
       FROM proposta_link_acesso WHERE link_id=? ORDER BY aberto_em DESC`, [id]);
    return rows;
  }

  /** Apaga as páginas de links vencidos/revogados há mais de N dias (o registro e os acessos ficam). */
  async limparVencidos(dias = 30): Promise<number> {
    const [rows] = await this.pool.execute<LinkRow[]>(
      `SELECT id FROM proposta_link WHERE paginas_apagadas_em IS NULL AND (expira_em < ? OR revogado_em < ?)`, [new Date(Date.now() - dias * 86_400_000), new Date(Date.now() - dias * 86_400_000)]);
    for (const r of rows) {
      await this.pool.execute('DELETE FROM proposta_link_pagina WHERE link_id=?', [r.id]);
      await this.pool.execute('UPDATE proposta_link SET paginas_apagadas_em=? WHERE id=?', [new Date(), r.id]);
    }
    return rows.length;
  }
}
