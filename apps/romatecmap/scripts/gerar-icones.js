// Gera os ícones do RomatecMap (desenho B — pino 3D vazado com "RM") a partir do SVG.
// Uso (só no PC de desenvolvimento, precisa de playwright + fonte Inter Display): node scripts/gerar-icones.js
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const raiz = path.join(__dirname, '..');

const PINO = 'M256 56 C374 56 432 140 424 228 C414 324 312 392 256 460 C200 392 98 324 88 228 C80 140 138 56 256 56Z';
const defs = `
<linearGradient id="b0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6F1E2"/><stop offset="1" stop-color="#DCD3B8"/></linearGradient>
<linearGradient id="bg" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#3FAE68"/><stop offset=".5" stop-color="#1A6B3C"/><stop offset="1" stop-color="#0A2E1C"/></linearGradient>
<linearGradient id="bl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<filter id="bs" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#0C3320" flood-opacity=".45"/></filter>
<mask id="bm"><rect x="-512" y="-512" width="1536" height="1536" fill="#fff"/><text x="256" y="262" text-anchor="middle" font-size="150" letter-spacing="-4" fill="#000">RM</text></mask>`;
const pino = `
<ellipse cx="256" cy="452" rx="110" ry="20" fill="#0C3320" opacity=".22"/>
<g filter="url(#bs)"><path mask="url(#bm)" d="${PINO}" fill="url(#bg)"/></g>
<path d="M256 74 C350 74 404 136 404 196 C336 158 184 156 108 200 C110 136 162 74 256 74Z" fill="url(#bl)" mask="url(#bm)"/>
<text x="256" y="262" text-anchor="middle" font-size="150" letter-spacing="-4" fill="none" stroke="#C9A84C" stroke-width="6">RM</text>`;

const svgs = {
  // ícone completo (loja, cabeçalho do app)
  completo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${defs}</defs><rect width="512" height="512" fill="url(#b0)"/>${pino}</svg>`,
  // ícone redondo (Android antigo)
  redondo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${defs}<clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath></defs><g clip-path="url(#c)"><rect width="512" height="512" fill="url(#b0)"/><g transform="translate(256 256) scale(.98) translate(-256 -256)">${pino}</g></g></svg>`,
  // ícone adaptável: frente (pino dentro da zona segura de 66%) e fundo creme
  frente: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${defs}</defs><g transform="translate(256 256) scale(.62) translate(-256 -256)">${pino}</g></svg>`,
  fundo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${defs}</defs><rect width="512" height="512" fill="url(#b0)"/></svg>`,
  // barra de notificação: silhueta branca com o RM vazado
  barra: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 40 432 432"><defs>${defs}</defs><path mask="url(#bm)" d="${PINO}" fill="#fff"/></svg>`,
};

const saidas = [
  ['completo', 'www/img/icone-192.png', 192],
  ['completo', 'design/icone-512.png', 512],
  ['barra', 'www/img/pino-branco.png', 96],
];
const densidades = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, f] of Object.entries(densidades)) {
  saidas.push(['completo', `design/android-res/mipmap-${d}/ic_launcher.png`, 48 * f]);
  saidas.push(['redondo', `design/android-res/mipmap-${d}/ic_launcher_round.png`, 48 * f]);
  saidas.push(['frente', `design/android-res/mipmap-${d}/ic_launcher_foreground.png`, 108 * f]);
  saidas.push(['fundo', `design/android-res/mipmap-${d}/ic_launcher_background.png`, 108 * f]);
  saidas.push(['barra', `design/android-res/drawable-${d}/ic_stat_romatecmap.png`, 24 * f]);
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [tipo, arq, px] of saidas) {
    await p.setViewportSize({ width: px, height: px });
    await p.setContent(`<html><body style="margin:0;background:transparent"><style>text{font-family:'Inter Display';font-weight:900}svg{display:block}</style>${svgs[tipo].replace('<svg ', `<svg width="${px}" height="${px}" `)}</body></html>`);
    const destino = path.join(raiz, arq);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    await p.screenshot({ path: destino, omitBackground: true });
  }
  fs.writeFileSync(path.join(raiz, 'design', 'icone-b.svg'), svgs.completo);
  await b.close();
  console.log(`${saidas.length} ícones gerados`);
})().catch((e) => { console.error(e); process.exit(1); });
