// v3.219.0: regras puras do controle de materiais com autorização do empreendedor.
import { describe, it, expect } from 'vitest';
import {
  podeTransitar, exigirTransicao, RegraErro, validarItens, hashConteudo, itensFornecidos, alertasConferencia,
  totalAcerto, lerArquivoDataUrl, quantitativo, numeroRequisicao, numeroAcerto, resumoRetirantes, lerNumero,
} from './materiaisRegras';

describe('máquina de estados da requisição', () => {
  it('só o empreendedor aprova, e só quando aguarda aprovação', () => {
    expect(podeTransitar('aprovar', 'aguardando_aprovacao', 'proprietario')).toBe(true);
    expect(podeTransitar('aprovar', 'aguardando_aprovacao', 'gestao')).toBe(false);
    expect(podeTransitar('aprovar', 'aguardando_aprovacao', 'loja')).toBe(false);
    expect(podeTransitar('aprovar', 'aprovada', 'proprietario')).toBe(false);
  });
  it('fluxo completo gestor → empreendedor → loja → gestor', () => {
    expect(exigirTransicao('aprovar', 'aguardando_aprovacao', 'proprietario')).toBe('aprovada');
    expect(exigirTransicao('acatar', 'aprovada', 'loja')).toBe('acatada');
    expect(exigirTransicao('enviar_nota', 'acatada', 'loja')).toBe('retirada');
    expect(exigirTransicao('conferir', 'retirada', 'gestao')).toBe('conferida');
  });
  it('loja não envia nota sem ter liberado a venda e não confere', () => {
    expect(() => exigirTransicao('enviar_nota', 'aprovada', 'loja')).toThrow(RegraErro);
    expect(() => exigirTransicao('conferir', 'retirada', 'loja')).toThrow(RegraErro);
  });
  it('requisição conferida não pode ser cancelada', () => {
    expect(podeTransitar('cancelar', 'conferida', 'gestao')).toBe(false);
  });
});

describe('itens', () => {
  it('valida e normaliza', () => {
    const r = validarItens([{ descricao: ' Cimento CP-II ', unidade: 'sc', qtd_solicitada: '10' }]);
    expect(r).toEqual([{ descricao: 'Cimento CP-II', unidade: 'SC', qtd_solicitada: 10 }]);
  });
  it('rejeita lista vazia, quantidade zero e lista não-array', () => {
    expect(() => validarItens([])).toThrow(RegraErro);
    expect(() => validarItens([{ descricao: 'Areia', qtd_solicitada: 0 }])).toThrow(RegraErro);
    expect(() => validarItens(null)).toThrow(RegraErro);
  });
  it('lê número em formato brasileiro', () => {
    expect(lerNumero('1.234,5')).toBe(1234.5);
    expect(lerNumero('')).toBeNull();
  });
});

describe('hash do conteúdo autorizado', () => {
  const base = { numero: 'RQ-1-001', obra_id: 1, loja_id: 2, retirantes: [{ nome: 'Fábio', cpf: '11144477735' }], valor_limite: 1000, itens: [{ descricao: 'Areia', unidade: 'M3', qtd_solicitada: 5 }] };
  it('é estável e muda se qualquer item mudar', () => {
    expect(hashConteudo(base)).toBe(hashConteudo({ ...base }));
    expect(hashConteudo(base)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashConteudo({ ...base, itens: [{ descricao: 'Areia', unidade: 'M3', qtd_solicitada: 6 }] })).not.toBe(hashConteudo(base));
    expect(hashConteudo({ ...base, retirantes: [{ nome: 'Leonardo', cpf: '52998224725' }] })).not.toBe(hashConteudo(base));
  });
});

describe('nota da loja e conferência', () => {
  it('casa os itens enviados pelo id e calcula o total', () => {
    const r = itensFornecidos([{ id: 1, descricao: 'Areia' }, { id: 2, descricao: 'Brita' }], [{ id: 1, qtd_fornecida: 5, valor_unitario: 120 }]);
    expect(r[0]).toMatchObject({ id: 1, qtd_fornecida: 5, valor_total: 600 });
    expect(r[1].qtd_fornecida).toBe(0);
  });
  it('alerta limite estourado e entrega acima do autorizado', () => {
    const a = alertasConferencia({ valor_limite: 500, nota_valor: 600, itens: [{ descricao: 'Areia', qtd_solicitada: 4, qtd_fornecida: 5, valor_total: 600 }] });
    expect(a.some((x) => x.includes('limite'))).toBe(true);
    expect(a.some((x) => x.includes('Areia'))).toBe(true);
  });
  it('sem alerta quando bate', () => {
    expect(alertasConferencia({ valor_limite: 1000, nota_valor: 600, itens: [{ descricao: 'Areia', qtd_solicitada: 5, qtd_fornecida: 5, valor_total: 600 }] })).toEqual([]);
  });
  it('aceita foto ou PDF e recusa outros tipos', () => {
    expect(lerArquivoDataUrl('data:application/pdf;base64,JVBERi0=', 'nf.pdf').mime).toBe('application/pdf');
    expect(lerArquivoDataUrl('data:image/jpeg;base64,/9j/4AAQ', null).mime).toBe('image/jpeg');
    expect(() => lerArquivoDataUrl('data:text/html;base64,PGI+', 'x.html')).toThrow(RegraErro);
  });
});

describe('acerto e quantitativo', () => {
  it('soma só notas sem acerto e conta pendentes de conferência', () => {
    const t = totalAcerto([
      { status: 'conferida', nota_valor: 100.1, acerto_id: null },
      { status: 'retirada', nota_valor: 50, acerto_id: null },
      { status: 'conferida', nota_valor: 999, acerto_id: 3 },
      { status: 'aprovada', nota_valor: null, acerto_id: null },
    ]);
    expect(t).toEqual({ total: 150.1, qtd: 2, pendentes_conferencia: 1 });
  });
  it('agrupa material, loja e pessoa', () => {
    const l = (req: string, desc: string, q: number, v: number, quem: string) => ({ requisicao: req, loja: 'Central Madeiras', retirado_por: quem, autorizado_por: 'Dono', data: null, descricao: desc, unidade: 'sc', qtd_solicitada: q, qtd_fornecida: q, valor_total: v });
    const r = quantitativo([l('RQ-1-001', 'Cimento', 10, 400, 'Fábio'), l('RQ-1-002', 'cimento', 5, 200, 'Leonardo'), l('RQ-1-002', 'Areia', 2, 240, 'Leonardo')]);
    const cimento = r.materiais.find((m) => m.descricao.toLowerCase() === 'cimento');
    expect(cimento).toMatchObject({ qtd: 15, valor: 600, retiradas: 2 });
    expect(r.por_loja[0]).toMatchObject({ loja: 'Central Madeiras', notas: 2, valor: 840 });
    expect(r.por_pessoa.find((p) => p.nome === 'Leonardo')).toMatchObject({ retiradas: 1, valor: 440 });
    expect(r.total_itens).toBe(840);
  });
  it('numeração e resumo de retirantes', () => {
    expect(numeroRequisicao(7, 3)).toBe('RQ-7-003');
    expect(numeroAcerto(7, 12)).toBe('AC-7-012');
    expect(resumoRetirantes(['FÁBIO SOUSA LIMA', 'leonardo da silva'])).toBe('Fábio Sousa, Leonardo da');
  });
});
