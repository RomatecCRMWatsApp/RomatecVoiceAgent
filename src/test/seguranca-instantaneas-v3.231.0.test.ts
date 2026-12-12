import { describe, it, expect } from 'vitest';
import { ocultarSensiveis, ocultarEmDados, OCULTO } from '../agent/redact';
import { respostaInstantanea } from '../agent/instant';
import { limparTranscricao } from '../agent/transcribe';

describe('filtro de dados sensíveis (v3.231.0)', () => {
  const env = { ANTHROPIC_API_KEY: 'chave-super-secreta-do-servidor-123', PATH: '/usr/bin' } as any;

  it('oculta chaves, senhas, códigos e cartão', () => {
    expect(ocultarSensiveis('usa sk-abcdefghijklmnopqrstuv', env)).toBe(`usa ${OCULTO}`);
    expect(ocultarSensiveis('senha: hunter2', env)).toBe(`senha: ${OCULTO}`);
    expect(ocultarSensiveis('Seu código de verificação é 482913', env)).toContain(OCULTO);
    expect(ocultarSensiveis('cartão 4111 1111 1111 1111', env)).toBe(`cartão ${OCULTO}`);
    expect(ocultarSensiveis('a chave é chave-super-secreta-do-servidor-123', env)).toBe(`a chave é ${OCULTO}`);
  });

  it('não mexe em CPF, CNPJ, telefone e valores', () => {
    const t = 'CPF 123.456.789-09, CNPJ 17.261.987/0001-09, WhatsApp 5599991811246, R$ 1.250.000,00, matrícula 26016';
    expect(ocultarSensiveis(t, env)).toBe(t);
  });

  it('percorre objetos e listas', () => {
    const r = ocultarEmDados({ emails: [{ corpo: 'senha=abc123', de: 'x@y.com' }], total: 1 }, env);
    expect(r).toEqual({ emails: [{ corpo: `senha=${OCULTO}`, de: 'x@y.com' }], total: 1 });
  });
});

describe('respostas instantâneas (v3.231.0)', () => {
  const agora = new Date('2026-12-12T21:30:00Z'); // 18:30 em Fortaleza
  it('responde hora e data sem IA', () => {
    expect(respostaInstantanea('Zayra, que horas são?', agora)).toBe('Agora são 18:30.');
    expect(respostaInstantanea('que dia é hoje', agora)).toMatch(/sábado, 12 de dezembro de 2026/);
  });
  it('frase com mais assunto vai para a IA', () => {
    expect(respostaInstantanea('que horas são em Lisboa e marca uma reunião', agora)).toBeNull();
    expect(respostaInstantanea('qual o horário da visita do cliente?', agora)).toBeNull();
  });
});

describe('filtro de transcrição fantasma (v3.231.0)', () => {
  it('descarta trecho sem fala e frase de legenda', () => {
    const segs = [
      { text: ' Zayra, marca visita amanhã às 9.', no_speech_prob: 0.02, avg_logprob: -0.2 },
      { text: ' Legendas pela comunidade Amara.org', no_speech_prob: 0.1, avg_logprob: -0.5 },
      { text: ' Obrigado.', no_speech_prob: 0.9, avg_logprob: -1.4 },
    ];
    expect(limparTranscricao('...', segs)).toBe('Zayra, marca visita amanhã às 9.');
  });
  it('sem segmentos, só tira a frase fantasma', () => {
    expect(limparTranscricao('Obrigado por assistir!')).toBe('');
    expect(limparTranscricao('Marca a visita')).toBe('Marca a visita');
  });
});

describe('v3.232.0: agenda instantânea, proteção da resposta e voz em pedaços', () => {
  it('agenda de hoje sai da tool, sem IA', async () => {
    const { respostaInstantaneaComDados } = await import('../agent/instant');
    const exec = async (nome: string) => ({ success: true, data: nome === 'listar_eventos_hoje'
      ? [{ titulo: 'Visita Bom Jardims', inicio: '2026-12-12T13:00:00Z' }] : [] });
    expect(await respostaInstantaneaComDados('Zayra, minha agenda de hoje?', exec)).toBe('Hoje você tem 1 compromisso:\n• 10:00 — Visita Bom Jardims');
    expect(await respostaInstantaneaComDados('agenda da semana', exec)).toBe('Sua agenda está livre nos próximos 7 dias.');
    expect(await respostaInstantaneaComDados('marca uma visita amanhã', exec)).toBeNull();
    expect(await respostaInstantaneaComDados('minha agenda de hoje', async () => ({ success: false, error: 'Acesso negado' }))).toBeNull();
  });

  it('resposta nunca leva chave do servidor nem chave de API; código pedido pelo dono continua', async () => {
    const { protegerResposta, OCULTO } = await import('../agent/redact');
    const env = { GROQ_API_KEY: 'gsk_segredoMuitoLongo1234567890' } as any;
    expect(protegerResposta('a chave é gsk_segredoMuitoLongo1234567890', env)).toBe(`a chave é ${OCULTO}`);
    expect(protegerResposta('o código de acesso que você mandou é 482913', env)).toBe('o código de acesso que você mandou é 482913');
  });

  it('divide texto longo em blocos por frase', async () => {
    const { dividirEmFrases } = await import('../agent/speak');
    const texto = Array.from({ length: 12 }, (_, i) => `Esta é a frase número ${i + 1} da resposta da Zayra.`).join(' ');
    const blocos = dividirEmFrases(texto, 120);
    expect(blocos.length).toBeGreaterThan(3);
    expect(blocos.every(b => b.length <= 120 && /[.!?]$/.test(b))).toBe(true);
    expect(blocos.join(' ')).toBe(texto);
  });
});
