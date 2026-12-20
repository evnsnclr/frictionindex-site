/* Friction Index: what politics.html and forecast.html share (window.FIBrief). The two pages follow the home page:
   heavy rules, large condensed figures, serif words, the same chart frame (chart.js draws the axes), a bar that
   follows down the page, an entrance once per chart, none under prefers-reduced-motion.

   chart(lines, opts) -> {svg, meta}   a line chart on chart.js's frame: any number of lines, each with its own class
                                        (colour comes from a class, never from a name), dash and mark shape; a
                                        logarithmic axis when opts.log; a "today" rule; a label at each line's end
   mount(box, draw)                     draws at the box's size, again when its width changes; scrub and entrance
   party(code)                          the rule for a party code from the data: name, letter, class, dash, mark shape
   partyMark(code)                      the small mark that goes beside a party's name (an SVG string)
   numeral(text, cls)                   a large figure, its unit smaller beside it
   jump(items)                          the bar that follows down the page
   No dependencies beyond chart.js and core.js. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h;
  var NS = 'http://www.w3.org/2000/svg';

  /* party: decided by the `party` field of a line, a point or a row; d, r, i or other */
  var PARTY = {
    d: { code: 'd', name: 'Democrats', one: 'Democrat', letter: 'D', cls: 'pt-d', dash: '', shape: 'circle' },
    r: { code: 'r', name: 'Republicans', one: 'Republican', letter: 'R', cls: 'pt-r', dash: '6 3', shape: 'square' },
    i: { code: 'i', name: 'Independents', one: 'Independent', letter: 'I', cls: 'pt-i', dash: '2 3', shape: 'diamond' },
    other: { code: 'other', name: 'Other', one: 'Other', letter: 'O', cls: 'pt-other', dash: '2 3', shape: 'diamond' }
  };
  function party(code) { return Object.prototype.hasOwnProperty.call(PARTY, code) ? PARTY[code] : null; }

  function r2(n) { return typeof n === 'number' && isFinite(n) ? String(Math.round(n * 100) / 100) : '0'; }

  /* a mark: circle, square or diamond, filled or hollow */
  function markSvg(shape, x, y, r, cls, hollow, attrs) {
    var a = ' class="bx-mark' + (hollow ? ' bx-hollow' : '') + (cls ? ' ' + cls : '') + '" data-shape="' + shape + '"' + (attrs || '') + ' stroke-width="1.2"';
    if (shape === 'square') { return '<rect' + a + ' x="' + r2(x - r * 0.9) + '" y="' + r2(y - r * 0.9) + '" width="' + r2(r * 1.8) + '" height="' + r2(r * 1.8) + '"/>'; }
    if (shape === 'diamond') {
      var q = r * 1.25;
      return '<path' + a + ' d="M' + r2(x) + ',' + r2(y - q) + 'L' + r2(x + q) + ',' + r2(y) + 'L' + r2(x) + ',' + r2(y + q) + 'L' + r2(x - q) + ',' + r2(y) + 'Z"/>';
    }
    return '<circle' + a + ' cx="' + r2(x) + '" cy="' + r2(y) + '" r="' + r2(r) + '"/>';
  }
  function partyMark(code, size) {
    var p = party(code), s = size || 11;
    if (!p) { return ''; }
    return '<svg class="pm" width="' + s + '" height="' + s + '" viewBox="0 0 12 12" aria-hidden="true" focusable="false" data-party="' + p.code + '">' +
      markSvg(p.shape, 6, 6, 4, p.cls, false) + '</svg>';
  }
  /* mark + name, for a key or a label */
  function partyLabel(code, text) {
    var p = party(code);
    var el = h('span', { class: 'bx-party', 'data-party': p ? p.code : '' });
    el.insertAdjacentHTML('beforeend', partyMark(code));
    el.appendChild(document.createTextNode(' ' + (text || (p ? p.name : ''))));
    return el;
  }

  /* ---------- numbers ---------- */

  /* 1.5T, 81B, 31.6M: at most three figures */
  function shortNum(v) {
    var a = Math.abs(v), u = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    for (var i = 0; i < u.length; i++) {
      if (a >= u[i][0]) { var x = a / u[i][0]; return (v < 0 ? '−' : '') + (x >= 100 ? x.toFixed(0) : x.toFixed(1)).replace(/\.0$/, '') + u[i][1]; }
    }
    return C.fmtValue(v, { kind: 'number', decimals: a < 10 && a % 1 ? 1 : 0 });
  }
  /* a value of a file, short: currency and large counts in K, M, B, T; anything else by the file's own format */
  function shortValue(v, fmt) {
    fmt = fmt || {};
    if (v == null || !isFinite(v)) { return '–'; }
    if (fmt.kind === 'currency') { return (v < 0 ? '−$' : '$') + shortNum(Math.abs(v)); }
    if (fmt.kind === 'compact') { return shortNum(v) + FI.str(fmt.suffix); }
    return C.fmtValue(v, fmt);
  }

  var NUM = /^([^0-9−-]*)([−-]?[0-9][0-9.,]*)(.*)$/;
  function numeral(text, cls) {
    var t = FI.str(text) || '–', m = NUM.exec(t);
    var el = h('span', { class: 'bx-num' + (cls ? ' ' + cls : '') });
    if (!m) { el.textContent = t; return el; }
    if (m[1]) { el.appendChild(h('span', { class: 'bx-unit bx-unit-pre', text: m[1] })); }
    el.appendChild(document.createTextNode(m[2]));
    if (m[3]) { el.appendChild(h('span', { class: 'bx-unit', text: m[3] })); }
    return el;
  }

  /* ---------- motion ---------- */

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function motion() { return !(mq && mq.matches); }
  var io = null;
  function seen(el, fn) {
    if (typeof IntersectionObserver !== 'function') { fn(); return; }
    if (!io) {
      io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) {
          if (!en.isIntersecting) { return; }
          io.unobserve(en.target);
          var f = en.target._bxSeen; en.target._bxSeen = null;
          if (f) { f(); }
        });
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.15 });
    }
    el._bxSeen = fn;
    io.observe(el);
  }
  /* a chart arrives once: its lines are uncovered from the left, its bars rise; a redraw after that is just drawn */
  var arrived = typeof WeakMap === 'function' ? new WeakMap() : null;
  function entrance(box, node) {
    if (!arrived || !node) { return; }
    var st = arrived.get(box);
    if (st === 'done') { return; }
    if (!motion()) { arrived.set(box, 'done'); return; }
    node.classList.add('bx-pre');
    function go() {
      if (!node.isConnected) { return; }
      arrived.set(box, 'running');
      node.classList.add('bx-go');
      setTimeout(function () { if (node.isConnected) { arrived.set(box, 'done'); } node.classList.remove('bx-pre', 'bx-go'); }, 950);
    }
    if (st === 'running') { go(); return; }
    arrived.set(box, 'pending');
    seen(box, go);
  }

  /* ---------- the chart ---------- */

  /* ticks of a logarithmic axis that hold [lo, hi]: 1, 2, 5 of each power of ten; powers of ten alone when that is
     more than six ticks */
  function logTicks(lo, hi) {
    function build(mults) {
      var out = [];
      for (var e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)) + 1; e++) { mults.forEach(function (m) { out.push(m * Math.pow(10, e)); }); }
      var a = 0, b = out.length - 1;
      while (a < out.length - 1 && out[a + 1] <= lo * 1.0000001) { a++; }
      while (b > 0 && out[b - 1] >= hi * 0.9999999) { b--; }
      return out.slice(a, b + 1);
    }
    var t = build([1, 2, 5]);
    return t.length > 6 ? build([1]) : t;
  }

  /* lines: [{id, label, cls, dash, width, shape, marks: 'all'|'last'|'none', hollow, pts: [{t, v, partial}], note}]
     opts: {width, height, fmt, log, zero, domain: [t0, t1], today, ariaLabel, maxTicks, labelValue} */
  function chart(lines, opts) {
    opts = opts || {};
    var W = Math.max(200, Math.round(opts.width || 600)), H = Math.max(140, Math.round(opts.height || W * 0.5));
    var fs = opts.fs || 12.5, fmt = opts.fmt || { kind: 'number', decimals: 0 };
    var log = !!opts.log;
    var all = [];
    lines.forEach(function (l) { (l.pts || []).forEach(function (p) { if (p.v != null && isFinite(p.v) && (!log || p.v > 0)) { all.push(p); } }); });
    var head = '<svg xmlns="' + NS + '" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" class="fi-chart bx-svg" font-size="' + fs + '" role="img" aria-label="' +
      C.esc(opts.ariaLabel || 'Chart') + '"';
    var meta = { lines: [], plot: null, ts: [], x0: 0, x1: 1 };
    if (!all.length) { return { svg: head + '><text x="' + r2(W / 2) + '" y="' + r2(H / 2) + '" text-anchor="middle" fill="#4a4a4a">no data</text></svg>', meta: meta }; }
    var dom = Array.isArray(opts.domain) ? opts.domain.slice() : [Math.min.apply(null, all.map(function (p) { return p.t; })), Math.max.apply(null, all.map(function (p) { return p.t; }))];
    if (!(dom[1] > dom[0])) { dom = [dom[0] - 183 * FI.DAY, dom[1] + 183 * FI.DAY]; }
    var inDom = all.filter(function (p) { return p.t >= dom[0] && p.t <= dom[1]; });
    var vals = inDom.map(function (p) { return p.v; });
    var T = function (v) { return log ? Math.log10(v) : v; };
    var ys, labels;
    if (log) {
      var tk = logTicks(Math.min.apply(null, vals), Math.max.apply(null, vals));
      ys = { y0: T(tk[0]), y1: T(tk[tk.length - 1]), ticks: tk.map(T) };
      /* the unit once, at the top of the axis */
      var bare = { kind: fmt.kind, decimals: fmt.decimals, suffix: '' };
      labels = tk.map(function (v, i) { return shortValue(v, i === tk.length - 1 ? fmt : bare); });
    } else {
      ys = C.yScaleCap(vals, !!opts.zero, Math.min(opts.maxTicks || 4, Math.max(2, Math.floor((H - 40) / (fs * 2.4)))));
      labels = C.tickLabels(ys, fmt);
    }
    /* the label at a line's end: its name, and its latest value when asked */
    var ends = lines.map(function (l) {
      var pts = (l.pts || []).filter(function (p) { return p.v != null && isFinite(p.v) && (!log || p.v > 0) && p.t >= dom[0] && p.t <= dom[1]; }).sort(function (a, b) { return a.t - b.t; });
      var last = pts[pts.length - 1];
      var val = opts.labelValue && last ? shortValue(last.v, fmt) : '';
      return { l: l, pts: pts, last: last, text: FI.str(l.label), val: val };
    });
    var LEAD = 12;
    var labW = function (s) { return String(s).split('').reduce(function (w, ch) { return w + fs * (/[A-Z0-9$]/.test(ch) ? 0.66 : 0.52); }, 0); };
    var widest = ends.reduce(function (m, e) { return Math.max(m, e.text ? labW(e.text + (e.val ? ' ' + e.val : '')) : 0); }, 0);
    var mr = widest ? Math.min(Math.round(W * 0.36), Math.ceil(LEAD + 6 + widest)) : 10;
    var fr = C.frame(W, H, dom[0], dom[1], ys, labels, fs, { mr: mr, mt: opts.today != null ? Math.ceil(fs * 1.7) : undefined });
    var X = fr.X, plot = fr.plot;
    var Y = function (v) { return fr.Y(T(v)); };
    meta.plot = plot; meta.x0 = dom[0]; meta.x1 = dom[1];
    var o = [fr.o.join('')];
    if (opts.today != null && opts.today >= dom[0] && opts.today <= dom[1]) {
      var tx = X(opts.today);
      o.push('<g class="bx-today" data-t="' + opts.today + '" aria-hidden="true"><line x1="' + r2(tx) + '" x2="' + r2(tx) + '" y1="' + r2(plot.top - 3) + '" y2="' + r2(plot.bottom) +
        '" stroke="#000" stroke-width="0.9" stroke-dasharray="1 2.5"/><text x="' + r2(tx) + '" y="' + r2(plot.top - 6) + '" text-anchor="' + (tx > plot.right - 20 ? 'end' : 'middle') +
        '" fill="#000">today</text></g>');
    }
    o.push('<g class="fi-data bx-data">');
    var endList = [], tsSet = {};
    ends.forEach(function (e) {
      var l = e.l, cls = l.cls ? ' ' + l.cls : '', pa = l.party ? ' data-party="' + l.party + '"' : '';
      var mp = e.pts.map(function (p) { return { t: p.t, v: p.v, x: X(p.t), y: Y(p.v), partial: !!p.partial, future: !!p.future }; });
      meta.lines.push({ id: l.id, label: l.label, cls: l.cls || '', party: l.party || '', shape: l.shape || 'circle', pts: mp });
      if (!mp.length) { return; }
      mp.forEach(function (p) { tsSet[p.t] = true; });
      var d = '', dot = '';
      mp.forEach(function (p, k) {
        if (k && (p.partial || mp[k - 1].partial)) { dot += 'M' + r2(mp[k - 1].x) + ',' + r2(mp[k - 1].y) + 'L' + r2(p.x) + ',' + r2(p.y); d += 'M' + r2(p.x) + ',' + r2(p.y); return; }
        d += (k ? 'L' : 'M') + r2(p.x) + ',' + r2(p.y);
      });
      var id = ' data-id="' + C.esc(l.id) + '"' + pa;
      o.push('<path class="bx-line' + cls + '"' + id + ' d="' + d + '" fill="none" stroke-width="' + (l.width || 1.8) + '"' + (l.dash ? ' stroke-dasharray="' + l.dash + '" data-dash="' + l.dash + '"' : '') +
        ' stroke-linejoin="round"/>');
      if (dot) { o.push('<path class="bx-line bx-open' + cls + '"' + id + ' d="' + dot + '" fill="none" stroke-width="1" stroke-dasharray="1 2" stroke-linecap="round"/>'); }
      var which = l.marks || 'last';
      mp.forEach(function (p, k) {
        if (which === 'none' || (which === 'last' && k !== mp.length - 1)) { return; }
        o.push(markSvg(l.shape || 'circle', p.x, p.y, l.r || (which === 'all' ? 2.6 : 3), l.cls, !!l.hollow || p.partial, id + ' data-t="' + p.t + '"' + (p.future ? ' data-future="1"' : '')));
      });
      if (e.text) { endList.push({ y: e.last ? Y(e.last.v) : 0, y0: e.last ? Y(e.last.v) : 0, x: X(e.last.t), text: e.text, val: e.val, cls: l.cls || '', id: l.id, party: l.party || '' }); }
    });
    o.push('</g><g class="bx-endlabels">');
    C.layoutLabels(endList, fs * 1.2, fs * 0.6, H - 4).forEach(function (e) {
      var lx = plot.right + LEAD;
      if (Math.abs(e.y - e.y0) > 2 || lx - e.x > 18) { o.push('<line class="bx-leader" x1="' + r2(e.x + 4) + '" y1="' + r2(e.y0) + '" x2="' + r2(lx - 3) + '" y2="' + r2(e.y) + '" stroke="#777" stroke-width="0.6"/>'); }
      o.push('<text class="bx-lab' + (e.cls ? ' ' + e.cls : '') + '" data-id="' + C.esc(e.id) + '"' + (e.party ? ' data-party="' + e.party + '"' : '') + ' x="' + r2(lx) + '" y="' + r2(e.y) + '" dy="0.32em">' +
        C.esc(e.text) + (e.val ? ' <tspan font-weight="bold">' + C.esc(e.val) + '</tspan>' : '') + '</text>');
    });
    o.push('</g><g class="bx-hover" visibility="hidden" aria-hidden="true"><line class="bx-guide" x1="0" x2="0" y1="' + r2(plot.top) + '" y2="' + r2(plot.bottom) + '" stroke="#000" stroke-width="0.75"/></g>');
    meta.ts = Object.keys(tsSet).map(Number).sort(function (a, b) { return a - b; });
    return { svg: head + '>' + o.join('') + '</svg>', meta: meta };
  }

  /* reading a chart: the pointer, a finger or the arrow keys pick a date; onRead(t, [{line, p}]) writes it out;
     onRead(null) when the reader leaves */
  function scrub(svg, meta, onRead) {
    if (!svg || !meta.plot || !meta.ts.length) { return; }
    var hover = svg.querySelector('.bx-hover'), guide = svg.querySelector('.bx-guide');
    var cur = null;
    function show(t) {
      if (t === cur) { return; }
      cur = t;
      if (t == null) { hover.setAttribute('visibility', 'hidden'); onRead(null, []); return; }
      var x = meta.plot.left + (t - meta.x0) / (meta.x1 - meta.x0) * (meta.plot.right - meta.plot.left);
      guide.setAttribute('x1', r2(x)); guide.setAttribute('x2', r2(x));
      hover.setAttribute('visibility', 'visible');
      var rows = [];
      meta.lines.forEach(function (l) { l.pts.forEach(function (p) { if (p.t === t) { rows.push({ line: l, p: p }); } }); });
      onRead(t, rows);
    }
    function at(clientX) {
      var r = svg.getBoundingClientRect();
      if (!r.width) { return null; }
      var vb = svg.viewBox.baseVal, x = (clientX - r.left) / r.width * vb.width;
      var t = meta.x0 + (x - meta.plot.left) / (meta.plot.right - meta.plot.left) * (meta.x1 - meta.x0);
      var best = null, bd = Infinity;
      meta.ts.forEach(function (q) { var d = Math.abs(q - t); if (d < bd) { bd = d; best = q; } });
      return best;
    }
    svg.addEventListener('pointermove', function (ev) { show(at(ev.clientX)); });
    svg.addEventListener('pointerdown', function (ev) { show(at(ev.clientX)); });
    svg.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') { show(null); } });
    svg.setAttribute('tabindex', '0');
    svg.addEventListener('keydown', function (ev) {
      var i = cur == null ? -1 : meta.ts.indexOf(cur);
      if (ev.key === 'ArrowRight') { i = i < 0 ? meta.ts.length - 1 : Math.min(meta.ts.length - 1, i + 1); }
      else if (ev.key === 'ArrowLeft') { i = i < 0 ? meta.ts.length - 1 : Math.max(0, i - 1); }
      else if (ev.key === 'Home') { i = 0; }
      else if (ev.key === 'End') { i = meta.ts.length - 1; }
      else if (ev.key === 'Escape') { show(null); return; }
      else { return; }
      ev.preventDefault();
      show(meta.ts[i]);
    });
    svg.addEventListener('blur', function () { show(null); });
  }

  /* draw(width, height) -> {svg, meta, onRead}; drawn now and whenever the box's width changes */
  function mount(box, draw) {
    function go() {
      var w = Math.round(box.clientWidth);
      if (!w) { return; }
      var r = draw(w, Math.round(box.clientHeight) || Math.round(w * 0.5));
      if (!r) { return; }
      box.innerHTML = r.svg;
      var svg = box.querySelector('svg');
      if (r.onRead && r.meta) { scrub(svg, r.meta, r.onRead); }
      entrance(box, svg);
    }
    go();
    FI.onWidth(box, go);
  }

  /* ---------- page furniture ---------- */

  function masthead() {
    var md = document.querySelector('meta[name="description"]'), sd = document.getElementById('bx-desc');
    if (sd && md) { sd.textContent = md.getAttribute('content') || ''; }
    var a = document.getElementById('bx-updated'), f = document.getElementById('foot-updated');
    if (a && f) { a.textContent = f.textContent; }
  }

  /* the bar that follows down the page: items [{id, label}] of sections that are on the page */
  function jump(items) {
    var bar = document.getElementById('bx-jump'), first = document.querySelector('.bx-head');
    items = items.filter(function (it) { it.el = document.getElementById(it.id); return it.el && !it.el.hidden; });
    if (!bar || !first || items.length < 2) { return; }
    var inner = h('div', { class: 'bx-jump-in' });
    inner.appendChild(h('a', { class: 'bx-jump-home', href: '#top', text: document.querySelector('.wordmark a').textContent }));
    var list = h('ol', { class: 'bx-jump-list', role: 'list' });
    items.forEach(function (it) { it.a = h('a', { href: '#' + it.id, text: it.label }); list.appendChild(h('li', null, [it.a])); });
    inner.appendChild(list);
    bar.appendChild(inner);
    bar.hidden = false;
    var on = false, current = null, raf = 0;
    function update() {
      raf = 0;
      var show = first.getBoundingClientRect().bottom < 0;
      if (show !== on) { on = show; bar.classList.toggle('bx-on', on); }
      if (!on) { return; }
      var line = bar.offsetHeight + Math.max(24, window.innerHeight * 0.3), now = null;
      items.forEach(function (it, i) {
        var top = it.el.getBoundingClientRect().top;
        var foot = i === items.length - 1 && window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 2;
        if (top <= line || (foot && top < window.innerHeight)) { now = it; }
      });
      if (now === current) { return; }
      current = now;
      items.forEach(function (it) { if (it === now) { it.a.setAttribute('aria-current', 'location'); } else { it.a.removeAttribute('aria-current'); } });
      if (now && list.scrollWidth > list.clientWidth) { list.scrollLeft = Math.max(0, now.a.offsetLeft - (list.clientWidth - now.a.offsetWidth) / 2); }
    }
    function queue() { if (!raf) { raf = requestAnimationFrame(update); } }
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    update();
  }

  /* "Source · licence", each from the file; the licence as the site's licence table classes it */
  function sourceLine(src, extra) {
    var p = h('p', { class: 'bx-src' });
    if (!FI.isObj(src)) { return p; }
    var url = FI.safeUrl(src.url), name = FI.shortSource(FI.str(src.name));
    p.appendChild(document.createTextNode('Source: '));
    p.appendChild(url ? h('a', { href: url, rel: 'noopener noreferrer', text: name }) : document.createTextNode(name));
    (extra || []).forEach(function (x) { if (x) { p.appendChild(document.createTextNode(' · ')); p.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); } });
    return p;
  }

  function ready() { document.documentElement.classList.add('fi-ready'); }

  window.FIBrief = {
    PARTY: PARTY, party: party, partyMark: partyMark, partyLabel: partyLabel, markSvg: markSvg, chart: chart, mount: mount, scrub: scrub, entrance: entrance,
    numeral: numeral, shortValue: shortValue, shortNum: shortNum, logTicks: logTicks, motion: motion, seen: seen, masthead: masthead, jump: jump,
    sourceLine: sourceLine, ready: ready, r2: r2
  };
})();
