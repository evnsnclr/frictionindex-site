/* Friction Index: about page (description, maintainer, stages; sources and licences one tap away) and data page
   (download links, one row per series with CSV and JSON, machine files for developers). Generated from the data files. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store;

  function about(docs) {
    var site = store.site || {};
    var md = document.querySelector('meta[name="description"]');
    if (md) { $('#site-desc').textContent = md.getAttribute('content') || ''; }
    $('#maintainer').textContent = FI.str(site.maintainer) ? 'Maintained by ' + site.maintainer + '.' : '';
    var ol = $('#chain-list');
    ol.textContent = '';
    store.stages.forEach(function (s) {
      var n = store.entries.filter(function (e) { return !e.section && (s.id === 'context' ? !e.chain : (e.chain && e.stage === s.id)); }).length;
      ol.appendChild(h('li', { 'data-stage': s.id }, [h('a', { href: './?stage=' + encodeURIComponent(s.id), text: s.id === 'context' ? 'Background' : s.label }), ' ', h('span', { class: 'grey', text: '(' + n + ')' })]));
    });
    /* publishers: one link each, the full attribution in the title */
    var pubs = {}, order = [];
    var docsAll = store.entries.map(function (e) { return store.series[e.id]; }).concat(store.items.map(function (x) { return docs[x.id]; }));
    if (FI.isObj(store.releaseDoc)) { docsAll.push(store.releaseDoc); }
    docsAll.forEach(function (d) {
      if (!FI.isObj(d) || !FI.isObj(d.source)) { return; }
      var name = FI.shortSource(d.source.name);
      if (!name) { return; }
      if (!pubs[name]) { pubs[name] = { url: d.source.url, cite: [] }; order.push(name); }
      var a = FI.str(d.source.attribution) || FI.str(d.source.name);
      if (a && pubs[name].cite.indexOf(a) < 0) { pubs[name].cite.push(a); }
    });
    order.sort(function (a, b) { return a.localeCompare(b); });
    var ul = $('#src-list');
    order.forEach(function (n) {
      var p = pubs[n];
      var el = FI.safeUrl(p.url) ? FI.extLink(p.url, n) : h('span', { text: n });
      el.title = p.cite.join(' | ');
      ul.appendChild(h('li', null, [el]));
    });
    $('#src-sum').textContent = 'Sources · ' + order.length;
    /* licences: short name and how many files use it */
    var counts = {};
    docsAll.forEach(function (d) {
      if (!FI.isObj(d) || !FI.isObj(d.source)) { return; }
      var l = FI.shortLicence(d.source.license) || 'Not stated';
      counts[l] = (counts[l] || 0) + 1;
    });
    var lics = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
    var ll = $('#lic-list');
    lics.forEach(function (l) { ll.appendChild(h('li', { 'data-licence': l, text: l + ' (' + counts[l] + ')' })); });
    $('#lic-sum').textContent = 'Licenses · ' + lics.length;
  }

  function data() {
    var tb = $('#data-rows');
    tb.textContent = '';
    store.entries.forEach(function (e) {
      var s = store.series[e.id];
      var csv = h('button', { type: 'button', class: 'btn', text: 'CSV', 'aria-label': 'CSV: ' + (s ? FI.str(s.title) : e.id) });
      csv.disabled = !s;
      csv.addEventListener('click', function () { if (s) { FI.download(e.id + '.csv', FI.csvOf(s, FI.exportMeta(e.id, s, {})), 'text/csv'); } });
      tb.appendChild(h('tr', { 'data-id': e.id }, [
        h('td', null, [h('a', { href: 'series.html?id=' + encodeURIComponent(e.id), text: s ? (FI.str(s.title) || e.id) : e.id })]),
        h('td', null, [csv]),
        h('td', null, [h('a', { href: FI.ROOT + e.file, text: 'JSON', 'aria-label': 'JSON: ' + (s ? FI.str(s.title) : e.id) })])
      ]));
    });
    var files = ['data/manifest.json', 'data/registry.json', 'data/extras.json', 'data/CONTRACT.json', 'data/qa.json', 'data/status.json', 'data/site.json', 'data/overlays/releases.json', 'datapackage.json', 'feed.xml'];
    var m = store.manifest || {};
    (Array.isArray(m.files) ? m.files : []).forEach(function (f) { if (FI.isObj(f) && FI.relPath(f.path) && files.indexOf(f.path) < 0) { files.push(f.path); } });
    var ul = $('#file-list');
    files.forEach(function (p) { ul.appendChild(h('li', null, [h('a', { href: FI.ROOT + p, text: p })])); });
  }

  function boot() {
    var page = document.body.getAttribute('data-page');
    FI.loadCore({ series: true }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      var docs = {};
      var jobs = page === 'about' ? store.items.map(function (x) { return FI.loadJSON(FI.ROOT + x.file).then(function (d) { docs[x.id] = d; }); }) : [];
      return Promise.all(jobs).then(function () {
        if (page === 'data') { data(); } else { about(docs); }
        document.documentElement.classList.add('fi-ready');
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
