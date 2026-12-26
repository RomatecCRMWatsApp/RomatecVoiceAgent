/* menu-lateral.js — v3.222.0: navegação da Gestão de Obras no padrão do CRM Romatec.
 *  - Computador (>= 900 px): menu lateral flutuante, em grupos recolhíveis, com busca; pode recolher só nos ícones.
 *  - Celular: barra do topo (☰ + título da tela) que abre a gaveta com a mesma busca e os mesmos grupos,
 *    e barra fixa embaixo (Painel · Obras · Buscar · Financeiro · Atualizar).
 * As abas antigas (.container > .tabs) continuam no HTML, escondidas: o menu só aciona o clique delas,
 * então render(), badges offline e permissões seguem iguais. Itens novos de aba entram sozinhos em "Outros".
 */
(function () {
  'use strict';
  var GRUPOS = [
    { id: '', titulo: '' },
    { id: 'obras', titulo: 'Obras', icone: '🏗️' },
    { id: 'financeiro', titulo: 'Financeiro', icone: '💰' },
    { id: 'equipe', titulo: 'Equipe', icone: '👷' },
    { id: 'comercial', titulo: 'Comercial', icone: '🤝' },
    { id: 'topografia', titulo: 'Topografia e projetos', icone: '📐' },
    { id: 'sistema', titulo: 'Sistema', icone: '⚙️' },
    { id: 'outros', titulo: 'Outros', icone: '📁' }
  ];
  // aba -> [grupo, ícone, rótulo opcional] (sem rótulo, usa o texto do próprio botão da aba)
  var MAPA = {
    dashboard: ['', '🏠'],
    obras: ['obras', '🏗️'], 'diario-obra': ['obras', '📔'], checklist: ['obras', '📋'], vto: ['obras', '🔍'],
    vta: ['obras', '📏', 'Vistoria As-Built (VTA)'],
    inventario: ['obras', '🗃️'], entrega: ['obras', '📦'], prontuario: ['obras', '🗂️'], galeria: ['obras', '📷'],
    financeiro: ['financeiro', '💰'], despesas: ['financeiro', '🧾'], materiais: ['financeiro', '🧱'],
    recibos: ['financeiro', '📜'], notas: ['financeiro', '🧾'],
    equipe: ['equipe', '👷'], marcar: ['equipe', '🗓️'], folha: ['equipe', '📊'], maoobra: ['equipe', '🧾'],
    proposta: ['comercial', '📝'], 'propostas-seguras': ['comercial', '🔒'], diligencias: ['comercial', '📅'],
    laudos: ['topografia', '📐'], loteamentos: ['topografia', '🏘️'], 'gestao-pa': ['topografia', '🌾'],
    calculos: ['topografia', '🧮'], memoriais: ['topografia', '📐'],
    config: ['sistema', '⚙️']
  };
  // Ações que hoje ficam soltas no cabeçalho
  var ACOES = [
    { chave: 'materiais-autorizacoes', rotulo: 'Pedidos de material (autorizações)', icone: '📦', grupo: 'obras', href: '/materiais-obra.html' },
    { chave: 'termos-abertos', rotulo: 'Termos com link aberto', icone: '🔗', grupo: 'comercial', href: '/termos-abertos.html' }, // v3.243.0
    { chave: 'whatsapp-oficial', rotulo: 'WhatsApp oficial', icone: '💬', grupo: 'sistema', href: '/whatsapp-oficial.html' },
    { chave: 'certs', rotulo: 'Certificados digitais', icone: '🔏', grupo: 'sistema', clicar: '#btnCertsDigitais' },
    { chave: 'admin', rotulo: 'Acesso admin (CEO)', icone: '🔒', grupo: 'sistema', clicar: '#btnCeoToken' }
  ];
  var BARRA = [
    { chave: 'dashboard', rotulo: 'Painel', icone: '🏠' },
    { chave: 'obras', rotulo: 'Obras', icone: '🏗️' },
    { chave: '#buscar', rotulo: 'Buscar', icone: '🔍', centro: true },
    { chave: 'financeiro', rotulo: 'Financeiro', icone: '💰' },
    { chave: '#atualizar', rotulo: 'Atualizar', icone: '🔄' }
  ];

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var semAcento = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var pref = {
    ler: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    gravar: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem storage */ } }
  };

  var tabsBox, itens = [], abertos = pref.ler('zm.grupos', []), recolhido = !!pref.ler('zm.recolhido', false);
  var rail, gaveta, barra, topo, ultimoFoco = null;

  function rotuloDaAba(t) {
    var txt = '';
    t.childNodes.forEach(function (n) { if (n.nodeType === 3) txt += n.textContent; else if (!(n.classList && n.classList.contains('offline-badge'))) txt += n.textContent; });
    return txt.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
  }

  function montarItens() {
    itens = [];
    Array.prototype.forEach.call(tabsBox.querySelectorAll('.tab'), function (t) {
      var chave = t.dataset.tab || (t.getAttribute('href') === '/propostas-seguras.html' ? 'propostas-seguras' : (t.getAttribute('href') || '').replace(/\W+/g, '-'));
      var m = MAPA[chave] || ['outros', '•'];
      itens.push({ chave: chave, rotulo: m[2] || rotuloDaAba(t), icone: m[1], grupo: m[0], tab: t });
    });
    ACOES.forEach(function (a) { itens.push(Object.assign({}, a)); });
  }

  function estado(it) {
    var t = it.tab;
    return {
      ativo: !!(t && t.classList.contains('active')),
      oculto: !!(t && (t.hidden || t.style.display === 'none')),
      badge: t ? (Array.prototype.map.call(t.querySelectorAll('.offline-badge'), function (b) { return b.textContent; }).join(' ')) : ''
    };
  }

  function htmlItem(it, compacto) {
    var e = estado(it);
    if (e.oculto) return '';
    return '<button type="button" class="zm-item' + (e.ativo ? ' on' : '') + '" data-chave="' + esc(it.chave) + '"' +
      (e.ativo ? ' aria-current="page"' : '') + (compacto ? ' title="' + esc(it.rotulo) + '" aria-label="' + esc(it.rotulo) + '"' : '') + '>' +
      '<span class="zm-ic" aria-hidden="true">' + it.icone + '</span>' +
      (compacto ? '' : '<span class="zm-tx">' + esc(it.rotulo) + '</span>') +
      (e.badge ? '<span class="zm-badge">' + esc(e.badge) + '</span>' : '') + '</button>';
  }

  function htmlNav(busca, compacto) {
    var termo = semAcento((busca || '').trim());
    if (termo) {
      var achados = itens.filter(function (it) { return semAcento(it.rotulo).indexOf(termo) >= 0; });
      return achados.length ? achados.map(function (it) { return htmlItem(it, false); }).join('')
        : '<p class="zm-vazio">Nenhum recurso com “' + esc(busca) + '”.</p>';
    }
    return GRUPOS.map(function (g) {
      var doGrupo = itens.filter(function (it) { return it.grupo === g.id && !estado(it).oculto; });
      if (!doGrupo.length) return '';
      if (compacto) return '<div class="zm-sep"></div>' + doGrupo.map(function (it) { return htmlItem(it, true); }).join('');
      if (!g.id) return doGrupo.map(function (it) { return htmlItem(it, false); }).join('');
      var temAtual = doGrupo.some(function (it) { return estado(it).ativo; });
      var aberto = temAtual || abertos.indexOf(g.id) >= 0;
      return '<div class="zm-grupo">' +
        '<button type="button" class="zm-gtit' + (temAtual ? ' atual' : '') + '" data-grupo="' + g.id + '" aria-expanded="' + aberto + '"' + (temAtual ? ' disabled' : '') + '>' +
        '<span class="zm-ic" aria-hidden="true">' + g.icone + '</span><span class="zm-tx">' + esc(g.titulo) + '</span><span class="zm-seta' + (aberto ? '' : ' fechada') + '" aria-hidden="true">▾</span></button>' +
        (aberto ? '<div class="zm-gitens">' + doGrupo.map(function (it) { return htmlItem(it, false); }).join('') + '</div>' : '') + '</div>';
    }).join('');
  }

  function marca(compacto) {
    var titulo = ($('#brandTitle') && $('#brandTitle').textContent.trim()) || 'Gestão de Obras';
    return '<div class="zm-marca"><img src="/logo_R-removebg-preview.png" alt="">' +
      (compacto ? '' : '<div><b>' + esc(titulo) + '</b><small>ZAYRA · Romatec</small></div>') + '</div>';
  }
  function rodape(compacto) {
    var b = function (cls, attr, ic, tx) { return '<' + (attr.indexOf('href') === 0 ? 'a ' : 'button type="button" ') + attr + ' class="zm-item ' + cls + '"' + (compacto ? ' title="' + tx + '" aria-label="' + tx + '"' : '') + '><span class="zm-ic" aria-hidden="true">' + ic + '</span>' + (compacto ? '' : '<span class="zm-tx">' + tx + '</span>') + '</' + (attr.indexOf('href') === 0 ? 'a' : 'button') + '>'; };
    // v3.240.0: selo Romatec_Dev no rodapé do menu → página de suporte da programação
    var dev = b('zm-dev', 'href="/suporte"', '<img src="/brand/romatec-dev/brasao-96.webp" alt="" width="20" height="20" style="width:20px;height:20px;display:block">', 'Suporte da programação');
    return '<div class="zm-rodape">' + b('', 'href="/"', '💬', 'ZAYRA Chat') + dev + b('zm-sair', 'data-acao="sair"', '🚪', 'Sair') + '</div>';
  }

  function irPara(chave) {
    var it = itens.filter(function (x) { return x.chave === chave; })[0];
    if (!it) return;
    fecharGaveta(false);
    if (it.tab) { it.tab.click(); if (!it.tab.dataset.tab) return; }
    else if (it.href) { location.href = it.href; return; }
    else if (it.clicar) { var alvo = $(it.clicar); if (alvo) alvo.click(); return; }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function ligarNav(box, inputBusca, compacto) {
    box.onclick = function (ev) {
      var g = ev.target.closest('[data-grupo]');
      if (g) {
        var id = g.dataset.grupo;
        if (recolhido && box === $('.zm-nav', rail)) return;
        abertos = abertos.indexOf(id) >= 0 ? abertos.filter(function (x) { return x !== id; }) : abertos.concat(id);
        pref.gravar('zm.grupos', abertos); desenhar(); return;
      }
      var i = ev.target.closest('[data-chave]');
      if (i) irPara(i.dataset.chave);
    };
    if (inputBusca) {
      inputBusca.oninput = function () { box.innerHTML = htmlNav(inputBusca.value, compacto); };
      inputBusca.onkeydown = function (ev) {
        if (ev.key === 'Escape') { inputBusca.value = ''; box.innerHTML = htmlNav('', compacto); }
        if (ev.key === 'Enter') { var p = box.querySelector('[data-chave]'); if (p) irPara(p.dataset.chave); }
      };
    }
  }

  function montarRail() {
    rail = document.createElement('aside');
    rail.id = 'zm-rail'; rail.setAttribute('aria-label', 'Menu lateral');
    document.body.appendChild(rail);
  }
  function desenharRail() {
    var busca = $('.zm-busca input', rail);
    var valor = busca ? busca.value : '';
    rail.classList.toggle('recolhido', recolhido);
    document.body.classList.toggle('zm-recolhido', recolhido);
    rail.innerHTML = '<div class="zm-topo">' + marca(recolhido) +
      '<button type="button" class="zm-recolher" aria-label="' + (recolhido ? 'Abrir menu' : 'Recolher menu') + '" title="' + (recolhido ? 'Abrir menu' : 'Recolher menu') + '">' + (recolhido ? '»' : '«') + '</button></div>' +
      (recolhido ? '' : '<label class="zm-busca"><span class="zm-sr">Pesquisar recursos do menu</span><input type="search" placeholder="🔍 Pesquisar recursos" value="' + esc(valor) + '"></label>') +
      '<nav class="zm-nav" aria-label="Menu principal">' + htmlNav(valor, recolhido) + '</nav>' + rodape(recolhido);
    $('.zm-recolher', rail).onclick = function () { recolhido = !recolhido; pref.gravar('zm.recolhido', recolhido); desenharRail(); };
    ligarNav($('.zm-nav', rail), $('.zm-busca input', rail), recolhido);
    ligarRodape(rail);
  }

  function ligarRodape(raiz) {
    var s = $('[data-acao="sair"]', raiz);
    if (s) s.onclick = function () { var b = $('#btnSairHeader'); if (b) b.click(); else location.href = '/login'; };
  }

  function montarGaveta() {
    gaveta = document.createElement('div');
    gaveta.id = 'zm-gaveta'; gaveta.hidden = true;
    gaveta.innerHTML = '<div class="zm-fundo" data-fechar></div>' +
      '<aside class="zm-caixa" role="dialog" aria-modal="true" aria-label="Menu">' +
      '<div class="zm-topo">' + marca(false) + '<button type="button" class="zm-fechar" data-fechar aria-label="Fechar menu">✕</button></div>' +
      '<label class="zm-busca"><span class="zm-sr">Pesquisar recursos do menu</span><input type="search" placeholder="🔍 Pesquisar recursos"></label>' +
      '<nav class="zm-nav" aria-label="Menu principal"></nav>' + rodape(false) + '</aside>';
    document.body.appendChild(gaveta);
    gaveta.addEventListener('click', function (ev) { if (ev.target.closest('[data-fechar]')) fecharGaveta(true); });
    ligarNav($('.zm-nav', gaveta), $('.zm-busca input', gaveta), false);
    ligarRodape(gaveta);
    document.addEventListener('keydown', function (ev) {
      if (gaveta.hidden) return;
      if (ev.key === 'Escape') { ev.preventDefault(); fecharGaveta(true); return; }
      if (ev.key !== 'Tab') return;
      var f = Array.prototype.filter.call(gaveta.querySelectorAll('button:not([disabled]), a[href], input'), function (el) { return el.offsetParent !== null; });
      if (!f.length) return;
      if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
    });
  }
  function abrirGaveta(focarBusca) {
    ultimoFoco = document.activeElement;
    var inp = $('.zm-busca input', gaveta); inp.value = '';
    $('.zm-nav', gaveta).innerHTML = htmlNav('', false);
    gaveta.hidden = false; document.body.classList.add('zm-travado');
    var bt = $('#zm-abrir'); if (bt) bt.setAttribute('aria-expanded', 'true');
    setTimeout(function () { (focarBusca ? inp : $('.zm-fechar', gaveta)).focus(); }, 30);
  }
  function fecharGaveta(devolverFoco) {
    if (!gaveta || gaveta.hidden) return;
    gaveta.hidden = true; document.body.classList.remove('zm-travado');
    var bt = $('#zm-abrir'); if (bt) bt.setAttribute('aria-expanded', 'false');
    if (devolverFoco && ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  }

  function montarTopo() {
    topo = document.createElement('div');
    topo.id = 'zm-topo';
    topo.innerHTML = '<button type="button" id="zm-abrir" aria-label="Abrir menu" aria-expanded="false" aria-controls="zm-gaveta">☰</button>' +
      '<button type="button" class="zm-logo" aria-label="Ir para o Painel"><img src="/logo_R-removebg-preview.png" alt=""></button>' +
      '<p class="zm-titulo" aria-live="polite">Painel</p>';
    var c = $('.container'); c.insertBefore(topo, c.firstChild);
    $('#zm-abrir').onclick = function () { abrirGaveta(false); };
    $('.zm-logo', topo).onclick = function () { irPara('dashboard'); };
  }

  function montarBarra() {
    barra = document.createElement('nav');
    barra.id = 'zm-barra'; barra.setAttribute('aria-label', 'Atalhos');
    document.body.appendChild(barra);
    barra.onclick = function (ev) {
      var b = ev.target.closest('[data-barra]'); if (!b) return;
      var k = b.dataset.barra;
      if (k === '#buscar') { abrirGaveta(true); return; }
      if (k === '#atualizar') {
        if (typeof window.forcarUpdate === 'function') window.forcarUpdate(); else location.reload();
        return;
      }
      irPara(k);
    };
  }
  function desenharBarra() {
    barra.innerHTML = BARRA.map(function (b) {
      var it = itens.filter(function (x) { return x.chave === b.chave; })[0];
      var on = it && estado(it).ativo;
      if (b.centro) return '<button type="button" class="zm-fab" data-barra="' + b.chave + '" aria-label="Buscar telas da Gestão de Obras"><span aria-hidden="true">' + b.icone + '</span></button>';
      return '<button type="button" class="zm-tab' + (on ? ' on' : '') + '" data-barra="' + b.chave + '"' + (on ? ' aria-current="page"' : '') + '><span class="zm-ic" aria-hidden="true">' + b.icone + '</span><span>' + b.rotulo + '</span></button>';
    }).join('');
  }

  function desenhar() {
    montarItens();
    desenharRail();
    if (!gaveta.hidden) { var inp = $('.zm-busca input', gaveta); $('.zm-nav', gaveta).innerHTML = htmlNav(inp.value, false); }
    desenharBarra();
    var at = itens.filter(function (it) { return estado(it).ativo; })[0];
    var t = $('.zm-titulo', topo); if (t) t.textContent = at ? at.rotulo : 'Gestão de Obras';
  }

  function iniciar() {
    tabsBox = $('.container > .tabs');
    if (!tabsBox || document.getElementById('zm-rail')) return;
    document.body.classList.add('zm-on');
    montarItens(); montarRail(); montarGaveta(); montarTopo(); montarBarra();
    desenhar();
    // Aba ativa e badges offline mudam por fora (render(), atualizarBadgesOffline): redesenha junto
    var agendado = 0;
    new MutationObserver(function () {
      if (agendado) return;
      agendado = requestAnimationFrame(function () { agendado = 0; desenhar(); });
    }).observe(tabsBox, { attributes: true, attributeFilter: ['class', 'style', 'hidden'], childList: true, subtree: true });
    var bt = $('#brandTitle');
    if (bt) new MutationObserver(function () { desenharRail(); }).observe(bt, { childList: true, characterData: true, subtree: true });
    // Atalho de busca: "/" ou Ctrl+K (fora de campos de texto)
    document.addEventListener('keydown', function (ev) {
      var tg = ev.target, digitando = tg && (tg.isContentEditable || /^(input|textarea|select)$/i.test(tg.tagName));
      if ((ev.key === '/' && !digitando) || ((ev.ctrlKey || ev.metaKey) && (ev.key === 'k' || ev.key === 'K'))) {
        ev.preventDefault();
        if (window.matchMedia('(min-width: 900px)').matches) {
          if (recolhido) { recolhido = false; pref.gravar('zm.recolhido', false); desenharRail(); }
          var i = $('.zm-busca input', rail); if (i) i.focus();
        } else abrirGaveta(true);
      }
    });
    window.addEventListener('resize', function () { if (window.matchMedia('(min-width: 900px)').matches) fecharGaveta(false); });
  }

  window.ZayraMenu = { iniciar: iniciar, abrir: function () { abrirGaveta(false); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
