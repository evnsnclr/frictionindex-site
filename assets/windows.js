/* Friction Index: release-window small multiples. No dependencies; pure string renderers plus an optional mount helper.

   LOAD     <link rel="stylesheet" href="assets/extras.css">
            <script src="assets/windows.js"></script>          (after assets/chart.js is fine; it does not need it)
   CALL     FIWindows.render(outcome, opts)    -> HTML string: one <section> with h2, generated sub line, wrapping row of minis
            FIWindows.renderMini(release, opts) -> HTML string for one mini (opts.yDomain to share a scale)
            FIWindows.mount(el, url, seriesId) -> Promise<boolean>; fetches url (relative), renders the outcome whose
                                                  series_id === seriesId (all outcomes when seriesId is omitted).
                                                  Missing file / unknown id: el is emptied and hidden, resolves false.
            FIWindows.autoMount(root)           -> mounts every [data-fi-windows] element (value = url, optional
                                                  data-series = series_id). Runs on DOMContentLoaded automatically, so a
                                                  page needs no inline script (CSP script-src 'self').
   DOM      any block element, e.g. <div data-fi-windows="data/staging/analysis/release_windows.json"
                                          data-series="some_series_id"></div>
   OPTS     {headingLevel: 2, uid: 'w', sharedY: true, today: msUTC}
   INPUT    {"window":14,"outcomes":[{"series_id","title","unit","releases":[{"name","org","date","values":[{"d","v"}],
             "pre_mean","post_mean","diff","percentile","n_placebo"}]}]}
            also the shape pipelines/event_study_cards.py writes (data/staging/analysis/release_windows.json):
            {"window":{"show":[-14,14],"pre":[-14,-1],"post":[0,13]},"releases":[{"label","date","org"}],
             "series":[{"id","label","effect_kind"}],"cells":[{"release","series","days":[{"d","v"}],"pre_mean",
             "post_mean","effect_kind","percentile","n_placebo_draws"}]}  -> converted by FIWindows.fromCells(doc).
   Windows: pre/post day ranges come from window.pre / window.post when given, else -window..-1 and 1..window.
   Indexing: base = supplied pre_mean when > 0 and within 5% of the mean of values in the pre range, else that computed
   mean. y = v / base * 100. Footer left = post_mean / pre_mean * 100 when both are supplied (pre_mean > 0), else the
   mean of indexed values in the post range. effect_kind "difference": values are plotted as given around a 0 rule and the
   footer is post_mean - pre_mean. Percentile: 0..100 scale; an outcome whose percentiles are all <= 1 is read as
   fractions (cells-shape files are always 0..100). Works under node (module.exports) for tests. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else {
    root.FIWindows = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { api.autoMount(document); });
      } else { api.autoMount(document); }
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 864e5;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var INK = '#000';
  var GRID = '#c8c8c8';
  var RULE = '#6e6e6e';
  var TICK = '#555';
  var W = 180, H = 106, FS = 11.5;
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

  function dateLabel(t) {
    if (t == null) { return ''; }
    var d = new Date(t);
    return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  }

  function num(v, dec) {
    v = toNum(v);
    if (v == null) { return '–'; }
    var s = Math.abs(v).toFixed(dec);
    return (v < 0 && +s !== 0 ? '−' : '') + s;
  }

  function f(n) { return (typeof n === 'number' && isFinite(n)) ? String(Math.round(n * 100) / 100) : '0'; }

  function signed(d) { return d > 0 ? '+' + d : d < 0 ? '−' + Math.abs(d) : '0'; }

  function windowOf(x) {
    var w = toNum(x);
    return w != null && w >= 1 && w <= 120 ? Math.round(w) : 14;
  }

  /* Map d -> numeric value (or null) for integer d in [-win, win]. Never throws. */
  function valueMap(rel, win) {
    var out = {};
    var vals = rel && Array.isArray(rel.values) ? rel.values : [];
    for (var i = 0; i < vals.length; i++) {
      var p = vals[i];
      if (!p || typeof p !== 'object') { continue; }
      var d = toNum(p.d);
      if (d == null || d !== Math.round(d) || d < -win || d > win) { continue; }
      out[d] = toNum(p.v);
    }
    return out;
  }

  function meanRange(map, a, b) {
    var s = 0, n = 0;
    for (var d = a; d <= b; d++) {
      var v = map[d];
      if (v != null) { s += v; n++; }
    }
    return { mean: n ? s / n : null, n: n };
  }

  function percentileOf(p, scale) {
    p = toNum(p);
    if (p == null || p < 0) { return null; }
    if (scale === 1) { p *= 100; }
    return p > 100 ? null : p;
  }

  /* 1 when every supplied percentile of the outcome is within [0,1] (fractions), else 100. */
  function pctScaleOf(rels) {
    var any = false;
    for (var i = 0; i < rels.length; i++) {
      var p = toNum(rels[i] && rels[i].percentile);
      if (p != null) { any = true; if (p > 1) { return 100; } }
    }
    return any ? 1 : 100;
  }

  function range2(x, dflt, win) {
    if (Array.isArray(x) && x.length === 2) {
      var a = toNum(x[0]), b = toNum(x[1]);
      if (a != null && b != null && a === Math.round(a) && b === Math.round(b) && a <= b && a >= -win && b <= win) { return [a, b]; }
    }
    return dflt;
  }

  /* cfg from a window spec: number (half-width) or {show:[a,b],pre:[a,b],post:[a,b]} */
  function cfgOf(w, kind, pctScale) {
    var win = 14;
    if (w && typeof w === 'object' && !Array.isArray(w)) {
      var sh = Array.isArray(w.show) ? Math.max(Math.abs(toNum(w.show[0]) || 0), Math.abs(toNum(w.show[1]) || 0)) : null;
      win = windowOf(sh || null);
    } else { win = windowOf(w); }
    var o = w && typeof w === 'object' ? w : {};
    return { win: win, pre: range2(o.pre, [-win, -1], win), post: range2(o.post, [1, win], win),
      kind: kind === 'difference' ? 'difference' : 'index', pctScale: pctScale === 1 ? 1 : 100 };
  }

  /* Prepared view of one release: indexed points, footer numbers, flags. */
  function prepare(rel, cfg, today) {
    rel = rel && typeof rel === 'object' ? rel : {};
    cfg = cfg && typeof cfg === 'object' ? cfg : cfgOf(cfg);
    var win = cfg.win;
    var kind = rel.effect_kind === 'difference' ? 'difference' : rel.effect_kind ? 'index' : cfg.kind;
    var diffK = kind === 'difference';
    var map = valueMap(rel, win);
    var pre = meanRange(map, cfg.pre[0], cfg.pre[1]);
    var post = meanRange(map, cfg.post[0], cfg.post[1]);
    var preLen = cfg.pre[1] - cfg.pre[0] + 1, postLen = cfg.post[1] - cfg.post[0] + 1;
    var supPre = toNum(rel.pre_mean), supPost = toNum(rel.post_mean);
    var base = null;
    if (!diffK) {
      if (supPre != null && supPre > 0 && (pre.mean == null || Math.abs(pre.mean - supPre) <= 0.05 * supPre)) { base = supPre; }
      else if (pre.mean != null && pre.mean > 0) { base = pre.mean; }
    }
    var pts = [];
    for (var d = -win; d <= win; d++) {
      var v = map.hasOwnProperty(d) ? map[d] : null;
      var y = v == null ? null : diffK ? v : base != null ? v / base * 100 : null;
      pts.push({ d: d, y: y != null && isFinite(y) ? y : null });
    }
    var postIdx = null;
    if (diffK) {
      if (supPre != null && supPost != null) { postIdx = supPost - supPre; }
      else if (post.mean != null) { postIdx = post.mean - (pre.mean != null ? pre.mean : 0); }
    } else if (supPre != null && supPre > 0 && supPost != null) { postIdx = supPost / supPre * 100; }
    else if (base != null && post.mean != null) { postIdx = post.mean / base * 100; }
    if (postIdx != null && !isFinite(postIdx)) { postIdx = null; }
    var t = parseDate(rel.date);
    var flags = [];
    var nowT = toNum(today);
    if (post.n < postLen) {
      if (t != null && nowT != null && t + cfg.post[1] * DAY >= nowT) { flags.push('post-window open · ' + post.n + '/' + postLen + ' days'); }
      else { flags.push(post.n + '/' + postLen + ' post days'); }
    }
    if (pre.n < preLen) { flags.push(pre.n + '/' + preLen + ' pre days'); }
    if (!diffK && base == null) { flags.push('no index base'); }
    if (rel.coverage_drop === true) { flags.push('low-coverage days'); }
    var nPlacebo = toNum(rel.n_placebo);
    return {
      name: String(rel.name || 'Release'), org: String(rel.org || ''), t: t, iso: String(rel.date || ''), kind: kind,
      ref: diffK ? 0 : 100, pts: pts, base: base, post: postIdx, pct: percentileOf(rel.percentile, cfg.pctScale),
      nPlacebo: nPlacebo != null && nPlacebo > 0 ? Math.round(nPlacebo) : null, flags: flags, preN: pre.n, postN: post.n
    };
  }

  /* integer percentile, except 1 decimal inside (0,1) and (99,100) so it never rounds to 0 or 100 */
  function pctText(p) {
    if (p > 0 && p < 0.1) { return '<0.1'; }
    if (p > 99.9 && p < 100) { return '>99.9'; }
    if (p > 0 && p < 1) { return (Math.floor(p * 10) / 10).toFixed(1); }
    if (p > 99 && p < 100) { return (Math.floor(p * 10) / 10).toFixed(1); }
    return String(Math.round(p));
  }

  function niceStep(range, target) {
    if (!(range > 0) || !isFinite(range)) { return 1; }
    var raw = range / target;
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }

  function clean(x) { return parseFloat(x.toPrecision(12)); }

  /* y domain always containing the reference value (100 for an index, 0 for a difference). */
  function yDomain(views, ref) {
    ref = toNum(ref);
    if (ref == null) { ref = views.length && views[0].ref === 0 ? 0 : 100; }
    var lo = ref, hi = ref;
    views.forEach(function (v) {
      v.pts.forEach(function (p) { if (p.y != null && isFinite(p.y)) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); } });
    });
    var minSpan = ref === 0 ? 0 : 2;
    if (ref === 0 && hi - lo === 0) { lo = -1; hi = 1; }
    if (hi - lo < minSpan) { lo = Math.min(lo, ref - 1); hi = Math.max(hi, ref + 1); }
    if (!isFinite(lo) || !isFinite(hi) || hi - lo > 1e12) { lo = ref - 1; hi = ref + 1; }
    var step = niceStep(hi - lo, 3);
    var y0 = clean(Math.floor(lo / step) * step), y1 = clean(Math.ceil(hi / step) * step);
    if (!(y1 > y0)) { y1 = y0 + step; }
    var ticks = [];
    for (var t = y0, g = 0; t <= y1 + step / 2 && g < 10; t = clean(t + step), g++) { ticks.push(t); }
    return { y0: y0, y1: y1, step: step, ticks: ticks };
  }

  function tickText(v, step) {
    var dec = step < 1 ? Math.min(3, Math.ceil(-Math.log(step) / Math.LN10 - 1e-9)) : (step % 1 ? 1 : 0);
    return num(v, dec);
  }

  function svgMini(view, ys, win, uid) {
    var labels = ys.ticks.map(function (t) { return tickText(t, ys.step); });
    var maxLen = labels.reduce(function (m, s) { return Math.max(m, s.length); }, 1);
    var pl = Math.ceil(5 + maxLen * FS * 0.5), pr = W - 6, pt = 6, pb = H - FS - 8;
    function X(d) { return pl + (d + win) / (2 * win) * (pr - pl); }
    function Y(v) { return pb - (v - ys.y0) / (ys.y1 - ys.y0) * (pb - pt); }
    var o = [];
    o.push('<defs><clipPath id="fiw-clip-' + uid + '"><rect x="' + f(pl - 3) + '" y="' + f(pt - 3) + '" width="' +
      f(pr - pl + 6) + '" height="' + f(pb - pt + 6) + '"/></clipPath></defs>');
    o.push('<g class="fiw-grid">');
    ys.ticks.forEach(function (t, i) {
      var yy = Y(t);
      if (t !== view.ref) {
        o.push('<line x1="' + f(pl) + '" x2="' + f(pr) + '" y1="' + f(yy) + '" y2="' + f(yy) + '" stroke="' + GRID +
          '" stroke-width="0.6" stroke-dasharray="2 2"/>');
      }
      o.push('<text x="' + f(pl - 4) + '" y="' + f(yy) + '" dy="0.32em" text-anchor="end" fill="' + TICK + '">' +
        esc(labels[i]) + '</text>');
    });
    o.push('</g>');
    /* reference rules: index 100 (difference: 0) and day 0 */
    var y100 = Y(view.ref);
    o.push('<line class="fiw-ref" x1="' + f(pl) + '" x2="' + f(pr) + '" y1="' + f(y100) + '" y2="' + f(y100) + '" stroke="' +
      RULE + '" stroke-width="0.75" stroke-dasharray="3 2"/>');
    o.push('<line class="fiw-ref" x1="' + f(X(0)) + '" x2="' + f(X(0)) + '" y1="' + f(pt) + '" y2="' + f(pb) + '" stroke="' +
      RULE + '" stroke-width="0.75" stroke-dasharray="3 2"/>');
    /* x ticks */
    var xt = [-win, 0, win];
    if (win >= 6 && win % 2 === 0) { xt = [-win, -win / 2, 0, win / 2, win]; }
    o.push('<g class="fiw-xaxis">');
    xt.forEach(function (d) {
      var xx = X(d);
      var anchor = d === -win ? 'start' : d === win ? 'end' : 'middle';
      o.push('<line x1="' + f(xx) + '" x2="' + f(xx) + '" y1="' + f(pb) + '" y2="' + f(pb + 3) + '" stroke="' + TICK +
        '" stroke-width="0.6"/>');
      o.push('<text x="' + f(xx) + '" y="' + f(pb + FS + 4) + '" text-anchor="' + anchor + '" fill="' + TICK + '">' +
        esc(signed(d)) + '</text>');
    });
    o.push('</g>');
    /* data: plain line, broken at missing days; isolated points drawn as dots */
    var runs = [], cur = [];
    view.pts.forEach(function (p) {
      if (p.y == null) { if (cur.length) { runs.push(cur); } cur = []; } else { cur.push(p); }
    });
    if (cur.length) { runs.push(cur); }
    var data = [];
    runs.forEach(function (run) {
      if (run.length === 1) {
        data.push('<circle cx="' + f(X(run[0].d)) + '" cy="' + f(Y(run[0].y)) + '" r="1.6" fill="' + INK + '"/>');
        return;
      }
      data.push('<path d="' + run.map(function (p, k) { return (k ? 'L' : 'M') + f(X(p.d)) + ',' + f(Y(p.y)); }).join('') +
        '" fill="none" stroke="' + INK + '" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>');
    });
    if (!runs.length) {
      data.push('<text x="' + f(X(win / 2)) + '" y="' + f(pt + (pb - pt) * 0.22) + '" dy="0.32em" text-anchor="middle" fill="' +
        TICK + '">No data</text>');
    }
    o.push('<g class="fiw-data" clip-path="url(#fiw-clip-' + uid + ')">' + data.join('') + '</g>');
    return o.join('');
  }

  function describeMini(view, win) {
    var s = view.name + (view.t != null ? ', ' + dateLabel(view.t) : '') + '. Line chart, days −' + win + ' to +' + win +
      (view.ref === 0 ? ', difference from pre-window mean. ' : ', indexed to pre-window mean = 100. ');
    var nn = view.pts.filter(function (p) { return p.y != null; });
    if (!nn.length) { return s + 'No data.'; }
    s += 'Post-window mean ' + postText(view) + '. ';
    if (view.pct != null) {
      s += 'Higher than ' + pctText(view.pct) + '% of comparable periods. ';
    }
    if (view.flags.length) { s += view.flags.join('; ') + '.'; }
    return s.replace(/\s+$/, '');
  }

  function postText(view) {
    if (view.ref !== 0) { return num(view.post, 1); }
    var v = toNum(view.post);
    if (v == null) { return '–'; }
    var a = Math.abs(v), dec = a === 0 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : Math.min(6, 1 - Math.floor(Math.log(a) / Math.LN10));
    var s = num(v, dec);
    return +a.toFixed(dec) === 0 ? s.replace(/^−/, '') : v > 0 ? '+' + s : s;
  }

  function miniHtml(view, ys, win, opts) {
    var uid = String((opts && opts.uid) || ('w' + (++counter))).replace(/[^A-Za-z0-9_-]/g, '');
    var hl = Math.max(2, Math.min(6, Math.round(toNum(opts && opts.headingLevel) || 2))) + 1;
    if (hl > 6) { hl = 6; }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" class="fiw-svg" role="img" aria-label="' +
      esc(describeMini(view, win)) + '" font-size="' + FS + '">' + svgMini(view, ys, win, uid) + '</svg>';
    var title = esc(view.name) + (view.t != null ? ' <span class="fiw-date">' + esc(dateLabel(view.t)) + '</span>' : '');
    /* right of the footer: a mark only when the window sits above (▲) or below (▼) the usual band; the number is in the title */
    var band = opts && opts.band;
    var hi = view.pct != null && band && view.pct > band.upper, lo = view.pct != null && band && view.pct < band.lower;
    var pct = hi ? '▲' : lo ? '▼' : '';
    var pctTitle = view.pct == null ? '' : 'Higher than ' + pctText(view.pct) + '% of comparable periods';
    return '<div class="fiw-mini">' +
      '<h' + hl + ' class="fiw-t">' + title + '</h' + hl + '>' +
      '<div class="fiw-chart">' + svg + '</div>' +
      '<p class="fiw-foot"><span class="fiw-post">' + esc(postText(view)) + '</span>' +
      '<span class="fiw-pct"' + (pctTitle ? ' title="' + esc(pctTitle) + '"' : '') + '>' + esc(pct) + '</span></p>' +
      (view.flags.length ? '<p class="fiw-flag">' + esc(view.flags.join(' · ')) + '</p>' : '') +
      '</div>';
  }

  function todayOf(opts) {
    var t = toNum(opts && opts.today);
    if (t != null) { return t; }
    if (typeof window !== 'undefined' && window.FI && window.FI.TODAY != null) { return window.FI.TODAY; }
    var n = new Date();
    return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  }

  /* One mini for one release. opts.window, opts.yDomain (from FIWindows.yDomain) optional. */
  function renderMini(release, opts) {
    opts = opts || {};
    var cfg = cfgOf(opts.window, opts.kind, opts.pctScale != null ? opts.pctScale : pctScaleOf([release]));
    var view = prepare(release, cfg, todayOf(opts));
    return miniHtml(view, opts.yDomain || yDomain([view]), cfg.win, opts);
  }

  /* Whole outcome card. */
  function render(outcome, opts) {
    opts = opts || {};
    outcome = outcome && typeof outcome === 'object' ? outcome : {};
    var today = todayOf(opts);
    var rels = Array.isArray(outcome.releases) ? outcome.releases.filter(function (r) { return r && typeof r === 'object'; }) : [];
    var cfg = cfgOf(opts.window != null ? opts.window : outcome.window, outcome.effect_kind || opts.kind,
      outcome.percentile_scale === 100 ? 100 : opts.pctScale != null ? opts.pctScale : pctScaleOf(rels));
    var win = cfg.win;
    var views = rels.map(function (r) { return prepare(r, cfg, today); });
    views.forEach(function (v, i) { v.i = i; });
    views.sort(function (a, b) {
      var x = a.t == null ? 9e15 : a.t, y = b.t == null ? 9e15 : b.t;
      return x - y || a.i - b.i;
    });
    /* mixed kinds cannot share one scale */
    var mixed = views.some(function (v) { return v.ref !== (views[0] && views[0].ref); });
    var ysAll = yDomain(views);
    /* shared y scale unless one release's range dwarfs the typical one (then each mini gets its own scale) */
    var spans = views.map(function (v) { var d = yDomain([v]); return d.y1 - d.y0; }).sort(function (a, b) { return a - b; });
    var median = spans.length ? spans[Math.floor((spans.length - 1) / 2)] : 0;
    var shared = !mixed && (opts.sharedY === true || (opts.sharedY !== false && !(median > 0 && ysAll.y1 - ysAll.y0 > 5 * median)));
    var hl = Math.max(2, Math.min(5, Math.round(toNum(opts.headingLevel) || 2)));
    var base = String(opts.uid || ('w' + (++counter))).replace(/[^A-Za-z0-9_-]/g, '');
    var title = String(outcome.title || outcome.series_id || 'Outcome');
    var unit = outcome.unit ? ' <span class="fiw-unit">' + esc(outcome.unit) + '</span>' : '';
    var sub = views.length + (views.length === 1 ? ' release' : ' releases') + ' · ' + win + ' days before and after';
    if (outcome.unit == null && views.length && !mixed) { unit = ' <span class="fiw-unit">' + (views[0].ref === 0 ? 'difference, pre = 0' : 'index, pre = 100') + '</span>'; }
    var minis = views.map(function (v, i) {
      return miniHtml(v, shared ? ysAll : yDomain([v]), win, { uid: base + '-' + i, headingLevel: hl, band: opts.band });
    });
    return '<section class="fiw"' + (outcome.series_id ? ' data-series="' + esc(outcome.series_id) + '"' : '') + '>' +
      '<h' + hl + ' class="fiw-h">' + esc(title) + unit + '</h' + hl + '>' +
      '<p class="fiw-sub">' + esc(sub) + '</p>' +
      (minis.length ? '<div class="fiw-grid">' + minis.join('') + '</div>' : '<p class="fiw-empty">No releases</p>') +
      '</section>';
  }

  /* Render every outcome (or the one matching seriesId) from a parsed file. Returns '' when nothing matches. */
  /* Convert the cells shape (pipelines/event_study_cards.py) to {window, outcomes}. Never throws. */
  function fromCells(doc) {
    doc = doc && typeof doc === 'object' ? doc : {};
    var cells = Array.isArray(doc.cells) ? doc.cells : [];
    var relInfo = {};
    (Array.isArray(doc.releases) ? doc.releases : []).forEach(function (r) {
      if (r && typeof r === 'object' && r.label != null) { relInfo[String(r.label)] = r; }
    });
    var order = [], bySeries = {};
    (Array.isArray(doc.series) ? doc.series : []).forEach(function (s) {
      if (!s || typeof s !== 'object' || s.id == null) { return; }
      var id = String(s.id);
      if (bySeries[id]) { return; }
      bySeries[id] = { series_id: id, title: String(s.label || id), effect_kind: s.effect_kind || null, percentile_scale: 100, releases: [] };
      order.push(id);
    });
    cells.forEach(function (c) {
      if (!c || typeof c !== 'object' || c.series == null) { return; }
      var id = String(c.series);
      if (!bySeries[id]) {
        bySeries[id] = { series_id: id, title: id, effect_kind: c.effect_kind || null, percentile_scale: 100, releases: [] };
        order.push(id);
      }
      var info = relInfo[String(c.release)] || {};
      var days = Array.isArray(c.days) ? c.days : [];
      var date = info.date;
      if (!date) { for (var i = 0; i < days.length; i++) { if (days[i] && toNum(days[i].d) === 0) { date = days[i].t; break; } } }
      bySeries[id].releases.push({ name: c.release != null ? String(c.release) : '', org: info.org || '', date: date || '',
        values: days, pre_mean: c.pre_mean, post_mean: c.post_mean, effect_kind: c.effect_kind || bySeries[id].effect_kind,
        percentile: c.percentile, n_placebo: c.n_placebo_draws, coverage_drop: c.coverage_drop === true });
    });
    return { window: doc.window, outcomes: order.map(function (id) { return bySeries[id]; }) };
  }

  function renderFile(doc, seriesId, opts) {
    if (doc && typeof doc === 'object' && !Array.isArray(doc.outcomes) && Array.isArray(doc.cells)) { doc = fromCells(doc); }
    var outs = doc && Array.isArray(doc.outcomes) ? doc.outcomes : [];
    opts = opts || {};
    var o2 = {};
    for (var k in opts) { if (opts.hasOwnProperty(k)) { o2[k] = opts[k]; } }
    if (o2.window == null && doc) { o2.window = doc.window; }
    return outs.filter(function (o) { return o && typeof o === 'object' && (!seriesId || o.series_id === seriesId); })
      .map(function (o, i) {
        var o3 = {};
        for (var k2 in o2) { if (o2.hasOwnProperty(k2)) { o3[k2] = o2[k2]; } }
        if (o2.uid != null) { o3.uid = String(o2.uid) + 'o' + i; }
        return render(o, o3);
      }).join('');
  }

  /* One row per outcome: its name, one square per release in date order (black = higher than usual after that
     release), and the count. `band` is {lower, upper, by_series:{id:{k_high,n_cells}}} from the tally file. */
  function summary(doc, band, linkOf) {
    if (doc && typeof doc === 'object' && !Array.isArray(doc.outcomes) && Array.isArray(doc.cells)) { doc = fromCells(doc); }
    var outs = doc && Array.isArray(doc.outcomes) ? doc.outcomes : [];
    var upper = toNum(band && band.upper);
    if (upper == null || !outs.length) { return ''; }
    var rows = outs.map(function (o) {
      var rels = (o.releases || []).slice().sort(function (a, b) { return (parseDate(a.date) || 0) - (parseDate(b.date) || 0); });
      var sq = 11, gap = 3, w = rels.length * (sq + gap) - gap, k = 0;
      var cells = rels.map(function (r, i) {
        var p = toNum(r.percentile), on = p != null && p > upper;
        if (on) { k++; }
        return '<rect x="' + (i * (sq + gap) + 0.5) + '" y="0.5" width="' + (sq - 1) + '" height="' + (sq - 1) + '" fill="' + (on ? '#000' : '#fff') +
          '" stroke="' + (on ? '#000' : '#999') + '" stroke-width="1"><title>' + esc(String(r.name || r.label || '') + (on ? ': higher than usual' : '')) + '</title></rect>';
      }).join('');
      var href = linkOf ? linkOf(o) : null;
      var text = k + ' of ' + rels.length;
      return '<tr><th scope="row">' + (href ? '<a href="' + esc(href) + '">' + esc(o.title) + '</a>' : esc(o.title)) + '</th>' +
        '<td class="fiw-strip"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + sq + '" width="' + w + '" height="' + sq +
        '" role="img" aria-label="' + esc('Higher than usual after ' + text + ' releases') + '">' + cells + '</svg></td>' +
        '<td class="num">' + esc(text) + '</td></tr>';
    });
    return '<table class="fiw-sum"><thead><tr><th scope="col">Higher than usual after</th><th scope="col"><span class="sr-only">Each release</span></th>' +
      '<th scope="col" class="num">Releases</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }

  function loadJSON(url) {
    if (typeof fetch !== 'function') { return Promise.resolve(null); }
    return fetch(url, { cache: 'no-cache', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function mount(el, url, seriesId, opts) {
    if (!el) { return Promise.resolve(false); }
    var p = (url && typeof url === 'object') ? Promise.resolve(url) : loadJSON(String(url || ''));
    return p.then(function (doc) {
      var html = '';
      try { html = renderFile(doc, seriesId, opts); } catch (e) { html = ''; }
      el.innerHTML = html;
      el.hidden = !html;
      return !!html;
    });
  }

  function autoMount(rootEl) {
    if (!rootEl || !rootEl.querySelectorAll) { return; }
    var els = rootEl.querySelectorAll('[data-fi-windows]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.getAttribute('data-fi-mounted')) { continue; }
      el.setAttribute('data-fi-mounted', '1');
      mount(el, el.getAttribute('data-fi-windows'), el.getAttribute('data-series') || null,
        { headingLevel: toNum(el.getAttribute('data-heading-level')) || 2 });
    }
  }

  return {
    render: render,
    renderMini: renderMini,
    renderFile: renderFile,
    fromCells: fromCells,
    summary: summary,
    mount: mount,
    autoMount: autoMount,
    prepare: prepare,
    yDomain: yDomain
  };
});
