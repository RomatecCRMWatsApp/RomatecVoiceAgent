// v3.229.0 — Toda requisição que espera o empreendedor vai no WhatsApp dele (além do aviso no app).
// Se ele ainda não ativou o app/avisos, a mensagem leva o passo a passo para instalar e ativar.
// Enquanto não autorizar, o sistema relembra no WhatsApp (horário comercial, até 3 lembretes) e grava na trilha.
import pool from '../../database/connection';
import type { RowDataPacket } from 'mysql2/promise';
import * as repo from './materiaisObraRepo';
import * as av from './materiaisAvisos';

export const LEMBRETE_INTERVALO_H = 4;
export const LEMBRETES_MAX = 3;

async function temAvisoNoApp(participanteId: number): Promise<boolean> {
  try {
    const [r] = await pool.execute<RowDataPacket[]>('SELECT COUNT(*) AS q FROM obra_push_inscricoes WHERE participante_id = ?', [participanteId]);
    return Number(r[0]?.q ?? 0) > 0;
  } catch { return false; }
}

/** Avisa (WhatsApp + app) todos os empreendedores das obras da requisição e registra o resultado na trilha. */
export async function avisarEmpreendedoresDaRequisicao(reqId: number, lembrete = 0): Promise<av.Envio[]> {
  const q = await repo.obterRequisicao({ id: reqId });
  if (!q || q.status !== 'aguardando_aprovacao' || q.finalidade === 'empresa') return [];
  const obras = await repo.obrasDaRequisicao(Number(q.id), Number(q.obra_id));
  const todos = (await Promise.all(obras.map((o) => repo.empreendedoresDaObra(o)))).flat();
  const emps = todos.filter((p, i) => todos.findIndex((x) => x.id === p.id) === i);
  const linhas: string[] = [];
  const envios = await Promise.all(emps.map(async (p) => {
    const semApp = !(await temAvisoNoApp(p.id));
    const e = await av.avisar(p, av.textoPedirAutorizacao(p, q as never, { semApp, lembrete }), {
      titulo: lembrete ? `⏰ Lembrete: ${q.numero} aguarda sua autorização` : '📝 Nova requisição para aprovar',
      corpo: `${q.numero} · ${q.obra_nome ?? ''} — toque para aprovar e assinar.`, tag: 'req-' + q.id,
    });
    linhas.push(`${p.nome}: WhatsApp ${e.ok ? 'enviado ✅' : `NÃO enviado (${e.erro ?? 'falha'})`}${semApp ? ' · ainda sem o app/avisos ativados (foi o passo a passo)' : ' · aviso no app ✅'}`);
    return e;
  }));
  if (!lembrete) {
    // v3.229.0: a solicitação vai para todos — gestão e vendedor(es) da loja sabem do pedido; a loja só libera depois da assinatura
    const nomes = emps.map((p) => p.nome).join(', ');
    const vs = await repo.vendedoresDaLoja(Number(q.loja_id));
    const ev = await Promise.all(vs.map((v) => av.avisar(v, av.textoPreAvisoLoja(v, q as never, nomes), { titulo: `🕓 ${q.numero}: aguardando autorização`, corpo: `${q.obra_nome ?? ''} — separe o material; libere só após a assinatura.`, tag: 'req-' + q.id })));
    vs.forEach((v, i) => linhas.push(`${v.nome} (loja): WhatsApp ${ev[i].ok ? 'enviado ✅' : `NÃO enviado (${ev[i].erro ?? 'falha'})`} — pré-aviso, aguardando assinatura`));
    await av.avisarGestor(av.textoGestor(q as never, `📝 Requisição enviada para autorização de ${nomes || '— ninguém (sem empreendedor ativo!)'}.\n${linhas.join('\n')}`), `📝 ${q.numero}: aguardando autorização`, `${q.obra_nome ?? ''} · ${q.loja_nome}`);
  }
  await repo.registrarEvento(Number(q.id), lembrete ? 'LEMBRETE_AUTORIZACAO' : 'AVISO_AUTORIZACAO', 'gestao', 'Sistema',
    emps.length ? `${lembrete ? `Lembrete ${lembrete}/${LEMBRETES_MAX} · ` : ''}${linhas.join(' | ')}` : 'Nenhum empreendedor com acesso liberado nesta obra — cadastre em 🔑 Acessos.');
  return envios;
}

/** Horário em que é razoável mandar lembrete (07h–20h, Açailândia/MA = UTC-3). */
export function horarioComercial(agora = new Date()): boolean {
  const h = (agora.getUTCHours() + 21) % 24;
  return h >= 7 && h < 20;
}

/** Requisições aguardando o empreendedor há mais de LEMBRETE_INTERVALO_H desde o último aviso. */
export async function lembrarPendentes(agora = new Date()): Promise<number> {
  if (!horarioComercial(agora)) return 0;
  const [r] = await pool.execute<RowDataPacket[]>(
    `SELECT q.id,
            (SELECT COUNT(*) FROM obra_requisicao_eventos e WHERE e.requisicao_id = q.id AND e.tipo = 'LEMBRETE_AUTORIZACAO') AS lembretes,
            GREATEST(q.criado_em, COALESCE((SELECT MAX(e.criado_em) FROM obra_requisicao_eventos e
              WHERE e.requisicao_id = q.id AND e.tipo IN ('AVISO_AUTORIZACAO','LEMBRETE_AUTORIZACAO','REENVIAR_APROVACAO')), q.criado_em)) AS ultimo
       FROM obra_requisicoes q
      WHERE q.status = 'aguardando_aprovacao' AND q.finalidade = 'obra'`);
  let n = 0;
  for (const x of r) {
    const feitos = Number(x.lembretes);
    if (feitos >= LEMBRETES_MAX) continue;
    if (agora.getTime() - new Date(x.ultimo as string).getTime() < LEMBRETE_INTERVALO_H * 3_600_000) continue;
    try { await avisarEmpreendedoresDaRequisicao(Number(x.id), feitos + 1); n++; }
    catch (e) { console.warn('[materiais-lembrete] requisição', x.id, (e as Error).message); }
  }
  return n;
}

let ligado = false;
/** Ticker de 15 em 15 minutos. */
export function iniciarLembretesAutorizacao(): void {
  if (ligado) return; ligado = true;
  const tick = async () => {
    try { const n = await lembrarPendentes(); if (n) console.log(`[materiais-lembrete] ${n} lembrete(s) de autorização enviados`); }
    catch (e) { console.warn('[materiais-lembrete] erro:', (e as Error).message); }
  };
  setInterval(() => { void tick(); }, 15 * 60_000).unref();
  console.log('[materiais-lembrete] ticker iniciado (a cada 15 min, 07h–20h)');
}
