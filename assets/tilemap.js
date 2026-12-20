/* Friction Index: US tile-grid map card. No dependencies. Monochrome: value classes are drawn as
   increasing dot/hatch density ending in solid black.

   ENTRY POINT
     Load (after assets/style.css; chart.js is not required):
       <link rel="stylesheet" href="assets/tilemap.css">
       <script src="assets/tilemap.js"></script>
     Then either
       FITileMap.mount(el, 'data/staging/geo/<file>.json' [, opts])  -> Promise<HTMLElement|null>
         fetches the file (relative URL, same origin) and fills `el` (any empty block element, e.g. a
         <div> inside a .grid) with an <article class="card tm-card">; on a failed fetch it writes a
         short grey "No data available" card and resolves null. Never throws.
       FITileMap.card(data [, opts])  -> HTMLElement   (when the JSON is already loaded)
       FITileMap.render(data, {width})  -> SVG string  (pure; works in node)
       FITileMap.legendHTML(data [, opts]) -> HTML string (pure)
       FITileMap.model(data [, opts]) -> computed classes, breaks, top, total/median, flags (pure)
     opts: {width: 253, uid: 'x', field: 'values'|'rates', heading: 'h3', interactive: bool, decimals: n}
       field 'rates' reads data.rates.values with data.rates.unit (staged CCC files carry both).
     DOM needed: nothing beyond the element passed to mount(); card markup follows app.js chart cards
       (article.card > h3.card-h, div.chart, p.card-foot > span.fv + span.fd [+ span.flag]).

   INPUT CONTRACT
     {"id","title","subtitle","stage","tier","period":{"from","to","partial"?},
      "unit":"count|per_million|percent","values":{"AL":0,"AK":null,...},
      "source":{"name","url","license"},"pipeline","updated"}
     Values may be numbers, numeric strings, null, missing, or {v|value: n}; anything else counts as null.
     Negative values are outside all three units and count as null.
     Keys outside the 51 below are ignored.

   TILE LAYOUT (11 columns x 8 rows, conventional US tile grid; col,row from top-left)
       0  1  2  3  4  5  6  7  8  9  10
     0 AK                             ME
     1                WI          VT  NH
     2 WA ID MT ND MN IL MI    NY MA
     3 OR NV WY SD IA IN OH PA NJ CT RI
     4 CA UT CO NE MO KY WV VA MD DE
     5    AZ NM KS AR TN NC SC DC
     6          OK LA MS AL GA
     7 HI       TX                FL

   ENCODING
     zero  = white tile, hairline border
     null  = white tile, dashed grey border, small grey dash ("no data")
     > 0   = up to 5 quantile classes of the non-zero values (fewer when fewer distinct values);
             levels: 1 sparse dots, 2 diagonal hatch, 3 cross-hatch, 4 black with white dots, 5 solid.
             With k < 5 classes the levels are spread so the top class is always solid black. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.FITileMap = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var INK = '#000';
  var GREY = '#555';
  var LIGHT = '#9a9a9a';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var COLS = 11, ROWS = 8;

  /* [code, name, col, row] */
  var STATES = [
    ['AK', 'Alaska', 0, 0], ['ME', 'Maine', 10, 0],
    ['WI', 'Wisconsin', 5, 1], ['VT', 'Vermont', 9, 1], ['NH', 'New Hampshire', 10, 1],
    ['WA', 'Washington', 0, 2], ['ID', 'Idaho', 1, 2], ['MT', 'Montana', 2, 2], ['ND', 'North Dakota', 3, 2],
    ['MN', 'Minnesota', 4, 2], ['IL', 'Illinois', 5, 2], ['MI', 'Michigan', 6, 2], ['NY', 'New York', 8, 2],
    ['MA', 'Massachusetts', 9, 2],
    ['OR', 'Oregon', 0, 3], ['NV', 'Nevada', 1, 3], ['WY', 'Wyoming', 2, 3], ['SD', 'South Dakota', 3, 3],
    ['IA', 'Iowa', 4, 3], ['IN', 'Indiana', 5, 3], ['OH', 'Ohio', 6, 3], ['PA', 'Pennsylvania', 7, 3],
    ['NJ', 'New Jersey', 8, 3], ['CT', 'Connecticut', 9, 3], ['RI', 'Rhode Island', 10, 3],
    ['CA', 'California', 0, 4], ['UT', 'Utah', 1, 4], ['CO', 'Colorado', 2, 4], ['NE', 'Nebraska', 3, 4],
    ['MO', 'Missouri', 4, 4], ['KY', 'Kentucky', 5, 4], ['WV', 'West Virginia', 6, 4], ['VA', 'Virginia', 7, 4],
    ['MD', 'Maryland', 8, 4], ['DE', 'Delaware', 9, 4],
    ['AZ', 'Arizona', 1, 5], ['NM', 'New Mexico', 2, 5], ['KS', 'Kansas', 3, 5], ['AR', 'Arkansas', 4, 5],
    ['TN', 'Tennessee', 5, 5], ['NC', 'North Carolina', 6, 5], ['SC', 'South Carolina', 7, 5],
    ['DC', 'District of Columbia', 8, 5],
    ['OK', 'Oklahoma', 3, 6], ['LA', 'Louisiana', 4, 6], ['MS', 'Mississippi', 5, 6], ['AL', 'Alabama', 6, 6],
    ['GA', 'Georgia', 7, 6],
    ['HI', 'Hawaii', 0, 7], ['TX', 'Texas', 3, 7], ['FL', 'Florida', 8, 7]
  ];
  var NAME = {};
  STATES.forEach(function (s) { NAME[s[0]] = s[1]; });

  var uidCounter = 0;

  /* ---------- utilities ---------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toNum(v) {
    if (v && typeof v === 'object' && !Array.isArray(v)) { v = v.v != null ? v.v : v.value; }
    if (typeof v === 'number') { return isFinite(v) ? v : null; }
    if (typeof v === 'string' && v.trim() !== '' && isFinite(+v)) { return +v; }
    return null;
  }

  function str(v) { return typeof v === 'string' ? v : ''; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function f(n) {
    return (typeof n === 'number' && isFinite(n)) ? String(Math.round(n * 100) / 100) : '0';
  }

  function withCommas(v, dec) {
    var s = Math.abs(v).toFixed(dec);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 && +s !== 0 ? '−' : '') + parts.join('.');
  }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(s));
    if (!m) { return null; }
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return isFinite(t) ? t : null;
  }

  function normUnit(u) {
    u = str(u).toLowerCase();
    if (u === 'percent' || u === 'pct' || u === '%') { return 'percent'; }
    if (u === 'per_million' || u === 'per million') { return 'per_million'; }
    if (u === 'index') { return 'index'; }
    return 'count';
  }

  function unitLabel(unit) {
    return unit === 'percent' ? 'Percent' : unit === 'per_million' ? 'Per million' : unit === 'index' ? 'Index' : 'Count';
  }

  function unitSuffix(unit) {
    return unit === 'percent' ? '%' : unit === 'per_million' ? ' per million' : '';
  }

  /* Number of decimals used for the whole map, from the data. */
  function decimalsFor(nums, unit, override) {
    var o = toNum(override);
    if (o != null) { return Math.max(0, Math.min(6, Math.round(o))); }
    var allInt = nums.every(function (v) { return v % 1 === 0; });
    if (allInt) { return 0; }
    var max = nums.reduce(function (m, v) { return Math.max(m, Math.abs(v)); }, 0);
    var minNZ = nums.reduce(function (m, v) { return v !== 0 && Math.abs(v) < m ? Math.abs(v) : m; }, Infinity);
    var d = unit === 'percent' ? (max < 1 ? 2 : 1) : (max < 10 ? 2 : max < 100 ? 1 : 0);
    /* smallest non-zero value must not print as 0 */
    if (isFinite(minNZ) && minNZ > 0) { d = Math.max(d, Math.min(6, Math.ceil(-Math.log(minNZ) / Math.LN10))); }
    return d;
  }

  function fmtNum(v, dec) { return v == null ? 'no data' : withCommas(v, dec); }
  function fmtUnit(v, m) {
    if (v == null) { return 'no data'; }
    return withCommas(v, m.decimals) + (m.unit === 'percent' ? '%' : '');
  }

  function monthLabel(t) { var d = new Date(t); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function dayLabel(t) { var d = new Date(t); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear(); }

  function periodText(period) {
    if (!isObj(period)) { return ''; }
    var a = parseDate(period.from), b = parseDate(period.to);
    if (a == null && b == null) { return ''; }
    if (a == null || b == null) { return dayLabel(a == null ? b : a); }
    var da = new Date(a), nextDay = new Date(b + 864e5);
    var monthly = da.getUTCDate() === 1 && nextDay.getUTCDate() === 1;
    var la = monthly ? monthLabel(a) : dayLabel(a);
    var lb = monthly ? monthLabel(b) : dayLabel(b);
    return la === lb ? la : la + ' – ' + lb;
  }

  /* ---------- model: classes, breaks, summary (pure) ---------- */

  function model(data, opts) {
    opts = opts || {};
    data = isObj(data) ? data : {};
    var src = data.values, unit = data.unit;
    if (opts.field === 'rates' && isObj(data.rates)) { src = data.rates.values; unit = data.rates.unit; }
    src = isObj(src) ? src : {};
    unit = normUnit(unit);
    var keysUpper = {};
    Object.keys(src).forEach(function (k) { keysUpper[String(k).toUpperCase()] = src[k]; });

    /* rates built from too few events are null in the file and listed in rates.suppressed (normalize.py) */
    var supList = opts.field === 'rates' && isObj(data.rates) && Array.isArray(data.rates.suppressed) ? data.rates.suppressed : [];
    var supThr = opts.field === 'rates' && isObj(data.rates) ? toNum(data.rates.suppress_below_events) : null;
    var nThr = toNum(data.suppress_below_n), nMap = isObj(data.n) ? data.n : null;
    var tiles = STATES.map(function (s) {
      var v = toNum(keysUpper[s[0]]);
      var sp = supList.indexOf(s[0]) >= 0 || (nThr != null && nMap && toNum(nMap[s[0]]) != null && toNum(nMap[s[0]]) < nThr && v == null);
      return { code: s[0], name: s[1], col: s[2], row: s[3], v: sp || (v != null && v < 0) ? null : v, sup: sp, level: 0, cls: -1 };
    });
    var reported = tiles.filter(function (t) { return t.v != null; });
    var nonzero = reported.filter(function (t) { return t.v !== 0; });
    var nums = reported.map(function (t) { return t.v; });
    var dec = decimalsFor(nums, unit, opts.decimals != null ? opts.decimals : data.decimals);

    /* quantile breaks over non-zero values; equal values never split across classes */
    var sorted = nonzero.map(function (t) { return t.v; }).sort(function (a, b) { return a - b; });
    var distinct = [];
    sorted.forEach(function (v) { if (!distinct.length || distinct[distinct.length - 1] !== v) { distinct.push(v); } });
    var uppers = [];
    if (distinct.length && distinct.length <= 4) {
      uppers = distinct.slice();
    } else if (distinct.length) {
      for (var i = 1; i <= 3; i++) {
        var q = sorted[Math.max(0, Math.ceil(i * sorted.length / 4) - 1)];
        if (!uppers.length || q > uppers[uppers.length - 1]) { uppers.push(q); }
      }
      if (uppers[uppers.length - 1] < sorted[sorted.length - 1]) { uppers.push(sorted[sorted.length - 1]); }
    }
    var classes = uppers.map(function (u) { return { upper: u, min: null, max: null, count: 0, level: 0 }; });
    nonzero.forEach(function (t) {
      for (var c = 0; c < classes.length; c++) {
        if (t.v <= classes[c].upper || c === classes.length - 1) { t.cls = c; break; }
      }
    });
    nonzero.forEach(function (t) {
      var k = classes[t.cls];
      k.count++;
      k.min = k.min == null ? t.v : Math.min(k.min, t.v);
      k.max = k.max == null ? t.v : Math.max(k.max, t.v);
    });
    /* drop empty classes (cannot happen with the rules above, kept as a guard) */
    var remap = [], kept = [];
    classes.forEach(function (k, idx) { if (k.count) { remap[idx] = kept.length; kept.push(k); } });
    classes = kept;
    var n = classes.length;
    /* legend decimals: add precision until neighbouring classes no longer print the same boundary */
    var ldec = dec;
    function collide(d) {
      for (var j = 1; j < classes.length; j++) {
        if (withCommas(classes[j - 1].max, d) === withCommas(classes[j].min, d)) { return true; }
      }
      return false;
    }
    while (ldec < 6 && collide(ldec)) { ldec++; }
    dec = ldec; /* footer, readout and table use the legend's precision so the numbers agree */
    classes.forEach(function (k, idx) {
      k.level = n === 1 ? 4 : Math.round(1 + idx * 3 / (n - 1));
      var a = withCommas(k.min, ldec), b = withCommas(k.max, ldec);
      k.label = a === b ? a : a + '–' + b;
    });
    nonzero.forEach(function (t) { t.cls = remap[t.cls]; t.level = classes[t.cls].level; });

    /* summary */
    var top = [];
    var max = null;
    reported.forEach(function (t) { if (max == null || t.v > max) { max = t.v; } });
    if (max != null && max !== 0) { top = reported.filter(function (t) { return t.v === max; }); }
    var total = nums.reduce(function (s, v) { return s + v; }, 0);
    var med = null;
    if (nums.length) {
      var ns = nums.slice().sort(function (a, b) { return a - b; });
      var mid = Math.floor(ns.length / 2);
      med = ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2;
    }
    var m = {
      id: str(data.id),
      title: (str(data.title) || str(data.id) || 'Map') + (opts.field === 'rates' && isObj(data.rates) ? ', ' + unitLabel(unit).toLowerCase() : ''),
      unit: unit, decimals: dec,
      tiles: tiles, classes: classes, reported: reported.length, zeros: reported.length - nonzero.length,
      nulls: tiles.length - reported.length, max: max, top: top, total: reported.length ? total : null, median: med,
      period: periodText(data.period), source: isObj(data.source) ? data.source : {}, flags: []
    };
    if (isObj(data.period) && data.period.partial === true) { m.flags.push('partial'); }
    var sup = toNum(data.suppress_below_n);
    if (sup != null && isObj(data.n)) {
      var ns = 0;
      STATES.forEach(function (st) { var nv = toNum(data.n[st[0]]); if (nv != null && nv < sup) { ns++; } });
      if (ns) { m.suppressed = ns; }
    }
    var nsup = tiles.filter(function (t) { return t.sup; }).length;
    if (nsup) { m.nulls -= nsup; m.ratesSuppressed = nsup; }
    m.supThr = supThr;
    m.left = leftText(m);
    m.right = rightText(m);
    return m;
  }

  function leftText(m) {
    if (!m.reported) { return 'No data'; }
    if (!m.top.length) { return 'All reported 0'; }
    var codes = m.top.map(function (t) { return t.code; });
    var who = codes.length <= 3 ? codes.join(', ') : codes.length + ' states';
    return 'Highest ' + who + ' ' + fmtUnit(m.max, m);
  }

  function rightText(m) {
    if (!m.reported) { return ''; }
    /* a total only for counts; index, percent and rate layers print the median */
    if (m.unit === 'count') { return 'US total ' + withCommas(m.total, m.decimals); }
    return 'Median ' + fmtUnit(m.median, m) +
      (m.unit === 'per_million' ? ' per million' : '');
  }

  function tileText(t, m) {
    return t.name + ': ' + (t.sup ? 'too few to show' : t.v == null ? 'no data' : fmtUnit(t.v, m) + (m.unit === 'per_million' ? ' per million' : ''));
  }

  /* ---------- patterns ---------- */

  function patternDefs(uid) {
    var p = 'tm-p' + uid + '-';
    return '<pattern id="' + p + '1" width="4" height="4" patternUnits="userSpaceOnUse">' +
        '<rect x="1.5" y="1.5" width="1" height="1" fill="' + INK + '"/></pattern>' +
      '<pattern id="' + p + '2" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
        '<rect x="0" y="0" width="0.75" height="3" fill="' + INK + '"/></pattern>' +
      '<pattern id="' + p + '3" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
        '<rect x="0" y="0" width="0.85" height="3" fill="' + INK + '"/><rect x="0" y="0" width="3" height="0.85" fill="' + INK + '"/></pattern>' +
      '<pattern id="' + p + '4" width="2.5" height="2.5" patternUnits="userSpaceOnUse">' +
        '<rect x="0" y="0" width="2.5" height="2.5" fill="' + INK + '"/><rect x="0.75" y="0.75" width="1" height="1" fill="#fff"/></pattern>';
  }

  function fillFor(level, uid) {
    if (level >= 4) { return INK; }
    if (level >= 1) { return 'url(#tm-p' + uid + '-' + level + ')'; }
    return '#fff';
  }

  function cleanUid(u) { return String(u).replace(/[^A-Za-z0-9_-]/g, ''); }

  /* ---------- render (pure) ---------- */

  function render(data, opts) {
    opts = opts || {};
    var m;
    try { m = opts.model || model(data, opts); } catch (e) { m = model({}, {}); }
    var W = toNum(opts.width);
    if (!(W > 60)) { W = 253; }
    var uid = cleanUid(opts.uid != null ? opts.uid : 'm' + (uidCounter++)) || 'm';
    var pad = 1.5;
    var gap = Math.max(1.5, W * 0.005);
    var tile = (W - 2 * pad - gap * (COLS - 1)) / COLS;
    var H = 2 * pad + ROWS * tile + (ROWS - 1) * gap;
    var fs = Math.max(11, Math.min(13, tile * 0.38));
    var interactive = !!opts.interactive;

    var o = [];
    o.push('<defs>' + patternDefs(uid) + '</defs>');
    var first = true;
    m.tiles.forEach(function (t) {
      var x = pad + t.col * (tile + gap), y = pad + t.row * (tile + gap);
      var box, extra = '';
      if (t.v == null) {
        /* no data and withheld look the same */
        box = '<rect class="tm-box" x="' + f(x + 0.5) + '" y="' + f(y + 0.5) + '" width="' + f(tile - 1) + '" height="' + f(tile - 1) +
          '" fill="#fff" stroke="' + LIGHT + '" stroke-width="0.75" stroke-dasharray="2 1.5"/>';
      } else {
        box = '<rect class="tm-box" x="' + f(x + 0.25) + '" y="' + f(y + 0.25) + '" width="' + f(tile - 0.5) + '" height="' + f(tile - 0.5) +
          '" fill="' + fillFor(t.level, uid) + '" stroke="' + (t.level ? INK : GREY) + '" stroke-width="0.5"/>';
        /* white plate behind the label */
        if (t.level) {
          var pw = fs * 1.45, ph = fs * 1.05;
          extra = '<rect class="tm-plate" x="' + f(x + (tile - pw) / 2) + '" y="' + f(y + (tile - ph) / 2) + '" width="' + f(pw) + '" height="' + f(ph) + '" fill="#fff"/>';
        }
      }
      var label = '<text x="' + f(x + tile / 2) + '" y="' + f(y + tile / 2) + '" dy="0.35em" text-anchor="middle" fill="' +
        (t.v == null ? GREY : INK) + '">' + t.code + '</text>';
      var ring = '<rect class="tm-ring" x="' + f(x - 1.5) + '" y="' + f(y - 1.5) + '" width="' + f(tile + 3) + '" height="' + f(tile + 3) +
        '" fill="none" stroke="' + INK + '" stroke-width="2.5"/>';
      var attrs = ' class="tm-tile tm-l' + t.level + (t.v == null ? ' tm-null' : '') + (opts.selected === t.code ? ' tm-selected' : '') + '" data-st="' + t.code + '"';
      if (interactive) {
        var focusFirst = opts.selected ? opts.selected === t.code : first;
        attrs += ' tabindex="' + (focusFirst ? '0' : '-1') + '" role="button" aria-pressed="' + (opts.selected === t.code ? 'true' : 'false') + '" aria-label="' + esc(tileText(t, m)) + '"';
        first = false;
      }
      o.push('<g' + attrs + '>' + box + extra + label + ring + '</g>');
    });

    var aria = describe(m);
    var head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f(W) + ' ' + f(H) + '" class="fi-chart tm-svg" ' +
      (interactive ? 'role="group"' : 'role="img"') + ' aria-label="' + esc(aria) + '" font-size="' + f(fs) + '">';
    return head + '<g' + (interactive ? '' : ' aria-hidden="true"') + '>' + o.join('') + '</g></svg>';
  }

  function describe(m) {
    var s = m.title + '. Tile map of 50 states and DC' + (m.period ? ', ' + m.period : '') + '. ';
    if (!m.reported) { return s + 'No data.'; }
    s += m.left + '. ' + (m.right ? m.right + '. ' : '');
    return s + 'Arrow keys move between states; Enter selects.';
  }

  /* ---------- legend (pure): one line, "fewer" swatches "more" ---------- */

  function swatch(level, uid) {
    var inner = '<rect x="0.25" y="0.25" width="11.5" height="11.5" fill="' + fillFor(level, uid) + '" stroke="' + INK + '" stroke-width="0.5"/>';
    return '<svg class="tm-sw" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">' +
      (level < 4 ? '<defs>' + patternDefs(uid) + '</defs>' : '') + inner + '</svg>';
  }

  function legendHTML(data, opts) {
    opts = opts || {};
    var m = opts.model || model(data, opts);
    var base = cleanUid(opts.uid != null ? opts.uid : 'g' + (uidCounter++)) || 'g';
    var sw = m.classes.map(function (k, i) { return swatch(k.level, base + 's' + i); }).join('');
    var lab = m.classes.length ? m.classes[0].label + ' to ' + m.classes[m.classes.length - 1].label : '';
    /* the two unshaded tile styles are listed only when the map shows them: white = 0, dashed = no value shown
       (no data, or withheld because too few; both drawn alike) */
    var extra = '';
    var held = (m.ratesSuppressed || 0) + (m.suppressed || 0);
    var dashed = m.tiles.filter(function (t) { return t.v == null; }).length;
    if (m.zeros) {
      extra += '<span class="tm-lg-item"><svg class="tm-sw" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><rect x="0.25" y="0.25" width="11.5" height="11.5" fill="#fff" stroke="' + GREY + '" stroke-width="0.75"/></svg><span>0</span></span>';
    }
    if (dashed) {
      extra += '<span class="tm-lg-item"><svg class="tm-sw" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><rect x="0.5" y="0.5" width="11" height="11" fill="#fff" stroke="' + LIGHT + '" stroke-width="0.9" stroke-dasharray="2 1.5"/></svg><span>' + (held ? 'not shown' : 'no data') + '</span></span>';
    }
    var aria = 'Shading: ' + lab + (m.zeros ? '; white: 0' : '') + (dashed ? '; dashed: ' + (held ? 'not shown (no data or too few)' : 'no data') : '');
    return '<p class="tm-legend" aria-label="' + esc(aria) + '">' + (m.classes.length ? '<span>fewer</span>' + sw + '<span>more</span>' : '') + extra + '</p>';
  }

  /* ---------- DOM card (browser only) ---------- */

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    return e;
  }

  /* one fact under the map: the US total for counts, else the highest state */
  function fact(m) {
    if (!m.reported) { return 'No data'; }
    if (m.unit === 'count' && m.total != null) { return 'US total ' + withCommas(m.total, m.decimals); }
    if (!m.top.length) { return 'All 0'; }
    return 'Highest: ' + (m.top.length <= 2 ? m.top.map(function (t) { return t.name; }).join(', ') : m.top.length + ' states') + ' ' + fmtUnit(m.max, m) + (m.unit === 'per_million' ? ' per million' : '');
  }

  /* opts: width, uid, field, heading (omit with noHead), selected, onSelect(code|null) */
  function card(data, opts) {
    opts = opts || {};
    var m = model(data, opts);
    var uid = cleanUid(opts.uid != null ? opts.uid : 'k' + (uidCounter++)) || 'k';
    var art = el('article', 'card tm-card');
    if (/^[A-Za-z0-9_-]+$/.test(m.id)) { art.id = 'card-' + m.id + (opts.field === 'rates' ? '-rates' : ''); }
    if (!opts.noHead) { art.appendChild(el(/^h[2-6]$/.test(opts.heading || '') ? opts.heading : 'h3', 'card-h', m.title)); }
    var chartEl = el('div', 'chart tm-chart');
    chartEl.innerHTML = render(data, { model: m, width: opts.width || 253, uid: uid, interactive: true, selected: opts.selected || null });
    art.appendChild(chartEl);
    var lg = el('div', 'tm-legend-wrap');
    lg.innerHTML = legendHTML(data, { model: m, uid: uid + 'l' });
    art.appendChild(lg);
    var foot = el('p', 'card-foot tm-foot');
    var fv = el('span', 'fv', fact(m));
    foot.appendChild(fv);
    art.appendChild(foot);
    art.appendChild(srTable(m));
    art._tm = attach(chartEl.querySelector('svg'), m, opts.onSelect || null);
    art._model = m;
    return art;
  }

  function srTable(m) {
    var wrap = el('div', 'tm-sr');
    var tbl = el('table');
    tbl.appendChild(el('caption', null, m.title + (m.period ? ', ' + m.period : '') + ' (' + unitLabel(m.unit).toLowerCase() + ')'));
    var thead = el('thead'), tr = el('tr');
    ['State', 'Value'].forEach(function (x) { var th = el('th', null, x); th.setAttribute('scope', 'col'); tr.appendChild(th); });
    thead.appendChild(tr); tbl.appendChild(thead);
    var tb = el('tbody');
    m.tiles.slice().sort(function (a, b) { return a.name < b.name ? -1 : 1; }).forEach(function (t) {
      var r = el('tr');
      var th = el('th', null, t.name); th.setAttribute('scope', 'row');
      r.appendChild(th);
      r.appendChild(el('td', null, t.v == null ? '–' : fmtUnit(t.v, m)));
      tb.appendChild(r);
    });
    tbl.appendChild(tb);
    wrap.appendChild(tbl);
    return wrap;
  }

  /* selection: click, tap, Enter or Space selects a tile (never navigates); the map is one tab stop with
     spatial arrow keys (roving tabindex); Escape clears the selection. */
  function attach(svg, m, onSelect) {
    if (!svg) { return null; }
    var byCode = {};
    m.tiles.forEach(function (t) { byCode[t.code] = t; });
    var nodes = svg.querySelectorAll('.tm-tile');
    var nodeOf = {};
    Array.prototype.forEach.call(nodes, function (n) { nodeOf[n.getAttribute('data-st')] = n; });
    function tileOf(target) {
      while (target && target !== svg) {
        if (target.getAttribute && target.getAttribute('data-st')) { return target; }
        target = target.parentNode;
      }
      return null;
    }
    function mark(code) {
      Array.prototype.forEach.call(nodes, function (x) {
        var on = x.getAttribute('data-st') === code;
        x.classList.toggle('tm-selected', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    function select(code, quiet) {
      mark(code);
      if (code && nodeOf[code]) { rove(nodeOf[code], false); }
      if (onSelect && !quiet) { onSelect(code); }
    }
    function rove(n, focus) {
      Array.prototype.forEach.call(nodes, function (x) { x.setAttribute('tabindex', x === n ? '0' : '-1'); });
      if (focus && typeof n.focus === 'function') { n.focus(); }
    }
    function nextIn(code, dir) {
      var c = byCode[code], best = null, bd = Infinity;
      m.tiles.forEach(function (t) {
        var dc = t.col - c.col, dr = t.row - c.row, d;
        if (dir === 'right' && dc > 0) { d = dc + Math.abs(dr) * 20; }
        else if (dir === 'left' && dc < 0) { d = -dc + Math.abs(dr) * 20; }
        else if (dir === 'down' && dr > 0) { d = dr * 20 + Math.abs(dc); }
        else if (dir === 'up' && dr < 0) { d = -dr * 20 + Math.abs(dc); }
        else { return; }
        if (d < bd) { bd = d; best = t; }
      });
      return best;
    }
    svg.addEventListener('click', function (ev) { var n = tileOf(ev.target); if (n) { select(n.getAttribute('data-st')); } });
    svg.addEventListener('keydown', function (ev) {
      var n = tileOf(ev.target);
      if (!n) { return; }
      var map = { ArrowRight: 'right', ArrowLeft: 'left', ArrowUp: 'up', ArrowDown: 'down' };
      var target = null;
      if (map[ev.key]) {
        var t = nextIn(n.getAttribute('data-st'), map[ev.key]);
        target = t ? nodeOf[t.code] : null;
      } else if (ev.key === 'Home') { target = nodes[0]; }
      else if (ev.key === 'End') { target = nodes[nodes.length - 1]; }
      else if (ev.key === 'Escape') { ev.preventDefault(); select(null); return; }
      else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(n.getAttribute('data-st')); return; }
      else { return; }
      ev.preventDefault();
      if (target) { rove(target, true); }
    });
    return { select: select, tileText: function (code) { return byCode[code] ? tileText(byCode[code], m) : ''; } };
  }

  function mount(container, url, opts) {
    opts = opts || {};
    if (!container || typeof fetch !== 'function') { return Promise.resolve(null); }
    var safe = typeof url === 'string' && url && !/^[a-z]+:|^\/\/|\\/i.test(url) ? url : null;
    function failed() {
      container.textContent = '';
      var art = el('article', 'card tm-card');
      art.appendChild(el(/^h[2-6]$/.test(opts.heading || '') ? opts.heading : 'h3', 'card-h', opts.title || 'Map'));
      art.appendChild(el('p', 'tm-missing grey', 'No data available'));
      container.appendChild(art);
      return null;
    }
    if (!safe) { return Promise.resolve(failed()); }
    return fetch(safe, { cache: 'no-cache', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!isObj(d)) { return failed(); }
        var art = card(d, opts);
        container.textContent = '';
        container.appendChild(art);
        return art;
      })
      .catch(function () { return failed(); });
  }

  return {
    render: render,
    legendHTML: legendHTML,
    model: model,
    card: card,
    mount: mount,
    STATES: STATES,
    NAME: NAME,
    fmtUnit: fmtUnit,
    periodText: periodText
  };
});
