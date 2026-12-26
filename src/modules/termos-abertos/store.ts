// v3.243.0 — Termos com link aberto: acesso aos dados. Duas implementações do mesmo
// contrato: MySQL (produção) e memória (testes, sem banco).
import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';

export interface Modelo {
  id: number; slug: string; titulo: string; texto: string; pontosJson: string | null; papel: string;
  ativo: boolean; criadoPor: string | null; criadoEm: number; atualizadoEm: number | null;
}

export type StatusAssinatura = 'aguardando' | 'assinado';

export interface Assinatura {
  id: number; modeloId: number; token: string; status: StatusAssinatura;
  titulo: string; texto: string; papel: string;
  nome: string; cpf: string; telefone: string; email: string | null;
  pdf: Buffer | null; pdfSha: string | null; pdfAssinado: Buffer | null;
  otpHash: string | null; otpExpira: number | null; otpTentativas: number; otpEnvios: number;
  ipCriacao: string | null; ip: string | null; ua: string | null;
  criadoEm: number; assinadoEm: number | null;
}

export type NovoModelo = Omit<Modelo, 'id' | 'atualizadoEm'>;
export type NovaAssinatura = Omit<Assinatura, 'id' | 'pdfAssinado' | 'ip' | 'ua' | 'assinadoEm'>;
export type CamposModelo = Partial<Pick<Modelo, 'titulo' | 'texto' | 'pontosJson' | 'papel' | 'ativo' | 'atualizadoEm'>>;
export type CamposAssinatura = Partial<Omit<Assinatura, 'id' | 'modeloId' | 'token'>>;

export interface ContagemModelo { modeloId: number; status: StatusAssinatura; n: number }

export interface TermosStore {
  inserirModelo(m: NovoModelo): Promise<number>;
  atualizarModelo(id: number, c: CamposModelo): Promise<void>;
  modeloPorId(id: number): Promise<Modelo | null>;
  modeloPorSlug(slug: string): Promise<Modelo | null>;
  listarModelos(): Promise<Modelo[]>;
  contagens(): Promise<ContagemModelo[]>;
  pendentePorCpf(modeloId: number, cpf: string): Promise<Assinatura | null>;
  contarPorTelefoneDesde(telefone: string, desde: number): Promise<number>;
  inserirAssinatura(a: NovaAssinatura): Promise<number>;
  atualizarAssinatura(id: number, c: CamposAssinatura): Promise<void>;
  /** Marca como assinado só se ainda estiver aguardando (corrida de dois cliques). */
  marcarAssinado(id: number, c: CamposAssinatura): Promise<boolean>;
  assinaturaPorToken(token: string): Promise<Assinatura | null>;
  assinaturaPorId(id: number): Promise<Assinatura | null>;
  listarAssinaturas(modeloId: number): Promise<Assinatura[]>;
}

// ─── Memória (testes) ────────────────────────────────────────────────────────

export class MemoriaTermosStore implements TermosStore {
  modelos: Modelo[] = [];
  assinaturas: Assinatura[] = [];
  private seq = { m: 0, a: 0 };
  async inserirModelo(m: NovoModelo) { const id = ++this.seq.m; this.modelos.push({ ...m, id, atualizadoEm: null }); return id; }
  async atualizarModelo(id: number, c: CamposModelo) { const m = this.modelos.find(x => x.id === id); if (m) Object.assign(m, c); }
  async modeloPorId(id: number) { const m = this.modelos.find(x => x.id === id); return m ? { ...m } : null; }
  async modeloPorSlug(slug: string) { const m = this.modelos.find(x => x.slug === slug); return m ? { ...m } : null; }
  async listarModelos() { return [...this.modelos].sort((a, b) => b.id - a.id).map(m => ({ ...m })); }
  async contagens() {
    const r: ContagemModelo[] = [];
    this.assinaturas.forEach(a => {
      const c = r.find(x => x.modeloId === a.modeloId && x.status === a.status);
      if (c) c.n++; else r.push({ modeloId: a.modeloId, status: a.status, n: 1 });
    });
    return r;
  }
  async pendentePorCpf(modeloId: number, cpf: string) {
    const a = this.assinaturas.find(x => x.modeloId === modeloId && x.cpf === cpf && x.status === 'aguardando');
    return a ? { ...a } : null;
  }
  async contarPorTelefoneDesde(telefone: string, desde: number) { return this.assinaturas.filter(x => x.telefone === telefone && x.criadoEm > desde).length; }
  async inserirAssinatura(a: NovaAssinatura) {
    const id = ++this.seq.a;
    this.assinaturas.push({ ...a, id, pdfAssinado: null, ip: null, ua: null, assinadoEm: null });
    return id;
  }
  async atualizarAssinatura(id: number, c: CamposAssinatura) { const a = this.assinaturas.find(x => x.id === id); if (a) Object.assign(a, c); }
  async marcarAssinado(id: number, c: CamposAssinatura) {
    const a = this.assinaturas.find(x => x.id === id && x.status === 'aguardando');
    if (!a) return false;
    Object.assign(a, c, { status: 'assinado' });
    return true;
  }
  async assinaturaPorToken(token: string) { const a = this.assinaturas.find(x => x.token === token); return a ? { ...a } : null; }
  async assinaturaPorId(id: number) { const a = this.assinaturas.find(x => x.id === id); return a ? { ...a } : null; }
  async listarAssinaturas(modeloId: number) { return this.assinaturas.filter(x => x.modeloId === modeloId).sort((a, b) => b.id - a.id).slice(0, 500).map(a => ({ ...a })); }
}

// ─── MySQL (produção) ────────────────────────────────────────────────────────

const COL_MODELO: Record<string, string> = {
  titulo: 'titulo', texto: 'texto', pontosJson: 'pontos_json', papel: 'papel', ativo: 'ativo', atualizadoEm: 'atualizado_em',
};
const COL_ASSIN: Record<string, string> = {
  status: 'status', titulo: 'titulo', texto: 'texto', papel: 'papel', nome: 'nome', cpf: 'cpf', telefone: 'telefone', email: 'email',
  pdf: 'pdf', pdfSha: 'pdf_sha', pdfAssinado: 'pdf_assinado', otpHash: 'otp_hash', otpExpira: 'otp_expira',
  otpTentativas: 'otp_tentativas', otpEnvios: 'otp_envios', ipCriacao: 'ip_criacao', ip: 'ip', ua: 'ua',
  criadoEm: 'criado_em', assinadoEm: 'assinado_em',
};

const num = (v: unknown) => (v == null ? null : Number(v));
const buf = (v: unknown) => (v == null ? null : Buffer.isBuffer(v) ? v : Buffer.from(v as Uint8Array));

function modeloDe(r: RowDataPacket): Modelo {
  return {
    id: Number(r.id), slug: String(r.slug), titulo: String(r.titulo), texto: String(r.texto), pontosJson: r.pontos_json ?? null,
    papel: String(r.papel), ativo: !!Number(r.ativo), criadoPor: r.criado_por ?? null, criadoEm: Number(r.criado_em), atualizadoEm: num(r.atualizado_em),
  };
}

function assinaturaDe(r: RowDataPacket): Assinatura {
  return {
    id: Number(r.id), modeloId: Number(r.modelo_id), token: String(r.token), status: r.status === 'assinado' ? 'assinado' : 'aguardando',
    titulo: String(r.titulo), texto: String(r.texto), papel: String(r.papel), nome: String(r.nome), cpf: String(r.cpf),
    telefone: String(r.telefone), email: r.email ?? null, pdf: buf(r.pdf), pdfSha: r.pdf_sha ?? null, pdfAssinado: buf(r.pdf_assinado),
    otpHash: r.otp_hash ?? null, otpExpira: num(r.otp_expira), otpTentativas: Number(r.otp_tentativas ?? 0), otpEnvios: Number(r.otp_envios ?? 0),
    ipCriacao: r.ip_criacao ?? null, ip: r.ip ?? null, ua: r.ua ?? null, criadoEm: Number(r.criado_em), assinadoEm: num(r.assinado_em),
  };
}

function setDe(c: Record<string, unknown>, cols: Record<string, string>): { sql: string; vals: unknown[] } {
  const partes: string[] = []; const vals: unknown[] = [];
  Object.keys(c).forEach(k => {
    const col = cols[k];
    if (!col || c[k] === undefined) return;
    partes.push(`${col} = ?`);
    vals.push(typeof c[k] === 'boolean' ? (c[k] ? 1 : 0) : c[k]);
  });
  return { sql: partes.join(', '), vals };
}

/** Colunas da lista (sem os PDFs, que podem ser grandes). */
const COLS_LEVES = 'id, modelo_id, token, status, titulo, texto, papel, nome, cpf, telefone, email, NULL AS pdf, pdf_sha, NULL AS pdf_assinado, '
  + 'otp_hash, otp_expira, otp_tentativas, otp_envios, ip_criacao, ip, ua, criado_em, assinado_em, '
  + '(pdf IS NOT NULL) AS tem_pdf, (pdf_assinado IS NOT NULL) AS tem_pdf_assinado';

export class MysqlTermosStore implements TermosStore {
  constructor(private pool: Pool) {}

  async inserirModelo(m: NovoModelo) {
    const [r] = await this.pool.execute<ResultSetHeader>(
      'INSERT INTO termos_abertos_modelos (slug, titulo, texto, pontos_json, papel, ativo, criado_por, criado_em) VALUES (?,?,?,?,?,?,?,?)',
      [m.slug, m.titulo, m.texto, m.pontosJson, m.papel, m.ativo ? 1 : 0, m.criadoPor, m.criadoEm]);
    return r.insertId;
  }
  async atualizarModelo(id: number, c: CamposModelo) {
    const s = setDe(c as Record<string, unknown>, COL_MODELO);
    if (!s.sql) return;
    await this.pool.execute(`UPDATE termos_abertos_modelos SET ${s.sql} WHERE id = ?`, [...s.vals, id] as never[]);
  }
  async modeloPorId(id: number) {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM termos_abertos_modelos WHERE id = ? LIMIT 1', [id]);
    return rs[0] ? modeloDe(rs[0]) : null;
  }
  async modeloPorSlug(slug: string) {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM termos_abertos_modelos WHERE slug = ? LIMIT 1', [slug]);
    return rs[0] ? modeloDe(rs[0]) : null;
  }
  async listarModelos() {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM termos_abertos_modelos ORDER BY id DESC');
    return rs.map(modeloDe);
  }
  async contagens() {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT modelo_id, status, COUNT(*) AS n FROM termos_abertos_assinaturas GROUP BY modelo_id, status');
    return rs.map(r => ({ modeloId: Number(r.modelo_id), status: (r.status === 'assinado' ? 'assinado' : 'aguardando') as StatusAssinatura, n: Number(r.n) }));
  }
  async pendentePorCpf(modeloId: number, cpf: string) {
    const [rs] = await this.pool.execute<RowDataPacket[]>(
      "SELECT * FROM termos_abertos_assinaturas WHERE modelo_id = ? AND cpf = ? AND status = 'aguardando' LIMIT 1", [modeloId, cpf]);
    return rs[0] ? assinaturaDe(rs[0]) : null;
  }
  async contarPorTelefoneDesde(telefone: string, desde: number) {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT COUNT(*) AS n FROM termos_abertos_assinaturas WHERE telefone = ? AND criado_em > ?', [telefone, desde]);
    return Number(rs[0]?.n ?? 0);
  }
  async inserirAssinatura(a: NovaAssinatura) {
    const [r] = await this.pool.execute<ResultSetHeader>(
      `INSERT INTO termos_abertos_assinaturas (modelo_id, token, status, titulo, texto, papel, nome, cpf, telefone, email, pdf, pdf_sha,
         otp_hash, otp_expira, otp_tentativas, otp_envios, ip_criacao, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [a.modeloId, a.token, a.status, a.titulo, a.texto, a.papel, a.nome, a.cpf, a.telefone, a.email, a.pdf, a.pdfSha,
        a.otpHash, a.otpExpira, a.otpTentativas, a.otpEnvios, a.ipCriacao, a.criadoEm] as never[]);
    return r.insertId;
  }
  async atualizarAssinatura(id: number, c: CamposAssinatura) {
    const s = setDe(c as Record<string, unknown>, COL_ASSIN);
    if (!s.sql) return;
    await this.pool.execute(`UPDATE termos_abertos_assinaturas SET ${s.sql} WHERE id = ?`, [...s.vals, id] as never[]);
  }
  async marcarAssinado(id: number, c: CamposAssinatura) {
    const s = setDe({ ...c, status: 'assinado' } as Record<string, unknown>, COL_ASSIN);
    const [r] = await this.pool.execute<ResultSetHeader>(
      `UPDATE termos_abertos_assinaturas SET ${s.sql} WHERE id = ? AND status = 'aguardando'`, [...s.vals, id] as never[]);
    return r.affectedRows > 0;
  }
  async assinaturaPorToken(token: string) {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM termos_abertos_assinaturas WHERE token = ? LIMIT 1', [token]);
    return rs[0] ? assinaturaDe(rs[0]) : null;
  }
  async assinaturaPorId(id: number) {
    const [rs] = await this.pool.execute<RowDataPacket[]>('SELECT * FROM termos_abertos_assinaturas WHERE id = ? LIMIT 1', [id]);
    return rs[0] ? assinaturaDe(rs[0]) : null;
  }
  async listarAssinaturas(modeloId: number) {
    const [rs] = await this.pool.execute<RowDataPacket[]>(
      `SELECT ${COLS_LEVES} FROM termos_abertos_assinaturas WHERE modelo_id = ? ORDER BY id DESC LIMIT 500`, [modeloId]);
    // A lista não carrega os PDFs: marca com um Buffer vazio só para indicar que existem.
    return rs.map(r => ({ ...assinaturaDe(r), pdf: Number(r.tem_pdf) ? Buffer.alloc(0) : null, pdfAssinado: Number(r.tem_pdf_assinado) ? Buffer.alloc(0) : null }));
  }
}
