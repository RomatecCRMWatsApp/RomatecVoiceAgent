// v3.236.0: superfície líquida das telas de acesso — mola amortecida a 120 Hz.
// Precisa de <main id="cartao"> com <canvas id="liquido"> e <section class="painel">.
window.Liquido = (function () {
  const cv = document.getElementById('liquido');
  const card = document.getElementById('cartao');
  const ctx = cv.getContext('2d');
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 56, DT = 1 / 120;
  const nos = Array.from({ length: N }, () => ({ x: 0, v: 0 }));
  let W = 0, H = 0, dpr = 1, vertical = true, base = 0, alvoBase = 0, t = 0, ultimo = 0, acum = 0;
  let corA = '#138a50', corB = '#06402a', alvoCor = 0, cor = 0; // 0 = verde Romatec, 1 = erro
  const ponteiro = { u: -1, forca: 0 };

  function medir() {
    const r = card.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    // v3.235.1: so redimensiona o canvas quando o tamanho muda de verdade
    if (!(Math.abs(r.width - W) < 1 && Math.abs(r.height - H) < 1 && W)) {
      W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    vertical = window.innerWidth > 720;
    const painel = card.querySelector('.painel').getBoundingClientRect();
    alvoBase = vertical ? painel.width : painel.height;
    if (!base) base = alvoBase;
    if (document.body.classList.contains('sucesso')) alvoBase = (vertical ? W : H) + 80;
  }
  function relax(no, esq, dir, forcing) {
    const laplacian = esq + dir - 2 * no.x;
    const force = forcing - 70 * no.x + 210 * laplacian;
    no.v += (force - 10.5 * no.v) * DT;
    no.x += no.v * DT;
  }
  function passo() {
    t += DT;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      let f = calmo ? 900 * Math.sin(u * 3.1) : 1500 * Math.sin(u * 5.2 + t * 1.1) + 700 * Math.sin(u * 11.3 - t * 1.7) + 380 * Math.sin(u * 2.1 + t * .6);
      if (ponteiro.forca && ponteiro.u >= 0) f += ponteiro.forca * Math.exp(-Math.pow((u - ponteiro.u) / .08, 2));
      const esq = i > 0 ? nos[i - 1].x : nos[i].x, dir = i < N - 1 ? nos[i + 1].x : nos[i].x;
      relax(nos[i], esq, dir, f);
    }
    ponteiro.forca *= .96;
    base += (alvoBase - base) * (document.body.classList.contains('sucesso') ? .035 : .2);
    cor += (alvoCor - cor) * .06;
  }
  function mistura(a, b, k) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const c = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k));
    return 'rgb(' + c.join(',') + ')';
  }
  function desenhar() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const L = vertical ? H : W;
    const pts = nos.map((n, i) => {
      const s = (i / (N - 1)) * L, d = base + n.x * .9;
      return vertical ? [d, s] : [s, d];
    });
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    if (vertical) ctx.lineTo(0, H); else ctx.lineTo(W, 0);
    ctx.closePath();
    const g = vertical ? ctx.createLinearGradient(0, 0, base, H) : ctx.createLinearGradient(0, 0, W, base);
    g.addColorStop(0, mistura(corA, '#b8452f', cor));
    g.addColorStop(1, mistura(corB, '#5a160c', cor));
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(0, 255, 136, .28)'; ctx.shadowBlur = 28;
    ctx.fill();
    ctx.shadowBlur = 0;
    // fio dourado na crista da onda
    ctx.strokeStyle = 'rgba(232, 207, 138, .85)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  }
  function quadro(ms) {
    if (!ultimo) ultimo = ms;
    acum += Math.min(.1, (ms - ultimo) / 1000); ultimo = ms;
    while (acum >= DT) { passo(); acum -= DT; }
    desenhar();
    requestAnimationFrame(quadro);
  }
  // Mexer o dedo/mouse perto da borda empurra a onda
  card.addEventListener('pointermove', function (e) {
    if (calmo || e.pointerType === 'touch') return; // v3.235.1: rolar o dedo no celular nao sacode a onda
    const r = card.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const dist = vertical ? Math.abs(x - base) : Math.abs(y - base);
    if (dist > 90) return;
    ponteiro.u = vertical ? y / r.height : x / r.width;
    ponteiro.forca = (vertical ? e.movementX : e.movementY) * 260 || ponteiro.forca;
  });
  function onda(forca, u) { ponteiro.u = u == null ? .5 : u; ponteiro.forca = forca; }
  if (window.ResizeObserver) new ResizeObserver(medir).observe(card); else window.addEventListener('resize', medir);
  medir();
  requestAnimationFrame(quadro);
  return {
    estado: function (s) {
      if (s === 'erro') { alvoCor = 1; onda(-9000, .45); }
      else if (s === 'sucesso') { alvoCor = 0; medir(); onda(6000, .5); }
      else { alvoCor = 0; }
    },
    onda: onda,
  };
})();

// Relógio + data do painel (se a tela tiver #relogio e #data)
(function () {
  const r = document.getElementById('relogio'), d = document.getElementById('data');
  if (!r || !d) return;
  function atualizar() {
    const agora = new Date();
    const p = (n) => String(n).padStart(2, '0');
    r.textContent = p(agora.getHours()) + ':' + p(agora.getMinutes()) + ':' + p(agora.getSeconds());
    const t = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    d.textContent = t.charAt(0).toUpperCase() + t.slice(1);
  }
  atualizar();
  setInterval(atualizar, 1000);
})();
