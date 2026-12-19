// src/routes/agenteMuse.ts
// v3.237.0 — Entrada da Muse (agente do Instagram/escritório) no controle de materiais da obra.
// Prefixo /api/agentes/muse. Autentica por Bearer MUSE_API_TOKEN (timingSafeEqual), não pelo cookie zayra_auth.
//
// Escopo fechado de propósito: a Muse só consulta obras, lojas e retirantes e CRIA requisição "da obra".
// A requisição nasce "aguardando aprovação" e segue o fluxo normal: o empreendedor da obra autoriza pelo
// WhatsApp/app antes de a loja liberar. A Muse NÃO cancela, não confere nota, não faz acerto e não cria
// requisição "uso da empresa" (essa já nasce autorizada e vai direto à loja).
import { Router, type Request, type Response, type NextFunction } from 'express';
import { timingSafeEqual } from 'crypto';
import * as repo from '../services/materiais/materiaisObraRepo';
import { validarItens, lerNumero, RegraErro } from '../services/materiais/materiaisRegras';
import { avisarEmpreendedoresDaRequisicao } from '../services/materiais/materiaisAvisoAutorizacao';

const AGENTE = { sub: null, nome: 'Muse (agente) a pedido de José Romário' };

/** Confere o Bearer contra MUSE_API_TOKEN. Sem a variável configurada, a entrada fica desligada (503). */
export function requireMuseToken(req: Request, res: Response, next: NextFunction): void {
  const esperado = (process.env.MUSE_API_TOKEN || '').trim();
  if (esperado.length < 24) {
    res.status(503).json({ error: 'Entrada da Muse desligada: configure MUSE_API_TOKEN (mínimo 24 caracteres) no ZAYRA.' });
    return;
  }
  const h = String(req.headers.authorization || '');
  const enviado = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  const a = Buffer.from(enviado);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Token da Muse inválido.' });
    return;
  }
  next();
}

const id = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new RegraErro('ID', 'Identificador inválido.', 400);
  return n;
};

function h(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      res.json(await fn(req));
    } catch (e) {
      if (e instanceof RegraErro) { res.status(e.status).json({ error: e.message, codigo: e.codigo }); return; }
      console.error('[agente-muse]', e);
      if (!res.headersSent) res.status(500).json({ error: 'Erro no servidor — tente de novo.' });
    }
  };
}

const router = Router();
router.use(requireMuseToken);

/** Obras em andamento (id, nome, cliente). */
router.get('/obras', h(async () => {
  const obras = await repo.listarObras();
  return { obras: obras.filter((o) => o.status !== 'concluida').map((o) => ({ id: o.id, nome: o.nome, cliente: o.cliente, status: o.status })) };
}));

/** Lojas ativas (sem WhatsApp/CNPJ: a Muse só precisa do id e do nome). */
router.get('/lojas', h(async () => {
  const lojas = await repo.listarLojas();
  return { lojas: lojas.filter((l) => Boolean(l.ativo)).map((l) => ({ id: l.id, nome: l.nome, vendedores: Number(l.vendedores ?? 0) })) };
}));

/** Quem pode retirar material na obra (só id e nome; CPF e foto ficam fora). */
router.get('/obras/:obraId/retirantes', h(async (req) => {
  const rets = await repo.listarRetirantes(id(req.params.obraId), true);
  return { retirantes: rets.map((r) => ({ id: r.id, nome: r.nome })) };
}));

/** Requisições da obra (para a Muse acompanhar o status das que pediu). */
router.get('/requisicoes', h(async (req) => {
  const obra = req.query.obra_id ? id(req.query.obra_id) : undefined;
  const lista = await repo.listarRequisicoes({ obra_id: obra });
  return {
    requisicoes: lista.slice(0, 50).map((q) => ({
      id: q.id, numero: q.numero, obra_id: q.obra_id, status: q.status, loja_id: q.loja_id,
      criado_por: q.criado_por_nome, criado_em: q.criado_em, aprovado_por: q.aprovado_por_nome ?? null, recusa_motivo: q.recusa_motivo ?? null,
    })),
  };
}));

router.get('/requisicoes/:id', h(async (req) => {
  const q = await repo.obterRequisicao({ id: id(req.params.id) }, { eventos: true });
  if (!q) throw new RegraErro('NAO_ENCONTRADA', 'Requisição não encontrada.', 404);
  const r = q as unknown as Record<string, unknown>;
  return {
    requisicao: {
      id: r.id, numero: r.numero, status: r.status, obra_id: r.obra_id, loja_id: r.loja_id, observacao: r.observacao,
      retirantes: r.retirantes_resumo, aprovado_por: r.aprovado_por_nome ?? null, aprovado_em: r.aprovado_em ?? null,
      recusa_motivo: r.recusa_motivo ?? null, itens: r.itens ?? [], eventos: r.eventos ?? [],
    },
  };
}));

/**
 * Cria a requisição da obra. Corpo:
 * { loja_id, retirantes_ids: [..], itens: [{ descricao, unidade, qtd_solicitada }], observacao?, valor_limite? }
 * Os itens vêm da leitura que a Muse faz das imagens enviadas pelo José.
 */
router.post('/obras/:obraId/requisicoes', h(async (req) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (b.finalidade === 'empresa') {
    throw new RegraErro('FINALIDADE', 'A Muse só cria requisição da obra (com aprovação do empreendedor). Uso da empresa é pela tela da gestão.', 400);
  }
  const obs = [String(b.observacao ?? '').trim(), 'Pedido registrado pela Muse a partir das imagens enviadas pelo José.'].filter(Boolean).join(' — ');
  const r = await repo.criarRequisicao(id(req.params.obraId), {
    loja_id: id(b.loja_id),
    retirantes_ids: Array.isArray(b.retirantes_ids) ? (b.retirantes_ids as number[]) : [],
    valor_limite: lerNumero(b.valor_limite),
    observacao: obs,
    itens: validarItens(b.itens),
    obras_extras: [],
    finalidade: 'obra',
  }, AGENTE);
  const envios = await avisarEmpreendedoresDaRequisicao(r.id);
  return { ...r, status: 'aguardando_aprovacao', avisados: envios.filter((e) => e.ok).length, sem_empreendedor: envios.length === 0 };
}));

export default router;
