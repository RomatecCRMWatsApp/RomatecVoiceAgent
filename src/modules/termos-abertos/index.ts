// v3.243.0 — Termos com link aberto (um link, muitas assinaturas com código no WhatsApp).
export { TermosAbertosService, TermoErro, cpfValido, foneWhats, ipDaRequisicao, mascararCpf, type TermosDeps, type ModeloEntrada } from './service';
export { MysqlTermosStore, MemoriaTermosStore, type TermosStore } from './store';
export { createTermosAbertosRouter } from './router';
export { termoPdf, termoAssinadoPdf, textoSeguro } from './pdf';
