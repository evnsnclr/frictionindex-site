/* Friction Index: composition strip (100%-stacked horizontal bars). No dependencies; pure SVG-string renderer plus mount.

   LOAD     <link rel="stylesheet" href="assets/extras.css">
            <script src="assets/mix.js"></script>
   CALL     FIMix.render(data, opts) -> SVG string (legend row, one bar per row, totals at right in grey)
            FIMix.layout(data, opts) -> {bars:[{label,total,partial,x,width,segs:[{key,label,value,share,x,width}]}],...}
                                        (pure geometry; used by tests)
            FIMix.mount(el, url, opts) -> Promise<boolean>; fetches url (relative) or takes a parsed object, writes a
                                        <figure> (title, period, SVG, focus readout, source + updated) into el and
                                        re-renders at the element's pixel width on resize. Missing file: el emptied and
                                        hidden, resolves false.
            FIMix.autoMount(root)    -> mounts every [data-fi-mix] element (value = url). Runs on DOMContentLoaded
                                        automatically, so no inline script is needed (CSP script-src 'self').
   DOM      any block element, e.g. <div data-fi-mix="data/staging/mix/<id>.json"></div>
   OPTS     {width: px (default 640), uid: 'm', title: string for aria-label}
   INPUT    multi-period: {"title","period":{"from","to"},"categories":[{"key","label"}],
                           "rows":[{"label":"2023","values":{"key":12}}]}
                  also   "table":[{"t":"2023-01-01","partial":false,"values":{...}}]  (label = year of t)
            single-period: {"categories":[{"key","label","value"}]}  (one bar)
   At most 7 segments: with more than 7 categories the 6 largest are kept (original order) and the rest are summed into
   "Other" (or into the data's own category labelled other...).
   Each segment is a focusable <g tabindex="0" role="img"> whose aria-label gives row, category, value and share.
   Works under node (module.exports) for tests. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else {
    root.FIMix = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { api.autoMount(document); });
      } else { api.autoMount(document); }
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var INK = '#000';
  var GREY = '#555';
  var LIGHT = '#c8c8c8';
  var MAXCAT = 7;
  var FS = 13;
  var counter = 0;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toNum(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : null; }
    if (typeof v === 'string' && v.trim() !== '' && isFinite(+v)) { return +v; }
    return null;
  }

  function parseDate(s) {
    if (typeof s !== 'string') { return null; }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) { return null; }
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return isFinite(t) ? t : null;
  }

  function monthLabel(s) {
    var t = parseDate(s);
    if (t == null) { return ''; }
    var d = new Date(t);
    return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  function dateLabel(s) {
    var t = parseDate(s);
    if (t == null) { return ''; }
    var d = new Date(t);
    return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  }

  function withCommas(v, dec) {
    var s = Math.abs(v).toFixed(dec || 0);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 && +s !== 0 ? '−' : '') + parts.join('.');
  }

  function fmtVal(v) {
    v = toNum(v);
    if (v == null) { return '–'; }
    return withCommas(v, Math.abs(v - Math.round(v)) > 1e-6 ? (Math.abs(v) < 10 ? 2 : 1) : 0);
  }

  function fmtShare(s) {
    if (s == null || !isFinite(s)) { return '–'; }
    return (s > 0 && s < 0.1 ? '<0.1' : s.toFixed(s < 10 ? 1 : 0)) + '%';
  }

  function r2(x) { return Math.round(x * 100) / 100; }
  function f(n) { return (typeof n === 'number' && isFinite(n)) ? String(r2(n)) : '0'; }

  /* Approximate text width for Times at size fs (no DOM measuring, so it runs under node). */
  function textW(s, fs) { return String(s).length * fs * 0.47; }

  function clip(s, maxW, fs) {
    s = String(s);
    if (textW(s, fs) <= maxW) { return s; }
    var n = Math.max(1, Math.floor(maxW / (fs * 0.47)) - 1);
    return s.slice(0, n).replace(/\s+$/, '') + '…';
  }

  /* ---------- normalise input ---------- */

  function normalise(data) {
    data = data && typeof data === 'object' ? data : {};
    var cats = Array.isArray(data.categories) ? data.categories.filter(function (c) {
      return c && typeof c === 'object' && (c.key != null || c.label != null);
    }) : [];
    cats = cats.map(function (c, i) {
      var key = c.key != null ? String(c.key) : 'c' + i;
      return { key: key, label: c.label != null ? String(c.label) : key, value: toNum(c.value) };
    });
    var rows = [];
    if (Array.isArray(data.rows) && data.rows.length) {
      data.rows.forEach(function (r, i) {
        if (!r || typeof r !== 'object') { return; }
        rows.push({ label: r.label != null ? String(r.label) : String(i + 1), values: r.values || {}, partial: r.partial === true });
      });
    } else if (Array.isArray(data.table) && data.table.length) {
      data.table.forEach(function (r, i) {
        if (!r || typeof r !== 'object') { return; }
        var t = parseDate(r.t);
        var lab = r.label != null ? String(r.label) : (t != null ? String(new Date(t).getUTCFullYear()) : String(i + 1));
        rows.push({ label: lab, values: r.values || {}, partial: r.partial === true });
      });
    } else if (cats.length) {
      var vals = {};
      cats.forEach(function (c) { vals[c.key] = c.value; });
      var pf = data.period && data.period.from, pt = data.period && data.period.to;
      var lab = pf || pt ? (monthLabel(pf) + '–' + monthLabel(pt)).replace(/^–|–$/g, '') : '';
      rows.push({ label: lab, values: vals, partial: false, single: true });
    }
    /* fold beyond MAXCAT */
    var other = null;
    if (cats.length > MAXCAT) {
      /* an existing "other" category absorbs the folded ones so the legend never shows two "Other" entries */
      var own = null;
      cats = cats.filter(function (c) {
        if (!own && /^other\b/i.test(c.label)) { own = c; return false; }
        return true;
      });
      /* keep the MAXCAT-1 largest (sum of positive values over all rows), in their original order; fold the rest */
      var size = {};
      cats.forEach(function (c, i) {
        var t = 0;
        rows.forEach(function (r) { var x = toNum(r.values && r.values[c.key]); if (x != null && x > 0) { t += x; } });
        size[c.key] = { t: t, i: i };
      });
      var ranked = cats.slice().sort(function (x, y) { return size[y.key].t - size[x.key].t || size[x.key].i - size[y.key].i; });
      var keep = {};
      ranked.slice(0, MAXCAT - 1).forEach(function (c) { keep[c.key] = true; });
      var extra = cats.filter(function (c) { return !keep[c.key]; });
      cats = cats.filter(function (c) { return keep[c.key]; });
      var keys = extra.map(function (c) { return c.key; });
      if (own) { keys.unshift(own.key); }
      other = { key: '__other', label: own ? own.label : 'Other', fold: keys };
      cats.push(other);
    }
    rows.forEach(function (r) {
      var v = r.values && typeof r.values === 'object' ? r.values : {};
      var out = {};
      cats.forEach(function (c) {
        if (c.fold) {
          var s = null;
          c.fold.forEach(function (k) { var x = toNum(v[k]); if (x != null) { s = (s || 0) + x; } });
          out[c.key] = s;
        } else { out[c.key] = toNum(v[c.key]); }
      });
      r.values = out;
    });
    return { cats: cats, rows: rows, single: rows.length === 1 && rows[0].single === true };
  }

  /* ---------- layout ---------- */

  function layout(data, opts) {
    opts = opts || {};
    var n = normalise(data);
    var W = Math.max(240, Math.min(2400, toNum(opts.width) || 640));
    W = Math.round(W);
    var fs = FS;
    var pad = 1;
    /* legend: wrap items into lines */
    var sw = 11, gap = 5, itemGap = 14, lineH = fs + 7;
    var legend = [], lx = pad, ly = 0, maxItemW = W - 2 * pad;
    n.cats.forEach(function (c, i) {
      var label = clip(c.label, maxItemW - sw - gap, fs);
      var iw = sw + gap + textW(label, fs);
      if (lx > pad && lx + iw > W - pad) { lx = pad; ly += lineH; }
      legend.push({ key: c.key, label: label, full: c.label, i: i, x: lx, y: ly });
      lx += iw + itemGap;
    });
    var legendH = n.cats.length ? ly + lineH + 6 : 0;
    /* columns */
    var labW = 0;
    n.rows.forEach(function (r) { if (!n.single) { labW = Math.max(labW, textW(r.label, fs)); } });
    labW = n.single ? 0 : Math.min(Math.ceil(labW) + 8, Math.round(W * 0.25));
    var totals = n.rows.map(function (r) {
      var s = 0, any = false;
      n.cats.forEach(function (c) { var v = r.values[c.key]; if (v != null && v > 0) { s += v; any = true; } else if (v === 0) { any = true; } });
      return any ? s : null;
    });
    var totText = n.rows.map(function (r, i) { return fmtVal(totals[i]) + (r.partial ? ' so far' : ''); });
    var totW = Math.ceil(totText.reduce(function (m, s) { return Math.max(m, textW(s, fs)); }, textW('0', fs))) + 10;
    var bx = r2(pad + labW), bw = r2(Math.max(40, W - pad - totW - bx));
    var barH = n.single ? 18 : 13, rowH = n.single ? 24 : 19;
    var bars = n.rows.map(function (r, i) {
      var y = legendH + i * rowH;
      var total = totals[i];
      var segs = [];
      if (total != null && total > 0) {
        var cum = 0, prevX = bx;
        n.cats.forEach(function (c, ci) {
          var v = r.values[c.key];
          if (v == null || !(v > 0)) { return; }
          cum += v;
          var x1 = r2(bx + cum / total * bw);
          segs.push({ key: c.key, label: c.label, ci: ci, value: v, share: v / total * 100, x: prevX, width: r2(x1 - prevX) });
          prevX = x1;
        });
        /* last boundary snaps exactly to the bar end */
        if (segs.length) {
          var last = segs[segs.length - 1];
          last.width = r2(r2(bx + bw) - last.x);
        }
      }
      return { label: r.label, partial: r.partial, total: total, totalText: totText[i], y: y, h: barH, x: bx, width: bw, segs: segs };
    });
    var H = Math.ceil(legendH + n.rows.length * rowH + 2);
    return { width: W, height: Math.max(H, 20), fs: fs, legend: legend, legendH: legendH, sw: sw, gap: gap, cats: n.cats,
      bars: bars, single: n.single, labW: labW };
  }

  /* ---------- fills ---------- */

  function defs(uid) {
    var p = 'fim-' + uid + '-';
    return '<defs>' +
      '<pattern id="' + p + 'dd" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#fff"/>' +
      '<rect x="0.5" y="0.5" width="1.6" height="1.6" fill="' + INK + '"/></pattern>' +
      '<pattern id="' + p + 'sd" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#fff"/>' +
      '<rect x="2" y="2" width="1.2" height="1.2" fill="' + INK + '"/></pattern>' +
      '<pattern id="' + p + 'dh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="5" height="5" fill="#fff"/><line x1="0" y1="0" x2="0" y2="5" stroke="' + INK + '" stroke-width="1.4"/></pattern>' +
      '<pattern id="' + p + 'xh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="5" height="5" fill="#fff"/><line x1="0" y1="0" x2="0" y2="5" stroke="' + INK + '" stroke-width="1"/>' +
      '<line x1="0" y1="0" x2="5" y2="0" stroke="' + INK + '" stroke-width="1"/></pattern>' +
      '</defs>';
  }

  function fillOf(i, uid) {
    var p = 'url(#fim-' + uid + '-';
    switch (i) {
      case 0: return INK;
      case 1: return p + 'dd)';
      case 2: return p + 'sd)';
      case 3: return p + 'dh)';
      case 4: return p + 'xh)';
      case 5: return LIGHT;
      default: return '#fff';
    }
  }

  /* ---------- render ---------- */

  function describe(L, title) {
    var s = (title ? title + '. ' : '') + (L.single ? 'Stacked bar' : '100% stacked bars, ' + L.bars.length + ' rows') +
      ', ' + L.cats.length + ' categories. ';
    var last = null;
    for (var i = L.bars.length - 1; i >= 0; i--) { if (L.bars[i].total != null) { last = L.bars[i]; break; } }
    if (!last) { return s + 'No data.'; }
    s += (L.single ? '' : last.label + (last.partial ? ' (so far)' : '') + ': ') + 'total ' + fmtVal(last.total);
    if (last.segs.length) {
      var big = last.segs.reduce(function (m, g) { return g.value > m.value ? g : m; }, last.segs[0]);
      s += '; largest ' + big.label + ' ' + fmtVal(big.value) + ' (' + fmtShare(big.share) + ')';
    }
    return s + '. Tab through segments for values.';
  }

  function render(data, opts) {
    opts = opts || {};
    var uid = String(opts.uid || ('m' + (++counter))).replace(/[^A-Za-z0-9_-]/g, '');
    var L = layout(data, opts);
    var title = opts.title != null ? String(opts.title) : (data && data.title ? String(data.title) : '');
    var fs = L.fs;
    var o = [];
    o.push(defs(uid));
    /* legend */
    o.push('<g class="fim-legend" aria-hidden="true">');
    L.legend.forEach(function (it) {
      var cy = it.y + fs / 2 + 2;
      o.push('<rect x="' + f(it.x + 0.5) + '" y="' + f(cy - L.sw / 2 + 0.5) + '" width="' + f(L.sw - 1) + '" height="' + f(L.sw - 1) +
        '" fill="' + fillOf(it.i, uid) + '" stroke="' + INK + '" stroke-width="0.75"/>');
      o.push('<text x="' + f(it.x + L.sw + L.gap) + '" y="' + f(cy) + '" dy="0.35em" fill="' + INK + '">' +
        (it.label !== it.full ? '<title>' + esc(it.full) + '</title>' : '') + esc(it.label) + '</text>');
    });
    o.push('</g>');
    /* bars */
    var nSeg = 0; /* the strip is one tab stop: arrow keys move between segments */
    L.bars.forEach(function (b) {
      var cy = b.y + b.h / 2 + 2;
      var by = b.y + 2;
      o.push('<g class="fim-row">');
      if (!L.single) {
        o.push('<text x="' + f(b.x - 8) + '" y="' + f(cy) + '" dy="0.35em" text-anchor="end" fill="' + INK + '" aria-hidden="true">' +
          esc(clip(b.label, L.labW - 8, fs)) + '</text>');
      }
      if (!b.segs.length) {
        o.push('<rect x="' + f(b.x) + '" y="' + f(by) + '" width="' + f(b.width) + '" height="' + f(b.h) +
          '" fill="none" stroke="' + LIGHT + '" stroke-width="0.75" stroke-dasharray="2 2"/>');
      }
      b.segs.forEach(function (g) {
        var lab = (L.single ? '' : b.label + (b.partial ? ' (so far)' : '') + ', ') + g.label + ': ' + fmtVal(g.value) +
          ', ' + fmtShare(g.share) + ' of ' + fmtVal(b.total);
        o.push('<g class="fim-seg" tabindex="' + (nSeg++ ? '-1' : '0') + '" role="img" aria-label="' + esc(lab) + '" data-label="' + esc(lab) + '">' +
          '<title>' + esc(lab) + '</title>' +
          '<rect x="' + f(g.x) + '" y="' + f(by) + '" width="' + f(g.width) + '" height="' + f(b.h) + '" fill="' + fillOf(g.ci, uid) +
          '" stroke="' + INK + '" stroke-width="0.75"/></g>');
      });
      o.push('<text x="' + f(b.x + b.width + 8) + '" y="' + f(cy) + '" dy="0.35em" fill="' + GREY + '" aria-hidden="true">' +
        esc(b.totalText) + '</text>');
      o.push('</g>');
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + L.width + ' ' + L.height + '" width="' + L.width +
      '" height="' + L.height + '" class="fim-svg" role="group" aria-label="' + esc(describe(L, title)) + '" font-size="' + fs + '">' +
      o.join('') + '</svg>';
  }

  /* ---------- mount ---------- */

  function loadJSON(url) {
    if (typeof fetch !== 'function') { return Promise.resolve(null); }
    return fetch(url, { cache: 'no-cache', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null; }

  function periodText(p) {
    if (!p || typeof p !== 'object') { return ''; }
    var a = monthLabel(p.from), b = monthLabel(p.to);
    return a && b ? a + '–' + b : a ? 'from ' + a : b ? 'to ' + b : '';
  }

  function hasData(doc) {
    if (!doc || typeof doc !== 'object') { return false; }
    return normalise(doc).rows.length > 0;
  }

  function mount(el, url, opts) {
    if (!el) { return Promise.resolve(false); }
    opts = opts || {};
    var p = (url && typeof url === 'object') ? Promise.resolve(url) : loadJSON(String(url || ''));
    return p.then(function (doc) {
      if (!hasData(doc)) { el.innerHTML = ''; el.hidden = true; return false; }
      var uid = String(opts.uid || ('m' + (++counter))).replace(/[^A-Za-z0-9_-]/g, '');
      var hl = Math.max(2, Math.min(6, Math.round(toNum(opts.headingLevel) || 3)));
      var src = doc.source && typeof doc.source === 'object' ? doc.source : {};
      var href = safeUrl(src.url);
      var srcHtml = src.name ? (href ? '<a href="' + esc(href) + '" rel="noopener noreferrer" referrerpolicy="no-referrer">' +
        esc(src.name) + '</a>' : esc(src.name)) : '';
      var bits = [];
      if (srcHtml) { bits.push(srcHtml); }
      if (src.license) { bits.push(esc(src.license)); }
      if (doc.updated) { bits.push('updated ' + esc(dateLabel(doc.updated) || doc.updated)); }
      el.hidden = false;
      el.innerHTML = '<figure class="fim">' +
        '<h' + hl + ' class="fim-h">' + esc(doc.title || doc.id || '') + '</h' + hl + '>' +
        (periodText(doc.period) ? '<p class="fim-period">' + esc(periodText(doc.period)) + '</p>' : '') +
        '<div class="fim-chart"></div>' +
        '<p class="fim-readout" aria-hidden="true">&#160;</p>' +
        (bits.length ? '<p class="fim-src">' + bits.join(' · ') + '</p>' : '') +
        '</figure>';
      var box = el.querySelector('.fim-chart');
      var readout = el.querySelector('.fim-readout');
      var lastW = 0;
      function draw() {
        var w = Math.floor(box.clientWidth || el.clientWidth || 640);
        if (w === lastW) { return; }
        lastW = w;
        box.innerHTML = render(doc, { width: w, uid: uid });
      }
      draw();
      function show(e) {
        var g = e.target && e.target.closest ? e.target.closest('.fim-seg') : null;
        readout.textContent = g ? g.getAttribute('data-label') : ' ';
      }
      box.addEventListener('keydown', function (e) {
        var step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        var cur = e.target && e.target.closest ? e.target.closest('.fim-seg') : null;
        if (!step || !cur) { return; }
        var all = Array.prototype.slice.call(box.querySelectorAll('.fim-seg'));
        var nx = all[all.indexOf(cur) + step];
        if (!nx) { return; }
        e.preventDefault();
        all.forEach(function (x) { x.setAttribute('tabindex', x === nx ? '0' : '-1'); });
        nx.focus();
      });
      box.addEventListener('focusin', show);
      box.addEventListener('mouseover', show);
      box.addEventListener('focusout', function () { readout.textContent = ' '; });
      box.addEventListener('mouseleave', function () { readout.textContent = ' '; });
      var pending = false;
      function onResize() {
        if (pending) { return; }
        pending = true;
        (window.requestAnimationFrame || setTimeout)(function () { pending = false; draw(); });
      }
      if (typeof ResizeObserver === 'function') { new ResizeObserver(onResize).observe(box); }
      else { window.addEventListener('resize', onResize); }
      return true;
    });
  }

  function autoMount(rootEl) {
    if (!rootEl || !rootEl.querySelectorAll) { return; }
    var els = rootEl.querySelectorAll('[data-fi-mix]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.getAttribute('data-fi-mounted')) { continue; }
      el.setAttribute('data-fi-mounted', '1');
      mount(el, el.getAttribute('data-fi-mix'), { headingLevel: toNum(el.getAttribute('data-heading-level')) || 3 });
    }
  }

  return { render: render, layout: layout, normalise: normalise, mount: mount, autoMount: autoMount };
});
