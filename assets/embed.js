/* Friction Index: chrome-less card for iframes. embed.html?id=<series or extras id>[&asof=YYYY-MM-DD]#range=..&rel=on&open=on
   Title, dated reading, chart, then "Source: <publisher> · Friction Index".
   The chart takes whatever height the frame leaves after the title and footer. */
(function () {
  'use strict';
  var FI = window.FI, h = FI.h, $ = FI.$, store = FI.store, C = FI.C;
  var MIN_H = 110;

  function param(k) {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search);
    try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; }
  }

  /* one line: "Source: <publisher> · Friction Index"; the full attribution, licence and date are in the link title */
  function footer(id, d, meta, asofV) {
    var src = FI.isObj(d.source) ? d.source : {};
    var a = $('#embed-src');
    a.textContent = (asofV ? 'Saved values ' + asofV + ' · Current credit ' : 'Source: ') + (FI.shortSource(src.name) || 'see chart page');
    a.title = [FI.str(src.attribution) || FI.str(src.name), FI.str(src.license) ? 'License: ' + FI.str(src.license) : '', FI.str(src.retrieved) ? 'Retrieved ' + src.retrieved : '', asofV ? 'As of ' + asofV : ''].filter(Boolean).join(' · ');
    a.href = 'series.html?id=' + encodeURIComponent(id) + window.FIIntl.countryQuery(d) +
      window.FIGeography.query(d) + (asofV ? '&asof=' + asofV : '') + FI.hashString();
    void meta;
  }

  function ready() { document.documentElement.classList.add('fi-ready'); }

  function seriesEmbed(id, meta, asof) {
    var load = meta.kind === 'series' ? FI.loadSeries([id]).then(function () { return store.series[id]; })
      : FI.loadJSON(FI.ROOT + meta.file).then(function (d) { if (FI.isObj(d)) { store.series[id] = d; if (!store.byId[id]) { store.byId[id] = meta; } } return store.series[id]; });
    return load.then(function (raw) {
      if (!raw) { FI.fail('no data'); ready(); return; }
      if (!FI.sameEdition(meta.file, raw)) { FI.fail('This file could not be verified against its edition.'); return; }
      return (asof ? FI.loadVintage(id, asof) : Promise.resolve(null)).then(function (vi) {
        var asofV = null;
        if (vi && !vi.points) { FI.fail('No verified snapshot for this date.'); ready(); return; }
        if (vi) {
          store.series[id] = FI.historicalData(raw, vi);
          store.releases = []; FI.state.rel = false;
          asofV = vi.vintage;
        }
        var host = $('#embed-host');
        if (!vi && window.FIGeography.single(raw)) {
          var heading = h('h1', { class: 'card-h', text: raw.title });
          var frame = h('div');
          host.append(heading, frame);
          footer(id, raw, meta, null);
          var paint = function () {
            var avail = window.innerHeight - frame.getBoundingClientRect().top - $('.embed-foot').offsetHeight - 22;
            frame.replaceChildren(window.FIGeography.snapshot(raw, frame.clientWidth, avail));
          };
          window.addEventListener('resize', paint);
          paint();
          ready();
          return;
        }
        var c = FI.card(id, { manual: true, target: '_blank', heading: 'h1', height: chartHeight });
        host.appendChild(c.el);
        footer(id, store.series[id], meta, asofV);
        var slack = 0;
        c.start();
        fit();
        function fit() {
          for (var k = 0; k < 3; k++) {
            var over = document.documentElement.scrollHeight - window.innerHeight;
            var box = c.el.querySelector('.chart');
            if (over <= 0 || !box || box.offsetHeight <= MIN_H) { return; }
            slack += over;
            c.redraw();
          }
        }
        function chartHeight() {
          var box = c.el.querySelector('.chart');
          if (!box) { return null; }
          var bs = getComputedStyle(document.body);
          var main = $('#main');
          var other = main.getBoundingClientRect().height - box.offsetHeight + parseFloat(bs.paddingTop) + parseFloat(bs.paddingBottom) + 2;
          var avail = window.innerHeight - other - slack;
          var natural = box.clientWidth * 0.56;
          return Math.max(MIN_H, Math.min(natural, avail));
        }
        var lastH = window.innerHeight, raf = 0;
        window.addEventListener('resize', function () {
          if (window.innerHeight === lastH) { return; }
          lastH = window.innerHeight;
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(function () { slack = 0; c.redraw(); fit(); });
        });
        FI.onState(function () { c.redraw(); });
        var tries = 0;
        (function wait() {
          if (c.hasSvg() || tries++ > 60) { ready(); return; }
          requestAnimationFrame(wait);
        })();
      });
    });
  }

  function extraEmbed(id, meta) {
    return FI.loadJSON(FI.ROOT + meta.file).then(function (d) {
      if (!FI.isObj(d)) { FI.fail('no data'); ready(); return; }
      if (!FI.sameEdition(meta.file, d)) { FI.fail('This file could not be verified against its edition.'); return; }
      var host = $('#embed-host');
      var k = meta.kind;
      if (k === 'geo' && window.FITileMap) { host.appendChild(window.FITileMap.card(d, { heading: 'h1', width: Math.min(520, Math.max(260, window.innerWidth - 24)) })); }
      else if (k === 'mix' && window.FIMix) { var mx = h('div'); host.appendChild(mx); window.FIMix.mount(mx, d, { uid: id }); }
      else if (k === 'windows' && window.FIWindows) {
        /* the summary (one row per measure), not every release window */
        var w = h('div'); host.appendChild(w);
        w.appendChild(h('h1', { class: 'card-h', text: FI.str(d.title) || id }));
        var ws = h('div'); w.appendChild(ws);
        return FI.loadJSON(FI.ROOT + 'data/analysis/release_window_tally.json').then(function (tl) {
          var bands = FI.isObj(tl) && FI.isObj(tl.bands) ? tl.bands : {};
          var band = Object.keys(bands).map(function (x) { return bands[x]; }).filter(function (x) { return FI.isObj(x) && C.toNum(x.upper) != null; })
            .sort(function (a, b) { return C.toNum(b.upper) - C.toNum(a.upper); })[0] || null;
          ws.innerHTML = window.FIWindows.summary(d, band, null);
          footer(id, d, meta, null);
          setTimeout(ready, 50);
        });
      }
      else if (k === 'intl_cross_section') { host.appendChild(window.FIIntl.crossSection(d, { item: meta, heading: 'h1', compact: true })); }
      else if (k === 'intl_compare') {
        var chosen = window.FIIntl.fromQuery(d);
        if (!chosen && param('country') && d.key !== 'lang') { FI.fail('No observations for this economy.'); ready(); return; }
        host.appendChild(window.FIIntl.card(d, { item: meta, heading: 'h1', countries: chosen, allLabels: true, fullPeriod: window.FIIntl.unranked(d) }));
      }
      footer(id, d, meta, null);
      setTimeout(ready, 50);
    });
  }

  function boot() {
    FI.readHash();
    var id = param('id');
    var a = param('asof');
    var asof = /^\d{4}-\d{2}-\d{2}$/.test(a) && C.parseDate(a) != null ? a : null;
    FI.loadCore({ series: false }).then(function (ok) {
      var meta = ok && FI.validId(id) ? FI.metaOf(id) : null;
      if (!meta) { FI.fail('no data'); ready(); return; }
      if (new URLSearchParams(location.search).has('asof') && (!FI.realDay(a) || !FI.vintageYears(id).length)) {
        FI.fail('No saved series for this date.'); ready(); return;
      }
      return meta.kind === 'series' || meta.kind === 'intl_series' ? seriesEmbed(id, meta, asof) : extraEmbed(id, meta);
    }).catch(function () { FI.fail('no data'); ready(); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
