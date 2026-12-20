/* Friction Index: index.html. With no ?stage= it is the home page (home.js draws it); index.html?stage=<id> shows
   only that stage's cards. This file loads the registry, picks the view and draws the stage view. The home page's
   scripts (assets/tilemap.js, assets/home.js) are fetched only when the home page is the view.
   Every text is generated from data/registry.json, data/extras.json and the series files. */
(function () {
  'use strict';
  var FI = window.FI, h = FI.h, $ = FI.$, store = FI.store;

  function param(k) {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search);
    try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function labelOf(st) { return st.id === 'context' ? 'Background' : st.label; }
  function entriesOf(id) {
    return store.entries.filter(function (e) { return !e.section && (id === 'context' ? !e.chain : (e.chain && e.stage === id)); });
  }
  /* which view is on screen (view.js named it from the address before the registry was read) */
  function setView(name) {
    var c = document.documentElement.classList;
    c.toggle('home', name === 'home');
    c.toggle('stage', name === 'stage');
  }

  /* the home page's scripts, in order, once */
  // These two attributes are versioned by the same public build as normal script URLs.
  var loader = document.currentScript;
  var homeScripts = [loader.dataset.mapSrc, loader.dataset.homeSrc];
  var homeJob = null;
  function loadHome() {
    if (homeJob) { return homeJob; }
    homeJob = Promise.all(homeScripts.map(function (src) {
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = FI.ROOT + src;
        s.async = false;
        s.onload = resolve;
        s.onerror = function () { reject(new Error('a script could not be loaded')); };
        document.body.appendChild(s);
      });
    }));
    return homeJob;
  }
  if (document.documentElement.classList.contains('home')) { loadHome(); }

  /* the description line is the page's meta description */
  (function () {
    var md = document.querySelector('meta[name="description"]'), sd = document.getElementById('site-desc');
    if (sd && md) { sd.textContent = md.getAttribute('content') || ''; }
  })();

  function footer() {
    var n = entriesOf('context').length;
    var slot = $('#foot-extra');
    if (!slot || !n) { return; }
    /* the separator travels with the link so a wrapped line never ends in a dot */
    slot.textContent = ' ';
    slot.appendChild(h('span', { class: 'nowrap' }, ['· ', h('a', { href: '?stage=context', text: 'Background (' + n + ')' })]));
  }

  function renderStage(st) {
    var view = $('#stage-view');
    view.hidden = false;
    $('#stage-h').textContent = labelOf(st);
    /* a stage page belongs to Charts but is not the page that link opens */
    var cur = $('.site-nav a[aria-current]');
    if (cur) { cur.setAttribute('aria-current', 'true'); }
    document.title = labelOf(st) + ' · Friction Index';
    var inStage = function (x) { return st.id === 'context' ? !x.chain : (x.chain && x.stage === st.id); };
    var links = [];
    if (store.items.some(function (x) { return x.kind === 'geo' && inStage(x); })) { links.push(h('a', { href: 'state.html', text: 'By state' })); }
    if (store.items.some(function (x) { return /^intl_/.test(x.kind) && inStage(x); })) { links.push(h('a', { href: 'world.html', text: 'By country' })); }
    var ll = $('#stage-links');
    if (links.length) {
      ll.hidden = false;
      links.forEach(function (a, i) { if (i) { ll.appendChild(document.createTextNode(' · ')); } ll.appendChild(a); });
    }
    var grid = h('div', { class: 'grid' });
    $('#sections').appendChild(grid);
    var cards = entriesOf(st.id).map(function (e) {
      var c = FI.shell(e.id);
      grid.appendChild(c.el);
      return c;
    });
    /* the stage's link list is one item of the grid, after the first card: a phone's first screen leads with a chart;
       from 600 px wide it is placed above the cards (style.css) */
    var lh = $('#stage-list');
    if (lh && cards.length) { grid.insertBefore(lh, grid.children[1] || null); }
    return cards;
  }

  function boot() {
    FI.readHash();
    var want = param('stage');
    FI.loadCore({ series: false, extras: true }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      footer();
      var st = want ? store.stages.filter(function (s) { return s.id === want; })[0] : null;
      if (st) {
        setView('stage');
        var shells = renderStage(st);
        /* the stage's link lists (newest publications), above the cards */
        var listJob = window.FIList ? window.FIList.mount($('#stage-list'), window.FIList.lists().filter(function (x) { return x.chain && x.stage === st.id; }), { heading: 'h3' }) : null;
        return Promise.all([listJob, FI.loadSeries(shells.map(function (c) { return c.id; }))]).then(function () {
          shells.forEach(function (old) {
            var c = FI.card(old.id);
            old.el.parentNode.replaceChild(c.el, old.el);
          });
          document.documentElement.classList.add('fi-ready');
        });
      }
      /* no stage, or a stage the registry does not have: the home page */
      setView('home');
      return loadHome().then(function () { return window.FIHome.render(); });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
