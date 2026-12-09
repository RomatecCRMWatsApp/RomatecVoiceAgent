// v3.219.0 — Avisos de WhatsApp do controle de materiais (gestor ↔ empreendedor ↔ loja).
// Nunca derrubam o fluxo: falha de envio vira aviso no log e volta na resposta ("avisados").
import { getBaseUrl } from '../reciboPdf';
import { fmtBRL, nomeProprio } from './materiaisRegras';
import type { Participante } from './materiaisObraRepo';

export const linkPortal = (caminho = '') => `${getBaseUrl()}/materiais${caminho}`;
const primeiro = (nome: string) => nomeProprio(nome).split(/\s+/)[0] ?? '';
const ASS = '\n\n_Romatec Consultoria Total · Gestão de Obra_';

export type Envio = { para: string; ok: boolean; erro?: string };

export async function enviar(fone: string | null | undefined, texto: string): Promise<Envio> {
  const para = String(fone ?? '');
  if (para.replace(/\D/g, '').length < 10) return { para, ok: false, erro: 'sem WhatsApp' };
  try {
    const { sendReply } = await import('../../integrations/whatsapp');
    await sendReply(para, texto);
    return { para, ok: true };
  } catch (e) {
    console.warn('[materiais-avisos] falha no envio:', (e as Error).message);
    return { para, ok: false, erro: (e as Error).message };
  }
}

/** v3.225.0: WhatsApp + aviso no celular (push com som) para um participante do portal. */
export async function avisar(p: { id: number; whatsapp: string | null }, texto: string, push: { titulo: string; corpo: string; tag?: string }): Promise<Envio> {
  const [e] = await Promise.all([
    enviar(p.whatsapp, texto),
    import('./materiaisPush').then((m) => m.pushPara(p.id, { ...push, url: '/materiais' })).catch((er) => { console.warn('[materiais-avisos] push:', (er as Error).message); return 0; }),
  ]);
  return e;
}

/** v3.226.1: manda um PDF no WhatsApp (com um texto antes). Nunca lança erro. */
export async function enviarPdf(fone: string | null | undefined, texto: string, pdfB64: string, nomeArquivo: string): Promise<Envio> {
  const para = String(fone ?? '');
  if (para.replace(/\D/g, '').length < 10) return { para, ok: false, erro: 'sem WhatsApp' };
  try {
    const wa = await import('../../integrations/whatsapp');
    await wa.sendReply(para, texto);
    await wa.sendDocument(para, pdfB64, nomeArquivo, 'pdf');
    return { para, ok: true };
  } catch (e) {
    console.warn('[materiais-avisos] falha no envio do PDF:', (e as Error).message);
    return { para, ok: false, erro: (e as Error).message };
  }
}
export function textoRetirante(nome: string, r: { numero: string; obra_nome: string | null; loja_nome: string; rateio_txt?: string | null; valor_limite: number | null; itens: Array<{ descricao: string; unidade: string; qtd_solicitada: number }> }, autorizou: string): string {
  const itens = r.itens.slice(0, 15).map((i) => `• ${i.descricao} — ${Number(i.qtd_solicitada).toLocaleString('pt-BR')} ${i.unidade}`).join('\n');
  return `✅ ${primeiro(nome)}, você está *autorizado(a)* a retirar material.\n\n📄 *${r.numero}* — autorizada e assinada por ${autorizou}\n🏗️ ${r.rateio_txt || r.obra_nome || 'Obra'}\n🏪 *${r.loja_nome}*` +
    `${r.valor_limite != null ? `\n💰 Limite: R$ ${fmtBRL(r.valor_limite)}` : ''}\n\n${itens}${r.itens.length > 15 ? `\n… e mais ${r.itens.length - 15} item(ns)` : ''}\n\n` +
    `👉 Apresente o *PDF abaixo* e um *documento com foto* na loja. Só retire os itens listados. Na retirada, *assine a nota* da loja.${ASS}`;
}

export const gestorFone = () => process.env.MATERIAIS_GESTOR_WHATSAPP || process.env.CEO_WHATSAPP_PHONE || null;

export function textoConvite(p: { nome: string; tipo: 'empreendedor' | 'vendedor' }, convite: string, extra: string | null): string {
  const papel = p.tipo === 'empreendedor'
    ? 'autorizar as retiradas de material da sua obra e acompanhar notas e gastos'
    : 'receber as autorizações de retirada de material e enviar as notas das vendas';
  return `Olá, ${primeiro(p.nome)}! 👋\n\nA Romatec cadastrou você no *Portal de Materiais da Obra*${extra ? ` (${extra})` : ''}, para ${papel}.\n\n` +
    `1️⃣ Abra o link e complete seu cadastro (crie sua senha):\n${linkPortal('/cadastro/' + convite)}\n\n2️⃣ A Romatec libera seu acesso e avisa aqui.\n3️⃣ Entre com *CPF + senha* e instale o app na tela do celular (o passo a passo está no link).\n4️⃣ Ative os avisos para ser notificado a cada requisição.${ASS}`;
}
export const textoLiberado = (p: { nome: string }) =>
  `✅ ${primeiro(p.nome)}, seu acesso ao *Portal de Materiais da Obra* foi liberado.\n\nEntre com seu *CPF e a senha* que você criou:\n${linkPortal()}\n\n📲 Instale o app: no iPhone toque em Compartilhar › *Adicionar à Tela de Início*; no Android toque em ⋮ › *Instalar app*.${ASS}`;
export const textoCodigo = (nome: string, codigo: string) =>
  `🔐 ${primeiro(nome)}, seu código do *Portal de Materiais*: *${codigo}*\n\nVale por 10 minutos. Não passe para ninguém.${ASS}`;

export interface ReqAviso { id: number; numero: string; obra_nome: string | null; loja_nome: string; retirantes_resumo: string; valor_limite: number | null; itens: Array<{ descricao: string; unidade: string; qtd_solicitada: number }> }
const listaItens = (r: ReqAviso) => r.itens.slice(0, 12).map((i) => `• ${Number(i.qtd_solicitada).toLocaleString('pt-BR')} ${i.unidade} — ${i.descricao}`).join('\n') + (r.itens.length > 12 ? `\n• … e mais ${r.itens.length - 12}` : '');

export const textoPedirAutorizacao = (p: Participante, r: ReqAviso) =>
  `📝 ${primeiro(p.nome)}, a Romatec pede sua *autorização* para retirada de material.\n\n*${r.numero}* · ${r.obra_nome ?? 'Obra'}\n🏪 Loja: ${r.loja_nome}\n👷 Podem retirar: ${r.retirantes_resumo}` +
  `${r.valor_limite != null ? `\n💰 Limite: R$ ${fmtBRL(r.valor_limite)}` : ''}\n\n${listaItens(r)}\n\nAbra para *assinar* ou recusar:\n${linkPortal('/#req-' + r.id)}${ASS}`;

export const textoAutorizadaLoja = (p: Participante, r: ReqAviso, autorizou: string) =>
  `✅ ${primeiro(p.nome)}, nova *autorização de retirada* para a ${r.loja_nome}.\n\n*${r.numero}* · ${r.obra_nome ?? 'Obra'}\n✍️ Autorizado por: ${autorizou}\n👷 Podem retirar (confira a foto): ${r.retirantes_resumo}` +
  `${r.valor_limite != null ? `\n💰 Limite: R$ ${fmtBRL(r.valor_limite)}` : ''}\n\n${listaItens(r)}\n\nLibere a venda e, na retirada, envie a foto da nota assinada:\n${linkPortal('/#req-' + r.id)}${ASS}`;

export const textoGestor = (r: { numero: string; obra_nome: string | null }, oque: string) =>
  `🏗️ *${r.numero}* · ${r.obra_nome ?? 'Obra'}\n${oque}\n\n${getBaseUrl()}/materiais-obra.html${ASS}`;

export const textoMensagem = (r: { id: number; numero: string }, de: string, texto: string) =>
  `💬 *${r.numero}* — mensagem de ${de}:\n\n"${texto.slice(0, 600)}"\n\nResponder: ${linkPortal('/#req-' + r.id)}${ASS}`;
