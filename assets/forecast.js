/* Friction Index: forecast.html. A published forecast beside what has been measured since. Three files:
     data/forecasts/ai2027.json            the forecast's dated paths, as first captured (never edited)
     data/analysis/forecast_vs_actual.json  each passed forecast point beside the measured series; the label
                                            ("ahead of forecast", ...) and the lead or lag in months are computed there
     data/forecasts/ai2027_grading.json    the authors' own grades, as in their sheet
   and the measured series each path names. This page computes nothing of its own: a readout is the figure in the
   comparison file, and where that file withholds a label or a lead, the page shows the file's reason, not a number.
   No word here judges the forecast. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store, B = window.FIBrief;
  var IDS = { forecast: 'ai2027', compare: 'forecast_vs_actual', grading: 'ai2027_grading' };
  var YEAR = 365.25 * FI.DAY;

  function words(code) { return FI.str(code).replace(/_/g, ' '); }
  function item(id) { return store.itemById[id] || null; }
  /* "AI 2027 (AI Futures Project)": the work, then its publisher, from the file's source and publisher fields */
  function workName(doc) {
    var pub = FI.str(doc.publisher), name = FI.isObj(doc.source) ? FI.str(doc.source.name) : '';
    if (pub && name.indexOf(pub + ', ') === 0) { return name.slice(pub.length + 2) + ' (' + pub + ')'; }
    return name || FI.str(doc.title);
  }
  function licenceText(path) {
    return FI.licenceIds(path).map(function (x) { return /^no-licence/.test(x) ? x.replace(/-/g, ' ') : x; });
  }
  function srcLink(src, text) {
    var url = FI.isObj(src) ? FI.safeUrl(src.url) : null;
    return url ? h('a', { href: url, rel: 'noopener noreferrer', text: text }) : document.createTextNode(text);
  }
  function monthsText(v) {
    var a = Math.abs(v);
    return C.fmtValue(a, { kind: 'number', decimals: 1 }) + (a === 1 ? ' month' : ' months');
  }

  function key() {
    var ul = $('#fc-key');
    [['Forecast', '6 4', true], ['Measured', '', false]].forEach(function (k) {
      var li = h('li', { class: 'fc-key-i' });
      var ink = k[2] ? '#555' : C.INK;
      li.insertAdjacentHTML('beforeend', '<svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true" focusable="false" stroke="' + ink + '"><line x1="1" x2="33" y1="6" y2="6" stroke-width="' + (k[2] ? 1.4 : 2.2) + '"' +
        (k[1] ? ' stroke-dasharray="' + k[1] + '"' : '') + '/>' + (k[2] ? '<circle cx="17" cy="6" r="3" fill="#fff"/>' : '<rect x="14" y="3" width="6" height="6" fill="' + ink + '"/>') + '</svg> ');
      li.appendChild(document.createTextNode(k[0]));
      ul.appendChild(li);
    });
  }

  /* measured as a share of the forecast: the comparison file's ratio, now and at each forecast date that has passed.
     Where the file says the measured figure is a lower bound, so does the share. */
  function pct(r) { return C.fmtValue(Math.round(r * 100), { kind: 'number', decimals: 0 }) + '%'; }
  function scoreCell(cmp, actual) {
    var L = cmp && FI.isObj(cmp.latest) ? cmp.latest : null, r = L ? C.toNum(L.ratio) : null;
    if (r == null) { return null; }
    var floor = FI.str(L.label_withheld) === 'actual_is_lower_bound';
    var c = h('div', { class: 'fc-sc', 'data-path': FI.str(cmp.path), 'data-ratio': String(r) });
    c.appendChild(h('h3', { class: 'fc-sc-h', text: FI.str(cmp.title) }));
    var at = C.parseDate(L.actual_t), lead = C.toNum(L.lead_months);
    var fig = h('p', { class: 'fc-sc-fig' }, [B.numeral(pct(r), 'fc-pct')]);
    fig.appendChild(h('span', { class: 'fc-sc-side' }, [h('b', { text: (floor ? 'or more ' : '') + 'of forecast' }),
      (at != null ? C.periodLabel(at, actual ? actual.cadence : 'monthly') : '') + (lead != null && FI.str(L.label) ? ' · ' + monthsText(lead) + ' ' + FI.str(L.label).replace(/ of forecast$| forecast$/, '') : '')]));
    c.appendChild(fig);
    var past = (Array.isArray(cmp.rows) ? cmp.rows : []).filter(function (x) { return FI.isObj(x) && !x.before_publication && C.toNum(x.ratio) != null && C.parseDate(x.t) != null; });
    if (past.length) {
      var ul = h('ul', { class: 'fc-sc-past', 'aria-label': 'At earlier forecast dates' });
      past.forEach(function (x) { ul.appendChild(h('li', null, [C.periodLabel(C.parseDate(x.t), 'monthly') + ' ', h('b', { text: pct(C.toNum(x.ratio)) })])); });
      c.appendChild(ul);
    }
    return c;
  }

  /* one path: its name, the comparison file's readout, the chart, the comparison file's flags */
  function pathCell(path, cmp, actual, host) {
    var fmt = FI.isObj(path.format) ? path.format : {};
    var shared = (Array.isArray(path.points) ? path.points : []).filter(function (p) { return FI.isObj(p) && !p.branch && C.parseDate(p.t) != null && C.toNum(p.v) != null; })
      .map(function (p) { return { t: C.parseDate(p.t), v: C.toNum(p.v), future: C.parseDate(p.t) > FI.TODAY }; }).sort(function (a, b) { return a.t - b.t; });
    if (shared.length < 2) { return false; }
    var c = h('div', { class: 'bx-cell fc-cell', 'data-path': FI.str(path.id) });
    var aid = cmp ? FI.str(cmp.actual) : '';
    c.appendChild(h('h3', { class: 'bx-cell-h', text: FI.str(path.title) }));
    var L = cmp && FI.isObj(cmp.latest) ? cmp.latest : null;
    var fig = h('p', { class: 'bx-fig fc-fig' });
    var lead = L ? C.toNum(L.lead_months) : null, label = L ? FI.str(L.label) : '';
    if (lead != null && label) {
      /* the comparison file's own figures: months, and its label */
      fig.appendChild(B.numeral(monthsText(lead), 'fc-lead'));
      fig.appendChild(h('span', { class: 'bx-fig-side' }, [h('b', { class: 'fc-label', text: label })]));
      fig.setAttribute('data-lead', String(lead));
    } else if (label) {
      fig.appendChild(h('span', { class: 'bx-fig-side fc-only-label' }, [h('b', { class: 'fc-label', text: label }),
        L && L.lead_withheld ? h('span', { class: 'fc-withheld', text: 'months not given: ' + words(L.lead_withheld) }) : null]));
    } else if (L) {
      fig.appendChild(h('span', { class: 'bx-fig-side fc-only-label' }, [h('b', { class: 'fc-withheld', text: 'not compared: ' + words(L.label_withheld || L.lead_withheld || 'no label') })]));
      fig.setAttribute('data-withheld', FI.str(L.label_withheld || L.lead_withheld));
    }
    c.appendChild(fig);
    var read = h('p', { class: 'bx-read' });
    function defaults() {
      read.textContent = '';
      if (!L || C.toNum(L.actual) == null) { return; }
      var at = C.parseDate(L.actual_t);
      read.appendChild(document.createTextNode('Measured '));
      read.appendChild(h('b', { class: 'fc-actual', text: B.shortValue(L.actual, fmt) }));
      read.appendChild(document.createTextNode((at != null ? ' in ' + C.periodLabel(at, actual ? actual.cadence : 'monthly') : '') + ' · forecast for then '));
      read.appendChild(h('b', { class: 'fc-forecast', text: C.toNum(L.forecast) != null ? B.shortValue(L.forecast, fmt) : '–' }));
    }
    defaults();
    c.appendChild(read);
    var box = h('div', { class: 'bx-chart fc-chart', id: 'fc-chart-' + FI.str(path.id) });
    c.appendChild(box);
    /* how alike the two lines are, as the forecast file flags it */
    var cp = FI.isObj(path.compare) ? path.compare : {};
    var tagList = [];
    if (FI.str(cp.actual_scope)) { tagList.push('measured series: ' + words(cp.actual_scope)); }
    (Array.isArray(cp.flags) ? cp.flags : []).forEach(function (f) { tagList.push(words(f)); });
    if (tagList.length) {
      var ul = h('ul', { class: 'bx-tags fc-flags' });
      tagList.forEach(function (t) { ul.appendChild(h('li', { class: 'bx-tag', text: t })); });
      c.appendChild(ul);
    }
    if (actual && store.byId[aid]) {
      c.appendChild(h('p', { class: 'bx-src fc-measured' }, ['Measured: ', h('a', { href: 'series.html?id=' + encodeURIComponent(aid), text: FI.str(actual.title) }),
        FI.isObj(actual.source) ? ' · ' + FI.shortSource(FI.str(actual.source.name)) : '']));
    }
    host.appendChild(c);

    var x0 = shared[0].t, x1 = shared[shared.length - 1].t;
    var meas = actual ? C.cleanPoints(actual).filter(function (p) { return p.v != null && p.v > 0; }).map(function (p) {
      /* a point is placed at the end of its period, the date the comparison file reads it at */
      var pe = C.periodEnd(p.t, actual.cadence);
      return { t: pe != null ? pe - FI.DAY : p.t, v: p.v, partial: p.partial, t0: p.t };
    }) : [];
    var from = x0 - YEAR;
    meas = meas.filter(function (p) { return p.t >= from && p.t <= x1; });
    if (meas.length) { x0 = Math.min(x0, meas[0].t); }
    var vals = shared.concat(meas).map(function (p) { return p.v; });
    var log = Math.max.apply(null, vals) / Math.min.apply(null, vals) >= 10;
    c.setAttribute('data-scale', log ? 'log' : 'linear');
    var lines = [
      { id: 'forecast', label: 'Forecast', cls: 'fc-forecast-line', dash: '6 4', width: 1.4, shape: 'circle', marks: 'all', hollow: true, pts: shared },
      { id: 'measured', label: 'Measured', cls: 'fc-measured-line', width: 2.2, shape: 'square', marks: 'last', pts: meas }
    ];
    B.mount(box, function (w, hg) {
      var r = B.chart(lines, { width: w, height: hg, fmt: fmt, log: log, zero: !log, domain: [x0, x1], today: FI.TODAY,
        ariaLabel: FI.str(path.title) + ': forecast path to ' + C.periodLabel(x1, 'monthly') + ' and the measured line' + (log ? ', logarithmic scale' : '') });
      r.onRead = function (t, rows) {
        if (t == null) { defaults(); return; }
        read.textContent = '';
        read.appendChild(h('b', { text: C.periodLabel(t, 'monthly') + ' ' }));
        rows.forEach(function (x, i) { read.appendChild(document.createTextNode((i ? ' · ' : '') + x.line.label + ' ' + B.shortValue(x.p.v, fmt))); });
      };
      return r;
    });
    return true;
  }

  /* a number of the authors' sheet, as it is: large ones short, very large ones as a power of ten */
  function sheetNum(v) {
    v = C.toNum(v);
    if (v == null) { return '–'; }
    var a = Math.abs(v);
    if (a >= 1e15) { var e = Math.floor(Math.log10(a)); var sup = String(e).split('').map(function (d) { return '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079'.charAt(+d); }).join('');
      return String(parseFloat((v / Math.pow(10, e)).toPrecision(3))) + '×10' + sup; }
    if (a >= 1e4) { return B.shortNum(v); }
    return String(parseFloat(v.toPrecision(4)));
  }

  function grading(doc) {
    var sec = $('#graded');
    if (!FI.isObj(doc) || !Array.isArray(doc.rows) || !doc.rows.length) { sec.hidden = true; return false; }
    var by = FI.isObj(doc.graded_by) ? doc.graded_by : {};
    /* the heading says who graded; it is drawn only when the file says the authors did */
    if (by.role !== 'forecast_authors') { $('#graded-h').textContent = 'Graded by ' + (FI.str(by.name) || 'others'); }
    $('#graded-sub').textContent = FI.str(by.name);
    $('#fc-table').setAttribute('aria-label', FI.str(doc.title));
    var cols = FI.isObj(doc.columns) ? doc.columns : {};
    var show = [['label', false], ['period', false], ['predicted', true], ['actual', true], ['pace', true]];
    var tr = h('tr');
    show.forEach(function (k) { tr.appendChild(h('th', { scope: 'col', class: (k[1] ? 'num ' : '') + (k[0] === 'period' || k[0] === 'predicted' || k[0] === 'actual' ? 'fc-wide' : ''), text: FI.str(cols[k[0]]) || k[0] })); });
    $('#fc-thead').appendChild(tr);
    var tb = $('#fc-rows');
    doc.rows.forEach(function (r) {
      if (!FI.isObj(r)) { return; }
      var row = h('tr', { 'data-path': FI.str(r.path) || null });
      row.appendChild(h('th', { scope: 'row' }, [FI.str(r.label), h('span', { class: 'fc-sub fc-narrow', text: (FI.str(cols.predicted) || 'predicted') + ' ' + sheetNum(r.predicted) + ' · ' + (FI.str(cols.actual) || 'actual') + ' ' + sheetNum(r.actual) })]));
      row.appendChild(h('td', { class: 'fc-wide', text: FI.str(r.period) }));
      row.appendChild(h('td', { class: 'num fc-wide', text: sheetNum(r.predicted) }));
      row.appendChild(h('td', { class: 'num fc-wide', text: sheetNum(r.actual) }));
      row.appendChild(h('td', { class: 'num fc-pace', text: C.toNum(r.pace) == null ? '–' : C.fmtValue(r.pace, { kind: 'number', decimals: 2 }) }));
      tb.appendChild(row);
    });
    var ag = Array.isArray(doc.aggregates) ? doc.aggregates.filter(FI.isObj) : [];
    if (ag.length) {
      $('#fc-agg').hidden = false;
      ag.forEach(function (a) {
        $('#fc-agg-rows').appendChild(h('tr', null, [h('th', { scope: 'row', text: FI.str(a.label) }),
          h('td', { class: 'num', text: C.toNum(a.mean) == null ? '–' : C.fmtValue(a.mean, { kind: 'number', decimals: 2 }) }),
          h('td', { class: 'num', text: C.toNum(a.median) == null ? '–' : C.fmtValue(a.median, { kind: 'number', decimals: 2 }) }),
          h('td', { class: 'num', text: C.toNum(a.n) == null ? '–' : String(a.n) })]));
      });
    }
    var it = item(IDS.grading);
    var p = h('p', { class: 'bx-src' }, ['Source: ', srcLink(doc.source, FI.shortSource(FI.isObj(doc.source) ? FI.str(doc.source.name) : ''))]);
    licenceText(it ? it.file : '').forEach(function (t) { p.appendChild(document.createTextNode(' · ')); p.appendChild(h('span', { class: 'fc-licence', text: t })); });
    $('#graded-src').appendChild(p);
    return true;
  }

  function boot() {
    FI.loadCore({ series: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); B.ready(); return; }
      function extra(id) { var it = item(id); return it ? FI.loadJSON(FI.ROOT + it.file) : Promise.resolve(null); }
      return Promise.all([extra(IDS.forecast), extra(IDS.compare), extra(IDS.grading)]).then(function (res) {
        var fc = res[0], cmp = res[1];
        if (!FI.isObj(fc) || !Array.isArray(fc.paths)) { $('#paths').hidden = true; grading(res[2]); B.ready(); return; }
        var cmpOf = {};
        (FI.isObj(cmp) && Array.isArray(cmp.paths) ? cmp.paths : []).forEach(function (p) { if (FI.isObj(p)) { cmpOf[FI.str(p.path)] = p; } });
        var ids = [];
        Object.keys(cmpOf).forEach(function (k) { var a = FI.str(cmpOf[k].actual); if (store.byId[a] && ids.indexOf(a) < 0) { ids.push(a); } });
        return FI.loadSeries(ids).then(function () {
          key();
          $('#paths-h').textContent = workName(fc);
          var pub = FI.str(fc.published), pt = /^\d{4}-\d{2}$/.test(pub) ? C.parseDate(pub + '-01') : C.parseDate(pub);
          $('#paths-sub').textContent = pt != null ? 'published ' + C.periodLabel(pt, 'monthly') : '';
          var host = $('#fc-paths'), n = 0;
          /* the comparison file's order when it has one, else the forecast file's */
          fc.paths.forEach(function (p) {
            if (!FI.isObj(p)) { return; }
            var cp = cmpOf[FI.str(p.id)] || null;
            var act = cp ? store.series[FI.str(cp.actual)] || null : null;
            if (pathCell(p, cp, act, host)) { n++; var sc = scoreCell(cp, act); if (sc) { $('#fc-score').appendChild(sc); } }
          });
          if (!n) { $('#paths').hidden = true; }
          if (!$('#fc-score').children.length) { $('#fc-score').hidden = true; }
          var it = item(IDS.forecast);
          var src = h('p', { class: 'bx-src' }, ['Source: ', srcLink(fc.source, workName(fc))]);
          licenceText(it ? it.file : '').forEach(function (t) { src.appendChild(document.createTextNode(' · ')); src.appendChild(h('span', { class: 'fc-licence', text: t })); });
          var cap = C.parseDate(FI.str(fc.baseline_captured));
          if (cap != null) { src.appendChild(document.createTextNode(' · read ' + C.dateLabel(cap) + (fc.frozen === true ? ', kept as read' : ''))); }
          $('#paths-src').appendChild(src);
          grading(res[2]);
          B.jump([{ id: 'paths', label: FI.str(fc.title).replace(/\s+forecast paths$/i, '') || 'Paths' }, { id: 'graded', label: 'Authors\u2019 grades' }]);
          B.ready();
          if (/^#(paths|graded)$/.test(location.hash)) { var el = document.getElementById(location.hash.slice(1)); if (el) { el.scrollIntoView({ block: 'start' }); } }
        });
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); B.ready(); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
