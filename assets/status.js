/* Friction Index: status page. One summary line; one row per series (title, latest point, state); problems first.
   Each row opens to the lag and the series' checks from data/qa.json: a plain name, the result, and for a warning
   or a failure the periods it points at (plain() and plainDetail() below).
   Staleness uses the same rule as everywhere else (FI.staleInfo). */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store;
  var GLYPH = { snapshot: '·', current: '✓', overdue: '!', failed: '×', waiting: '–', missing: '×' };
  var ORDER = { failed: 0, missing: 1, overdue: 2, waiting: 3, snapshot: 4, current: 5 };

  function stateOf(id, d, run) {
    if (!d) { return 'missing'; }
    if (!run || run.skipped || run.ok == null) { return 'waiting'; }
    if (run && run.ok === false) { return 'failed'; }
    if (store.itemById[id] && !Array.isArray(d.points) && !Array.isArray(d.countries)) { return 'snapshot'; }
    if (FI.staleInfo(id, d).stale) { return 'overdue'; }
    return 'current';
  }
  window.FIStatusState = stateOf;

  /* ---------- plain words for a check ----------
     Name: the check's id with underscores as spaces, or its everyday name below. Result: passed / warning / failed.
     Detail: only for a warning or a failure, the periods it points at ("84 periods: Jan 2020; Feb 2020; Mar 2020; …"):
     the first non-empty list in the check's detail, each item read by its first date. Settings of the check
     (thresholds, transforms, notes) are not shown. */
  var NAME = { schema: 'File format', dates: 'Dates in order', future_dates: 'No future dates', cadence: 'Regular spacing',
    gaps: 'Missing periods', open_period: 'Unfinished periods marked', partial_position: 'Unfinished periods last',
    segment_without_break: 'Definition changes marked', outliers: 'Unusual values', undeclared_break_candidates: 'Sudden shifts',
    stuck_values: 'Repeated values', small_n: 'Small base', n_change: 'Base size changes', staleness: 'Up to date',
    revisions: 'Revised values', vocabulary_shift: 'Wording shift' };
  var RESULT = { pass: 'passed', warn: 'warning', fail: 'failed' };
  function plain(name) {
    var k = FI.str(name);
    if (NAME[k]) { return NAME[k]; }
    var t = k.split(/_+/).filter(Boolean).join(' ');
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }
  function isoT(v) { return typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(v) ? C.parseDate(v.length === 7 ? v + '-01' : v) : null; }
  /* the period an item of a list points at: the item itself, or its first field that is a date */
  function itemT(o) {
    if (!FI.isObj(o)) { return isoT(o); }
    var ks = Object.keys(o);
    for (var i = 0; i < ks.length; i++) { var t = isoT(o[ks[i]]); if (t != null) { return t; } }
    return null;
  }
  function plainDetail(c, cadence) {
    if (!FI.isObj(c) || !FI.isObj(c.detail) || c.status === 'pass') { return ''; }
    var d = c.detail, ks = Object.keys(d);
    for (var i = 0; i < ks.length; i++) {
      var v = d[ks[i]];
      if (!Array.isArray(v) || !v.length) { continue; }
      var seen = {}, ts = [];
      v.forEach(function (o) { var t = itemT(o); if (t != null && !seen[t]) { seen[t] = true; ts.push(t); } });
      if (!ts.length) { continue; }
      /* the list may be cut short in the file: its full count is the n_<list> field when there is one */
      var n = C.toNum(d['n_' + ks[i]]);
      if (n == null || n < ts.length) { n = ts.length; }
      return n + (n === 1 ? ' period: ' : ' periods: ') + ts.slice(0, 3).map(function (t) { return C.periodLabel(t, cadence); }).join('; ') + (n > 3 ? '; …' : '');
    }
    return '';
  }
  /* why the last update did not land, by the form of the recorded reason (the raw log line is not shown) */
  function failText(err) {
    if (/^timeout/i.test(err)) { return 'Last update timed out.'; }
    if (/valid|guard|restored|check/i.test(err)) { return 'Last update did not pass its checks; the earlier data is shown.'; }
    return 'Last update failed.';
  }
  var SKIP = { 'no key': 'Not updated: no access key.', 'time budget': 'Not updated: out of time.' };
  /* a source that allows a set number of requests a month, used up: the pipeline waits for the next month (its skip
     line starts with these words; what follows in the log is not shown) */
  var WAIT = 'waiting for source allowance';
  function skipText(why) {
    if (why.indexOf(WAIT) === 0) { return 'Not updated: ' + WAIT + '.'; }
    return SKIP[why] || 'Not updated.';
  }
  window.FIStatusPlain = { name: plain, detail: plainDetail, skip: skipText };

  function detail(e, d, run, si) {
    var box = h('div', { class: 'st-detail' });
    var lines = [];
    if (stateOf(e.id, d, run) === 'snapshot') { lines.push('Dated file. Check its period and source before comparing with current conditions.'); }
    if (!run) { lines.push('No update report is available for this dataset.'); }
    if (e.schedule) { lines.push('Scheduled ' + e.schedule + '.'); }
    if (d && d.source && d.source.retrieved) { lines.push('Source checked ' + FI.str(d.source.retrieved) + '.'); }
    if (si && si.lag != null) { lines.push('Observation lag is ' + Math.max(0, si.lag) + ' days. The warning threshold is ' + si.max + ' days.'); }
    if (run && run.ok === false && FI.str(run.error)) { lines.push(failText(FI.str(run.error))); }
    if (run && run.skipped) { lines.push(skipText(FI.str(run.skipped))); }
    if (run && C.parseDate(FI.str(run.last_ok)) != null) { lines.push('Last good update ' + C.dateLabel(C.parseDate(run.last_ok)) + '.'); }
    lines.forEach(function (t) { box.appendChild(h('p', { text: t })); });
    box.appendChild(h('p', null, [h('a', { href: 'series.html?id=' + encodeURIComponent(e.id), text: 'Open chart' })]));
    var q = FI.qaOf(e.id);
    var checks = q && Array.isArray(q.checks) ? q.checks.filter(FI.isObj) : [];
    if (!checks.length) {
      box.appendChild(h('p', { text: 'This file has no per-series quality report. Check the source dates and coverage.' }));
    }
    if (checks.length) {
      var rank = { fail: 0, warn: 1, pass: 2 };
      checks = checks.slice().sort(function (a, b) { return (rank[a.status] == null ? 3 : rank[a.status]) - (rank[b.status] == null ? 3 : rank[b.status]); });
      var tb = h('tbody');
      checks.forEach(function (c) {
        tb.appendChild(h('tr', { 'data-rule': FI.str(c.rule) }, [h('td', { text: plain(c.rule) }), h('td', { text: RESULT[c.status] || plain(c.status) }), h('td', { text: plainDetail(c, d ? d.cadence : '') })]));
      });
      box.appendChild(h('table', { class: 'st-checks' }, [h('thead', null, [h('tr', null, [h('th', { scope: 'col', text: 'Check' }), h('th', { scope: 'col', text: 'Result' }), h('th', { scope: 'col', text: 'Detail' })])]), tb]));
    }
    return box;
  }

  function latestText(d, si) {
    if (!d) { return '–'; }
    if (si && si.last) { return C.periodLabel(si.last.t, d.cadence) + (si.last.partial ? ' *' : ''); }
    if (d.year) { return String(d.year); }
    if (d.period && d.period.to) { return C.dateLabel(C.parseDate(d.period.to)); }
    if (Array.isArray(d.countries)) {
      var t = FI.extraRef(d);
      return t == null ? '–' : C.periodLabel(t, d.cadence);
    }
    if (Array.isArray(d.releases) && d.releases.length) { return FI.str(d.releases[d.releases.length - 1].date); }
    if (d.as_of || d.published) { return FI.str(d.as_of || d.published); }
    if (d.items && d.items.length) { return d.items.map(function (x) { return x.date; }).sort().pop(); }
    return '–';
  }
  function rows(docs) {
    var tb = $('#st-series');
    tb.textContent = '';
    var tally = {};
    var list = store.entries.concat(store.items).map(function (e) {
      var d = store.series[e.id] || docs[e.id], run = store.status[e.id] || store.extraStatus[e.id];
      var st = stateOf(e.id, d, run);
      tally[st] = (tally[st] || 0) + 1;
      return { e: e, d: d, run: run, st: st };
    });
    list.sort(function (a, b) { return ORDER[a.st] - ORDER[b.st]; });
    list.forEach(function (r) {
      var e = r.e, d = r.d;
      var si = d ? FI.staleInfo(e.id, d) : null;
      var title = d ? (FI.str(d.title) || e.title || e.id) : e.id;
      var qa = FI.qaOf(e.id);
      var warning = qa && (qa.checks || []).some(function (x) { return x.status === 'warn'; });
      r.warn = !!warning;
      r.search = (title + ' ' + e.id + ' ' + ((d && d.source && d.source.name) || '')).toLowerCase();
      var built = false;
      var det = h('details', { id: e.id }, [h('summary', { text: title })]);
      det.addEventListener('toggle', function () { if (det.open && !built) { built = true; det.appendChild(detail(e, d, r.run, si)); } });
      r.tr = h('tr', { 'data-id': e.id, 'data-state': r.st }, [
        h('td', null, [det, warning ? h('span', { class: 'st-warning', text: 'Check notes' }) : null]),
        h('td', { class: 'num', 'data-k': 'latest', text: latestText(d, si) }),
        h('td', { 'data-k': 'state' }, [h('span', { class: 'st-glyph', 'aria-hidden': 'true', text: GLYPH[r.st] }), ' ' + r.st])
      ]);
      tb.appendChild(r.tr);
    });
    var warnings = list.filter(function (r) { return r.warn; }).length;
    var coverage = store.qa && store.qa.summary && store.qa.summary.series;
    $('#st-coverage').textContent = coverage ? 'Detailed checks cover ' + coverage + ' of ' + list.length +
      ' datasets. ' + warnings + ' have warnings, including unusual changes and missing periods. An asterisk marks a partial period.' :
      'Quality report unavailable. An asterisk marks a partial period.';
    var search = $('#st-search'), show = $('#st-show');
    function filter() {
      var count = 0;
      list.forEach(function (r) {
        var match = !show.value || (show.value === 'warnings' ? r.warn : show.value === 'review' ? !['current', 'snapshot'].includes(r.st) : r.st === show.value);
        r.tr.hidden = !match || !r.search.includes(search.value.toLowerCase().trim());
        if (!r.tr.hidden) { count++; }
      });
      $('#st-count').textContent = count + ' of ' + list.length;
    }
    search.addEventListener('input', filter);
    show.addEventListener('change', filter);
    filter();
    if (location.hash && /^#[A-Za-z0-9_-]+$/.test(location.hash)) {
      var target = document.getElementById(location.hash.slice(1));
      if (target && target.tagName === 'DETAILS') { target.open = true; target.scrollIntoView({ block: 'center' }); }
    }
    return tally;
  }

  function boot() {
    FI.loadCore({ series: true }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      var docs = {};
      return Promise.all(store.items.map(function (e) {
        return FI.loadJSON(FI.ROOT + e.file).then(function (doc) { docs[e.id] = doc; });
      })).then(function () {
      var tally = rows(docs);
      var gen = store.statusDoc && C.parseDate(FI.str(store.statusDoc.generated));
      var parts = [];
      if (gen != null) { parts.push('Updated ' + C.dateLabel(gen).replace(/, \d{4}$/, '')); }
      ['current', 'overdue', 'failed', 'missing', 'waiting', 'snapshot'].forEach(function (k) { if (tally[k]) { parts.push(tally[k] + ' ' + (k === 'snapshot' && tally[k] !== 1 ? 'snapshots' : k)); } });
      $('#status-summary').textContent = parts.join(' · ');
      document.documentElement.classList.add('fi-ready');
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
