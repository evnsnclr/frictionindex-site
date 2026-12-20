/* Friction Index: the US page. One tile map; a measure menu; a two-button period toggle when a measure has two files.
   Click, tap, Enter or Space selects a state (never navigates); the readout names its value and place, then the state's
   value and place on every measure. state.html?st=XX preselects a state. Hash: #layer=<geo id>&st=XX.
   Places are computed here from the field the map shows; every label comes from data/states and data/geo. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store, TM = window.FITileMap;
  var index = null, docs = {}, topics = [], cur = null, sel = null, stateDocs = {}, names = {};
  var MIN_RATED = 26;

  function param(k) {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search);
    try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function hashParams() {
    var out = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) { try { out[p[0]] = decodeURIComponent(p[1] || ''); } catch (e) { /* skip */ } } });
    return out;
  }
  function writeHash() {
    var parts = [];
    if (cur) { parts.push('layer=' + encodeURIComponent(cur.layer.id)); }
    if (sel) { parts.push('st=' + sel); }
    history.replaceState(null, '', location.pathname + location.search.replace(/([?&])st=[A-Z]{2}&?/, '$1').replace(/[?&]$/, '') + (parts.length ? '#' + parts.join('&') : ''));
  }

  /* ---------- topics: layers grouped by name without their period suffix ---------- */
  function topicName(title) {
    return FI.str(title).replace(/\s*\([^)]*\)/g, '').replace(/,?\s+by state\b.*$/i, '').replace(/,\s*(since \d{4}|\d{4}|12 months)$/i, '').trim();
  }
  function windowOf(id) { var m = /_(12m|ytd|all)$/.exec(id); return m ? m[1] : ''; }
  function windowLabel(L) {
    var w = windowOf(L.id), p = FI.isObj(L.period) ? L.period : {};
    var y0 = FI.str(p.from).slice(0, 4);
    if (w === 'ytd') { return y0 || 'This year'; }
    if (w === '12m') { return '12 months'; }
    if (w === 'all') { return 'Since ' + y0; }
    return '';
  }
  function buildTopics(layers) {
    var by = {}, order = [];
    layers.forEach(function (L) {
      var key = L.id.replace(/_(12m|ytd|all)$/, '');
      if (!by[key]) { by[key] = { key: key, layers: [] }; order.push(key); }
      by[key].layers.push(L);
    });
    return order.map(function (k) {
      var t = by[k];
      t.layers.sort(function (a, b) { return windowOf(a.id) === 'all' ? -1 : windowOf(b.id) === 'all' ? 1 : 0; });
      t.name = topicName((t.layers.filter(function (L) { return windowOf(L.id) === 'all'; })[0] || t.layers[0]).title);
      t.layer = t.layers[0];
      return t;
    });
  }

  /* the field a layer is shown in: per million when at least 26 states have a rate */
  function fieldOf(L) {
    var d = docs[L.id];
    if (!FI.isObj(d) || !FI.isObj(d.rates) || !FI.isObj(d.rates.values)) { return 'values'; }
    var n = Object.keys(d.rates.values).filter(function (k) { return C.toNum(d.rates.values[k]) != null; }).length;
    return n >= MIN_RATED ? 'rates' : 'values';
  }
  function valuesOf(L) {
    var d = docs[L.id];
    if (!FI.isObj(d)) { return {}; }
    var f = fieldOf(L);
    return f === 'rates' ? d.rates.values : (FI.isObj(d.values) ? d.values : {});
  }
  function withheld(L, st) {
    var d = docs[L.id];
    if (!FI.isObj(d)) { return false; }
    if (fieldOf(L) === 'rates') { return Array.isArray(d.rates.suppressed) && d.rates.suppressed.indexOf(st) >= 0; }
    var cell = stateDocs[st] && FI.isObj(stateDocs[st].layers) ? stateDocs[st].layers[L.id] : null;
    var n = FI.isObj(d.n) ? C.toNum(d.n[st]) : null, k = FI.isObj(d.k) ? C.toNum(d.k[st]) : null;
    return d.unit === 'percent' && !!((cell && cell.suppressed === true) ||
      (n != null && n < d.suppress_below_n) || (k != null && k < d.suppress_below_k));
  }
  function place(L, st) {
    var vals = valuesOf(L), v = C.toNum(vals[st]);
    if (v == null) { return null; }
    var all = Object.keys(vals).map(function (k) { return C.toNum(vals[k]); }).filter(function (x) { return x != null; });
    return { rank: 1 + all.filter(function (x) { return x > v; }).length, of: all.length };
  }
  function fmt(L, v) {
    var d = docs[L.id], m = TM.model(d, { field: fieldOf(L) });
    return TM.fmtUnit(v, m) + (m.unit === 'per_million' ? ' per million' : '');
  }

  /* ---------- drawing ---------- */
  function mapWidth() {
    var box = $('#st-map');
    return Math.max(240, Math.min(box.clientWidth || 600, 720));
  }
  function drawMap() {
    var box = $('#st-map');
    box.textContent = '';
    var L = cur.layer, d = docs[L.id];
    if (!FI.isObj(d)) { box.appendChild(h('p', { class: 'grey', text: 'This measure is not available right now.' })); return; }
    var card = TM.card(d, { width: mapWidth(), uid: 'us', field: fieldOf(L), noHead: true, selected: sel, onSelect: choose });
    box.appendChild(card);
  }
  function choose(code) {
    sel = code && TM.NAME[code] ? code : null;
    writeHash();
    readout();
    stateView();
  }

  function readout() {
    var r = $('#st-readout');
    $('#st-h').textContent = sel ? TM.NAME[sel] : 'United States';
    document.title = (sel ? TM.NAME[sel] : 'United States') + ' · Friction Index';
    if (!sel) { r.textContent = ''; return; }
    var L = cur.layer, v = C.toNum(valuesOf(L)[sel]), p = place(L, sel);
    r.textContent = TM.NAME[sel] + ' ' + (v == null ? '–' : fmt(L, v)) + (p ? ' · ' + FI.ordinal(p.rank) + ' of ' + p.of : '');
    r.title = v == null && withheld(L, sel) ? 'too few to show' : '';
  }

  function stateView() {
    var wrap = $('#st-state');
    wrap.hidden = !sel;
    if (!sel) { return; }
    var tb = $('#st-rows');
    tb.textContent = '';
    topics.forEach(function (t) {
      var L = t.layer, v = C.toNum(valuesOf(L)[sel]), p = place(L, sel);
      var b = h('button', { type: 'button', class: 'linkish', text: t.name + (t.layers.length > 1 ? ', ' + windowLabel(L).toLowerCase() : '') });
      b.addEventListener('click', function () { setTopic(t); window.scrollTo(0, 0); });
      var val = h('td', { class: 'num', text: v == null ? '–' : fmt(L, v) });
      if (v == null && withheld(L, sel)) { val.title = 'too few to show'; }
      tb.appendChild(h('tr', { 'aria-current': t === cur ? 'true' : null }, [h('td', null, [b]), val, h('td', { class: 'num', text: p ? FI.ordinal(p.rank) + ' of ' + p.of : '–' })]));
    });
    loadState(sel).then(overTime);
  }

  function loadState(st) {
    if (stateDocs[st] !== undefined) { return Promise.resolve(stateDocs[st]); }
    var entry = (index.states || []).filter(function (s) { return FI.isObj(s) && s.st === st; })[0];
    if (!entry || !FI.relPath(entry.file)) { stateDocs[st] = null; return Promise.resolve(null); }
    return FI.loadJSON(FI.ROOT + entry.file).then(function (d) { stateDocs[st] = FI.isObj(d) ? d : null; return stateDocs[st]; });
  }

  /* per-state series with at least six non-zero periods, each headed by its total */
  function overTime(doc) {
    var host = $('#st-charts'), det = $('#st-over');
    host.textContent = '';
    if (!doc || !FI.isObj(doc.series)) { det.hidden = true; return; }
    var meta = FI.isObj(index.series) ? index.series : {};
    var cards = [];
    Object.keys(meta).forEach(function (key) {
      var m = meta[key], sd = doc.series[key];
      if (!FI.isObj(m) || !FI.isObj(sd) || !Array.isArray(sd.points)) { return; }
      var nz = sd.points.filter(function (p) { var v = C.toNum(p && p.v); return v != null && v !== 0; }).length;
      if (nz < 6) { return; }
      cards.push(seriesCard(key, m, sd));
    });
    det.hidden = !cards.length;
    $('#st-over-sum').textContent = 'Over time';
    cards.forEach(function (c) { host.appendChild(c.el); });
    var draw = function () { cards.forEach(function (c) { c.draw(); }); };
    if (det.open) { draw(); }
    det.ontoggle = function () { if (det.open) { draw(); } };
  }

  /* The range of an over-time card: the period of the measure's map layer when the card feeds one (index.series
     inputs name the geo file), else from January of the first year with a non-zero value. The chart domain, the
     headline total and the period it names all come from this one range. */
  function rangeStart(meta, pts) {
    var ins = Array.isArray(meta.inputs) ? meta.inputs : [];
    var L = (index.layers || []).filter(function (x) { return FI.isObj(x) && ins.indexOf(x.id) >= 0 && FI.isObj(x.period) && C.parseDate(FI.str(x.period.from)) != null; })[0];
    if (L) { return C.parseDate(L.period.from); }
    var nz = pts.filter(function (p) { return p.v != null && p.v !== 0; })[0];
    return nz ? Date.UTC(new Date(C.parseDate(p0(nz))).getUTCFullYear(), 0, 1) : null;
  }
  function p0(p) { return FI.str(p.t); }

  /* Monthly shares with k (numerator) and n: months below the events threshold are withheld (v null). When more than
     a third of the months with n are withheld, the card pools them by calendar year: 100 * sum k / sum n, withheld
     again below the same threshold (index.rules.suppress_rate_below_events); the current year is marked incomplete. */
  function pooledYears(sd, cad, through, key) {
    var minN = key === 'meetings_datacenters' ? C.toNum(index.rules && index.rules.meetings_min_n) : 1;
    var thr = C.toNum(index.rules && index.rules.suppress_rate_below_events);
    var withN = sd.points.filter(function (p) { return FI.isObj(p) && C.toNum(p.n) > 0 && C.toNum(p.k) != null; });
    if (cad !== 'monthly' || thr == null || withN.length < 12) { return null; }
    var held = withN.filter(function (p) { return C.toNum(p.v) == null; }).length;
    if (held * 3 <= withN.length) { return null; }
    var by = {}, order = [];
    withN.forEach(function (p) {
      var y = FI.str(p.t).slice(0, 4);
      if (!by[y]) { by[y] = { k: 0, n: 0, last: null }; order.push(y); }
      by[y].k += C.toNum(p.k); by[y].n += C.toNum(p.n); by[y].last = FI.str(p.t);
    });
    return order.map(function (y) {
      var b = by[y];
      var full = through != null && through >= Date.UTC(+y, 11, 31);
      return { t: y + '-01-01', v: b.k >= thr && b.n >= (minN || 1) ? 100 * b.k / b.n : null, partial: !full };
    });
  }

  function seriesCard(key, meta, sd) {
    var cad = FI.str(meta.cadence) || 'monthly';
    var fmtS = meta.unit === 'percent' ? { kind: 'percent', decimals: 1 } : meta.unit === 'count' ? { kind: 'number', decimals: 0 } : { kind: 'number', decimals: 2 };
    var through = C.parseDate(FI.str(meta.data_through));
    var pts = sd.points.filter(FI.isObj).map(function (p) {
      var q = { t: p.t, v: C.toNum(p.v) };
      var t = C.parseDate(FI.str(p.t)), pe = t == null ? null : C.periodEnd(t, cad);
      if (through != null && pe != null && pe - FI.DAY > through) { q.partial = true; }
      return q;
    });
    var pooled = meta.unit === 'percent' ? pooledYears(sd, cad, through, key) : null;
    if (pooled) { pts = pooled; cad = 'annual'; }
    var s = { id: 'st-' + key, title: topicName(meta.title), cadence: cad, format: fmtS, chart: meta.unit === 'count' ? 'bars' : 'line', points: pts,
      measure_kind: meta.unit === 'count' ? 'count' : meta.unit === 'percent' ? 'share' : 'index', breaks: (meta.breaks || []).map(function (t) { return { t: t }; }) };
    var head, domain = null, byYear = false;
    if (meta.unit === 'count') {
      var start = rangeStart(meta, pts);
      var inRange = pts.filter(function (p) { var t = C.parseDate(FI.str(p.t)); return p.v != null && (start == null || t >= start); });
      /* monthly counts over more than three years: yearly totals, so a small card shows bars rather than hairlines */
      if (cad === 'monthly' && inRange.length > 36) {
        var yr = {}, ys = [];
        inRange.forEach(function (p) { var y = FI.str(p.t).slice(0, 4); if (!yr[y]) { yr[y] = { t: y + '-01-01', v: 0, partial: false }; ys.push(y); } yr[y].v += p.v; if (p.partial) { yr[y].partial = true; } });
        ys.forEach(function (y) { if (through != null && through < Date.UTC(+y, 11, 31) - FI.DAY) { yr[y].partial = true; } });
        inRange = ys.map(function (y) { return yr[y]; });
        s.points = inRange; s.cadence = cad = 'annual'; byYear = true;
        if (start != null) { start = Date.UTC(new Date(start).getUTCFullYear(), 0, 1); }
      }
      if (inRange.length) {
        var lastT = C.parseDate(FI.str(inRange[inRange.length - 1].t));
        var x0 = start != null ? start : C.parseDate(FI.str(inRange[0].t));
        domain = [x0, C.periodEnd(lastT, cad) || lastT];
        var sum = inRange.reduce(function (m, p) { return m + p.v; }, 0);
        head = C.fmtValue(sum, fmtS) + ' since ' + new Date(x0).getUTCFullYear();
      }
    }
    /* a share or index card that feeds a map layer starts where that layer's period starts, like the table row */
    if (!domain && pts.length) {
      var ins = Array.isArray(meta.inputs) ? meta.inputs : [];
      var Lr = (index.layers || []).filter(function (x) { return FI.isObj(x) && ins.indexOf(x.id) >= 0 && FI.isObj(x.period) && C.parseDate(FI.str(x.period.from)) != null; })[0];
      var t0 = C.parseDate(FI.str(pts[0].t)), tN = C.parseDate(FI.str(pts[pts.length - 1].t));
      if (Lr && t0 != null && tN != null && pts.length > 1) {
        var from = C.parseDate(Lr.period.from);
        if (cad === 'annual') { from = Date.UTC(new Date(from).getUTCFullYear(), 0, 1); }
        if (from <= t0) { domain = [from, C.periodEnd(tN, cad) || tN]; }
      }
    }
    if (!head) { head = FI.headline(s).value; }
    var art = h('article', { class: 'card st-card', 'data-series': key, 'data-pooled': pooled || byYear ? 'year' : null, 'data-head': head });
    art.appendChild(h('h3', { class: 'card-h', text: s.title + (pooled || byYear ? ', by year' : '') }));
    var box = h('div', { class: 'chart' });
    var fv = h('span', { class: 'fv' }), fd = h('span', { class: 'fd' });
    FI.valueInto(fv, head);
    art.appendChild(h('p', { class: 'card-foot' }, [fv, fd]));
    art.appendChild(box);
    var drawn = false;
    function draw() {
      var rv = FI.drawInto(box, s, { range: 'all', domain: domain });
      if (!rv || !rv.svg) { return; }
      art.setAttribute('data-x0', domain ? C.isoDate(domain[0]) : '');
      FI.register({ key: s.id, svg: rv.svg, meta: rv.meta, series: s, onRead: function (p) {
        if (!p) { FI.valueInto(fv, head); fd.textContent = ''; return; }
        var r = FI.pointReadout(s, p);
        FI.valueInto(fv, r.value); fd.textContent = r.delta;
      } });
      if (!drawn) { drawn = true; FI.onWidth(box, draw); }
    }
    return { el: art, draw: function () { if (!drawn) { draw(); } } };
  }

  /* ---------- controls ---------- */
  function setTopic(t, layer) {
    cur = t;
    if (layer) { t.layer = layer; }
    var selEl = $('#st-measure');
    selEl.value = t.key;
    var win = $('#st-window');
    win.textContent = '';
    win.hidden = t.layers.length < 2;
    t.layers.forEach(function (L) {
      var b = h('button', { type: 'button', 'aria-pressed': L === t.layer ? 'true' : 'false', text: windowLabel(L) });
      b.addEventListener('click', function () { setTopic(t, L); });
      win.appendChild(b);
    });
    writeHash();
    drawMap();
    readout();
    stateView();
  }

  function boot() {
    FI.loadCore({ series: false, extras: true }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return null; }
      return FI.loadJSON(FI.ROOT + 'data/states/index.json').then(function (ix) {
        if (!FI.isObj(ix) || !Array.isArray(ix.layers)) { FI.fail('The state index could not be loaded.'); return null; }
        index = ix;
        (ix.states || []).forEach(function (s) { if (FI.isObj(s)) { names[s.st] = FI.str(s.name); } });
        var layers = ix.layers.filter(function (L) { return FI.isObj(L) && FI.validId(L.id); });
        var files = {};
        store.items.forEach(function (it) { if (it.kind === 'geo') { files[it.id] = it.file; } });
        return Promise.all(layers.map(function (L) {
          var f = files[L.id] || 'data/geo/' + L.id + '.json';
          return FI.loadJSON(FI.ROOT + f).then(function (d) { docs[L.id] = FI.isObj(d) ? d : null; });
        })).then(function () {
          topics = buildTopics(layers.filter(function (L) { return docs[L.id]; }));
          var selEl = $('#st-measure');
          topics.forEach(function (t) { selEl.appendChild(h('option', { value: t.key, text: t.name })); });
          selEl.addEventListener('change', function () { setTopic(topics.filter(function (t) { return t.key === selEl.value; })[0] || topics[0]); });
          var hp = hashParams();
          var want = /^[A-Z]{2}$/.test(hp.st || '') ? hp.st : (/^[A-Z]{2}$/.test(param('st') || '') ? param('st') : null);
          sel = want && TM.NAME[want] ? want : null;
          var start = topics[0], startLayer = null;
          topics.forEach(function (t) { t.layers.forEach(function (L) { if (L.id === hp.layer) { start = t; startLayer = L; } }); });
          setTopic(start, startLayer);
          var lastW = mapWidth();
          window.addEventListener('resize', function () { var w = mapWidth(); if (Math.abs(w - lastW) > 8) { lastW = w; drawMap(); } });
          document.documentElement.classList.add('fi-ready');
        });
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
