// v3.205.0 — lote bloqueado sai do financeiro: cancela boletos (Asaas) e parcelas abertas; desbloqueio devolve as parcelas.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ one: vi.fn(), rows: vi.fn(), exec: vi.fn(), evento: vi.fn(), cancelar: vi.fn() }));
vi.mock('../services/pa/paDb', () => ({ pool: {}, num: Number, one: h.one, rows: h.rows, exec: h.exec, registrarEvento: h.evento }));
vi.mock('../services/pa/paBoletos', () => ({ cancelarBoleto: h.cancelar }));

import { aplicarBloqueioFinanceiro } from '../services/pa/paBloqueioFinanceiro';

beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset();
  h.one.mockResolvedValue({ id: 17, nome: 'MÁRCIA SILVA DE CENA' });
  h.rows.mockResolvedValue([{ id: 501 }, { id: 502 }]);
  h.exec.mockResolvedValue({ affectedRows: 2 });
});

describe('bloqueio financeiro', () => {
  it('bloquear: cancela os boletos em aberto e as parcelas não pagas (guardando o status)', async () => {
    const r = await aplicarBloqueioFinanceiro(1, '17', true, 'u1');
    expect(h.one.mock.calls[0][2]).toEqual([1, '17', '17']);
    expect(h.cancelar).toHaveBeenCalledTimes(2);
    expect(String(h.exec.mock.calls[0][1])).toMatch(/status_antes_bloqueio = status, status = 'CANCELADO'[\s\S]*NOT IN \('PAGO','CANCELADO'\)/);
    expect(r).toMatchObject({ boletos_cancelados: 2, parcelas_canceladas: 2, erros: [] });
    expect(h.evento.mock.calls[0][1].tipo).toBe('FINANCEIRO_BLOQUEIO');
  });
  it('falha do Asaas num boleto não impede o resto', async () => {
    h.cancelar.mockRejectedValueOnce(new Error('Asaas fora do ar'));
    const r = await aplicarBloqueioFinanceiro(1, 'LT-22', true, 'u1');
    expect(r.boletos_cancelados).toBe(1); expect(r.erros[0]).toContain('Asaas fora do ar'); expect(r.parcelas_canceladas).toBe(2);
  });
  it('desbloquear: devolve as parcelas canceladas pelo bloqueio e não mexe em boleto', async () => {
    const r = await aplicarBloqueioFinanceiro(1, '17', false, 'u1');
    expect(h.cancelar).not.toHaveBeenCalled();
    expect(String(h.exec.mock.calls[0][1])).toMatch(/status = status_antes_bloqueio[\s\S]*status_antes_bloqueio IS NOT NULL/);
    expect(r.parcelas_restauradas).toBe(2);
  });
  it('lote sem associado: não faz nada', async () => {
    h.one.mockResolvedValue(null);
    const r = await aplicarBloqueioFinanceiro(1, '99', true, 'u1');
    expect(r.associado).toBeNull(); expect(h.exec).not.toHaveBeenCalled();
  });
});
