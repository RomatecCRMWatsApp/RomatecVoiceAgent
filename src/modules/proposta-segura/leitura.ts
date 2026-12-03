// v3.210.0 — Proposta Segura: lê o texto do PDF enviado e sugere código, título, cliente, CPF/CNPJ e WhatsApp,
// para o link sair só com o upload. Funções puras (o texto vem do pdf-parse no router).

export interface DadosLidos {
  codigo: string | null;
  titulo: string | null;
  clienteNome: string | null;
  clienteDoc: string | null;
  clienteFone: string | null;
  /** v3.210.0: "VÁLIDA ATÉ 18/12/2026" → "2026-12-18" (prazo do link acompanha a validade da proposta) */
  validaAte: string | null;
}

/** Telefones da própria Romatec — nunca viram "WhatsApp do cliente". */
const FONES_ROMATEC = ['99991811246', '9991811246'];

const limpar = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s:–—.-]+|[\s:–—.,;-]+$/g, '').trim();
const so = (s: string) => s.replace(/\D/g, '');

function titleCase(s: string): string {
  const minus = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  return s.toLowerCase().split(' ').map((p, i) => (i > 0 && minus.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');
}

/** Nome em maiúsculas vira "Nome Próprio"; o resto fica como está. */
const nomeBonito = (s: string) => (s === s.toUpperCase() ? titleCase(s) : s);

const RE_CODIGO = /\b(PROP|PS|ORC|ORÇ)[-\s]?(\d{4})[-\s]?(\d{1,5})(?:[-\s]?(R\d{1,2}))?\b/i;
const RE_CPF = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/;
const RE_CNPJ = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/;
const RE_FONE = /(?:\+?55\s*)?\(?\b(\d{2})\)?\s*(9?\s?\d{4})[\s.-]?(\d{4})\b/;

// rótulo com ou sem dois-pontos (tabela da proposta: "Destinatários" sozinho e o nome na linha de baixo)
const ROT_CLIENTE = /^(?:clientes?|contratantes?|interessad[oa]s?|destinat[áa]ri[oa]s?|solicitantes?|propriet[áa]ri[oa]s?|a\/c|aos? cuidados de|prezad[oa]s?\s*(?:sr\.?|sra\.?|senhor[a]?)?)(?:\s*[:\-–]\s*|\s+|$)(.*)$/i;
const ROT_TITULO = /^(?:objeto|assunto|servi[çc]o|refer[êe]ncia|ref\.?)\s*[:\-–]\s*(.+)$/i;
const PROPOSTA_DE = /^proposta\s+(?:t[ée]cnica\s+(?:e\s+)?)?(?:comercial\s+)?(?:de|para)\s+(.{6,})$/i;
/** "Proposta de prestação de serviços técnicos" não diz do que é — não serve de título. */
const GENERICO = /^(?:presta[çc][ãa]o\s+de\s+servi[çc]os?(?:\s+t[ée]cnicos?)?|servi[çc]os?(?:\s+t[ée]cnicos?)?|or[çc]amento)$/i;
const RE_VALIDA = /v[áa]lid[ao]\s+at[ée]\s+(\d{2})\/(\d{2})\/(\d{4})/i;
const ROTULO_LINHA = /^(?:proposta\s+n|data\b|validade|proponente|respons[áa]vel|destinat|cliente|contratante|representante|im[óo]vel|objeto|\d+\.\s)/i;

/** Tira do nome o que vier grudado depois (CPF, telefone, endereço…). */
function cortarNome(s: string): string {
  let n = s.split(/\s*(?:[|,;(]|\bCPF\b|\bCNPJ\b|\bRG\b|\bTel\b|\bFone\b|\bWhats|\bEnd(?:ere[çc]o)?\b|\bresidente\b|\bportador)/i)[0];
  n = n.replace(RE_CPF, '').replace(RE_CNPJ, '');
  return limpar(n);
}

const nomeValido = (n: string) => n.length >= 5 && n.length <= 160 && /^[A-Za-zÀ-ÿ'.\s]+$/.test(n) && n.trim().split(/\s+/).length >= 2 && !/romatec/i.test(n);

/** v3.210.1: texto da célula do cliente — resto da linha do rótulo + linhas seguintes até o próximo rótulo. */
function blocoDoRotulo(resto: string, seguintes: string[]): string {
  const partes = resto.trim() ? [resto.trim()] : [];
  for (const l of seguintes) {
    if (ROTULO_LINHA.test(l) || /^[A-Za-zÀ-ÿ ]{3,25}:/.test(l)) break;
    if (partes.length && /\)\s*,?\s*$|\bbens\b/.test(partes[partes.length - 1]) && !/^(?:e\s|[A-ZÀ-Ý]{2,}\s)/.test(l)) break;
    partes.push(l);
  }
  return partes.join(' ');
}

/** v3.210.1: separa os donos ("FULANO (CPF …) e MARIA (CPF …), casados…"), cada um com o seu CPF/CNPJ. */
export function pessoasDoBloco(bloco: string): Array<{ nome: string; doc: string | null }> {
  const pedacos = bloco.split(/\s+e\s+(?=[A-ZÀ-Ý])/);
  // "Souza e Silva" não é outra pessoa: pedaço que não forma nome volta para o anterior
  const juntos: string[] = [];
  for (const p of pedacos) {
    if (juntos.length && !nomeValido(cortarNome(p))) juntos[juntos.length - 1] += ' e ' + p;
    else juntos.push(p);
  }
  const out: Array<{ nome: string; doc: string | null }> = [];
  for (const p of juntos) {
    const nome = cortarNome(p);
    if (!nomeValido(nome)) continue;
    const d = p.match(RE_CPF) || p.match(RE_CNPJ);
    out.push({ nome: nomeBonito(nome), doc: d ? d[0] : null });
    if (out.length === 4) break;
  }
  return out;
}

/** "A", "A e B", "A, B e C" — limitado a 160 caracteres (campo do banco). */
export function juntarNomes(nomes: string[]): string {
  let n = nomes.slice();
  const fmt = (v: string[]) => (v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} e ${v[v.length - 1]}`);
  while (n.length > 1 && fmt(n).length > 160) n = n.slice(0, -1);
  return fmt(n).slice(0, 160);
}

/** Código pelo nome do arquivo ("PROP-2026-0111 Fulano.pdf") ou pelo texto. */
export function codigoDe(texto: string, nomeArquivo = ''): string | null {
  const m = nomeArquivo.match(RE_CODIGO) || texto.match(RE_CODIGO);
  if (!m) return null;
  const pref = m[1].toUpperCase().replace('Ç', 'C');
  return `${pref}-${m[2]}-${m[3].padStart(4, '0')}${m[4] ? '-' + m[4].toUpperCase() : ''}`;
}

/** Título a partir do nome do arquivo (sem código, extensão e sublinhados). */
export function tituloDoArquivo(nomeArquivo: string): string | null {
  let b = nomeArquivo.replace(/\.pdf$/i, '').replace(RE_CODIGO, '');
  // "REMEMBRAMENTO-QD53-PARQUE-DAS-NACOES" / "Laudo_de_Avaliacao" → palavras separadas por espaço
  b = b.replace(/_+/g, ' ');
  if (!/\s/.test(b.trim())) b = b.replace(/-+/g, ' ');
  const t = limpar(b.replace(/^[\s-]+|[\s-]+$/g, ''));
  return t.length >= 3 ? nomeBonito(t).slice(0, 255) : null;
}

export function extrairDadosProposta(texto: string, nomeArquivo = ''): DadosLidos {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 400);
  let clienteNome: string | null = null; let idxCliente = -1; let docsPessoas: string | null = null;
  let titulo: string | null = null;

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (!clienteNome) {
      const m = l.match(ROT_CLIENTE);
      if (m) {
        // nome na mesma linha, ou nas linhas de baixo quando o rótulo está sozinho (célula da tabela quebrada)
        const ps = pessoasDoBloco(blocoDoRotulo(m[1] || '', linhas.slice(i + 1, i + 5)));
        if (ps.length) {
          clienteNome = juntarNomes(ps.map((p) => p.nome)); idxCliente = i;
          const docs = ps.map((p) => p.doc).filter((d): d is string => !!d);
          if (docs.length) docsPessoas = docs.join(' / ');
        }
      }
    }
    if (!titulo) {
      const t = l.match(ROT_TITULO) || l.match(PROPOSTA_DE);
      if (t) { const v = limpar(t[1]); if (v.length >= 4 && !GENERICO.test(v)) titulo = v.slice(0, 255); }
    }
    if (clienteNome && titulo) break;
  }

  // CPF/CNPJ e telefone: primeiro perto do nome do cliente (até 6 linhas), senão nada — não chuta o da empresa
  let clienteDoc: string | null = null; let clienteFone: string | null = null;
  if (idxCliente >= 0) {
    const bloco = linhas.slice(idxCliente, idxCliente + 6).join(' \n ');
    const doc = bloco.match(RE_CPF) || bloco.match(RE_CNPJ);
    clienteDoc = docsPessoas ?? (doc ? doc[0] : null);
    const re = new RegExp(RE_FONE.source, 'g');
    let f: RegExpExecArray | null;
    while ((f = re.exec(bloco))) {
      const num = so(f[1] + f[2] + f[3]);
      if (num.length >= 10 && !FONES_ROMATEC.includes(num) && !(clienteDoc && so(clienteDoc).includes(num))) { clienteFone = num; break; }
    }
  }

  // Modelo Romatec: o assunto vem logo abaixo da linha "Nº PROP-…" (pode quebrar em 2–3 linhas, em maiúsculas)
  const assunto = assuntoAbaixoDoCodigo(linhas);
  const va = linhas.slice(0, 60).join(' ').match(RE_VALIDA);
  return {
    codigo: codigoDe(linhas.slice(0, 80).join('\n'), nomeArquivo),
    titulo: assunto ?? titulo ?? tituloDoArquivo(nomeArquivo),
    clienteNome,
    clienteDoc,
    clienteFone,
    validaAte: va ? `${va[3]}-${va[2]}-${va[1]}` : null,
  };
}

function assuntoAbaixoDoCodigo(linhas: string[]): string | null {
  const i = linhas.slice(0, 8).findIndex((l) => RE_CODIGO.test(l));
  if (i < 0) return null;
  const partes: string[] = [];
  for (let j = i + 1; j < Math.min(linhas.length, i + 5); j++) {
    const l = linhas[j];
    if (ROTULO_LINHA.test(l) || RE_CODIGO.test(l) || l !== l.toUpperCase() || l.length < 4) break;
    partes.push(l);
  }
  const t = limpar(partes.join(' ').replace(/\s+([—–-])\s*/g, ' $1 '));
  return t.length >= 10 ? nomeBonito(t).slice(0, 255) : null;
}

/** Próximo código automático "PS-AAAA-NNNN" a partir dos códigos já usados no ano. */
export function proximoCodigo(usados: string[], ano = new Date().getFullYear()): string {
  const pre = `PS-${ano}-`;
  const max = usados.reduce((m, c) => { const n = c.startsWith(pre) ? Number(c.slice(pre.length).split('-')[0]) : 0; return Number.isFinite(n) && n > m ? n : m; }, 0);
  return `${pre}${String(max + 1).padStart(4, '0')}`;
}
