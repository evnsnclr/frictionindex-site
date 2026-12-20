/* Friction Index: international files (data/intl). Contract kinds:
   intl_compare        {countries:[{iso2|lang, name, points}], default_countries, key?: 'iso2'|'lang'} -> multi-line chart, selected country emphasised,
                       up to MAX selectable lines with a picker; breaks and definition_differs drawn as marks.
   intl_cross_section  {values:{ISO2: n}, names?, values_mostly_harm?, components?, default_countries}  -> ranked strip with rank readout.
   intl_series         one country's series (geo required) -> the ordinary series card.
   All text is computed from the file. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h;
  var MAX = 6;
  var platforms = new Map([['intl_openai_work_messages', 'ChatGPT'], ['intl_github_ai_pushers', 'GitHub'],
    ['intl_github_llm_pushers', 'GitHub']]);
  var internet = 'intl_itu_internet_use';
  function occupation(id) { return /^intl_ilo_/.test(id); }
  function unranked(doc) { return platforms.has(doc.id) || doc.id === internet || occupation(doc.id); }
  var FOCUS_STYLE = C.STYLES[0];
  var SECONDARY = ['#536375', '#89827a', '#343c46', '#71818d', '#6e665f'];
  var mounted = [];
  var uid = 0;

  function keyOf(doc) { return doc && doc.key === 'lang' ? 'lang' : 'iso2'; }
  function codeOf(doc, c) { return String(c[keyOf(doc)] || '').trim(); }
  function emph(doc) {
    return keyOf(doc) === 'iso2' ? (doc._focus || (unranked(doc) ? doc.default_countries[0] : 'US')) : null;
  }
  function up(x) { return String(x); }

  function countriesOf(doc) {
    return (Array.isArray(doc && doc.countries) ? doc.countries : []).filter(function (c) {
      return c && Array.isArray(c.points) && codeOf(doc, c);
    });
  }

  // A shared comparison must open the same lines. Keep view state outside
  // the published object so that a JSON download still contains only data.
  var selections = new WeakMap();
  function select(doc, codes) {
    if (keyOf(doc) !== 'iso2') { return null; }
    var available = new Set(countriesOf(doc).map(function (r) { return r.iso2; }));
    var chosen = Array.from(new Set(codes)).filter(function (k) { return available.has(k); }).slice(0, MAX);
    selections.set(doc, chosen);
    Object.defineProperty(doc, '_focus', { value: chosen[0] || null, writable: true, configurable: true, enumerable: false });
    return chosen.length ? chosen : null;
  }
  function fromQuery(doc) {
    var url = new URLSearchParams(location.search), first = url.get('country');
    if (!first || keyOf(doc) !== 'iso2' || !countriesOf(doc).some(function (c) { return c.iso2 === first; })) { return null; }
    return select(doc, [first].concat((url.get('also') || '').split(',')));
  }
  function countryQuery(doc) {
    var chosen = selections.get(doc);
    if (!chosen || !chosen.length) { return ''; }
    var p = new URLSearchParams({ country: chosen[0] });
    if (chosen.length > 1) { p.set('also', chosen.slice(1).join(',')); }
    return '&' + p;
  }

  /* selected lines: the emphasised country first (when present), then the chosen or default codes; at most MAX */
  function pick(doc, chosen) {
    var all = countriesOf(doc);
    var by = {};
    all.forEach(function (c) { by[codeOf(doc, c)] = c; });
    var want = (chosen && chosen.length ? chosen : (Array.isArray(doc.default_countries) ? doc.default_countries : [])).map(up);
    var out = [];
    var e = emph(doc);
    if (e && by[e] && (!chosen || chosen.indexOf(e) >= 0 || !chosen.length)) { out.push(by[e]); }
    want.forEach(function (k) { if (by[k] && out.indexOf(by[k]) < 0 && out.length < MAX) { out.push(by[k]); } });
    if (!out.length) { all.slice(0, Math.min(MAX, all.length)).forEach(function (c) { out.push(c); }); }
    return out;
  }

  function linesOf(doc, list) {
    var showOpen = FI.state.open;
    var e = emph(doc);
    /* Fall back to the first selection if the focus country is absent. */
    if (e && !list.some(function (c) { return codeOf(doc, c) === e; })) { e = null; }
    var others = 0;
    return list.map(function (c, i) {
      var s = FI.view({ points: c.points, cadence: doc.cadence, breaks: doc.breaks }, showOpen);
      var pts = C.cleanPoints(s).filter(function (p) { return p.v != null; });
      var code = codeOf(doc, c);
      var style = code === e || (!e && !i) ? FOCUS_STYLE : ['', SECONDARY[others++ % SECONDARY.length], 1.3];
      return { id: code, label: String(c.name || code), short: code, pts: pts, style: style };
    });
  }

  function fmtOf(doc) { return doc.format || { kind: 'number', decimals: 1 }; }

  // Accessible values for the selected lines. A missing month, quarter or year
  // remains in the denominator even if no country reported that period.
  function availability(m, lines) {
    var first = Infinity, last = -Infinity;
    countriesOf(m.doc).forEach(function (c) {
      if (!c.points.length) { return; }
      first = Math.min(first, C.parseDate(c.points[0].t));
      last = Math.max(last, C.parseDate(c.points[c.points.length - 1].t));
    });
    var month = function (t) { var d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
    var label = function (t) { return C.periodLabel(t, m.doc.cadence); };
    var step = { monthly: 1, quarterly: 3, annual: 12 }[m.doc.cadence];
    var total = (month(last) - month(first)) / step + 1;
    var headings = ['Economy', 'Latest', m.doc.measure_kind === 'count' ? 'Developers' : 'Share', 'Periods'];
    var rows = lines.map(function (l) {
      var p = l.pts[l.pts.length - 1];
      return h('tr', { 'data-iso': l.id }, [h('th', { scope: 'row', text: l.label }), h('td', { text: label(p.t) }),
        h('td', { text: C.fmtValue(p.v, fmtOf(m.doc)) }), h('td', { text: l.pts.length + ' / ' + total })]);
    });
    m.availability.replaceChildren(h('table', { class: 'geo-table', 'aria-label': 'Coverage of selected economies' }, [
      h('thead', {}, [h('tr', {}, headings.map(function (s) { return h('th', { scope: 'col', text: s }); }))]),
      h('tbody', {}, rows)
    ]), h('p', { class: 'geo-caption', text: 'Periods with data from ' + label(first) + ' to ' + label(last) +
      '. Gaps mark missing observations. The latest date can differ by economy.' }));
  }

  function draw(m) {
    var w = Math.round(m.box.clientWidth);
    if (!w) { return; }
    var hgt = Math.round(m.box.clientHeight) || Math.round(w * 0.54);
    var lines = linesOf(m.doc, pick(m.doc, m.chosen));
    /* own extent, at most the last five years; the emphasised line drawn last (on top) */
    var t0 = Infinity, t1 = -Infinity;
    lines.forEach(function (l) { l.pts.forEach(function (p) { if (p.t < t0) { t0 = p.t; } if (p.t > t1) { t1 = p.t; } }); });
    if (m.availability) { availability(m, lines); }
    var dom = isFinite(t0) ? [m.fullPeriod ? t0 : Math.max(t0, C.yearsBack(t1, 5)), t1] : null;
    if (m.link) { m.link.href = m.base + countryQuery(m.doc); }
    var fmt = fmtOf(m.doc);
    var lastOf = function (l) { var q = l.pts.filter(function (p) { return !dom || p.t >= dom[0]; }); return q.length ? q[q.length - 1].v : null; };
    var withLast = lines.filter(function (l) { return lastOf(l) != null; });
    var hiL = withLast.slice().sort(function (a, b) { return lastOf(b) - lastOf(a); })[0];
    var loL = withLast.slice().sort(function (a, b) { return lastOf(a) - lastOf(b); })[0];
    var leadL = lines.filter(function (l) { return l.style === FOCUS_STYLE; })[0] || lines[0];
    /* end labels: the lead, the highest and the lowest; when the lead is itself the highest (or lowest), the next one */
    var byLast = withLast.slice().sort(function (a, b) { return lastOf(b) - lastOf(a); });
    if (leadL && hiL === leadL && byLast.length > 2) { hiL = byLast[1]; }
    if (leadL && loL === leadL && byLast.length > 2) { loL = byLast[byLast.length - 2]; }
    var labelIds = [leadL && leadL.id, hiL && hiL.id, loL && loL.id].filter(Boolean);
    lines.sort(function (a, b) { return (a.style === FOCUS_STYLE ? 1 : 0) - (b.style === FOCUS_STYLE ? 1 : 0); });
    // Use names where they all fit. On a phone, keep the plotting area and
    // use the codes for the entire set instead of truncating a few names.
    if (m.allLabels && w >= 600 && lines.every(function (l) { return C.textWidth(l.label, 13) < w * 0.22; })) {
      lines.forEach(function (l) { l.short = l.label; });
    }
    var res = C.renderMulti(lines, {
      edgeCadence: dom && dom[0] === t0 && dom[1] === t1 && m.doc.cadence,
      width: w, height: hgt, domain: dom, fmt: fmt, fs: m.compact ? 11.5 : null, labelIds: m.allLabels ? null : labelIds, ends: w < 480, maxTicks: 3,
      releases: FI.state.rel ? FI.store.releases : [], ariaLabel: (m.doc.title || 'International comparison') + '. ' + lines.map(function (l) {
        var done = l.pts.filter(function (p) { return !p.partial; });
        var last = done.length ? done[done.length - 1] : l.pts[l.pts.length - 1];
        return l.label + (last ? ' ' + C.fmtValue(last.v, fmt) + ' (' + C.periodLabel(last.t, m.doc.cadence) + (last.partial ? ', incomplete)' : ')') : '');
      }).join('; ') + '.'
    });
    m.box.innerHTML = res.svg;
    var svg = m.box.querySelector('svg');
    m.lines = lines;
    var eLine = lines.filter(function (l) { return l.style === FOCUS_STYLE; })[0];
    /* the foot names the latest complete period (an incomplete one stays drawn, hollow) */
    var eDone = eLine ? eLine.pts.filter(function (p) { return !p.partial; }) : [];
    var eLast = eDone.length ? eDone[eDone.length - 1] : eLine && eLine.pts.length ? eLine.pts[eLine.pts.length - 1] : null;
    var defaultFoot = eLast ? eLine.label + ' ' + C.fmtValue(eLast.v, fmt) + ' · ' + C.periodLabel(eLast.t, m.doc.cadence) +
      (eLast.partial ? ' (incomplete)' : '') : '';
    m.box.setAttribute('data-reading', defaultFoot);
    // Keep the longest dated reading in the layout. This also avoids scanning
    // all selected histories for the nearest value on every pointer move.
    var dates = new Map(), longest = '';
    res.meta.lines.forEach(function (l) {
      l.pts.forEach(function (p) {
        var entry = dates.get(p.t) || { parts: [], open: false };
        entry.parts.push(l.id + ' ' + C.fmtValue(p.v, fmt));
        if (p.partial) { entry.open = true; }
        dates.set(p.t, entry);
      });
    });
    dates.forEach(function (entry, t) {
      entry.text = C.periodLabel(t, m.doc.cadence) + (entry.open ? ' (incomplete)' : '') + ': ' + entry.parts.join(' · ');
      if (entry.text.length > longest.length) { longest = entry.text; }
    });
    m.foot.setAttribute('data-size', longest);
    var reading = h('span', { text: defaultFoot });
    m.foot.replaceChildren(reading);
    m.foot.classList.remove('intl-active');
    var keyPts = ((eLine && res.meta.lines[lines.indexOf(eLine)]) || res.meta.lines[0] || { pts: [] }).pts;
    FI.register({
      key: 'intl-' + m.n, svg: svg,
      snap: function (t) {
        var best = t, bd = Infinity;
        dates.forEach(function (_, pt) { var d = Math.abs(pt - t); if (d < bd) { bd = d; best = pt; } });
        return best;
      }, meta: { x: res.meta.x, plot: res.meta.plot, pts: keyPts }, multi: true,
      keyPts: function () { return keyPts; },
      onCross: function (t, g) {
        var entry = dates.get(t);
        if (!entry) {
          g.setAttribute('visibility', 'hidden');
          this.onRead(null);
          return;
        }
        var x = res.meta.plot.left + (t - res.meta.x.x0) / (res.meta.x.x1 - res.meta.x.x0) * (res.meta.plot.right - res.meta.plot.left);
        var guide = g.querySelector('.fi-guide');
        guide.setAttribute('x1', x); guide.setAttribute('x2', x);
        g.setAttribute('visibility', 'visible');
        m.foot.classList.add('intl-active');
        reading.textContent = entry.text;
        if (FI.cross.source === this) { FI.announce(entry.text); }
      },
      onRead: function () { m.foot.classList.remove('intl-active'); reading.textContent = defaultFoot; }
    });
  }

  function head(doc, item, opts) {
    var title = String(doc.title || doc.id || 'International');
    var compact = ({
      intl_github_ai_pushers: 'GitHub developers · “ai” tag',
      intl_github_llm_pushers: 'GitHub developers · “llm” tag',
      intl_ilo_ict_employment: 'ICT professionals · quarterly',
      intl_ilo_clerks_employment: 'Clerks · quarterly',
      intl_ilo_ict_annual: 'ICT professionals · annual',
      intl_ilo_clerks_annual: 'Clerks · annual'
    })[doc.id] || title;
    var hd = h(opts.heading || 'h3', { class: 'card-h' }, [opts.link ? h('a', { class: 'card-title', href: opts.link, title: title, text: compact }) : document.createTextNode(title)]);
    return [hd];
  }

  /* A comparison is drawn as lines only when the file has at least LINE_MIN periods and the lead line (the US, else
     the first default) has at least LINE_MIN points in its latest segment; otherwise as a ranked strip of every
     country at one period: the US's latest period (else the period with the most countries). */
  var LINE_MIN = 4;
  function lineMode(doc) {
    // A sparse series must never fall back to a cross-country ranking.
    if (unranked(doc)) { return true; }
    var ts = {};
    countriesOf(doc).forEach(function (c) { c.points.forEach(function (p) { if (p && C.toNum(p.v) != null) { ts[p.t] = 1; } }); });
    if (Object.keys(ts).length < LINE_MIN) { return false; }
    var lead = pick(doc, null)[0];
    if (!lead) { return false; }
    var pts = C.cleanPoints({ points: lead.points, breaks: doc.breaks }).filter(function (p) { return p.v != null; });
    if (!pts.length) { return false; }
    var seg = pts[pts.length - 1].seg;
    return pts.filter(function (p) { return p.seg === seg; }).length >= LINE_MIN;
  }
  function periodValues(doc) {
    var byT = {}, names = {}, e = emph(doc), ref = null;
    countriesOf(doc).forEach(function (c) {
      var code = codeOf(doc, c);
      names[code] = String(c.name || code);
      c.points.forEach(function (p) { var v = p && C.toNum(p.v); if (v == null || typeof p.t !== 'string' || p.partial || p.definition_differs || code === 'EU') { return; } (byT[p.t] = byT[p.t] || {})[code] = v; });
    });
    var ts = Object.keys(byT).sort();
    if (e) { ts.forEach(function (t) { if (byT[t][e] != null) { ref = t; } }); }
    if (!ref) { var best = -1; ts.forEach(function (t) { var n = Object.keys(byT[t]).length; if (n >= best) { best = n; ref = t; } }); }
    return { t: ref, values: ref ? byT[ref] : {}, names: names };
  }

  /* multi-line comparison card (a ranked strip when lines would be too short) */
  function card(doc, opts) {
    opts = opts || {};
    var art = h('article', { class: 'card intl-card' + (opts.large ? ' intl-large' : ''), 'data-id': doc.id || '' });
    head(doc, opts.item, { heading: opts.heading, link: opts.link }).forEach(function (n) { art.appendChild(n); });
    if (!lineMode(doc)) {
      var pv = periodValues(doc);
      var sd = { _focus: doc._focus, id: doc.id, title: doc.title, key: doc.key, format: doc.format, default_countries: doc.default_countries, names: pv.names };
      art.classList.add('intl-cross');
      art.appendChild(strip(sd, pv.values, pv.t ? C.periodLabel(C.parseDate(pv.t), doc.cadence) : '', { fmt: fmtOf(doc), compact: opts.compact }));
      art._fiStrip = true;
      return art;
    }
    var box = h('div', { class: 'chart' + (opts.large ? ' chart-large' : '') });
    var foot = h('p', { class: 'card-foot intl-foot' });
    art.appendChild(foot);
    art.appendChild(box);
    var m = { doc: doc, box: box, foot: foot, chosen: opts.countries || null, n: uid++, compact: !!opts.compact,
      allLabels: !!opts.allLabels, availability: opts.availability, fullPeriod: !!(opts.availability || opts.fullPeriod),
      base: opts.link, link: opts.link && art.querySelector('a.card-title'), onPick: opts.onPick };
    mounted.push(m);
    if (opts.large) { box.style.height = Math.round(Math.max(220, Math.min(window.innerHeight * 0.45, 420))) + 'px'; }
    requestAnimationFrame(function () { draw(m); FI.onWidth(box, function () { draw(m); }); });
    art._fiIntl = m;
    return art;
  }

  /* country picker: search + checkboxes, at most MAX lines */
  function picker(doc, art) {
    var m = art._fiIntl;
    var noun = keyOf(doc) === 'lang' ? 'languages' : 'countries';
    var det = h('details', { class: 'picker' });
    var sum = h('summary', { text: '' });
    det.appendChild(sum);
    var q = h('input', { type: 'search', class: 'field', placeholder: 'Search', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search ' + noun });
    det.appendChild(q);
    var list = h('div', { class: 'picker-list' });
    det.appendChild(list);
    function current() { return pick(doc, m.chosen).map(function (c) { return codeOf(doc, c); }); }
    function syncSum() { sum.textContent = noun.charAt(0).toUpperCase() + noun.slice(1); }
    function build() {
      list.textContent = '';
      var cur = current();
      var term = q.value.trim().toLowerCase();
      countriesOf(doc).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); }).forEach(function (c) {
        var code = codeOf(doc, c);
        if (term && (String(c.name) + ' ' + code).toLowerCase().indexOf(term) < 0 && cur.indexOf(code) < 0) { return; }
        var cb = h('input', { type: 'checkbox', value: code });
        cb.checked = cur.indexOf(code) >= 0;
        cb.disabled = !cb.checked && cur.length >= MAX;
        cb.addEventListener('change', function () {
          var sel = current().filter(function (x) { return x !== code; });
          if (cb.checked) { sel.push(code); }
          m.chosen = keyOf(doc) === 'iso2' ? select(doc, sel) : sel;
          if (m.onPick) { m.onPick(m.chosen || []); }
          draw(m); build(); syncSum();
        });
        list.appendChild(h('label', { class: 'check' + (code === emph(doc) ? ' emph' : '') }, [cb, ' ' + (c.name || code) + ' (' + code + ')']));
      });
    }
    q.addEventListener('input', build);
    m.syncPicker = function () { build(); syncSum(); };
    m.syncPicker();
    return det;
  }

  /* ---------- cross-section: ranked strip ---------- */
  function namesOf(doc) { return FI.isObj(doc.names) ? doc.names : {}; }
  function ranked(values) {
    var arr = [];
    Object.keys(values || {}).forEach(function (k) { var v = C.toNum(values[k]); if (v != null) { arr.push({ code: k, v: v }); } });
    arr.sort(function (a, b) { return b.v - a.v || (a.code < b.code ? -1 : 1); });
    /* competition ranking: ties share the higher rank */
    arr.forEach(function (x, i) { x.rank = i && arr[i - 1].v === x.v ? arr[i - 1].rank : i + 1; });
    return arr;
  }
  function rankText(doc, arr, code, fmt) {
    var x = arr.filter(function (r) { return r.code === code; })[0];
    if (!x) { return code + ': no value'; }
    return code + ' ' + C.fmtValue(x.v, fmt) + ' · ' + FI.ordinal(x.rank) + ' of ' + arr.length;
  }

  function stripSvg(arr, opts) {
    var W = Math.max(200, opts.width), H = opts.height || 64, fs = 12.5;
    var pl = 8, pr = W - 8, base = H - fs - 10;
    var vals = arr.map(function (r) { return r.v; });
    var lo = Math.min.apply(null, vals.concat([opts.zero ? 0 : Infinity])), hi = Math.max.apply(null, vals);
    if (!(hi > lo)) { hi = lo + 1; }
    function X(v) { return pl + (v - lo) / (hi - lo) * (pr - pl); }
    var o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" class="fi-chart fi-strip" font-family="' + C.TYPE + '" font-size="' + fs + '" role="img" aria-label="' + C.esc(opts.aria) + '">'];
    o.push('<line x1="' + pl + '" x2="' + pr + '" y1="' + base + '" y2="' + base + '" stroke="#000" stroke-width="0.6"/>');
    o.push('<text x="' + pl + '" y="' + (H - 3) + '" fill="#4a4a4a">' + C.esc(C.fmtValue(lo, opts.fmt)) + '</text>');
    o.push('<text x="' + pr + '" y="' + (H - 3) + '" text-anchor="end" fill="#4a4a4a">' + C.esc(C.fmtValue(hi, opts.fmt)) + '</text>');
    /* named ticks: the emphasised country by its code, then the highest and the lowest by name (by code when the
       name does not fit), each only when its label stays inside the strip and clear of the labels already placed */
    var named = [], text = {}, tw = function (t) { return String(t).length * fs * 0.6; };
    function span(r, t) {
      var x = X(r.v), w = tw(t);
      var anchor = x > W - w / 2 - 2 ? 'end' : x < w / 2 + 2 ? 'start' : 'middle';
      var l = anchor === 'end' ? x - w : anchor === 'start' ? x : x - w / 2;
      return { anchor: anchor, l: l, r: l + w };
    }
    function fits(r, t) {
      var a = span(r, t);
      if (a.l < 0 || a.r > W) { return false; }
      return !named.some(function (n) { var b = span(n, text[n.code]); return a.l < b.r + 8 && b.l < a.r + 8; });
    }
    var eRow = arr.filter(function (r) { return r.code === opts.emph; })[0];
    if (eRow) { named.push(eRow); text[eRow.code] = eRow.code; }
    [arr[0], arr[arr.length - 1]].forEach(function (r) {
      if (!r || named.indexOf(r) >= 0) { return; }
      var nm = opts.names && opts.names[r.code] ? String(opts.names[r.code]) : '';
      var t = nm && fits(r, nm) ? nm : fits(r, r.code) ? r.code : '';
      if (!t) { return; }
      text[r.code] = t; named.push(r);
    });
    arr.forEach(function (r) {
      var x = X(r.v);
      var isE = r.code === opts.emph, isN = named.indexOf(r) >= 0, isD = opts.marked.indexOf(r.code) >= 0;
      var y0 = isE ? base - 34 : isN ? base - 22 : isD ? base - 16 : base - 11;
      o.push('<line class="fi-tick' + (isE ? ' fi-tick-e' : isN || isD ? ' fi-tick-d' : '') + '" data-code="' + C.esc(r.code) + '" x1="' + x.toFixed(2) + '" x2="' + x.toFixed(2) + '" y1="' + y0 + '" y2="' + base +
        '" stroke="' + (isE ? C.INK : isN ? '#222' : isD ? '#555' : '#999') + '" stroke-width="' + (isE ? (opts.isUS ? 2.6 : 1.8) : isN ? 1.2 : 1) + '"/>');
      if (isE || isN) {
        o.push('<text class="fi-tick-label" x="' + x.toFixed(2) + '" y="' + (y0 - 3) + '" text-anchor="' + span(r, text[r.code]).anchor + '" fill="#000"' + (isE && opts.isUS ? ' font-weight="bold"' : '') + '>' + C.esc(text[r.code]) + '</text>');
      }
    });
    o.push('<g class="fi-hover" visibility="hidden" aria-hidden="true"><line class="fi-guide" x1="0" x2="0" y1="' + (base - 40) + '" y2="' + base + '" stroke="#000" stroke-width="0.75"/></g>');
    o.push('</svg>');
    return { svg: o.join(''), X: X };
  }

  /* one strip with keyboard / pointer readout */
  function strip(doc, values, label, opts) {
    var fmt = opts.fmt || fmtOf(doc);
    var countryValues = {};
    Object.keys(values || {}).forEach(function (k) { if (k !== 'EU') { countryValues[k] = values[k]; } });
    var arr = ranked(countryValues);
    var e = emph(doc) || 'US';
    var hasE = arr.some(function (r) { return r.code === e; });
    if (!hasE) { var dc = (Array.isArray(doc.default_countries) ? doc.default_countries : []).map(up).filter(function (k) { return arr.some(function (r) { return r.code === k; }); })[0]; e = dc || (arr[0] && arr[0].code); }
    var marked = (Array.isArray(doc.default_countries) ? doc.default_countries : []).map(up);
    var wrap = h('div', { class: 'strip' });
    if (label) { wrap.appendChild(h('p', { class: 'strip-label', text: label })); }
    if (!arr.length) { wrap.appendChild(h('p', { class: 'grey', text: 'No data' })); return wrap; }
    var box = h('div', { class: 'strip-box' });
    wrap.appendChild(box);
    var read = h('p', { class: 'card-foot strip-read' });
    var defaultText = rankText(doc, arr, e, fmt);
    read.textContent = defaultText;
    wrap.appendChild(read);
    var names = namesOf(doc);
    function render() {
      var w = Math.round(box.clientWidth);
      if (!w) { return; }
      var r = stripSvg(arr, { width: w, height: opts.compact ? 56 : 74, emph: e, isUS: hasE && e === 'US', marked: marked, fmt: fmt, zero: true, names: names,
        aria: (label || doc.title || '') + '. ' + arr.length + ' countries. ' + defaultText + '.' });
      box.innerHTML = r.svg;
      var svg = box.querySelector('svg');
      svg.setAttribute('tabindex', '0');
      var idx = -1;
      function show(i) {
        idx = Math.max(0, Math.min(arr.length - 1, i));
        var x = arr[idx];
        var g = svg.querySelector('.fi-hover');
        var gx = r.X(x.v).toFixed(2);
        var gl = g.querySelector('line');
        gl.setAttribute('x1', gx); gl.setAttribute('x2', gx);
        g.setAttribute('visibility', 'visible');
        read.textContent = (names[x.code] ? names[x.code] + ' ' : '') + rankText(doc, arr, x.code, fmt);
        FI.announce(read.textContent);
      }
      svg.addEventListener('keydown', function (ev) {
        var k = ev.key;
        if (k === 'ArrowRight' || k === 'ArrowUp') { show(idx < 0 ? arr.length - 1 : idx - 1); }
        else if (k === 'ArrowLeft' || k === 'ArrowDown') { show(idx < 0 ? 0 : idx + 1); }
        else if (k === 'Home') { show(0); } else if (k === 'End') { show(arr.length - 1); }
        else if (k === 'Escape') { idx = -1; svg.querySelector('.fi-hover').setAttribute('visibility', 'hidden'); read.textContent = defaultText; return; }
        else { return; }
        ev.preventDefault();
      });
      svg.addEventListener('pointermove', function (ev) {
        var b = svg.getBoundingClientRect();
        var px = (ev.clientX - b.left) / b.width * w;
        var best = 0, bd = Infinity;
        arr.forEach(function (x, i) { var d = Math.abs(r.X(x.v) - px); if (d < bd) { bd = d; best = i; } });
        show(best);
      });
      svg.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') { read.textContent = defaultText; svg.querySelector('.fi-hover').setAttribute('visibility', 'hidden'); } });
    }
    requestAnimationFrame(function () { render(); FI.onWidth(box, render); });
    return wrap;
  }

  function crossSection(doc, opts) {
    opts = opts || {};
    var art = h('article', { class: 'card intl-card intl-cross', 'data-id': doc.id || '' });
    head(doc, opts.item, { heading: opts.heading, link: opts.link }).forEach(function (n) { art.appendChild(n); });
    var survey = FI.isObj(doc.values_mostly_harm);
    art.appendChild(strip(doc, doc.values, doc.year ? String(doc.year) : '', opts));
    /* the other response shares and the index components, one tap away */
    var parts = [];
    if (survey) { parts.push(function () { return strip(doc, doc.values_mostly_harm, responseLabel(doc, 'values_mostly_harm'), opts); }); }
    if (!opts.compact && FI.isObj(doc.components)) {
      Object.keys(doc.components).forEach(function (k) {
        var cpt = doc.components[k];
        if (!FI.isObj(cpt) || !FI.isObj(cpt.values)) { return; }
        parts.push(function () { return strip(doc, cpt.values, String(cpt.label || k), { fmt: doc.format }); });
      });
    }
    if (parts.length && !opts.compact) {
      var det = h('details', { class: 'picker parts' }, [h('summary', { text: 'Show parts' })]);
      var built = false;
      det.addEventListener('toggle', function () { if (det.open && !built) { built = true; parts.forEach(function (f) { det.appendChild(f()); }); } });
      art.appendChild(det);
    }
    return art;
  }
  /* the response a values field holds, from the field name (values = the share in the title) */
  function responseLabel(doc, field) {
    if (field === 'values') { return String(doc.title || '').replace(/\s*\(.*\)\s*$/, ''); }
    var t = field.replace(/^values_/, '').replace(/_/g, ' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /* ---------- single-country series: the ordinary card ---------- */
  function seriesCard(doc, item, opts) {
    opts = opts || {};
    FI.store.series[doc.id] = doc;
    if (!FI.store.byId[doc.id]) {
      FI.store.byId[doc.id] = { id: doc.id, file: item.file, stage: item.stage, tier: item.tier, chain: item.chain, population: item.population, measure_kind: item.measure_kind, kind: item.kind };
    }
    return FI.card(doc.id, { eager: true, keySuffix: opts.keySuffix || '', linkBase: opts.linkBase || '' });
  }

  /* compact card for the home page's international row: links to the world page */
  function mini(doc, item) {
    var link = 'world.html#' + encodeURIComponent(item.id);
    if (item.kind === 'intl_cross_section') { return crossSection(doc, { item: item, compact: true, link: link, heading: 'h4' }); }
    if (item.kind === 'intl_series') {
      var c = seriesCard(doc, item, { keySuffix: '-mini' });
      return c.el;
    }
    var art = card(doc, { item: item, link: link, heading: 'h4', compact: true });
    return art;
  }

  window.FIIntl = {
    card: card, picker: picker, pick: pick, crossSection: crossSection, strip: strip, ranked: ranked, rankText: rankText,
    seriesCard: seriesCard, mini: mini, MAX: MAX, keyOf: keyOf, lineMode: lineMode, LINE_MIN: LINE_MIN,
    platforms: platforms, internet: internet, occupation: occupation, unranked: unranked,
    fromQuery: fromQuery, countryQuery: countryQuery,
    focus: function (art, focus, peer) {
      var m = art && art._fiIntl;
      if (!m || keyOf(m.doc) !== 'iso2') { return; }
      m.chosen = select(m.doc, [focus, peer]);
      if (m.syncPicker) { m.syncPicker(); }
      draw(m);
    },
    redrawAll: function () { mounted = mounted.filter(function (m) { return m.box.isConnected; }); mounted.forEach(draw); }
  };
})();
