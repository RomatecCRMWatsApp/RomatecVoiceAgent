import { describe, it, expect } from 'vitest';
import { tipoDaPergunta, aceitaTemperatura, comAjuste, temperaturaAtual, TEMPERATURA } from '../services/ajusteAutomatico';

describe('ajuste automático de temperatura (v3.233.0)', () => {
  it('classifica pelo tipo da pergunta', () => {
    expect(tipoDaPergunta('Calcula a comissão de 6% sobre R$ 250.000')).toBe('preciso');
    expect(tipoDaPergunta('gera a cláusula de rescisão do contrato')).toBe('preciso');
    expect(tipoDaPergunta('qual a área do lote em m2?')).toBe('preciso');
    expect(tipoDaPergunta('faz uma legenda pro post do Bom Jardims')).toBe('criativo');
    expect(tipoDaPergunta('me dá ideias de Reels sobre o valor da chácara')).toBe('criativo');
    expect(tipoDaPergunta('bom dia, tudo bem?')).toBe('conversa');
  });
  it('não manda temperatura para modelos que só aceitam a padrão', () => {
    expect(aceitaTemperatura('gpt-4o-mini')).toBe(true);
    expect(aceitaTemperatura('gpt-5-mini')).toBe(false);
    expect(aceitaTemperatura('openai/o3')).toBe(false);
    expect(aceitaTemperatura('claude-sonnet-4-5')).toBe(true);
  });
  it('a temperatura vale só dentro da resposta', async () => {
    expect(temperaturaAtual('gemini-2.5-flash')).toBeUndefined();
    const t = await comAjuste('faz uma legenda criativa', async () => temperaturaAtual('gemini-2.5-flash'));
    expect(t).toBe(TEMPERATURA.criativo);
    const o = await comAjuste('faz uma legenda criativa', async () => temperaturaAtual('o3-mini'));
    expect(o).toBeUndefined();
  });
});
