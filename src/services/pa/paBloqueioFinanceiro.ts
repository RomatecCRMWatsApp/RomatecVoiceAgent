// v3.205.0 — Lote BLOQUEADO sai do financeiro (associado desistiu / bloqueado com o dinheiro estornado).
// Ao bloquear: cancela os boletos em aberto no Asaas (PENDENTE/VENCIDO), cancela as parcelas e a taxa
// dos marcos que ainda não foram pagas (guardando o status anterior) e o associado some do Extrato,
// da lista de devedores e das cobranças. Ao desbloquear: as parcelas voltam como estavam (os boletos
// cancelados NÃO voltam — gere de novo no Financeiro).
import { pool, rows, one, exec, num, registrarEvento } from './paDb';

export interface ResultadoBloqueioFinanceiro {
  associado: { id: number; nome: string } | null;
  boletos_cancelados: number; parcelas_canceladas: number; parcelas_restauradas: number;
  erros: string[];
}

/** Associado ligado ao lote de produção ("17" ou "LT-17"). */
async function associadoDoLote(projetoId: number, lote: string): Promise<{ id: number; nome: string } | null> {
  const l = String(lote).replace(/^LT-/i, '');
  const a = await one(pool, 'SELECT id, nome FROM pa_associados WHERE projeto_id = ? AND ativo = 1 AND (parcela = ? OR parcela = ?) LIMIT 1', [projetoId, l, l.replace(/^0+(?=\d)/, '')]);
  return a ? { id: num(a.id), nome: String(a.nome) } : null;
}

export async function aplicarBloqueioFinanceiro(projetoId: number, lote: string, bloquear: boolean, usuario: string | null): Promise<ResultadoBloqueioFinanceiro> {
  const out: ResultadoBloqueioFinanceiro = { associado: null, boletos_cancelados: 0, parcelas_canceladas: 0, parcelas_restauradas: 0, erros: [] };
  const a = await associadoDoLote(projetoId, lote);
  out.associado = a;
  if (!a) return out;
  if (bloquear) {
    // 1) boletos em aberto → cancela no Asaas e aqui
    const bols = await rows(pool, "SELECT id FROM pa_boletos WHERE associado_id = ? AND status IN ('PENDENTE','VENCIDO')", [a.id]);
    if (bols.length) {
      const { cancelarBoleto } = await import('./paBoletos');
      for (const b of bols) {
        try { await cancelarBoleto(num(b.id), usuario); out.boletos_cancelados++; }
        catch (e) { out.erros.push(`boleto ${num(b.id)}: ${(e as Error).message.slice(0, 150)}`); }
      }
    }
    // 2) parcelas/marcos não pagos → CANCELADO (guarda o status anterior para desfazer)
    const r = await exec(pool, `UPDATE pa_lancamentos SET status_antes_bloqueio = status, status = 'CANCELADO'
      WHERE associado_id = ? AND status NOT IN ('PAGO','CANCELADO')`, [a.id]);
    out.parcelas_canceladas = num((r as { affectedRows?: number }).affectedRows ?? 0);
  } else {
    const r = await exec(pool, `UPDATE pa_lancamentos SET status = status_antes_bloqueio, status_antes_bloqueio = NULL
      WHERE associado_id = ? AND status = 'CANCELADO' AND status_antes_bloqueio IS NOT NULL`, [a.id]);
    out.parcelas_restauradas = num((r as { affectedRows?: number }).affectedRows ?? 0);
  }
  if (out.boletos_cancelados || out.parcelas_canceladas || out.parcelas_restauradas || out.erros.length) {
    await registrarEvento(pool, { projeto_id: projetoId, associado_id: a.id, usuario, tipo: bloquear ? 'FINANCEIRO_BLOQUEIO' : 'FINANCEIRO_DESBLOQUEIO',
      dados: { lote, boletos_cancelados: out.boletos_cancelados, parcelas_canceladas: out.parcelas_canceladas, parcelas_restauradas: out.parcelas_restauradas, erros: out.erros } });
  }
  return out;
}

/** Ids dos associados com lote bloqueado (saem do Extrato / devedores). */
export async function associadosBloqueados(projetoId: number): Promise<Set<number>> {
  const r = await rows(pool, `SELECT a.id FROM pa_associados a JOIN pa_lotes_producao p ON p.projeto_id = a.projeto_id
      AND (p.codigo = CONCAT('LT-', a.parcela) OR p.codigo = CONCAT('LT-', LPAD(a.parcela, 2, '0')))
    WHERE a.projeto_id = ? AND p.bloqueado = 1`, [projetoId]).catch(() => []);
  return new Set(r.map((x) => num(x.id)));
}

/** v3.217.0: quem está FORA dos serviços da Romatec (lote bloqueado) — a tela marca em preto em todas as abas. */
export async function foraDosServicos(projetoId: number): Promise<Array<{ lote: string; associado_id: number | null; nome: string | null; numero: string | null; motivo: string | null }>> {
  const r = await rows(pool, `SELECT p.codigo, p.bloqueio_motivo, a.id, a.nome, a.numero FROM pa_lotes_producao p
      LEFT JOIN pa_associados a ON a.projeto_id = p.projeto_id AND (p.codigo = CONCAT('LT-', a.parcela) OR p.codigo = CONCAT('LT-', LPAD(a.parcela, 2, '0')))
    WHERE p.projeto_id = ? AND p.bloqueado = 1 ORDER BY p.codigo`, [projetoId]).catch(() => []);
  return r.map((x) => ({ lote: String(x.codigo).replace(/^LT-/i, ''), associado_id: x.id == null ? null : num(x.id), nome: (x.nome as string) ?? null, numero: (x.numero as string) ?? null, motivo: (x.bloqueio_motivo as string) ?? null }));
}

/** Boot: aplica a regra aos lotes que já estavam bloqueados antes da v3.205.0 (idempotente). */
export async function aplicarBloqueiosExistentes(): Promise<number> {
  const bl = await rows(pool, 'SELECT projeto_id, codigo FROM pa_lotes_producao WHERE bloqueado = 1').catch(() => []);
  let n = 0;
  for (const b of bl) {
    try {
      const r = await aplicarBloqueioFinanceiro(num(b.projeto_id), String(b.codigo), true, 'sistema');
      if (r.boletos_cancelados || r.parcelas_canceladas) { n++; console.log(`[pa-bloqueio] ${b.codigo}: ${r.boletos_cancelados} boleto(s) e ${r.parcelas_canceladas} parcela(s) cancelados${r.erros.length ? ' · erros: ' + r.erros.join('; ') : ''}`); }
    } catch (e) { console.warn(`[pa-bloqueio] ${b.codigo}:`, (e as Error).message); }
  }
  return n;
}
