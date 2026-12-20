/* Friction Index: single-file page. series.html?id=<registry series or extras id>[&asof=YYYY-MM-DD]
   Default view: title, one-line subtitle (on a phone only in Details), the chart, the value line, range buttons, four readouts, the source line,
   copy/download buttons and "Next in <stage>". Everything else sits in one closed "Details" disclosure.
   Every readout is computed from the file, data/qa.json, data/vintages and data/manifest.json. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store, state = FI.state;
  FI.hashExtra = ['view', 'smooth'];
  var id = null, meta = null, raw = null, doc = null, chartView = null, asof = null, asofInfo = null;
  var VISIBLE = ['latest', 'yoy', 'chatgpt', 'high'];

  function param(k) {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search);
    try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }

  /* ---------- computed statistics (exported for tests via window.FISeriesStats) ---------- */
  function stats(s, chatgpt) {
    var pts = FI.cleanOf(s);
    var fmt = s.format || {};
    var cad = s.cadence;
    var nn = pts.filter(function (p) { return p.v != null; });
    var comp = nn.filter(function (p) { return !p.partial; });
    var out = { n: nn.length, first: nn.length ? nn[0] : null, rows: [] };
    var latest = C.latestPoint(nn);
    out.latest = latest;
    function row(k, label, text) { if (text) { out.rows.push({ k: k, label: label, text: text }); } }
    if (!latest) { return out; }
    var isPct = fmt.kind === 'percent';
    function rel(a, b) { return !isPct && !FI.isIndex(s) && a > 0 && b > 0 ? ' (' + signed((a / b - 1) * 100, 1) + '%)' : ''; }
    function se(a, b) { return C.withinError(a, b) ? ' · no clear change' : ''; }
    row('latest', latest.partial ? 'Latest (incomplete)' : 'Latest', FI.valueText(s, latest) + ' · ' + C.periodLabel(latest.t, cad) +
      (latest.se != null ? ' (±' + C.fmtValue(1.96 * latest.se, fmt) + ', 95%)' : ''));
    /* the one change phrase (FI.changeOf, the same rule as the cards); the raw step from the previous period in Details */
    var ch = FI.changeOf(s, pts, latest);
    out.change = ch;
    if (ch.full) { row('yoy', latest.low != null ? 'Uncertainty' : 'Change', ch.full); }
    var prev = C.prevPoint(pts, latest);
    if (prev) { row('prev', 'Previous period', FI.valueText(s, prev) + ' · ' + C.periodLabel(prev.t, cad) + se(latest, prev)); }
    var seg = comp.filter(function (p) { return p.seg === latest.seg; });
    var segStart = seg.length ? seg[0] : null;
    var hasBreaks = nn.some(function (p) { return p.brk; });
    out.segment = { n: seg.length, start: segStart, breaks: hasBreaks };
    if (chatgpt != null) {
      var base = null;
      for (var i = comp.length - 1; i >= 0; i--) { if ((C.periodEnd(comp[i].t, cad) || comp[i].t + FI.DAY) <= chatgpt) { base = comp[i]; break; } }
      if (base && base !== latest && base.seg === latest.seg) {
        var ratio = !isPct && !FI.isIndex(s) && base.v > 0 && latest.v > 0 ? ' (×' + fix(latest.v / base.v, latest.v / base.v >= 10 ? 0 : 1) + ')' : '';
        /* k of n: "from 0 of 12 in Nov 2022 to 9 of 12" (no percentage points) */
        row('chatgpt', 'Since ChatGPT', s._ofN != null ? 'from ' + FI.valueText(s, base) + ' in ' + C.periodLabel(base.t, cad) + ' to ' + FI.valueText(s, latest) :
          C.diffText(latest.v, base.v, fmt) + ratio + ' from ' + FI.valueText(s, base) + ' · ' + C.periodLabel(base.t, cad));
      }
    }
    if (seg.length) {
      var hi = seg[0], lo = seg[0];
      seg.forEach(function (p) { if (p.v > hi.v) { hi = p; } if (p.v < lo.v) { lo = p; } });
      var since = hasBreaks && segStart ? ' since ' + C.periodLabel(segStart.t, cad) : '';
      /* a high or low among one or two points says nothing */
      if (seg.length >= 3) {
        row('high', hasBreaks ? 'High' + since : latest.low != null ? 'Highest estimate' : 'All-time high', FI.valueText(s, hi) + ' · ' + C.periodLabel(hi.t, cad));
        row('low', hasBreaks ? 'Low' + since : latest.low != null ? 'Lowest estimate' : 'All-time low', FI.valueText(s, lo) + ' · ' + C.periodLabel(lo.t, cad));
      }
      out.high = hi; out.low = lo;
    }
    if (seg.length >= 24) {
      var a = mean(seg.slice(-12)), b = mean(seg.slice(-24, -12));
      /* k of n: the means as counts of n, one decimal ("7.0 of 12 vs 1.8 of 12") */
      row('avg12', 'Mean of last 12 vs 12 before', s._ofN != null ? C.ofNText(a, s, 1) + ' vs ' + C.ofNText(b, s, 1) :
        C.fmtValue(a, fmt) + ' vs ' + C.fmtValue(b, fmt) + ' (' + C.diffText(a, b, fmt) + rel(a, b) + ')');
    }
    row('n', 'Points', String(nn.length) + (comp.length !== nn.length ? ' (' + (nn.length - comp.length) + ' incomplete)' : ''));
    row('first', 'First point', C.periodLabel(nn[0].t, cad));
    return out;
  }
  function mean(a) { return a.reduce(function (m, p) { return m + p.v; }, 0) / a.length; }
  function fix(x, d) { return (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
  function signed(x, d) { var s = fix(Math.abs(x), d); return (x > 0 && +s !== 0 ? '+' : x < 0 && +s !== 0 ? '−' : '') + s; }
  window.FISeriesStats = stats;

  function isSeriesLike(m) { return m && (m.kind === 'series' || m.kind === 'intl_series'); }
  function mode() { return state.view === 'count' || state.view === 'share' ? state.view : null; }
  function shown() { return FI.display(id, doc, mode()); }

  /* ---------- the chart ---------- */
  function chartHeight(w) {
    /* a phone: square, so the first screen is the title, the chart and its value line */
    if (w < 480) { return Math.round(w); }
    var vh = window.innerHeight || 800;
    return Math.round(Math.max(190, Math.min(w * 0.56, vh * 0.55, 600)));
  }

  function smoothOn() { return state.smooth !== 'off'; }
  function drawMain() {
    var box = $('#main-chart');
    var s = shown();
    var fv = $('#m-fv'), fd = $('#m-fd'), rl = $('#m-rel');
    var hl = FI.headline(s);
    /* a phone does not show the subtitle: a share's value says what it is of ("27.9% of transcripts") */
    var of = FI.ofWhat(id, s);
    function defaults() { FI.valueInto(fv, hl.value, of); fd.textContent = hl.delta || ''; fd.title = hl.deltaTitle || ''; rl.textContent = ''; }
    var keyEl = $('#m-key');
    keyEl.textContent = ''; keyEl.hidden = true;
    $('#plot-notes').hidden = true;
    /* surveys with a few waves: the full answer split, one bar per wave */
    var sv = C.surveyModel(s);
    if (sv) {
      box.classList.add('chart-survey');
      box.style.height = '';
      box.textContent = '';
      var res = C.surveyBars(sv, { width: Math.min(720, box.clientWidth || 600), uid: 'main', ariaLabel: FI.str(s.title) });
      box.insertAdjacentHTML('beforeend', res.svg);
      if (sv.exclusive && sv.answers.length > 1) {
        var newest = sv.waves[sv.waves.length - 1];
        var rounding = sv.waves.some(function (w) {
          var sum = w.vals.reduce(function (a, v) { return a + (v || 0); }, 0);
          return Math.abs(sum - 100) > 0.005 && Math.abs(sum - 100) <= 1.5;
        });
        var label = C.cmpLabel(newest.t, s.cadence === 'irregular' ? 'monthly' : s.cadence);
        var explanation = 'Shares for ' + label + '.' + (rounding ? ' Rounded shares may not add to 100%.' : '');
        box.appendChild(h('p', { class: 'sv-note', title: explanation, 'aria-label': explanation,
          text: label + (rounding ? ' · rounded' : '') }));
        res.key.forEach(function (item, i) {
          if (newest.vals[i] != null) { item.label += ' · ' + C.fmtValue(newest.vals[i], sv.fmt); }
        });
      }
      box.appendChild(FI.surveyKey(res.key));
      chartView = null;
      defaults();
      return;
    }
    box.classList.remove('chart-survey');
    var narrow = box.clientWidth < 560;
    box.style.height = chartHeight(box.clientWidth) + 'px';
    var sm = C.smoothInfo(s);
    var tb = $('#t-smooth');
    tb.hidden = !sm.on;
    tb.setAttribute('aria-pressed', smoothOn() ? 'true' : 'false');
    var rv = FI.drawInto(box, s, { large: true, lineKey: narrow, smooth: smoothOn() ? undefined : false });
    if (!rv || !rv.svg) { return; }
    FI.plotNotes($('#plot-notes'), rv.meta, s.cadence);
    /* second lines: labelled at the line ends when wide, in a key under the chart when narrow */
    if (narrow && s._lines && s._lines.length) { var k = FI.linesKey(s); if (k) { keyEl.appendChild(k); keyEl.hidden = false; } }
    defaults();
    chartView = {
      key: 'main', svg: rv.svg, meta: rv.meta, series: s,
      onRead: function (p) {
        if (!p) { defaults(); highlight(null); return; }
        var r = FI.pointReadout(s, p);
        FI.valueInto(fv, r.value, of); fd.textContent = r.delta; fd.title = r.deltaTitle || '';
        var nr = state.rel ? FI.nearestRelease(p.t, Math.max(C.periodLen(s.cadence) || 0, 20 * FI.DAY)) : null;
        rl.textContent = nr ? nr.label : '';
        highlight(nr ? nr.t : null);
        FI.announce(r.value + (r.delta ? ', ' + r.delta : '') + (nr ? ', release ' + nr.label : ''));
      }
    };
    FI.register(chartView);
    renderReleases(rv.meta.releases || []);
  }

  /* ---------- after major releases: one square per release, filled when the move was higher than usual ----------
     From data/analysis/release_windows.json (cells of the series whose card is this page) and the tally file's
     widest band (outside_95): filled = percentile at or above the band's upper edge; the count and the number
     expected by chance are the tally's k_high, n_cells and expected_high for that series. */
  function releaseStrip() {
    var el = $('#rel-strip');
    var it = store.items.filter(function (x) { return x.kind === 'windows'; })[0];
    if (!it || !el) { return; }
    Promise.all([FI.loadJSON(FI.ROOT + it.file), FI.loadJSON(FI.ROOT + 'data/analysis/release_window_tally.json')]).then(function (res) {
      var d = res[0], tl = res[1];
      if (!FI.isObj(d) || !FI.isObj(tl) || !FI.isObj(tl.bands)) { return; }
      var sdef = (Array.isArray(d.series) ? d.series : []).filter(function (x) { return FI.isObj(x) && x.card === id; })[0];
      if (!sdef) { return; }
      var band = Object.keys(tl.bands).map(function (k) { return tl.bands[k]; })
        .filter(function (b) { return FI.isObj(b) && C.toNum(b.upper) != null && FI.isObj(b.by_series) && FI.isObj(b.by_series[sdef.id]); })
        .sort(function (a, b) { return C.toNum(b.upper) - C.toNum(a.upper); })[0];
      if (!band) { return; }
      var t = band.by_series[sdef.id];
      var dates = {};
      (Array.isArray(d.releases) ? d.releases : []).forEach(function (r) { if (FI.isObj(r)) { dates[FI.str(r.label)] = C.parseDate(FI.str(r.date)); } });
      var cells = (Array.isArray(d.cells) ? d.cells : []).filter(function (c) { return FI.isObj(c) && c.series === sdef.id && C.toNum(c.percentile) != null; })
        .sort(function (a, b) { return (dates[a.release] || 0) - (dates[b.release] || 0); });
      if (!cells.length) { return; }
      var up = C.toNum(band.upper);
      var exp = C.toNum(t.expected_high);
      el.textContent = '';
      var row = h('span', { class: 'rs-row', role: 'img', 'aria-label': 'After ' + cells.length + ' major model releases: higher than usual after ' + t.k_high + '.' });
      cells.forEach(function (c) {
        var hi = C.toNum(c.percentile) >= up;
        row.appendChild(h('span', { class: 'rs-sq' + (hi ? ' on' : ''), title: c.release + (dates[c.release] != null ? ', ' + C.dateLabel(dates[c.release]) : '') + (hi ? ': higher than usual' : '') }));
      });
      el.appendChild(h('p', { class: 'rs-text' }, [
        document.createTextNode('After major releases: '),
        h('b', { text: 'higher than usual ' + t.k_high + ' of ' + t.n_cells }),
        document.createTextNode(exp != null ? ' · by chance about ' + (exp < 10 ? exp.toFixed(1) : Math.round(exp)) : '')
      ]));
      el.appendChild(row);
      el.hidden = false;
    });
  }

  function highlight(t) {
    FI.$$('#main-chart .fi-rel').forEach(function (g) { g.classList.toggle('on', t != null && +g.getAttribute('data-t') === t); });
    FI.$$('#rel-list button').forEach(function (b) { b.setAttribute('aria-pressed', t != null && +b.getAttribute('data-t') === t ? 'true' : 'false'); });
  }

  function renderReleases(list) {
    var wrap = $('#rel-block');
    wrap.hidden = !state.rel;
    if (!state.rel) { return; }
    var ul = $('#rel-list');
    ul.textContent = '';
    $('#rel-count').textContent = String(list.length);
    list.forEach(function (r) {
      var b = h('button', { type: 'button', class: 'keep-cross', 'data-t': String(r.t), 'aria-pressed': 'false', text: r.label });
      b.addEventListener('click', function () { if (chartView) { FI.setCross(r.t, chartView, true); } });
      ul.appendChild(h('li', null, [b]));
    });
  }

  /* ---------- readouts: four visible rows, the rest in Details ---------- */
  function renderReadout() {
    var s = shown();
    var chain = doc.chain !== false && (!meta || meta.chain !== false);
    var st = stats(s, chain ? store.chatgpt : null);
    var top = $('#readout'), more = $('#readout-more');
    top.textContent = ''; more.textContent = '';
    /* Latest and Change repeat the value line under the chart: on a phone they are not shown twice (.echo) */
    var ECHO = { latest: 1, yoy: 1 };
    function add(dl, k, label, text, title) {
      if (!text) { return; }
      var cls = dl === top && ECHO[k] ? 'echo' : null;
      dl.appendChild(h('dt', { text: label, class: cls }));
      dl.appendChild(h('dd', { 'data-k': k, text: text, title: title || null, class: cls }));
    }
    st.rows.forEach(function (r) { add(VISIBLE.indexOf(r.k) >= 0 ? top : more, r.k, r.label, r.text); });
    if (!st.rows.length) { top.appendChild(h('dd', { text: '–' })); }
    /* survey files: every response share the file carries at the latest point */
    if (doc.measure_kind === 'survey_share' && st.latest) {
      var lp = st.latest.raw || {};
      add(more, 'resp-v', 'Response share', C.fmtValue(st.latest.v, s.format) + ' · ' + C.answerLabel(doc));
      (s._lines || []).forEach(function (l) { if (C.toNum(lp[l.key]) != null) { add(more, 'resp-' + l.key, 'Response share', C.fmtValue(lp[l.key], s.format) + ' · ' + l.label); } });
      if (C.toNum(lp.n) != null) { add(more, 'latest-n', 'Respondents (latest)', C.fmtValue(lp.n, { kind: 'number', decimals: 0 }) + ' · ' + C.periodLabel(st.latest.t, s.cadence)); }
    }
    (doc.measure_kind === 'survey_share' ? [] : (s._lines || [])).forEach(function (l) {
      /* the latest complete period, as for the main line; an incomplete one only when there is nothing else, and marked */
      var last = null, open = null;
      l.pts.forEach(function (q) { if (q.v != null) { if (q.partial) { open = q; } else { last = q; } } });
      var lq = last || open;
      if (lq) { add(more, 'line-' + l.key, FI.shortLabel(l.label), C.fmtValue(lq.v, s.format) + ' · ' + C.periodLabel(lq.t, s.cadence) + (lq.partial ? ' (incomplete)' : ''), l.label); }
    });
    if (s._share) { add(more, 'view', 'Drawn as', 'share: 100 × value ÷ ' + (FI.str(doc.denominator) || 'the total')); }
    else if (FI.str(doc.denominator)) { add(more, 'denominator', doc.n_role === 'context' ? 'Also shown' : 'Out of', FI.str(doc.denominator)); }
    if (FI.str(doc.data_through)) { add(more, 'data_through', 'Data through', C.dateLabel(C.parseDate(doc.data_through))); }
    var ai = FI.aiShareText(doc);
    if (ai && !chain) { add(more, 'ai_named_share', 'Records naming AI', ai.text.replace(/^records naming AI: /, ''), ai.title); }
    if (s._suppressed) { add(more, 'withheld', 'Too few to show', s._suppressed + ' periods'); }
    if (s._incomplete) { add(more, 'incomplete', 'Incomplete, not drawn', s._incomplete + (s._incomplete === 1 ? ' period' : ' periods')); }
    /* breaks in the series (a change of definition, wording or source): the month, then what the new part is */
    var bl = $('#breaks');
    bl.textContent = '';
    var labels = C.breakList(s);
    C.cleanPoints(s).filter(function (p) { return p.brk; }).forEach(function (p, i, arr) {
      var prevT = i ? arr[i - 1].t : -Infinity;
      var lab = labels.filter(function (b) { return b.t <= p.t && b.t > prevT && b.label; }).map(function (b) { return b.label; })[0];
      var said = plainLabel(lab || p.segment);
      /* a break the file does not describe still says what a break means */
      bl.appendChild(h('li', { text: 'From ' + C.periodLabel(p.t, s.cadence) + ': ' + (said || 'not comparable with earlier periods') }));
    });
    $('#breaks-block').hidden = !bl.children.length;
  }

  /* a break or section label as shown: an internal name (one lowercase token such as "seed", "live" or
     "claude_ai") is left out; an open year range "2025-" reads "2025 onward" */
  function plainLabel(t) {
    t = FI.str(t).trim();
    if (!t || /^[a-z0-9]+(?:[_.-][a-z0-9]+)*$/.test(t)) { return ''; }
    return t.replace(/\b(\d{4})\s*[-–]\s*(?=\)|$)/g, '$1 onward').replace(/\b(\d{4})\s*-\s*(\d{4})\b/g, '$1–$2');
  }
  window.FIPlainLabel = plainLabel;

  function sourceRows(dl, d) {
    var src = FI.isObj(d.source) ? d.source : {};
    function row(k, v, full) {
      if (v == null || v === '') { return; }
      dl.appendChild(h('dt', { text: k }));
      /* a shortened value keeps its full text (a required notice, for one) as the tooltip */
      dl.appendChild(h('dd', { 'data-k': k.toLowerCase(), title: full && full !== v ? full : null }, [typeof v === 'string' ? document.createTextNode(v) : v]));
    }
    row('Source', FI.safeUrl(src.url) ? FI.extLink(src.url, FI.str(src.name) || FI.hostOf(src.url)) : FI.str(src.name));
    row('Attribution', FI.str(src.attribution));
    row('License', FI.shortLicence(src.license), FI.str(src.license));
    var rt = C.parseDate(FI.str(src.retrieved));
    row('Retrieved', rt != null ? C.dateLabel(rt) : '');
  }

  function updatedOf(d) {
    if (d.history_date) { return C.parseDate(d.history_date); }
    var cc = FI.checkedChanged(id);
    if (cc && cc.changed != null) { return cc.changed; }
    return C.parseDate(FI.str(d.updated));
  }
  function sourceLine(d) {
    var el = $('#source-line');
    el.textContent = '';
    var src = FI.isObj(d.source) ? d.source : {};
    var name = FI.shortSource(src.name);
    var up = updatedOf(d);
    if (name || FI.safeUrl(src.url)) {
      el.appendChild(document.createTextNode('Source: '));
      el.appendChild(FI.safeUrl(src.url) ? FI.extLink(src.url, name || FI.hostOf(src.url)) : document.createTextNode(name));
      if (up != null) { el.appendChild(document.createTextNode(' · ')); }
    }
    if (up != null) { el.appendChild(document.createTextNode('Updated ' + C.dateLabel(up))); }
    if (d.id === 'intl_sg_business_ai_use') {
      el.append(' · ', FI.extLink('https://data.gov.sg/open-data-licence', 'Singapore Open Data Licence'));
    }
    if (!d.history_date) { FI.reviewLinks(el, meta.file); }
  }

  /* ---------- cite, share, export ---------- */
  function baseUrl() { return location.href.replace(/[?#].*$/, ''); }
  function latestVintage() { var cc = FI.checkedChanged(id); return cc && cc.changed != null && FI.vintageYears(id).length ? C.isoDate(cc.changed) : null; }
  function asofLink() {
    var v = asofInfo && asofInfo.vintage ? asofInfo.vintage : latestVintage();
    return v ? baseUrl() + '?id=' + encodeURIComponent(id) + '&asof=' + v + FI.hashString(FI.hashExtra) : null;
  }
  function citation(d) {
    var src = FI.isObj(d.source) ? d.source : {};
    var site = store.site || {};
    var link = (asofInfo && asofInfo.vintage && asofLink()) || (baseUrl() + '?id=' + encodeURIComponent(id) +
      window.FIIntl.countryQuery(d) + window.FIGeography.query(d));
    var parts = [FI.str(d.title) || id + '.'];
    parts[0] = parts[0].replace(/\.?$/, '.');
    parts.push('Friction Index' + (FI.str(site.maintainer) ? ' (maintainer ' + site.maintainer + ')' : '') + ', series ' + id + '.');
    if (FI.str(src.attribution) || FI.str(src.name)) { parts.push('Data: ' + (FI.str(src.attribution) || FI.str(src.name)).replace(/\.?$/, '.')); }
    if (FI.str(src.license)) { parts.push('License: ' + FI.str(src.license).replace(/\.?$/, '.')); }
    if (FI.str(src.retrieved)) { parts.push('Retrieved ' + src.retrieved + '.'); }
    if (asofInfo && asofInfo.vintage) { parts.push('Saved observations on ' + asofInfo.vintage + ' with present-day labels and source credit.'); }
    var pin = FI.receipt(d.history_file || meta.file, d);
    if (pin.archived_file) { parts.push('Original file ' + pin.archived_file); }
    if (pin.original_file_sha256) { parts.push('Original file SHA-256 ' + pin.original_file_sha256 + '.'); }
    parts.push(link);
    return parts.join(' ');
  }
  function exportLines() {
    var s = shown();
    if (!FI.isObj(s)) { return []; }
    var out = ['Axis: ' + FI.popLine(meta || {}, s)];
    var ls = Array.isArray(s._lines) ? s._lines : [];
    if (ls.length) { out.push('Additional series · ' + ls.map(function (l) { return FI.str(l.label); }).join(' · ')); }
    var notes = $('#plot-notes');
    if (notes && !notes.hidden) {
      var labels = Array.from(notes.children).map(function (n) { return n.textContent; });
      out.unshift(labels.join(' · '));
    }
    return out;
  }
  function creditLines(d) {
    var src = FI.isObj(d.source) ? d.source : {};
    return [
      'Source: ' + (FI.str(src.attribution) || FI.str(src.name)) + (FI.str(src.license) ? ' · License: ' + FI.str(src.license) : ''),
      (d.history_date ? 'Saved values ' + d.history_date : 'Retrieved ' + FI.str(src.retrieved)) + ' · Friction Index · ' +
        (asofLink() || baseUrl() + '?id=' + id + window.FIIntl.countryQuery(d) + window.FIGeography.query(d))
    ];
  }
  function copyText(text, what) {
    var done = $('#act-done');
    function ok() { done.textContent = what + ' copied'; setTimeout(function () { done.textContent = ''; }, 2000); }
    function fallback() {
      var ta = h('textarea', { class: 'sr-only', 'aria-hidden': 'true' });
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { done.textContent = text; }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(ok, fallback); } else { fallback(); }
  }

  function renderShare(d, svgOf) {
    $('#citation').textContent = citation(d);
    if (d.breakdown || d.study) {
      document.addEventListener('geography-change', function () { $('#citation').textContent = citation(d); });
    }
    var perm = function () {
      var focus = window.FIIntl.countryQuery(d);
      if (d.history_date) { return asofLink(); }
      return baseUrl() + '?id=' + encodeURIComponent(id) + focus + window.FIGeography.query(d) + FI.hashString(FI.hashExtra);
    };
    var emb = function () {
      var u = baseUrl().replace(/series\.html$/, 'embed.html') + '?id=' + encodeURIComponent(id) +
        window.FIIntl.countryQuery(d) + window.FIGeography.query(d) + (asofInfo && asofInfo.vintage ? '&asof=' + asofInfo.vintage : '') + FI.hashString(FI.hashExtra);
      return '<iframe src="' + u + '" width="100%" height="380" title="' + C.esc(FI.str(d.title) || id) + '" loading="lazy" style="border:0"></iframe>';
    };
    $('#act-link').onclick = function () { copyText(perm(), 'Link'); };
    $('#act-embed').onclick = function () { copyText(emb(), 'Embed code'); };
    $('#act-cite').onclick = function () { copyText(citation(d), 'Citation'); };
    var info = function () {
      var series = isSeriesLike(meta) && !window.FIGeography.single(d);
      var multi = $('#intl-host .chart[data-reading]');
      return { title: FI.str(d.title) || id, subtitle: FI.str(d.subtitle),
        reading: series ? FI.headline(shown()).value : (multi ? multi.getAttribute('data-reading') : ''),
        lines: series ? exportLines() : [], credit: creditLines(d) };
    };
    var stamp = asofInfo && asofInfo.vintage ? '-asof-' + asofInfo.vintage : '';
    var png = $('#dl-png');
    png.onclick = function () { var el = svgOf(); if (el && window.FIExport) { window.FIExport.png(el, info(), id + stamp + '.png').catch(function () { FI.fail('PNG export failed in this browser.'); }); } };
    var head = function () { return FI.exportMeta(id, d, { citation: citation(d), as_of: asofInfo && asofInfo.vintage ? asofInfo.vintage : '' }); };
    $('#dl-csv').hidden = !FI.tabular(d);
    $('#dl-csv').onclick = function () {
      var content = FI.csvOf(d, head());
      if (!content) { FI.fail('No table available. Use the JSON download for this file.'); return; }
      FI.download(id + stamp + '.csv', content, 'text/csv');
    };
    /* Details: JSON, SVG, earlier versions, compare, all checks */
    var ml = $('#more-links');
    ml.textContent = '';
    var links = [];
    var js = h('button', { type: 'button', class: 'btn', text: 'JSON' });
    js.onclick = function () { FI.download(id + stamp + '.json', FI.jsonOf(d, head()), 'application/json'); };
    links.push(js);
    if (id === 'intl_openai_work_messages' && typeof d.source_snapshot === 'string') {
      var messages = h('button', { type: 'button', class: 'btn', id: 'signals-source', text: 'Original country table (CSV)' });
      messages.onclick = function () { FI.download('signals-work-messages-' + d.source.retrieved + '.csv',
        d.source_snapshot, 'text/csv'); };
      links.push(messages, FI.extLink('https://cdn.openai.com/signals/data-dictionary.pdf', 'Data dictionary (PDF)'));
    }
    if (id === 'intl_sg_business_ai_use' && typeof d.source_snapshot === 'string') {
      var original = h('button', { type: 'button', class: 'btn', id: 'sg-source', text: 'Original AI row (JSON)' });
      original.onclick = function () { FI.download('singapore-enterprises-' + d.source.retrieved + '.json',
        d.source_snapshot, 'application/json'); };
      links.push(original, FI.extLink('https://tablebuilder.singstat.gov.sg/api/table/tabledata/M651551', 'Check SingStat table'));
    }
    if (id === 'intl_br_firm_ai_use' && FI.isObj(d.source_snapshot)) {
      var files = $('#survey-files');
      files.replaceChildren();
      Object.keys(d.source_snapshot).sort().reverse().forEach(function (year) {
        var source = d.source_snapshot[year].files;
        files.appendChild(h('li', null, [year + ' · ', FI.extLink(source.table.url, 'Tables (ZIP)'), ' · ',
          FI.extLink(source.form.url, 'Questionnaire (ODT)'), ' · ', FI.extLink(source.method.url, 'Method (ODT)')]));
      });
      $('#survey-sources').hidden = false;
    }
    if (window.FIIntl.occupation(id) && d.source_snapshot) {
      var extract = h('button', { type: 'button', class: 'btn', id: 'ilo-source', text: 'ILOSTAT rows and flags (CSV)' });
      extract.onclick = function () {
        FI.download('ilostat-occupations-' + d.source.retrieved + '.csv', d.source_snapshot.csv, 'text/csv');
      };
      links.push(extract, FI.extLink('https://rplumber.ilo.org/files/website/bulk/dic.html', 'Code lists'));
    }
    if (id === 'intl_itu_internet_use' && typeof d.source_snapshot === 'string') {
      var inputs = h('button', { type: 'button', class: 'btn', id: 'internet-source', text: 'World Bank inputs (ZIP)' });
      inputs.onclick = function () {
        var bytes = Uint8Array.from(atob(d.source_snapshot), function (c) { return c.charCodeAt(0); });
        FI.download('wdi-internet-' + d.source.retrieved + '.zip', bytes, 'application/zip');
      };
      links.push(inputs);
    }
    if (id === 'intl_github_ai_pushers' || id === 'intl_github_llm_pushers') {
      var ref = /^https:\/\/github\.com\/github\/innovationgraph\/blob\/([0-9a-f]{40})\/data\/topics\.csv$/.exec(d.source.url);
      if (ref) {
        links.push(FI.extLink('https://raw.githubusercontent.com/github/innovationgraph/' + ref[1] + '/data/topics.csv',
          'Original topics (CSV)'), FI.extLink('https://github.com/github/innovationgraph/blob/' + ref[1] + '/docs/datasheet.md', 'Method'));
      }
    }
    /* a link list has no chart to save */
    if (!(store.itemById[id] && store.itemById[id].kind === 'items')) {
      var sv = h('button', { type: 'button', class: 'btn', text: 'SVG' });
      sv.onclick = function () { var el = svgOf(); if (el) { window.FIExport.svg(el, info(), id + stamp + '.svg'); } };
      links.push(sv);
    }
    links.push(h('a', { href: 'editions.html?file=' + encodeURIComponent(d.history_file || meta.file), text: 'Verify original file' }));
    if (!asof) { links.push(h('a', { href: 'review.html?file=' + encodeURIComponent(meta.file), text: 'Independent review' })); }
    var al = asofLink();
    if (al && !(asofInfo && asofInfo.vintage)) { links.push(h('a', { href: al, text: 'Earlier versions' })); }
    if (store.byId[id] && store.byId[id].kind === 'series') {
      var lead = (store.stages.filter(function (st) { return st.id === meta.stage; })[0] || {}).lead;
      var partner = lead && lead !== id ? lead : (store.stages[0] || {}).lead;
      links.push(h('a', { href: 'compare.html?ids=' + encodeURIComponent(id) + (partner && partner !== id ? ',' + encodeURIComponent(partner) : ''), text: 'Compare' }));
    }
    links.push(h('a', { href: 'status.html#' + encodeURIComponent(id), text: 'All checks →' }));
    links.forEach(function (a, i) { if (i) { ml.appendChild(document.createTextNode(' · ')); } ml.appendChild(a); });
  }

  function renderTable() {
    var s = FI.display(id, doc, mode());
    var pts = C.cleanPoints(s);
    var keys = (s._lines || []).map(function (l) { return l; });
    var hasN = pts.some(function (p) { return p.raw && C.toNum(p.raw.n) != null; });
    var hasSe = pts.some(function (p) { return p.se != null; });
    var hasCi = pts.some(function (p) { return p.low != null && p.high != null; });
    var hr = $('#points-head');
    hr.textContent = '';
    [['Date', ''], ['Value', 'num']].concat(keys.map(function (l) { return [FI.shortLabel(l.label), 'num']; }))
      .concat(hasN ? [[s.n_role === 'context' ? s.denominator : 'Base', 'num']] : []).concat(hasSe ? [['±95%', 'num']] : [])
      .concat(hasCi ? [['95% interval', 'num']] : []).concat([['Note', '']])
      .forEach(function (c) { hr.appendChild(h('th', { scope: 'col', class: c[1] || null, text: c[0] })); });
    $('#points-sum').textContent = 'Data points (' + pts.length + ')';
    var tb = $('#points-rows');
    tb.textContent = '';
    pts.slice().reverse().forEach(function (p) {
      var fl = [];
      if (p.partial) { fl.push('incomplete'); }
      if (p.brk) { fl.push('series break'); }
      if (p.raw && p.raw.suppressed) { fl.push('too few to show'); }
      if (p.raw && p.raw.incomplete) { fl.push('not drawn'); }
      var cells = [h('td', { text: C.periodLabel(p.t, s.cadence) }), h('td', { class: 'num', text: FI.valueText(s, p) })];
      keys.forEach(function (l) { cells.push(h('td', { class: 'num', text: p.raw && C.toNum(p.raw[l.key]) != null ? C.fmtValue(p.raw[l.key], s.format) : '' })); });
      if (hasN) { cells.push(h('td', { class: 'num', text: p.raw && C.toNum(p.raw.n) != null ? C.fmtValue(p.raw.n, { kind: 'number' }) : '' })); }
      if (hasSe) { cells.push(h('td', { class: 'num', text: p.se != null ? C.fmtValue(1.96 * p.se, s.format) : '' })); }
      if (hasCi) {
        cells.push(h('td', { class: 'num', text: p.low != null && p.high != null ?
          C.fmtValue(p.low, s.format) + '–' + C.fmtValue(p.high, s.format) : '' }));
      }
      if (p.raw && p.raw.wave) { fl.push('Wave ' + p.raw.wave + ' · ' + p.raw.field_start + ' to ' + p.raw.field_end); }
      cells.push(h('td', { class: 'grey', text: fl.join(', ') }));
      tb.appendChild(h('tr', null, cells));
    });
  }

  /* related extras shown in Details: release-window minis for this card, composition strips of the same population */
  function relatedExtras() {
    var block = $('#extra-block');
    var jobs = [];
    var wins = store.items.filter(function (x) { return x.kind === 'windows'; });
    var mixes = store.items.filter(function (x) { return x.kind === 'mix' && x.population && meta && x.population === meta.population; });
    if (!wins.length && !mixes.length) { return; }
    var mounted = false;
    function mount() {
      if (mounted) { return; }
      mounted = true;
      wins.forEach(function (it) {
        jobs.push(Promise.all([FI.loadJSON(FI.ROOT + it.file), FI.loadJSON(FI.ROOT + 'data/analysis/release_window_tally.json')]).then(function (res) {
          var d = res[0];
          if (!FI.isObj(d) || !window.FIWindows) { return; }
          var sdef = (Array.isArray(d.series) ? d.series : []).filter(function (x) { return FI.isObj(x) && x.card === id; })[0];
          if (!sdef) { return; }
          block.hidden = false;
          block.appendChild(h('h2', { text: 'Around model releases' }));
          var tally = FI.isObj(res[1]) && FI.isObj(res[1].bands) ? res[1].bands : {};
          var band = Object.keys(tally).map(function (k) { return tally[k]; }).filter(function (b) { return FI.isObj(b) && FI.isObj(b.by_series) && FI.isObj(b.by_series[sdef.id]); })
            .sort(function (a, b) { return (C.toNum(b.upper) || 0) - (C.toNum(a.upper) || 0); })[0];
          if (band) {
            var t = band.by_series[sdef.id];
            block.appendChild(h('p', { text: 'Higher than usual after ' + t.k_high + ' of ' + t.n_cells + ' releases; lower after ' + t.k_low + '.' }));
          }
          var w = h('div');
          block.appendChild(w);
          window.FIWindows.mount(w, d, sdef.id, { headingLevel: 3, band: band || null });
        }));
      });
      mixes.forEach(function (it) {
        jobs.push(FI.loadJSON(FI.ROOT + it.file).then(function (d) {
          if (!FI.isObj(d) || !window.FIMix) { return; }
          block.hidden = false;
          var w = h('div');
          block.appendChild(w);
          window.FIMix.mount(w, d, { uid: it.id });
        }));
      });
    }
    var det = $('#details');
    det.addEventListener('toggle', function () { if (det.open) { mount(); } });
  }

  function nextLine() {
    var e = store.byId[id];
    var el = $('#next-line');
    if (!e || e.kind !== 'series') { return; }
    var same = store.entries.filter(function (x) { return e.section ? x.section === e.section : (!x.section && x.stage === e.stage && x.chain === e.chain); });
    if (same.length < 2) { return; }
    var nx = same[(same.indexOf(e) + 1) % same.length];
    var stg = store.stages.filter(function (s) { return s.id === e.stage; })[0];
    var label = e.section ? e.section.charAt(0).toUpperCase() + e.section.slice(1) : e.chain ? (stg ? stg.label : e.stage) : 'Background';
    el.hidden = false;
    el.appendChild(h('a', { href: 'series.html?id=' + encodeURIComponent(nx.id), text: 'Next in ' + label + ' →' }));
  }

  /* one line under the title; the full subtitle is in Details */
  function renderHead(d) {
    document.title = (FI.str(d.title) || id) + ' · Friction Index';
    $('#title').textContent = FI.str(d.title) || id;
    var sub = FI.str(d.subtitle);
    /* the first clause, cut at its first aside in parentheses; when that leaves a fragment of under five words
       ("Form 10-K filings"), the asides are left out instead (they are in Details) and the clause runs on */
    var clause = sub.split(/[.;]\s|\s\(/)[0];
    if (clause.split(/\s+/).filter(Boolean).length < 5 && /\s\(/.test(sub)) {
      var plain = sub, prevPlain;
      do { prevPlain = plain; plain = plain.replace(/\s*\([^()]*\)/g, ''); } while (plain !== prevPlain);
      clause = plain.split(/[.;]\s/)[0];
    }
    var short = FI.words(clause, 14);
    /* file paths are for developers: dropped from the one-line subtitle */
    function noPaths(x) { return x.replace(/,?\s*\b(?:(?:in|from|see)\s+)?(?:data|pipelines)\/[^\s),;]+(?:\s+rules)?/g, '').replace(/\(\s*[,;]?\s*\)/g, '').replace(/\(\s*[,;]\s*/g, '(').replace(/\s{2,}/g, ' ').trim(); }
    short = noPaths(short);
    var full = noPaths(sub);
    // A national survey's question and eligible population belong beside the
    // chart, including on small screens and where no interval is published.
    if ((meta.kind === 'intl_series' && d.measure_kind === 'survey_share') ||
        (Array.isArray(d.points) && d.points.some(function (p) { return p.ci95_low != null; }))) {
      short = full;
      $('#subtitle').classList.add('survey-scope');
    }
    $('#subtitle').textContent = short;
    if (full !== short) { $('#subtitle').title = full; }
    $('#subtitle-full').textContent = full;
  }

  function asofNote() {
    var el = $('#asof-note');
    if (!asof) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = '';
    if (asofInfo && asofInfo.points) {
      el.appendChild(document.createTextNode('Earlier version · ' + C.dateLabel(C.parseDate(asofInfo.vintage)) + ' · '));
      el.appendChild(h('a', { href: 'series.html?id=' + encodeURIComponent(id) + FI.hashString(FI.hashExtra), text: 'current version' }));
    } else {
      el.appendChild(document.createTextNode(asofInfo && asofInfo.invalid ? 'History could not be verified · ' : 'No earlier version on ' + asof + ' · '));
      el.appendChild(h('a', { href: 'series.html?id=' + encodeURIComponent(id), text: 'current version' }));
    }
    el.append(' · ', h('a', { href: 'editions.html', text: 'Full editions' }));
    if (!FI.vintageYears(id).length) { return; }
    var picker = h('input', { type: 'date', value: asof, id: 'history-date' });
    var go = h('button', { type: 'button', class: 'btn', text: 'Show saved values' });
    go.onclick = function () {
      if (FI.realDay(picker.value)) {
        location.assign('series.html?id=' + encodeURIComponent(id) + '&asof=' + picker.value + FI.hashString(FI.hashExtra));
      }
    };
    el.append(h('span', { class: 'history-date' }, [h('label', { for: 'history-date', text: 'On or before' }), picker, go]));
    if (asofInfo && asofInfo.points) {
      el.append(h('span', { class: 'history-explain', text: 'Only the main values, counts, period flags and segments were saved. Labels, units and source credit come from the current catalogue. Use a full edition to recover all fields.' }));
    }
  }

  function syncViewToggle() {
    var t = $('#viewtoggle');
    var able = FI.shareAble(doc);
    t.hidden = !able;
    if (!able) { return; }
    var cur = FI.display(id, doc, mode())._share ? 'share' : 'count';
    FI.$$('[data-view]', t).forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-view') === cur ? 'true' : 'false'); });
  }

  function redraw() { syncViewToggle(); drawMain(); renderReadout(); renderTable(); }

  function unavailable(text) {
    FI.$$('.series-only, #actions, #details, #source-line').forEach(function (el) { el.hidden = true; });
    var le = $('#load-error');
    le.hidden = false; le.textContent = text;
    document.documentElement.classList.add('fi-ready');
  }

  function seriesFlow() {
    var load = store.byId[id] && store.byId[id].kind === 'series' ? FI.loadSeries([id]).then(function () { return store.series[id]; })
      : FI.loadJSON(FI.ROOT + meta.file).then(function (d) { if (FI.isObj(d) && Array.isArray(d.points)) { store.series[id] = d; } return store.series[id]; });
    return load.then(function (d) {
      raw = d;
      if (!raw) { $('#title').textContent = meta.title || id; unavailable('This series is not available right now.'); return; }
      if (!FI.sameEdition(meta.file, raw)) { editionError(); return; }
      var vp = asof ? FI.loadVintage(id, asof) : Promise.resolve(null);
      return vp.then(function (vi) {
        asofInfo = vi;
        doc = raw;
        if (vi && !vi.points) {
          $('#title').textContent = FI.str(raw.title) || id;
          asofNote();
          unavailable('No saved chart is available for this date. Choose another date or open a full edition.');
          return;
        }
        if (vi) {
          doc = FI.historicalData(raw, vi);
          store.series[id] = doc;
          store.releases = [];
          state.rel = false;
          $('#t-rel').hidden = true;
        }
        if (!store.byId[id]) { store.byId[id] = meta; }
        renderHead(doc);
        if (!asof) { window.FIGeography.mount(doc, $('#geographic-detail')); }
        asofNote();
        if (window.FIGeography.single(doc)) {
          $('.series-layout').hidden = true;
          $('#subtitle').hidden = true;
          $('#geographic-detail').classList.add('single-wave');
          sourceLine(doc);
          sourceRows($('#meta'), doc);
          renderTable();
          renderShare(doc, function () { return window.FIGeography.snapshot(doc); });
          $('#dl-csv').textContent = 'Overall CSV';
          document.documentElement.classList.add('fi-ready');
          return;
        }
        syncViewToggle();
        FI.$$('[data-view]').forEach(function (b) {
          b.addEventListener('click', function () { state.view = b.getAttribute('data-view'); FI.writeHash(true, FI.hashExtra); redraw(); });
        });
        drawMain();
        FI.onWidth($('#main-chart'), drawMain);
        $('#t-smooth').addEventListener('click', function () { state.smooth = smoothOn() ? 'off' : null; FI.writeHash(true, FI.hashExtra); drawMain(); });
        if (!asof) { releaseStrip(); }
        sourceLine(doc);
        var dl = $('#meta'); dl.textContent = ''; sourceRows(dl, doc);
        renderReadout(); renderTable();
        renderShare(doc, function () { return $('#main-chart svg'); });
        if (!asof) { nextLine(); relatedExtras(); }
        FI.bindControls(redraw, FI.hashExtra);
        /* below the chart: the newest items of a link list from the same publishers, closed behind its heading so the
           words on the first screen do not depend on this week's titles */
        var listJob = !asof && window.FIList ? window.FIList.relatedTo(doc).then(function (ls) { return window.FIList.mount($('#list-host'), ls, { heading: 'h2', fold: true }); }) : null;
        return Promise.resolve(listJob).then(function () { document.documentElement.classList.add('fi-ready'); });
      });
    });
  }

  function editionError() {
    $('#title').textContent = meta.title || id;
    unavailable('This file could not be verified against the page edition. Reload over HTTPS or open the archive on localhost.');
  }
  /* geo, mix, windows, international: the file's own picture at page width (its own heading removed: the h1 names it) */
  function extraFlow() {
    FI.$$('.series-only').forEach(function (el) { el.hidden = true; });
    FI.$$('.ranges').forEach(function (el) { if (el.querySelector('[data-range]')) { el.parentNode.removeChild(el); } });
    return FI.loadJSON(FI.ROOT + meta.file).then(function (d) {
      if (!FI.isObj(d)) { $('#title').textContent = meta.title || id; unavailable('This file is not available right now.'); return; }
      if (!FI.sameEdition(meta.file, d)) { editionError(); return; }
      doc = d;
      renderHead(d);
      var host = $('#intl-host');
      host.hidden = false;
      var k = meta.kind;
      var done = Promise.resolve();
      if (k === 'geo') {
        if (window.FITileMap) {
          var mc = window.FITileMap.card(d, { width: Math.min(640, Math.max(260, host.clientWidth || 600)), uid: 'sd', noHead: true });
          host.appendChild(mc);
        }
        host.appendChild(h('p', { class: 'links-line' }, [h('a', { href: 'state.html#layer=' + encodeURIComponent(id), text: 'Compare states →' })]));
      } else if (k === 'mix' && window.FIMix) { var mx = h('div'); host.appendChild(mx); done = window.FIMix.mount(mx, d, { uid: id }).then(function () { dropHead(mx); var sp = mx.querySelector('.fim-src'); if (sp) { sp.parentNode.removeChild(sp); } }); }
      else if (k === 'windows' && window.FIWindows) {
        done = FI.loadJSON(FI.ROOT + 'data/analysis/release_window_tally.json').then(function (tl) {
          var bands = FI.isObj(tl) && FI.isObj(tl.bands) ? tl.bands : {};
          var band = Object.keys(bands).map(function (x) { return bands[x]; }).filter(function (x) { return FI.isObj(x) && C.toNum(x.upper) != null; })
            .sort(function (a, b) { return C.toNum(b.upper) - C.toNum(a.upper); })[0] || null;
          var cardOf = {};
          (Array.isArray(d.series) ? d.series : []).forEach(function (x) { if (FI.isObj(x) && FI.validId(x.card) && store.byId[x.card]) { cardOf[x.id] = x.card; } });
          var sum = h('div');
          sum.innerHTML = window.FIWindows.summary(d, band, function (o) { return cardOf[o.series_id] ? 'series.html?id=' + encodeURIComponent(cardOf[o.series_id]) : null; });
          host.appendChild(sum);
          if (Array.isArray(d.date_comparisons) && d.date_comparisons.length) {
            var pair = d.date_comparisons[d.date_comparisons.length - 1];
            host.appendChild(h('p', { class: 'links-line' }, ['Epoch catalog dates can differ from access. ',
              h('a', { href: 'timeline.html?model=' + encodeURIComponent(pair.id) + '&timing=1', text: 'Compare dates →' })]));
          }
          var block = $('#extra-block'), w = h('div');
          block.hidden = false;
          block.appendChild(w);
          var det = $('#details'), built = false;
          det.addEventListener('toggle', function () { if (det.open && !built) { built = true; window.FIWindows.mount(w, d, null, { headingLevel: 2, band: band }); } });
        });
      }
      else if (k === 'intl_cross_section') {
        var cs = window.FIIntl.crossSection(d, { item: meta, heading: 'h2' }); dropHead(cs); host.appendChild(cs);
        var pd = cs.querySelector('details.parts');
        if (pd) { var xb = $('#extra-block'); xb.hidden = false; xb.appendChild(pd); }
      }
      else if (k === 'items' && window.FIList) {
        /* a link list: the h1 names it; no chart to embed or export as an image, no table for a CSV */
        done = window.FIList.mount(host, [meta], { heading: 'h2' }).then(function (el) { if (el) { var hd = el.querySelector('.wl-h'); if (hd) { hd.parentNode.removeChild(hd); } } });
        ['#dl-png', '#act-embed', '#dl-csv'].forEach(function (s) { var b = $(s); if (b) { b.hidden = true; } });
      }
      else if (k === 'intl_compare') {
        var country = param('country');
        var match = window.FIIntl.fromQuery(d);
        var showPanel = window.FIIntl.unranked(d);
        var availability = showPanel ? h('div', { class: 'panel-periods', 'aria-live': 'polite' }) : null;
        if (showPanel) {
          if (country && !match) {
            host.appendChild(h('p', { class: 'notice', text: 'No observations for that economy. Showing the default selection.' }));
          }
          // Keep the population and exclusions together, including on phones.
          // The short subtitle above the chart would repeat the opening sentence.
          if (d.subtitle) {
            $('#subtitle').hidden = true;
            host.appendChild(h('p', { class: 'panel-scope', text: d.subtitle }));
          }
        }
        var art = window.FIIntl.card(d, { item: meta, large: true, heading: 'h2', countries: match, allLabels: true,
          availability: availability, onPick: d.key === 'lang' ? null : function (codes) {
            var u = new URL(location.href);
            u.searchParams.delete('country');
            u.searchParams.delete('also');
            new URLSearchParams(window.FIIntl.countryQuery(d)).forEach(function (v, k) { u.searchParams.set(k, v); });
            history.replaceState(null, '', u);
            $('#citation').textContent = citation(d);
            var back = $('#compare-countries');
            if (back) { back.href = 'world.html' + (codes.length ? '?country=' + codes[0] + '&peer=' + (codes[1] || '') : '') + '#' + id; }
            var note = host.querySelector('.notice');
            if (note) { note.remove(); }
          } });
        dropHead(art);
        host.appendChild(art);
        if (!art._fiStrip) { art.appendChild(window.FIIntl.picker(d, art)); }
        if (availability) { host.appendChild(availability); }
        if (window.FIIntl.platforms.has(id)) {
          var chat = window.FIIntl.platforms.get(id) === 'ChatGPT';
          host.appendChild(h('p', { class: 'country-guide', text: chat ?
            'OpenAI weights messages by day and adds privacy noise. The sample covers eligible adult consumer accounts and excludes users who disabled training or deleted their accounts. Estimates for smaller groups can vary widely. New releases can revise earlier months.' :
            'GitHub assigns activity to a developer’s most frequent daily location during the quarter. VPNs can affect this estimate. Tags describe repositories. These counts cannot measure how many developers use AI tools or how many jobs they hold.' }));
          host.appendChild(h('p', { class: 'links-line' }, [
            h('a', { href: 'world.html?coverage=' + id + (match ? '&inspect=' + country + '#coverage-detail' : '#coverage'),
              text: 'Check regional coverage' }), ' · ',
            FI.extLink(chat ? 'https://cdn.openai.com/signals/data-dictionary.pdf' :
              d.source.url.replace('/data/topics.csv', '/docs/datasheet.md'), 'Sampling and definitions')]));
        }
        if (window.FIIntl.occupation(id)) {
          host.appendChild(h('p', { class: 'country-guide' }, [
            'The numerator and total employment come from the same survey. Both are in thousands. ',
            d.cadence === 'annual' ? 'We omit unreliable values and records with extra restrictions on geography, age, reference period or employment definition. ' : '',
            'Keep annual and quarterly results separate. ',
            FI.extLink('https://ilostat.ilo.org/databases/lfs/description/', 'Employment definitions'), ' · ',
            h('a', { href: 'world.html?coverage=occupations' + (match ? '&inspect=' + country + '#coverage-detail' : '#coverage'), text: 'Check regional coverage' })]));
        }
        if (id === window.FIIntl.internet) {
          host.appendChild(h('p', { class: 'country-guide' }, [
            'Annual ITU estimates appear separately from the AI coverage totals. Years with no reported value are blank. ',
            FI.extLink('https://databank.worldbank.org/metadataglossary/world-development-indicators/series/IT.NET.USER.ZS', 'Indicator definition')]));
        }
        if (id === 'intl_imf_aiax_postings') {
          host.appendChild(h('p', { class: 'links-line' }, [h('a', {
            href: 'world.html?coverage=' + id + (match ? '&inspect=' + country + '#coverage-detail' : '#coverage'),
            text: 'Check job posting coverage and language →' })]));
        }
        if (d.key !== 'lang') {
          host.appendChild(h('p', { class: 'links-line' }, [h('a', {
            id: 'compare-countries', href: 'world.html' + (match ? '?country=' + match[0] + '&peer=' + (match[1] || '') : '') + '#' + id,
            text: 'Compare countries →' })]));
        }
      }
      sourceLine(d);
      var dl = $('#meta'); dl.textContent = ''; sourceRows(dl, d);
      $('#viewtoggle').hidden = true;
      return Promise.resolve(done).then(function () {
        renderShare(d, function () { return host.querySelector('svg.fi-chart, svg'); });
        setTimeout(function () { document.documentElement.classList.add('fi-ready'); }, 50);
      });
    });
  }
  function dropHead(el) {
    var hd = el && el.querySelector('.card-h, .fim-h');
    if (hd) { hd.parentNode.removeChild(hd); }
  }

  function boot() {
    FI.readHash(FI.hashExtra);
    id = param('id');
    var a = param('asof');
    asof = a && /^\d{4}-\d{2}-\d{2}$/.test(a) && C.parseDate(a) != null ? a : null;
    var legacy = param('intl');
    FI.loadCore({ series: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      if (legacy && !id) { var it = store.items.filter(function (x) { return x.file === legacy; })[0]; if (it) { id = it.id; } }
      meta = FI.validId(id) ? FI.metaOf(id) : null;
      if (!meta) { $('#title').textContent = 'Not found'; unavailable('No series with this name.'); return; }
      if ((new URLSearchParams(location.search).has('asof') && !FI.realDay(a)) || (asof && !isSeriesLike(meta))) {
        $('#title').textContent = meta.title || id;
        asof = asof || 'this date';
        asofNote();
        unavailable('This date or dataset has no saved series. Use a full edition for the original files.');
        return;
      }
      /* files with a page of their own */
      var own = { members: 'politics.html#members', forecast: 'forecast.html', forecast_grading: 'forecast.html#graded', forecast_compare: 'forecast.html' }[meta.kind];
      if (own) { location.replace(own); return; }
      var chart = isSeriesLike(meta) ? seriesFlow() : extraFlow();
      var guide = asof ? Promise.resolve() : FI.loadJSON(FI.ROOT + 'data/reading_notes.json').then(function (notes) {
        if (!FI.isObj(notes) || !FI.isObj(notes.by_id) || typeof notes.by_id[id] !== 'string') { return; }
        $('#reading-text').textContent = notes.by_id[id];
        $('#reading-date').textContent = FI.str(notes.reviewed);
        var report = h('p', { class: 'small' }, [
          FI.feedbackLink('correction', id, 'Report an error on GitHub'), ' · Public. Omit private information.'
        ]);
        $('#reading-note').append(report);
        $('#reading-note').hidden = false;
      });
      return Promise.all([chart, guide]);
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
