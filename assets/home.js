/* Friction Index: the home page (index.html with no ?stage=). The US tile map is the lead graphic with the six
   stages beside it (each a cell: stage, the lead series' latest value, its period, its change, its chart); what
   moved against a year earlier beside the newest publications; the US among countries; then every stage as a row of
   small charts. Nothing is written by hand: every name, number, period and count comes from data/registry.json,
   data/status.json, data/extras.json, data/states/index.json, data/geo, data/analysis/movers.json,
   data/analysis/intl_us_rank.json, data/intl and the series files. Charts, map and list are drawn by the shared
   modules (FI, FITileMap, FIList); this file arranges them and animates what they drew. stage.js starts it
   (window.FIHome.render) once the registry is in.

   RULES (all computed)
     Fresh         a value is shown only when its period ended within the last 12 months.
     Map measures  the measures of data/states/index.json that belong to a chain stage, fresh. Shown first: the
                   measure whose period ended most recently (file order breaks a tie); the headline names the measure
                   on the map and the others are the buttons beside it. A measure with two periods shows its longest
                   one. The field is state.html's: per million when at least 26 states have a rate, else the file's
                   values, so a state reads the same here and on its own page.
     Map figure    the large figure above the map is the map's value at reading size: never more decimals than the
                   map's own, at most one decimal from 1 up, and two significant digits below 1 (48.3, 8.2, 0.45).
     Stage charts  the stage's lead series first, then its other series newest first (data/status.json last_point,
                   registry order breaks a tie); any series whose printed value is not fresh is skipped. The first
                   four are drawn; the lead is the stage's cell beside the map. Stages in registry order everywhere.
                   Files are fetched four a stage, and more only where one of the four is not fresh.
     What moved    data/analysis/movers.json, 1y window, in its own order (size of the move against the series' own
                   history), chain series only. A row is listed only when (1) its period ended within the last 120
                   days, (2) the card's own change test (FI.headline -> C.changeParts) prints an arrow for the same
                   series, and (3) the move is unusual in the direction printed (the file's z has the arrow's sign:
                   a rise smaller than the series usually makes is not listed as a rise). The row prints the card's
                   phrase and value. (4) A change that prints as less than one point or one percent is not
                   listed. At most two rows per stage while other stages still have rows; five rows. The file's
                   rows are read in its order, a few files at a time, until five rows stand.
     World         of the fresh comparisons with a US place (data/analysis/intl_us_rank.json), the one that places
                   the US among the most countries (newest period breaks a tie): top five and the United States.

   MOTION (once each, never looping, none under prefers-reduced-motion; all styles set through classes or CSSOM)
     charts draw in when first seen (lines left to right, bars up from the baseline, fills after); large figures
     count up; map tiles arrive in a short sweep and cross-fade when the measure changes. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store, TM = window.FITileMap;
  var YEAR = 366 * FI.DAY, RECENT = 120 * FI.DAY, MIN_RATED = 26;
  var PER_STAGE = 4, TOP = 5, MOVERS = 5, MOVER_POOL = 45, MOVER_BATCH = 6, PER_STAGE_MOVERS = 2;

  function chainStages() { return store.stages.filter(function (s) { return s.id !== 'context'; }); }
  function entriesOf(id) { return store.entries.filter(function (e) { return e.chain && !e.section && e.stage === id; }); }
  function isFresh(t, cadence, span) {
    if (t == null) { return false; }
    var end = C.periodEnd(t, cadence) || t;
    return FI.TODAY - end <= (span || YEAR);
  }
  function stageById(id) { return store.stages.filter(function (x) { return x.id === id; })[0] || null; }

  /* ---------- masthead line ---------- */
  function masthead() {
    var md = document.querySelector('meta[name="description"]'), sd = document.getElementById('home-desc');
    if (sd && md) { sd.textContent = md.getAttribute('content') || ''; }
    /* the date data/status.json was written, as in the footer */
    var a = document.getElementById('home-updated'), f = document.getElementById('foot-updated');
    if (a && f) { a.textContent = f.textContent; }
  }

  /* ====================================================================== motion */

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function motion() { return !(mq && mq.matches) && !document.documentElement.classList.contains('hm-still'); }
  function now() { return window.performance && performance.now ? performance.now() : Date.now(); }

  /* call fn once, the first time el is on screen */
  var seenIO = null;
  function seen(el, fn) {
    if (typeof IntersectionObserver !== 'function') { fn(); return; }
    if (!seenIO) {
      seenIO = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) {
          if (!en.isIntersecting) { return; }
          seenIO.unobserve(en.target);
          var f = en.target._hmSeen; en.target._hmSeen = null;
          if (f) { f(); }
        });
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.15 });
    }
    el._hmSeen = fn;
    seenIO.observe(el);
  }

  /* "24.7%" -> the figure, its unit smaller beside it. The whole text is in the element for screen readers from the
     start; the drawn copy beside it is the one that counts up. */
  var NUM = /^([^0-9−-]*)([−-]?)([0-9][0-9.,]*)(.*)$/;
  function fillNum(el, text) {
    var t = FI.str(text) || '–', m = NUM.exec(t);
    el._hmText = t;
    el.classList.toggle('hm-long', t.length > 6);
    el.textContent = '';
    el.appendChild(h('span', { class: 'sr-only', text: t }));
    var vis = h('span', { class: 'hm-vis', 'aria-hidden': 'true' });
    el.appendChild(vis);
    el._hmDig = null;
    if (!m) { vis.textContent = t; return el; }
    if (m[1]) { vis.appendChild(h('span', { class: 'hm-unit hm-unit-pre', text: m[1] })); }
    var dig = h('span', { class: 'hm-dig', text: m[2] + m[3] });
    vis.appendChild(dig);
    if (m[4]) { vis.appendChild(h('span', { class: 'hm-unit', text: m[4] })); }
    el._hmDig = dig;
    el._hmParts = { sign: m[2], body: m[3] };
    return el;
  }
  function numeral(text, cls) { return fillNum(h('span', { class: cls + ' hm-num' }), text); }
  function numValue(el) {
    var p = el && el._hmParts;
    if (!p) { return null; }
    var v = parseFloat(p.body.replace(/,/g, ''));
    return isFinite(v) ? v : null;
  }
  /* count the drawn figure from `from` (0 unless given) to its value; the width it will need is held meanwhile */
  function roll(el, from, ms) {
    var dig = el && el._hmDig, p = el && el._hmParts, to = numValue(el);
    if (!dig || to == null || !motion()) { return; }
    var dec = (p.body.split('.')[1] || '').length, commas = p.body.indexOf(',') >= 0;
    var a = from != null && isFinite(from) ? from : 0;
    if (a === to) { return; }
    function fmt(v) {
      var s = v.toFixed(dec);
      if (commas) { var q = s.split('.'); q[0] = q[0].replace(/\B(?=(\d{3})+$)/g, ','); s = q.join('.'); }
      return p.sign + s;
    }
    var w = dig.getBoundingClientRect().width;
    if (w) { dig.style.minWidth = Math.ceil(w) + 'px'; }
    var t0 = null, dur = ms || 450, token = {};
    el._hmRoll = token;
    dig.textContent = fmt(a);
    function step(t) {
      if (el._hmRoll !== token || el._hmDig !== dig) { return; }
      if (t0 == null) { t0 = t; }
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      if (k >= 1) { dig.textContent = p.sign + p.body; dig.style.minWidth = ''; el._hmRoll = null; return; }
      dig.textContent = fmt(a + (to - a) * e);
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  /* a figure that counts up the first time it is seen (held blank for the frame or two before that) */
  function rollWhenSeen(el, host) {
    var dig = el._hmDig;
    if (!dig || !motion() || numValue(el) == null) { return; }
    el.classList.add('hm-wait');
    seen(host || el, function () { el.classList.remove('hm-wait'); if (el._hmDig === dig) { roll(el, 0); } });
  }

  /* charts drawn by chart.js: the first time one is seen its lines draw left to right, bars rise, fills follow.
     Only classes and custom properties are added to what chart.js drew; they are removed when it is over. */
  var animated = typeof WeakMap === 'function' ? new WeakMap() : null;
  function prepChart(svg) {
    var box = svg.parentNode;
    if (!animated || !box) { return; }
    /* a chart redrawn (its box changed size) before its entrance is over starts it again; after, it is just drawn */
    var st = animated.get(box);
    if (st === 'done') { return; }
    if (!motion()) { animated.set(box, 'done'); return; }
    var g = svg.querySelector('.fi-data');
    var vb = (svg.getAttribute('viewBox') || '').split(/\s+/), W = parseFloat(vb[2]) || 1;
    var kids = g ? g.querySelectorAll('path, line, rect, circle, polygon, polyline, text') : [];
    if (!g || kids.length > 260) { svg.classList.add('hm-a-fade'); }
    else {
      Array.prototype.forEach.call(kids, function (k) {
        var tag = k.tagName.toLowerCase(), fill = k.getAttribute('fill'), x;
        if (tag === 'path' && fill === 'none' && !k.getAttribute('stroke-dasharray') && typeof k.getTotalLength === 'function') {
          var len = 0;
          try { len = k.getTotalLength(); } catch (e) { len = 0; }
          if (len > 0) { k.style.setProperty('--hm-len', String(Math.ceil(len) + 1)); k.classList.add('hm-a-line'); return; }
        }
        if (tag === 'rect' || (tag === 'line' && k.classList.contains('fi-stem'))) {
          x = parseFloat(k.getAttribute(tag === 'rect' ? 'x' : 'x1')) || 0;
          k.classList.add('hm-a-bar', 'hm-d' + Math.max(0, Math.min(7, Math.floor(8 * x / W))));
          return;
        }
        if (tag === 'line' && !k.getAttribute('class')) { return; }
        k.classList.add(tag === 'path' && fill && fill !== 'none' ? 'hm-a-area' : 'hm-a-dot');
      });
    }
    /* a line broken into pieces is drawn as one stroke: each piece starts where the pen reaches it */
    var lines = svg.querySelectorAll('.hm-a-line');
    if (lines.length > 1) {
      var boxes = [], x0 = Infinity, x1 = -Infinity;
      Array.prototype.forEach.call(lines, function (k) {
        var bb = null;
        try { bb = k.getBBox(); } catch (e) { bb = null; }
        boxes.push(bb);
        if (bb) { x0 = Math.min(x0, bb.x); x1 = Math.max(x1, bb.x + bb.width); }
      });
      if (x1 > x0) {
        Array.prototype.forEach.call(lines, function (k, i) {
          var bb = boxes[i];
          if (!bb) { return; }
          k.style.animationDelay = Math.round(520 * (bb.x - x0) / (x1 - x0)) + 'ms';
          k.style.animationDuration = Math.max(40, Math.round(520 * bb.width / (x1 - x0))) + 'ms';
          k.style.animationTimingFunction = 'linear';
        });
      }
    }
    svg.classList.add('hm-pre');
    function go() {
      if (!svg.isConnected) { return; }
      animated.set(box, 'running');
      svg.classList.add('hm-go');
      setTimeout(function () {
        if (svg.isConnected) { animated.set(box, 'done'); }
        svg.classList.remove('hm-pre', 'hm-go', 'hm-a-fade');
        Array.prototype.forEach.call(svg.querySelectorAll('.hm-a-line, .hm-a-bar, .hm-a-area, .hm-a-dot'), function (k) {
          k.classList.remove('hm-a-line', 'hm-a-bar', 'hm-a-area', 'hm-a-dot', 'hm-d0', 'hm-d1', 'hm-d2', 'hm-d3', 'hm-d4', 'hm-d5', 'hm-d6', 'hm-d7');
          k.style.removeProperty('--hm-len');
          k.style.animationDelay = ''; k.style.animationDuration = ''; k.style.animationTimingFunction = '';
        });
      }, 1250);
    }
    if (st === 'running') { go(); return; }
    animated.set(box, 'pending');
    seen(box, go);
  }
  function watchCharts(root) {
    if (typeof MutationObserver !== 'function' || !root) { return; }
    new MutationObserver(function (recs) {
      recs.forEach(function (r) {
        Array.prototype.forEach.call(r.addedNodes, function (n) {
          if (n.nodeType !== 1) { return; }
          if (n.matches && n.matches('svg.fi-chart:not(.tm-svg), .chart-survey > svg, .hm-spark-survey > svg')) { prepChart(n); }
        });
      });
    }).observe(root, { childList: true, subtree: true });
  }

  /* ====================================================================== the map */

  var docs = {}, topics = [], cur = null, sel = null, shown = null, mapCard = null, lastInput = 'mouse', mapDraws = 0;

  /* measure names and periods: the same rules as state.js */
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
    return order.map(function (k, i) {
      var t = by[k];
      t.layers.sort(function (a, b) { return windowOf(a.id) === 'all' ? -1 : windowOf(b.id) === 'all' ? 1 : 0; });
      t.layer = t.layers[0];
      t.name = topicName(t.layer.title);
      t.idx = i;
      t.to = FI.isObj(t.layer.period) ? C.parseDate(FI.str(t.layer.period.to)) : null;
      return t;
    });
  }
  /* the field a measure is shown in: state.js's rule, so the figure for a state is the one its page shows */
  function fieldOf(L) {
    var d = docs[L.id];
    if (!FI.isObj(d) || !FI.isObj(d.rates) || !FI.isObj(d.rates.values)) { return 'values'; }
    var n = Object.keys(d.rates.values).filter(function (k) { return C.toNum(d.rates.values[k]) != null; }).length;
    return n >= MIN_RATED ? 'rates' : 'values';
  }
  function stateLink(code) { return 'state.html#layer=' + encodeURIComponent(cur.layer.id) + '&st=' + code; }

  /* a map value at reading size: never more decimals than the map prints, at most one from 1 up, two significant
     digits below 1 */
  function readSize(v, m) {
    var a = Math.abs(v), d = a >= 1 || a === 0 ? 1 : Math.ceil(-Math.log(a) / Math.LN10) + 1;
    d = Math.max(0, Math.min(d, m.decimals));
    var s = a.toFixed(d).split('.');
    s[0] = s[0].replace(/\B(?=(\d{3})+$)/g, ',');
    return (v < 0 ? '−' : '') + s.join('.') + (m.unit === 'percent' ? '%' : '');
  }

  /* value text and place of one tile, from the model the map is drawn from */
  function tileFacts(m, code) {
    var t = m.tiles.filter(function (x) { return x.code === code; })[0];
    if (!t) { return null; }
    var all = m.tiles.filter(function (x) { return x.v != null; });
    return {
      name: t.name, has: t.v != null,
      value: t.v == null ? '–' : readSize(t.v, m),
      unit: t.v != null && m.unit === 'per_million' ? 'per million' : '',
      note: t.v == null ? (t.sup ? 'too few to show' : 'no data') : FI.ordinal(1 + all.filter(function (x) { return x.v > t.v; }).length) + ' of ' + all.length
    };
  }

  /* the line above the map: a state's name, value and place. With nothing pointed at: the highest state.
     from: a number to count from (the measure changed), true to count from zero, else the figure is just set. */
  function readout(code, from) {
    var r = $('#hm-readout'), m = mapCard && mapCard._model;
    if (!m) { r.textContent = ''; return; }
    var which = code || (m.top.length ? m.top[0].code : null);
    var f = which ? tileFacts(m, which) : null;
    shown = code || null;
    if (!f) { r.textContent = ''; return; }
    r.textContent = '';
    r.className = 'hm-readout' + (code ? ' hm-on' : '') + (code && code === sel ? ' hm-picked' : '');
    var val = numeral(f.value, 'hm-ro-val');
    r.appendChild(val);
    var side = h('span', { class: 'hm-ro-side' });
    side.appendChild(h('a', { class: 'hm-ro-name', href: stateLink(which), text: f.name + ' →' }));
    side.appendChild(h('span', { class: 'hm-ro-note', text: (f.unit ? f.unit + ' · ' : '') + (code || !f.has ? f.note : 'highest of ' + m.tiles.filter(function (x) { return x.v != null; }).length) }));
    r.appendChild(side);
    r._hmVal = val;
    if (from != null && from !== false) { roll(val, from === true ? 0 : from, 420); }
  }
  function readoutValue() { var r = $('#hm-readout'); return r && r._hmVal ? numValue(r._hmVal) : null; }

  function mapWidth() {
    var box = $('#hm-map');
    return Math.max(240, Math.min(box.clientWidth || 600, 720));
  }

  /* a click, tap or Enter picks a state and keeps it in the line above the map (its name there opens its page);
     the same again, or Escape, lets it go. The map never leaves the page by itself. */
  function choose(code) {
    var ok = code && TM.NAME[code] ? code : null;
    if (ok && ok === sel) { ok = null; if (mapCard && mapCard._tm) { mapCard._tm.select(null, true); } }
    sel = ok;
    readout(sel);
    if (sel) { var f = tileFacts(mapCard._model, sel); if (f) { FI.announce(f.name + ': ' + f.value + (f.unit ? ' ' + f.unit : '') + ', ' + f.note); } }
  }

  /* how: 'first' (tiles arrive in a sweep), 'switch' (the old map fades over the new), else plain */
  function drawMap(how) {
    var box = $('#hm-map');
    var old = mapCard && mapCard.parentNode === box ? mapCard : null;
    Array.prototype.forEach.call(box.querySelectorAll('.hm-map-old'), function (x) { x.remove(); });
    if (old && how === 'switch' && motion()) {
      old.classList.add('hm-map-old');
      old.removeAttribute('id');
      old.setAttribute('aria-hidden', 'true');
      Array.prototype.forEach.call(old.querySelectorAll('[tabindex]'), function (x) { x.setAttribute('tabindex', '-1'); });
      setTimeout(function () { old.remove(); }, 320);
    } else { box.textContent = ''; }
    mapCard = null;
    var L = cur.layer, d = docs[L.id];
    if (!FI.isObj(d)) { box.appendChild(h('p', { class: 'grey', text: '–' })); return; }
    mapCard = TM.card(d, { width: mapWidth(), uid: 'hm' + (mapDraws++), field: fieldOf(L), noHead: true, selected: sel, onSelect: choose });
    var svg = mapCard.querySelector('svg');
    if (svg && motion() && (how === 'first' || how === 'switch')) {
      var cols = {};
      mapCard._model.tiles.forEach(function (t) { cols[t.code] = t.col + 0.6 * t.row; });
      Array.prototype.forEach.call(svg.querySelectorAll('.tm-tile'), function (n) {
        n.style.setProperty('--hm-i', String(Math.round((cols[n.getAttribute('data-st')] || 0) * 10) / 10));
      });
      mapCard.classList.add(how === 'first' ? 'hm-map-in' : 'hm-map-x');
      var mc = mapCard;
      setTimeout(function () { mc.classList.remove('hm-map-in', 'hm-map-x'); }, 900);
    }
    box.appendChild(mapCard);
    if (!svg) { return; }
    /* the map is one tab stop: the tile, not the drawing around it */
    svg.setAttribute('tabindex', '-1');
    function codeAt(target) {
      while (target && target !== svg) {
        if (target.getAttribute && target.getAttribute('data-st')) { return target.getAttribute('data-st'); }
        target = target.parentNode;
      }
      return null;
    }
    svg.addEventListener('pointerdown', function (ev) { lastInput = ev.pointerType === 'mouse' ? 'mouse' : 'touch'; }, true);
    svg.addEventListener('keydown', function () { lastInput = 'key'; }, true);
    svg.addEventListener('pointerover', function (ev) {
      if (ev.pointerType !== 'mouse') { return; }
      var c = codeAt(ev.target);
      if (c && c !== shown) { readout(c); }
    });
    svg.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') { readout(sel); } });
    svg.addEventListener('focusin', function (ev) {
      var c = codeAt(ev.target);
      if (c && lastInput === 'key') { readout(c); }
    });
    svg.addEventListener('keyup', function (ev) {
      lastInput = 'key';
      var c = codeAt(ev.target);
      if (c && c !== shown) { readout(c); }
    });
    /* Tab from a state goes to the line above the map, which still names that state: its link is the way in */
    svg.addEventListener('focusout', function (ev) {
      if (lastInput === 'key' && !(ev.relatedTarget && $('#hm-readout').contains(ev.relatedTarget))) { readout(sel); }
    });
  }

  function setTopic(t, how) {
    var was = readoutValue();
    cur = t;
    $('#hm-map-h').textContent = t.name;
    var L = t.layer, m = TM.model(docs[L.id], { field: fieldOf(L) });
    var parts = [];
    if (m.unit === 'per_million') { parts.push('Per million people'); }
    /* a measure taken at one date is named by its month */
    var pf = FI.isObj(L.period) ? FI.str(L.period.from) : '', pt = FI.isObj(L.period) ? FI.str(L.period.to) : '';
    var w = windowLabel(L) || (pf && pf === pt && C.parseDate(pf) != null ? C.periodLabel(C.parseDate(pf), 'monthly') : m.period);
    if (w) { parts.push(parts.length ? w.charAt(0).toLowerCase() + w.slice(1) : w); }
    $('#hm-map-dek').textContent = parts.join(', ');
    drawMap(how);
    readout(sel, how === 'first' ? true : how === 'switch' && was != null ? was : null);
  }

  function bootMap() {
    function none() { $('#hm-layers').hidden = true; $('#hm-mapcol').hidden = true; $('.hm-hero').classList.add('hm-hero-one'); return null; }
    if (!TM) { return Promise.resolve(none()); }
    return FI.loadJSON(FI.ROOT + 'data/states/index.json').then(function (ix) {
      if (!FI.isObj(ix) || !Array.isArray(ix.layers)) { return none(); }
      var chain = {};
      chainStages().forEach(function (s) { chain[s.id] = true; });
      var layers = ix.layers.filter(function (L) { return FI.isObj(L) && FI.validId(L.id) && L.chain !== false && !L.section && chain[FI.str(L.stage)]; });
      var files = {};
      store.items.forEach(function (it) { if (it.kind === 'geo') { files[it.id] = it.file; } });
      return Promise.all(layers.map(function (L) {
        var f = files[L.id] || 'data/geo/' + L.id + '.json';
        return FI.loadJSON(FI.ROOT + f).then(function (d) { docs[L.id] = FI.isObj(d) ? d : null; });
      })).then(function () {
        topics = buildTopics(layers.filter(function (L) { return docs[L.id]; })).filter(function (t) { return t.to != null && FI.TODAY - t.to <= YEAR; });
        if (!topics.length) { return none(); }
        var first = topics.slice().sort(function (a, b) { return b.to - a.to || a.idx - b.idx; })[0];
        var bar = $('#hm-layers'), btns = [];
        /* the headline names the measure on the map; each button is one of the others and, pressed, takes the name
           of the measure it replaced (so it keeps its place and the focus) */
        topics.filter(function (t) { return t !== first; }).forEach(function (t) {
          var b = h('button', { type: 'button', 'data-key': t.key, text: t.name });
          b._hmTopic = t;
          b.addEventListener('click', function () {
            var next = b._hmTopic, was = cur;
            b._hmTopic = was; b.textContent = was.name; b.setAttribute('data-key', was.key);
            sel = null;
            setTopic(next, 'switch');
            fitBar();
            FI.announce(next.name);
          });
          /* one group: left and right move between the buttons */
          b.addEventListener('keydown', function (ev) {
            var i = btns.indexOf(b), n = ev.key === 'ArrowRight' ? i + 1 : ev.key === 'ArrowLeft' ? i - 1 : -1;
            if (n >= 0 && n < btns.length) { ev.preventDefault(); btns[n].focus(); }
          });
          btns.push(b);
          bar.appendChild(b);
        });
        bar.hidden = !btns.length;
        bar.classList.add('hm-ready');
        /* the word before the buttons goes where the row would not hold it */
        function fitBar() {
          bar.classList.remove('hm-tight');
          if (bar.scrollWidth > bar.clientWidth + 1) { bar.classList.add('hm-tight'); }
        }
        setTopic(first, 'first');
        fitBar();
        $('#hm-readout').addEventListener('focusout', function (ev) {
          if (shown !== sel && !(ev.relatedTarget && $('#hm-map').contains(ev.relatedTarget))) { readout(sel); }
        });
        window.addEventListener('resize', fitBar);
        var lastW = mapWidth();
        window.addEventListener('resize', function () { var w = mapWidth(); if (Math.abs(w - lastW) > 8) { lastW = w; drawMap(); readout(sel); } });
        return true;
      });
    });
  }

  /* ====================================================================== stages: cells and small charts */

  function lastPoint(id) { var s = store.status[id]; return s ? C.parseDate(FI.str(s.last_point)) : null; }

  /* candidates of a stage in drawing order: lead, then newest first */
  function candidates(st) {
    var ents = entriesOf(st.id);
    var lead = ents.filter(function (e) { return e.id === st.lead; });
    var rest = ents.filter(function (e) { return e.id !== st.lead && lastPoint(e.id) != null; })
      .sort(function (a, b) { return lastPoint(b.id) - lastPoint(a.id) || a.idx - b.idx; });
    return lead.concat(rest).map(function (e) { return e.id; });
  }
  /* what a card prints for a loaded series: its latest complete value, and whether that value is fresh */
  function headOf(id) {
    var raw = store.series[id];
    if (!raw) { return null; }
    var s = FI.display(id, raw, null), hl = FI.headline(s);
    return hl.latest ? { s: s, hl: hl, fresh: isFresh(hl.latest.t, FI.str(s.cadence)) } : null;
  }

  /* the one signal colour: the latest drawn point of a cell's chart (a class on the mark chart.js drew) */
  function markLast(box) {
    var g = box.querySelector('svg.fi-chart .fi-data');
    if (!g || g.querySelector('.hm-last')) { return; }
    var c = g.querySelectorAll('circle'), r = c.length ? c : g.querySelectorAll('rect');
    if (r.length) { r[r.length - 1].classList.add('hm-last'); }
  }

  /* figures too wide for their cells (another font, a long value) step down a size, then another: all six together,
     so the row of figures stays one size */
  function fitCells(cells) {
    var nums = cells.map(function (a) { return a.querySelector('.hm-c-num'); }).filter(Boolean);
    function over() { return nums.some(function (n) { var top = n.parentNode; return top.clientWidth && top.scrollWidth > top.clientWidth + 1; }); }
    function set(c, on) { nums.forEach(function (n) { n.classList.toggle(c, on); }); }
    set('hm-tight', false); set('hm-tighter', false);
    /* phones stack the figure over its period: only the figure itself can be too wide there */
    if (over()) { set('hm-tight', true); }
    if (over()) { set('hm-tighter', true); }
  }

  function tallyCell(st, id) {
    var x = headOf(id), raw = store.series[id], title = FI.str(raw.title) || id;
    var a = h('a', { class: 'hm-cell', href: '#stage-' + st.id, 'data-stage': st.id, 'data-id': id });
    var num = numeral(x.hl.num, 'hm-c-num');
    var per = h('span', { class: 'hm-c-per' }), chg = h('span', { class: 'hm-c-chg' }), cmp = h('span', { class: 'hm-c-cmp' });
    a.appendChild(h('span', { class: 'hm-c-stage', text: st.label }));
    a.appendChild(h('span', { class: 'hm-c-top' }, [num, h('span', { class: 'hm-c-side' }, [per, chg, cmp])]));
    a.appendChild(h('span', { class: 'hm-c-title', text: title }));
    var box = h('span', { class: 'chart hm-spark', 'aria-hidden': 'true' });
    a.appendChild(box);
    function side(period, ch) {
      per.textContent = period || '';
      chg.textContent = ch && ch.text ? ch.text : '';
      cmp.textContent = ch && ch.text && ch.cmp ? ch.cmp : '';
    }
    function rest() {
      a.classList.remove('hm-reading');
      if (num._hmText !== x.hl.num) { fillNum(num, x.hl.num); }
      side(x.hl.period, x.hl.change);
    }
    side(x.hl.period, x.hl.change);
    rollWhenSeen(num, a);

    /* the crosshair of the site's charts (FI.register): the figure, period and change follow the point under the
       pointer, or under the arrow keys while the cell has focus, and return when it leaves */
    var view = null;
    function draw() {
      view = null;
      if (!box.clientWidth) { return; }
      var sv = C.surveyModel(x.s, null, { card: true });
      if (sv) {
        box.classList.add('hm-spark-survey');
        box.textContent = '';
        var res = C.surveyBars(sv, { width: Math.max(140, Math.round(box.clientWidth) || 200), uid: 'hmt' + st.id, ariaLabel: title, card: true, title: title });
        box.insertAdjacentHTML('beforeend', res.svg);
        return;
      }
      if (x.hl.n < 4) { box.classList.add('hm-spark-none'); return; }
      var rv = FI.drawInto(box, x.s, { range: '5y' });
      if (!rv || !rv.svg) { return; }
      markLast(box);
      view = {
        key: 'hm-cell-' + st.id, svg: rv.svg, meta: rv.meta, series: x.s, noFocus: true,
        onRead: function (p) {
          if (!p) { rest(); return; }
          var r = FI.pointReadout(x.s, p), cut = r.value.lastIndexOf(' · ');
          a.classList.add('hm-reading');
          num._hmRoll = null;
          fillNum(num, cut > 0 ? r.value.slice(0, cut) : r.value);
          side(cut > 0 ? r.value.slice(cut + 3) : '', r.change);
          if (FI.cross.source === view) { FI.announce(title + ': ' + r.value + (r.delta ? ', ' + r.delta : '')); }
        }
      };
      FI.register(view);
    }
    a.addEventListener('keydown', function (ev) {
      if (!view || !view.meta || !view.meta.pts.length) { return; }
      var pts = view.meta.pts, k = ev.key, idx = -1, i;
      if (FI.cross.t != null) { for (i = 0; i < pts.length; i++) { if (idx < 0 || Math.abs(pts[i].t - FI.cross.t) < Math.abs(pts[idx].t - FI.cross.t)) { idx = i; } } }
      if (k === 'ArrowRight') { idx = idx < 0 ? pts.length - 1 : Math.min(pts.length - 1, idx + 1); }
      else if (k === 'ArrowLeft') { idx = idx < 0 ? pts.length - 1 : Math.max(0, idx - 1); }
      else if (k === 'Home') { idx = 0; }
      else if (k === 'End') { idx = pts.length - 1; }
      else { return; }
      ev.preventDefault();
      FI.setCross(pts[idx].t, view, true);
    });
    a.addEventListener('blur', function () { if (view && FI.cross.source === view) { FI.clearCross(); } });
    a.addEventListener('click', function () { FI.clearCross(); });
    return { el: a, draw: draw, box: box };
  }

  function stageSection(st, ids) {
    var n = entriesOf(st.id).length;
    var sec = h('section', { class: 'hm-stage', id: 'stage-' + st.id, 'aria-labelledby': 'stage-h-' + st.id, tabindex: '-1' });
    sec.appendChild(h('div', { class: 'hm-stage-head' }, [
      h('h2', { class: 'hm-stage-name', id: 'stage-h-' + st.id, text: st.label }),
      h('a', { class: 'hm-stage-all', href: '?stage=' + encodeURIComponent(st.id), text: 'all ' + n + ' →' })
    ]));
    var grid = h('div', { class: 'hm-grid' });
    ids.forEach(function (id) { grid.appendChild(FI.card(id, { heading: 'h3', keySuffix: '-hm' }).el); });
    sec.appendChild(grid);
    return sec;
  }

  /* the first PER_STAGE fresh series of every stage, in candidate order. Only as many files as that takes are
     fetched: PER_STAGE a stage, then one more for each that turned out not fresh (or missing). */
  function pickStages(cand) {
    var stages = chainStages(), picks = {}, at = {};
    stages.forEach(function (st) { picks[st.id] = []; at[st.id] = 0; });
    function round() {
      var ids = [], taken = {};
      stages.forEach(function (st) {
        var need = PER_STAGE - picks[st.id].length;
        taken[st.id] = cand[st.id].slice(at[st.id], at[st.id] + Math.max(0, need));
        at[st.id] += taken[st.id].length;
        ids = ids.concat(taken[st.id]);
      });
      if (!ids.length) { return picks; }
      return FI.loadSeries(ids).then(function () {
        stages.forEach(function (st) {
          taken[st.id].forEach(function (id) { var x = headOf(id); if (x && x.fresh) { picks[st.id].push(id); } });
        });
        return round();
      });
    }
    return Promise.resolve(round());
  }

  var shownStages = [];
  function renderStages(picks) {
    var stages = chainStages();
    var tally = $('#hm-tally'), host = $('#hm-stages');
    var cells = [];
    stages.forEach(function (st) {
      if (picks[st.id].length) { cells.push(tallyCell(st, picks[st.id][0])); shownStages.push(st); }
    });
    tally.textContent = '';
    cells.forEach(function (c) { tally.appendChild(c.el); });
    function fit() { fitCells(cells.map(function (c) { return c.el; })); }
    fit();
    cells.forEach(function (c) {
      c.draw();
      /* the chart fills what the cell has left: redrawn when its width or its height changes */
      if (typeof ResizeObserver === 'function') {
        var lw = c.box.clientWidth, lh = c.box.clientHeight, raf = 0;
        new ResizeObserver(function () {
          var w = c.box.clientWidth, hh = c.box.clientHeight;
          if (Math.abs(w - lw) < 1 && Math.abs(hh - lh) < 2) { return; }
          lw = w; lh = hh;
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(function () { c.draw(); fit(); });
        }).observe(c.box);
      }
    });
    window.addEventListener('resize', fit);
    stages.forEach(function (st) { if (picks[st.id].length) { host.appendChild(stageSection(st, picks[st.id])); } });
    if (!cells.length) { $('#hm-tallycol').hidden = true; $('.hm-hero').classList.add('hm-hero-one'); }
  }

  /* ====================================================================== what moved */

  /* the file's rows that are news: chain series, a period that ended in the last 120 days, in the file's order */
  function moverPool(doc) {
    var w = FI.isObj(doc) && FI.isObj(doc.windows) ? doc.windows['1y'] : null;
    var ranked = w && Array.isArray(w.ranked) ? w.ranked : [];
    return ranked.filter(function (r) {
      return FI.isObj(r) && FI.validId(r.id) && store.byId[r.id] && store.byId[r.id].chain && !store.byId[r.id].section && isFresh(C.parseDate(FI.str(r.t)), FI.str(r.cadence), RECENT);
    }).slice(0, MOVER_POOL).map(function (r) { return { id: r.id, z: C.toNum(r.z) }; });
  }
  /* a row only where the card itself prints an arrow, and the move is unusual in that direction; the phrase and the
     value are the card's */
  function moverOk(r) {
    var x = headOf(r.id);
    if (!x || !isFresh(x.hl.latest.t, FI.str(x.s.cadence), RECENT) || x.hl.within || !x.hl.change || !x.hl.change.dir || !/^[▲▼] /.test(x.hl.change.text)) { return null; }
    if (r.z == null || (r.z > 0) !== (x.hl.change.dir > 0)) { return null; }
    /* a change that prints as less than one point or one percent is not a headline */
    var pm = /^[▲▼] ([0-9.,]+)\s?(pp|%)$/.exec(x.hl.change.text);
    if (pm && parseFloat(pm[1].replace(/,/g, '')) < 1) { return null; }
    return { id: r.id, x: x, stage: store.byId[r.id].stage };
  }
  /* rows in the file's order, at most PER_STAGE_MOVERS a stage; rows past that fill what is left at the end. The
     files are fetched MOVER_BATCH at a time and no further than the row that completes the list. */
  function pickMovers(pool) {
    var rows = [], count = {}, later = [], i = 0;
    function round() {
      if (rows.length >= MOVERS || i >= pool.length) {
        later.forEach(function (r) { if (rows.length < MOVERS) { rows.push(r); } });
        return rows;
      }
      var batch = pool.slice(i, i + MOVER_BATCH);
      i += batch.length;
      return FI.loadSeries(batch.map(function (r) { return r.id; })).then(function () {
        batch.forEach(function (b) {
          var r = rows.length < MOVERS ? moverOk(b) : null;
          if (!r) { return; }
          if ((count[r.stage] || 0) >= PER_STAGE_MOVERS) { later.push(r); return; }
          count[r.stage] = (count[r.stage] || 0) + 1;
          rows.push(r);
        });
        return round();
      });
    }
    return Promise.resolve(round());
  }
  function renderMovers(rows) {
    if (!rows.length) { return false; }
    var ol = $('#hm-movers-list');
    rows.forEach(function (r) {
      var ch = r.x.hl.change, st = stageById(r.stage), up = ch.dir > 0;
      var big = numeral(ch.text.slice(2), 'hm-chg-n');
      var li = h('li', { class: 'hm-mover', 'data-id': r.id, 'data-stage': r.stage }, [
        h('span', { class: 'hm-chg' }, [h('span', { class: 'hm-arrow', 'aria-hidden': 'true', text: up ? '▲' : '▼' }), h('span', { class: 'sr-only', text: up ? 'up ' : 'down ' }), big]),
        h('span', { class: 'hm-mover-body' }, [
          h('a', { class: 'hm-mover-title', href: 'series.html?id=' + encodeURIComponent(r.id), text: FI.str(store.series[r.id].title) || r.id }),
          h('span', { class: 'hm-mover-vals' }, [h('b', { text: r.x.hl.num }), ' ' + r.x.hl.period + (ch.cmp ? ' · ' + ch.cmp : '')])
        ]),
        st ? h('a', { class: 'hm-mover-stage', href: '#stage-' + st.id, text: st.label }) : null
      ]);
      ol.appendChild(li);
      rollWhenSeen(big, li);
    });
    $('#hm-movers').hidden = false;
    return true;
  }

  /* ====================================================================== world */

  function bootWorld() {
    return FI.loadJSON(FI.ROOT + 'data/analysis/intl_us_rank.json').then(function (d) {
      if (!FI.isObj(d) || !Array.isArray(d.files)) { return null; }
      var rows = d.files.filter(function (r) {
        return FI.isObj(r) && r.chain === true && store.itemById[r.id] && C.toNum(r.rank) != null && C.toNum(r.of) != null && C.toNum(r.value) != null &&
          isFresh(C.parseDate(FI.str(r.t)), FI.str(r.cadence));
      }).sort(function (a, b) { return C.toNum(b.of) - C.toNum(a.of) || C.parseDate(b.t) - C.parseDate(a.t); });
      var pick = rows[0];
      if (!pick) { return null; }
      var it = store.itemById[pick.id];
      var nAll = store.items.filter(function (x) { return /^intl_/.test(x.kind); }).length;
      return FI.loadJSON(FI.ROOT + it.file).then(function (doc) {
        if (!FI.isObj(doc) || !Array.isArray(doc.countries)) { return null; }
        var fmt = doc.format || pick.format || { kind: 'number', decimals: 1 };
        var arr = [];
        doc.countries.forEach(function (c) {
          if (!FI.isObj(c) || !Array.isArray(c.points)) { return; }
          var p = c.points.filter(function (q) { return FI.isObj(q) && q.t === pick.t && C.toNum(q.v) != null; })[0];
          if (p) { arr.push({ code: FI.str(c.iso2), name: FI.str(c.name) || FI.str(c.iso2), v: C.toNum(p.v) }); }
        });
        arr.sort(function (a, b) { return b.v - a.v || (a.code < b.code ? -1 : 1); });
        arr.forEach(function (x, i) { x.rank = i && arr[i - 1].v === x.v ? arr[i - 1].rank : i + 1; });
        var us = arr.filter(function (x) { return x.code === 'US'; })[0];
        if (!us || arr.length < TOP) { return null; }
        var show = arr.slice(0, TOP);
        if (show.indexOf(us) < 0) { show.push(us); }
        var max = arr[0].v > 0 ? arr[0].v : 1;
        var title = (FI.str(doc.title) || it.title).replace(/\s*\([^)]*\)\s*$/, '');
        var href = 'world.html#' + encodeURIComponent(it.id);
        var sec = $('#hm-world');
        var rank = numeral(FI.ordinal(us.rank), 'hm-w-rank');
        sec.appendChild(h('div', { class: 'hm-w-lead' }, [
          h('p', { class: 'hm-kicker' }, [h('a', { href: 'world.html', text: 'World' })]),
          h('h2', { class: 'hm-h hm-w-h', id: 'hm-world-h' }, [h('a', { href: href, text: title })]),
          h('p', { class: 'hm-w-place' }, [
            rank,
            h('span', { class: 'hm-w-of' }, [h('b', { text: us.name }), ' of ' + arr.length + ' countries · ' + C.periodLabel(C.parseDate(pick.t), FI.str(doc.cadence))])
          ]),
          h('p', { class: 'hm-more' }, [h('a', { href: 'world.html', text: nAll ? 'all ' + nAll + ' comparisons →' : 'all countries →' })])
        ]));
        var ol = h('ol', { class: 'hm-bars', role: 'list' });
        show.forEach(function (x, i) {
          var bar = h('span', { class: 'hm-bar' });
          bar.style.width = Math.max(0.5, 100 * x.v / max).toFixed(2) + '%';
          bar.style.setProperty('--hm-i', String(i));
          ol.appendChild(h('li', { class: 'hm-bar-row' + (x === us ? ' hm-us' : '') + (x === us && i === TOP ? ' hm-gap' : '') }, [
            h('span', { class: 'hm-bar-rank', text: String(x.rank) }),
            h('span', { class: 'hm-bar-name', text: x.name }),
            h('span', { class: 'hm-bar-track', 'aria-hidden': 'true' }, [bar]),
            h('span', { class: 'hm-bar-val', text: C.fmtValue(x.v, fmt) })
          ]));
        });
        sec.appendChild(ol);
        sec.hidden = false;
        rollWhenSeen(rank, sec);
        if (motion()) {
          ol.classList.add('hm-pre');
          seen(ol, function () { ol.classList.add('hm-go'); setTimeout(function () { ol.classList.remove('hm-pre', 'hm-go'); }, 1200); });
        }
        return true;
      });
    });
  }

  /* ====================================================================== the bar that follows down the page */

  function bootJump() {
    var bar = $('#hm-jump'), hero = $('.hm-hero');
    if (!bar || !hero) { return; }
    var items = [];
    /* the bar moves down this page; the masthead's US and World open other pages, so these two are named for what
       they are here */
    if (!$('#hm-mapcol').hidden) { items.push({ id: 'hm-mapcol', label: 'Map' }); }
    if (!$('#hm-world').hidden) { items.push({ id: 'hm-world', label: 'Countries' }); }
    shownStages.forEach(function (st) { items.push({ id: 'stage-' + st.id, label: st.label }); });
    if (items.length < 3) { return; }
    var inner = h('div', { class: 'hm-jump-in' });
    inner.appendChild(h('a', { class: 'hm-jump-home', href: '#top', text: $('.wordmark a').textContent }));
    var list = h('ol', { class: 'hm-jump-list', role: 'list' });
    items.forEach(function (it) {
      it.el = document.getElementById(it.id);
      it.a = h('a', { href: '#' + it.id, text: it.label });
      list.appendChild(h('li', null, [it.a]));
    });
    inner.appendChild(list);
    bar.appendChild(inner);
    bar.hidden = false;
    var on = false, current = null, raf = 0;
    function update() {
      raf = 0;
      var show = hero.getBoundingClientRect().bottom < 40;
      if (show !== on) { on = show; bar.classList.toggle('hm-on', on); }
      if (!on) { return; }
      var line = bar.offsetHeight + Math.max(24, window.innerHeight * 0.3), now = null;
      /* the section whose top has passed under the bar most recently, in page order */
      items.slice().sort(function (a, b) { return a.el.getBoundingClientRect().top - b.el.getBoundingClientRect().top; })
        .forEach(function (it, i, all) {
          /* at the foot of the page the last section is the one on screen, however short it is */
          var foot = i === all.length - 1 && window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 2;
          if (it.el.getBoundingClientRect().top <= line || (foot && it.el.getBoundingClientRect().top < window.innerHeight)) { now = it; }
        });
      if (now === current) { return; }
      current = now;
      items.forEach(function (it) {
        if (it === now) { it.a.setAttribute('aria-current', 'location'); } else { it.a.removeAttribute('aria-current'); }
      });
      if (now && list.scrollWidth > list.clientWidth) {
        var left = now.a.offsetLeft - (list.clientWidth - now.a.offsetWidth) / 2;
        if (list.scrollTo) { list.scrollTo({ left: Math.max(0, left), behavior: motion() ? 'smooth' : 'auto' }); } else { list.scrollLeft = Math.max(0, left); }
      }
    }
    function queue() { if (!raf) { raf = requestAnimationFrame(update); } }
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    update();
  }

  /* ====================================================================== two more pages

     One line each for politics.html and forecast.html, under the hero, from the files those pages read:
     this year's bills in Congress naming AI by the sponsor's party (the party of each figure is the `party` field of
     its line; the mark's colour and shape follow it), and the first path of the forecast comparison that carries a
     lead or lag. A file that is missing leaves its line out. */
  var PARTY_MARK = { d: ['circle', 'Democrats'], r: ['square', 'Republicans'] };
  function partyMark(code) {
    var k = PARTY_MARK[code];
    if (!k) { return ''; }
    return '<svg class="pm" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false" data-party="' + code + '">' +
      (k[0] === 'square' ? '<rect class="bx-mark pt-' + code + '" x="2.4" y="2.4" width="7.2" height="7.2"/>' : '<circle class="bx-mark pt-' + code + '" cx="6" cy="6" r="4"/>') + '</svg>';
  }
  function bootEntries() {
    var host = $('#hm-entries');
    if (!host) { return Promise.resolve(null); }
    var pid = 'pol_fed_ai_bills_sponsor_party', fit = store.itemById.forecast_vs_actual;
    var jobs = [store.byId[pid] ? FI.loadSeries([pid]) : null, fit ? FI.loadJSON(FI.ROOT + fit.file) : null];
    return Promise.all(jobs).then(function (res) {
      var any = false;
      var s = store.series[pid], a = $('#hm-entry-politics');
      if (s && a) {
        var pts = C.cleanPoints(s).filter(function (p) { return p.v != null; }), lp = pts[pts.length - 1];
        var lines = (Array.isArray(s.lines) ? s.lines : []).filter(function (l) { return FI.isObj(l) && PARTY_MARK[l.party] && !l.chamber; });
        if (lp && lines.length >= 2) {
          a.appendChild(h('span', { class: 'hm-entry-k', text: 'Politics' }));
          var row = h('span', { class: 'hm-entry-row' });
          lines.forEach(function (l) {
            var v = C.toNum(lp.raw[l.key]);
            var cell = h('span', { class: 'hm-entry-fig', 'data-party': l.party });
            cell.appendChild(numeral(v == null ? '–' : C.fmtValue(v, s.format), 'hm-entry-n'));
            var lab = h('span', { class: 'hm-entry-lab' });
            lab.insertAdjacentHTML('beforeend', partyMark(l.party) + ' ');
            lab.appendChild(document.createTextNode(PARTY_MARK[l.party][1]));
            cell.appendChild(lab);
            row.appendChild(cell);
          });
          row.appendChild(h('span', { class: 'hm-entry-t', text: FI.str(s.title) + ', ' + C.periodLabel(lp.t, s.cadence) + (lp.partial ? ' so far' : '') }));
          a.appendChild(row);
          a.hidden = false; any = true;
        }
      }
      var d = res[1], b = $('#hm-entry-forecast');
      var path = FI.isObj(d) && Array.isArray(d.paths) ? d.paths.filter(function (p) { return FI.isObj(p) && FI.isObj(p.latest) && C.toNum(p.latest.lead_months) != null && FI.str(p.latest.label); })[0] : null;
      if (path && b) {
        var lead = Math.abs(path.latest.lead_months);
        b.appendChild(h('span', { class: 'hm-entry-k', text: 'Forecasts' }));
        var r2 = h('span', { class: 'hm-entry-row' });
        var fg = h('span', { class: 'hm-entry-fig' });
        fg.appendChild(numeral(C.fmtValue(lead, { kind: 'number', decimals: 1 }) + (lead === 1 ? ' month' : ' months'), 'hm-entry-n'));
        fg.appendChild(h('span', { class: 'hm-entry-lab', text: FI.str(path.latest.label) }));
        r2.appendChild(fg);
        r2.appendChild(h('span', { class: 'hm-entry-t', text: FI.str(path.title) + ', ' + FI.str(d.title).replace(/\s+forecast versus actual$/i, '') }));
        b.appendChild(r2);
        b.setAttribute('data-path', FI.str(path.path));
        b.hidden = false; any = true;
      }
      host.hidden = !any;
      return any;
    }).catch(function () { host.hidden = true; return null; });
  }

  /* ====================================================================== boot */

  /* called by stage.js with the registry, status and extras loaded; resolves when the page is drawn */
  function render() {
    masthead();
    watchCharts(document.getElementById('home'));
    var lists = window.FIList ? window.FIList.lists().filter(function (x) { return x.chain; }) : [];
    var listJob = window.FIList ? window.FIList.mount($('#hm-pubs'), lists, { heading: 'h2' }) : Promise.resolve(null);
    var cand = {};
    chainStages().forEach(function (st) { cand[st.id] = candidates(st); });
    var moversDoc = FI.loadJSON(FI.ROOT + 'data/analysis/movers.json');
    /* the rows are picked after the stages, so a file both need is read once */
    var seriesJob = pickStages(cand).then(function (picks) { renderStages(picks); return moversDoc; })
      .then(function (doc) { return pickMovers(moverPool(doc)); }).then(renderMovers);
    return Promise.all([bootMap(), seriesJob, listJob, bootWorld(), bootEntries()]).then(function (res) {
      /* one of the two band columns missing: the other takes the row; both missing: no band */
      if (!res[1] && !res[2]) { $('#hm-band').hidden = true; }
      else if (!res[1] || !res[2]) { $('#hm-band').classList.add('hm-band-one'); }
      bootJump();
      document.documentElement.classList.add('fi-ready');
      if (/^#(stage-[a-z_]+|hm-world|hm-mapcol)$/.test(location.hash)) {
        var el = document.getElementById(location.hash.slice(1));
        if (el) { el.scrollIntoView({ block: 'start' }); }
      }
    });
  }

  window.FIHome = { render: render };
})();
