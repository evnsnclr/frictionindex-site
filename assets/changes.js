/* Friction Index: changes by day. Records from data/changes.jsonl (pipelines/m_changes.py) when the manifest lists it,
   otherwise the newest records carried in data/feed.json. One row per update: glyph, series title, value. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store;

  function parseLines(text) {
    var out = [];
    String(text || '').split('\n').forEach(function (line) {
      if (!line.trim()) { return; }
      try { var r = JSON.parse(line); if (FI.isObj(r) && FI.validId(r.id) && /^\d{4}-\d{2}-\d{2}$/.test(FI.str(r.date))) { out.push(r); } } catch (e) { /* skip */ }
    });
    return out;
  }

  var GLYPH = { new_point: ['+', 'new data'], revision: ['~', 'history changed'], break: ['~', 'series break'], stale: ['!', 'overdue'], recovered: ['+', 'updated again'] };

  function titleOf(r) {
    var s = store.series[r.id];
    return s ? (FI.str(s.title) || r.id) : (FI.str(r.series_title) || r.id);
  }
  /* the series' latest value (a revision row's own period can be decades old) */
  function valueOf(r) {
    var s = store.series[r.id];
    return s ? FI.headline(FI.display(r.id, s)).value : '';
  }

  function render(recs) {
    var host = $('#chg-days');
    host.textContent = '';
    var days = {};
    recs.forEach(function (r) { (days[r.date] = days[r.date] || []).push(r); });
    var order = Object.keys(days).sort().reverse();
    if (!order.length) { host.appendChild(h('p', { class: 'grey', text: 'Nothing yet.' })); return; }
    order.forEach(function (d) {
      var list = days[d].slice().sort(function (a, b) { return titleOf(a) < titleOf(b) ? -1 : 1; });
      var sec = h('section', { class: 'chg-day', id: 'd-' + d, 'aria-labelledby': 'dh-' + d });
      sec.appendChild(h('h2', { class: 'section-label', id: 'dh-' + d, text: C.dateLabel(C.parseDate(d)).replace(/, \d{4}$/, '') + ' · ' + list.length + (list.length === 1 ? ' update' : ' updates') }));
      var ul = h('ul');
      list.forEach(function (r) {
        var g = GLYPH[r.kind] || ['·', FI.str(r.kind)];
        var s = store.byId[r.id];
        ul.appendChild(h('li', { 'data-id': r.id, 'data-kind': FI.str(r.kind) }, [
          h('span', { class: 'chg-glyph', role: 'img', 'aria-label': g[1], title: g[1], text: g[0] }),
          s ? h('a', { href: 'series.html?id=' + encodeURIComponent(r.id), text: titleOf(r) }) : h('span', { text: titleOf(r) }),
          h('span', { class: 'chg-val', text: valueOf(r) })
        ]));
      });
      sec.appendChild(ul);
      host.appendChild(sec);
    });
  }

  function boot() {
    function openCorrections() {
      if (['#corrections', '#audit-differences'].includes(location.hash)) { $(location.hash).open = true; }
    }
    $('#difference-export').addEventListener('click', function () {
      var rows = [['edition', 'dataset_id', 'field', 'month', 'published', 'comparison', 'original_file']];
      var revision = 'bb112572c5b0bb6ddb12a96695fcde6673c00116';
      FI.$$('.audit-pairs tbody tr').forEach(function (tr) {
        var id = tr.dataset.id;
        rows.push([revision, id, tr.dataset.field, tr.dataset.period, tr.cells[1].textContent.replace(/,/g, ''),
          tr.cells[2].textContent.replace(/,/g, ''), 'https://raw.githubusercontent.com/evnsnclr/frictionindex-site/' +
          revision + '/data/series/' + id + '.json']);
      });
      var contents = rows.map(function (row) { return row.map(FI.csvCell).join(','); }).join('\r\n');
      FI.download('source-comparisons-2026-12-20.csv', contents + '\r\n', 'text/csv');
    });
    openCorrections();
    window.addEventListener('hashchange', openCorrections);
    FI.loadCore({ series: true, extras: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return null; }
      /* only request data/changes.jsonl when the manifest lists it (it is deployed only then); otherwise the feed */
      var full = FI.store.files && FI.store.files['data/changes.jsonl'] ? FI.loadText(FI.ROOT + 'data/changes.jsonl') : Promise.resolve('');
      return Promise.all([full, FI.loadJSON(FI.ROOT + 'data/feed.json'), FI.seriesDone]).then(function (res) {
        var feed = FI.isObj(res[1]) && Array.isArray(res[1].items) ? res[1].items.filter(function (r) { return FI.isObj(r) && FI.validId(r.id); }) : [];
        var recs = parseLines(res[0]);
        if (!recs.length && feed.length) { recs = feed; }
        render(recs);
      });
    }).then(function () { document.documentElement.classList.add('fi-ready'); })
      .catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
