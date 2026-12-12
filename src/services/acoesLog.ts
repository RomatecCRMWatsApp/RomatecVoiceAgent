// v3.232.0 — grava cada tool executada em zayra_acoes (fire-and-forget; nunca segura nem derruba a tool).
import pool from '../database/connection';

const LIMITE = 1500;
const curto = (v: unknown): string | null => {
  if (v === undefined) return null;
  try { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > LIMITE ? `${s.slice(0, LIMITE)}…` : s; }
  catch { return null; }
};

export function registrarAcao(a: {
  tool: string; caller: { role: string; nome: string } | null; sessionId?: string | null;
  argumentos: unknown; sucesso: boolean; resultado: unknown; erro?: string; duracaoMs: number;
}): void {
  pool.execute(
    `INSERT INTO zayra_acoes (tool_name, caller_nome, caller_role, session_id, argumentos, sucesso, resumo, duracao_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [a.tool.slice(0, 64), a.caller?.nome?.slice(0, 120) ?? null, a.caller?.role?.slice(0, 40) ?? null, a.sessionId?.slice(0, 80) ?? null,
      curto(a.argumentos), a.sucesso ? 1 : 0, a.sucesso ? curto(a.resultado) : curto(a.erro), Math.round(a.duracaoMs)],
  ).catch((err: unknown) => console.error('[acoes] INSERT falhou (ignorado):', (err as Error)?.message));
}

export async function ultimasAcoes(limite = 30): Promise<unknown[]> {
  const n = Math.max(1, Math.min(100, Math.floor(limite)));
  const [rows] = await pool.query(`SELECT tool_name, caller_nome, sucesso, resumo, duracao_ms, criado_em FROM zayra_acoes ORDER BY id DESC LIMIT ${n}`);
  return rows as unknown[];
}
