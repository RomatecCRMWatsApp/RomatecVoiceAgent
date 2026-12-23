// v3.240.0: selo Romatec_Dev (System IA) no cantinho do sistema — leva à página de suporte da programação.
// Uso: <script src="/js/selo-dev.js" defer></script>
//   data-modo="inline" (padrão: no fim da página, sem cobrir nada) | "fixo" (preso no canto)
//   data-pos="bl|br|tl|tr" (só no modo fixo; padrão bl)   data-compacto (só o brasão, sem o nome)
(function () {
  if (document.getElementById('selo-romatec-dev')) return;
  var script = document.currentScript;
  var attr = function (n) { return script ? script.getAttribute(n) : null; };
  var fixo = attr('data-modo') === 'fixo';
  var compacto = !!(script && script.hasAttribute('data-compacto'));
  var pos = attr('data-pos') || 'bl';
  var vert = pos.charAt(0) === 't' ? 'top' : 'bottom';
  var horiz = pos.charAt(1) === 'r' ? 'right' : 'left';

  var base = 'display:inline-flex;align-items:center;gap:6px;padding:3px ' + (compacto ? '3px' : '9px') + ' 3px 3px;' +
    'border-radius:999px;background:rgba(9,16,20,.82);border:1px solid rgba(212,162,67,.45);color:#C8D1D8;' +
    'font:600 10px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;letter-spacing:.04em;text-decoration:none;' +
    'opacity:.78;transition:opacity .2s ease,transform .2s ease;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);';
  var lugar = fixo
    ? 'position:fixed;' + vert + ':max(10px,env(safe-area-inset-' + vert + '));' + horiz + ':max(10px,env(safe-area-inset-' + horiz + '));z-index:30;'
    : 'position:relative;z-index:1;margin:18px auto 4px;align-self:center;';

  var css = document.createElement('style');
  css.textContent =
    '#selo-romatec-dev{' + base + lugar + '}' +
    (fixo ? '' : '.selo-romatec-dev-linha{display:flex;justify-content:center;width:100%}') +
    '#selo-romatec-dev:hover,#selo-romatec-dev:focus-visible{opacity:1;transform:translateY(-1px)}' +
    '#selo-romatec-dev img{width:24px;height:24px;display:block}' +
    '#selo-romatec-dev b{color:#16A35A;font-weight:700}' +
    '@media print{#selo-romatec-dev,.selo-romatec-dev-linha{display:none}}';
  document.head.appendChild(css);

  var a = document.createElement('a');
  a.id = 'selo-romatec-dev';
  a.href = '/suporte';
  a.title = 'Romatec_Dev — System IA · Suporte da programação';
  a.setAttribute('aria-label', 'Suporte da programação — Romatec_Dev System IA');
  a.innerHTML = '<img src="/brand/romatec-dev/brasao-96.webp" alt="" width="24" height="24">' +
    (compacto ? '' : '<span>ROMATEC<b>_DEV</b></span>');

  function por() {
    if (fixo) { document.body.appendChild(a); return; }
    var linha = document.createElement('div');
    linha.className = 'selo-romatec-dev-linha';
    linha.appendChild(a);
    document.body.appendChild(linha);
  }
  if (document.body) por(); else document.addEventListener('DOMContentLoaded', por);
})();
