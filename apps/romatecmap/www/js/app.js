// RomatecMap — app do associado: entra com CPF + código no WhatsApp e mostra o próprio lote no mapa com o GPS.
// Funciona sem internet depois do primeiro acesso: o lote fica salvo no celular e o mapa pode ser baixado.
(function () {
  'use strict';
  const PRODUCAO = 'https://romatecvoiceagent-production.up.railway.app/api/romatecmap';
  const qs = new URLSearchParams(location.search);
  const API = (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(location.origin) && qs.get('api')) || PRODUCAO;
  const TELHAS = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const CACHE_TELHAS = 'rm-telhas-v1';
  const K = { token: 'rm_token', nome: 'rm_nome', lote: 'rm_lote', sol: 'rm_sol', cpf: 'rm_cpf' };
  const $ = (s) => document.querySelector(s);

  // ─── armazenamento ─────────────────────────────────────────────────────
  const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const gravar = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem espaço */ } };
  const loteSalvo = () => { try { return JSON.parse(ler(K.lote) || 'null'); } catch { return null; } };

  // ─── API ───────────────────────────────────────────────────────────────
  class ErroApi extends Error { constructor(msg, status, codigo) { super(msg); this.status = status; this.codigo = codigo; } }
  async function api(caminho, corpo) {
    const op = { method: corpo ? 'POST' : 'GET', headers: { Accept: 'application/json' } };
    if (corpo) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    const t = ler(K.token); if (t) op.headers.Authorization = 'Bearer ' + t;
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 25000); op.signal = ctl.signal;
    let r;
    try { r = await fetch(API + caminho, op); }
    catch { throw new ErroApi('Sem internet agora. Tente de novo quando tiver sinal.', 0, 'SEM_REDE'); }
    finally { clearTimeout(to); }
    let j = null; try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok) throw new ErroApi((j && j.erro) || `Erro ${r.status} — tente de novo`, r.status, j && j.codigo);
    return j;
  }

  // ─── tema sol forte ────────────────────────────────────────────────────
  function aplicarSol(on) {
    document.body.classList.toggle('sol', on);
    $('#btnSol').setAttribute('aria-pressed', String(on));
    document.querySelector('meta[name=theme-color]').content = on ? '#FFFFFF' : '#0B0F0D';
    gravar(K.sol, on ? '1' : null);
  }
  $('#btnSol').onclick = () => aplicarSol(!document.body.classList.contains('sol'));

  function pill(el, tipo, texto) { el.className = 'pill' + (el.classList.contains('mini') ? ' mini' : '') + (tipo ? ' ' + tipo : ''); el.querySelector('span').textContent = texto; }

  // ═══════════════════════════ LOGIN ═══════════════════════════
  let cpfAtual = '';
  let timerReenvio = null;
  function msgLogin(texto, ok) { const m = $('#msgLogin'); m.hidden = !texto; m.textContent = texto || ''; m.classList.toggle('ok', !!ok); }

  function mostrarLogin() {
    $('#telaMapa').hidden = true; $('#telaLogin').hidden = false;
    pararGps();
    const l = loteSalvo();
    $('#btnOffline').hidden = !(l && ler(K.token));
    if (l) $('#txtOffline').textContent = `LT-${l.lote || '—'} · ${l.nome}`;
    pill($('#pillOffline'), l ? 'ok' : '', l ? 'OFFLINE PRONTO' : 'SEM LOTE SALVO');
    pill($('#pillGnss'), '', 'GPS —');
    const cpf = ler(K.cpf); if (cpf && !$('#cpf').value) $('#cpf').value = Geo.mascaraCpf(cpf);
    passoCpf();
  }
  function passoCpf() { $('#formCpf').hidden = false; $('#formCodigo').hidden = true; $('#btnCodigo').disabled = false; }
  function passoCodigo(destino) {
    $('#formCpf').hidden = true; $('#formCodigo').hidden = false;
    $('#txtDestino').textContent = `Mandamos o código para o WhatsApp ${destino || 'cadastrado'}.`;
    $('#codigo').value = ''; $('#codigo').focus();
    let s = 60; const b = $('#btnReenviar'); b.disabled = true; clearInterval(timerReenvio);
    timerReenvio = setInterval(() => { s--; b.textContent = s > 0 ? `Reenviar em ${s}s` : 'Reenviar código'; if (s <= 0) { b.disabled = false; clearInterval(timerReenvio); } }, 1000);
  }

  $('#cpf').addEventListener('input', (e) => { e.target.value = Geo.mascaraCpf(e.target.value); msgLogin(''); });
  $('#codigo').addEventListener('input', (e) => { e.target.value = Geo.digitos(e.target.value).slice(0, 6); if (e.target.value.length === 6) $('#formCodigo').requestSubmit(); });

  async function pedirCodigo() {
    const cpf = Geo.digitos($('#cpf').value);
    if (!Geo.cpfValido(cpf)) { msgLogin('CPF inválido — confira os 11 números.'); return; }
    const b = $('#btnCodigo'); b.disabled = true; b.textContent = 'Enviando…'; msgLogin('');
    try {
      const r = await api('/codigo', { cpf });
      cpfAtual = cpf; gravar(K.cpf, cpf);
      passoCodigo(r && r.destino);
    } catch (e) { msgLogin(e.message); }
    finally { b.disabled = false; b.textContent = 'Receber código no WhatsApp'; }
  }
  $('#formCpf').addEventListener('submit', (e) => { e.preventDefault(); pedirCodigo(); });
  $('#btnReenviar').onclick = () => { $('#cpf').value = Geo.mascaraCpf(cpfAtual); pedirCodigo(); };
  $('#btnTrocarCpf').onclick = () => { clearInterval(timerReenvio); msgLogin(''); passoCpf(); $('#cpf').focus(); };

  let entrando = false;
  $('#formCodigo').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (entrando) return;
    const codigo = Geo.digitos($('#codigo').value);
    if (codigo.length !== 6) { msgLogin('Digite os 6 números do código.'); return; }
    entrando = true; const b = $('#btnEntrar'); b.disabled = true; b.textContent = 'Entrando…'; msgLogin('');
    try {
      const r = await api('/entrar', { cpf: cpfAtual, codigo });
      gravar(K.token, r.token); gravar(K.nome, r.nome);
      clearInterval(timerReenvio);
      msgLogin('Pronto! Baixando o seu lote…', true);
      const lote = await api('/meu-lote');
      gravar(K.lote, JSON.stringify(lote));
      abrirMapa(lote);
      if (lote.geometria) avisar('Dica: toque em ⋮ › “Baixar mapa” enquanto tem internet, para usar o mapa na roça sem sinal.', 9000);
    } catch (e2) {
      if (e2.codigo === 'LOTE_BLOQUEADO') { gravar(K.lote, null); gravar(K.token, null); }
      msgLogin(e2.message);
    } finally { entrando = false; b.disabled = false; b.textContent = 'Entrar'; }
  });
  $('#btnOffline').onclick = () => { const l = loteSalvo(); if (l) abrirMapa(l); };

  // ═══════════════════════════ MAPA ═══════════════════════════
  let mapa = null, camadas = null, anel = [], marcos = [], loteAtual = null;
  let pontoGps = null, circuloGps = null, idGps = null, seguir = false, ultimaPos = null;

  async function telhaDoCache(url) {
    if (!('caches' in window)) return url;
    try {
      const c = await caches.open(CACHE_TELHAS);
      let r = await c.match(url);
      if (!r) {
        const net = await fetch(url, { mode: 'cors' });
        if (!net.ok) return url;
        await c.put(url, net.clone()); r = net;
      }
      return URL.createObjectURL(await r.blob());
    } catch { return url; }
  }
  const CamadaCache = L.TileLayer.extend({
    createTile(coords, done) {
      const img = document.createElement('img'); img.alt = ''; img.setAttribute('role', 'presentation');
      telhaDoCache(this.getTileUrl(coords)).then((src) => {
        img.onload = () => done(null, img); img.onerror = () => done(new Error('telha'), img); img.src = src;
      });
      return img;
    },
  });

  function criarMapa() {
    if (mapa) return;
    mapa = L.map('mapa', { zoomControl: false, attributionControl: true, maxZoom: 21, minZoom: 5, tap: true }).setView([-4.95, -47.5], 12);
    const satelite = new CamadaCache(TELHAS, { maxNativeZoom: 18, maxZoom: 21, attribution: 'Imagem: Esri, Maxar' });
    satelite.on('tileunload', (e) => { if (e.tile && e.tile.src && e.tile.src.startsWith('blob:')) URL.revokeObjectURL(e.tile.src); });
    satelite.addTo(mapa);
    mapa.on('dragstart', () => { seguir = false; });
    mapa.on('zoomend', rotulosPorZoom);
  }
  function rotulosPorZoom() {
    const z = mapa.getZoom();
    document.querySelectorAll('.rotMarco').forEach((el) => { el.style.display = z >= 17 ? '' : 'none'; });
    document.querySelectorAll('.rotLote.viz').forEach((el) => { el.style.display = z >= 16 ? '' : 'none'; });
  }

  function desenharLote(l) {
    if (camadas) camadas.remove();
    camadas = L.layerGroup().addTo(mapa);
    const g = l.geometria;
    anel = g ? g.vertices.map((v) => ({ lat: v.lat, lon: v.lon })) : [];
    marcos = g ? g.vertices.filter((v) => v.nome) : [];
    if (!g) { mapa.setView([-4.95, -47.5], 12); return; }
    for (const v of g.vizinhos || []) {
      L.polygon(v.anel, { color: '#FFFFFF', weight: 1.2, opacity: .7, fillOpacity: .04, interactive: false }).addTo(camadas)
        .bindTooltip(`<span class="rotLote viz">LT-${String(v.lote).replace(/[<>&"]/g, '')}</span>`, { permanent: true, direction: 'center', className: 'semCaixa', interactive: false });
    }
    const pol = L.polygon(g.vertices.map((v) => [v.lat, v.lon]), { color: '#84CC16', weight: 3, fillColor: '#84CC16', fillOpacity: .16, interactive: false }).addTo(camadas);
    pol.bindTooltip(`<span class="rotLote" style="font-size:15px">LT-${String(g.lote).replace(/[<>&"]/g, '')}</span>`, { permanent: true, direction: 'center', className: 'semCaixa', interactive: false });
    for (const m of marcos) {
      L.circleMarker([m.lat, m.lon], { radius: 6, color: '#0B0F0D', weight: 2, fillColor: '#C9A84C', fillOpacity: 1, interactive: false }).addTo(camadas)
        .bindTooltip(`<span class="rotMarco">${String(m.nome).replace(/[<>&"]/g, '')}</span>`, { permanent: true, direction: 'top', offset: [0, -6], className: 'semCaixa', interactive: false });
    }
    mapa.fitBounds(pol.getBounds(), { paddingTopLeft: [20, 80], paddingBottomRight: [20, 230], maxZoom: 19 });
    setTimeout(rotulosPorZoom, 50);
  }

  function preencherPainel(l) {
    const g = l.geometria;
    $('#mTitulo').textContent = l.lote ? `LT-${l.lote}` : 'Sem lote';
    $('#mSub').textContent = [l.chacara, l.projeto].filter(Boolean).join(' · ') || l.nome;
    $('#pArea').textContent = g && g.area_ha != null ? Geo.fmtHa(g.area_ha) : '—';
    $('#pPerim').textContent = g && g.perimetro_m != null ? Geo.fmtM(g.perimetro_m) : '—';
    document.querySelector('[data-acao=organic]').hidden = !(g && g.organic);
    document.querySelector('[data-acao=offline]').hidden = !g;
  }

  function abrirMapa(l) {
    loteAtual = l;
    $('#telaLogin').hidden = true; $('#telaMapa').hidden = false;
    criarMapa(); mapa.invalidateSize();
    desenharLote(l); preencherPainel(l);
    if (!l.geometria) avisar(l.aviso || 'Seu lote ainda não está no mapa — fale com a Romatec: (99) 99181-1246', 0);
    iniciarGps();
  }

  // ─── GPS ───────────────────────────────────────────────────────────────
  const pluginGps = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Geolocation;
  async function iniciarGps() {
    pararGps();
    pill($('#pillGnss2'), 'alerta', 'GPS…');
    const op = { enableHighAccuracy: true, timeout: 30000, maximumAge: 2000 };
    const p = pluginGps();
    try {
      if (p) {
        const perm = await p.requestPermissions().catch(() => null);
        if (perm && perm.location === 'denied') { gpsNegado(); return; }
        idGps = { plugin: await p.watchPosition(op, (pos, err) => { if (err) gpsErro(err); else if (pos) novaPosicao(pos.coords); }) };
      } else if (navigator.geolocation) {
        idGps = { web: navigator.geolocation.watchPosition((pos) => novaPosicao(pos.coords), gpsErro, op) };
      } else gpsNegado();
    } catch (e) { gpsErro(e); }
  }
  function pararGps() {
    if (!idGps) return;
    if (idGps.plugin && pluginGps()) pluginGps().clearWatch({ id: idGps.plugin }).catch(() => undefined);
    if (idGps.web != null && navigator.geolocation) navigator.geolocation.clearWatch(idGps.web);
    idGps = null;
  }
  function gpsNegado() {
    pill($('#pillGnss2'), 'erro', 'SEM GPS');
    status('neutro', 'Localização desligada', 'Libere a localização do RomatecMap nas configurações do celular.');
  }
  function gpsErro(e) {
    const negado = e && (e.code === 1 || /denied|permission/i.test(String(e.message || '')));
    if (negado) { gpsNegado(); return; }
    pill($('#pillGnss2'), 'alerta', 'GPS FRACO');
    if (!ultimaPos) status('neutro', 'Procurando o GPS…', 'Fique em lugar aberto, longe de telhado.');
  }
  function status(tipo, titulo, sub) {
    const el = $('#pStatus'); el.className = 'status ' + tipo;
    el.innerHTML = ''; const b = document.createElement('b'); b.textContent = titulo; const s = document.createElement('small'); s.textContent = sub; el.append(b, s);
  }

  function novaPosicao(c) {
    const p = { lat: c.latitude, lon: c.longitude }; const prec = c.accuracy || 0;
    ultimaPos = { ...p, prec };
    pill($('#pillGnss2'), prec <= 15 ? 'ok' : 'alerta', `±${Math.round(prec)} m`);
    $('#pPrecisao').textContent = `±${Math.round(prec)} m`;
    $('#pCoord').textContent = `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
    const ll = [p.lat, p.lon];
    if (!pontoGps) {
      circuloGps = L.circle(ll, { radius: prec, color: '#38BDF8', weight: 1, fillOpacity: .12, interactive: false }).addTo(mapa);
      pontoGps = L.circleMarker(ll, { radius: 8, color: '#FFFFFF', weight: 3, fillColor: '#0EA5E9', fillOpacity: 1, interactive: false }).addTo(mapa);
    } else { pontoGps.setLatLng(ll); circuloGps.setLatLng(ll).setRadius(prec); }
    if (seguir) mapa.panTo(ll, { animate: true });

    if (anel.length >= 3) {
      const ehDentro = Geo.dentro(p, anel);
      const div = Geo.fmtM(Geo.distanciaDivisa(p, anel));
      const fraco = prec > 25 ? ` · GPS fraco (±${Math.round(prec)} m), confira de novo` : '';
      if (ehDentro) status('dentro', 'Dentro do seu lote', `Divisa mais perto: ${div}${fraco}`);
      else status('fora', 'Fora do seu lote', `Você está a ${div} da divisa${fraco}`);
      const m = Geo.marcoMaisPerto(p, marcos);
      $('#pMarco').textContent = m ? `${m.nome} · ${Geo.fmtM(m.metros)} ${m.direcao}` : '—';
    } else status('neutro', 'GPS ligado', 'Seu lote ainda não está no mapa.');
  }

  $('#btnEu').onclick = () => {
    if (!ultimaPos) { avisar('Ainda procurando o GPS — fique em lugar aberto.', 3000); return; }
    seguir = true; mapa.setView([ultimaPos.lat, ultimaPos.lon], Math.max(mapa.getZoom(), 18));
  };
  $('#btnLote').onclick = () => { seguir = false; if (loteAtual) desenharLote(loteAtual); };

  // ─── avisos e menu ─────────────────────────────────────────────────────
  let timerAviso = null;
  function avisar(texto, ms) {
    const a = $('#aviso'); a.textContent = texto; a.hidden = false; clearTimeout(timerAviso);
    if (ms) timerAviso = setTimeout(() => { a.hidden = true; }, ms);
  }
  $('#aviso').onclick = () => { $('#aviso').hidden = true; };
  $('#btnMenu').onclick = (e) => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; };
  document.addEventListener('click', (e) => { if (!$('#menu').hidden && !$('#menu').contains(e.target)) $('#menu').hidden = true; });

  async function baixarOffline() {
    if (!anel.length) return;
    if (!('caches' in window)) { avisar('Este celular não deixa guardar o mapa.', 5000); return; }
    const caixa = Geo.caixaCom(anel, 400);
    let lista = [];
    for (let z = 13; z <= 18; z++) lista = lista.concat(Geo.telhas(caixa, z));
    lista = lista.slice(0, 2500);
    const c = await caches.open(CACHE_TELHAS);
    let feitas = 0, falhas = 0;
    avisar(`Baixando o mapa: 0 de ${lista.length}…`, 0);
    const fila = lista.slice();
    async function trabalhador() {
      while (fila.length) {
        const t = fila.shift();
        const url = TELHAS.replace('{z}', t.z).replace('{y}', t.y).replace('{x}', t.x);
        try { if (!(await c.match(url))) { const r = await fetch(url, { mode: 'cors' }); if (r.ok) await c.put(url, r); else falhas++; } }
        catch { falhas++; }
        feitas++;
        if (feitas % 10 === 0 || feitas === lista.length) avisar(`Baixando o mapa: ${feitas} de ${lista.length}…`, 0);
      }
    }
    await Promise.all([trabalhador(), trabalhador(), trabalhador(), trabalhador()]);
    if (falhas > lista.length / 2) avisar('Não consegui baixar o mapa — confira a internet e tente de novo.', 6000);
    else avisar(`Mapa salvo no celular (${lista.length - falhas} partes). Agora funciona sem internet.`, 6000);
  }

  async function atualizarLote(silencioso) {
    try {
      const l = await api('/meu-lote');
      gravar(K.lote, JSON.stringify(l));
      const mudou = JSON.stringify(l.geometria) !== JSON.stringify(loteAtual && loteAtual.geometria);
      loteAtual = l; preencherPainel(l);
      if (mudou) desenharLote(l);
      if (!silencioso) avisar('Lote atualizado.', 3000);
    } catch (e) {
      if (e.status === 401 || e.codigo === 'LOTE_BLOQUEADO') {
        gravar(K.token, null);
        if (e.codigo === 'LOTE_BLOQUEADO') gravar(K.lote, null);
        mostrarLogin(); msgLogin(e.message); return;
      }
      if (!silencioso) avisar(e.message, 5000);
    }
  }

  function sair() {
    if (!confirm('Sair da conta? O mapa salvo no celular será apagado.')) return;
    [K.token, K.nome, K.lote].forEach((k) => gravar(k, null));
    if ('caches' in window) caches.delete(CACHE_TELHAS).catch(() => undefined);
    if (camadas) { camadas.remove(); camadas = null; }
    if (pontoGps) { pontoGps.remove(); circuloGps.remove(); pontoGps = circuloGps = null; }
    loteAtual = null; ultimaPos = null; anel = []; marcos = [];
    mostrarLogin();
  }

  $('#menu').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-acao]'); if (!b) return;
    $('#menu').hidden = true;
    const acao = b.dataset.acao;
    if (acao === 'offline') baixarOffline();
    else if (acao === 'organic' && loteAtual && loteAtual.geometria && loteAtual.geometria.organic) {
      const a = document.createElement('a'); a.href = loteAtual.geometria.organic; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    } else if (acao === 'atualizar') atualizarLote(false);
    else if (acao === 'sol') aplicarSol(!document.body.classList.contains('sol'));
    else if (acao === 'sair') sair();
  });

  // ─── início ────────────────────────────────────────────────────────────
  aplicarSol(ler(K.sol) === '1');
  const l0 = loteSalvo();
  if (ler(K.token) && l0) { abrirMapa(l0); if (navigator.onLine !== false) atualizarLote(true); }
  else mostrarLogin();
  window.addEventListener('online', () => { if (loteAtual && ler(K.token)) atualizarLote(true); });
})();
