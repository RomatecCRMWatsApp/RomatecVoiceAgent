// v3.204.0 — Proposta Segura: PDF → PNG (pdftoppm/poppler) e marca d'água nominal (sharp + SVG).
// O PDF original nunca é servido ao cliente — só as imagens com marca d'água.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const run = promisify(execFile);

/** Converte o PDF em páginas PNG (em memória). */
export async function renderizarPdf(pdf: Buffer, dpi = 110): Promise<Buffer[]> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'proposta-'));
  try {
    const arq = path.join(dir, 'in.pdf');
    await writeFile(arq, pdf);
    try {
      await run(process.env.PDFTOPPM_PATH || 'pdftoppm', ['-r', String(dpi), '-png', arq, path.join(dir, 'raw')], { timeout: 180_000 });
    } catch (err) {
      throw new Error(`Falha ao renderizar o PDF (poppler-utils/pdftoppm): ${(err as Error).message.slice(0, 200)}`);
    }
    const nomes = (await readdir(dir)).filter((f) => f.startsWith('raw-') && f.endsWith('.png'))
      .sort((a, b) => Number(a.match(/(\d+)\.png$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.png$/)?.[1] ?? 0));
    if (!nomes.length) throw new Error('PDF sem páginas renderizáveis.');
    const out: Buffer[] = [];
    for (const n of nomes) out.push(await readFile(path.join(dir, n)));
    return out;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c] as string));

/** SVG da marca d'água (puro — testável). */
export function svgMarca(width: number, height: number, linhas: string[]): string {
  const bruto = linhas.join('  ·  ');
  const texto = esc(bruto);
  // v3.210.1: o passo horizontal acompanha o tamanho do texto (vários donos não encavalam)
  const fs = Math.round(width / 62);
  const passoX = Math.max(900, Math.ceil(bruto.length * fs * 0.62) + 90);
  const fsFaixa = Math.max(9, Math.min(Math.round(width / 80), Math.floor((width * 0.96) / ((bruto.length + 62) * 0.64))));
  let tspans = '';
  for (let y = -height; y < height * 2; y += 170) for (let x = -width * 2; x < width * 2; x += passoX) tspans += `<text x="${x}" y="${y}">${texto}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <g transform="rotate(-30 ${width / 2} ${height / 2})" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fs}" font-weight="bold" fill="#0C3320" fill-opacity="0.13">${tspans}</g>
    <rect x="0" y="${height - 34}" width="${width}" height="34" fill="#0C3320" fill-opacity="0.85"/>
    <text x="${width / 2}" y="${height - 12}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fsFaixa}" fill="#C9A84C">DOCUMENTO CONFIDENCIAL — VISUALIZAÇÃO CONTROLADA ROMATEC — ${texto}</text>
  </svg>`;
}

/** Aplica a marca d'água (cliente + documento + data/hora + sessão) na página. */
export async function paginaComMarca(png: Buffer, linhas: string[], formato: 'png' | 'jpeg' = 'png'): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  const img = sharp(png);
  const { width = 1000, height = 1400 } = await img.metadata();
  const out = img.composite([{ input: Buffer.from(svgMarca(width, height, linhas)), top: 0, left: 0 }]);
  // v3.210.2: JPEG para o cliente — menor que o PNG, carrega mais rápido em internet fraca
  return formato === 'jpeg' ? out.flatten({ background: '#ffffff' }).jpeg({ quality: 84 }).toBuffer() : out.png({ compressionLevel: 8 }).toBuffer();
}
