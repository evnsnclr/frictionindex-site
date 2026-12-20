/* Friction Index: hand-rolled SVG charts. No dependencies, no DOM access.
   Width-aware: callers pass the measured CSS width/height, the viewBox equals that size, so font sizes are CSS px.
   render(series, opts) -> {svg, meta}; renderMulti(lines, opts) -> {svg, meta}; spark(series, opts) -> svg string.
   Works in the browser (window.FIChart) and in node (module.exports) for tests. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.FIChart = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 864e5;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* Literal colours and type travel with downloaded SVGs. INK matches --signal in style.css. */
  var INK = '#245a88';
  var TYPE = 'Arial, Helvetica, sans-serif';
  var GRID = '#c7cdd1';
  var TICK = '#444c54';
  var FS = 12;
  /* Secondary series also have end labels. Reserve the accent for the focal series. */
  var STYLES = [['', INK, 2.4], ['', '#444', 1.8], ['', '#888', 1.6], ['', '#666', 1.3], ['', '#555', 1.3], ['', '#333', 1.3], ['', '#777', 1.3]];
  /* second lines on a single-series chart: [0] alt (reworded-only), then components */
  var LINE_STYLES = [['', '#777', 1.4], ['', '#444', 1.4], ['', '#888', 1.3], ['', '#555', 1.3], ['', '#666', 1.3]];

  /* ---------- utilities ---------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function parseDate(s) {
    if (typeof s !== 'string') { return null; }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) { return null; }
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return isFinite(t) ? t : null;
  }

  function isoDate(t) {
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }

  function toNum(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : null; }
    if (typeof v === 'string' && v.trim() !== '' && isFinite(+v)) { return +v; }
    return null;
  }

  function addMonths(t, n) {
    var d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate());
  }

  function periodEnd(t, cadence) {
    switch (cadence) {
      case 'daily': return t + DAY;
      case 'weekly': return t + 7 * DAY;
      case 'biweekly': return t + 14 * DAY;
      case 'monthly': return addMonths(t, 1);
      case 'quarterly': return addMonths(t, 3);
      case 'annual': return addMonths(t, 12);
      default: return null;
    }
  }

  function periodLen(cadence) {
    switch (cadence) {
      case 'daily': return DAY;
      case 'weekly': return 7 * DAY;
      case 'biweekly': return 14 * DAY;
      case 'monthly': return 31 * DAY;
      case 'quarterly': return 92 * DAY;
      case 'annual': return 366 * DAY;
      default: return null;
    }
  }

  /* days after the end of the last observed period before a file counts as stale (the QA rules' defaults) */
  function staleDays(cadence) {
    switch (cadence) {
      case 'daily': return 7;
      case 'weekly': return 21;
      case 'biweekly': return 60;
      case 'monthly': return 75;
      case 'quarterly': return 150;
      default: return 450;
    }
  }

  function decimalsOf(fmt) {
    var d = fmt && toNum(fmt.decimals);
    return d == null ? 0 : Math.max(0, Math.min(6, Math.round(d)));
  }

  function withCommas(v, dec) {
    var s = Math.abs(v).toFixed(dec);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 && +s !== 0 ? '−' : '') + parts.join('.');
  }

  function compact(v) {
    var a = Math.abs(v);
    var units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    for (var i = 0; i < units.length; i++) {
      if (a >= units[i][0]) {
        var x = a / units[i][0];
        var s = (x >= 100 ? x.toFixed(0) : x.toFixed(1)).replace(/\.0$/, '');
        return (v < 0 ? '−' : '') + s + units[i][1];
      }
    }
    return withCommas(v, a < 10 && a % 1 ? 1 : 0);
  }

  function fmtValue(v, fmt) {
    v = toNum(v);
    if (v == null) { return '–'; }
    fmt = fmt || {};
    var dec = decimalsOf(fmt);
    var suffix = typeof fmt.suffix === 'string' ? fmt.suffix : '';
    switch (fmt.kind) {
      case 'percent':
        return withCommas(v, dec) + '%' + (suffix && suffix !== '%' ? suffix : '');
      case 'currency':
        return (v < 0 ? '−$' : '$') + withCommas(Math.abs(v), dec) + suffix;
      case 'compact':
        return compact(v) + suffix;
      default:
        return withCommas(v, dec) + suffix;
    }
  }

  /* "9 of 12": a share (percent) whose every point has the same small n (series._ofN, set by FI.display) reads as
     k of n in every readout; null when the rule does not apply. dec = decimals of k (a mean: 1) */
  function ofNText(v, series, dec) {
    var n = series ? toNum(series._ofN) : null;
    v = toNum(v);
    if (n == null || v == null) { return null; }
    return withCommas(v * n / 100, dec || 0) + ' of ' + n;
  }
  function seriesValue(v, series) { return ofNText(v, series) || fmtValue(v, (series && series.format) || {}); }

  function clean(x) { return parseFloat(x.toPrecision(12)); }

  function fmtTick(v, fmt, step) {
    fmt = fmt || {};
    var dec = 0;
    if (step > 0 && step < 1) { dec = Math.min(6, Math.ceil(-Math.log10(step) - 1e-9)); }
    if (step > 0 && Math.abs(step - Math.round(step)) > 1e-9) {
      var frac = String(clean(step % 1)).split('.')[1] || '';
      dec = Math.max(dec, Math.min(6, frac.length));
    }
    if (fmt.kind === 'percent') { return withCommas(v, dec) + '%'; }
    /* a currency already stated in a unit (suffix " bn") is not abbreviated a second time: $1,000, not $1K */
    if (Math.abs(v) >= 1000 && fmt.kind === 'currency' && typeof fmt.suffix === 'string' && fmt.suffix.trim()) { return '$' + withCommas(v, 0); }
    /* an axis that carries a unit (axisUnit) writes values under 10,000 in full: "2,000 MW", not "2K MW" */
    if (Math.abs(v) >= (axisUnit(fmt) ? 10000 : 1000)) { return (fmt.kind === 'currency' ? '$' : '') + compact(v); }
    return (fmt.kind === 'currency' ? '$' : '') + withCommas(v, dec);
  }
  /* the unit of a value axis: a one-word format suffix (" MW", " bn", "x"), not percent (its ticks carry %) and not
     a phrase (" per million"); written once, after the top tick */
  function axisUnit(fmt) {
    var u = fmt && fmt.kind !== 'percent' && typeof fmt.suffix === 'string' ? fmt.suffix.trim() : '';
    return u && u !== '%' && !/\s/.test(u) ? u : '';
  }
  function tickLabels(ys, fmt) {
    var labels = ys.ticks.map(function (t) { return fmtTick(t, fmt, ys.step); });
    var u = axisUnit(fmt), top = -1;
    ys.ticks.forEach(function (t, i) { if (top < 0 || t > ys.ticks[top]) { top = i; } });
    if (u && top >= 0) { labels[top] += fmt.suffix.replace(/\s+$/, ''); }
    return labels;
  }

  function periodLabel(t, cadence) {
    if (t == null || !isFinite(t)) { return ''; }
    var d = new Date(t);
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth();
    switch (cadence) {
      case 'annual': return String(y);
      case 'quarterly': return 'Q' + (Math.floor(m / 3) + 1) + ' ' + y;
      case 'irregular':
        return d.getUTCDate() === 1 ? MONTHS[m] + ' ' + y : MONTHS[m] + ' ' + d.getUTCDate() + ', ' + y;
      case 'daily': case 'weekly': case 'biweekly':
        return MONTHS[m] + ' ' + d.getUTCDate() + ', ' + y;
      default: return MONTHS[m] + ' ' + y;
    }
  }

  function dateLabel(t) { return periodLabel(t, 'daily'); }

  /* a point the display copy withholds from drawing (FI.display marks it suppressed or incomplete) */
  function withheld(p) { var r = p && p.raw; return !!(r && (r.suppressed === true || r.incomplete === true)); }

  function breakList(series) {
    var b = series && Array.isArray(series.breaks) ? series.breaks : [];
    var out = [];
    b.forEach(function (x) {
      var t = parseDate(x && typeof x === 'object' ? x.t : x);
      if (t != null) { out.push({ t: t, label: x && typeof x === 'object' ? String(x.label || x.note || '') : '' }); }
    });
    return out.sort(function (a, c) { return a.t - c.t; });
  }

  /* Standard error of a point: se as published, or a published margin of error (90% unless stated) / 1.645. */
  function seOf(p) {
    var se = toNum(p && p.se);
    if (se != null && se >= 0) { return se; }
    // If the publisher supplied 95% endpoints, draw those directly. Do not
    // also reinterpret the published margin as a 90% margin.
    if (p && toNum(p.ci95_low) != null && toNum(p.ci95_high) != null) { return null; }
    var moe = toNum(p && p.moe);
    if (moe != null && moe >= 0) { return moe / 1.645; }
    return null;
  }

  /* Normalised points: valid date, numeric-or-null value, sorted, segment index assigned. Never throws. */
  function cleanPoints(series) {
    var raw = series && Array.isArray(series.points) ? series.points : [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var p = raw[i];
      if (!p || typeof p !== 'object') { continue; }
      var t = parseDate(p.t);
      if (t == null) { continue; }
      out.push({
        t: t, iso: p.t, v: toNum(p.v), partial: p.partial === true,
        segment: p.segment == null ? '' : String(p.segment), n: toNum(p.n), seg: 0, brk: p.break === true,
        se: seOf(p), low: toNum(p.ci95_low), high: toNum(p.ci95_high),
        count: toNum(p.count), dd: p.definition_differs === true, quality: typeof p.quality === 'string' ? p.quality : '', raw: p
      });
    }
    out.sort(function (a, b) { return a.t - b.t; });
    var bt = breakList(series).map(function (b) { return b.t; });
    var seg = 0;
    for (var k = 1; k < out.length; k++) {
      var prev = out[k - 1], cur = out[k];
      var isBreak = prev.segment !== cur.segment || cur.brk;
      for (var j = 0; !isBreak && j < bt.length; j++) {
        if (bt[j] > prev.t && bt[j] <= cur.t) { isBreak = true; }
      }
      if (isBreak) { seg++; cur.brk = true; }
      cur.seg = seg;
    }
    return out;
  }

  /* An open period: a partial point whose period has not ended yet (or, without a fixed period, the last partial point). */
  function isOpen(p, cadence, today, isLast) {
    if (!p || !p.partial) { return false; }
    var pe = periodEnd(p.t, cadence);
    if (pe == null) { return !!isLast; }
    return pe > today;
  }

  function openPoints(pts, cadence, today) {
    var lastIdx = -1;
    for (var i = pts.length - 1; i >= 0; i--) { if (pts[i].v != null) { lastIdx = i; break; } }
    return pts.filter(function (p, i) { return isOpen(p, cadence, today, i === lastIdx); });
  }

  function latestPoint(pts) {
    for (var i = pts.length - 1; i >= 0; i--) {
      if (pts[i].v != null && !pts[i].partial) { return pts[i]; }
    }
    for (var j = pts.length - 1; j >= 0; j--) {
      if (pts[j].v != null) { return pts[j]; }
    }
    return null;
  }

  function yearEarlier(t) {
    var d = new Date(t);
    return Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCDate());
  }

  function yoyTolerance(cadence) {
    switch (cadence) {
      case 'daily': return 3 * DAY;
      case 'weekly': return 4 * DAY;
      case 'biweekly': return 8 * DAY;
      case 'monthly': return 16 * DAY;
      case 'quarterly': return 46 * DAY;
      case 'annual': return 20 * DAY;
      default: return 0;
    }
  }

  function yearAgoPoint(pts, cadence, latest) {
    var tol = yoyTolerance(cadence);
    if (!(tol > 0) || !latest) { return null; }
    var target = yearEarlier(latest.t), best = Infinity, ref = null;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (p.v == null || p.partial || p.seg !== latest.seg || p.t >= latest.t) { continue; }
      var d = Math.abs(p.t - target);
      if (d <= tol && d < best) { best = d; ref = p; }
    }
    return ref;
  }

  function prevPoint(pts, latest) {
    if (!latest) { return null; }
    for (var k = pts.length - 1; k >= 0; k--) {
      if (pts[k].t < latest.t && pts[k].v != null && !pts[k].partial) { return pts[k].seg === latest.seg ? pts[k] : null; }
    }
    return null;
  }

  function diffText(a, b, fmt) {
    var diff = a - b;
    if (!isFinite(diff)) { return ''; }
    var dec = decimalsOf(fmt);
    if (Math.round(Math.abs(diff) * Math.pow(10, dec)) === 0) { return 'no change'; }
    var sign = diff > 0 ? '+' : '−';
    if (fmt && fmt.kind === 'percent') { return sign + withCommas(Math.abs(diff), dec) + ' pp'; }
    return sign + fmtValue(Math.abs(diff), fmt);
  }

  /* Change for a point: vs a year earlier when available, else vs the previous complete point in the same segment.
     within = both points publish a standard error and the 95% interval of the difference covers zero. */
  function deltaParts(pts, fmt, cadence, latest) {
    latest = latest || latestPoint(pts);
    var out = { text: '', ref: null, within: false };
    if (!latest || latest.v == null) { return out; }
    var ref = yearAgoPoint(pts, cadence, latest), suffix = 'vs a year earlier';
    if (!ref) {
      ref = prevPoint(pts, latest);
      if (!ref) { return out; }
      suffix = 'vs ' + periodLabel(ref.t, cadence);
    }
    var d = diffText(latest.v, ref.v, fmt);
    out.text = d ? d + ' ' + suffix : '';
    out.ref = ref;
    out.within = withinError(latest, ref);
    return out;
  }
  function withinError(a, b) {
    if (!a || !b || a.se == null || b.se == null) { return false; }
    return Math.abs(a.v - b.v) < 1.96 * Math.sqrt(a.se * a.se + b.se * b.se);
  }
  /* ---------- the one change readout (cards, home rows, series facts, crosshair) ----------
     Compares a complete period with the same period a year earlier (cadences with a fixed period), or with the
     previous wave (irregular surveys); both points complete and in the same segment.
     "no clear change" when
       (a) both points publish a standard error and |difference| < 1.96 * sqrt(se1^2 + se2^2), or
       (b) for counts, |a - b| <= Z * sqrt(a + b) (the counting noise of two counts), or
     (c) otherwise, the series' own history of the same comparison in the same segment has at least MIN_HIST
           pairs, and |move| <= Z * 1.4826 * MAD(history moves) (robust spread of its typical year-over-year move).
     Moves: percent formats in percentage points; counts as ln((a+1)/(b+1)); positive levels as ln(a/b); else a - b.
     Text: shares in pp; counts as a percentage only when the base is at least COUNT_FLOOR, else the absolute change;
     other levels as a percentage when the base is positive. cmp = "vs <period>" in two or three words. */
  var COUNT_FLOOR = 20, MIN_HIST = 6, Z = 1.96, HIST_YEARS = 6;
  function cmpLabel(t, cadence) {
    if (cadence === 'annual') { return String(new Date(t).getUTCFullYear()); }
    if (cadence === 'quarterly') { return periodLabel(t, 'quarterly'); }
    /* a week (or a day) is named by its date: "vs Dec 1, 2025" is not the month of December */
    if (cadence === 'weekly' || cadence === 'biweekly' || cadence === 'daily') { return periodLabel(t, 'daily'); }
    return periodLabel(t, 'monthly');
  }
  function lagRef(pts, cadence, p) {
    if (yoyTolerance(cadence) > 0) { return yearAgoPoint(pts, cadence, p); }
    if (!cadence || cadence === 'irregular') { return prevPoint(pts, p); }
    return null;
  }
  function moveMode(pts, fmt, opts) {
    if (fmt && fmt.kind === 'percent') { return 'pp'; }
    if (opts && opts.index) { return 'diff'; }
    if (opts && opts.count) { return 'log1p'; }
    return pts.every(function (p) { return p.v == null || p.v > 0; }) ? 'log' : 'diff';
  }
  function moveOf(mode, a, b) {
    if (mode === 'log1p') { return Math.log((Math.max(0, a) + 1) / (Math.max(0, b) + 1)); }
    if (mode === 'log') { return Math.log(a / b); }
    return a - b;
  }
  function median(a) {
    if (!a.length) { return null; }
    var s = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  /* every comparison pair of the series (cached on the points array): [{p, ref}] */
  function changePairs(pts, cadence) {
    if (pts._pairs && pts._pairsCad === cadence) { return pts._pairs; }
    var out = [];
    pts.forEach(function (p) {
      if (p.v == null || p.partial) { return; }
      var r = lagRef(pts, cadence, p);
      if (r && r.seg === p.seg && !r.partial && r.v != null) { out.push({ p: p, ref: r }); }
    });
    try { Object.defineProperty(pts, '_pairs', { value: out, configurable: true, writable: true }); Object.defineProperty(pts, '_pairsCad', { value: cadence, configurable: true, writable: true }); } catch (e) { /* frozen */ }
    return out;
  }
  /* Noise of the comparison move, from the series' own history: the moves m of every comparison pair in the segment
     of p (pairs ending within HIST_YEARS of p; all pairs for annual and irregular cadences; the pair ending at p and
     pairs of two zeros left out), in time order. Successive moves share their trend, so their differences
     d = m_i - m_(i-1) carry only the period-to-period noise: noise sd of one move = 1.4826 * MAD(d) / sqrt(2)
     (sqrt(3) when the comparison is one period back, annual or previous wave, as successive moves then share a point).
     Trend-free and seasonal-free by construction. Needs at least MIN_HIST differences. */
  function typicalMove(pts, cadence, mode, p) {
    var from = cadence === 'annual' || cadence === 'irregular' || !cadence ? -Infinity : yearsBack(p.t, HIST_YEARS);
    var list = changePairs(pts, cadence).filter(function (x) { return x.p !== p && x.p.seg === p.seg && x.p.t >= from && x.p.t <= p.t + 366 * DAY && !(x.p.v === 0 && x.ref.v === 0); });
    var m = list.map(function (x) { return moveOf(mode, x.p.v, x.ref.v); });
    var d = [];
    for (var i = 1; i < m.length; i++) { if (isFinite(m[i]) && isFinite(m[i - 1])) { d.push(m[i] - m[i - 1]); } }
    if (d.length < MIN_HIST) { return { n: d.length, scale: null }; }
    var oneBack = cadence === 'annual' || cadence === 'irregular' || !cadence;
    var med = median(d);
    return { n: d.length, scale: 1.4826 * median(d.map(function (x) { return Math.abs(x - med); })) / Math.sqrt(oneBack ? 3 : 2) };
  }
  /* a running total (a count that never falls over eight or more complete periods of the segment): its periods are
     not separate counts, so the counting-noise test for two counts does not apply */
  function runningTotal(pts, p) {
    var seg = pts.filter(function (q) { return q.v != null && !q.partial && q.seg === p.seg; });
    if (seg.length < 8) { return false; }
    for (var i = 1; i < seg.length; i++) { if (seg[i].v < seg[i - 1].v) { return false; } }
    return seg[seg.length - 1].v > seg[0].v;
  }
  function changeParts(pts, fmt, cadence, latest, opts) {
    opts = opts || {};
    latest = latest || latestPoint(pts);
    var out = { text: '', title: '', cmp: '', within: false, dir: 0, basis: '', move: null, band: null, n: 0 };
    if (!latest || latest.v == null || latest.partial) { return out; }
    var ya = lagRef(pts, cadence, latest);
    if (!ya || ya.v == null || ya.partial || ya.seg !== latest.seg) { return out; }
    out.ref = ya;
    out.cmp = out.title = 'vs ' + cmpLabel(ya.t, cadence);
    fmt = fmt || {};
    var diff = latest.v - ya.v, dec = decimalsOf(fmt), body;
    var mode = moveMode(pts, fmt, opts);
    out.move = moveOf(mode, latest.v, ya.v);
    if (latest.se != null && ya.se != null) {
      out.basis = 'se';
      out.band = Z * Math.sqrt(latest.se * latest.se + ya.se * ya.se);
      if (Math.abs(diff) < out.band) { out.within = true; out.text = 'no clear change'; return out; }
    } else {
      var tm = typicalMove(pts, cadence, mode, latest);
      out.n = tm.n;
      /* counts: a difference inside the counting noise of two counts, |a - b| <= Z * sqrt(a + b), is not a clear
         change whatever the history says (3 against 0 events is not a trend) */
      if (opts.count && !runningTotal(pts, latest) && latest.v >= 0 && ya.v >= 0 && Math.abs(diff) > 0 && Math.abs(diff) <= Z * Math.sqrt(latest.v + ya.v)) {
        out.basis = 'counting'; out.band = Z * Math.sqrt(latest.v + ya.v); out.within = true; out.text = 'no clear change'; return out;
      }
      if (tm.scale != null) {
        out.basis = 'history';
        out.band = Z * tm.scale;
        if (Math.abs(out.move) <= out.band) { out.within = true; out.text = 'no clear change'; return out; }
      } else { out.basis = 'none'; }
    }
    if (fmt.kind === 'percent' && opts.ofN) {
      /* k of n: the change names the earlier count, "▲ from 8 of 12 vs Oct 2026" (the value line holds the latest) */
      if (Math.round(Math.abs(diff) * opts.ofN / 100) === 0) { out.text = 'no change'; return out; }
      out.dir = diff > 0 ? 1 : -1;
      out.text = (out.basis === 'none' ? (diff > 0 ? 'up' : 'down') : (diff > 0 ? '▲' : '▼')) + ' from ' + withCommas(ya.v * opts.ofN / 100, 0) + ' of ' + opts.ofN;
      return out;
    } else if (fmt.kind === 'percent') {
      if (Math.round(Math.abs(diff) * Math.pow(10, dec)) === 0) { out.text = 'no change'; return out; }
      body = withCommas(Math.abs(diff), dec) + ' pp';
    } else if (opts.index) {
      if (Math.round(Math.abs(diff) * Math.pow(10, dec)) === 0) { out.text = 'no change'; return out; }
      body = withCommas(Math.abs(diff), dec) + ' pts';
    } else if (ya.v > 0 && latest.v >= 0 && (!opts.count || ya.v >= COUNT_FLOOR)) {
      var pct = (latest.v / ya.v - 1) * 100;
      var pd = Math.abs(pct) < 10 ? 1 : 0;
      if (Math.round(Math.abs(pct) * Math.pow(10, pd)) === 0) { out.text = 'no change'; return out; }
      body = withCommas(Math.abs(pct), pd) + '%';
    } else {
      if (Math.round(Math.abs(diff) * Math.pow(10, dec)) === 0) { out.text = 'no change'; return out; }
      body = fmtValue(Math.abs(diff), { kind: fmt.kind === 'currency' ? 'currency' : fmt.kind === 'compact' ? 'compact' : 'number', decimals: dec });
    }
    out.dir = diff > 0 ? 1 : -1;
    /* an arrow only for a judged move; without enough history to judge, the plain signed change */
    out.text = out.basis === 'none' ? (diff > 0 ? '+' : '−') + body : (diff > 0 ? '▲ ' : '▼ ') + body;
    return out;
  }

  /* ---------- smoothing rule for noisy counts ----------
     Bar charts of counts with a weekly (window 4) or monthly (window 3) cadence. Over the last 60 complete periods of
     the latest segment, on ln(v+1): roughness = mean |one-period change| / mean |window-period change|, and swing =
     median |one-period change|. Smoothing is on when roughness >= SMOOTH_ROUGH and swing >= SMOOTH_SWING
     (period-to-period moves as large as moves over the window: mostly noise), with at least 12 complete periods.
     A trend gives roughness near 1/window, a random walk near 1/sqrt(window), pure noise near 1. */
  var SMOOTH_WIN = { weekly: 4, monthly: 3 }, SMOOTH_ROUGH = 0.75, SMOOTH_SWING = 0.15;
  function smoothInfo(series, pts) {
    var win = SMOOTH_WIN[series && series.cadence];
    var out = { on: false, window: win || 0, rough: null, swing: null };
    if (!win || !series || series.chart !== 'bars' || series._share || (series.measure_kind && series.measure_kind !== 'count')) { return out; }
    pts = pts || cleanPoints(series);
    var comp = pts.filter(function (p) { return p.v != null && !p.partial; });
    if (!comp.length) { return out; }
    var lastSeg = comp[comp.length - 1].seg;
    var seg = comp.filter(function (p) { return p.seg === lastSeg; }).slice(-60);
    if (seg.length < 12) { return out; }
    var lv = seg.map(function (p) { return Math.log(Math.max(0, p.v) + 1); });
    var a = 0, b = 0, d1 = [];
    for (var i = 1; i < lv.length; i++) { d1.push(Math.abs(lv[i] - lv[i - 1])); }
    for (var k = win; k < lv.length; k++) { a += Math.abs(lv[k] - lv[k - 1]); b += Math.abs(lv[k] - lv[k - win]); }
    out.rough = b > 0 ? a / b : null;
    out.swing = median(d1);
    out.on = out.rough != null && out.rough >= SMOOTH_ROUGH && out.swing >= SMOOTH_SWING;
    return out;
  }
  /* trailing mean over `win` complete periods of one segment; partial periods are not in any mean */
  function rollingMean(pts, win) {
    var comp = pts.filter(function (p) { return p.v != null && !p.partial; });
    var out = [];
    comp.forEach(function (p, k) {
      var w = comp.slice(Math.max(0, k - win + 1), k + 1).filter(function (q) { return q.seg === p.seg; });
      if (w.length >= win) { out.push({ t: p.t, v: w.reduce(function (m, q) { return m + q.v; }, 0) / w.length, seg: p.seg }); }
    });
    return out;
  }
  function smoothLabel(win, cadence) { return win + '-' + (cadence === 'weekly' ? 'week' : 'month') + ' average'; }

  function deltaText(pts, fmt, cadence, latest) { return deltaParts(pts, fmt, cadence, latest).text; }

  function summary(series, today, opts) {
    opts = opts || {};
    series = series || {};
    var pts = cleanPoints(series);
    var fmt = series.format || {};
    var cadence = series.cadence;
    var latest = latestPoint(pts);
    var nn = pts.filter(function (p) { return p.v != null; });
    var last = nn.length ? nn[nn.length - 1] : null;
    var flags = [];
    var latestP = latestPoint(pts);
    if (last && last.partial) { flags.push(latestP && latestP.t !== last.t ? 'later periods partial' : 'partial'); }
    var now = toNum(today) != null ? today : Date.now();
    var ref = opts.lastAll != null ? opts.lastAll : (last ? last.t : null);
    if (opts.stale != null) { if (opts.stale) { flags.push('stale'); } }
    else if (ref != null && (now - ref) > staleDays(cadence) * DAY) { flags.push('stale'); }
    var tier = opts.tier || series.tier;
    if (tier === 'C') { flags.push('tier C'); }
    if (opts.status && opts.status.ok === false) { flags.push('update failed'); }
    var dp = latest ? deltaParts(pts, fmt, cadence, latest) : { text: '', within: false };
    if (dp.within && dp.text) { flags.push('within sampling error'); }
    return {
      latest: latest,
      last: last,
      value: latest ? seriesValue(latest.v, series) + ' · ' + periodLabel(latest.t, cadence) : 'No data',
      delta: dp.text,
      within: dp.within,
      flags: flags
    };
  }

  /* ---------- scales ---------- */

  function niceStep(range, target) {
    if (!(range > 0) || !isFinite(range)) { return 1; }
    var raw = range / target;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var n = raw / mag;
    var step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return step * mag;
  }

  function nextNice(step) {
    var mag = Math.pow(10, Math.floor(Math.log10(step) + 1e-9));
    var n = Math.round(step / mag * 100) / 100;
    return (n < 2 ? 2 : n < 2.5 ? 2.5 : n < 5 ? 5 : 10) * mag;
  }
  /* y scale with at most maxTicks labelled ticks */
  function yScaleCap(values, zeroBased, maxTicks) {
    var ys = yScaleInfo(values, zeroBased, Math.max(2, maxTicks - 1));
    for (var g = 0; ys.ticks.length > maxTicks && g < 8; g++) { ys = yScaleInfo(values, zeroBased, 2, nextNice(ys.step)); }
    return ys;
  }

  function yScaleInfo(values, zeroBased, target, forceStep) {
    var lo = 0, hi = 0, has = false;
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      if (v == null || !isFinite(v)) { continue; }
      if (!has) { lo = v; hi = v; has = true; }
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    if (zeroBased || !has) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (hi === lo) {
      if (zeroBased || lo === 0) { hi = lo + 1; }
      else { var pad = Math.abs(lo) * 0.1 || 1; lo -= pad; hi += pad; }
    }
    var step = forceStep > 0 ? forceStep : niceStep(hi - lo, Math.max(2, target || 4));
    var y0 = clean(Math.floor(lo / step) * step);
    var y1 = clean(Math.ceil(hi / step) * step);
    if (y1 <= y0) { y1 = clean(y0 + step); }
    var ticks = [];
    for (var t = y0, guard = 0; t <= y1 + step / 2 && guard < 14; t = clean(t + step), guard++) { ticks.push(t); }
    return { y0: y0, y1: y1, step: step, ticks: ticks };
  }

  function isZeroBased(series, pts) {
    var fmt = (series && series.format) || {};
    if (series && series.chart === 'bars') { return true; }
    var min = Infinity;
    var mk = series && series.measure_kind;
    pts.forEach(function (p) { if (p.v != null && p.v < min) { min = p.v; } });
    if (min < 0) { return false; }
    /* counts and amounts always start at zero */
    if ((mk === 'count' || mk === 'amount') && !series._share) { return true; }
    if ((fmt.kind === 'number' || fmt.kind == null) && decimalsOf(fmt) > 0) { return false; }
    return true;
  }

  function yearsBack(t, n) {
    var d = new Date(t);
    return Date.UTC(d.getUTCFullYear() - n, d.getUTCMonth(), d.getUTCDate());
  }

  /* Natural x-extent of a series (first point to the end of its last point / period). */
  function extent(series, pts) {
    pts = pts || cleanPoints(series);
    var nn = pts.filter(function (p) { return p.v != null; });
    if (!nn.length) { return null; }
    var last = nn[nn.length - 1].t;
    var isBars = series && series.chart === 'bars';
    return [nn[0].t, isBars ? (periodEnd(last, series.cadence) || last) : last];
  }

  /* x-domain under a range setting; opts.domain overrides (shared domains). */
  function xDomain(pts, series, opts) {
    opts = opts || {};
    if (Array.isArray(opts.domain) && opts.domain[1] > opts.domain[0]) { return opts.domain.slice(); }
    var range = opts.range || 'all';
    var x0, x1;
    var ext = extent(series, pts);
    if (range === 'all' || !/^\d+y$/.test(range)) {
      if (!ext) { return null; }
      x0 = ext[0]; x1 = ext[1];
    } else {
      /* the series' own extent, clamped to the last N years (no empty plot before the first point) */
      if (!ext) { return null; }
      var today = toNum(opts.today) != null ? opts.today : Date.now();
      var n = parseInt(range, 10);
      x0 = Math.max(ext[0], yearsBack(today, n)); x1 = ext[1];
      if (!(x1 > x0)) { x0 = Math.max(ext[0], yearsBack(ext[1], n)); }
    }
    /* small charts: a long run of leading zeros is cut to the period before the first non-zero value */
    if (!opts.large && series && series.chart === 'bars') {
      var nz = (pts || []).filter(function (p) { return p.v != null && p.v !== 0 && p.t >= x0; })[0];
      var before = nz ? (pts || []).filter(function (p) { return p.v != null && p.t < nz.t && p.t >= x0; }) : [];
      if (nz && before.length && (nz.t - x0) / (x1 - x0) > 0.25) { x0 = before[before.length - 1].t; }
    }
    if (!(x1 > x0)) { x0 -= 183 * DAY; x1 += 183 * DAY; }
    if (series && series.chart === 'bars' && periodEnd(x0, series.cadence) == null) {
      var pad = (x1 - x0) * 0.03; x0 -= pad; x1 += pad;
    }
    return [x0, x1];
  }

  /* Year (or month) ticks that fit the plot width. */
  /* cards: only the first and last year (month labels when both fall in one year) */
  /* first and last data time labelled at the plot ends (d0, d1 clamp into the domain) */
  function endTicks(t0, t1, d0, d1) {
    if (d0 == null) { d0 = t0; } if (d1 == null) { d1 = t1; }
    t0 = Math.max(t0, d0); t1 = Math.min(t1, d1);
    var a = new Date(t0).getUTCFullYear(), b = new Date(t1).getUTCFullYear();
    if (a === b) {
      var la = periodLabel(t0, 'monthly'), lb = periodLabel(t1, 'monthly');
      return la === lb ? [[d0, la]] : [[d0, la], [d1, lb]];
    }
    return [[d0, String(a)], [d1, String(b)]];
  }

  function xTicks(x0, x1, plotW, fs, includeLastYear) {
    var maxT = Math.max(2, Math.floor(plotW / (fs * 4.2)));
    var y0 = new Date(x0).getUTCFullYear(), y1 = new Date(x1).getUTCFullYear();
    var years = [];
    for (var yr = y0; yr <= y1; yr++) {
      var jt = Date.UTC(yr, 0, 1);
      if (jt >= x0 && (jt < x1 || (includeLastYear && jt === x1))) { years.push(yr); }
    }
    var out = [];
    if (years.length >= 2) {
      var steps = [1, 2, 5, 10, 20, 50], st = 50;
      for (var i = 0; i < steps.length; i++) { if (Math.ceil(years.length / steps[i]) <= maxT) { st = steps[i]; break; } }
      years.forEach(function (y) { if (y % st === 0) { out.push([Date.UTC(y, 0, 1), String(y)]); } });
      if (!out.length) { out.push([Date.UTC(years[0], 0, 1), String(years[0])]); }
      return out;
    }
    /* short spans: month ticks, labelled "Mon YYYY" when wide enough */
    var span = (x1 - x0) / DAY;
    var mstep = span <= 120 ? 1 : span <= 400 ? 3 : 6;
    var maxM = Math.max(1, Math.floor(plotW / (fs * 5.5)));
    var d = new Date(x0);
    var t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (d.getUTCDate() > 1 ? 1 : 0), 1);
    var cand = [];
    while (t < x1 && cand.length < 60) {
      if (new Date(t).getUTCMonth() % mstep === 0) { cand.push(t); }
      t = addMonths(t, 1);
    }
    var every = Math.max(1, Math.ceil(cand.length / maxM));
    cand.forEach(function (c, k) { if (k % every === 0) { out.push([c, periodLabel(c, 'monthly')]); } });
    if (!out.length) { out.push([x0, periodLabel(x0, 'monthly')]); }
    return out;
  }

  /* Allow for wide digits, percentage signs and uppercase codes in the chart face. */
  function textWidth(s, fs) {
    return String(s).split('').reduce(function (w, c) {
      return w + fs * (/[MW@%]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.74 : /[., :]/.test(c) ? 0.32 : 0.58);
    }, 0);
  }

  /* Shared frame: gridlines, y labels, x axis. Returns {o, X, Y, plot}. */
  function frame(W, H, x0, x1, ys, labels, fs, opts) {
    var maxLen = labels.reduce(function (m, s) { return Math.max(m, textWidth(s, fs)); }, fs);
    /* A single line reads against the right scale. Direct line labels take that
       margin on comparisons, so their scale stays on the left. */
    var axis = Math.ceil(12 + maxLen);
    var ml = opts.right ? 6 : axis;
    var mr = opts.right ? axis : (opts.mr != null ? opts.mr : 8);
    var mt = opts.mt != null ? opts.mt : Math.ceil(fs * 0.7) + 2;
    var mb = Math.ceil(fs * 1.75 + 6);
    var pl = ml, pr = W - mr, pt = mt, pb = H - mb;
    if (pr - pl < 20) { pr = pl + 20; }
    if (pb - pt < 20) { pb = pt + 20; }
    function X(t) { return pl + (t - x0) / (x1 - x0) * (pr - pl); }
    function Y(v) { return pb - (v - ys.y0) / (ys.y1 - ys.y0) * (pb - pt); }
    var o = ['<g class="fi-grid">'];
    ys.ticks.forEach(function (tv, i) {
      var yy = Y(tv);
      var base = tv === 0;
      o.push('<line x1="' + r2(pl) + '" x2="' + r2(pr) + '" y1="' + r2(yy) + '" y2="' + r2(yy) +
        '" stroke="' + (base ? '#828b91' : GRID) + '" stroke-width="' + (base ? 1 : 0.8) + '"/>');
      o.push('<text x="' + r2(opts.right ? pr + 9 : pl - 7) + '" y="' + r2(yy) + '" dy="0.32em" text-anchor="' +
        (opts.right ? 'start' : 'end') + '" fill="' + TICK + '">' + esc(labels[i]) + '</text>');
    });
    o.push('</g><g class="fi-xaxis">');
    var ticks = opts.ends ? endTicks(opts.endsAt ? opts.endsAt[0] : x0, opts.endsAt ? opts.endsAt[1] : x1, x0, x1) :
      xTicks(x0, x1, pr - pl, fs, opts.includeLastYear);
    if (opts.quarters && opts.quarters.length) {
      var room = Math.max(2, Math.floor((pr - pl) / (fs * 5.8)));
      var stride = Math.ceil((opts.quarters.length - 1) / (room - 1)) || 1;
      ticks = opts.quarters.filter(function (p, i) { return i % stride === 0 || i === opts.quarters.length - 1; })
        .map(function (p) { return [p.t, periodLabel(p.t, 'quarterly')]; });
    } else if (!opts.ends && opts.edgeCadence && pr - pl >= 400 && x1 - x0 >= 540 * DAY) {
      // A January-only axis can hide a whole part-year at either end.
      // Label actual observations, never an arbitrary cut-off or the end of a bar.
      var first = periodLabel(x0, opts.edgeCadence), last = periodLabel(x1, opts.edgeCadence);
      var start = pl + textWidth(first, fs) + fs, end = pr - textWidth(last, fs) - fs;
      ticks = ticks.filter(function (tick) {
        var centre = X(tick[0]), half = textWidth(tick[1], fs) / 2;
        return centre - half >= start && centre + half <= end;
      });
      ticks.unshift([x0, first]);
      ticks.push([x1, last]);
    }
    var lastRight = -Infinity;
    ticks.forEach(function (tk) {
      var xx = X(tk[0]);
      var w = textWidth(tk[1], fs);
      var left = xx - w / 2, anchor = 'middle';
      if (left < pl - 2) { anchor = 'start'; left = xx; }
      if (left + w > pr + 2) { anchor = 'end'; left = xx - w; }
      if (left < lastRight + fs * 0.6) { return; }
      lastRight = left + w;
      o.push('<line x1="' + r2(xx) + '" x2="' + r2(xx) + '" y1="' + r2(pb) + '" y2="' + r2(pb + 3) + '" stroke="' + TICK + '" stroke-width="0.6"/>');
      o.push('<text x="' + r2(xx) + '" y="' + r2(pb + fs + 8) + '" text-anchor="' + anchor + '" fill="' + TICK + '">' + esc(tk[1]) + '</text>');
    });
    o.push('</g>');
    return { o: o, X: X, Y: Y, plot: { left: pl, right: pr, top: pt, bottom: pb, width: W, height: H } };
  }

  function shortLine(label) {
    var t = String(label || ''); var i = t.indexOf(':'); t = (i > 0 ? t.slice(0, i) : t).trim();
    return t.length > 22 ? t.slice(0, 21).replace(/\s+\S*$/, '') + '…' : t;
  }

  function r2(n) { return typeof n === 'number' && isFinite(n) ? String(Math.round(n * 100) / 100) : 'NaN'; }

  /* A narrow register along the top keeps launch dates clear of the data.
     The first public ChatGPT release has a deeper tick, never a divider through the plot. */
  function releaseLayer(rels, x0, x1, X, plot, opts) {
    var list = [], out = [];
    var showTicks = opts.allReleases || plot.width >= 400;
    (rels || []).forEach(function (r) {
      var rt = toNum(r && r.t);
      if (rt == null || rt < x0 || rt > x1) { return; }
      list.push(r);
      if (!showTicks && !r.dark) { return; }
      var rx = r2(X(rt));
      var cls = 'fi-rel' + (r.dark ? ' fi-rel-dark' : '');
      out.push('<g class="' + cls + '" data-t="' + rt + '" data-label="' + esc(r.label || '') +
        '"><line x1="' + rx + '" x2="' + rx + '" y1="' + r2(plot.top - 8) + '" y2="' + r2(plot.top + (r.dark ? 5 : 0)) +
        '" stroke="' + (r.dark ? '#222' : '#777') + '" stroke-width="' + (r.dark ? 2.5 : 1.3) + '"/></g>');
    });
    return { svg: '<g class="fi-releases" aria-hidden="true">' + out.join('') + '</g>', list: list };
  }

  /* Draw shapes as paths so bar and symbol widths can be treated independently.
     An open diamond still reads as provisional in a monochrome print. */
  function endMark(x, y, partial, ink, radius) {
    var d = radius, c = partial ? 'fi-partial' : 'fi-complete';
    var path = partial
      ? 'M' + r2(x) + ',' + r2(y - d) + 'l' + d + ',' + d + 'l-' + d + ',' + d + 'l-' + d + ',-' + d + 'Z'
      : 'M' + r2(x - d) + ',' + r2(y - d) + 'h' + (d * 2) + 'v' + (d * 2) + 'h-' + (d * 2) + 'Z';
    return '<path class="' + c + '" d="' + path + '" fill="' + (partial ? '#fff' : ink) +
      '" stroke="' + (partial ? '#903b2b' : '#fff') + '" stroke-width="' + (partial ? 1.6 : 1) + '" stroke-linejoin="round">' +
      (partial ? '<title>Incomplete period</title>' : '') + '</path>';
  }

  function hoverLayer(plot, r) {
    return '<g class="fi-hover" visibility="hidden" aria-hidden="true"><line class="fi-guide" x1="0" x2="0" y1="' + r2(plot.top) +
      '" y2="' + r2(plot.bottom) + '" stroke="' + INK + '" stroke-width="0.75"/><circle class="fi-hover-dot" cx="0" cy="0" r="' +
      r2(r) + '" fill="' + INK + '" stroke="#fff" stroke-width="1.5"/></g>';
  }

  /* ---------- single-series chart ---------- */

  function render(series, opts) {
    opts = opts || {};
    var meta = { pts: [], nonFinite: 0, visible: 0, x: null, plot: null, breaks: [], releases: [] };
    var W = Math.max(120, toNum(opts.width) || 300);
    var H = Math.max(90, toNum(opts.height) || Math.round(W * 0.52));
    var large = !!opts.large;
    var fs = toNum(opts.fs) || FS;
    var uid = String(opts.uid || 'c').replace(/[^A-Za-z0-9_-]/g, '');
    var fmt = (series && series.format) || {};
    var chart = series && series.chart;
    if (chart !== 'bars' && chart !== 'points') { chart = 'line'; }
    var cadence = series && series.cadence;
    var title = (series && series.title) || (series && series.id) || 'Chart';
    var head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + r2(W) + ' ' + r2(H) + '" width="' + r2(W) + '" height="' + r2(H) +
      '" class="fi-chart' + (large ? ' fi-chart-large' : '') + '" font-family="' + TYPE + '" font-size="' + fs + '" ';

    var pts = cleanPoints(series);
    var dom = xDomain(pts, series, opts);
    if (!dom) {
      return { svg: head + 'role="img" aria-label="' + esc(title + '. No data.') + '"><text x="' + r2(W / 2) + '" y="' + r2(H / 2) +
        '" text-anchor="middle" fill="' + TICK + '">no data</text></svg>', meta: meta };
    }
    var x0 = dom[0], x1 = dom[1];
    var vis = pts.filter(function (p) {
      if (p.t > x1 || p.t < x0) {
        var pe = chart === 'bars' ? periodEnd(p.t, cadence) : null;
        return pe != null && p.t < x0 && pe > x0 && p.t <= x1;
      }
      return true;
    });
    meta.visible = vis.length;
    var sm = opts.smooth === false ? { on: false } : smoothInfo(series, pts);
    var named = opts.axisTitle && W >= textWidth(opts.axisTitle, 13) * 1.12 + 16 && H >= 155;
    var mtProbe = (named ? 26 : 0) + Math.ceil(fs * 0.7) + 2 + (large ? 4 : 0) + (sm.on ? Math.ceil(fs * 1.1) : 0);
    var plotHGuess = H - mtProbe - (fs * 1.75 + 6);
    var extra = [];
    vis.forEach(function (p) {
      if (p.v != null && p.low != null && p.high != null) { extra.push(p.low, p.high); }
    });
    (opts.lines || []).forEach(function (ln) { (ln.pts || []).forEach(function (q) { if (q.v != null && isFinite(q.v) && q.t >= x0 && q.t <= x1) { extra.push(q.v); } }); });
    var zeroBased = isZeroBased(series, vis);
    var ys = yScaleCap(vis.map(function (p) { return p.v; }).concat(extra), zeroBased, Math.min(named ? 5 : large ? 4 : 3, Math.max(2, Math.floor(plotHGuess / (fs * 2.2)))));
    var labels = tickLabels(ys, fmt);
    /* second-line end labels on the large chart */
    var endLab = large && opts.lines && opts.lines.length && !opts.lineKey ? opts.lines.map(function (ln) { return shortLine(ln.label); }) : [];
    /* the main line gets an end label too when the file names it (series.line_label) */
    var mainEnd = endLab.length && series && typeof series.line_label === 'string' ? shortLine(series.line_label) : '';
    var mrLab = endLab.length ? Math.min(Math.round(W * 0.3), Math.ceil(18 + endLab.concat([mainEnd]).reduce(function (m, t) { return Math.max(m, textWidth(t, fs)); }, 0))) : 0;
    var fr = frame(W, H, x0, x1, ys, labels, fs, { mt: mtProbe, right: !mrLab, mr: mrLab,
      edgeCadence: chart !== 'bars' && !opts.domain && vis.length && vis[0].t === x0 && vis[vis.length - 1].t === x1 && cadence,
      includeLastYear: cadence === 'annual' && chart === 'points',
      quarters: large && cadence === 'quarterly' && vis.length <= 8 ? vis : null,
      ends: !large && W < 500, endsAt: vis.length ? [vis[0].t, vis[vis.length - 1].t] : null });
    var X = fr.X, Y = fr.Y, plot = fr.plot;
    var pl = plot.left, pr = plot.right, pt = plot.top, pb = plot.bottom;
    meta.plot = plot;
    meta.x = { x0: x0, x1: x1 };
    meta.y = ys;

    var o = [];
    o.push('<defs><clipPath id="fi-clip-' + uid + '"><rect x="' + r2(pl - 6) + '" y="' + r2(pt - 6) + '" width="' + r2(pr - pl + 12) +
      '" height="' + r2(pb - pt + 12) + '"/></clipPath></defs>');
    if (named) {
      o.push('<text x="' + r2(pl) + '" y="14" font-size="13" font-weight="bold" fill="#384551">' + esc(opts.axisTitle) + '</text>');
    }
    o = o.concat(fr.o);

    var rl = releaseLayer(opts.releases, x0, x1, X, plot, { allReleases: large });
    meta.releases = rl.list;
    o.push(rl.svg);

    var data = [], markers = [];
    var nonNullVis = vis.filter(function (p) { return p.v != null; });
    var lastVis = nonNullVis.length ? nonNullVis[nonNullVis.length - 1] : null;
    var lastComplete = nonNullVis.filter(function (p) { return !p.partial; }).pop();
    var r0 = large ? 4.5 : 3.5;
    var zeroY = Y(Math.max(ys.y0, Math.min(ys.y1, 0)));
    function hollow(cx, cy, r) { return endMark(cx, cy, true, INK, Math.max(3.5, r)); }
    function solid(cx, cy, r) { return '<circle cx="' + r2(cx) + '" cy="' + r2(cy) + '" r="' + r2(r) + '" fill="' + INK + '"/>'; }

    /* Keep the line open across a definition change. Put a break sign on the
       time axis, away from the data. A missing value alone never earns one. */
    var breakTicks = [];
    var blist = breakList(series);
    function breakLabelFor(ta, tb) {
      for (var q = 0; q < blist.length; q++) { if (blist[q].t > ta && blist[q].t <= tb && blist[q].label) { return blist[q].label; } }
      return '';
    }
    for (var bi = 1; bi < nonNullVis.length; bi++) {
      var a = nonNullVis[bi - 1], b = nonNullVis[bi];
      if (a.seg === b.seg) { continue; }
      var bx = chart === 'bars' ? X(b.t) : (X(a.t) + X(b.t)) / 2;
      var why = breakLabelFor(a.t, b.t);
      meta.breaks.push({ t: b.t, x: bx, segment: b.segment, label: why });
      if (W >= 300 && H >= 130) {
        breakTicks.push('<path class="fi-break" d="M' + r2(bx - 4) + ',' + r2(pb + 7) +
          'l4,-6m0,6l4,-6" fill="none" stroke="#444" stroke-width="1.5"><title>Series break before ' +
          esc(periodLabel(b.t, cadence) + (why ? ' · ' + why : '')) + '</title></path>');
      }
    }
    /* bars narrower than 3 px: faint stems under a trailing-mean line */
    var thin = false;
    if (chart === 'bars' && nonNullVis.length) {
      /* the narrowest bar decides (periods differ in length: a February is narrower than a January) */
      var bw0 = Infinity;
      nonNullVis.forEach(function (p) {
        var pe0 = periodEnd(p.t, cadence);
        bw0 = Math.min(bw0, pe0 != null ? (X(pe0) - X(p.t)) * 0.7 : (large ? 5 : 3.5));
      });
      thin = bw0 < 3;
    }
    meta.thin = thin;
    meta.smooth = sm.on ? { window: sm.window, label: smoothLabel(sm.window, cadence) } : null;

    if (thin) {
      /* bars narrower than 3 px: stems; a labelled rolling mean only when the smoothing rule is on */
      data.push('<line x1="' + r2(pl) + '" x2="' + r2(pr) + '" y1="' + r2(zeroY) + '" y2="' + r2(zeroY) + '" stroke="' + INK + '" stroke-width="0.5"/>');
      nonNullVis.forEach(function (p) {
        var cx = X(p.t), yTop = Y(Math.max(0, p.v)), yBot = Y(Math.min(0, p.v));
        if (!p.partial) { data.push('<line class="fi-stem" x1="' + r2(cx) + '" x2="' + r2(cx) + '" y1="' + r2(yTop) + '" y2="' + r2(yBot) + '" stroke="' + (meta.smooth ? '#c4c4c4' : INK) + '" stroke-width="1"/>'); }
        else { markers.push(hollow(cx, p.v >= 0 ? yTop : yBot, r0 - 0.4)); }
        meta.pts.push({ x: cx, y: p.v >= 0 ? yTop : yBot, t: p.t, v: p.v, partial: p.partial, brk: p.brk, seg: p.seg });
      });
      if (meta.smooth) {
        var dm = '', prevM = null;
        rollingMean(pts, sm.window).forEach(function (q) {
          if (q.t < x0 || q.t > x1) { prevM = null; return; }
          dm += (prevM && prevM.seg === q.seg ? 'L' : 'M') + r2(X(q.t)) + ',' + r2(Y(q.v)); prevM = q;
        });
        if (dm) { data.push('<path class="fi-line fi-mean fi-smooth" d="' + dm + '" fill="none" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'); }
      }
    } else if (chart === 'bars') {
      data.push('<line x1="' + r2(pl) + '" x2="' + r2(pr) + '" y1="' + r2(zeroY) + '" y2="' + r2(zeroY) + '" stroke="' + INK + '" stroke-width="0.5"/>');
      var maxBar = large ? 42 : 24;
      var barInk = meta.smooth ? '#c4c4c4' : INK;
      nonNullVis.forEach(function (p) {
        var pe = periodEnd(p.t, cadence), cx, bw;
        if (pe != null) {
          var span = X(pe) - X(p.t);
          bw = Math.max(0.8, Math.min(maxBar, span * 0.7));
          cx = X(p.t) + span / 2;
        } else { bw = large ? 5 : 3.5; cx = X(p.t); }
        var yTop = Y(Math.max(0, p.v)), yBot = Y(Math.min(0, p.v));
        var h = Math.max(0, yBot - yTop);
        if (p.partial) {
          if (h > 0) {
            data.push('<rect class="fi-partial-bar" x="' + r2(cx - bw / 2) + '" y="' + r2(yTop) + '" width="' + r2(bw) + '" height="' + r2(h) +
              '" fill="#fff" stroke="' + INK + '" stroke-width="1.1" stroke-dasharray="3 2"/>');
          }
          markers.push(hollow(cx, p.v >= 0 ? yTop : yBot, r0 - 0.4));
        } else if (h > 0) {
          data.push('<rect' + (meta.smooth ? ' class="fi-faint"' : '') + ' x="' + r2(cx - bw / 2) + '" y="' + r2(yTop) + '" width="' + r2(bw) + '" height="' + r2(h) + '" fill="' + barInk + '"/>');
        }
        meta.pts.push({ x: cx, y: p.v >= 0 ? yTop : yBot, t: p.t, v: p.v, partial: p.partial, brk: p.brk, seg: p.seg });
      });
      if (meta.smooth) {
        var mid = function (t) { var pe3 = periodEnd(t, cadence); return pe3 != null ? (X(t) + X(pe3)) / 2 : X(t); };
        var dsm = '', prevS = null;
        rollingMean(pts, sm.window).forEach(function (q) {
          if (q.t < x0 || q.t > x1) { prevS = null; return; }
          dsm += (prevS && prevS.seg === q.seg ? 'L' : 'M') + r2(mid(q.t)) + ',' + r2(Y(q.v)); prevS = q;
        });
        if (dsm) { data.push('<path class="fi-line fi-mean fi-smooth" d="' + dsm + '" fill="none" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'); }
      }
    } else {
      var runs = [], cur = [], dotted = [], prev = null, singles = new Set();
      vis.forEach(function (p) {
        /* a period withheld from drawing (too few to show, or incomplete and not drawn) is passed over like a period
           missing from the file: the line runs on to the next drawn period; no value is drawn or read for it */
        if (p.v == null && withheld(p)) { return; }
        if (p.v == null) { if (cur.length) { runs.push(cur); } cur = []; prev = null; return; }
        if (prev && prev.seg !== p.seg) {
          if (cur.length) { runs.push(cur); }
          cur = p.partial ? [] : [p];
        } else if (prev && (prev.partial || p.partial)) {
          dotted.push([prev, p]);
          if (cur.length) { runs.push(cur); }
          cur = p.partial ? [] : [p];
        } else if (!p.partial) { cur.push(p); }
        prev = p;
      });
      if (cur.length) { runs.push(cur); }
      var lw = chart === 'points' ? 1 : (large ? 2.5 : (W < 275 ? 1.7 : 2));
      runs.forEach(function (run) {
        if (run.length === 1) { singles.add(run[0]); return; }
        var d = run.map(function (p, k) { return (k ? 'L' : 'M') + r2(X(p.t)) + ',' + r2(Y(p.v)); }).join('');
        data.push('<path class="fi-line" d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="' + lw + '" stroke-linejoin="round" stroke-linecap="round"/>');
      });
      dotted.forEach(function (sg) {
        data.push('<path class="fi-dotted" d="M' + r2(X(sg[0].t)) + ',' + r2(Y(sg[0].v)) + 'L' + r2(X(sg[1].t)) + ',' + r2(Y(sg[1].v)) +
          '" fill="none" stroke="' + INK + '" stroke-width="1.5" stroke-dasharray="3 3" stroke-linecap="butt"/>');
      });
      nonNullVis.forEach(function (p) {
        var cx = X(p.t), cy = Y(p.v);
        if (p.low != null && p.high != null) {
          var cap = large ? 5 : 3, top = r2(Y(p.high)), bottom = r2(Y(p.low));
          data.push('<path class="fi-ci95" d="M' + r2(cx) + ',' + top + 'V' + bottom +
            'M' + r2(cx - cap) + ',' + top + 'h' + (2 * cap) + 'M' + r2(cx - cap) + ',' + bottom +
            'h' + (2 * cap) + '" fill="none" stroke="#575757" stroke-width="1.2"/>');
        }
        var isLast = p === lastVis;
        if (p.partial) { markers.push(hollow(cx, cy, isLast ? r0 : r0 - 0.5)); }
        else if (p === lastComplete) { markers.push(endMark(cx, cy, false, INK, r0)); }
        else if (chart === 'points' || singles.has(p)) {
          markers.push(solid(cx, cy, large ? 3 : 2.4));
        }
        meta.pts.push({ x: cx, y: cy, t: p.t, v: p.v, partial: p.partial, brk: p.brk, seg: p.seg });
      });
    }
    nonNullVis.forEach(function (p) {
      if (!p.dd) { return; }
      var cx = X(p.t), cy = Y(p.v);
      markers.push('<rect class="fi-defdiff" x="' + r2(cx - 3) + '" y="' + r2(cy - 3) + '" width="6" height="6" fill="#fff" stroke="' + INK + '" stroke-width="1"/>');
    });
    meta.lines = [];
    var lineEnds = [];
    if (mainEnd && nonNullVis.length) {
      var mq = nonNullVis[nonNullVis.length - 1], mx = X(mq.t);
      if (chart === 'bars') { var mpe = periodEnd(mq.t, cadence); if (mpe != null) { mx = X(mq.t) + (X(mpe) - X(mq.t)) / 2; } }
      lineEnds.push({ y0: Y(mq.v), x: mx, text: mainEnd, ink: INK, main: true });
    }
    (opts.lines || []).forEach(function (ln, li) {
      var stl = ln.style || LINE_STYLES[ln.kind === 'alt' ? 0 : 1 + (li % (LINE_STYLES.length - 1))];
      var lp = (ln.pts || []).filter(function (q) { return q.t >= x0 && q.t <= x1; }).sort(function (a2, b2) { return a2.t - b2.t; });
      var xs = function (q) {
        if (chart === 'bars') { var pe2 = periodEnd(q.t, cadence); if (pe2 != null) { return X(q.t) + (X(pe2) - X(q.t)) / 2; } }
        return X(q.t);
      };
      var gapMax = (periodLen(cadence) || 0) * 1.6;
      var d2 = '', prevQ = null, mp = [], dot2 = '', over = false;
      lp.forEach(function (q) {
        if ((q.v == null || !isFinite(q.v)) && q.withheld) { over = true; return; }  /* passed over, as on the main line */
        if (q.v == null || !isFinite(q.v)) { prevQ = null; return; }
        var jump = !prevQ || (gapMax && q.t - prevQ.t > gapMax && !over) || q.seg !== prevQ.seg;
        over = false;
        /* an incomplete period is never joined by the solid line: a dotted link to a hollow mark, as on the main line */
        if (!jump && (q.partial || prevQ.partial)) { jump = true; dot2 += 'M' + r2(xs(prevQ)) + ',' + r2(Y(prevQ.v)) + 'L' + r2(xs(q)) + ',' + r2(Y(q.v)); }
        d2 += (jump ? 'M' : 'L') + r2(xs(q)) + ',' + r2(Y(q.v));
        mp.push({ x: xs(q), y: Y(q.v), t: q.t, v: q.v, partial: !!q.partial });
        prevQ = q;
      });
      meta.lines.push({ key: ln.key, label: ln.label, kind: ln.kind, pts: mp });
      if (!d2) { return; }
      if (endLab[li] && mp.length) { lineEnds.push({ y0: mp[mp.length - 1].y, x: mp[mp.length - 1].x, text: endLab[li], ink: stl[1] }); }
      data.push('<path class="fi-line2" data-key="' + esc(ln.key) + '" data-kind="' + esc(ln.kind || '') + '" d="' + d2 + '" fill="none" stroke="' + stl[1] +
        '" stroke-width="' + stl[2] + '" stroke-dasharray="' + stl[0] + '" stroke-linejoin="round" stroke-linecap="butt"/>');
      if (dot2) {
        data.push('<path class="fi-dotted2" data-key="' + esc(ln.key) + '" d="' + dot2 + '" fill="none" stroke="' + stl[1] + '" stroke-width="1.5" stroke-dasharray="3 3" stroke-linecap="butt"/>');
      }
      /* dot charts mark every point of a second line; otherwise mark points left without a segment to join */
      var segs = d2.split('M').filter(Boolean);
      var lone = {};
      segs.forEach(function (sg) { if (sg.indexOf('L') < 0) { lone[sg] = true; } });
      mp.forEach(function (q) {
        if (chart === 'points' || q.partial || lone[r2(q.x) + ',' + r2(q.y)]) {
          markers.push(shapeMark(li, q.x, q.y, stl[1], ln.key));
        }
      });
    });
    if (!nonNullVis.length) {
      data.push('<text x="' + r2((pl + pr) / 2) + '" y="' + r2((pt + pb) / 2) + '" dy="0.32em" text-anchor="middle" fill="' + TICK + '">no data in range</text>');
    }
    o.push('<g class="fi-data" clip-path="url(#fi-clip-' + uid + ')">' + data.join('') + markers.join('') + '</g>');
    o.push('<g class="fi-breaks">' + breakTicks.join('') + '</g>');
    if (lineEnds.length) {
      var placed = layoutLabels(lineEnds, fs * 1.1, pt, pb);
      o.push('<g class="fi-endlabels">' + placed.map(function (e2) {
        return '<line class="fi-leader" x1="' + r2(e2.x + 3) + '" y1="' + r2(e2.y0) + '" x2="' + r2(pr + 9) + '" y2="' + r2(e2.y) + '" stroke="#999" stroke-width="0.6"/>' +
          '<text x="' + r2(pr + 12) + '" y="' + r2(e2.y) + '" dy="0.32em" fill="' + (e2.main ? INK : '#555') + '">' + esc(e2.text) + '</text>';
      }).join('') + '</g>');
    }
    if (meta.smooth) {
      o.push('<g class="fi-smooth-key" aria-hidden="true"><line x1="' + r2(pl) + '" x2="' + r2(pl + 16) + '" y1="' + r2(fs * 0.62) + '" y2="' + r2(fs * 0.62) +
        '" stroke="' + INK + '" stroke-width="2"/><text x="' + r2(pl + 21) + '" y="' + r2(fs * 0.62) + '" dy="0.32em" fill="' + TICK + '">' + esc(meta.smooth.label) + '</text></g>');
    }
    o.push(hoverLayer(plot, Math.max(3.5, r0 + 1)));
    meta.nonFinite = (o.join('').match(/NaN/g) || []).length;
    var aria = opts.ariaLabel || describe(series, vis, meta);
    return { svg: head + 'role="img" aria-label="' + esc(aria) + '">' + o.join('') + '</svg>', meta: meta };
  }

  function describe(series, vis, meta) {
    var fmt = (series && series.format) || {};
    var cadence = series && series.cadence;
    var kind = series && series.chart === 'bars' ? 'Bar chart' : series && series.chart === 'points' ? 'Dot chart' : 'Line chart';
    var title = (series && series.title) || (series && series.id) || 'Chart';
    var nn = vis.filter(function (p) { return p.v != null; });
    if (!nn.length) { return title + '. ' + kind + '. No data in the selected range.'; }
    var latest = latestPoint(nn), first = nn[0];
    var done = nn.filter(function (p) { return !p.partial; });
    if (!done.length) { done = nn; }
    var hi = done.reduce(function (m, p) { return p.v > m.v ? p : m; }, done[0]);
    var s = title + '. ' + kind + ', ' + periodLabel(first.t, cadence) + ' to ' + periodLabel(nn[nn.length - 1].t, cadence) + '. ' +
      (latest.partial ? 'Latest incomplete value ' : 'Latest complete value ') + seriesValue(latest.v, series) + ' (' + periodLabel(latest.t, cadence) + '). Highest ' +
      seriesValue(hi.v, series) + ' (' + periodLabel(hi.t, cadence) + ').';
    if (nn.some(function (p) { return p.partial; })) { s += ' Open diamonds show incomplete periods.'; }
    if (meta.breaks.length) { s += ' Series breaks: ' + meta.breaks.length + '.'; }
    if (meta.releases.length) { s += ' Model releases in range: ' + meta.releases.length + '.'; }
    if (meta.smooth) { s += ' Faint bars with a ' + meta.smooth.label + ' line.'; }
    return s + ' Use arrow keys to read values.';
  }

  /* Place labels at their target y, sorted, at least `gap` apart, within [top, bottom]: push down, then pull the
     stack up from the bottom. Returns the labels with y set (y0 = target). Never overlaps when they fit at all. */
  function layoutLabels(items, gap, top, bottom) {
    var L = items.slice().sort(function (a, b) { return a.y0 - b.y0; });
    L.forEach(function (e, k) { e.y = Math.max(e.y0, top, k ? L[k - 1].y + gap : top); });
    for (var k = L.length - 1; k >= 0; k--) {
      var lim = k === L.length - 1 ? bottom : L[k + 1].y - gap;
      if (L[k].y > lim) { L[k].y = lim; }
    }
    return L;
  }

  /* ---------- multi-line chart (compare, international) ----------
     lines: [{id, label, pts:[{t,v}], style?}]  opts: {width, height, domain, fmt, base (y value rule), releases, uid, ariaLabel} */
  function renderMulti(lines, opts) {
    opts = opts || {};
    var W = Math.max(160, toNum(opts.width) || 600);
    var H = Math.max(120, toNum(opts.height) || Math.round(W * 0.5));
    var fs = toNum(opts.fs) || FS;
    var fmt = opts.fmt || { kind: 'number', decimals: 0 };
    var meta = { lines: [], plot: null, x: null };
    var all = [];
    lines.forEach(function (l) { (l.pts || []).forEach(function (p) { if (p.v != null && isFinite(p.v)) { all.push(p); } }); });
    var head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + r2(W) + ' ' + r2(H) + '" width="' + r2(W) + '" height="' + r2(H) +
      '" class="fi-chart fi-chart-multi" font-family="' + TYPE + '" font-size="' + fs + '" ';
    if (!all.length) {
      return { svg: head + 'role="img" aria-label="no data"><text x="' + r2(W / 2) + '" y="' + r2(H / 2) + '" text-anchor="middle" fill="' + TICK + '">no data</text></svg>', meta: meta };
    }
    var dom = Array.isArray(opts.domain) ? opts.domain : [Math.min.apply(null, all.map(function (p) { return p.t; })), Math.max.apply(null, all.map(function (p) { return p.t; }))];
    if (!(dom[1] > dom[0])) { dom = [dom[0] - 183 * DAY, dom[1] + 183 * DAY]; }
    var vals = all.filter(function (p) { return p.t >= dom[0] && p.t <= dom[1]; }).map(function (p) { return p.v; });
    if (opts.base != null) { vals.push(opts.base); }
    var ys = yScaleCap(vals, !!opts.zeroBased, Math.min(opts.maxTicks || 4, Math.max(2, Math.floor((H - 40) / (fs * 2.4)))));
    var labels = tickLabels(ys, fmt);
    /* end labels: every line, or only the ids in opts.labelIds */
    var lab = lines.map(function (l) { return opts.labelIds && opts.labelIds.indexOf(l.id) < 0 ? '' : String(l.short || l.label || ''); });
    /* labels sit in the right margin, joined to their line's last point by a leader */
    var LEAD = 14;
    var mr = Math.min(Math.round(W * 0.34), Math.ceil(LEAD + 4 + lab.reduce(function (m, s) { return Math.max(m, textWidth(s, fs)); }, 0)));
    var fr = frame(W, H, dom[0], dom[1], ys, labels, fs, { mr: mr, ends: !!opts.ends, edgeCadence: opts.edgeCadence });
    var X = fr.X, Y = fr.Y, plot = fr.plot;
    meta.plot = plot; meta.x = { x0: dom[0], x1: dom[1] };
    var o = fr.o.slice();
    var rl = releaseLayer(opts.releases, dom[0], dom[1], X, plot, { allReleases: W >= 400 });
    meta.releases = rl.list;
    o.push(rl.svg);
    if (opts.base != null && opts.base >= ys.y0 && opts.base <= ys.y1) {
      o.push('<line class="fi-baseline" x1="' + r2(plot.left) + '" x2="' + r2(plot.right) + '" y1="' + r2(Y(opts.base)) + '" y2="' + r2(Y(opts.base)) +
        '" stroke="#777" stroke-width="0.75"/>');
    }
    if (opts.baseT != null && opts.baseT >= dom[0] && opts.baseT <= dom[1]) {
      o.push('<line class="fi-basedate" x1="' + r2(X(opts.baseT)) + '" x2="' + r2(X(opts.baseT)) + '" y1="' + r2(plot.top) + '" y2="' + r2(plot.bottom) +
        '" stroke="#777" stroke-width="0.75" stroke-dasharray="1 2"/>');
    }
    var ends = [];
    o.push('<g class="fi-data">');
    lines.forEach(function (l, i) {
      var stl = l.style || STYLES[i % STYLES.length];
      var pts = (l.pts || []).filter(function (p) { return p.v != null && isFinite(p.v) && p.t >= dom[0] && p.t <= dom[1]; })
        .sort(function (a, b) { return a.t - b.t; });
      var mp = pts.map(function (p) { return { x: X(p.t), y: Y(p.v), t: p.t, v: p.v, raw: p.raw, partial: p.partial, seg: p.seg || 0, dd: !!p.dd }; });
      meta.lines.push({ id: l.id, label: l.label, pts: mp });
      if (!mp.length) { return; }
      /* a series break (segment change) starts a new sub-path, so lines never join across breaks */
      /* an incomplete period is reached by a dotted link and ends in a hollow mark, never by the solid line */
      var dotM = '';
      var d = mp.map(function (p, k) {
        var join = k && p.seg === mp[k - 1].seg;
        // A one-point segment has no line stroke. The last point already gets a marker below.
        if (!join && k + 1 < mp.length && p.seg !== mp[k + 1].seg && !p.partial) {
          o.push('<circle class="fi-isolated" data-id="' + esc(l.id) + '" cx="' + r2(p.x) +
            '" cy="' + r2(p.y) + '" r="2.4" fill="' + stl[1] + '"/>');
        }
        if (join && (p.partial || mp[k - 1].partial)) { join = false; dotM += 'M' + r2(mp[k - 1].x) + ',' + r2(mp[k - 1].y) + 'L' + r2(p.x) + ',' + r2(p.y); }
        return (join ? 'L' : 'M') + r2(p.x) + ',' + r2(p.y);
      }).join('');
      o.push('<path class="fi-mline" data-id="' + esc(l.id) + '" d="' + d + '" fill="none" stroke="' + stl[1] + '" stroke-width="' + stl[2] +
        '"' + (stl[0] ? ' stroke-dasharray="' + stl[0] + '"' : '') + ' stroke-linejoin="round" stroke-linecap="butt"/>');
      if (dotM) { o.push('<path class="fi-dotted" data-id="' + esc(l.id) + '" d="' + dotM + '" fill="none" stroke="' + stl[1] + '" stroke-width="1.5" stroke-dasharray="3 3" stroke-linecap="butt"/>'); }
      var lp = mp[mp.length - 1];
      o.push(endMark(lp.x, lp.y, lp.partial, stl[1], lp.partial ? 3.5 : 3));
      if (lab[i]) { ends.push({ y: lp.y, y0: lp.y, x: lp.x, text: lab[i], ink: stl[1], w: stl[2] }); }
    });
    o.push('</g>');
    /* end labels: spread apart (a gap of 1.15 em), kept inside the chart, each tied to its point by a leader line */
    var gap = fs * 1.15;
    meta.labels = layoutLabels(ends, gap, fs * 0.6, H - 4);
    o.push('<g class="fi-endlabels">');
    meta.labels.forEach(function (e) {
      var lx = plot.right + LEAD;
      o.push('<line class="fi-leader" x1="' + r2(e.x + 3) + '" y1="' + r2(e.y0) + '" x2="' + r2(lx - 3) + '" y2="' + r2(e.y) + '" stroke="#777" stroke-width="0.6"/>');
      o.push('<text x="' + r2(lx) + '" y="' + r2(e.y) + '" dy="0.32em" fill="' + (e.ink === INK ? INK : '#333') + '"' +
        (e.ink === INK ? ' font-weight="bold"' : '') + '>' + esc(e.text) + '</text>');
    });
    o.push('</g>');
    o.push('<g class="fi-hover" visibility="hidden" aria-hidden="true"><line class="fi-guide" x1="0" x2="0" y1="' + r2(plot.top) + '" y2="' + r2(plot.bottom) +
      '" stroke="#000" stroke-width="0.75"/></g>');
    return { svg: head + 'role="img" aria-label="' + esc(opts.ariaLabel || 'Line chart with ' + lines.length + ' lines') + '">' + o.join('') + '</svg>', meta: meta };
  }

  /* hollow marker for point i of a second line: circle, square, triangle, diamond, cross by line index */
  function shapeMark(i, x, y, ink, key) {
    var k = i % 5, a = ' class="fi-pt2" data-key="' + esc(key || '') + '" data-shape="' + k + '" fill="#fff" stroke="' + ink + '" stroke-width="1"';
    if (k === 0) { return '<circle' + a + ' cx="' + r2(x) + '" cy="' + r2(y) + '" r="2.4"/>'; }
    if (k === 1) { return '<rect' + a + ' x="' + r2(x - 2.3) + '" y="' + r2(y - 2.3) + '" width="4.6" height="4.6"/>'; }
    if (k === 2) { return '<path' + a + ' d="M' + r2(x) + ',' + r2(y - 3) + 'L' + r2(x + 2.8) + ',' + r2(y + 2) + 'L' + r2(x - 2.8) + ',' + r2(y + 2) + 'Z"/>'; }
    if (k === 3) { return '<path' + a + ' d="M' + r2(x) + ',' + r2(y - 3.2) + 'L' + r2(x + 3) + ',' + r2(y) + 'L' + r2(x) + ',' + r2(y + 3.2) + 'L' + r2(x - 3) + ',' + r2(y) + 'Z"/>'; }
    return '<path' + a + ' d="M' + r2(x - 2.5) + ',' + r2(y - 2.5) + 'L' + r2(x + 2.5) + ',' + r2(y + 2.5) + 'M' + r2(x + 2.5) + ',' + r2(y - 2.5) + 'L' + r2(x - 2.5) + ',' + r2(y + 2.5) + '"/>';
  }

  /* ---------- survey answer split: one horizontal bar per wave ----------
     survey_share files with at most SURVEY_WAVES complete waves. The answer named in the subtitle's quotes (else the
     title) is v. Stack exclusive answers only. Independent ratings, groups and multiple-response questions
     can sum to less than 100 as well as more. Give them separate bars with a previous-wave tick. */
  var SURVEY_WAVES = 6;
  var SURVEY_FILLS = [INK, '#555', '#8c8c8c', '#bdbdbd', 'hatch', '#e6e6e6'];
  /* the answer the main value counts, when the file gives one: series.line_label, else the latest segment's
     "(answer 'X')", else the first quoted phrase of the subtitle; else the title */
  function answerLabel(s) {
    if (!s) { return 'Share'; }
    if (typeof s.line_label === 'string' && s.line_label.trim()) { return s.line_label.trim(); }
    var pts = Array.isArray(s.points) ? s.points : [];
    for (var i = pts.length - 1; i >= 0; i--) {
      var m = pts[i] && /\(answer '([^']{1,60})'\)/.exec(String(pts[i].segment || ''));
      if (m) { return m[1]; }
    }
    var q = /"([^"]{2,90})"/.exec(String(s.subtitle || ''));
    return q ? q[1] : String(s.title || 'Share');
  }
  /* opts.card: the card's short form. Only the answer the value counts, against the rest ("other answers") when the
     answers are exclusive; the newest wave only when they are not (select all that apply). Every answer is on the
     series page. */
  function surveyModel(s, maxWaves, opts) {
    if (!s || s.measure_kind !== 'survey_share') { return null; }
    var comp = cleanPoints(s).filter(function (p) { return p.v != null && !p.partial; });
    // Keep published interval endpoints visible, including for short survey histories.
    if (!comp.length || comp.length > (maxWaves || SURVEY_WAVES) ||
        comp.some(function (p) { return p.low != null && p.high != null; })) { return null; }
    var card = !!(opts && opts.card);
    var lines = (Array.isArray(s.lines) ? s.lines : []).filter(function (l) { return l && /^v_[A-Za-z0-9_]+$/.test(String(l.key)); });
    var answers = [{ key: 'v', label: answerLabel(s) }].concat(lines.map(function (l) { return { key: l.key, label: String(l.label || l.key) }; }));
    var waves = comp.map(function (p) {
      return { t: p.t, seg: p.seg, se: p.se, vals: answers.map(function (a) { return a.key === 'v' ? p.v : toNum(p.raw && p.raw[a.key]); }) };
    });
    var sums = waves.map(function (w) { return w.vals.reduce(function (m, v) { return m + (v || 0); }, 0); });
    var separate = /_by_party$/.test(s.id || '') || s.id === 'sen_naiom_ai_worried' ||
      s.id === 'imp_epoch_ipsos_ai_job_tasks' || /select all that apply/i.test(s.subtitle || '');
    var exclusive = !separate && sums.every(function (x) { return x <= 101.5; });
    if (card) {
      if (exclusive && answers.length > 1) {
        waves.forEach(function (w) {
          w.breakdown = answers.slice(1).map(function (a, i) {
            return w.vals[i + 1] == null ? '' : a.label + ' ' + fmtValue(w.vals[i + 1], s.format || { kind: 'percent', decimals: 1 });
          }).filter(Boolean).join(', ');
        });
      }
      answers = answers.slice(0, 1);
      waves.forEach(function (w) { w.vals = w.vals.slice(0, 1); });
      if (!exclusive) { waves = waves.slice(-1); }
      sums = waves.map(function (w) { return w.vals[0] || 0; });
    }
    var rest = exclusive && sums.some(function (x) { return x < 98.5; });
    if (rest) { answers.push({ key: '_rest', label: 'other answers', rest: true }); waves.forEach(function (w, i) { w.vals.push(Math.max(0, 100 - sums[i])); }); }
    return { answers: answers, waves: waves, exclusive: exclusive, card: card, cadence: s.cadence, fmt: s.format || { kind: 'percent', decimals: 1 } };
  }
  function surveyFill(i, uid, rest) { if (rest) { return '#fff'; } var f = SURVEY_FILLS[i % SURVEY_FILLS.length]; return f === 'hatch' ? 'url(#fi-sv-' + uid + ')' : f; }
  function surveyBars(m, opts) {
    opts = opts || {};
    var W = Math.max(200, toNum(opts.width) || 400), fs = toNum(opts.fs) || FS;
    var uid = String(opts.uid || 's').replace(/[^A-Za-z0-9_-]/g, '');
    var fmt = m.fmt, o = [], key = [], y = 2, H;
    var defs = '<defs><pattern id="fi-sv-' + uid + '" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#fff"/><rect width="1.3" height="4" fill="#000"/></pattern></defs>';
    function txt(x, yy, t, anchor, ink) { return '<text x="' + r2(x) + '" y="' + r2(yy) + '" dy="0.35em"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + ' fill="' + (ink || '#000') + '">' + esc(t) + '</text>'; }
    if (m.exclusive) {
      var labs = m.waves.map(function (w) { return cmpLabel(w.t, m.cadence === 'irregular' ? 'monthly' : m.cadence); });
      var lw = Math.ceil(8 + labs.reduce(function (a, t) { return Math.max(a, textWidth(t, fs)); }, 0));
      var x0 = lw, x1 = W - 2, rowH = Math.max(20, Math.round(fs * 1.75)), gap = 8;
      m.waves.forEach(function (w, wi) {
        if (wi && w.seg !== m.waves[wi - 1].seg) { o.push('<line class="fi-sv-break" x1="' + r2(x0) + '" x2="' + r2(x1) + '" y1="' + r2(y - gap / 2) + '" y2="' + r2(y - gap / 2) + '" stroke="#777" stroke-width="0.75" stroke-dasharray="2 2"/>'); }
        o.push(txt(0, y + rowH / 2, labs[wi], null, TICK));
        /* A source may round each category separately (e.g. 42 + 28 + 31).
           Fit the bar to the available width without altering any printed percentage. */
        var rowSum = w.vals.reduce(function (total, v) { return total + (v || 0); }, 0);
        var scale = rowSum >= 98.5 && rowSum <= 101.5 && m.answers.length > 1 ? rowSum : 100;
        var x = x0;
        w.vals.forEach(function (v, ai) {
          if (v == null || !(v > 0)) { return; }
          var a = m.answers[ai], wd = (x1 - x0) * Math.min(100, v) / scale;
          o.push('<rect class="fi-sv-seg" data-key="' + esc(a.key) + '" x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(Math.max(0, wd)) + '" height="' + r2(rowH) +
            '" fill="' + surveyFill(ai, uid, a.rest) + '" stroke="' + (a.rest ? '#999' : '#fff') + '" stroke-width="' + (a.rest ? 0.75 : 0.5) + '"><title>' + esc((a.rest && m.card ? 'All other answers' : a.label) + ': ' + fmtValue(v, fmt) + ', ' + labs[wi]) + '</title></rect>');
          var t = fmtValue(v, fmt);
          if (a.rest && m.card) {
            /* With no legend a numeric complement can be mistaken for the opposite answer. */
            t = 'Other';
          } else if (a.rest) {
            /* the remainder is labelled from the values as printed, so a row's labels add to 100 */
            var dec = decimalsOf(fmt), shown = 0;
            w.vals.forEach(function (ov, oi) { if (oi !== ai && ov != null) { shown += parseFloat(ov.toFixed(dec)); } });
            t = fmtValue(Math.max(0, 100 - shown), fmt);
          }
          if (wd >= textWidth(t, fs) + 6) {
            var dark = !a.rest && (ai % SURVEY_FILLS.length) < 2;
            var hatch = !a.rest && SURVEY_FILLS[ai % SURVEY_FILLS.length] === 'hatch';
            if (hatch) { o.push('<rect x="' + r2(x + wd / 2 - textWidth(t, fs) / 2 - 2) + '" y="' + r2(y + rowH / 2 - fs * 0.6) + '" width="' + r2(textWidth(t, fs) + 4) + '" height="' + r2(fs * 1.2) + '" fill="#fff"/>'); }
            o.push(txt(x + wd / 2, y + rowH / 2, t, 'middle', dark ? '#fff' : '#000'));
          }
          x += wd;
        });
        y += rowH + gap;
      });
      H = y - gap + 2;
      key = m.answers.map(function (a, ai) { return { label: a.label, fill: surveyFill(ai, uid, a.rest), hatch: !a.rest && SURVEY_FILLS[ai % SURVEY_FILLS.length] === 'hatch', rest: !!a.rest }; });
    } else {
      var last = m.waves[m.waves.length - 1], prev = m.waves.length > 1 ? m.waves[m.waves.length - 2] : null;
      var bx0 = 0, bx1 = W - Math.ceil(textWidth('100.0%', fs) + 8), bh = Math.max(10, Math.round(fs * 0.9));
      var maxCh = Math.max(12, Math.floor(W / (fs * 0.52)));
      m.answers.forEach(function (a, ai) {
        var v = last.vals[ai];
        if (v == null) { return; }
        var lab = a.label.length > maxCh ? a.label.slice(0, maxCh - 1).replace(/\s+\S*$/, '') + '…' : a.label;
        /* a card leaves the answer's wording to its title and the series page (the bar's tooltip still carries it) */
        if (!m.card) { o.push(txt(0, y + fs * 0.55, lab, null, '#000')); y += fs * 1.25; }
        var wd = (bx1 - bx0) * Math.min(100, v) / 100;
        o.push('<rect class="fi-sv-bar" data-key="' + esc(a.key) + '" x="' + r2(bx0) + '" y="' + r2(y) + '" width="' + r2(Math.max(0.5, wd)) + '" height="' + r2(bh) + '" fill="' + (ai ? '#555' : INK) + '"><title>' + esc(a.label + ': ' + fmtValue(v, fmt)) + '</title></rect>');
        var endX = bx0 + wd;
        if (prev && prev.vals[ai] != null) {
          var px = bx0 + (bx1 - bx0) * Math.min(100, prev.vals[ai]) / 100;
          o.push('<line class="fi-sv-prev" x1="' + r2(px) + '" x2="' + r2(px) + '" y1="' + r2(y - 3) + '" y2="' + r2(y + bh + 3) + '" stroke="#000" stroke-width="1.2"/>');
          endX = Math.max(endX, px + 1);
        }
        o.push(txt(endX + 5, y + bh / 2, fmtValue(v, fmt), null, '#000'));
        y += bh + 10;
      });
      H = y;
      var ll = cmpLabel(last.t, m.cadence === 'irregular' ? 'monthly' : m.cadence);
      key = [{ label: ll, fill: INK }];
      if (prev) { key.push({ label: cmpLabel(prev.t, m.cadence === 'irregular' ? 'monthly' : m.cadence), tick: true }); }
    }
    /* a card's key leaves out what the card already says: an answer its title names, and the date of a single
       wave (the value line gives it); a key left with only the rest is not drawn */
    if (opts.card) {
      var norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
      var tt = ' ' + norm(opts.title) + ' ';
      key = key.filter(function (k) { return !(norm(k.label) && tt.indexOf(' ' + norm(k.label) + ' ') >= 0); });
      if (!m.exclusive && m.waves.length === 1) { key = []; }
      if (key.every(function (k) { return k.rest; })) { key = []; }
    }
    H = Math.max(24, Math.ceil(H));
    var aria = (opts.ariaLabel || 'Survey answers') + '. ' + m.waves.map(function (w) {
      return cmpLabel(w.t, 'monthly') + ': ' + m.answers.map(function (a, ai) { return w.vals[ai] == null ? '' : a.label + ' ' + fmtValue(w.vals[ai], fmt); }).filter(Boolean).join(', ') +
        (w.breakdown ? ' (including ' + w.breakdown + ')' : '');
    }).join('. ') + '.';
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + r2(W) + ' ' + r2(H) + '" width="' + r2(W) + '" height="' + r2(H) + '" class="fi-chart fi-survey" font-family="' + TYPE + '" font-size="' + fs +
      '" role="img" aria-label="' + esc(aria) + '">' + defs + o.join('') + '</svg>', key: key, height: H };
  }

  /* ---------- sparkline ---------- */
  function spark(series, opts) {
    opts = opts || {};
    var W = opts.width || 120, H = opts.height || 30;
    var gap = false;
    var pts = cleanPoints(series).filter(function (p) {
      if (p.v == null) { gap = gap || !withheld(p); return false; }
      p.gap = gap;
      gap = false;
      return true;
    });
    if (opts.from != null) { pts = pts.filter(function (p) { return p.t >= opts.from; }); }
    var head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" class="fi-spark" aria-hidden="true" focusable="false">';
    if (pts.length < 1) { return head + '</svg>'; }
    var lo = Math.min.apply(null, pts.map(function (p) { return p.v; })), hi = Math.max.apply(null, pts.map(function (p) { return p.v; }));
    if (isZeroBased(series, pts)) { lo = Math.min(0, lo); }
    if (hi === lo) { hi = lo + 1; }
    var t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    if (t1 === t0) { t1 = t0 + 1; }
    function X(t) { return 3 + (t - t0) / (t1 - t0) * (W - 7); }
    function Y(v) { return H - 4 - (v - lo) / (hi - lo) * (H - 8); }
    var d = pts.map(function (p, k) {
      var prev = pts[k - 1];
      return (prev && !p.gap && prev.seg === p.seg && !prev.partial && !p.partial ? 'L' : 'M') + r2(X(p.t)) + ',' + r2(Y(p.v));
    }).join('');
    var last = pts[pts.length - 1];
    return head + '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      endMark(X(last.t), Y(last.v), last.partial, INK, last.partial ? 3 : 2.5) + '</svg>';
  }

  return {
    INK: INK, TYPE: TYPE, render: render, renderMulti: renderMulti, spark: spark, summary: summary,
    cleanPoints: cleanPoints, latestPoint: latestPoint, deltaText: deltaText, diffText: diffText,
    yearAgoPoint: yearAgoPoint, prevPoint: prevPoint, isOpen: isOpen, openPoints: openPoints,
    staleDays: staleDays, fmtValue: fmtValue, fmtTick: fmtTick, periodLabel: periodLabel, periodEnd: periodEnd, periodLen: periodLen,
    dateLabel: dateLabel, parseDate: parseDate, isoDate: isoDate, toNum: toNum, esc: esc, xDomain: xDomain, extent: extent,
    breakList: breakList, yearsBack: yearsBack, STYLES: STYLES, LINE_STYLES: LINE_STYLES, DAY: DAY,
    frame: frame, yScaleCap: yScaleCap, tickLabels: tickLabels, textWidth: textWidth, shapeMark: shapeMark, deltaParts: deltaParts, changeParts: changeParts, smoothInfo: smoothInfo, rollingMean: rollingMean, layoutLabels: layoutLabels, surveyModel: surveyModel, surveyBars: surveyBars, cmpLabel: cmpLabel, HIST_YEARS: HIST_YEARS, Z: Z, typicalMove: typicalMove, COUNT_FLOOR: COUNT_FLOOR, MIN_HIST: MIN_HIST, yScaleCap: yScaleCap, yScaleInfo: yScaleInfo, endTicks: endTicks, withinError: withinError, seOf: seOf, ofNText: ofNText, seriesValue: seriesValue, answerLabel: answerLabel, compact: compact, withCommas: withCommas
  };
});
