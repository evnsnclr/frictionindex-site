/* Friction Index: world page. A table of the measures that have a US value (value and place, from
   data/analysis/intl_us_rank.json), each linking to its card; the cards two-up on wide screens; single-country
   files in one closed "Other countries" disclosure. All text is computed from the files. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store;
  var CARD_KINDS = ['intl_compare', 'intl_cross_section'];

  function stageIndex(it) {
    var ids = store.stages.map(function (s) { return s.id; });
    return it.chain ? ids.indexOf(it.stage) : 99;
  }

  function usTable(d, items) {
    if (!FI.isObj(d) || !Array.isArray(d.files)) { return; }
    var ids = items.map(function (x) { return x.id; });
    var rows = d.files.filter(function (r) { return FI.isObj(r) && ids.indexOf(r.id) >= 0 && C.toNum(r.rank) != null && C.toNum(r.value) != null; });
    if (!rows.length) { return; }
    var tb = $('#us-rows');
    rows.forEach(function (r) {
      var it = items.filter(function (x) { return x.id === r.id; })[0];
      var title = FI.str(r.title) || r.id;
      tb.appendChild(h('tr', { 'data-id': r.id }, [
        h('td', null, [h('a', { href: '#' + r.id, text: title.replace(/\s*\([^)]*\)\s*$/, '') })]),
        h('td', { class: 'num', text: C.fmtValue(r.value, r.format || (it && it.format) || {}) }),
        h('td', { class: 'num', text: FI.ordinal(r.rank) + ' of ' + r.of })
      ]));
    });
    $('#us-table').hidden = false;
  }

  function boot() {
    FI.loadCore({ series: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      var items = store.items.filter(function (x) { return /^intl_/.test(x.kind); })
        .sort(function (a, b) { return stageIndex(a) - stageIndex(b); });
      var cards = items.filter(function (x) { return CARD_KINDS.indexOf(x.kind) >= 0; });
      var singles = items.filter(function (x) { return x.kind === 'intl_series'; });
      var jobs = [FI.loadJSON(FI.ROOT + 'data/analysis/intl_us_rank.json').then(function (d) { usTable(d, cards); })];
      var host = $('#world');
      cards.forEach(function (it) {
        var slot = h('div', { class: 'world-item', id: it.id, 'data-kind': it.kind });
        host.appendChild(slot);
        jobs.push(FI.loadJSON(FI.ROOT + it.file).then(function (doc) {
          if (!FI.isObj(doc)) { slot.remove(); return; }
          var link = 'series.html?id=' + encodeURIComponent(it.id);
          if (it.kind === 'intl_compare') {
            var art = window.FIIntl.card(doc, { item: it, large: true, link: link, heading: 'h2' });
            if (!art._fiStrip) { art.appendChild(window.FIIntl.picker(doc, art)); }
            slot.appendChild(art);
          } else {
            slot.appendChild(window.FIIntl.crossSection(doc, { item: it, link: link, heading: 'h2' }));
          }
        }));
      });
      if (singles.length) {
        var det = $('#world-other'), grid = $('#world-other-grid');
        det.hidden = false;
        var built = false;
        det.addEventListener('toggle', function () {
          if (!det.open || built) { return; }
          built = true;
          singles.forEach(function (it) {
            FI.loadJSON(FI.ROOT + it.file).then(function (doc) {
              if (!FI.isObj(doc)) { return; }
              var c = window.FIIntl.seriesCard(doc, it, { keySuffix: '-w' });
              grid.appendChild(c.el);
              if (c.start) { c.start(); }
            });
          });
        });
      }
      /* the newest publications of the listed agencies, with each publisher's country */
      if (window.FIList) { jobs.push(window.FIList.mount($('#world-list'), null, { heading: 'h2', country: true })); }
      return Promise.all(jobs).then(function () {
        /* line charts together first, then every ranked strip together, so the two-up grid has no tall gaps */
        var strips = $('#world-strips');
        Array.prototype.slice.call(host.querySelectorAll('.world-item')).forEach(function (slot) {
          if (slot.querySelector('svg.fi-strip, .strip')) { strips.appendChild(slot); }
        });
        strips.hidden = !strips.children.length;
        if (location.hash && /^#[A-Za-z0-9_-]+$/.test(location.hash)) {
          var el = document.getElementById(location.hash.slice(1));
          if (el) { el.scrollIntoView({ block: 'start' }); }
        }
        requestAnimationFrame(function () { document.documentElement.classList.add('fi-ready'); });
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
