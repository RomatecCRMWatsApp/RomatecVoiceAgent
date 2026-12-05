// RomatecMap — contas de geometria (puras, sem tela). Usadas pelo app e pelos testes (node).
(function (raiz) {
  'use strict';
  const R = 6371008.8; // raio médio da Terra (m)
  const rad = (g) => (g * Math.PI) / 180;

  /** Projeção local em metros (equiretangular) ao redor de uma origem — boa para lotes de poucos km. */
  function paraMetros(origem, p) {
    const x = rad(p.lon - origem.lon) * R * Math.cos(rad(origem.lat));
    const y = rad(p.lat - origem.lat) * R;
    return { x, y };
  }

  function distancia(a, b) {
    const dLat = rad(b.lat - a.lat); const dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /** Azimute de a para b em graus (0 = norte, sentido horário). */
  function azimute(a, b) {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }
  const PONTOS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  const direcao = (az) => PONTOS[Math.round(az / 45) % 8];

  /** Ponto dentro do polígono (ray casting). anel = [{lat, lon}, ...] */
  function dentro(p, anel) {
    let d = false;
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const a = anel[i], b = anel[j];
      if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) d = !d;
    }
    return d;
  }

  /** Menor distância (m) do ponto até a divisa (borda) do polígono. */
  function distanciaDivisa(p, anel) {
    let melhor = Infinity;
    const P = { x: 0, y: 0 };
    for (let i = 0; i < anel.length; i++) {
      const A = paraMetros(p, anel[i]); const B = paraMetros(p, anel[(i + 1) % anel.length]);
      const dx = B.x - A.x, dy = B.y - A.y; const L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / L2)) : 0;
      const d = Math.hypot(A.x + t * dx - P.x, A.y + t * dy - P.y);
      if (d < melhor) melhor = d;
    }
    return melhor;
  }

  /** Marco mais perto: { nome, metros, direcao } */
  function marcoMaisPerto(p, marcos) {
    let m = null;
    for (const v of marcos) { const d = distancia(p, v); if (!m || d < m.metros) m = { nome: v.nome, metros: d, direcao: direcao(azimute(p, v)) }; }
    return m;
  }

  /** Telhas (x,y) do mapa que cobrem a caixa, no zoom z (padrão XYZ). */
  function telhas(caixa, z) {
    const n = 2 ** z;
    const tx = (lon) => Math.floor(((lon + 180) / 360) * n);
    const ty = (lat) => Math.floor(((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) * n);
    const lista = [];
    for (let x = tx(caixa.oeste); x <= tx(caixa.leste); x++) for (let y = ty(caixa.norte); y <= ty(caixa.sul); y++) lista.push({ z, x, y });
    return lista;
  }
  /** Caixa do anel com folga em metros. */
  function caixaCom(anel, folgaM) {
    const lats = anel.map((v) => v.lat), lons = anel.map((v) => v.lon);
    const dLat = folgaM / 111320; const latM = (Math.max(...lats) + Math.min(...lats)) / 2;
    const dLon = folgaM / (111320 * Math.cos(rad(latM)));
    return { norte: Math.max(...lats) + dLat, sul: Math.min(...lats) - dLat, leste: Math.max(...lons) + dLon, oeste: Math.min(...lons) - dLon };
  }

  // CPF
  const digitos = (s) => String(s || '').replace(/\D/g, '');
  function mascaraCpf(s) {
    const d = digitos(s).slice(0, 11);
    return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  function cpfValido(s) {
    const d = digitos(s);
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const dv = (n) => { let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
  }

  const fmtM = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2).replace('.', ',')} km`);
  const fmtHa = (ha) => `${Number(ha).toFixed(4).replace('.', ',')} ha`;

  const Geo = { distancia, azimute, direcao, dentro, distanciaDivisa, marcoMaisPerto, telhas, caixaCom, digitos, mascaraCpf, cpfValido, fmtM, fmtHa };
  if (typeof module !== 'undefined' && module.exports) module.exports = Geo; else raiz.Geo = Geo;
})(typeof window !== 'undefined' ? window : globalThis);
