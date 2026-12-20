/* Friction Index: compare 2-4 series. Default pair: the first two stage leads. "Same scale" draws them indexed to
   100 at an automatically chosen base (the latest first point among them); off, each keeps its own axis.
   A count whose base is too small to index is drawn beneath on its own axis. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store, state = FI.state;
  FI.hashExtra = ['base', 'mode'];
  var ids = [];
  var TINY = 10;  /* data/analysis/movers.json rules.tiny_count_below */
  var LINE = [['', '#000', 2.2], ['', '#777', 1.6], ['4 3', '#000', 1.2], ['', '#bbb', 1.6]];

  function urlIds() {
    var m = /[?&]ids=([^&#]*)/.exec(location.search);
    var list = [];
    if (m) { try { list = decodeURIComponent(m[1]).split(','); } catch (e) { list = []; } }
    return list.filter(function (x, i) { return FI.validId(x) && store.byId[x] && list.indexOf(x) === i; }).slice(0, 4);
  }
  function defaultIds() {
    return store.stages.filter(function (s) { return s.id !== 'context' && s.lead && store.byId[s.lead]; }).slice(0, 2).map(function (s) { return s.lead; });
  }
  function writeUrl() {
    var url = location.pathname + (ids.length ? '?ids=' + ids.map(encodeURIComponent).join(',') : '') + FI.hashString(FI.hashExtra);
    try { history.replaceState(null, '', url); } catch (e) { /* ignore */ }
  }
  function titleOf(id) { var s = store.series[id]; return s ? (FI.str(s.title) || id) : id; }
  function same() { return state.mode !== 'multiples'; }

  function seriesPts(id) {
    var s = FI.display(id, store.series[id]);
    return { s: s, pts: C.cleanPoints(s).filter(function (p) { return p.v != null; }) };
  }
  function windowOf(list) {
    var x0 = Infinity, x1 = -Infinity;
    list.forEach(function (d) { if (d.pts.length) { x0 = Math.min(x0, d.pts[0].t); x1 = Math.max(x1, d.pts[d.pts.length - 1].t); } });
    if (!(x1 > x0)) { return null; }
    if (state.range !== 'all') { x0 = Math.max(x0, C.yearsBack(x1, parseInt(state.range, 10))); }
    return [x0, x1];
  }
  function basePoint(pts, bt) {
    var b = null;
    for (var i = 0; i < pts.length; i++) { if (pts[i].t <= bt && !pts[i].partial) { b = pts[i]; } }
    if (!b) { for (var j = 0; j < pts.length; j++) { if (pts[j].t >= bt && !pts[j].partial) { b = pts[j]; break; } } }
    return b;
  }
  function compute() {
    var list = ids.map(function (id) { var d = seriesPts(id); d.id = id; return d; });
    var win = windowOf(list);
    if (!win) { return { list: list, win: null }; }
    var defBase = -Infinity;
    list.forEach(function (d) {
      d.vis = d.pts.filter(function (p) { return p.t >= win[0] && p.t <= win[1]; });
      if (d.vis.length) { defBase = Math.max(defBase, d.vis[0].t); }
    });
    var bt = C.parseDate(state.base || '');
    if (bt == null || bt < win[0] || bt > win[1]) { bt = isFinite(defBase) ? defBase : win[0]; }
    list.forEach(function (d) {
      d.base = basePoint(d.vis, bt);
      var e = store.byId[d.id] || {};
      d.tiny = !!(d.base && !d.s._share && e.measure_kind === 'count' && Math.abs(d.base.v) < TINY);
      d.separate = FI.isIndex(d.s) || !d.base || d.base.v <= 0 || d.vis.some(function (p) { return p.v < 0 || p.seg !== d.base.seg; });
      d.idx = !d.separate ? d.vis.filter(function (p) { return p.t >= d.base.t; }).map(function (p) { return { t: p.t, v: p.v / d.base.v * 100, raw: p.v, partial: p.partial, seg: p.seg }; }) : [];
    });
    return { list: list, win: win, bt: bt };
  }

  function swatch(i) {
    var st = LINE[i % LINE.length];
    return '<svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true" focusable="false"><line x1="1" x2="21" y1="5" y2="5" stroke="' + st[1] + '" stroke-width="' + st[2] + '"' + (st[0] ? ' stroke-dasharray="' + st[0] + '"' : '') + '/></svg>';
  }

  function renderChips() {
    var ul = $('#cmp-chips');
    ul.textContent = '';
    ids.forEach(function (id, i) {
      var b = h('button', { type: 'button', class: 'btn', 'aria-label': 'Remove ' + titleOf(id), text: '×' });
      b.disabled = ids.length <= 2;
      b.addEventListener('click', function () { ids = ids.filter(function (x) { return x !== id; }); state.base = null; writeUrl(); render(); });
      ul.appendChild(h('li', { 'data-id': id }, [h('span', { html: swatch(i) }), h('span', { text: titleOf(id) }), ids.length > 2 ? b : null]));
    });
  }

  function renderPicker() {
    var ul = $('#cmp-list');
    var q = ($('#cmp-q').value || '').toLowerCase().trim();
    ul.textContent = '';
    store.entries.forEach(function (e) {
      if (!store.series[e.id]) { return; }
      if (q && (titleOf(e.id) + ' ' + e.id).toLowerCase().indexOf(q) < 0) { return; }
      var cb = h('input', { type: 'checkbox', value: e.id });
      cb.checked = ids.indexOf(e.id) >= 0;
      cb.disabled = (!cb.checked && ids.length >= 4) || (cb.checked && ids.length <= 2);
      cb.addEventListener('change', function () {
        if (cb.checked) { if (ids.length < 4) { ids.push(e.id); } } else { ids = ids.filter(function (x) { return x !== e.id; }); }
        state.base = null;
        writeUrl(); render();
      });
      ul.appendChild(h('li', null, [h('label', null, [cb, titleOf(e.id)])]));
    });
  }

  function chartBox(id, height) {
    var box = h('div', { class: 'chart chart-cmp keep-cross', id: id });
    box.style.height = height + 'px';
    return box;
  }
  function mainHeight(w) { return Math.round(Math.max(220, Math.min(w * 0.5, (window.innerHeight || 800) * 0.5, 520))); }

  function renderOverlay(cmp) {
    var out = $('#cmp-out');
    out.textContent = '';
    var drawn = cmp.list.filter(function (d) { return !d.tiny && d.idx.length; });
    var beneath = cmp.list.filter(function (d) { return d.tiny || !d.idx.length; });
    if (!drawn.length) {
      $('#cmp-read').textContent = 'These series need separate scales.';
      renderOwn(cmp, out, '-b');
      return;
    }
    var box = chartBox('cmp-chart', 300);
    out.appendChild(box);
    var read = $('#cmp-read');
    function draw() {
      var w = box.clientWidth;
      box.style.height = mainHeight(w) + 'px';
      var lines = drawn.map(function (d) {
        var i = cmp.list.indexOf(d);
        return { id: d.id, label: titleOf(d.id), short: String(i + 1), pts: d.idx, style: LINE[i % LINE.length] };
      });
      var res = C.renderMulti(lines, {
        width: w, height: box.clientHeight, domain: [cmp.bt, cmp.win[1]], base: 100, fmt: { kind: 'number', decimals: 0 }, ends: true, maxTicks: 4,
        ariaLabel: 'Indexed to 100 at each series’ stated base period. ' + lines.map(function (l) { var last = l.pts[l.pts.length - 1]; return l.label + (last ? ' ' + Math.round(last.v) : ''); }).join('; ') + '.'
      });
      box.innerHTML = res.svg;
      var svg = box.querySelector('svg');
      var def = '100 = ' + drawn.map(function (d) {
        return (cmp.list.indexOf(d) + 1) + ' · ' + C.periodLabel(d.base.t, d.s.cadence);
      }).join(' / ') + (beneath.length ? '. Series unsuitable for rebasing use their own scales below.' : '');
      read.textContent = def;
      var keyPts = (res.meta.lines[0] || { pts: [] }).pts;
      FI.register({
        key: 'cmp', svg: svg, multi: true,
        snap: function (t) {
          var best = t, bd = Infinity;
          res.meta.lines.forEach(function (l) { l.pts.forEach(function (p) { var d = Math.abs(p.t - t); if (d < bd) { bd = d; best = p.t; } }); });
          return best;
        }, meta: { x: res.meta.x, plot: res.meta.plot, pts: keyPts }, keyPts: function () { return keyPts; },
        onCross: function (t, g) {
          var x = res.meta.plot.left + (t - res.meta.x.x0) / (res.meta.x.x1 - res.meta.x.x0) * (res.meta.plot.right - res.meta.plot.left);
          var guide = g.querySelector('.fi-guide');
          guide.setAttribute('x1', x); guide.setAttribute('x2', x);
          g.setAttribute('visibility', 'visible');
          read.textContent = C.dateLabel(t) + ': ' + drawn.map(function (d) {
            var best = d.idx.find(function (p) { return p.t === t; });
            return (cmp.list.indexOf(d) + 1) + ' ' + (best ? Math.round(best.v) + (best.partial ? ' (partial)' : '') : '–');
          }).join(' · ');
          FI.announce(read.textContent);
        },
        onRead: function (p) { if (!p) { read.textContent = def; } }
      });
    }
    requestAnimationFrame(function () { draw(); FI.onWidth(box, draw); });
    if (beneath.length) {
      var grid = h('div', { class: 'autogrid block' });
      out.appendChild(grid);
      beneath.forEach(function (d) { var c = FI.card(d.id, { eager: true, keySuffix: '-b', range: state.range }); grid.appendChild(c.el); });
    }
  }

  function renderOwn(cmp, host, suffix) {
    host.textContent = '';
    var grid = h('div', { class: 'autogrid' });
    host.appendChild(grid);
    cmp.list.forEach(function (d) { grid.appendChild(FI.card(d.id, { eager: true, keySuffix: suffix, range: state.range }).el); });
  }

  function renderTable(cmp) {
    var tb = $('#cmp-rows');
    tb.textContent = '';
    cmp.list.forEach(function (d, i) {
      var s = d.s, l = C.latestPoint(d.vis);
      var f = d.vis.find(function (p) { return l && !p.partial && p.seg === l.seg; });  /* latest complete period, as on the cards */
      var pct = !FI.isIndex(s) && (s.format || {}).kind !== 'percent' && f && l && f.v >= TINY && l.v > 0;
      var r = pct ? (l.v / f.v - 1) * 100 : 0;
      var change = f && l && !l.partial && f !== l ? (pct ? (r >= 0 ? '+' : '−') + Math.abs(Math.round(r)).toLocaleString('en-US') + '%' : C.diffText(l.v, f.v, s.format || {})) + ' since ' + C.periodLabel(f.t, s.cadence) : '';
      tb.appendChild(h('tr', { 'data-id': d.id }, [
        h('td', null, [h('span', { html: swatch(i) }), ' ', h('a', { href: 'series.html?id=' + encodeURIComponent(d.id), text: titleOf(d.id) })]),
        h('td', { class: 'num', 'data-k': 'last', text: l ? C.fmtValue(l.v, s.format) + ' · ' + C.periodLabel(l.t, s.cadence) + (l.partial ? ' (partial)' : '') : '–' }),
        h('td', { class: 'num', 'data-k': 'change', text: change })
      ]));
    });
  }

  function render() {
    renderChips();
    if (!$('#cmp-pick').hidden) { renderPicker(); }
    $('#cmp-same').setAttribute('aria-pressed', same() ? 'true' : 'false');
    var cmp = compute();
    var bi = $('#base');
    if (cmp.win) { bi.min = C.isoDate(cmp.win[0]); bi.max = C.isoDate(cmp.win[1]); bi.value = C.isoDate(cmp.bt); }
    if (!cmp.win) { $('#cmp-out').textContent = '–'; $('#cmp-rows').textContent = ''; return; }
    $('#cmp-read').textContent = '';
    if (same()) { renderOverlay(cmp); } else { renderOwn(cmp, $('#cmp-out'), '-o'); }
    var more = $('#cmp-more');
    var mult = function () { if (more.open) { renderOwn(cmp, $('#cmp-multiples'), '-m'); } };
    more.ontoggle = mult;
    mult();
    renderTable(cmp);
  }

  function boot() {
    FI.readHash(FI.hashExtra);
    FI.loadCore({ series: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return false; }
      var want = urlIds();
      if (want.length < 2) { want = want.concat(defaultIds().filter(function (x) { return want.indexOf(x) < 0; })).slice(0, Math.max(2, want.length)); }
      return Promise.all([FI.loadSeries(want), FI.loadJSON(FI.ROOT + 'data/analysis/movers.json').then(function (m) {
        var t = m && FI.isObj(m.rules) ? C.toNum(m.rules.tiny_count_below) : null;
        if (t != null) { TINY = t; }
      })]).then(function () { ids = want.filter(function (x) { return store.series[x]; }); return true; });
    }).then(function (ok) {
      if (!ok) { return; }
      writeUrl();
      $('#cmp-q').addEventListener('input', renderPicker);
      $('#cmp-change').addEventListener('click', function () {
        var p = $('#cmp-pick'), open = p.hidden;
        p.hidden = !open;
        $('#cmp-change').setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) { renderPicker(); $('#cmp-q').focus(); }
      });
      $('#cmp-same').addEventListener('click', function () { state.mode = same() ? 'multiples' : null; FI.writeHash(true, FI.hashExtra); render(); });
      $('#base').addEventListener('change', function () {
        var t = C.parseDate($('#base').value);
        state.base = t != null ? C.isoDate(t) : null;
        FI.writeHash(true, FI.hashExtra); render();
      });
      render();
      FI.bindControls(render, FI.hashExtra);
      document.documentElement.classList.add('fi-ready');
      return FI.loadSeries(store.entries.map(function (e) { return e.id; })).then(function () { if (!$('#cmp-pick').hidden) { renderPicker(); } });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
