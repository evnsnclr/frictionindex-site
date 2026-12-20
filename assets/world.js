/* Country comparisons always use one period per row. Never interpolate or
   treat a language, a regional aggregate or an incomplete value as a peer. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store;
  var CARD_KINDS = ['intl_compare', 'intl_cross_section'];
  var platforms = window.FIIntl.platforms, internet = window.FIIntl.internet;

  function stageIndex(it) {
    var ids = store.stages.map(function (s) { return s.id; });
    return it.chain ? ids.indexOf(it.stage) : 99;
  }
  function period(doc, t) {
    return doc.year ? String(doc.year) : C.periodLabel(C.parseDate(t), doc.cadence);
  }
  function dataset(doc, names) {
    var byDate = Object.create(null);
    function add(code, name, p) {
      if (!/^[A-Z]{2}$/.test(code) || !p || p.partial || !p.t || C.toNum(p.v) == null) { return; }
      names[code] = names[code] || name || code;
      (byDate[p.t] = byDate[p.t] || Object.create(null))[code] = p;
    }
    if (doc.year && doc.values) {
      Object.keys(doc.values).forEach(function (code) {
        add(code, (doc.names || {})[code], { v: doc.values[code], t: doc.year + '-01-01' });
      });
    } else if (doc.key !== 'lang') {
      (doc.countries || []).forEach(function (c) {
        (c.points || []).forEach(function (p) { add(c.iso2, c.name, p); });
      });
    }
    return { doc: doc, dates: Object.keys(byDate).sort().reverse(), byDate: byDate };
  }
  function yearCheck(set, key, t) {
    var months = { monthly: 1, quarterly: 3, annual: 12 }[set.doc.cadence];
    if (!t) { return { reason: 'No complete value' }; }
    if (!months || set.doc.year) { return { reason: 'Single survey or snapshot' }; }
    var start = String(+t.slice(0, 4) - 1) + t.slice(4);
    var first = set.byDate[start] && set.byDate[start][key];
    if ((set.doc.breaks || []).some(function (b) { return b.t > start && b.t <= t; })) { return { reason: 'Series break' }; }
    if (!first) { return { reason: 'No value a year earlier' }; }
    // Require an unbroken run for this country, even if another country has data in a missing quarter.
    for (var step = 0; step <= 12; step += months) {
      var when = new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1 + step, 1)).toISOString().slice(0, 10);
      var p = set.byDate[when] && set.byDate[when][key];
      if (!p) { return { reason: 'Missing period within the year' }; }
      if (p.quality) { return { reason: 'Quality flag' }; }
      if (p.definition_differs) { return { reason: 'Different definition' }; }
      if (p.break && step > 0) { return { reason: 'Country series break' }; }
      if (p.segment !== first.segment) { return { reason: 'Method changed' }; }
    }
    var end = set.byDate[t][key].v;
    return { t: start, old: first.v, current: end, value: Number((end - first.v).toFixed(8)) };
  }
  function difference(set, key, t) {
    var result = yearCheck(set, key, t);
    return result.reason ? null : result;
  }
  function rowData(set, key, peer, annual) {
    var dates = set.dates.filter(function (t) { return set.byDate[t][key]; });
    if (!dates.length) { return null; }
    var t = dates.find(function (date) { return set.byDate[date][peer]; }) || dates[0];
    var obs = set.byDate[t], a = obs[key], b = obs[peer];
    var codes = Object.keys(obs).filter(function (k) { return k !== 'EU' && !obs[k].definition_differs; });
    var values = codes.map(function (k) { return obs[k].v; });
    var comparable = !a.definition_differs && b && !b.definition_differs;
    var institutions = set.doc.id === 'intl_gov_releases_naming_ai';
    var occupation = window.FIIntl.occupation(set.doc.id);
    var platform = platforms.get(set.doc.id);
    var rank = platform || occupation || institutions || codes.indexOf(key) === -1 || codes.length < 2 ? null :
      1 + values.filter(function (v) { return v > a.v; }).length;
    var notes = [];
    if (platform) { notes.push(platform === 'GitHub' ? 'Public activity · minimum 100 developers' : 'Sampled consumer messages · privacy noise'); }
    if (occupation) { notes.push('Employment context · ' + (set.doc.cadence === 'annual' ? 'annual, 13th ICLS' : 'quarterly, 19th ICLS')); }
    if (institutions) { notes.push('Different document types by institution'); }
    if (a.definition_differs || (b && b.definition_differs)) { notes.push('Different survey definition'); }
    if (a.break || (b && b.break)) { notes.push(platform ? 'Previous period missing' : 'Series break'); }
    if (a.quality || (b && b.quality)) { notes.push(a.quality || b.quality); }
    if (t < set.dates[0]) { notes.push('Other data to ' + period(set.doc, set.dates[0])); }
    if (annual) {
      var left = difference(set, key, t);
      if (!left) { return null; }
      var right = comparable && difference(set, peer, t);
      var changes = institutions || platform ? [] : codes.map(function (code) { return difference(set, code, t); })
        .filter(Boolean).map(function (pair) { return pair.value; });
      return { doc: set.doc, t: t, a: left.value, b: right ? right.value : null, rank: null, n: changes.length,
        notes: notes, values: changes, start: left.t, left: left, right: right || null };
    }
    return { doc: set.doc, t: t, a: a.v, b: comparable ? b.v : null, rank: rank, n: codes.length,
      notes: notes, values: institutions || platform || a.definition_differs ? [] : values };
  }
  function distribution(r) {
    var td = h('td', { class: 'distribution', 'aria-hidden': 'true' });
    if (r.values.length < 2) { return td; }
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 240 28');
    var scale = r.values.concat([0, r.a, r.b || 0]);
    var hi = Math.max.apply(null, scale), lo = Math.min.apply(null, scale);
    if (lo === hi) { lo = -1; hi = 1; }
    function x(v) { return 7 + 226 * (v - lo) / (hi - lo); }
    function mark(tag, attrs) {
      var el = document.createElementNS(svg.namespaceURI, tag);
      Object.keys(attrs).forEach(function (key) { el.setAttribute(key, attrs[key]); });
      svg.appendChild(el);
    }
    mark('path', { d: 'M7 14H233', stroke: '#b6b6b6' });
    r.values.forEach(function (v) { mark('line', { x1: x(v), x2: x(v), y1: 8, y2: 20, stroke: '#aaa' }); });
    if (r.start) { mark('line', { x1: x(0), x2: x(0), y1: 2, y2: 26, stroke: '#111' }); }
    if (r.b != null) {
      mark('rect', { x: x(r.b) - 5, y: 9, width: 10, height: 10, stroke: '#111', 'stroke-width': 2, fill: 'white' });
    }
    mark('circle', { cx: x(r.a), cy: 14, r: 4.5, class: 'country-mark' });
    td.appendChild(svg);
    return td;
  }

  function unit(doc, change) {
    if (platforms.get(doc.id) === 'GitHub') { return 'developers'; }
    return doc.format.kind === 'percent' ? (change ? 'pp' : '%') : FI.str(doc.format.suffix).trim();
  }
  function valueCell(row, left) {
    var value = left ? row.a : row.b, pair = left ? row.left : row.right;
    var format = row.doc.format, cell = h('td', { class: left ? 'num country-value' : 'num' });
    if (value == null) { cell.textContent = '—'; return cell; }
    if (!pair) { cell.textContent = C.fmtValue(value, format); return cell; }
    var decimals = row.doc.measure_kind === 'count' ? 0 : Math.max(1, format.decimals || 0);
    var factor = Math.pow(10, decimals);
    var delta = Math.abs(value);
    var amount = delta > 0 && delta < 1 / factor ? String(delta) : delta.toFixed(decimals);
    cell.textContent = (value < 0 ? '−' : value > 0 ? '+' : '') + amount + ' ' + unit(row.doc, true);
    cell.appendChild(h('span', { class: 'country-endpoints', text: C.fmtValue(pair.old, format) + ' → ' + C.fmtValue(pair.current, format) }));
    return cell;
  }

  function saveTable(rows, focus, peer, annual) {
    var data = [['dataset_id', 'measure', 'country', 'period', 'value', 'unit', 'base_period', 'base_value',
      'change', 'change_unit', 'notes', 'source', 'retrieved', 'attribution', 'licence', 'original_file_sha256', 'archived_file']];
    rows.forEach(function (r) {
      var doc = r.doc, source = FI.exportMeta(doc.id, doc, {});
      function add(code, v, pair) {
        if (!code) { return; }
        data.push([doc.id, doc.title, code, r.t, pair ? pair.current : v, unit(doc, false),
          pair && pair.t, pair && pair.old, pair && pair.value, pair ? unit(doc, true) : '',
          r.notes.join(' · '), source.source_url, source.retrieved, source.attribution, source.licence, source.original_file_sha256, source.archived_file]);
      }
      add(focus, r.a, r.left);
      add(peer, r.b, r.right);
    });
    var text = data.map(function (row) { return row.map(FI.csvCell).join(','); }).join('\r\n') + '\r\n';
    FI.download(['friction', focus, peer, annual ? 'year-change' : 'levels'].filter(Boolean).join('-') + '.csv', text, 'text/csv');
  }

  function explorer(docs, singles) {
    var names = Object.create(null);
    var access = docs.find(function (d) { return d.id === internet; });
    var sets = docs.filter(function (doc) { return doc.id !== internet; })
      .map(function (doc) { return dataset(doc, names); }).filter(function (set) { return set.dates.length; });
    var keys = Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); });
    if (!keys.length) { $('#coverage-error').hidden = false; return; }
    // A study that uses its own population stays outside ranks, counts and the paired CSV.
    var local = singles.filter(function (d) { return d && /^[A-Z]{2}$/.test(d.geo); });
    var firms = singles.find(function (d) { return d && d.id === window.FIGeography.firms; });
    function context(parent, codes) {
      var places = access ? access.countries.filter(function (r) { return codes.includes(r.iso2); }) : [];
      parent.replaceChildren();
      parent.hidden = !places.length;
      if (!places.length) { return; }
      parent.append('Internet use · share of the population in the previous three months');
      places.forEach(function (row) {
        var p = row.points[row.points.length - 1];
        parent.append(' · ', h('a', { href: 'series.html?id=' + internet + '&country=' + row.iso2,
          text: row.name + ' ' + C.fmtValue(p.v, access.format) + ' (' + p.t.slice(0, 4) + ')' }));
      });
      parent.append('. ITU estimates give context for online data and stay outside the coverage totals.');
    }
    function nationalLinks(parent, codes) {
      context($(parent.id === 'country-studies' ? '#country-internet' : '#coverage-internet'), codes);
      var studies = local.filter(function (d) { return codes.includes(d.geo); });
      var respondents = firms ? firms.study.economies.filter(function (r) { return codes.includes(r.iso2); }) : [];
      parent.replaceChildren();
      parent.hidden = !studies.length && !respondents.length;
      if (parent.hidden) { return; }
      parent.append('Other studies outside this table');
      respondents.forEach(function (r) {
        var url = new URL(location.href);
        url.searchParams.set('firm', r.iso2);
        url.searchParams.set('country', $('#country').value);
        url.searchParams.set('peer', $('#peer').value);
        var link = h('a', { href: 'world.html' + url.search + '#firms', text: r.name + ' · World Bank firm survey' });
        link.addEventListener('click', function (event) {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
          var select = $('#firm-economy');
          if (!select) { return; }
          event.preventDefault();
          select.value = r.iso2;
          select.dispatchEvent(new Event('change'));
          location.hash = 'firms';
          $('#firms').focus({ preventScroll: true });
          $('#firms').scrollIntoView({ block: 'start' });
        });
        parent.append(' · ', link);
      });
      studies.forEach(function (d) {
        parent.append(' · ', h('a', { href: 'series.html?id=' + encodeURIComponent(d.id), text: d.title }));
      });
    }
    var focus = $('#country'), peer = $('#peer'), params = new URLSearchParams(location.search);
    var annual = params.get('view') === 'change';
    names.EU = 'European Union';
    peer.appendChild(h('option', { value: '', text: 'No comparison' }));
    keys.forEach(function (k) {
      [focus, peer].forEach(function (select) {
        select.appendChild(h('option', { value: k, text: names[k] }));
      });
    });
    // A link to a single country stays a single-country view. Use a fixed,
    // cross-region example only when the reader hasn't specified either side.
    focus.value = names[params.get('country')] ? params.get('country') : (names.BR ? 'BR' : keys[0]);
    peer.value = params.has('peer') ? (names[params.get('peer')] ? params.get('peer') : '') :
      (!params.has('country') && names.BR && names.IN ? 'IN' : '');
    function update(writeUrl) {
      var k = focus.value;
      if (peer.value === k) { peer.value = ''; }
      Array.prototype.forEach.call(peer.options, function (o) { o.disabled = o.value === k; });
      var other = peer.value;
      var rows = sets.map(function (set) { return rowData(set, k, other, annual); }).filter(Boolean);
      rows.sort(function (a, b) { return Number(b.b != null) - Number(a.b != null) || Number(!!b.rank) - Number(!!a.rank); });
      var body = $('#us-rows');
      body.textContent = '';
      $('#country-name').textContent = k;
      $('#peer-name').textContent = other;
      $('#peer-name').hidden = !other;
      $('#country-place').textContent = k + ' place';
      $('#country-place').hidden = k === 'EU' || annual;
      $('#country-level').setAttribute('aria-pressed', String(!annual));
      $('#country-annual').setAttribute('aria-pressed', String(annual));
      $('#country-scale').textContent = annual ? 'Changes · long line at zero' : 'Reporting countries';
      $('#annual-guide').hidden = !annual;
      $('#country-guide').hidden = annual;
      $('#us-table').hidden = !rows.length;
      $('#us-table').setAttribute('aria-describedby', annual ? 'annual-guide' : 'country-guide');
      $('#country-save').disabled = !rows.length;
      $('#country-save').onclick = function () { saveTable(rows, k, other, annual); };
      rows.forEach(function (r) {
        var doc = r.doc;
        var details = [(r.start ? period(doc, r.start) + ' → ' : '') + period(doc, r.t)].concat(r.notes);
        var cells = [
          h('th', { scope: 'row' }, [
            h('a', { href: '#' + doc.id, text: doc.title }),
            h('span', { class: 'country-period', text: details.join(' · ') })
          ]),
          distribution(r),
          valueCell(r, true)
        ];
        if (other) { cells.push(valueCell(r, false)); }
        if (k !== 'EU' && !annual) { cells.push(h('td', { class: 'num', text: r.rank ? FI.ordinal(r.rank) + ' of ' + r.n : '—' })); }
        body.appendChild(h('tr', { 'data-id': doc.id }, cells));
      });
      var paired = rows.filter(function (r) { return r.b != null; }).length;
      var label = annual ? 'change' : 'measure';
      $('#country-desc').textContent = rows.length ? k + ' · ' + rows.length + ' ' + label + (rows.length === 1 ? '' : 's') +
        (other ? ' · ' + paired + ' with ' + other : '') : 'No comparable year for ' + k + '. Try Latest values.';
      nationalLinks($('#country-studies'), [k, other]);
      var missing = $('#country-missing');
      var omitted = sets.filter(function (set) {
        return !rows.some(function (r) { return r.doc.id === set.doc.id && (!other || r.b != null); });
      });
      missing.replaceChildren(h('p', { class: 'geo-caption', text: 'A missing value may reflect timing, survey design or coverage. It does not count as zero. Language audiences and single-country surveys are outside this table.' }));
      var gaps = h('ul', { class: 'geo-gaps' });
      omitted.forEach(function (set) {
        var reason = [k, other].filter(Boolean).filter(function (code) {
          return !set.dates.some(function (t) { return set.byDate[t][code]; });
        }).map(function (code) { return names[code]; });
        gaps.appendChild(h('li', null, [h('a', { href: '#' + set.doc.id, text: set.doc.title }), ' · ' +
          (reason.length ? 'No complete value for ' + reason.join(' or ') : annual ? 'No comparable year' : 'No shared period or definition')]));
      });
      missing.appendChild(gaps);
      $('#missing-coverage summary').textContent = omitted.length + ' of ' + sets.length + ' measures without ' + (other ? 'a comparable pair' : annual ? 'a comparable year' : 'a complete value');
      $('#country-gaps').textContent = k === 'EU' ? 'EU totals describe different populations across measures. European Commission releases describe one institution.' : '';
      if (writeUrl || params.has('country') || params.has('peer')) {
        document.querySelectorAll('#world .world-item .intl-card').forEach(function (art) { window.FIIntl.focus(art, k, other); });
      }
      if (writeUrl) {
        params = new URLSearchParams(location.search);
        var firmPicker = $('#firm-economy');
        var follow = firmPicker && params.get('country') !== k && firms.study.economies.some(function (r) { return r.iso2 === k; });
        if (firmPicker) { params.set('firm', follow ? k : firmPicker.value); }
        params.set('country', k); params.set('peer', other);
        if (annual) { params.set('view', 'change'); } else { params.delete('view'); }
        history.replaceState(null, '', location.pathname + '?' + params);
        if (follow) { firmPicker.value = k; firmPicker.dispatchEvent(new Event('change')); }
      }
    }
    [focus, peer].forEach(function (el) { el.addEventListener('change', function () { update(true); }); });
    $('#country-level').addEventListener('click', function () { annual = false; update(true); });
    $('#country-annual').addEventListener('click', function () { annual = true; update(true); });
    $('.country-lens').hidden = false;
    update(false);
    window.FICoverage.mount(sets, names, singles.find(function (d) { return d && d.id === window.FIGeography.policy; }),
      yearCheck, nationalLinks);
    var choice = $('#chart-choice');
    docs.slice().sort(function (a, b) { return a.title.localeCompare(b.title); }).forEach(function (d) {
      choice.appendChild(h('option', { value: d.id, text: d.title }));
    });
    $('#chart-finder').hidden = !choice.options.length;
    $('#chart-finder').addEventListener('submit', function (event) {
      event.preventDefault();
      var el = document.getElementById(choice.value);
      if (!el) { return; }
      location.hash = el.id;
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start' });
    });
    var national = $('#national-links');
    singles.filter(Boolean).forEach(function (doc) {
      if (doc.id === window.FIGeography.policy || doc.id === window.FIGeography.firms) { return; }
      var pts = doc.points.filter(function (p) { return !p.partial && C.toNum(p.v) != null; });
      var last = pts[pts.length - 1];
      if (!last) { return; }
      if (doc.id === 'intl_sg_business_ai_use') { $('#singapore-credit').hidden = false; }
      national.appendChild(h('li', null, [
        h('a', { href: 'series.html?id=' + encodeURIComponent(doc.id), text: doc.title }),
        h('span', { text: C.fmtValue(last.v, doc.format) + ' · ' + period(doc, last.t) })
      ]));
    });
    $('#national').hidden = !national.children.length;
  }

  function boot() {
    FI.loadCore({ series: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      var items = store.items.filter(function (x) { return /^intl_/.test(x.kind); })
        .sort(function (a, b) { return stageIndex(a) - stageIndex(b); });
      var cards = items.filter(function (x) { return CARD_KINDS.indexOf(x.kind) >= 0; });
      var debate = items.find(function (x) { return x.id === window.FIDebate.id; });
      var singles = items.filter(function (x) { return x.kind === 'intl_series' && x !== debate; });
      var docs = [], jobs = [], national = [];
      if (debate) { jobs.push(FI.loadJSON(FI.ROOT + debate.file).then(function (doc) {
        window.FIDebate.mount(doc); window.FIGeography.mount(doc);
      })); }
      singles.forEach(function (it, i) {
        jobs.push(FI.loadJSON(FI.ROOT + it.file).then(function (doc) {
          if (FI.isObj(doc) && Array.isArray(doc.points) && doc.id === it.id && FI.sameEdition(it.file, doc)) {
            national[i] = doc;
            window.FIGeography.mount(doc);
          }
        }));
      });
      var host = $('#world');
      cards.forEach(function (it, index) {
        var slot = h('div', { class: 'world-item', id: it.id, 'data-kind': it.kind });
        host.appendChild(slot);
        jobs.push(FI.loadJSON(FI.ROOT + it.file).then(function (doc) {
          if (!FI.isObj(doc) || doc.id !== it.id || !FI.sameEdition(it.file, doc)) { slot.remove(); return; }
          docs[index] = doc;
          var link = 'series.html?id=' + encodeURIComponent(it.id);
          if (it.kind === 'intl_compare') {
            var art = window.FIIntl.card(doc, { item: it, large: true, link: link, heading: 'h2' });
            if (!art._fiStrip) { art.appendChild(window.FIIntl.picker(doc, art)); }
            slot.appendChild(art);
          } else {
            slot.appendChild(window.FIIntl.crossSection(doc, { item: it, link: link, heading: 'h2' }));
          }
        }));
      });
      if (singles.length) {
        var det = $('#world-other'), grid = $('#world-other-grid');
        var built = false;
        det.addEventListener('toggle', function () {
          if (!det.open || built) { return; }
          built = true;
          singles.forEach(function (it, i) {
            if (!national[i] || national[i].id === window.FIGeography.firms) { return; }
            var c = window.FIIntl.seriesCard(national[i], it, { keySuffix: '-w' });
            grid.appendChild(c.el);
            if (c.start) { c.start(); }
          });
        });
      }
      /* the newest publications of the listed agencies, with each publisher's country */
      if (window.FIList) { jobs.push(window.FIList.mount($('#world-list'), null, { heading: 'h2', country: true })); }
      return Promise.all(jobs).then(function () {
        /* line charts together first, then every ranked strip together, so the two-up grid has no tall gaps */
        var strips = $('#world-strips');
        Array.prototype.slice.call(host.querySelectorAll('.world-item')).forEach(function (slot) {
          if (slot.querySelector('svg.fi-strip, .strip')) { strips.appendChild(slot); }
        });
        strips.hidden = !strips.children.length;
        $('#world-other').hidden = !national.some(Boolean);
        explorer(docs.filter(Boolean), national);
        if (docs.filter(Boolean).length < cards.length || national.filter(Boolean).length < singles.length) {
          $('#load-error').hidden = false;
          $('#load-error').textContent = 'Some international files did not load. Coverage below includes only available files.';
        }
        if (location.hash && /^#[A-Za-z0-9_-]+$/.test(location.hash)) {
          var el = document.getElementById(location.hash.slice(1));
          if (el) { el.scrollIntoView({ block: 'start' }); }
        }
        requestAnimationFrame(function () { document.documentElement.classList.add('fi-ready'); });
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
