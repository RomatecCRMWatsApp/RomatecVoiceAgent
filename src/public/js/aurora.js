/* aurora.js — céu de aurora animado (verde e dourado Romatec) para telas de acesso.
 * Uso:  <canvas id="aurora" class="aurora-fundo" aria-hidden="true"></canvas>
 *       const ceu = Aurora.iniciar(document.getElementById('aurora'));
 *       ceu.estado('erro');     // senha errada: aurora vermelha/laranja
 *       ceu.estado('sucesso');  // acesso liberado: aurora sobe e clareia
 *       ceu.estado('normal');
 * Respeita "reduzir movimento": desenha quadros parados e só redesenha ao trocar de estado.
 */
(function () {
  'use strict';
  var CORES = {
    normal: [[46, 224, 160], [31, 191, 106], [216, 180, 92], [64, 200, 190]],
    erro: [[235, 72, 60], [245, 120, 60], [220, 60, 90], [250, 150, 80]],
    sucesso: [[120, 255, 200], [230, 205, 120], [90, 240, 170], [255, 235, 170]]
  };
  function mistura(a, b, k) {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  function rgb(c) { return Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]); }

  function iniciar(cv) {
    var ctx = cv && cv.getContext && cv.getContext('2d');
    if (!ctx) return { estado: function () {}, parar: function () {} };
    var parado = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var ESC = 0.4; // baixa resolução: leve e já suave
    var W = 0, H = 0, raf = 0, alvo = 'normal', mix = 0, luz = 0;
    var estrelas = [];
    for (var i = 0; i < 70; i++) estrelas.push({ x: Math.random(), y: Math.random() * 0.55, r: Math.random() * 1.1 + 0.3, f: Math.random() * 6 });
    var fitas = [
      { base: 0.30, amp: 0.06, freq: 2.2, vel: 0.18, alt: 0.30, fase: 0.0, cor: 0 },
      { base: 0.38, amp: 0.05, freq: 3.1, vel: -0.14, alt: 0.24, fase: 1.7, cor: 1 },
      { base: 0.24, amp: 0.04, freq: 1.6, vel: 0.10, alt: 0.20, fase: 3.1, cor: 2 },
      { base: 0.44, amp: 0.05, freq: 2.7, vel: 0.22, alt: 0.18, fase: 4.4, cor: 3 }
    ];
    function tamanho() {
      W = Math.max(160, Math.round(cv.clientWidth * ESC));
      H = Math.max(160, Math.round(cv.clientHeight * ESC));
      cv.width = W; cv.height = H;
      if (parado) quadro(0, true);
    }
    function quadro(ms, fixo) {
      var t = ms / 1000;
      if (fixo) { mix = alvo === 'erro' ? 1 : 0; luz = alvo === 'sucesso' ? 1 : 0; }
      else { mix += ((alvo === 'erro' ? 1 : 0) - mix) * 0.08; luz += ((alvo === 'sucesso' ? 1 : 0) - luz) * 0.05; }
      var ceu = ctx.createLinearGradient(0, 0, 0, H);
      ceu.addColorStop(0, 'rgb(' + rgb([3 + luz * 40, 12 + luz * 60, 10 + luz * 45]) + ')');
      ceu.addColorStop(0.7, 'rgb(' + rgb([5 + luz * 30, 20 + luz * 45, 16 + luz * 30]) + ')');
      ceu.addColorStop(1, 'rgb(2,8,6)');
      ctx.fillStyle = ceu; ctx.fillRect(0, 0, W, H);
      for (var s = 0; s < estrelas.length; s++) {
        var e = estrelas[s];
        ctx.fillStyle = 'rgba(255,255,240,' + ((0.35 + 0.35 * Math.sin(t * 1.5 + e.f)) * (1 - luz * 0.7)) + ')';
        ctx.fillRect(e.x * W, e.y * H, e.r, e.r);
      }
      ctx.globalCompositeOperation = 'lighter';
      for (var k = 0; k < fitas.length; k++) {
        var f = fitas[k];
        var cor = rgb(mistura(mistura(CORES.normal[f.cor], CORES.erro[f.cor], mix), CORES.sucesso[f.cor], luz));
        var subida = 1 + luz * 1.6;
        for (var x = 0; x <= W; x += 2) {
          var nx = x / W;
          var y = H * (f.base + f.amp * Math.sin(nx * f.freq * Math.PI * 2 + t * f.vel * 4 + f.fase) + 0.02 * Math.sin(nx * 13 + t * 1.3));
          var forca = 0.5 + 0.5 * Math.sin(nx * 9 + t * f.vel * 6 + f.fase * 2);
          var h = H * f.alt * (0.55 + 0.45 * forca) * subida;
          var a = (0.10 + 0.22 * forca) * (1 + luz * 0.8);
          var gr = ctx.createLinearGradient(0, y, 0, y - h);
          gr.addColorStop(0, 'rgba(' + cor + ',' + a + ')');
          gr.addColorStop(0.25, 'rgba(' + cor + ',' + (a * 0.6) + ')');
          gr.addColorStop(1, 'rgba(' + cor + ',0)');
          ctx.fillStyle = gr;
          ctx.fillRect(x, y - h, 2, h + H * 0.02);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgb(4,14,10)';
      ctx.beginPath(); ctx.moveTo(0, H);
      for (var xs = 0; xs <= W; xs += 4) {
        var n2 = xs / W;
        ctx.lineTo(xs, H * (0.72 - 0.08 * Math.abs(Math.sin(n2 * 5.3 + 0.6)) - 0.05 * Math.abs(Math.sin(n2 * 11.7))));
      }
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      var lago = ctx.createLinearGradient(0, H * 0.78, 0, H);
      lago.addColorStop(0, 'rgba(' + rgb(mistura(mistura(CORES.normal[0], CORES.erro[0], mix), CORES.sucesso[0], luz)) + ',' + (0.10 + luz * 0.15) + ')');
      lago.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lago; ctx.fillRect(0, H * 0.78, W, H * 0.22);
    }
    function laco(ms) { quadro(ms, false); raf = requestAnimationFrame(laco); }
    tamanho();
    window.addEventListener('resize', tamanho);
    if (parado) quadro(0, true); else raf = requestAnimationFrame(laco);
    return {
      estado: function (novo) { alvo = novo === 'erro' || novo === 'sucesso' ? novo : 'normal'; if (parado) quadro(0, true); },
      parar: function () { cancelAnimationFrame(raf); window.removeEventListener('resize', tamanho); }
    };
  }
  window.Aurora = { iniciar: iniciar };
})();
