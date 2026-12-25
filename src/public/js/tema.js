// v3.241.0: tema claro/escuro da ZAYRA + chave de vidro (sol/lua), mesmo padrão do CRM (ChaveTema.tsx).
// Carregar no <head> SEM defer (aplica o tema antes da primeira pintura, sem piscar):
//   <script src="/js/tema.js"></script>
// A chave aparece em todo elemento com o atributo data-chave-tema.
(function () {
  var CHAVE = 'zayra.tema';
  var html = document.documentElement;

  function ler() {
    try { return localStorage.getItem(CHAVE) === 'claro' ? 'claro' : 'escuro'; } catch (e) { return 'escuro'; }
  }
  function aplicar(tema) {
    if (tema === 'claro') html.setAttribute('data-tema', 'claro'); else html.removeAttribute('data-tema');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      if (!meta.getAttribute('data-escuro')) meta.setAttribute('data-escuro', meta.getAttribute('content') || '#0a0e0a');
      meta.setAttribute('content', tema === 'claro' ? '#F4F6F2' : meta.getAttribute('data-escuro'));
    }
  }
  aplicar(ler());

  var SOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var LUA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  function atualizar(btn) {
    var claro = html.getAttribute('data-tema') === 'claro';
    if (claro) btn.setAttribute('data-claro', ''); else btn.removeAttribute('data-claro');
    btn.setAttribute('aria-checked', claro ? 'false' : 'true');
    btn.setAttribute('aria-label', claro ? 'Tema claro. Tocar para escuro' : 'Tema escuro. Tocar para claro');
    btn.title = claro ? 'Tema claro' : 'Tema escuro';
    btn.querySelector('.gota').innerHTML = claro ? SOL : LUA;
  }

  function montar(lugar) {
    if (lugar.querySelector('.ct')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ct';
    btn.setAttribute('role', 'switch');
    btn.innerHTML = SOL + LUA + '<span class="gota" aria-hidden="true"></span>';
    atualizar(btn);
    btn.addEventListener('click', function () {
      var novo = html.getAttribute('data-tema') === 'claro' ? 'escuro' : 'claro';
      try { localStorage.setItem(CHAVE, novo); } catch (e) { /* sem armazenamento: vale só nesta tela */ }
      aplicar(novo);
      document.querySelectorAll('.ct').forEach(atualizar);
      try { window.dispatchEvent(new CustomEvent('zayra:tema', { detail: { tema: novo } })); } catch (e) { /* navegador antigo */ }
    });
    lugar.appendChild(btn);
  }

  function montarTodas() { document.querySelectorAll('[data-chave-tema]').forEach(montar); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montarTodas); else montarTodas();

  // outra aba mudou o tema → acompanha
  window.addEventListener('storage', function (e) {
    if (e.key !== CHAVE) return;
    aplicar(ler());
    document.querySelectorAll('.ct').forEach(atualizar);
  });

  window.ZayraTema = { montar: montar, aplicar: aplicar, atual: function () { return html.getAttribute('data-tema') === 'claro' ? 'claro' : 'escuro'; } };
})();
