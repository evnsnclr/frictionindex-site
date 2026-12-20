/* Selected provider access dates and descriptive, equal-month comparisons. */
(function () {
  'use strict';
  const FI = window.FI, C = FI.C, h = FI.h, $ = FI.$;
  const measure = {
    capability: ['tl_eci_frontier', 'Frontier capability', 'Highest published Epoch Capabilities Index score by month end. A score in points, independent of how many people have access.'],
    jobs: ['intl_indeed_ai_postings', 'Job ads mentioning AI', 'Share of Indeed postings using broad AI terms, including machine learning and data science. A posting can appear without a hire.'],
    record: ['resp_crec_ai', 'AI in the US Congressional Record', 'Share of items containing “artificial intelligence”, including procedural listings.'],
    bills: ['law_federal_ai_bills', 'US proposals mentioning AI', 'Bills and resolutions introduced each month with “artificial intelligence” in their initial text.'],
    questions: ['intl_uk_written_questions_ai', 'UK written questions', 'Share with “artificial intelligence” in the heading, question or answer. Assigned to the month tabled.'],
    speeches: ['intl_uk_spoken_contributions_ai', 'UK parliamentary speech', 'Share of spoken contributions containing “artificial intelligence” in Hansard.'],
    cases: ['imp_court_ai_fabrications_us', 'Reported US court decisions', 'Decisions indexed by Damien Charlotin concerning fabricated filing content. Reporting lags affect recent months.'],
    attention: ['att_hn_ai_stories', 'Hacker News attention', 'Monthly number of story titles using the word AI. Platform activity and total posting volume vary.'],
    incidents: ['imp_aiid_incidents', 'Reported AI incidents', 'Worldwide incidents indexed in the AI Incident Database, by incident month. Inclusion depends on reporting and review.']
  };
  const views = {
    overview: ['capability', 'jobs', 'record', 'cases'],
    policy: ['capability', 'bills', 'record', 'questions', 'speeches'],
    jobs: ['capability', 'jobs', 'jobs', 'jobs'],
    attention: ['capability', 'attention', 'incidents', 'cases']
  };
  const docs = Object.create(null), query = new URLSearchParams(location.search);
  let milestones = [], plots = [], current;
  const model = $('#tl-model'), view = $('#tl-view'), span = $('#tl-span'), market = $('#tl-market');
  function month(t, offset) {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1);
  }
  function label(t) { return C.periodLabel(t, 'monthly'); }
  function fmt(d, v) { return v == null ? '—' : C.fmtValue(v, d.format); }
  function compare(doc, stamp, n, country) {
    const line = country ? (doc.countries || []).find(c => c.iso2 === country) : doc;
    const points = C.cleanPoints({ points: line && line.points, breaks: doc.breaks });
    const byDate = new Map(points.map(p => [p.t, p]));
    const window = [];
    for (let i = -12; i <= 12; i++) {
      const t = month(stamp, i);
      window.push({ t, i, p: byDate.get(t) });
    }
    const selected = window.filter(x => Math.abs(x.i) <= n && x.i);
    const before = selected.slice(0, n), after = selected.slice(n);
    const complete = a => a.every(x => x.p && x.p.v != null && !x.p.partial && !x.p.dd);
    function mean(a) { return complete(a) ? a.reduce((v, x) => v + x.p.v, 0) / n : null; }
    const result = { window, a: mean(before), b: mean(after), diff: null };
    const segments = new Set(selected.filter(x => x.p).map(x => x.p.seg));
    if (segments.size > 1 || selected.some(x => x.p && x.p.dd)) {
      result.a = result.b = null;
      result.reason = 'The definition changed in this window.';
    } else if (result.a == null || result.b == null) {
      const available = side => side.filter(x => x.p && x.p.v != null && !x.p.partial).length;
      result.reason = 'Complete months before ' + available(before) + '/' + n + ', after ' + available(after) + '/' + n + '.';
    } else {
      result.diff = result.b - result.a;
    }
    return result;
  }
  function precise(doc, p) {
    if (!p || p.v == null) { return '—'; }
    const text = p.v.toLocaleString('en-US', { maximumFractionDigits: 8 });
    return text + (doc.format.kind === 'percent' ? '%' : doc.measure_kind === 'index' ? ' pts' : '') +
      (p.partial ? ' (partial)' : '');
  }
  let cursor = null;
  function inspect(index, announce) {
    cursor = index;
    const readout = [];
    plots.forEach(({ row, box }) => {
      const marker = box.querySelector('.tl-cursor');
      if (!marker) { return; }
      marker.setAttribute('visibility', index == null ? 'hidden' : 'visible');
      if (index == null) { return; }
      const { p, t } = row.result.window[index + 12];
      const width = box.querySelector('svg').viewBox.baseVal.width;
      const x = 56 + (width - 62) * (index + 12.5) / 25;
      const rule = marker.querySelector('line'), tag = marker.querySelector('text');
      rule.setAttribute('x1', x);
      rule.setAttribute('x2', x);
      tag.setAttribute('x', index > 0 ? width - 6 : 4);
      tag.setAttribute('text-anchor', index > 0 ? 'end' : 'start');
      tag.textContent = label(t) + ' · ' + precise(row.doc, p);
      readout.push(row.title + ' ' + precise(row.doc, p));
    });
    if (announce && index != null && plots.length) {
      FI.announce(label(month(plots[0].stamp, index)) + '. ' + readout.join('. '));
    }
  }

  function exportWindow() {
    const columns = ['milestone', 'access_date', 'audience', 'access_source', 'id', 'measure', 'market',
      'month', 'offset', 'months_each_side', 'position', 'value', 'unit', 'partial', 'count', 'n',
      'included_in_mean', 'paired_difference_available', 'source', 'source_url', 'retrieved', 'licence'];
    const data = [columns];
    plots.forEach(({ row, n }) => {
      const d = row.doc, src = d.source || {};
      row.result.window.forEach(({ p, t, i }) => {
        const position = i === 0 ? 'access month' : Math.abs(i) > n ? 'outside' : i < 0 ? 'before' : 'after';
        const used = (position === 'before' && row.result.a != null) || (position === 'after' && row.result.b != null);
        data.push([current.name, current.date, current.access, current.source, d.id, row.title, row.code,
          new Date(t).toISOString().slice(0, 10), i, n, position, p && p.v,
          d.format.kind === 'percent' ? 'percent' : d.measure_kind === 'index' ? 'points' : 'count',
          p && p.partial, p && p.count, p && p.n, used, row.result.diff != null,
          src.name, src.url, src.retrieved, src.license]);
      });
    });
    FI.download('friction-' + current.id + '-' + view.value + '-' + span.value + 'm.csv',
      data.map(r => r.map(FI.csvCell).join(',')).join('\n') + '\n', 'text/csv');
  }

  function plot({ box, row, stamp, n }) {
    const d = row.doc, data = row.result.window;
    const values = data.map(x => x.p && x.p.v).filter(v => v != null);
    const w = Math.floor(box.getBoundingClientRect().width);
    if (!w) { return; }
    box.textContent = '';
    if (!values.length) {
      box.append(h('p', { class: 'tl-empty', text: 'No observations in these months.' }));
      return;
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' 143');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', row.title + ', ' + label(data[0].t) + ' through ' + label(data[24].t) +
      '. ' + values.length + ' monthly values from ' + fmt(d, Math.min(...values)) + ' to ' +
      fmt(d, Math.max(...values)) + '. Exact figures in the monthly table.');
    function mark(tag, attrs, value) {
      const node = document.createElementNS(svg.namespaceURI, tag);
      Object.keys(attrs).forEach(k => node.setAttribute(k, attrs[k]));
      if (value != null) { node.textContent = value; }
      svg.append(node);
      return node;
    }
    const top = 20, bottom = 109, left = 56, right = w - 6, step = (right - left) / 25;
    // Calendar months get equal widths. The access date sits within its calendar month.
    const x = i => left + step * (i + 12.5);
    const lo = Math.min(...values), hi = Math.max(...values);
    const delta = hi - lo || Math.max(1, hi * 0.04);
    const low = Math.max(0, lo - delta * 0.11), high = hi + delta * 0.11;
    const y = v => bottom - (v - low) / (high - low) * (bottom - top);
    function dateX(t) {
      const i = data.findIndex(m => t >= m.t && t < month(m.t, 1));
      if (i < 0) { return null; }
      return left + step * (i + (t - data[i].t) / (month(data[i].t, 1) - data[i].t));
    }
    function line(x1, y1, x2, y2, stroke, width) {
      mark('line', { x1, y1, x2, y2, stroke, 'stroke-width': width || 1 });
    }
    mark('rect', { x: x(0) - step / 2, y: 6, width: step, height: bottom - 6, fill: '#dceaf4' });
    for (const value of new Set([lo, hi])) {
      line(left, y(value), right, y(value), '#d0d0d0');
      mark('text', { x: left - 7, y: y(value) + 4, 'text-anchor': 'end' }, fmt(d, value));
    }
    milestones.forEach(m => {
      const t = C.parseDate(m.date), xx = dateX(t);
      if (xx != null && stamp !== t) {
        line(xx, 5, xx, 14, '#777');
      }
    });
    line(dateX(stamp), 0, dateX(stamp), bottom + 3, '#0f4c81', 2);
    mark('text', { x: left, y: 133 }, label(data[0].t));
    mark('text', { x: x(0), y: 133, 'text-anchor': 'middle', class: 'tl-access-label' }, label(stamp));
    mark('text', { x: right, y: 133, 'text-anchor': 'end' }, label(data[24].t));
    let prev = null;
    data.forEach(({ p, t, i }) => {
      if (!p || p.v == null) { prev = null; return; }
      if (prev && prev.seg === p.seg && !p.partial && !prev.partial) {
        line(x(i - 1), y(prev.v), x(i), y(p.v), '#222', 1.6);
      }
      const use = i && Math.abs(i) <= n && (i < 0 ? row.result.a : row.result.b) != null;
      const dot = mark('circle', { cx: x(i), cy: y(p.v), r: use || p.partial ? 3.2 : 2,
        fill: p.partial ? 'white' : use ? '#0f4c81' : '#222', stroke: p.partial ? '#111' : 'none', 'stroke-width': 1.4 });
      const tip = document.createElementNS(svg.namespaceURI, 'title');
      tip.textContent = label(t) + ' · ' + precise(d, p);
      dot.append(tip);
      prev = p;
    });
    // The same month is inspected in every plot, including when navigating by keyboard.
    const group = mark('g', { class: 'tl-cursor', 'aria-hidden': 'true', visibility: 'hidden' });
    group.append(mark('line', { y1: top - 4, y2: bottom, stroke: '#333', 'stroke-dasharray': '3 3' }),
      mark('text', { y: 13 }));
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('aria-describedby', 'tl-key');
    function move(ev) {
      const bounds = svg.getBoundingClientRect();
      const v = Math.floor(((ev.clientX - bounds.left) * w / bounds.width - left) / step) - 12;
      inspect(Math.max(-12, Math.min(12, v)), false);
    }
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') { inspect(null); } });
    svg.addEventListener('focus', () => { if (cursor == null) { inspect(0, true); } });
    svg.addEventListener('blur', () => inspect(null));
    svg.addEventListener('keydown', ev => {
      const i = cursor || 0;
      const steps = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: -12, End: 12, Escape: null };
      if (!Object.prototype.hasOwnProperty.call(steps, ev.key)) { return; }
      ev.preventDefault();
      inspect(ev.key === 'Escape' ? null : Math.max(-12, Math.min(12, steps[ev.key])), true);
    });
    box.append(svg);
  }

  function summary(r) {
    const dl = h('dl', { class: 'tl-result' });
    const result = r.result;
    const f = r.doc.format || {};
    const prec = f.kind === 'percent' ? 2 : 1;
    const format = { kind: f.kind === 'percent' ? 'percent' : 'number', decimals: prec, suffix: f.kind === 'percent' ? '%' : '' };
    function entry(key, val, diff) {
      dl.append(h('dt', { text: key, class: diff ? 'tl-diff' : '' }), h('dd', { text: val, class: diff ? 'tl-diff' : '' }));
    }
    entry('Before', fmt({ format }, result.a));
    entry('After', fmt({ format }, result.b));
    const unit = r.doc.measure_kind === 'index' ? ' pts' : '';
    let change = result.diff == null ? '—' : C.diffText(result.b, result.a, format);
    if (change !== '—' && change !== 'no change') { change += unit; }
    entry('Difference', change, true);
    if (result.reason) { dl.append(h('dt', { class: 'tl-reason', text: result.reason })); }
    return dl;
  }

  function table(rows, stamp) {
    const table = $('#tl-table');
    table.textContent = '';
    const header = h('tr', null, [h('th', { scope: 'col', text: 'Month' })]);
    rows.forEach(r => header.append(h('th', { scope: 'col', text: r.title })));
    table.append(h('thead', null, [header]));
    const body = h('tbody');
    for (let i = -12; i <= 12; i++) {
      const tr = h('tr', { class: i ? '' : 'tl-selected' }, [h('th', { scope: 'row', text: label(month(stamp, i)) + (i ? '' : ' · launch') })]);
      rows.forEach(r => {
        const p = r.result.window[i + 12].p;
        tr.append(h('td', { text: precise(r.doc, p) }));
      });
      body.append(tr);
    }
    table.append(body);
  }

  let windowsData;
  const timing = $('#tl-timing');
  function showDates() {
    const catalog = ((FI.store.releaseDoc || {}).releases || []).find(r => r.name === current.catalog_model);
    timing.hidden = !catalog || catalog.date === current.date;
    if (timing.hidden) { timing.open = false; return; }
    $('#tl-timing-summary').textContent = 'Compare attention using the ' + C.dateLabel(C.parseDate(catalog.date)) +
      ' catalog date for ' + catalog.name;
    if (timing.open) { timingTable(); }
  }

  function saveTiming() {
    const url = new URL(location.href);
    if (!timing.hidden && timing.open) { url.searchParams.set('timing', '1'); }
    else { url.searchParams.delete('timing'); }
    history.replaceState(null, '', url.pathname + url.search);
  }

  async function timingTable() {
    const id = current.id;
    const target = $('#tl-impact');
    target.textContent = 'Loading daily counts…';
    try {
      if (!windowsData) { windowsData = FI.loadJSON(FI.ROOT + 'data/analysis/release_windows.json'); }
      const study = await windowsData;
      if (current.id !== id) { return; }
      const pair = (study.date_comparisons || []).find(d => d.id === id && d.access_date === current.date);
      if (!pair) { target.textContent = 'This pair has no complete comparison yet.'; return; }
      const cells = { hn_ai_stories_daily: 'Hacker News titles using “AI”',
        wiki_agi_views_daily: 'Wikipedia views of artificial general intelligence',
        wiki_ai_risk_views_daily: 'Wikipedia views of existential risk from AI' };
      const table = h('table', { class: 'timing-table' }), body = h('tbody'), head = h('tr');
      head.append(h('th', { scope: 'col', text: 'Daily measure' }));
      const csv = [['model', 'milestone', 'basis', 'day_zero_utc', 'measure', 'prior_14_days', 'first_14_days',
        'change_percent', 'date_source', 'measure_source', 'measure_license']];
      const tags = ['catalog', 'access'];
      tags.forEach(key => head.append(h('th', { scope: 'col' }, [
        key === 'catalog' ? 'Epoch catalog' : 'Provider access', h('br'),
        h('time', { datetime: pair[key + '_date'], text: C.dateLabel(C.parseDate(pair[key + '_date'])) })
      ])));
      study.series.forEach(s => {
        if (!pair.totals[s.id]) { return; }
        const row = h('tr');
        row.append(h('th', { scope: 'row' }, [h('a', { href: 'series.html?id=' + encodeURIComponent(s.card), text: cells[s.id] || s.label })]));
        tags.forEach(key => {
          const td = h('td'), values = pair.totals[s.id][key];
          const [before, after] = values || [null, null];
          const pct = before > 0 && after != null ? 100 * (after / before - 1) : null;
          if (!values) { td.textContent = 'Incomplete'; }
          else {
            td.append(h('strong', { text: pct == null ? 'No baseline' :
              (pct > 0 ? '+' : pct < 0 ? '−' : '') + Math.abs(pct).toFixed(1) + '%' }),
              h('span', { text: before.toLocaleString('en-US') + ' → ' + after.toLocaleString('en-US') }));
          }
          row.append(td);
          csv.push([pair.model, pair.id, key, pair[key + '_date'], s.id, before, after, pct,
            key === 'catalog' ? FI.store.releaseDoc.source.url : pair.source, s.source.url, s.source.license]);
        });
        body.append(row);
      });
      table.append(h('thead', null, [head]), body);
      const button = h('button', { class: 'btn', type: 'button', text: 'Download 14-day totals' });
      button.addEventListener('click', () => FI.download('friction-' + id + '-dates.csv',
        csv.map(r => r.map(FI.csvCell).join(',')).join('\n') + '\n', 'text/csv'));
      const other = h('p', { class: 'timing-links' }, ['Compare another model ']);
      study.date_comparisons.filter(d => d.id !== id).forEach((d, i) => {
        if (i) { other.append(' · '); }
        other.append(h('a', { href: '?model=' + encodeURIComponent(d.id) + '&timing=1', text: d.model }));
      });
      target.replaceChildren(table, button, other);
    } catch (e) {
      windowsData = null;
      if (current.id === id) { target.textContent = 'The daily comparisons are unavailable. The monthly charts are separate.'; }
    }
  }

  function render(changeUrl) {
    current = milestones.find(m => m.id === model.value);
    const stamp = C.parseDate(current.date), n = Number(span.value);
    $('#tl-market-box').hidden = !views[view.value].includes('jobs');
    $('#tl-date').textContent = C.dateLabel(stamp) + ' · ' + current.channel;
    $('#tl-heading').textContent = current.name;
    $('#tl-scope').textContent = current.access;
    $('#tl-cite').replaceChildren(FI.extLink(current.source, current.provider + ' announcement ↗'));
    FI.reviewLinks($('#tl-cite'), 'data/overlays/access.json', current.id);
    showDates();
    cursor = null;
    $('#tl-key').textContent = 'The ' + n + '-month averages use blue dots and omit the shaded month. ' +
      'Scales vary. Tap or use ← → to read the same month on every chart.';
    const adjacent = milestones.filter(m => m.id !== current.id && C.parseDate(m.date) >= month(stamp, -n) &&
      C.parseDate(m.date) < month(stamp, n + 1));
    if (adjacent.length) {
      $('#tl-key').append(' This span includes ' + adjacent.length + ' other selected ' +
        (adjacent.length === 1 ? 'milestone.' : 'milestones.'));
    }
    const host = $('#tl-plots'), rows = [], warnings = [];
    host.textContent = '';
    plots = [];
    const markets = Array.from(new Set([market.value, 'US', 'GB', 'DE', 'CA']));
    let order = 0;
    views[view.value].forEach(key => {
      const [id, base, note] = measure[key];
      const d = docs[id], code = key === 'jobs' ? markets[order++] : null;
      const place = code && d && d.countries && d.countries.find(c => c.iso2 === code);
      if (!d || d.cadence !== 'monthly' || (code && !place)) { warnings.push(base); return; }
      const title = base + (place ? ' · ' + place.name : '');
      const row = { title, code, doc: d, result: compare(d, stamp, n, code) };
      const box = h('div', { class: 'tl-plot' });
      const run = FI.store.status[id] || FI.store.extraStatus[id];
      const status = run && (!run.ok || run.skipped) ? h('a', { class: 'small', href: 'status.html#' + id, text: 'Check update status' }) : null;
      const link = h('a', { href: 'series.html?id=' + encodeURIComponent(id) + (code ? '&country=' + code : ''), text: title });
      host.append(h('article', { class: 'tl-row', 'data-id': id }, [
        h('div', { class: 'tl-info' }, [h('h3', null, [link]), h('p', { text: note }), status]), box, summary(row)
      ]));
      rows.push(row);
      plots.push({ box, row, stamp, n });
    });
    const alert = $('#load-error');
    alert.hidden = !warnings.length;
    alert.textContent = warnings.length ? 'Could not load ' + Array.from(new Set(warnings)).join(', ') + '.' : '';
    plots.forEach(plot);
    table(rows, stamp);
    if (changeUrl) {
      const params = new URLSearchParams({ model: model.value, view: view.value, months: span.value });
      if (!$('#tl-market-box').hidden) { params.set('country', market.value); }
      if (!timing.hidden && timing.open) { params.set('timing', '1'); }
      history.replaceState(null, '', location.pathname + '?' + params.toString());
    }
  }

  async function boot() {
    const ok = await FI.loadCore({ series: false });
    if (!ok) { throw new Error('Data registry missing'); }
    const path = FI.ROOT + 'data/overlays/access.json';
    const [access] = await Promise.all([FI.loadJSON(path), ...Object.values(measure).map(async ([id]) => {
      const entry = FI.store.byId[id] || FI.store.itemById[id];
      if (entry) { docs[id] = await FI.loadJSON(FI.ROOT + entry.file); }
    })]);
    if (!FI.sameEdition('data/overlays/access.json', access)) { throw new Error('Access dates differ from this edition'); }
    milestones = access.milestones.filter(m => FI.validId(m.id) && FI.safeUrl(m.source) && C.parseDate(m.date) != null);
    if (!milestones.length) { throw new Error('No milestones'); }
    $('#tl-sources-heading').textContent = milestones.length + ' selected milestones · reviewed ' + C.dateLabel(C.parseDate(access.reviewed));
    milestones.slice().reverse().forEach(m => {
      model.append(h('option', { value: m.id, text: m.name + ' · ' + C.dateLabel(C.parseDate(m.date)) }));
      $('#tl-sources').append(h('li', null, [
        h('a', { href: '?model=' + encodeURIComponent(m.id), text: m.name }), ' · ' + C.dateLabel(C.parseDate(m.date)) + '. ' + m.access + ' ',
        FI.extLink(m.source, m.provider + ' source ↗')
      ]));
    });
    const source = docs.intl_indeed_ai_postings;
    ((source && source.countries) || []).forEach(c => market.append(h('option', { value: c.iso2, text: c.name })));
    function choose(el, param, fallback) {
      const requested = query.get(param);
      el.value = Array.from(el.options).some(o => o.value === requested) ? requested : fallback;
      if (el.selectedIndex < 0 && el.options.length) { el.selectedIndex = 0; }
      el.addEventListener('change', () => render(true));
    }
    choose(model, 'model', 'gpt-5');
    choose(view, 'view', 'overview');
    choose(span, 'months', '3');
    choose(market, 'country', 'US');
    $('#timeline-body').hidden = false;
    $('#tl-export').addEventListener('click', exportWindow);
    timing.addEventListener('toggle', () => {
      if (timing.open && !timing.hidden) { timingTable(); }
      saveTiming();
    });
    render(false);
    if (!timing.hidden && query.get('timing') === '1') { timing.open = true; }
    FI.onWidth($('#tl-plots'), () => { plots.forEach(plot); inspect(cursor); });
  }
  boot().catch(() => FI.fail('The access timeline could not load. Try the data catalogue or reload this page.'))
    .finally(() => document.documentElement.classList.add('fi-ready'));
})();
