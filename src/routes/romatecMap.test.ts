// v3.213.0 — API do app RomatecMap: token do app, código de 6 dígitos e limite de pedidos
import { describe, it, expect } from 'vitest';
import { gerarTokenApp, lerTokenApp, guardarCodigo, conferirCodigo, podePedir, mensagemCodigo, mascararFone } from './romatecMap';

describe('RomatecMap — token do app', () => {
  it('gera e lê o próprio token', () => {
    expect(lerTokenApp(gerarTokenApp(42))).toBe(42);
  });
  it('recusa token adulterado ou vencido', () => {
    const t = gerarTokenApp(42);
    expect(() => lerTokenApp(t.replace(/^42\./, '43.'))).toThrow();
    expect(() => lerTokenApp('lixo')).toThrow();
    const velho = gerarTokenApp(7, Date.now() - 400 * 86400_000);
    expect(() => lerTokenApp(velho)).toThrow(/venceu/);
  });
});

describe('RomatecMap — código de acesso', () => {
  it('aceita o código certo uma vez só', () => {
    const c = guardarCodigo('11111111111', 9);
    expect(c).toMatch(/^\d{6}$/);
    expect(conferirCodigo('11111111111', c)).toBe(9);
    expect(() => conferirCodigo('11111111111', c)).toThrow(/vencido/);
  });
  it('bloqueia depois de 5 erros', () => {
    const c = guardarCodigo('22222222222', 1);
    const errado = c === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect(() => conferirCodigo('22222222222', errado)).toThrow(/não confere/);
    expect(() => conferirCodigo('22222222222', errado)).toThrow(/Muitas tentativas/);
    expect(() => conferirCodigo('22222222222', c)).toThrow(/vencido/);
  });
  it('código vence em 10 minutos', () => {
    const agora = Date.now();
    const c = guardarCodigo('33333333333', 2, agora);
    expect(() => conferirCodigo('33333333333', c, agora + 11 * 60_000)).toThrow(/vencido/);
  });
  it('no máximo 3 pedidos a cada 15 minutos', () => {
    const t = Date.now();
    expect([podePedir('x', t), podePedir('x', t), podePedir('x', t), podePedir('x', t)]).toEqual([true, true, true, false]);
    expect(podePedir('x', t + 16 * 60_000)).toBe(true);
  });
  it('mensagem e telefone mascarado', () => {
    expect(mensagemCodigo('ELISEU SILVA', '123456')).toContain('Eliseu, seu código');
    expect(mascararFone('5599991811246')).toBe('final 12-46');
  });
});
