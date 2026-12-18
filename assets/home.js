/* Friction Index: home page. One row per chain stage: the stage name, its lead series' chart, the value in large
   type, one change phrase and an "all N" link. index.html?stage=<id> shows only that stage's cards.
   Every text is generated from data/registry.json, data/extras.json and the series files. */
(function () {
  'use strict';
  var FI = window.FI, h = FI.h, $ = FI.$, store = FI.store;

  function param(k) {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search);
    try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function chainStages() { return store.stages.filter(function (s) { return s.id !== 'context'; }); }
  function labelOf(st) { return st.id === 'context' ? 'Background' : st.label; }
  function entriesOf(id) {
    return store.entries.filter(function (e) { return id === 'context' ? !e.chain : (e.chain && e.stage === id); });
  }
  function leadOf(st) {
    var ents = entriesOf(st.id);
    return st.lead && store.byId[st.lead] ? st.lead : (ents[0] ? ents[0].id : null);
  }
  function rowHeight() { return window.innerWidth >= 760 ? 120 : 160; }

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

  function renderRows() {
    var ol = $('#chain');
    ol.textContent = '';
    var cards = [];
    chainStages().forEach(function (st) {
      var li = h('li', { class: 'stage-row', 'data-stage': st.id });
      var n = entriesOf(st.id).length;
      li.appendChild(h('div', { class: 'sr-head' }, [h('h2', { class: 'sr-name', text: labelOf(st) }),
        h('a', { class: 'sr-all', href: '?stage=' + encodeURIComponent(st.id), text: 'all ' + n + ' →' })]));
      var lead = leadOf(st);
      if (lead) {
        var c = FI.card(lead, { heading: 'h3', manual: true, noFocus: true, height: rowHeight });
        li.appendChild(c.el);
        cards.push(c);
      }
      ol.appendChild(li);
    });
    return cards;
  }

  function renderStage(st) {
    $('#chain').hidden = true;
    var view = $('#stage-view');
    view.hidden = false;
    $('#stage-h').textContent = labelOf(st);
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
      var leads = chainStages().map(leadOf).filter(Boolean);
      return FI.loadSeries(leads).then(function () {
        var cards = renderRows();
        cards.forEach(function (c) { c.start(); });
        document.documentElement.classList.add('fi-ready');
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
