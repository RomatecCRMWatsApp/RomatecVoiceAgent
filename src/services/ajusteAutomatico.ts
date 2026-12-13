/**
 * v3.233.0 — Ajuste automático da "criatividade" (temperatura) por tipo de pergunta.
 * Ideia do AutoTune do G0DM0D3, reescrita do zero (nenhum código copiado).
 *  - preciso  (contrato, laudo, cálculo, valores, datas, documentos, normas) → 0,2: resposta firme e repetível;
 *  - criativo (post, legenda, Reels, roteiro, anúncio, ideias, slogan)        → 0,9: texto mais solto e variado;
 *  - conversa (o resto)                                                       → 0,6.
 * Modelos que só aceitam a temperatura padrão (OpenAI o1/o3/o4/gpt-5) ficam sem o parâmetro.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export type TipoPergunta = 'preciso' | 'criativo' | 'conversa';
export const TEMPERATURA: Record<TipoPergunta, number> = { preciso: 0.2, criativo: 0.9, conversa: 0.6 };

const sem = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const CRIATIVO = /\b(post|postagem|legenda|caption|reels?|roteiro|stories|story|carrossel|anuncio|copy|slogan|chamada|headline|ideias?|criativ\w*|brainstorm|frase de efeito|texto para (instagram|redes)|hashtags?|campanha de marketing)\b/;
const PRECISO = /\b(contrato|clausula|laudo|ptam|nbr|norma|calcul\w*|calcula|quanto (e|da|custa)|valor(es)?|preco|parcela|juros|comissao|area|metros? quadrados?|m2|hectares?|matricula|escritura|cpf|cnpj|creci|cft|art|trt|prazo|data|vencimento|boleto|pix|nota fiscal|imposto|itbi|iptu|financiamento|percentual|porcentagem|soma|total|planilha|relatorio|orcamento|proposta)\b|\d+[.,]?\d*\s*(%|m2|m²|ha|reais)|r\$/;

/** Puro/testável. Criativo vence quando o pedido é de texto de divulgação, mesmo citando valor. */
export function tipoDaPergunta(mensagem: string): TipoPergunta {
  const m = sem(String(mensagem || ''));
  if (!m.trim()) return 'conversa';
  if (CRIATIVO.test(m)) return 'criativo';
  if (PRECISO.test(m)) return 'preciso';
  return 'conversa';
}

/** Modelos que recusam temperatura diferente da padrão */
export function aceitaTemperatura(modelo: string): boolean {
  return !/^(o\d|gpt-5)/i.test(String(modelo || '').split('/').pop() || '');
}

const ctx = new AsyncLocalStorage<{ temperatura: number; tipo: TipoPergunta }>();

export function comAjuste<T>(mensagem: string, fn: () => Promise<T>): Promise<T> {
  const tipo = tipoDaPergunta(mensagem);
  return ctx.run({ tipo, temperatura: TEMPERATURA[tipo] }, fn);
}

/** Temperatura da conversa atual para o modelo (undefined = não mandar o parâmetro) */
export function temperaturaAtual(modelo: string): number | undefined {
  const s = ctx.getStore();
  if (!s || !aceitaTemperatura(modelo)) return undefined;
  return s.temperatura;
}
