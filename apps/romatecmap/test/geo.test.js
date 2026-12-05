// node --test test/
const test = require('node:test');
const assert = require('node:assert');
const Geo = require('../www/js/geo.js');

// quadrado ~100 m x 100 m perto de Açailândia
const o = { lat: -4.95, lon: -47.5 };
const dLat = 100 / 111320, dLon = 100 / (111320 * Math.cos(o.lat * Math.PI / 180));
const anel = [o, { lat: o.lat, lon: o.lon + dLon }, { lat: o.lat + dLat, lon: o.lon + dLon }, { lat: o.lat + dLat, lon: o.lon }];

test('ponto no meio está dentro, a 50 m da divisa', () => {
  const p = { lat: o.lat + dLat / 2, lon: o.lon + dLon / 2 };
  assert.ok(Geo.dentro(p, anel));
  assert.ok(Math.abs(Geo.distanciaDivisa(p, anel) - 50) < 0.5);
});
test('ponto 20 m a oeste está fora, a 20 m da divisa', () => {
  const p = { lat: o.lat + dLat / 2, lon: o.lon - dLon / 5 };
  assert.ok(!Geo.dentro(p, anel));
  assert.ok(Math.abs(Geo.distanciaDivisa(p, anel) - 20) < 0.5);
});
test('marco mais perto e direção', () => {
  const marcos = anel.map((v, i) => ({ ...v, nome: 'M-0' + (i + 1) }));
  const m = Geo.marcoMaisPerto({ lat: o.lat - dLat / 10, lon: o.lon - dLon / 10 }, marcos);
  assert.strictEqual(m.nome, 'M-01');
  assert.strictEqual(m.direcao, 'NE');
  assert.ok(Math.abs(m.metros - 14.14) < 0.3);
});
test('CPF: máscara e dígito verificador', () => {
  assert.strictEqual(Geo.mascaraCpf('52998224725'), '529.982.247-25');
  assert.ok(Geo.cpfValido('529.982.247-25'));
  assert.ok(!Geo.cpfValido('529.982.247-24'));
  assert.ok(!Geo.cpfValido('111.111.111-11'));
});
test('telhas cobrem a caixa do lote', () => {
  const t = Geo.telhas(Geo.caixaCom(anel, 400), 18);
  assert.ok(t.length > 4 && t.length < 100, String(t.length));
  assert.ok(t.every((x) => x.z === 18));
});
test('formatos', () => {
  assert.strictEqual(Geo.fmtM(42.4), '42 m');
  assert.strictEqual(Geo.fmtM(1534), '1,53 km');
  assert.strictEqual(Geo.fmtHa(2.5), '2,5000 ha');
});
