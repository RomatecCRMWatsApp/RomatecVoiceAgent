// v3.219.0 — Repositório do controle de materiais da obra.
// Participantes com login (empreendedor = dono da obra, vendedor = loja) + requisição → autorização assinada
// → loja libera a venda → nota assinada por quem retirou → conferência → acerto → quantitativo/investimento real.
// Toda mudança de status roda em transação com SELECT ... FOR UPDATE e grava evento (trilha de auditoria).
import pool from '../../database/connection';
import type { RowDataPacket, ResultSetHeader, PoolConnection } from 'mysql2/promise';
import { randomBytes, createHash, createHmac } from 'crypto';
import { hashPassword, verifyPassword } from '../auth';
import {
  exigirTransicao, hashConteudo, numeroRequisicao, numeroAcerto, totalAcerto, itensFornecidos, alertasConferencia, quantitativo,
  resumoRetirantes, normalizarRateio, RegraErro, type Acao, type Ator, type StatusRequisicao, type ItemEntrada,
} from './materiaisRegras';

const token = () => randomBytes(32).toString('hex');
const n = (v: unknown): number | null => (v == null ? null : Number(v));
export const limpaFone = (v: unknown): string | null => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(0, 13) : null; };
const txt = (v: unknown, max: number): string | null => { const s = String(v ?? '').trim(); return s ? s.slice(0, max) : null; };
const soDig = (v: unknown) => String(v ?? '').replace(/\D/g, '');

// ── Lojas ────────────────────────────────────────────────────────────────────
export interface Loja { id: number; nome: string; cnpj: string | null; vendedor_nome: string | null; whatsapp: string | null; endereco: string | null; ativo: number }

export async function listarLojas(): Promise<RowDataPacket[]> {
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT l.id, l.nome, l.cnpj, l.vendedor_nome, l.whatsapp, l.endereco, l.ativo,
            (SELECT COUNT(*) FROM obra_requisicoes q WHERE q.loja_id = l.id AND q.status IN ('aprovada','acatada')) AS abertas,
            (SELECT COUNT(*) FROM obra_participantes p WHERE p.loja_id = l.id AND p.tipo = 'vendedor' AND p.status = 'ativo') AS vendedores
       FROM obra_lojas l ORDER BY l.ativo DESC, l.nome`);
  return r;
}
export async function salvarLoja(id: number | null, d: Record<string, unknown>, usuario: string | null): Promise<number> {
  const nome = txt(d.nome, 200);
  if (!nome) throw new RegraErro('LOJA', 'Informe o nome da loja.', 400);
  const campos = [nome, txt(d.cnpj, 18), txt(d.vendedor_nome, 150), limpaFone(d.whatsapp), txt(d.endereco, 300), d.ativo === false || d.ativo === 0 ? 0 : 1];
  if (id) {
    const [r] = await pool.execute<ResultSetHeader>('UPDATE obra_lojas SET nome = ?, cnpj = ?, vendedor_nome = ?, whatsapp = ?, endereco = ?, ativo = ? WHERE id = ?', [...campos, id]);
    if (!r.affectedRows) throw new RegraErro('LOJA', 'Loja não encontrada.', 404);
    return id;
  }
  const [r] = await pool.execute<ResultSetHeader>('INSERT INTO obra_lojas (nome, cnpj, vendedor_nome, whatsapp, endereco, ativo, criado_por) VALUES (?, ?, ?, ?, ?, ?, ?)', [...campos, usuario]);
  return r.insertId;
}
export async function obterLoja(id: number): Promise<Loja | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT * FROM obra_lojas WHERE id = ?', [id]);
  return (r[0] as Loja) ?? null;
}

// ── Obras ────────────────────────────────────────────────────────────────────
export interface ObraResumo { id: number; nome: string; cliente: string | null; cliente_telefone: string | null; endereco: string | null; cidade: string | null }
export async function obterObra(id: number): Promise<ObraResumo | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT id, nome, cliente, cliente_telefone, endereco, cidade FROM romatec_obras WHERE id = ?', [id]);
  return (r[0] as ObraResumo) ?? null;
}
export async function listarObras(): Promise<RowDataPacket[]> {
  const [r] = await pool.execute<RowDataPacket[]>("SELECT id, nome, cliente, status FROM romatec_obras ORDER BY status = 'concluida', nome");
  return r;
}

// ── Participantes (empreendedor / vendedor) ──────────────────────────────────
export type TipoParticipante = 'empreendedor' | 'vendedor';
export interface Participante {
  id: number; tipo: TipoParticipante; nome: string; cpf: string; whatsapp: string; email: string | null; rg: string | null; endereco: string | null; cargo: string | null;
  loja_id: number | null; status: 'convidado' | 'aguardando_liberacao' | 'ativo' | 'bloqueado'; convite_token: string | null;
}

export function cpfValido(cpf: string): boolean {
  const d = soDig(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (k: number) => { let t = 0; for (let i = 0; i < k; i++) t += Number(d[i]) * (k + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export async function listarParticipantes(): Promise<RowDataPacket[]> {
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT p.id, p.tipo, p.nome, p.cpf, p.whatsapp, p.email, p.cargo, p.loja_id, p.status, p.convite_enviado_em, p.cadastro_concluido_em, p.liberado_em, p.liberado_por,
            p.ultimo_acesso, p.bloqueio_motivo, l.nome AS loja_nome,
            (SELECT GROUP_CONCAT(po.obra_id) FROM obra_participante_obras po WHERE po.participante_id = p.id) AS obras_ids
       FROM obra_participantes p LEFT JOIN obra_lojas l ON l.id = p.loja_id ORDER BY FIELD(p.status,'aguardando_liberacao','convidado','ativo','bloqueado'), p.nome`);
  return r.map((x) => ({ ...x, obras: x.obras_ids ? String(x.obras_ids).split(',').map(Number) : [] }) as RowDataPacket);
}
export async function obterParticipante(id: number): Promise<Participante | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT * FROM obra_participantes WHERE id = ?', [id]);
  return (r[0] as Participante) ?? null;
}
export async function obrasDoParticipante(id: number): Promise<number[]> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT obra_id FROM obra_participante_obras WHERE participante_id = ?', [id]);
  return r.map((x) => Number(x.obra_id));
}

/** Gestor cadastra (ou atualiza) e gera o link de cadastro. */
export async function salvarParticipante(id: number | null, d: Record<string, unknown>, usuario: { sub: string | null; nome: string | null }): Promise<{ id: number; convite_token: string | null }> {
  const tipo = d.tipo === 'vendedor' ? 'vendedor' : d.tipo === 'empreendedor' ? 'empreendedor' : null;
  if (!tipo) throw new RegraErro('TIPO', 'Escolha: empreendedor (dono da obra) ou vendedor (loja).', 400);
  const nome = txt(d.nome, 150); const cpf = soDig(d.cpf); const fone = limpaFone(d.whatsapp);
  if (!nome) throw new RegraErro('NOME', 'Informe o nome.', 400);
  if (!cpfValido(cpf)) throw new RegraErro('CPF', 'CPF inválido.', 400);
  if (!fone) throw new RegraErro('WHATSAPP', 'Informe o WhatsApp com DDD.', 400);
  const lojaId = tipo === 'vendedor' ? Number(d.loja_id) || null : null;
  if (tipo === 'vendedor' && !lojaId) throw new RegraErro('LOJA', 'Escolha a loja do vendedor.', 400);
  const obras = tipo === 'empreendedor' && Array.isArray(d.obras) ? Array.from(new Set(d.obras.map(Number).filter((x) => x > 0))) : [];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let pid = id; let conv: string | null = null;
    const campos = [nome, cpf, fone, txt(d.email, 150), txt(d.cargo, 80), lojaId];
    if (pid) {
      await conn.execute('UPDATE obra_participantes SET nome = ?, cpf = ?, whatsapp = ?, email = ?, cargo = ?, loja_id = ? WHERE id = ?', [...campos, pid]);
    } else {
      conv = token();
      try {
        const [r] = await conn.execute<ResultSetHeader>(
          'INSERT INTO obra_participantes (tipo, nome, cpf, whatsapp, email, cargo, loja_id, convite_token, criado_por, criado_por_nome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [tipo, ...campos, conv, usuario.sub, usuario.nome]);
        pid = r.insertId;
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new RegraErro('DUPLICADO', `Já existe um ${tipo} com este CPF.`, 409);
        throw e;
      }
    }
    if (tipo === 'empreendedor') {
      await conn.execute('DELETE FROM obra_participante_obras WHERE participante_id = ?', [pid]);
      for (const o of obras) await conn.execute('INSERT INTO obra_participante_obras (participante_id, obra_id) VALUES (?, ?)', [pid, o]);
    }
    await conn.commit();
    return { id: pid as number, convite_token: conv };
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    throw e;
  } finally { conn.release(); }
}

export async function novoConvite(id: number): Promise<string> {
  const t = token();
  const [r] = await pool.execute<ResultSetHeader>("UPDATE obra_participantes SET convite_token = ?, convite_enviado_em = NOW() WHERE id = ? AND status IN ('convidado','aguardando_liberacao')", [t, id]);
  if (!r.affectedRows) throw new RegraErro('CONVITE', 'Esta pessoa já tem acesso (ou está bloqueada).', 409);
  return t;
}
export async function marcarConviteEnviado(id: number) { await pool.execute('UPDATE obra_participantes SET convite_enviado_em = NOW() WHERE id = ?', [id]); }

export async function participantePorConvite(t: string): Promise<(Participante & { loja_nome: string | null; obras_nomes: string[] }) | null> {
  if (!/^[a-f0-9]{64}$/.test(t)) return null;
  const [r] = await pool.execute<RowDataPacket[]>('SELECT p.*, l.nome AS loja_nome FROM obra_participantes p LEFT JOIN obra_lojas l ON l.id = p.loja_id WHERE p.convite_token = ?', [t]);
  if (!r.length) return null;
  const [o] = await pool.execute<RowDataPacket[]>('SELECT o.nome FROM obra_participante_obras po JOIN romatec_obras o ON o.id = po.obra_id WHERE po.participante_id = ?', [r[0].id]);
  return { ...(r[0] as Participante & { loja_nome: string | null }), obras_nomes: o.map((x) => String(x.nome)) };
}

/** A pessoa completa o cadastro pelo link (confere CPF, completa dados, aceita o termo). */
export async function concluirCadastro(t: string, d: Record<string, unknown>, ip: string | null): Promise<Participante> {
  const p = await participantePorConvite(t);
  if (!p) throw new RegraErro('CONVITE', 'Link de cadastro inválido ou já usado.', 404);
  if (p.status !== 'convidado' && p.status !== 'aguardando_liberacao') throw new RegraErro('CONVITE', 'Cadastro já concluído — entre com seu CPF.', 409);
  if (soDig(d.cpf) !== p.cpf) throw new RegraErro('CPF', 'O CPF não confere com o cadastro feito pela Romatec.', 400);
  if (d.aceite !== true) throw new RegraErro('TERMO', 'Para continuar, marque que leu e aceita o termo.', 400);
  // v3.225.0: a pessoa cria a própria senha no cadastro (mín. 8 caracteres).
  const senha = String(d.senha ?? '');
  if (senha.length < 8) throw new RegraErro('SENHA', 'Crie uma senha com pelo menos 8 caracteres.', 400);
  if (d.senha2 !== undefined && String(d.senha2) !== senha) throw new RegraErro('SENHA', 'As duas senhas não estão iguais.', 400);
  const senhaHash = await hashPassword(senha);
  const nome = txt(d.nome, 150) ?? p.nome;
  await pool.execute(
    `UPDATE obra_participantes SET nome = ?, email = ?, rg = ?, endereco = ?, cargo = COALESCE(?, cargo), status = 'aguardando_liberacao',
       cadastro_concluido_em = NOW(), cadastro_ip = ?, termo_aceito_em = NOW(), senha_hash = ? WHERE id = ?`,
    [nome, txt(d.email, 150) ?? p.email, txt(d.rg, 30), txt(d.endereco, 300), txt(d.cargo, 80), ip, senhaHash, p.id]);
  return (await obterParticipante(p.id)) as Participante;
}

export async function liberarParticipante(id: number, liberar: boolean, usuario: string | null, motivo: string | null): Promise<Participante> {
  const p = await obterParticipante(id);
  if (!p) throw new RegraErro('PARTICIPANTE', 'Cadastro não encontrado.', 404);
  if (liberar) {
    if (p.status === 'convidado') throw new RegraErro('CADASTRO', 'A pessoa ainda não completou o cadastro pelo link.', 409);
    await pool.execute("UPDATE obra_participantes SET status = 'ativo', liberado_em = NOW(), liberado_por = ?, convite_token = NULL, bloqueio_motivo = NULL WHERE id = ?", [usuario, id]);
  } else {
    await pool.execute("UPDATE obra_participantes SET status = 'bloqueado', bloqueio_motivo = ? WHERE id = ?", [txt(motivo, 500), id]);
  }
  return (await obterParticipante(id)) as Participante;
}

/** Login: participantes ATIVOS com o CPF (a mesma pessoa pode ser empreendedor e vendedor). */
export async function ativosPorCpf(cpf: string): Promise<Participante[]> {
  const [r] = await pool.execute<RowDataPacket[]>("SELECT * FROM obra_participantes WHERE cpf = ? AND status = 'ativo' ORDER BY tipo", [soDig(cpf)]);
  return r as Participante[];
}
/** v3.225.0: login por CPF + senha — devolve os perfis ATIVOS cuja senha confere. */
export async function ativosPorCpfSenha(cpf: string, senha: string): Promise<Participante[]> {
  const [r] = await pool.execute<RowDataPacket[]>("SELECT * FROM obra_participantes WHERE cpf = ? AND status = 'ativo' AND senha_hash IS NOT NULL ORDER BY tipo", [soDig(cpf)]);
  const ok: Participante[] = [];
  for (const p of r) { if (await verifyPassword(senha, String(p.senha_hash))) ok.push(p as Participante); }
  return ok;
}
/** v3.225.0: troca de senha dentro do portal (já logado). */
export async function definirSenha(id: number, senha: string): Promise<void> {
  if (String(senha ?? '').length < 8) throw new RegraErro('SENHA', 'A senha precisa ter pelo menos 8 caracteres.', 400);
  await pool.execute('UPDATE obra_participantes SET senha_hash = ? WHERE id = ?', [await hashPassword(senha), id]);
}
export async function registrarAcesso(id: number) { await pool.execute('UPDATE obra_participantes SET ultimo_acesso = NOW() WHERE id = ?', [id]); }

/** Quem recebe os avisos: empreendedores ativos da obra / vendedores ativos da loja. */
export async function empreendedoresDaObra(obraId: number): Promise<Participante[]> {
  const [r] = await pool.execute<RowDataPacket[]>("SELECT p.* FROM obra_participantes p JOIN obra_participante_obras po ON po.participante_id = p.id WHERE po.obra_id = ? AND p.status = 'ativo' AND p.tipo = 'empreendedor'", [obraId]);
  return r as Participante[];
}
/** v3.226.0: obras de uma requisição (principal + as do rateio). */
export async function obrasDaRequisicao(reqId: number, principal: number): Promise<number[]> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT obra_id FROM obra_requisicao_rateio WHERE requisicao_id = ?', [reqId]);
  return Array.from(new Set([principal, ...r.map((x) => Number(x.obra_id))]));
}
export async function vendedoresDaLoja(lojaId: number): Promise<Participante[]> {
  const [r] = await pool.execute<RowDataPacket[]>("SELECT * FROM obra_participantes WHERE loja_id = ? AND status = 'ativo' AND tipo = 'vendedor'", [lojaId]);
  return r as Participante[];
}

// ── Retirantes autorizados (por obra, com foto) ─────────────────────────────
export interface Retirante { id: number; obra_id: number; equipe_id: number | null; nome: string; cpf: string; telefone: string | null; funcao: string | null; ativo: number; tem_foto?: number }

/** Foto: data URL (jpeg/png/webp até ~2 MB) ou URL https já existente na equipe. */
export function lerFoto(v: unknown): { mime: string; b64: string } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(v ?? ''));
  if (!m) return null;
  if (m[2].length > 2_800_000) throw new RegraErro('FOTO', 'Foto muito grande (máx. 2 MB).', 413);
  return { mime: m[1], b64: m[2] };
}

export async function listarRetirantes(obraId: number, soAtivos = false): Promise<Retirante[]> {
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT id, obra_id, equipe_id, nome, cpf, telefone, funcao, ativo, (foto_b64 IS NOT NULL OR foto_url IS NOT NULL) AS tem_foto
       FROM obra_retirantes WHERE obra_id = ?${soAtivos ? ' AND ativo = 1' : ''} ORDER BY ativo DESC, nome`, [obraId]);
  return r as Retirante[];
}
export async function salvarRetirante(obraId: number, id: number | null, d: Record<string, unknown>, usuario: string | null): Promise<number> {
  const nome = txt(d.nome, 150); const cpf = soDig(d.cpf);
  if (!nome) throw new RegraErro('NOME', 'Informe o nome de quem vai retirar.', 400);
  if (!cpfValido(cpf)) throw new RegraErro('CPF', `CPF inválido para ${nome}.`, 400);
  const foto = lerFoto(d.foto);
  const fotoUrl = typeof d.foto === 'string' && /^https:\/\//.test(d.foto) ? d.foto.slice(0, 500) : null;
  const campos: unknown[] = [nome, cpf, limpaFone(d.telefone), txt(d.funcao, 60), d.ativo === false || d.ativo === 0 ? 0 : 1];
  try {
    if (id) {
      const extra = foto ? ', foto_mime = ?, foto_b64 = ?, foto_url = NULL' : fotoUrl ? ', foto_url = ?' : '';
      const ext: unknown[] = foto ? [foto.mime, foto.b64] : fotoUrl ? [fotoUrl] : [];
      const [r] = await pool.execute<ResultSetHeader>(`UPDATE obra_retirantes SET nome = ?, cpf = ?, telefone = ?, funcao = ?, ativo = ?${extra} WHERE id = ? AND obra_id = ?`, [...campos, ...ext, id, obraId] as never[]);
      if (!r.affectedRows) throw new RegraErro('RETIRANTE', 'Cadastro não encontrado.', 404);
      return id;
    }
    const [r] = await pool.execute<ResultSetHeader>(
      'INSERT INTO obra_retirantes (obra_id, equipe_id, nome, cpf, telefone, funcao, ativo, foto_mime, foto_b64, foto_url, criado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [obraId, Number(d.equipe_id) || null, ...campos, foto?.mime ?? null, foto?.b64 ?? null, fotoUrl, usuario] as never[]);
    return r.insertId;
  } catch (e) {
    if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new RegraErro('DUPLICADO', `${nome} já está na lista desta obra.`, 409);
    throw e;
  }
}
export async function fotoRetirante(id: number): Promise<{ mime: string; buf: Buffer } | { url: string } | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT foto_mime, foto_b64, foto_url FROM obra_retirantes WHERE id = ?', [id]);
  if (!r.length) return null;
  if (r[0].foto_b64) return { mime: String(r[0].foto_mime), buf: Buffer.from(String(r[0].foto_b64), 'base64') };
  if (r[0].foto_url) return { url: String(r[0].foto_url) };
  return null;
}

/** Equipe já cadastrada no portal (funcionários) — para puxar nome, CPF, telefone e foto. */
export async function equipeParaImportar(obraId: number): Promise<RowDataPacket[]> {
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT e.id, e.nome, e.funcao, e.cpf, e.telefone, e.foto_url, e.obras_ids,
            (SELECT x.id FROM obra_retirantes x WHERE x.obra_id = ? AND (x.equipe_id = e.id OR x.cpf = REPLACE(REPLACE(REPLACE(e.cpf,'.',''),'-',''),' ',''))) AS ja_retirante_id
       FROM romatec_obra_equipe e WHERE e.ativo = 1 ORDER BY e.nome`, [obraId]);
  return r.map((x) => ({ ...x, da_obra: String(x.obras_ids ?? '').split(/[,;\s]+/).includes(String(obraId)), cpf_ok: cpfValido(String(x.cpf ?? '')) }) as RowDataPacket);
}
export async function importarDaEquipe(obraId: number, ids: number[], usuario: string | null): Promise<{ importados: string[]; problemas: string[] }> {
  const importados: string[] = []; const problemas: string[] = [];
  for (const id of Array.from(new Set(ids.map(Number).filter((x) => x > 0)))) {
    const [r] = await pool.execute<RowDataPacket[]>('SELECT id, nome, funcao, cpf, telefone, foto_url FROM romatec_obra_equipe WHERE id = ?', [id]);
    const e = r[0];
    if (!e) { problemas.push(`#${id}: não encontrado na equipe`); continue; }
    if (!cpfValido(String(e.cpf ?? ''))) { problemas.push(`${e.nome}: sem CPF válido na equipe — complete o CPF`); continue; }
    const foto = typeof e.foto_url === 'string' && e.foto_url.startsWith('data:') ? e.foto_url : typeof e.foto_url === 'string' && /^https:\/\//.test(e.foto_url) ? e.foto_url : null;
    try {
      await salvarRetirante(obraId, null, { nome: e.nome, cpf: e.cpf, telefone: e.telefone, funcao: e.funcao, foto, equipe_id: e.id }, usuario);
      importados.push(String(e.nome));
    } catch (err) { problemas.push(`${e.nome}: ${(err as Error).message}`); }
  }
  return { importados, problemas };
}

// ── Parceiros (logos na tela de login) ───────────────────────────────────────
export async function listarParceiros(soAtivos = true): Promise<RowDataPacket[]> {
  const [r] = await pool.execute<RowDataPacket[]>(`SELECT id, nome, papel, ordem, ativo, logo_b64 IS NOT NULL AS tem_logo, UNIX_TIMESTAMP(atualizado_em) AS v FROM obra_portal_parceiros${soAtivos ? ' WHERE ativo = 1' : ''} ORDER BY ordem, id`);
  return r;
}
export async function salvarParceiro(id: number | null, d: Record<string, unknown>): Promise<number> {
  const nome = txt(d.nome, 150);
  if (!nome) throw new RegraErro('NOME', 'Informe o nome do parceiro.', 400);
  const m = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(String(d.logo ?? ''));
  if (m && m[2].length > 2_800_000) throw new RegraErro('LOGO', 'Logo muito grande (máx. 2 MB).', 413);
  const base: unknown[] = [nome, txt(d.papel, 80), Number(d.ordem) || 0, d.ativo === false || d.ativo === 0 ? 0 : 1];
  if (id) {
    await pool.execute(`UPDATE obra_portal_parceiros SET nome = ?, papel = ?, ordem = ?, ativo = ?${m ? ', logo_mime = ?, logo_b64 = ?' : ''} WHERE id = ?`, [...base, ...(m ? [m[1], m[2]] : []), id] as never[]);
    return id;
  }
  const [r] = await pool.execute<ResultSetHeader>('INSERT INTO obra_portal_parceiros (nome, papel, ordem, ativo, logo_mime, logo_b64) VALUES (?, ?, ?, ?, ?, ?)', [...base, m?.[1] ?? null, m?.[2] ?? null] as never[]);
  return r.insertId;
}
export async function excluirParceiro(id: number) { await pool.execute('DELETE FROM obra_portal_parceiros WHERE id = ?', [id]); }
export async function logoParceiro(id: number): Promise<{ mime: string; buf: Buffer } | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT logo_mime, logo_b64 FROM obra_portal_parceiros WHERE id = ? AND ativo = 1', [id]);
  if (!r.length || !r[0].logo_b64) return null;
  return { mime: String(r[0].logo_mime), buf: Buffer.from(String(r[0].logo_b64), 'base64') };
}

// ── Eventos (trilha de auditoria + mensagens) ───────────────────────────────
async function evento(c: PoolConnection | typeof pool, reqId: number, tipo: string, ator: Ator, atorId: number | null, atorNome: string | null, detalhe: string | null, ip: string | null = null) {
  await c.execute('INSERT INTO obra_requisicao_eventos (requisicao_id, tipo, ator, ator_id, ator_nome, detalhe, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [reqId, tipo, ator, atorId, atorNome ? atorNome.slice(0, 150) : null, detalhe, ip ? ip.slice(0, 64) : null]);
}
/** v3.226.1: evento avulso na trilha (ex.: PDF da autorização enviado ao retirante). */
export async function registrarEvento(reqId: number, tipo: string, ator: Ator, atorNome: string | null, detalhe: string | null) {
  await evento(pool, reqId, tipo, ator, null, atorNome, detalhe ? detalhe.slice(0, 1000) : null);
}
export async function adicionarMensagem(reqId: number, ator: Ator, atorId: number | null, atorNome: string | null, texto: string) {
  const t = txt(texto, 2000);
  if (!t) throw new RegraErro('MENSAGEM', 'Escreva a mensagem.', 400);
  await evento(pool, reqId, 'MENSAGEM', ator, atorId, atorNome, t);
}

async function emTransacao<T>(fn: (c: PoolConnection) => Promise<T>): Promise<T> {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const r = await fn(c);
    await c.commit();
    return r;
  } catch (e) {
    await c.rollback().catch(() => undefined);
    throw e;
  } finally { c.release(); }
}
async function travar(c: PoolConnection, where: string, args: unknown[]): Promise<RowDataPacket> {
  const [r] = await c.execute<RowDataPacket[]>(`SELECT * FROM obra_requisicoes WHERE ${where} FOR UPDATE`, args as never[]);
  if (!r.length) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  return r[0];
}

// ── Requisições ──────────────────────────────────────────────────────────────
export interface NovaRequisicao { loja_id: number; retirantes_ids: number[]; valor_limite?: number | null; observacao?: string | null; itens: ItemEntrada[]; obras_extras?: number[]; percentuais?: Record<string, unknown>; finalidade?: 'obra' | 'empresa' }

async function retirantesValidos(c: PoolConnection, obraId: number | number[], ids: number[]): Promise<RowDataPacket[]> {
  const u = Array.from(new Set(ids.map(Number).filter((x) => x > 0)));
  if (!u.length) throw new RegraErro('RETIRANTE', 'Escolha quem pode retirar o material (cadastre na lista da obra).', 400);
  const obras = Array.isArray(obraId) ? obraId : [obraId]; // v3.226.0: compartilhada → retirante de qualquer das obras
  const [r] = await c.execute<RowDataPacket[]>(`SELECT id, nome, cpf FROM obra_retirantes WHERE obra_id IN (${obras.map(() => '?').join(',')}) AND ativo = 1 AND id IN (${u.map(() => '?').join(',')}) ORDER BY nome`, [...obras, ...u]);
  if (r.length !== u.length) throw new RegraErro('RETIRANTE', 'Alguém escolhido não está ativo na lista desta obra.', 400);
  return r;
}

export async function criarRequisicao(obraId: number, d: NovaRequisicao, usuario: { sub: string | null; nome: string | null }): Promise<{ id: number; numero: string }> {
  const obra = await obterObra(obraId);
  if (!obra) throw new RegraErro('OBRA', 'Obra não encontrada.', 404);
  const loja = await obterLoja(d.loja_id);
  if (!loja || !loja.ativo) throw new RegraErro('LOJA', 'Escolha uma loja ativa.', 400);
  const empresa = d.finalidade === 'empresa'; // v3.227.0: uso da empresa → sem rateio, sem empreendedor
  const rateio = empresa ? [] : normalizarRateio(obraId, d.obras_extras, d.percentuais);
  for (const x of rateio) if (x.obra_id !== obraId && !(await obterObra(x.obra_id))) throw new RegraErro('OBRA', 'Uma das obras escolhidas para dividir não existe.', 400);
  return emTransacao(async (c) => {
    const rets = await retirantesValidos(c, rateio.length ? rateio.map((x) => x.obra_id) : obraId, d.retirantes_ids);
    const resumo = resumoRetirantes(rets.map((x) => String(x.nome)));
    const [s] = await c.execute<RowDataPacket[]>('SELECT COUNT(*) AS q FROM obra_requisicoes WHERE obra_id = ? FOR UPDATE', [obraId]);
    const numero = numeroRequisicao(obraId, Number(s[0].q) + 1);
    const [r] = await c.execute<ResultSetHeader>(
      `INSERT INTO obra_requisicoes (obra_id, numero, loja_id, retirantes_resumo, valor_limite, observacao, codigo_validacao, criado_por, criado_por_nome, finalidade)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [obraId, numero, loja.id, resumo, d.valor_limite ?? null, txt(d.observacao, 2000), token(), usuario.sub, usuario.nome, empresa ? 'empresa' : 'obra']);
    for (const x of rets) await c.execute('INSERT INTO obra_requisicao_retirantes (requisicao_id, retirante_id) VALUES (?, ?)', [r.insertId, x.id]);
    for (const x of rateio) await c.execute('INSERT INTO obra_requisicao_rateio (requisicao_id, obra_id, percentual) VALUES (?, ?, ?)', [r.insertId, x.obra_id, x.percentual]);
    let ordem = 0;
    for (const i of d.itens) await c.execute('INSERT INTO obra_requisicao_itens (requisicao_id, ordem, descricao, unidade, qtd_solicitada) VALUES (?, ?, ?, ?, ?)', [r.insertId, ordem++, i.descricao, i.unidade ?? 'UN', i.qtd_solicitada]);
    await evento(c, r.insertId, 'CRIADA', 'gestao', null, usuario.nome, `${empresa ? 'USO DA EMPRESA (Romatec) · ' : ''}${d.itens.length} item(ns) · loja ${loja.nome} · podem retirar: ${resumo}${rateio.length ? ` · compartilhada entre ${rateio.length} obras` : ''}`);
    if (empresa) {
      // v3.227.0: a própria Romatec é a autorizante — já nasce autorizada (com conteúdo e selo) e segue direto para a loja.
      const hash = hashConteudo({ numero, obra_id: obraId, loja_id: loja.id, retirantes: rets.map((x) => ({ nome: String(x.nome), cpf: String(x.cpf) })) as never, valor_limite: d.valor_limite ?? null, itens: d.itens as never });
      const quando = new Date(); quando.setMilliseconds(0);
      const assSha = createHash('sha256').update('').digest('hex');
      const autorizou = usuario.nome || 'Romatec Consultoria Total';
      const conf = `emitida pela gestão Romatec (${autorizou}) — uso da empresa`.slice(0, 160);
      const selo = seloAutorizacao({ hash, assinatura_sha256: assSha, cpf: '', aprovado_em: quando, confirmacao: conf });
      await c.execute(`UPDATE obra_requisicoes SET status = 'aprovada', aprovado_por_nome = ?, aprovado_por_cpf = '', aprovado_em = ?, hash_conteudo = ?,
          aprovado_confirmacao = ?, assinatura_sha256 = ?, selo_autorizacao = ? WHERE id = ?`, [autorizou, quando, hash, conf, assSha, selo, r.insertId]);
      await evento(c, r.insertId, 'AUTORIZADA', 'gestao', null, autorizou, `uso da empresa · autorizada pela Romatec · conteúdo ${hash.slice(0, 16)} · selo ${selo.slice(0, 16)}`);
    }
    return { id: r.insertId, numero };
  });
}

const COLS = `q.id, q.obra_id, q.numero, q.loja_id, q.status, q.retirantes_resumo, q.valor_limite, q.observacao,
  q.codigo_validacao, q.hash_conteudo, q.aprovado_por_id, q.aprovado_por_nome, q.aprovado_por_cpf, q.aprovado_em, q.aprovado_ip, q.recusa_motivo, q.acatado_por, q.acatado_em,
  q.loja_obs, q.nota_numero, q.nota_valor, q.nota_data, q.nota_nome, q.nota_mime, q.nota_enviada_em, q.nota_enviada_por, q.retirado_por_nome, q.retirado_por_id,
  q.conferido_em, q.conferido_por, q.conferencia_obs, q.inventario_nota_id, q.acerto_id, q.cancelado_motivo, q.criado_por_nome, q.criado_em, q.atualizado_em,
  q.aprovado_confirmacao, q.selo_autorizacao, q.aprovado_agente, q.assinatura_sha256, q.finalidade, q.nota_pela_gestao, q.retirada_confirmada_em, q.retirada_confirmada_por,
  (SELECT GROUP_CONCAT(CONCAT(ro.nome, ' (', TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM rr.percentual)), '%)') ORDER BY rr.obra_id = q.obra_id DESC, ro.nome SEPARATOR ' + ')
     FROM obra_requisicao_rateio rr JOIN romatec_obras ro ON ro.id = rr.obra_id WHERE rr.requisicao_id = q.id) AS rateio_txt`;
/** v3.226.0: fração da requisição que cabe a uma obra (1 = inteira; compartilhada = percentual/100). */
const FATOR = (obraParam = '?') => `COALESCE((SELECT rr.percentual FROM obra_requisicao_rateio rr WHERE rr.requisicao_id = q.id AND rr.obra_id = ${obraParam}) / 100,
  CASE WHEN EXISTS (SELECT 1 FROM obra_requisicao_rateio rx WHERE rx.requisicao_id = q.id) THEN 0 ELSE 1 END)`;
const DA_OBRA = (campo = 'q.obra_id') => `(${campo} = ? OR EXISTS (SELECT 1 FROM obra_requisicao_rateio ry WHERE ry.requisicao_id = q.id AND ry.obra_id = ?))`;
const normalizar = (r: RowDataPacket): RowDataPacket => { r.valor_limite = n(r.valor_limite); r.nota_valor = n(r.nota_valor); return r; };

export async function listarRequisicoes(filtro: { obra_id?: number; obras?: number[]; loja_id?: number; status?: string[]; soPrincipal?: boolean; finalidade?: 'obra' | 'empresa' } = {}): Promise<RowDataPacket[]> {
  const w: string[] = []; const a: unknown[] = []; const sel: unknown[] = [];
  let fator = '1';
  if (filtro.obra_id) {
    // v3.226.0: inclui as compartilhadas (a não ser no acerto, que é feito na obra principal)
    if (filtro.soPrincipal) { w.push('q.obra_id = ?'); a.push(filtro.obra_id); }
    else { w.push(DA_OBRA()); a.push(filtro.obra_id, filtro.obra_id); fator = FATOR(); sel.push(filtro.obra_id); }
  }
  if (filtro.obras) {
    if (!filtro.obras.length) return [];
    const ph = filtro.obras.map(() => '?').join(',');
    w.push(`(q.obra_id IN (${ph}) OR EXISTS (SELECT 1 FROM obra_requisicao_rateio ry WHERE ry.requisicao_id = q.id AND ry.obra_id IN (${ph})))`); a.push(...filtro.obras, ...filtro.obras);
  }
  if (filtro.loja_id) { w.push('q.loja_id = ?'); a.push(filtro.loja_id); }
  if (filtro.finalidade) { w.push('q.finalidade = ?'); a.push(filtro.finalidade); }
  if (filtro.status?.length) { w.push(`q.status IN (${filtro.status.map(() => '?').join(',')})`); a.push(...filtro.status); }
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT ${COLS}, ${fator} AS fator_obra, l.nome AS loja_nome, o.nome AS obra_nome,
            (SELECT COUNT(*) FROM obra_requisicao_itens i WHERE i.requisicao_id = q.id) AS qtd_itens,
            (SELECT COUNT(*) FROM obra_requisicao_eventos e WHERE e.requisicao_id = q.id AND e.tipo = 'MENSAGEM') AS qtd_mensagens
       FROM obra_requisicoes q JOIN obra_lojas l ON l.id = q.loja_id LEFT JOIN romatec_obras o ON o.id = q.obra_id
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY q.id DESC LIMIT 500`, [...sel, ...a] as never[]);
  return r.map((x) => { x.fator_obra = Number(x.fator_obra ?? 1); return normalizar(x); });
}

async function itensDe(reqId: number): Promise<RowDataPacket[]> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT * FROM obra_requisicao_itens WHERE requisicao_id = ? ORDER BY ordem, id', [reqId]);
  return r.map((i) => ({ ...i, qtd_solicitada: Number(i.qtd_solicitada), qtd_fornecida: n(i.qtd_fornecida), valor_unitario: n(i.valor_unitario), valor_total: n(i.valor_total) }) as RowDataPacket);
}

export type RequisicaoCompleta = RowDataPacket & { itens: RowDataPacket[]; retirantes: RowDataPacket[]; eventos: RowDataPacket[]; alertas: string[]; assinatura_png: string | null };
export async function obterRequisicao(where: { id?: number; codigo?: string }, opts: { eventos?: boolean; assinatura?: boolean } = {}): Promise<RequisicaoCompleta | null> {
  let w: string; let a: unknown[];
  if (where.id) { w = 'q.id = ?'; a = [where.id]; }
  else if (where.codigo && /^[a-f0-9]{64}$/.test(where.codigo)) { w = 'q.codigo_validacao = ?'; a = [where.codigo]; }
  else return null;
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT ${COLS}${opts.assinatura ? ', q.assinatura_png' : ''}, l.nome AS loja_nome, l.cnpj AS loja_cnpj, l.whatsapp AS loja_whatsapp, l.endereco AS loja_endereco,
            o.nome AS obra_nome, o.endereco AS obra_endereco, o.cidade AS obra_cidade, o.cliente AS obra_cliente
       FROM obra_requisicoes q JOIN obra_lojas l ON l.id = q.loja_id LEFT JOIN romatec_obras o ON o.id = q.obra_id WHERE ${w}`, a as never[]);
  if (!r.length) return null;
  const q = normalizar(r[0]);
  const itens = await itensDe(Number(q.id));
  const [retirantes] = await pool.execute<RowDataPacket[]>(
    `SELECT r.id, r.nome, r.cpf, r.funcao, r.telefone, (r.foto_b64 IS NOT NULL OR r.foto_url IS NOT NULL) AS tem_foto
       FROM obra_requisicao_retirantes x JOIN obra_retirantes r ON r.id = x.retirante_id WHERE x.requisicao_id = ? ORDER BY r.nome`, [q.id]);
  let eventos: RowDataPacket[] = [];
  if (opts.eventos) [eventos] = await pool.execute<RowDataPacket[]>('SELECT id, tipo, ator, ator_nome, detalhe, criado_em FROM obra_requisicao_eventos WHERE requisicao_id = ? ORDER BY id', [q.id]);
  const alertas = q.nota_valor != null ? alertasConferencia({ valor_limite: q.valor_limite as number | null, nota_valor: q.nota_valor as number | null, itens: itens as never }) : [];
  return { ...q, assinatura_png: opts.assinatura ? (q.assinatura_png as string | null) ?? null : null, itens, retirantes, eventos, alertas } as RequisicaoCompleta;
}

export async function arquivoNota(reqId: number): Promise<{ nome: string; mime: string; buf: Buffer } | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT nota_nome, nota_mime, nota_b64 FROM obra_requisicoes WHERE id = ?', [reqId]);
  if (!r.length || !r[0].nota_b64) return null;
  return { nome: String(r[0].nota_nome || 'nota'), mime: String(r[0].nota_mime || 'application/octet-stream'), buf: Buffer.from(String(r[0].nota_b64), 'base64') };
}

/** v3.226.0: selo criptográfico da autorização (confere se nada foi alterado depois). */
export function seloAutorizacao(x: { hash: string; assinatura_sha256: string; cpf: string; aprovado_em: Date; confirmacao: string | null }): string {
  const chave = process.env.MATERIAIS_SELO_KEY || process.env.JWT_SECRET || 'romatec-materiais';
  const base = [x.hash, x.assinatura_sha256, x.cpf, Math.floor(x.aprovado_em.getTime() / 1000), x.confirmacao ?? ''].join('|');
  return createHmac('sha256', chave).update(`materiais-selo|${base}`).digest('hex');
}
/** Confere o selo gravado com os dados atuais da requisição (auditoria). */
export async function conferirSelo(reqId: number): Promise<{ ok: boolean; motivo: string }> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT hash_conteudo, assinatura_png, assinatura_sha256, aprovado_por_cpf, aprovado_em, aprovado_confirmacao, selo_autorizacao FROM obra_requisicoes WHERE id = ?', [reqId]);
  const q = r[0];
  if (!q || !q.selo_autorizacao) return { ok: false, motivo: 'Sem selo (autorização anterior à v3.226 ou ainda não autorizada).' };
  const assSha = createHash('sha256').update(String(q.assinatura_png ?? '')).digest('hex');
  if (assSha !== q.assinatura_sha256) return { ok: false, motivo: 'A imagem da assinatura foi alterada.' };
  const esperado = seloAutorizacao({ hash: String(q.hash_conteudo), assinatura_sha256: assSha, cpf: String(q.aprovado_por_cpf), aprovado_em: new Date(q.aprovado_em as string), confirmacao: (q.aprovado_confirmacao as string) ?? null });
  return esperado === q.selo_autorizacao ? { ok: true, motivo: 'Selo confere: conteúdo, assinatura, CPF, data e confirmação intactos.' } : { ok: false, motivo: 'O selo não confere — algum dado foi alterado depois da autorização.' };
}

/** Empreendedor autoriza (assinatura desenhada na tela) ou recusa (motivo). */
export async function decidirEmpreendedor(p: Participante, reqId: number, acao: 'aprovar' | 'recusar', d: { assinatura_png?: string | null; motivo?: string | null; ip: string | null; agente: string | null; confirmacao?: string | null }) {
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ?', [reqId]);
    const [v] = await c.execute<RowDataPacket[]>(
      'SELECT 1 FROM obra_participante_obras WHERE participante_id = ? AND (obra_id = ? OR obra_id IN (SELECT obra_id FROM obra_requisicao_rateio WHERE requisicao_id = ?))', [p.id, q.obra_id, q.id]);
    if (!v.length) throw new RegraErro('SEM_ACESSO', 'Esta obra não está vinculada ao seu cadastro.', 403);
    const novo = exigirTransicao(acao, q.status as StatusRequisicao, 'proprietario');
    if (acao === 'aprovar') {
      const png = String(d.assinatura_png ?? '');
      if (!/^data:image\/png;base64,[A-Za-z0-9+/=]{200,}$/.test(png) || png.length > 1_500_000) throw new RegraErro('ASSINATURA', 'Assine no quadro antes de autorizar.', 400);
      const [it] = await c.execute<RowDataPacket[]>('SELECT descricao, unidade, qtd_solicitada FROM obra_requisicao_itens WHERE requisicao_id = ? ORDER BY ordem, id', [q.id]);
      const [rt] = await c.execute<RowDataPacket[]>('SELECT r.nome, r.cpf FROM obra_requisicao_retirantes x JOIN obra_retirantes r ON r.id = x.retirante_id WHERE x.requisicao_id = ?', [q.id]);
      const hash = hashConteudo({ numero: q.numero, obra_id: q.obra_id, loja_id: q.loja_id, retirantes: rt as never, valor_limite: n(q.valor_limite), itens: it as never });
      // v3.226.0: selo = HMAC-SHA256(conteúdo + assinatura + CPF + data + confirmação) com a chave do servidor.
      const quando = new Date(); quando.setMilliseconds(0);
      const assSha = createHash('sha256').update(png).digest('hex');
      const conf = (d.confirmacao ?? '').slice(0, 160) || null;
      const selo = seloAutorizacao({ hash, assinatura_sha256: assSha, cpf: p.cpf, aprovado_em: quando, confirmacao: conf });
      await c.execute(`UPDATE obra_requisicoes SET status = ?, aprovado_por_id = ?, aprovado_por_nome = ?, aprovado_por_cpf = ?, aprovado_em = ?, aprovado_ip = ?, aprovado_agente = ?,
          assinatura_png = ?, hash_conteudo = ?, recusa_motivo = NULL, aprovado_confirmacao = ?, assinatura_sha256 = ?, selo_autorizacao = ? WHERE id = ?`,
        [novo, p.id, p.nome, p.cpf, quando, d.ip, (d.agente ?? '').slice(0, 255), png, hash, conf, assSha, selo, q.id]);
      await evento(c, q.id, 'AUTORIZADA', 'proprietario', p.id, p.nome, `assinada${conf ? ' · ' + conf : ''} · conteúdo ${hash.slice(0, 16)} · selo ${selo.slice(0, 16)}`, d.ip);
    } else {
      const motivo = txt(d.motivo, 1000);
      if (!motivo) throw new RegraErro('MOTIVO', 'Diga o motivo da recusa (ex.: tirar um item, trocar a loja).', 400);
      await c.execute('UPDATE obra_requisicoes SET status = ?, recusa_motivo = ? WHERE id = ?', [novo, motivo, q.id]);
      await evento(c, q.id, 'RECUSADA', 'proprietario', p.id, p.nome, motivo, d.ip);
    }
    return Number(q.id);
  });
}

/** Vendedor libera a venda (acata a autorização). */
export async function acatarVendedor(p: Participante, reqId: number, d: { obs?: string | null; ip: string | null }) {
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ? AND loja_id = ?', [reqId, p.loja_id]);
    const novo = exigirTransicao('acatar', q.status as StatusRequisicao, 'loja');
    await c.execute('UPDATE obra_requisicoes SET status = ?, acatado_por_id = ?, acatado_por = ?, acatado_em = NOW(), loja_obs = ? WHERE id = ?', [novo, p.id, p.nome, txt(d.obs, 1000), q.id]);
    await evento(c, q.id, 'VENDA_LIBERADA', 'loja', p.id, p.nome, txt(d.obs, 1000), d.ip);
    return Number(q.id);
  });
}

/** Vendedor envia a nota/comprovante assinado por quem retirou + o que foi entregue e por quanto. */
export async function enviarNotaVendedor(p: Participante, reqId: number, d: {
  retirado_por_id: number; nota_numero: string | null; nota_valor: number; nota_data: string | null; arquivo: { nome: string; mime: string; b64: string }; itens: unknown; ip: string | null;
}) {
  if (!(d.nota_valor > 0)) throw new RegraErro('VALOR', 'Informe o valor total da nota.', 400);
  const data = d.nota_data && /^\d{4}-\d{2}-\d{2}$/.test(d.nota_data) ? d.nota_data : null;
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ? AND loja_id = ?', [reqId, p.loja_id]);
    const novo = exigirTransicao('enviar_nota', q.status as StatusRequisicao, 'loja');
    const [rr] = await c.execute<RowDataPacket[]>('SELECT r.id, r.nome FROM obra_requisicao_retirantes x JOIN obra_retirantes r ON r.id = x.retirante_id WHERE x.requisicao_id = ? AND r.id = ?', [q.id, Number(d.retirado_por_id) || 0]);
    if (!rr.length) throw new RegraErro('RETIROU', 'Marque quem retirou — só pode ser uma das pessoas autorizadas (confira a foto).', 400);
    const retirou = String(rr[0].nome);
    const [sol] = await c.execute<RowDataPacket[]>('SELECT id, descricao FROM obra_requisicao_itens WHERE requisicao_id = ? ORDER BY ordem, id', [q.id]);
    for (const f of itensFornecidos(sol as never, d.itens)) {
      await c.execute('UPDATE obra_requisicao_itens SET qtd_fornecida = ?, valor_unitario = ?, valor_total = ?, descricao_nota = ? WHERE id = ? AND requisicao_id = ?', [f.qtd_fornecida, f.valor_unitario, f.valor_total, f.descricao_nota, f.id, q.id]);
    }
    await c.execute(`UPDATE obra_requisicoes SET status = ?, nota_numero = ?, nota_valor = ?, nota_data = ?, nota_nome = ?, nota_mime = ?, nota_b64 = ?,
        nota_enviada_em = NOW(), nota_enviada_por = ?, nota_enviada_por_id = ?, retirado_por_nome = ?, retirado_por_id = ? WHERE id = ?`,
      [novo, txt(d.nota_numero, 50), Math.round(d.nota_valor * 100) / 100, data, d.arquivo.nome, d.arquivo.mime, d.arquivo.b64, p.nome, p.id, retirou, rr[0].id, q.id]);
    await evento(c, q.id, q.status === 'retirada' ? 'NOTA_REENVIADA' : 'NOTA_ENVIADA', 'loja', p.id, p.nome, `NF ${txt(d.nota_numero, 50) ?? 's/n'} · R$ ${d.nota_valor.toFixed(2)} · retirou ${retirou}`, d.ip);
    return Number(q.id);
  });
}

/** v3.230.0: a gestão (Romatec) retirou o material e registra a nota (foto ou PDF) pelo painel. */
export async function registrarNotaGestao(reqId: number, d: {
  retirado_por_id: number | null; nota_numero: string | null; nota_valor: number | null; nota_data: string | null; arquivo: { nome: string; mime: string; b64: string }; itens: unknown;
}, usuario: { sub: string | null; nome: string | null }) {
  if (d.nota_valor != null && !(d.nota_valor > 0)) throw new RegraErro('VALOR', 'Valor da nota inválido.', 400);
  const data = d.nota_data && /^\d{4}-\d{2}-\d{2}$/.test(d.nota_data) ? d.nota_data : null;
  const quem = usuario.nome || 'Romatec';
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ?', [reqId]);
    const novo = exigirTransicao('nota_gestao', q.status as StatusRequisicao, 'gestao');
    let retirou = `${quem} (Romatec)`; let retId: number | null = null;
    if (d.retirado_por_id) {
      const [rr] = await c.execute<RowDataPacket[]>('SELECT r.id, r.nome FROM obra_requisicao_retirantes x JOIN obra_retirantes r ON r.id = x.retirante_id WHERE x.requisicao_id = ? AND r.id = ?', [q.id, Number(d.retirado_por_id)]);
      if (!rr.length) throw new RegraErro('RETIROU', 'Quem retirou precisa ser uma das pessoas autorizadas nesta requisição.', 400);
      retirou = String(rr[0].nome); retId = Number(rr[0].id);
    }
    const [sol] = await c.execute<RowDataPacket[]>('SELECT id, descricao FROM obra_requisicao_itens WHERE requisicao_id = ? ORDER BY ordem, id', [q.id]);
    const forn = itensFornecidos(sol as never, d.itens);
    for (const f of forn) {
      await c.execute('UPDATE obra_requisicao_itens SET qtd_fornecida = ?, valor_unitario = ?, valor_total = ?, descricao_nota = ? WHERE id = ? AND requisicao_id = ?', [f.qtd_fornecida, f.valor_unitario, f.valor_total, f.descricao_nota, f.id, q.id]);
    }
    const somaItens = forn.reduce((s, f) => s + (f.valor_total ?? 0), 0);
    const valor = d.nota_valor ?? (somaItens > 0 ? Math.round(somaItens * 100) / 100 : null);
    await c.execute(`UPDATE obra_requisicoes SET status = ?, nota_numero = ?, nota_valor = ?, nota_data = ?, nota_nome = ?, nota_mime = ?, nota_b64 = ?,
        nota_enviada_em = NOW(), nota_enviada_por = ?, nota_enviada_por_id = NULL, retirado_por_nome = ?, retirado_por_id = ?,
        acatado_em = COALESCE(acatado_em, NOW()), acatado_por = COALESCE(acatado_por, ?), nota_pela_gestao = 1, retirada_confirmada_em = NULL, retirada_confirmada_por = NULL WHERE id = ?`,
      [novo, txt(d.nota_numero, 50), valor, data, d.arquivo.nome, d.arquivo.mime, d.arquivo.b64, `${quem} (gestão Romatec)`, retirou, retId, `${quem} (retirada pela Romatec)`, q.id]);
    await evento(c, q.id, 'NOTA_GESTAO', 'gestao', null, quem,
      `Nota ${txt(d.nota_numero, 50) ?? 's/n'} registrada pela gestão (${d.arquivo.mime === 'application/pdf' ? 'PDF' : 'foto'}) · ${valor != null ? 'R$ ' + valor.toFixed(2) : 'sem valor (nota de entrega)'} · retirou ${retirou}`);
    return Number(q.id);
  });
}

/** v3.230.0: o vendedor confirma que a mercadoria saiu da loja (nota registrada pela gestão). */
export async function confirmarRetiradaLoja(p: Participante, reqId: number, ip: string | null) {
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ? AND loja_id = ?', [reqId, p.loja_id]);
    if (q.status !== 'retirada' || !Number(q.nota_pela_gestao)) throw new RegraErro('STATUS', 'Não há retirada da Romatec aguardando sua confirmação.', 409);
    if (q.retirada_confirmada_em) throw new RegraErro('JA', 'Retirada já confirmada.', 409);
    await c.execute('UPDATE obra_requisicoes SET retirada_confirmada_em = NOW(), retirada_confirmada_por = ? WHERE id = ?', [p.nome, q.id]);
    await evento(c, q.id, 'RETIRADA_CONFIRMADA', 'loja', p.id, p.nome, `Loja confirmou que a mercadoria foi retirada (nota ${q.nota_numero ?? 's/n'} · retirou ${q.retirado_por_nome ?? '—'})`, ip);
    return Number(q.id);
  });
}

/** Ações do gestor: conferir, devolver nota, cancelar, reenviar para autorização. */
export async function acaoGestao(reqId: number, acao: Extract<Acao, 'conferir' | 'devolver_nota' | 'cancelar' | 'reenviar_aprovacao'>, usuario: string | null, obs: string | null) {
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ?', [reqId]);
    if (q.acerto_id) throw new RegraErro('ACERTADA', 'Esta nota já entrou num acerto.', 409);
    const novo = exigirTransicao(acao, q.status as StatusRequisicao, 'gestao');
    if (acao === 'conferir' && Number(q.nota_pela_gestao) && !q.retirada_confirmada_em) throw new RegraErro('LOJA', 'Aguardando a loja confirmar a retirada no portal — use 💬 para cobrar o vendedor.', 409);
    const o = txt(obs, 1000);
    if ((acao === 'cancelar' || acao === 'devolver_nota') && !o) throw new RegraErro('MOTIVO', 'Informe o motivo.', 400);
    if (acao === 'conferir') await c.execute('UPDATE obra_requisicoes SET status = ?, conferido_em = NOW(), conferido_por = ?, conferencia_obs = ? WHERE id = ?', [novo, usuario, o, q.id]);
    else if (acao === 'devolver_nota') await c.execute('UPDATE obra_requisicoes SET status = ?, conferencia_obs = ? WHERE id = ?', [novo, o, q.id]);
    else if (acao === 'cancelar') await c.execute('UPDATE obra_requisicoes SET status = ?, cancelado_motivo = ? WHERE id = ?', [novo, o, q.id]);
    else await c.execute('UPDATE obra_requisicoes SET status = ?, recusa_motivo = NULL WHERE id = ?', [novo, q.id]);
    await evento(c, q.id, acao.toUpperCase(), 'gestao', null, usuario, o);
    return Number(q.id);
  });
}

/** Troca os itens — só enquanto não foi autorizada (depois a autorização assinada valeria para outra lista). */
export async function editarItens(reqId: number, itens: ItemEntrada[], usuario: string | null) {
  return emTransacao(async (c) => {
    const q = await travar(c, 'id = ?', [reqId]);
    if (q.status !== 'aguardando_aprovacao' && q.status !== 'recusada') throw new RegraErro('TRAVADA', 'Depois de autorizada a lista não muda. Cancele e faça outra requisição.', 409);
    await c.execute('DELETE FROM obra_requisicao_itens WHERE requisicao_id = ?', [q.id]);
    let ordem = 0;
    for (const i of itens) await c.execute('INSERT INTO obra_requisicao_itens (requisicao_id, ordem, descricao, unidade, qtd_solicitada) VALUES (?, ?, ?, ?, ?)', [q.id, ordem++, i.descricao, i.unidade ?? 'UN', i.qtd_solicitada]);
    await evento(c, q.id, 'ITENS_ALTERADOS', 'gestao', null, usuario, `${itens.length} item(ns)`);
    return Number(q.id);
  });
}

// ── Acerto com a loja ────────────────────────────────────────────────────────
export async function previaAcerto(obraId: number, lojaId: number, finalidade: 'obra' | 'empresa' = 'obra') {
  // v3.228.0: uso da empresa → acerto próprio com a loja, juntando as notas de todas as obras
  const reqs = finalidade === 'empresa'
    ? await listarRequisicoes({ loja_id: lojaId, status: ['retirada', 'conferida'], finalidade: 'empresa' })
    : await listarRequisicoes({ obra_id: obraId, loja_id: lojaId, status: ['retirada', 'conferida'], soPrincipal: true, finalidade: 'obra' });
  const pend = reqs.filter((r) => r.acerto_id == null);
  return { requisicoes: pend, ...totalAcerto(pend as never) };
}

export async function criarAcerto(obraId: number, lojaId: number, d: { ids: number[]; pago_em: string | null; forma: string | null; observacao: string | null; comprovante: { nome: string; mime: string; b64: string } | null; finalidade?: 'obra' | 'empresa' }, usuario: { sub: string | null; nome: string | null }) {
  const empresa = d.finalidade === 'empresa';
  if (empresa) obraId = 0; // v3.228.0: acerto da empresa não pertence a nenhuma obra
  const ids = Array.from(new Set(d.ids.filter((x) => Number.isInteger(x) && x > 0)));
  if (!ids.length) throw new RegraErro('ACERTO', 'Selecione ao menos uma nota.', 400);
  return emTransacao(async (c) => {
    const [rs] = await c.execute<RowDataPacket[]>(
      empresa
        ? `SELECT id, status, nota_valor, acerto_id FROM obra_requisicoes WHERE loja_id = ? AND finalidade = 'empresa' AND id IN (${ids.map(() => '?').join(',')}) FOR UPDATE`
        : `SELECT id, status, nota_valor, acerto_id FROM obra_requisicoes WHERE obra_id = ? AND loja_id = ? AND finalidade = 'obra' AND id IN (${ids.map(() => '?').join(',')}) FOR UPDATE`,
      empresa ? [lojaId, ...ids] : [obraId, lojaId, ...ids]);
    if (rs.length !== ids.length) throw new RegraErro('ACERTO', empresa ? 'Alguma nota não é de uso da empresa nesta loja.' : 'Alguma nota não é desta obra/loja.', 400);
    const t = totalAcerto(rs.map((r) => ({ status: String(r.status), nota_valor: n(r.nota_valor), acerto_id: n(r.acerto_id) })));
    if (t.qtd !== ids.length) throw new RegraErro('ACERTO', 'Só entram notas enviadas pela loja e ainda sem acerto.', 409);
    if (t.pendentes_conferencia) throw new RegraErro('CONFERIR', `Confira ${t.pendentes_conferencia} nota(s) antes de fechar o acerto.`, 409);
    const [s] = empresa
      ? await c.execute<RowDataPacket[]>("SELECT COUNT(*) AS q FROM obra_material_acertos WHERE finalidade = 'empresa' FOR UPDATE")
      : await c.execute<RowDataPacket[]>("SELECT COUNT(*) AS q FROM obra_material_acertos WHERE obra_id = ? AND finalidade = 'obra' FOR UPDATE", [obraId]);
    const numero = empresa ? `AC-EMP-${String(Number(s[0].q) + 1).padStart(3, '0')}` : numeroAcerto(obraId, Number(s[0].q) + 1);
    const pago = d.pago_em && /^\d{4}-\d{2}-\d{2}$/.test(d.pago_em) ? d.pago_em : null;
    const [r] = await c.execute<ResultSetHeader>(
      `INSERT INTO obra_material_acertos (obra_id, loja_id, numero, total, qtd_notas, pago_em, forma, observacao, comprovante_nome, comprovante_mime, comprovante_b64, criado_por, criado_por_nome, finalidade)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [obraId, lojaId, numero, t.total, t.qtd, pago, txt(d.forma, 30), txt(d.observacao, 2000), d.comprovante?.nome ?? null, d.comprovante?.mime ?? null, d.comprovante?.b64 ?? null, usuario.sub, usuario.nome, empresa ? 'empresa' : 'obra']);
    await c.execute(`UPDATE obra_requisicoes SET acerto_id = ? WHERE id IN (${ids.map(() => '?').join(',')})`, [r.insertId, ...ids]);
    for (const id of ids) await evento(c, id, 'ACERTO', 'gestao', null, usuario.nome, `${numero} · ${pago ? 'pago em ' + pago : 'pagamento em aberto'}`);
    return { id: r.insertId, numero, total: t.total, qtd: t.qtd };
  });
}

export async function marcarAcertoPago(id: number, d: { pago_em: string; forma: string | null; comprovante: { nome: string; mime: string; b64: string } | null }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.pago_em)) throw new RegraErro('DATA', 'Informe a data do pagamento.', 400);
  const sets = ['pago_em = ?', 'forma = COALESCE(?, forma)']; const a: unknown[] = [d.pago_em, txt(d.forma, 30)];
  if (d.comprovante) { sets.push('comprovante_nome = ?', 'comprovante_mime = ?', 'comprovante_b64 = ?'); a.push(d.comprovante.nome, d.comprovante.mime, d.comprovante.b64); }
  const [r] = await pool.execute<ResultSetHeader>(`UPDATE obra_material_acertos SET ${sets.join(', ')} WHERE id = ?`, [...a, id] as never[]);
  if (!r.affectedRows) throw new RegraErro('ACERTO', 'Acerto não encontrado.', 404);
}

export async function listarAcertos(filtro: { obra_id?: number; obras?: number[]; loja_id?: number; finalidade?: 'obra' | 'empresa' } = {}) {
  const w: string[] = []; const a: unknown[] = [];
  w.push('a.finalidade = ?'); a.push(filtro.finalidade ?? 'obra'); // v3.228.0
  if (filtro.obra_id) { w.push('a.obra_id = ?'); a.push(filtro.obra_id); }
  if (filtro.obras) { if (!filtro.obras.length) return []; w.push(`a.obra_id IN (${filtro.obras.map(() => '?').join(',')})`); a.push(...filtro.obras); }
  if (filtro.loja_id) { w.push('a.loja_id = ?'); a.push(filtro.loja_id); }
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT a.id, a.obra_id, a.loja_id, a.finalidade, a.numero, a.total, a.qtd_notas, a.pago_em, a.forma, a.observacao, a.comprovante_nome, a.criado_por_nome, a.criado_em,
            l.nome AS loja_nome, o.nome AS obra_nome
       FROM obra_material_acertos a JOIN obra_lojas l ON l.id = a.loja_id LEFT JOIN romatec_obras o ON o.id = a.obra_id
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.id DESC`, a as never[]);
  return r.map((x) => ({ ...x, total: Number(x.total) }));
}

export async function comprovanteAcerto(id: number): Promise<{ nome: string; mime: string; buf: Buffer; obra_id: number; loja_id: number } | null> {
  const [r] = await pool.execute<RowDataPacket[]>('SELECT obra_id, loja_id, comprovante_nome, comprovante_mime, comprovante_b64 FROM obra_material_acertos WHERE id = ?', [id]);
  if (!r.length || !r[0].comprovante_b64) return null;
  return { nome: String(r[0].comprovante_nome || 'comprovante'), mime: String(r[0].comprovante_mime), buf: Buffer.from(String(r[0].comprovante_b64), 'base64'), obra_id: Number(r[0].obra_id), loja_id: Number(r[0].loja_id) };
}

/** Ponte com o Inventário de Obra: a nota conferida vira entrada de material (itens com qtd entregue). */
export async function lancarNoInventario(reqId: number, usuario: string | null): Promise<{ nota_id: number; itens: number }> {
  const q = await obterRequisicao({ id: reqId });
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  if (q.status !== 'conferida') throw new RegraErro('CONFERIR', 'Confira a nota antes de lançar no inventário.', 409);
  if (q.finalidade === 'empresa') throw new RegraErro('EMPRESA', 'Requisição de uso da empresa não entra no inventário da obra.', 409);
  if (q.inventario_nota_id) throw new RegraErro('JA_LANCADA', 'Esta nota já está no inventário.', 409);
  const arq = await arquivoNota(reqId);
  if (!arq) throw new RegraErro('SEM_NOTA', 'A loja ainda não enviou a nota.', 409);
  const inv = await import('../inventario/inventarioObraRepo');
  const notaId = await inv.criarNota(Number(q.obra_id), {
    arquivo_nome: arq.nome, arquivo_mime: arq.mime, arquivo_b64: arq.buf.toString('base64'),
    arquivo_tipo: arq.mime === 'application/pdf' ? 'pdf_danfe' : 'imagem', colaborador_id: usuario,
  });
  await inv.marcarNotaProcessada(notaId, {
    numero_nota: (q.nota_numero as string) ?? null, fornecedor_nome: String(q.loja_nome), fornecedor_cnpj: (q.loja_cnpj as string) ?? null,
    data_emissao: q.nota_data ? new Date(q.nota_data as string).toISOString().slice(0, 10) : null, valor_total: q.nota_valor as number | null, status: 'processado', confianca: 1,
  });
  const itens = q.itens.filter((i) => Number(i.qtd_fornecida ?? 0) > 0).map((i) => ({
    nota_id: notaId, descricao: String(i.descricao), unidade_medida: String(i.unidade), quantidade_comprada: Number(i.qtd_fornecida),
    valor_unitario: n(i.valor_unitario), valor_total: n(i.valor_total), origem: 'nota_fiscal' as const, observacoes: `Requisição ${q.numero}`,
  }));
  if (itens.length) await inv.criarItens(Number(q.obra_id), itens, usuario);
  await pool.execute('UPDATE obra_requisicoes SET inventario_nota_id = ? WHERE id = ?', [notaId, reqId]);
  await evento(pool, reqId, 'INVENTARIO', 'gestao', null, usuario, `nota ${notaId} · ${itens.length} item(ns)`);
  return { nota_id: notaId, itens: itens.length };
}

/** Resumo por obra: quantas em cada etapa, quanto já saiu e quanto falta acertar. */
export async function resumoObra(obraId: number) {
  // v3.226.0: compartilhadas entram com o percentual desta obra
  const [r] = await pool.execute<RowDataPacket[]>(`SELECT q.status, COUNT(*) AS q, COALESCE(SUM(q.nota_valor * ${FATOR()}),0) AS v FROM obra_requisicoes q WHERE q.finalidade = 'obra' AND ${DA_OBRA()} GROUP BY q.status`, [obraId, obraId, obraId]);
  const por: Record<string, { q: number; v: number }> = {};
  let gasto = 0;
  for (const x of r) { por[String(x.status)] = { q: Number(x.q), v: Number(x.v) }; if (x.status === 'retirada' || x.status === 'conferida') gasto += Number(x.v); }
  const [ab] = await pool.execute<RowDataPacket[]>(`SELECT COALESCE(SUM(q.nota_valor * ${FATOR()}),0) AS v FROM obra_requisicoes q WHERE q.finalidade = 'obra' AND ${DA_OBRA()} AND q.status IN ('retirada','conferida') AND q.acerto_id IS NULL`, [obraId, obraId, obraId]);
  const [pg] = await pool.execute<RowDataPacket[]>(`SELECT COALESCE(SUM(q.nota_valor * ${FATOR()}),0) AS v FROM obra_requisicoes q
     WHERE q.finalidade = 'obra' AND ${DA_OBRA()} AND q.acerto_id IN (SELECT id FROM obra_material_acertos WHERE pago_em IS NOT NULL)`, [obraId, obraId, obraId]);
  return { por_status: por, gasto: Math.round(gasto * 100) / 100, a_acertar: Math.round(Number(ab[0].v) * 100) / 100, pago: Math.round(Number(pg[0].v) * 100) / 100 };
}

/** Dados do relatório de quantitativo e investimento real (por obra; opcional uma loja). */
export async function dadosQuantitativo(obraId: number, lojaId?: number) {
  const obra = await obterObra(obraId);
  if (!obra) throw new RegraErro('OBRA', 'Obra não encontrada.', 404);
  const reqs = await listarRequisicoes({ obra_id: obraId, loja_id: lojaId, status: ['retirada', 'conferida'], finalidade: 'obra' });
  const completas = (await Promise.all(reqs.map((r) => obterRequisicao({ id: Number(r.id) })))).filter(Boolean) as RequisicaoCompleta[];
  // v3.226.0: compartilhada → quantidade e valor proporcionais ao percentual desta obra; descrição exata da nota
  const fator = new Map(reqs.map((r) => [Number(r.id), Number(r.fator_obra ?? 1)]));
  const r3 = (v: number) => Math.round(v * 1000) / 1000; const r2 = (v: number) => Math.round(v * 100) / 100;
  const linhas = completas.flatMap((q) => { const f = fator.get(Number(q.id)) ?? 1; return q.itens.map((i) => ({
    requisicao: String(q.numero), loja: String(q.loja_nome), retirado_por: String(q.retirado_por_nome ?? ''), autorizado_por: String(q.aprovado_por_nome ?? ''),
    data: q.nota_enviada_em ? new Date(q.nota_enviada_em as string).toISOString() : null,
    descricao: String(i.descricao_nota || i.descricao), unidade: String(i.unidade), qtd_solicitada: r3(Number(i.qtd_solicitada) * f), qtd_fornecida: r3(Number(i.qtd_fornecida ?? 0) * f),
    valor_total: i.valor_total == null ? null : r2(Number(i.valor_total) * f), compartilhada: f < 1 ? `${r2(f * 100)}%` : null,
  })); });
  const notas = completas.map((q) => ({
    numero: String(q.numero), loja: String(q.loja_nome), nota: (q.nota_numero as string) ?? null, valor: r2(Number(q.nota_valor ?? 0) * (fator.get(Number(q.id)) ?? 1)),
    valor_nota_inteira: Number(q.nota_valor ?? 0), compartilhada: q.rateio_txt ?? null, data: q.nota_data, retirado_por: q.retirado_por_nome,
    autorizado_por: q.aprovado_por_nome, autorizado_em: q.aprovado_em, vendedor: q.nota_enviada_por, status: q.status, acerto: q.acerto_id,
  }));
  const acertos = await listarAcertos({ obra_id: obraId, loja_id: lojaId });
  return { obra, loja_id: lojaId ?? null, ...quantitativo(linhas), notas, acertos, linhas };
}
