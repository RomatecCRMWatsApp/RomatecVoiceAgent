// v3.238.0: efeito da senha (mesmo do CRM v1.353.0), em JS puro.
//   SenhaEfeito.pontos(input)      → senha vira pontos dourados; .ok() / .erro() / .normal()
//   SenhaEfeito.codigo(input, 6)   → código vira 6 caixinhas; mesmo .ok() / .erro() / .normal()
// .ok() devolve uma Promise que resolve depois de ~950 ms (tempo da animação) — a tela segue depois.
// O <input> continua real: gerenciador de senhas, colar, leitor de tela e o olho funcionam.
(function () {
  const ESPERA_OK = 950;
  const calmo = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SVG_OK = '<svg class="se-ok-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
  const OLHO_ABERTO = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const OLHO_FECHADO = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

  function embrulhar(input, classe) {
    const caixa = document.createElement('div');
    caixa.className = 'se-caixa se-normal ' + classe;
    // mantém margens do input (ex.: margin-top inline) na caixa
    const est = input.getAttribute('style');
    if (est && /margin/.test(est)) { caixa.style.cssText = est.split(';').filter((s) => /margin/.test(s)).join(';'); input.style.margin = '0'; }
    input.parentNode.insertBefore(caixa, input);
    caixa.appendChild(input);
    input.classList.add('se-campo');
    return caixa;
  }
  function controle(caixa, aoMudar) {
    function estado(s) {
      caixa.classList.remove('se-normal', 'se-erro', 'se-ok');
      caixa.classList.add('se-' + s);
    }
    return {
      caixa: caixa,
      normal: function () { estado('normal'); },
      erro: function () {
        estado('erro');
        caixa.classList.remove('se-balanca'); void caixa.offsetWidth; caixa.classList.add('se-balanca');
      },
      ok: function () {
        aoMudar && aoMudar(true);
        estado('ok');
        return new Promise((r) => setTimeout(r, calmo() ? 250 : ESPERA_OK));
      },
    };
  }

  function pontos(input, opcoes) {
    if (!input || input.closest('.se-caixa')) return null;
    const o = opcoes || {};
    const caixa = embrulhar(input, 'se-com-pontos');
    const camada = document.createElement('div');
    camada.className = 'se-pontos'; camada.setAttribute('aria-hidden', 'true');
    caixa.appendChild(camada);
    caixa.insertAdjacentHTML('beforeend', SVG_OK);
    const cs = getComputedStyle(input);
    camada.style.left = cs.paddingLeft;
    let olho = null;
    if (o.olho !== false) {
      caixa.classList.add('se-tem-olho');
      olho = document.createElement('button');
      olho.type = 'button'; olho.className = 'se-olho';
      olho.setAttribute('aria-label', 'Mostrar senha'); olho.innerHTML = OLHO_ABERTO;
      caixa.appendChild(olho);
      camada.style.right = '44px';
      olho.addEventListener('click', function () {
        const mostrar = input.type === 'password';
        input.type = mostrar ? 'text' : 'password';
        caixa.classList.toggle('se-com-pontos', !mostrar);
        olho.innerHTML = mostrar ? OLHO_FECHADO : OLHO_ABERTO;
        olho.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
        input.focus();
      });
    } else {
      camada.style.right = cs.paddingRight;
    }
    let preenchidoAuto = false;
    function desenhar() {
      const n = input.value.length || (preenchidoAuto ? 8 : 0);
      const cabem = Math.max(1, Math.floor((camada.clientWidth || 200) / 18));
      const mostrar = Math.min(n, cabem);
      const bolinhas = camada.querySelectorAll('i');
      for (let k = bolinhas.length; k > mostrar; k--) bolinhas[k - 1].remove();
      const cursor = camada.querySelector('.se-cursor');
      if (cursor) cursor.remove();
      for (let k = bolinhas.length; k < mostrar; k++) {
        const i = document.createElement('i'); i.style.setProperty('--i', String(k)); camada.appendChild(i);
      }
      if (document.activeElement === input) { const b = document.createElement('b'); b.className = 'se-cursor'; camada.appendChild(b); }
      caixa.classList.toggle('se-cheio', n > 0);
    }
    input.addEventListener('input', function () { preenchidoAuto = false; if (!caixa.classList.contains('se-normal')) ctl.normal(); desenhar(); });
    input.addEventListener('focus', desenhar);
    input.addEventListener('blur', desenhar);
    input.addEventListener('change', desenhar);
    // Preenchimento automático do navegador: o valor só aparece ao JS depois do primeiro toque → mostra pontos assim mesmo
    [150, 600, 1500].forEach(function (ms) {
      setTimeout(function () {
        try { if (!input.value && input.matches(':-webkit-autofill')) { preenchidoAuto = true; desenhar(); } } catch (e) { /* navegador sem :-webkit-autofill */ }
        if (input.value) desenhar();
      }, ms);
    });
    const ctl = controle(caixa);
    ctl.desenhar = desenhar;
    desenhar();
    return ctl;
  }

  function codigo(input, n) {
    if (!input || input.closest('.se-caixa')) return null;
    const N = n || 6;
    const caixa = embrulhar(input, 'se-codigo');
    const linha = document.createElement('div');
    linha.className = 'se-caixinhas'; linha.setAttribute('aria-hidden', 'true');
    for (let k = 0; k < N; k++) { const s = document.createElement('span'); s.style.setProperty('--i', String(k)); linha.appendChild(s); }
    caixa.appendChild(linha);
    caixa.insertAdjacentHTML('beforeend', SVG_OK);
    const caixas = Array.from(linha.children);
    function desenhar() {
      const v = input.value.replace(/\D/g, '').slice(0, N);
      const foco = document.activeElement === input;
      caixas.forEach(function (s, k) {
        const d = v.charAt(k);
        if (s.textContent !== d) { s.textContent = d; s.classList.toggle('cheia', !!d); if (d) { s.style.animation = 'none'; void s.offsetWidth; s.style.animation = ''; } }
        s.classList.toggle('atual', foco && k === Math.min(v.length, N - 1) && !caixa.classList.contains('se-ok'));
      });
    }
    function medirJunta() {
      // cada caixinha anda até o centro antes de sumir
      const r = linha.getBoundingClientRect(); const meio = r.left + r.width / 2;
      caixas.forEach(function (s) { const b = s.getBoundingClientRect(); s.style.setProperty('--dx', (meio - (b.left + b.width / 2)) + 'px'); });
    }
    input.addEventListener('input', function () {
      const limpo = input.value.replace(/\D/g, '').slice(0, N);
      if (limpo !== input.value) input.value = limpo;
      if (!caixa.classList.contains('se-normal')) ctl.normal();
      desenhar();
    });
    input.addEventListener('focus', desenhar);
    input.addEventListener('blur', desenhar);
    const ctl = controle(caixa, medirJunta);
    const normalOriginal = ctl.normal;
    ctl.normal = function () { normalOriginal(); desenhar(); };
    ctl.desenhar = desenhar;
    desenhar();
    return ctl;
  }

  window.SenhaEfeito = { pontos: pontos, codigo: codigo };
})();
