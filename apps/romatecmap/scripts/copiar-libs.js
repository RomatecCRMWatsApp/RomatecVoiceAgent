// Copia Leaflet e as fontes (offline) de node_modules para www/lib — roda antes do "cap sync".
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
const nm = (...p) => path.join(raiz, 'node_modules', ...p);
const destino = path.join(raiz, 'www', 'lib');
fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(path.join(destino, 'leaflet', 'images'), { recursive: true });
fs.mkdirSync(path.join(destino, 'fontes'), { recursive: true });
for (const f of ['leaflet.js', 'leaflet.css']) fs.copyFileSync(nm('leaflet', 'dist', f), path.join(destino, 'leaflet', f));
for (const f of fs.readdirSync(nm('leaflet', 'dist', 'images'))) fs.copyFileSync(nm('leaflet', 'dist', 'images', f), path.join(destino, 'leaflet', 'images', f));
const fontes = [
  ['space-grotesk', 'space-grotesk-latin-600-normal.woff2'],
  ['space-grotesk', 'space-grotesk-latin-700-normal.woff2'],
  ['inter', 'inter-latin-400-normal.woff2'],
  ['inter', 'inter-latin-500-normal.woff2'],
  ['inter', 'inter-latin-600-normal.woff2'],
  ['jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff2'],
  ['jetbrains-mono', 'jetbrains-mono-latin-600-normal.woff2'],
];
for (const [pkg, f] of fontes) {
  const orig = nm('@fontsource', pkg, 'files', f);
  if (!fs.existsSync(orig)) { console.error('Fonte não encontrada:', orig); process.exit(1); }
  fs.copyFileSync(orig, path.join(destino, 'fontes', f));
}
console.log('libs copiadas para www/lib');
