/* v3.244.0: máscaras globais (mesmo código do CRM e do AvalieImob) */
(function () {
/**
 * Máscaras globais (regra do José, 30/12/2026 — vale para CRM, AvalieImob, ZAYRA e Romatec_Dev).
 * Olha o rótulo de cada campo (label, placeholder, name, id, aria-label) e, sozinho:
 *  - abre o teclado de números no celular (inputmode);
 *  - formata enquanto digita: CPF, CNPJ, CPF/CNPJ, RG, CNH, título de eleitor, PIS/NIT, passaporte, telefone/WhatsApp e CEP.
 * Campo de valor, área ou medida: só o teclado numérico com vírgula (o número continua do jeito que a pessoa digitar).
 * Para desligar num campo: data-mascara="off". Para forçar: data-mascara="cpf" (ou cnpj, doc, rg, cnh, titulo, pis, passaporte, telefone, cep, valor).
 * Funciona com React (usa o setter nativo e repete o evento input) e com HTML puro.
 */
const sem = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dig = (s) => String(s || '').replace(/\D/g, '');
const aplica = (d, modelo) => {
  let out = '', i = 0;
  for (const c of modelo) { if (i >= d.length) break; if (c === '0') out += d[i++]; else out += c; }
  return out;
};

const MASCARAS = {
  cpf: (v) => aplica(dig(v).slice(0, 11), '000.000.000-00'),
  cnpj: (v) => aplica(dig(v).slice(0, 14), '00.000.000/0000-00'),
  doc: (v) => { const d = dig(v).slice(0, 14); return d.length <= 11 ? aplica(d, '000.000.000-00') : aplica(d, '00.000.000/0000-00'); },
  // RG muda de estado para estado: até 9 dígitos sai no modelo 00.000.000-0; maior que isso (ex.: MA) fica só com os números
  rg: (v) => { const d = dig(v).slice(0, 14); return d.length <= 9 ? aplica(d, '00.000.000-0') : d; },
  cnh: (v) => dig(v).slice(0, 11),
  titulo: (v) => aplica(dig(v).slice(0, 12), '0000 0000 0000'),
  pis: (v) => aplica(dig(v).slice(0, 11), '000.00000.00-0'),
  passaporte: (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9),
  telefone: (v) => {
    let d = dig(v);
    const ddi = d.length > 11 && d.startsWith('55');
    if (ddi) d = d.slice(2);
    d = d.slice(0, 11);
    const m = d.length <= 10 ? aplica(d, '(00) 0000-0000') : aplica(d, '(00) 0 0000-0000');
    return ddi ? `+55 ${m}` : m;
  },
  cep: (v) => aplica(dig(v).slice(0, 8), '00000-000'),
};

const TECLADO = { cpf: 'numeric', cnpj: 'numeric', doc: 'numeric', rg: 'numeric', cnh: 'numeric', titulo: 'numeric', pis: 'numeric', telefone: 'tel', cep: 'numeric', valor: 'decimal', passaporte: 'text' };

/** Qual máscara pelo rótulo do campo (pura — testável) */
function tipoPeloRotulo(texto) {
  const t = sem(texto);
  if (!t) return null;
  if (/e-?mail|@|senha|usuario|login/.test(t)) return null; // campo que aceita e-mail (ex.: "CPF ou e-mail") nunca leva máscara
  if (/nome|endere|qualifica|observa|descri|link|url|site/.test(t) && !/cpf|cnpj|cep|telefone|whats|celular/.test(t)) return null;
  if (/cpf\s*\/\s*cnpj|cnpj\s*\/\s*cpf|cpf ou cnpj|documento \(cpf|doc\.? \(cpf/.test(t)) return 'doc';
  if (/\bcnpj\b/.test(t)) return 'cnpj';
  if (/\bcpf\b/.test(t)) return 'cpf';
  if (/\bcnh\b|habilita/.test(t)) return 'cnh';
  if (/titulo de eleitor|titulo eleitoral/.test(t)) return 'titulo';
  if (/\bpis\b|\bnit\b|pasep/.test(t)) return 'pis';
  if (/passaporte/.test(t)) return 'passaporte';
  if (/\brg\b|identidade/.test(t) && !/orgao|emissor|expedidor|uf/.test(t)) return 'rg';
  if (/whats|telefone|celular|\bfone\b|contato \(/.test(t)) return 'telefone';
  if (/\bcep\b/.test(t)) return 'cep';
  if (/r\$|valor|preco|honorar|area|m²|m2|metros|hectare|\bha\b|percent|aliquota|taxa|desconto|entrada|parcela|saldo|salario|comiss/.test(t)) return 'valor';
  return null;
}

function rotuloDo(el) {
  const partes = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('name'), el.id];
  if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) partes.unshift(l.textContent); }
  const pai = el.closest('label');
  if (pai) partes.unshift(pai.textContent);
  else { const ant = el.previousElementSibling; if (ant && /^(LABEL|SPAN|P|DIV)$/.test(ant.tagName) && (ant.textContent || '').length < 80) partes.unshift(ant.textContent); }
  return partes.filter(Boolean).join(' ');
}

function tipoDo(el) {
  if (!(el instanceof HTMLInputElement)) return null;
  const forc = el.dataset.mascara;
  if (forc === 'off') return null;
  if (forc && (MASCARAS[forc] || forc === 'valor')) return forc;
  if (!['text', 'tel', 'search', ''].includes(el.type)) return null;
  if (/username|email|password|one-time-code/.test(el.getAttribute('autocomplete') || '')) return null;
  if (el.dataset.mascaraTipo !== undefined) return el.dataset.mascaraTipo || null;
  const t = tipoPeloRotulo(rotuloDo(el));
  el.dataset.mascaraTipo = t || '';
  return t;
}

function trocarValor(el, v) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(el, v); else el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

let instalado = false;
function instalarMascarasGlobais() {
  if (instalado || typeof document === 'undefined') return;
  instalado = true;
  const prepara = (el) => {
    const t = tipoDo(el);
    if (!t) return;
    const kb = TECLADO[t];
    if (kb && el.getAttribute('inputmode') !== kb && !el.dataset.mascaraTeclado) { el.setAttribute('inputmode', kb); el.dataset.mascaraTeclado = '1'; }
    if (t === 'passaporte') el.setAttribute('autocapitalize', 'characters');
  };
  document.addEventListener('focusin', (e) => prepara(e.target), true);
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.dataset.mascaraOcupado) return;
    const t = tipoDo(el);
    const f = t && MASCARAS[t];
    if (!f) return;
    const novo = f(el.value);
    if (novo === el.value) return;
    el.dataset.mascaraOcupado = '1';
    try { trocarValor(el, novo); } finally { delete el.dataset.mascaraOcupado; }
  }, true);
}

window.MascarasRomatec = { MASCARAS, tipoPeloRotulo };
instalarMascarasGlobais();
})();
