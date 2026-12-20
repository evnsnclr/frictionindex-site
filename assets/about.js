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
    $('#correction-link').append(FI.feedbackLink('correction', null, 'Draft a correction on GitHub'));
    $('#source-link').append(FI.feedbackLink('source', null, 'Draft a source proposal on GitHub'));
    function openSection() {
      if (!/^#(methods|contribute|sources|licences)$/.test(location.hash)) { return; }
      var panel = $(location.hash);
      panel.open = true;
      panel.scrollIntoView({ block: 'start' });
    }
    addEventListener('hashchange', openSection);
    if (location.hash) { requestAnimationFrame(openSection); }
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

  function data(docs) {
    var tb = $('#data-rows');
    var area = $('#data-area'), type = $('#data-type'), q = $('#data-search');
    var labels = {
      series: 'Time series', geography: 'US states', international: 'International', mix: 'Breakdowns',
      items: 'Source lists', windows: 'Publication windows', members: 'Members of Congress', forecasts: 'Forecasts'
    };
    var stages = {};
    store.stages.forEach(function (s) { stages[s.id] = s.label; });
    stages.politics = 'Politics';
    function options(select, list) {
      Object.keys(list).forEach(function (k) { select.appendChild(h('option', { value: k, text: list[k] })); });
    }
    options(area, stages); options(type, labels);
    tb.textContent = '';
    var rows = store.entries.concat(store.items).map(function (e) {
      var d = store.series[e.id] || docs[e.id], source = d && d.source;
      var name = d && FI.str(d.title) || e.title || e.id;
      var stage = e.section === 'politics' ? 'politics' : e.stage;
      var kind = /^intl_/.test(e.kind) ? 'international' : /^forecast/.test(e.kind) ? 'forecasts' :
        e.kind === 'geo' ? 'geography' : e.kind;
      var src = FI.isObj(source) && FI.str(source.name);
      var detail = [stages[stage] || stage, labels[kind], src && FI.shortSource(src)].filter(Boolean);
      var title = h('td', null, [
        h('a', { href: 'series.html?id=' + encodeURIComponent(e.id), text: name }),
        h('span', { class: 'catalog-meta', text: d ? detail.join(' · ') : 'Data unavailable' })
      ]);
      var button = null;
      if (FI.tabular(d)) {
        button = h('button', { type: 'button', class: 'btn', text: 'CSV', 'aria-label': 'CSV: ' + name });
        button.addEventListener('click', function () {
          if (!FI.sameEdition(e.file, d)) { FI.fail('File and edition could not be matched. Reload before downloading.'); return; }
          var text = FI.csvOf(d, FI.exportMeta(e.id, d, {}));
          if (text) { FI.download(e.id + '.csv', text, 'text/csv'); }
          else { FI.fail('This measure has no tabular data. Use its JSON download.'); }
        });
      }
      var tr = h('tr', { 'data-id': e.id }, [
        title, h('td', null, [button || '—']),
        h('td', null, [h('a', { href: FI.ROOT + e.file, text: 'JSON', 'aria-label': 'JSON: ' + name })])
      ]);
      tb.appendChild(tr);
      var countries = d && (d.countries || []).map(function (c) { return c.name + ' ' + c.iso2; }).join(' ');
      if (d && Array.isArray(d.breakdown)) {
        countries += ' ' + d.breakdown.map(function (g) { return [g.name, g.iso2, g.code, g.label_pt].filter(Boolean).join(' '); }).join(' ');
      }
      if (d && d.names) {
        countries += ' ' + Object.keys(d.names).map(function (code) { return code + ' ' + d.names[code]; }).join(' ');
      }
      var fields = [name, e.id, e.population, e.measure_kind, src, d && d.subtitle, d && d.geo, countries, detail.join(' ')];
      return { tr: tr, stage: stage, kind: kind, text: fields.filter(Boolean).join(' ').toLowerCase() };
    });
    var params = new URLSearchParams(location.search);
    q.value = (params.get('q') || '').slice(0, 160);
    if (Object.prototype.hasOwnProperty.call(stages, params.get('stage'))) { area.value = params.get('stage'); }
    if (Object.prototype.hasOwnProperty.call(labels, params.get('type'))) { type.value = params.get('type'); }
    function filter() {
      var terms = q.value.toLowerCase().trim().split(/\s+/);
      var count = 0;
      rows.forEach(function (row) {
        row.tr.hidden = !!((area.value && row.stage !== area.value) || (type.value && row.kind !== type.value) ||
          !terms.every(function (term) { return row.text.indexOf(term) >= 0; }));
        if (!row.tr.hidden) { count++; }
      });
      $('#data-count').textContent = count ? count + ' of ' + rows.length + ' datasets' : 'No matches. Try fewer words or clear the filters.';
      var url = new URLSearchParams();
      if (q.value.trim()) { url.set('q', q.value.trim()); }
      if (area.value) { url.set('stage', area.value); }
      if (type.value) { url.set('type', type.value); }
      history.replaceState(null, '', location.pathname + (url.toString() ? '?' + url : '') + location.hash);
    }
    q.addEventListener('input', filter);
    [area, type].forEach(function (s) { s.addEventListener('change', filter); });
    $('#data-clear').addEventListener('click', function () { q.value = area.value = type.value = ''; filter(); q.focus(); });
    filter();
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
      var jobs = store.items.map(function (x) { return FI.loadJSON(FI.ROOT + x.file).then(function (d) { docs[x.id] = d; }); });
      return Promise.all(jobs).then(function () {
        if (page === 'data') { data(docs); } else { about(docs); }
        document.documentElement.classList.add('fi-ready');
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
