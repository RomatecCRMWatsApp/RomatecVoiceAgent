// v3.208.0 — contador de impressões das carteirinhas (controle de reimpressão).
import { describe, it, expect } from 'vitest';
import { contarImpressoes, lerIds } from '../services/pa/paCarteirinha';

describe('contarImpressoes', () => {
  it('conta cada PDF por associado e guarda a última data (JSON como objeto ou texto)', () => {
    const r = contarImpressoes([
      { dados: { quantidade: 2, associados: [5, 7] }, criado_em: new Date('2026-11-20T12:00:00Z') },
      { dados: JSON.stringify({ associados: [5] }), criado_em: '2026-12-01 10:00:00' },
      { dados: { associados: [5, 5] }, criado_em: '2026-11-25 09:00:00' }, // repetido no mesmo PDF conta 1
      { dados: null, criado_em: null },
    ]);
    expect(r[5].n).toBe(3);
    expect(r[5].ultima).toBe('2026-12-01 10:00:00');
    expect(r[7]).toEqual({ n: 1, ultima: '2026-11-20T12:00:00.000Z' });
  });
  it('lerIds mantém a ordem da tela (o PDF sai na ordem de lote escolhida)', () => {
    expect(lerIds('12,3,7,3')).toEqual([12, 3, 7]);
  });
});
