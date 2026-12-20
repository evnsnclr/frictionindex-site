/* Friction Index: politics.html. AI in US politics by party, drawn from the files of the registry's "politics"
   section and the extras beside them. Nothing here is typed in: every figure, name, label and caveat comes from a
   file under data/, and a part of the page whose file is missing is left out.

   Party marks: a line, bar or mark takes its colour and its shape from the `party` field of the data (FIBrief.party),
   never from a name. Members table: who is recorded as sponsor or cosponsor of bills whose title names AI, in the
   file's own order (state, then seat); no figure here says what a member thinks of AI. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, $ = FI.$, store = FI.store, B = window.FIBrief, TM = window.FITileMap;
  var YEAR = 365.25 * FI.DAY, PAGE = 30;
  var S = {
    sponsor: 'pol_fed_ai_bills_sponsor_party', both: 'pol_fed_ai_bills_bipartisan_share', support: 'pol_ai_support_by_party',
    feelings: ['pol_naiom_worried_by_party', 'pol_naiom_angry_by_party', 'pol_naiom_excited_by_party'],
    trust: ['pol_naiom_ability_trust_by_party', 'pol_naiom_moral_trust_by_party'], orders: 'pol_exec_orders_ai_share'
  };
  var X = { members: 'pol_members_ai_bills', map: 'geo_pol_delegation_ai_bills', mix: 'mix_pol_fed_ai_bills_policy_area',
    stateMaps: ['geo_pol_state_ai_bills_dem_sponsor_share', 'geo_pol_state_ai_bills_both_parties_share'] };
  /* places in the members file that are not on the tile map */
  var PLACE = { AS: 'American Samoa', GU: 'Guam', MP: 'Northern Mariana Islands', PR: 'Puerto Rico', VI: 'US Virgin Islands' };
  /* what a sample code in the registry means, in a few words */
  var SAMPLE = { non_probability: 'online opt-in sample' };

  function seriesOf(id) { return store.byId[id] && store.byId[id].section === 'politics' ? store.series[id] || null : null; }
  function link(id, text) { return h('a', { href: 'series.html?id=' + encodeURIComponent(id), text: text }); }
  function placeName(code) { return TM.NAME[code] || PLACE[code] || code; }
  function partyLines(doc) { return (Array.isArray(doc.lines) ? doc.lines : []).filter(function (l) { return FI.isObj(l) && B.party(l.party) && !l.chamber; }); }
  function cell(title, id, cls) {
    var c = h('div', { class: 'bx-cell' + (cls ? ' ' + cls : '') });
    c.appendChild(h('h3', { class: 'bx-cell-h' }, [id ? link(id, title) : title]));
    return c;
  }
  function figure(valueText, sideNodes) {
    var f = h('p', { class: 'bx-fig' });
    f.appendChild(B.numeral(valueText));
    var side = h('span', { class: 'bx-fig-side' }, sideNodes);
    f.appendChild(side);
    return f;
  }
  function tags(list) {
    var ul = h('ul', { class: 'bx-tags' });
    list.filter(Boolean).forEach(function (t) { ul.appendChild(h('li', { class: 'bx-tag', text: t })); });
    return list.filter(Boolean).length ? ul : null;
  }
  function sources(host, docs, extra) {
    var seen = {}, any = false;
    var p = h('p', { class: 'bx-src' }, ['Source: ']);
    docs.forEach(function (d) {
      var list = FI.isObj(d) ? (Array.isArray(d.sources) ? d.sources : [d.source, d.population_source]) : [];
      list.forEach(function (s) {
        if (!FI.isObj(s) || !FI.str(s.name) || seen[s.name]) { return; }
        seen[s.name] = true;
        if (any) { p.appendChild(document.createTextNode(' · ')); }
        any = true;
        var url = FI.safeUrl(s.url), name = FI.shortSource(s.name);
        p.appendChild(url ? h('a', { href: url, rel: 'noopener noreferrer', text: name }) : document.createTextNode(name));
      });
    });
    (extra || []).forEach(function (x) { p.appendChild(document.createTextNode(' · ')); p.appendChild(x); });
    if (any && host) { host.appendChild(p); }
  }
  /* points of one line of a series: {t, v, partial} */
  function linePts(doc, key) {
    return C.cleanPoints(doc).map(function (p) { return { t: p.t, v: C.toNum(key === 'v' ? p.raw.v : p.raw[key]), partial: p.partial, raw: p.raw }; }).filter(function (p) { return p.v != null; });
  }
  function partyLine(doc, l, opts) {
    var P = B.party(l.party);
    return { id: l.key, label: P.name, party: P.code, cls: P.cls, dash: P.dash, shape: P.shape, marks: (opts && opts.marks) || 'all', pts: linePts(doc, l.key) };
  }
  function readInto(el, defaults) {
    return function (t, rows, label) {
      el.textContent = '';
      if (t == null) { (defaults || []).forEach(function (n) { el.appendChild(n.cloneNode(true)); }); return; }
      el.appendChild(h('b', { text: label + ' ' }));
      rows.forEach(function (r, i) {
        if (i) { el.appendChild(document.createTextNode(' · ')); }
        if (r.line.party) { el.insertAdjacentHTML('beforeend', B.partyMark(r.line.party) + ' '); }
        el.appendChild(document.createTextNode(r.line.label + ' ' + r.text));
      });
    };
  }

  /* ====================================================================== Congress */

  function congress() {
    var sp = seriesOf(S.sponsor), both = seriesOf(S.both), lead = $('#pol-lead'), row = $('#pol-row');
    var used = [];
    if (sp) {
      used.push(sp);
      var all = C.cleanPoints(sp).filter(function (p) { return p.v != null; }), last = all[all.length - 1];
      var pl = partyLines(sp);
      $('#congress-sub').textContent = FI.str(sp.population).replace(/\s*\([^)]*\)\s*$/, '');
      var c = cell(FI.str(sp.title), S.sponsor, 'pol-c-sponsor');
      var yr = C.periodLabel(last.t, sp.cadence);
      c.appendChild(figure(C.fmtValue(last.v, sp.format), [h('b', { text: 'bills in ' + yr }), last.partial ? 'so far' : '']));
      var read = h('p', { class: 'bx-read' });
      var defaults = [];
      pl.forEach(function (l, i) {
        var v = C.toNum(last.raw[l.key]);
        var s = h('span', null, [(i ? ' · ' : '')]);
        s.insertAdjacentHTML('beforeend', B.partyMark(l.party) + ' ');
        s.appendChild(document.createTextNode(B.party(l.party).one + ' sponsor ' + (v == null ? '–' : C.fmtValue(v, sp.format))));
        defaults.push(s);
      });
      var onRead = readInto(read, defaults);
      onRead(null);
      c.appendChild(read);
      var box = h('div', { class: 'bx-chart bx-chart-wide', id: 'pol-chart-sponsor' });
      c.appendChild(box);
      lead.appendChild(c);
      var lines = pl.map(function (l) { return partyLine(sp, l); });
      B.mount(box, function (w, hg) {
        var r = B.chart(lines, { width: w, height: hg, fmt: sp.format, zero: true, labelValue: w >= 420,
          ariaLabel: FI.str(sp.title) + ', by year: ' + lines.map(function (l) { var p = l.pts[l.pts.length - 1]; return l.label + ' ' + (p ? C.fmtValue(p.v, sp.format) : '–'); }).join(', ') + ' in ' + yr });
        r.onRead = function (t, rows) { onRead(t, rows.map(function (x) { return { line: x.line, text: C.fmtValue(x.p.v, sp.format) }; }), t == null ? '' : C.periodLabel(t, sp.cadence)); };
        return r;
      });

      /* House and Senate, each by the sponsor's party, on one scale */
      var chamberMax = 0, chambers = [];
      ['house', 'senate'].forEach(function (ch) {
        var cl = (sp.lines || []).filter(function (l) { return FI.isObj(l) && l.chamber === ch && (l.party === 'd' || l.party === 'r'); });
        var tot = (sp.lines || []).filter(function (l) { return FI.isObj(l) && l.chamber === ch && !l.party; })[0];
        if (cl.length < 2) { return; }
        var ls = cl.map(function (l) { return partyLine(sp, l); });
        // Chamber totals include sponsors outside the two major parties.
        if (tot) {
          var other = partyLine(sp, { key: tot.key, party: 'other' });
          other.id = tot.key + '_other';
          other.pts = other.pts.filter(function (p) {
            return cl.every(function (l) { return C.toNum(p.raw[l.key]) != null; });
          }).map(function (p) {
            return { t: p.t, v: p.v - cl.reduce(function (sum, l) { return sum + p.raw[l.key]; }, 0), partial: p.partial };
          });
          if (other.pts.some(function (p) { return p.v > 0; })) { ls.push(other); }
        }
        ls.forEach(function (l) { l.pts.forEach(function (p) { chamberMax = Math.max(chamberMax, p.v); }); });
        chambers.push({ ch: ch, lines: ls, total: tot });
      });
      chambers.forEach(function (x) {
        var name = x.total ? FI.str(x.total.label) : x.ch;
        var cc = cell(name, null, 'pol-c-chamber');
        var tv = x.total ? C.toNum(last.raw[x.total.key]) : null;
        cc.appendChild(figure(tv == null ? '–' : C.fmtValue(tv, sp.format), [h('b', { text: 'bills in ' + yr }), last.partial ? 'so far' : '']));
        var rd = h('p', { class: 'bx-read' });
        var dflt = x.lines.map(function (l, i) {
          var p = l.pts[l.pts.length - 1];
          var s = h('span', null, [(i ? ' · ' : '')]);
          s.insertAdjacentHTML('beforeend', B.partyMark(l.party) + ' ');
          s.appendChild(document.createTextNode(B.party(l.party).one + ' sponsor ' + (p ? C.fmtValue(p.v, sp.format) : '–')));
          return s;
        });
        var rr = readInto(rd, dflt); rr(null);
        cc.appendChild(rd);
        var bx = h('div', { class: 'bx-chart', id: 'pol-chart-' + x.ch });
        cc.appendChild(bx);
        row.appendChild(cc);
        B.mount(bx, function (w, hg) {
          var top = { id: '_top', label: '', marks: 'none', pts: [{ t: x.lines[0].pts[0].t, v: chamberMax }], cls: 'pol-ghost', width: 0 };
          var r = B.chart(x.lines.concat([top]), { width: w, height: hg, fmt: sp.format, zero: true, ariaLabel: name + ' bills by sponsor party, by year' });
          r.onRead = function (t, rows) { rr(t, rows.filter(function (q) { return q.line.id !== '_top'; }).map(function (q) { return { line: q.line, text: C.fmtValue(q.p.v, sp.format) }; }), t == null ? '' : C.periodLabel(t, sp.cadence)); };
          return r;
        });
      });
    }
    if (both) {
      used.push(both);
      var min = FI.minN(S.both) || 0;
      var pts = C.cleanPoints(both).filter(function (p) { return p.v != null; });
      var shown = pts.filter(function (p) { return p.n == null || p.n >= min; });
      var done = shown.filter(function (p) { return !p.partial; }), lp = done[done.length - 1] || shown[shown.length - 1];
      var cb = cell(FI.str(both.title), S.both, 'pol-c-both');
      if (lp) {
        cb.appendChild(figure(C.fmtValue(lp.v, both.format), [h('b', { text: 'of bills in ' + C.periodLabel(lp.t, both.cadence) }),
          C.toNum(lp.raw.count) != null && lp.n != null ? C.fmtValue(lp.raw.count, {}) + ' of ' + C.fmtValue(lp.n, {}) : '']));
      }
      var rb = h('p', { class: 'bx-read' });
      var open = shown[shown.length - 1];
      var dfl = open && open.partial ? [h('span', { text: C.periodLabel(open.t, both.cadence) + ' so far ' + C.fmtValue(open.v, both.format) })] : [];
      var rdb = readInto(rb, dfl); rdb(null);
      cb.appendChild(rb);
      var bb = h('div', { class: 'bx-chart', id: 'pol-chart-both' });
      cb.appendChild(bb);
      var held = pts.length - shown.length;
      var tg = tags([held && min ? 'withheld: ' + held + ' ' + (held === 1 ? 'year' : 'years') + ' with fewer than ' + min + ' bills' : '']);
      if (tg) { cb.appendChild(tg); }
      lead.appendChild(cb);
      var chLines = (both.lines || []).filter(function (l) { return FI.isObj(l) && l.chamber; });
      var bl = [{ id: 'v', label: 'All', marks: 'all', shape: 'circle', width: 2.2, pts: shown.map(function (p) { return { t: p.t, v: p.v, partial: p.partial }; }) }]
        .concat(chLines.map(function (l, i) {
          return { id: l.key, label: l.chamber === 'house' ? 'House' : 'Senate', marks: 'none', cls: 'pol-chamber-line', dash: i ? '2 3' : '7 3', width: 1.2,
            pts: C.cleanPoints(both).filter(function (p) { var n = C.toNum(p.raw['n_' + l.key.replace(/^v_/, '')]); return C.toNum(p.raw[l.key]) != null && (n == null || n >= min); })
              .map(function (p) { return { t: p.t, v: C.toNum(p.raw[l.key]), partial: p.partial }; }) };
        }));
      B.mount(bb, function (w, hg) {
        var r = B.chart(bl, { width: w, height: hg, fmt: both.format, zero: true, ariaLabel: FI.str(both.title) + ', share of the year\'s bills' });
        r.onRead = function (t, rows) { rdb(t, rows.map(function (q) { return { line: q.line, text: C.fmtValue(q.p.v, both.format) }; }), t == null ? '' : C.periodLabel(t, both.cadence)); };
        return r;
      });
    }
    return used;
  }

  /* policy areas of this Congress's bills: the file's own categories, largest first; the rest in one row */
  function policyAreas(mix) {
    if (!FI.isObj(mix) || !Array.isArray(mix.categories) || !mix.categories.length) { return; }
    var cats = mix.categories.filter(function (c) { return FI.isObj(c) && C.toNum(c.value) != null; }).slice().sort(function (a, b) { return b.value - a.value; });
    var top = cats.slice(0, 6), rest = cats.slice(6), restSum = rest.reduce(function (s, c) { return s + c.value; }, 0);
    var max = top[0].value;
    var c = cell(FI.str(mix.title), X.mix, 'pol-c-areas');
    var ol = h('ol', { class: 'bx-bars', role: 'list' });
    top.forEach(function (k, i) {
      var bar = h('span', { class: 'bx-hbar' });
      bar.style.width = Math.max(1, Math.round(k.value / max * 1000) / 10) + '%';
      var li = h('li', { class: 'bx-bar-row' }, [h('span', { class: 'bx-bar-name', text: FI.str(k.label) }), h('span', { class: 'bx-bar-track' }, [bar]), h('span', { class: 'bx-bar-val', text: C.fmtValue(k.value, {}) })]);
      li.style.setProperty('--bx-i', String(i));
      ol.appendChild(li);
    });
    if (rest.length) {
      ol.appendChild(h('li', { class: 'bx-bar-row pol-rest' }, [h('span', { class: 'bx-bar-name', text: rest.length + ' other areas' }), h('span', { class: 'bx-bar-track' }), h('span', { class: 'bx-bar-val', text: C.fmtValue(restSum, {}) })]));
    }
    c.appendChild(ol);
    $('#pol-row').appendChild(c);
    if (B.motion()) { ol.classList.add('bx-pre'); B.seen(ol, function () { ol.classList.add('bx-go'); setTimeout(function () { ol.classList.remove('bx-pre', 'bx-go'); }, 1200); }); }
  }

  /* ====================================================================== members */

  var M = { doc: null, rows: [], view: [], shown: 0, f: { state: '', chamber: '', party: '', q: '', order: 'seat', span: 'current' }, map: null, sel: null, geo: null };

  function fold(s) { return FI.str(s).normalize ? FI.str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : FI.str(s).toLowerCase(); }
  function sortName(name) { return fold(name.replace(/^\S+\.\s+/, '')); }
  function seatText(m) {
    if (m.chamber === 'senate') { return 'Senate'; }
    return 'House' + (C.toNum(m.district) ? ' ' + m.district : m.district === 0 ? ' at large' : '');
  }
  function countsOf(m) { var c = FI.isObj(m.counts) ? m.counts[M.f.span] : null; return { s: c ? C.toNum(c.sponsored) || 0 : 0, c: c ? C.toNum(c.cosponsored) || 0 : 0 }; }
  function actsOf(m) {
    var cur = String(M.doc.current_congress) + '-';
    return (Array.isArray(m.acts) ? m.acts : []).filter(function (a) { return FI.isObj(a) && FI.isObj(M.doc.bills[a.bill]) && (M.f.span === 'all' || a.bill.indexOf(cur) === 0); })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }

  function detailRow(m, id) {
    var td = h('td', { colspan: '6' });
    var ul = h('ul', { class: 'pol-bills' });
    actsOf(m).forEach(function (a) {
      var b = M.doc.bills[a.bill], url = FI.safeUrl(b.url);
      var t = C.parseDate(a.date);
      ul.appendChild(h('li', null, [
        url ? h('a', { href: url, rel: 'noopener noreferrer', text: FI.str(b.number) }) : FI.str(b.number),
        ' ', h('span', { class: 'pol-bill-title', text: FI.str(b.title) || FI.str(b.official_title) }),
        h('span', { class: 'pol-bill-meta', text: ' ' + (a.role === 'sponsor' ? 'sponsored' : 'cosponsored') + (t != null ? ', ' + C.dateLabel(t) : '') })
      ]));
    });
    if (!ul.firstChild) { ul.appendChild(h('li', { class: 'grey', text: 'none in this Congress' })); }
    td.appendChild(ul);
    return h('tr', { class: 'pol-detail', id: id }, [td]);
  }

  function memberRow(m) {
    var P = B.party(m.party), k = countsOf(m), id = 'pol-b-' + m.bioguide;
    var name = h('th', { scope: 'row', class: 'pol-name' });
    name.insertAdjacentHTML('beforeend', B.partyMark(m.party, 12));
    var url = FI.safeUrl(m.url);
    name.appendChild(document.createTextNode(' '));
    name.appendChild(url ? h('a', { href: url, rel: 'noopener noreferrer', text: FI.str(m.name) }) : document.createTextNode(FI.str(m.name)));
    name.appendChild(h('span', { class: 'pol-letter', text: P ? ' ' + P.letter : '', title: P ? P.one : null }));
    if (P) { name.appendChild(h('span', { class: 'sr-only', text: ' (' + P.one + ')' })); }
    name.appendChild(h('span', { class: 'pol-sub pol-narrow', text: m.state + ' · ' + seatText(m) + (m.serving === false ? ', earlier' : '') + ' · ' + k.s + ' sponsored · ' + k.c + ' cosponsored' }));
    var btn = h('button', { type: 'button', class: 'btn pol-open', 'aria-expanded': 'false', 'aria-controls': id, text: 'Bills' });
    btn.appendChild(h('span', { class: 'sr-only', text: ': ' + FI.str(m.name) }));
    var tr = h('tr', { class: 'pol-row', 'data-bioguide': m.bioguide, 'data-party': m.party, 'data-state': m.state, 'data-chamber': m.chamber }, [
      name,
      h('td', { class: 'pol-wide', text: placeName(m.state) }),
      h('td', { class: 'pol-wide', text: seatText(m) + (m.serving === false ? ', earlier' : '') }),
      h('td', { class: 'num pol-wide', text: String(k.s) }),
      h('td', { class: 'num pol-wide', text: String(k.c) }),
      h('td', { class: 'pol-act' }, [btn])
    ]);
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      var ex = document.getElementById(id);
      if (open) { if (ex) { ex.parentNode.removeChild(ex); } btn.setAttribute('aria-expanded', 'false'); tr.classList.remove('pol-is-open'); return; }
      tr.parentNode.insertBefore(detailRow(m, id), tr.nextSibling);
      btn.setAttribute('aria-expanded', 'true');
      tr.classList.add('pol-is-open');
    });
    return tr;
  }

  function applyFilters() {
    var f = M.f, q = fold(f.q).trim();
    var view = M.rows.filter(function (m) {
      /* a member is listed for the Congresses chosen only with a bill in them */
      var k = countsOf(m);
      return (k.s + k.c > 0) && (!f.state || m.state === f.state) && (!f.chamber || m.chamber === f.chamber) && (!f.party || (f.party === 'i' ? (m.party === 'i' || m.party === 'other') : m.party === f.party)) &&
        (!q || fold(m.name).indexOf(q) >= 0);
    });
    if (f.order !== 'seat') {
      view = view.map(function (m, i) { return { m: m, i: i, k: countsOf(m) }; }).sort(function (a, b) {
        var d = f.order === 'name' ? (sortName(a.m.name) < sortName(b.m.name) ? -1 : sortName(a.m.name) > sortName(b.m.name) ? 1 : 0)
          : f.order === 'state' ? (placeName(a.m.state) < placeName(b.m.state) ? -1 : placeName(a.m.state) > placeName(b.m.state) ? 1 : 0)
            : f.order === 'sponsored' ? b.k.s - a.k.s : b.k.c - a.k.c;
        return d || a.i - b.i;
      }).map(function (x) { return x.m; });
    }
    M.view = view;
    M.shown = 0;
    $('#pol-rows').textContent = '';
    more();
    var parts = [C.fmtValue(view.length, {}) + ' ' + (view.length === 1 ? 'member' : 'members')];
    if (f.state) { parts.push(placeName(f.state)); }
    $('#pol-count').textContent = parts.join(' · ');
    var srt = { name: 'pol-th-name', state: 'pol-th-state', sponsored: 'pol-th-sponsored', cosponsored: 'pol-th-cosponsored' };
    Object.keys(srt).forEach(function (k) {
      var th = document.getElementById(srt[k]);
      if (f.order === k) { th.setAttribute('aria-sort', k === 'name' || k === 'state' ? 'ascending' : 'descending'); } else { th.removeAttribute('aria-sort'); }
    });
  }
  function more() {
    var tb = $('#pol-rows'), end = Math.min(M.view.length, M.shown + PAGE);
    var frag = document.createDocumentFragment();
    for (var i = M.shown; i < end; i++) { frag.appendChild(memberRow(M.view[i])); }
    tb.appendChild(frag);
    M.shown = end;
    var btn = $('#pol-more'), left = M.view.length - M.shown;
    btn.hidden = left <= 0;
    if (left > 0) { btn.textContent = 'Show ' + Math.min(PAGE, left) + ' more (' + M.shown + ' of ' + M.view.length + ')'; }
  }

  function control(label, node) { return h('label', { class: 'pol-ctl' }, [h('span', { class: 'pol-ctl-l', text: label }), node]); }
  function select(id, options, value) {
    var s = h('select', { id: id });
    options.forEach(function (o) { var op = h('option', { value: o[0], text: o[1] }); if (o[0] === value) { op.selected = true; } s.appendChild(op); });
    return s;
  }

  function setState(code, fromMap) {
    M.f.state = code || '';
    var sel = $('#pol-f-state');
    if (sel && sel.value !== M.f.state) { sel.value = M.f.state; }
    M.sel = TM.NAME[code] ? code : null;
    if (!fromMap && M.map && M.map._tm) { M.map._tm.select(M.sel, true); }
    stateReadout(M.sel);
    applyFilters();
  }

  function stateReadout(code) {
    var el = $('#pol-readout'), d = M.doc, st = code && FI.isObj(d.states) ? d.states[code] : null;
    el.textContent = '';
    var n = 0, k = 0, by = {};
    if (st) { n = st.n; k = st.k; by = FI.isObj(st.by_party) ? st.by_party : {}; }
    else {
      Object.keys(FI.isObj(d.states) ? d.states : {}).forEach(function (c) {
        var x = d.states[c]; n += C.toNum(x.n) || 0; k += C.toNum(x.k) || 0;
        Object.keys(FI.isObj(x.by_party) ? x.by_party : {}).forEach(function (p) { by[p] = by[p] || { n: 0, k: 0 }; by[p].n += C.toNum(x.by_party[p].n) || 0; by[p].k += C.toNum(x.by_party[p].k) || 0; });
      });
    }
    if (!n) { return; }
    el.appendChild(B.numeral(C.fmtValue(k / n * 100, { kind: 'percent', decimals: 0 }), 'pol-ro-val'));
    var side = h('span', { class: 'bx-fig-side' });
    side.appendChild(h('b', { text: st ? TM.NAME[code] : 'All states' }));
    side.appendChild(h('span', { text: k + ' of ' + n + ' members now seated' }));
    var bp = h('span', { class: 'pol-ro-party' });
    ['d', 'r', 'i', 'other'].forEach(function (p) {
      if (!by[p] || !by[p].n) { return; }
      if (bp.firstChild) { bp.appendChild(document.createTextNode(' · ')); }
      bp.insertAdjacentHTML('beforeend', B.partyMark(p) + ' ');
      bp.appendChild(document.createTextNode(by[p].k + ' of ' + by[p].n));
    });
    side.appendChild(bp);
    el.appendChild(side);
  }

  function drawMap() {
    var box = $('#pol-map');
    if (!FI.isObj(M.geo)) { $('#pol-map-h').hidden = true; return; }
    box.textContent = '';
    M.map = TM.card(M.geo, { width: Math.max(240, Math.min(box.clientWidth || 480, 560)), uid: 'pol', noHead: true, selected: M.sel,
      onSelect: function (code) { setState(code && code === M.f.state ? '' : code, true); if (!M.f.state && M.map && M.map._tm) { M.map._tm.select(null, true); } } });
    box.appendChild(M.map);
  }

  function members(doc, geo) {
    var sec = $('#members');
    if (!FI.isObj(doc) || !Array.isArray(doc.members) || !FI.isObj(doc.bills)) { sec.hidden = true; return false; }
    M.doc = doc; M.geo = geo;
    M.rows = doc.members.filter(function (m) { return FI.isObj(m) && /^[A-Z]\d{6}$/.test(FI.str(m.bioguide)) && FI.str(m.name) && FI.isObj(m.counts); });
    var from = C.parseDate(FI.isObj(doc.period) ? doc.period.from : null);
    var since = from != null ? 'Since ' + new Date(from).getUTCFullYear() : 'All years';
    $('#members-sub').textContent = 'sponsored or cosponsored a bill whose title names AI';
    $('#pol-table').setAttribute('aria-label', FI.str(doc.title) + ': bills whose title names AI, sponsored and cosponsored, by member');
    if (geo) { $('#pol-map-h').textContent = ''; $('#pol-map-h').appendChild(link(X.map, FI.str(geo.title))); }
    var codes = {};
    M.rows.forEach(function (m) { codes[m.state] = true; });
    var states = Object.keys(codes).sort(function (a, b) { return placeName(a) < placeName(b) ? -1 : 1; }).map(function (c) { return [c, placeName(c)]; });
    var ctl = $('#pol-controls');
    var q = h('input', { type: 'search', id: 'pol-f-q', autocomplete: 'off', spellcheck: 'false', size: '14' });
    ctl.appendChild(control('State', select('pol-f-state', [['', 'All']].concat(states), '')));
    ctl.appendChild(control('Chamber', select('pol-f-chamber', [['', 'Both'], ['house', 'House'], ['senate', 'Senate']], '')));
    ctl.appendChild(control('Party', select('pol-f-party', [['', 'All']].concat(['d', 'r', 'i'].map(function (p) { return [p, B.party(p).name]; })), '')));
    ctl.appendChild(control('Name', q));
    ctl.appendChild(control('Order', select('pol-f-order', [['seat', 'State, then seat'], ['name', 'Name'], ['sponsored', 'Sponsored'], ['cosponsored', 'Cosponsored']], 'seat')));
    ctl.appendChild(control('Bills', select('pol-f-span', [['current', 'This Congress'], ['all', since]], 'current')));
    $('#pol-f-state').addEventListener('change', function (ev) { setState(ev.target.value, false); });
    [['pol-f-chamber', 'chamber'], ['pol-f-party', 'party'], ['pol-f-order', 'order'], ['pol-f-span', 'span']].forEach(function (x) {
      document.getElementById(x[0]).addEventListener('change', function (ev) { M.f[x[1]] = ev.target.value; applyFilters(); });
    });
    var timer = 0;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { M.f.q = q.value; applyFilters(); }, 120); });
    $('#pol-more').addEventListener('click', function () {
      var at = $('#pol-rows').querySelectorAll('tr.pol-row').length;
      more();
      var next = $('#pol-rows').querySelectorAll('tr.pol-row')[at];
      var a = next && next.querySelector('a, button');
      if (a) { a.focus(); }
    });
    drawMap();
    if (geo) { FI.onWidth($('#pol-map'), drawMap); }
    stateReadout(null);
    applyFilters();
    return true;
  }

  /* state legislatures by sponsor's party: drawn only when the registry lists the file as live */
  function stateCards() {
    var host = $('#pol-statecards');
    return Promise.all(X.stateMaps.map(function (id) {
      var it = store.itemById[id];
      return it ? FI.loadJSON(FI.ROOT + it.file).then(function (d) {
        if (!FI.isObj(d) || !FI.isObj(d.values)) { return; }
        var c = cell(FI.str(d.title), id, 'pol-statecard');
        c.appendChild(TM.card(d, { width: 300, uid: id.slice(-8), noHead: true }));
        host.appendChild(c);
      }) : null;
    }));
  }

  /* ====================================================================== the public */

  function withheldTags(doc) {
    var out = [];
    C.cleanPoints(doc).forEach(function (p) {
      partyLines(doc).forEach(function (l) {
        var n = C.toNum(p.raw['n_' + l.key.replace(/^v_/, '')]);
        if (C.toNum(p.raw[l.key]) == null && n != null) { out.push('withheld: ' + B.party(l.party).name + ', ' + C.periodLabel(p.t, doc.cadence) + ' (' + n + ' answers)'); }
      });
    });
    return out;
  }

  function publicOpinion() {
    var host = $('#pol-public'), used = [];
    var sup = seriesOf(S.support);
    if (sup) {
      used.push(sup);
      var pl = partyLines(sup), lines = pl.map(function (l) { return partyLine(sup, l, { marks: 'last' }); });
      var c = cell(FI.str(sup.title), S.support, 'pol-c-support');
      var pts = C.cleanPoints(sup), done = pts.filter(function (p) { return !p.partial && p.v != null; }), lp = done[done.length - 1] || pts[pts.length - 1];
      var trio = h('p', { class: 'pol-trio' });
      pl.forEach(function (l) {
        var v = C.toNum(lp.raw[l.key]);
        var s = h('span', { class: 'pol-trio-i', 'data-party': l.party });
        s.appendChild(B.numeral(v == null ? '–' : C.fmtValue(v, { kind: 'percent', decimals: 0 })));
        s.appendChild(B.partyLabel(l.party));
        trio.appendChild(s);
      });
      c.appendChild(trio);
      var read = h('p', { class: 'bx-read' });
      /* the statement people were asked about: the quoted words of the file's own description */
      var asked = /"([^"]{8,120})"/.exec(FI.str(sup.subtitle));
      var rd = readInto(read, [h('span', { text: C.periodLabel(lp.t, sup.cadence) + (asked ? ' · agree: \u201c' + asked[1] + '\u201d' : '') })]); rd(null);
      c.appendChild(read);
      var box = h('div', { class: 'bx-chart bx-chart-wide', id: 'pol-chart-support' });
      c.appendChild(box);
      var e = store.byId[S.support];
      var tg = tags([SAMPLE[FI.str(e && e.sample)] || '', /not weighted/.test(FI.str(e && e.population)) ? 'not weighted' : ''].concat(withheldTags(sup)));
      if (tg) { c.appendChild(tg); }
      host.appendChild(c);
      B.mount(box, function (w, hg) {
        var r = B.chart(lines, { width: w, height: hg, fmt: { kind: 'percent', decimals: 0, suffix: '%' }, ariaLabel: FI.str(sup.title) + ', by quarter' });
        r.onRead = function (t, rows) { rd(t, rows.map(function (q) { return { line: q.line, text: C.fmtValue(q.p.v, sup.format) }; }), t == null ? '' : C.periodLabel(t, sup.cadence)); };
        return r;
      });
    }
    /* feelings and trust: the newest wave of each question, one row a question, one mark a party */
    var groups = [{ ids: S.feelings, name: 'Feelings about AI' }, { ids: S.trust, name: 'Trust in AI' }];
    var col = h('div', { class: 'pol-dotcol' });
    groups.forEach(function (g) {
      var docs = g.ids.map(seriesOf).filter(Boolean);
      if (!docs.length) { return; }
      docs.forEach(function (d) { used.push(d); });
      var c = cell(g.name, null, 'pol-c-dots');
      var rows = docs.map(function (d) {
        var pts = C.cleanPoints(d).filter(function (p) { return p.v != null; }), lp = pts[pts.length - 1];
        return { doc: d, p: lp, label: FI.str(d.title).replace(/,\s*by party$/i, '').replace(/\s+about AI$/i, '').replace(/^Trust in AI's\s+/i, ''),
          marks: partyLines(d).map(function (l) { return { party: l.party, v: C.toNum(lp.raw[l.key]) }; }).filter(function (m) { return m.v != null; }) };
      });
      var fmt = docs[0].format || {}, pct = fmt.kind === 'percent';
      var when = rows[0].p ? C.periodLabel(rows[0].p.t, 'monthly') : '';
      /* the scale, in the words of the file's own description */
      var d0 = FI.str(docs[0].subtitle);
      var sc = pct ? /(\d+ or higher on a scale from \d+ to \d+)/.exec(d0) : /scale from (\d+)[^,;]*? to (\d+)/.exec(d0);
      var scale = !sc ? '' : pct ? 'rated ' + sc[1] : 'average on a scale from ' + sc[1] + ' to ' + sc[2];
      var range = !pct && sc ? [+sc[1], +sc[2]] : null;
      var sub = h('p', { class: 'bx-read', text: [when, scale].filter(Boolean).join(' · ') });
      c.appendChild(sub);
      var box = h('div', { class: 'pol-dots', id: 'pol-dots-' + (pct ? 'feelings' : 'trust') });
      box.style.setProperty('--rows', String(rows.length));
      c.appendChild(box);
      var e = store.byId[g.ids[0]];
      var tg = tags([SAMPLE[FI.str(e && e.sample)] || '']);
      if (tg) { c.appendChild(tg); }
      col.appendChild(c);
      B.mount(box, function (w) { return { svg: dotRows(rows, w, fmt, pct, g.name, range) }; });
    });
    if (col.firstChild) { host.appendChild(col); }
    return used;
  }

  /* one row a question: a rule from the lowest to the highest party, a mark for each, its value beside the mark */
  function dotRows(rows, W, fmt, pct, name, range) {
    var fs = 12.5, rowH = 46, top = 22, labW = Math.min(110, Math.max(64, Math.round(W * 0.24)));
    var H = top + rows.length * rowH + 6;
    var vals = [];
    rows.forEach(function (r) { r.marks.forEach(function (m) { vals.push(m.v); }); });
    var lo = pct ? 0 : range ? range[0] : Math.floor(Math.min.apply(null, vals)), hi = pct ? Math.max(60, Math.ceil(Math.max.apply(null, vals) / 20) * 20) : range ? range[1] : Math.ceil(Math.max.apply(null, vals));
    var x0 = labW + 6, x1 = W - 14;
    var X = function (v) { return x0 + (v - lo) / (hi - lo) * (x1 - x0); };
    var o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" class="fi-chart bx-svg pol-dotsvg" font-size="' + fs + '" role="img" aria-label="' +
      C.esc(name + ': ' + rows.map(function (r) { return r.label + ' ' + r.marks.map(function (m) { return B.party(m.party).name + ' ' + C.fmtValue(m.v, fmt); }).join(', '); }).join('; ')) + '">'];
    var ticks = [];
    if (pct) { ticks = [lo, (lo + hi) / 2, hi]; } else { for (var tv = lo; tv <= hi; tv++) { ticks.push(tv); } }
    o.push('<g class="fi-grid">');
    ticks.forEach(function (t) {
      o.push('<line x1="' + B.r2(X(t)) + '" x2="' + B.r2(X(t)) + '" y1="' + top + '" y2="' + (H - 6) + '" stroke="#ddd" stroke-width="0.5"/>');
      o.push('<text x="' + B.r2(X(t)) + '" y="' + (top - 8) + '" text-anchor="middle" fill="#4a4a4a">' + C.esc(pct ? C.fmtValue(t, { kind: 'percent', decimals: 0 }) : String(t)) + '</text>');
    });
    o.push('</g><g class="fi-data bx-data">');
    rows.forEach(function (r, i) {
      var y = top + i * rowH + rowH / 2;
      o.push('<text x="0" y="' + y + '" dy="0.32em" font-size="15" fill="#000">' + C.esc(r.label.charAt(0).toUpperCase() + r.label.slice(1)) + '</text>');
      if (!r.marks.length) { return; }
      var xs = r.marks.map(function (m) { return X(m.v); });
      o.push('<line x1="' + B.r2(Math.min.apply(null, xs)) + '" x2="' + B.r2(Math.max.apply(null, xs)) + '" y1="' + y + '" y2="' + y + '" stroke="#999" stroke-width="1"/>');
      /* values: above the mark, pushed apart where two parties are close */
      var labs = r.marks.map(function (m) { return { y0: X(m.v), y: X(m.v), m: m }; });
      var gap = fs * (pct ? 2.6 : 2.4);
      C.layoutLabels(labs, gap, x0 + 4, x1 + 6).forEach(function (L) {
        var P = B.party(L.m.party);
        o.push('<text class="bx-lab ' + P.cls + '" data-party="' + P.code + '" x="' + B.r2(L.y) + '" y="' + (y - 11) + '" text-anchor="middle">' + C.esc(C.fmtValue(L.m.v, pct ? { kind: 'percent', decimals: 0 } : fmt)) + '</text>');
      });
      r.marks.forEach(function (m) { var P = B.party(m.party); o.push(B.markSvg(P.shape, X(m.v), y, 5, P.cls, false, ' data-party="' + P.code + '" data-q="' + C.esc(r.doc.id) + '"')); });
    });
    o.push('</g></svg>');
    return o.join('');
  }

  /* ====================================================================== the White House */

  function shortName(seg, room, fs) {
    var full = FI.str(seg).replace(/\s*\([^)]*\)\s*$/, '');
    if (C.textWidth(full, fs) <= room) { return full; }
    var parts = full.split(/\s+/).filter(function (x) { return !/\.$/.test(x); });
    var last = parts[parts.length - 1] || full;
    return C.textWidth(last, fs) <= room ? last : '';
  }

  function whiteHouse() {
    var doc = seriesOf(S.orders), host = $('#pol-wh');
    if (!doc) { $('#whitehouse').hidden = true; return []; }
    var pts = C.cleanPoints(doc).filter(function (p) { return p.v != null && p.n != null && p.n > 0; });
    if (!pts.length) { $('#whitehouse').hidden = true; return []; }
    var pf = { kind: 'percent', decimals: 1, suffix: '%' };
    var bars = pts.map(function (p) { return { t: p.t, share: p.v / p.n * 100, k: p.v, n: p.n, party: B.party(p.raw.party) ? p.raw.party : '', seg: p.segment, partial: p.partial }; });
    var done = bars.filter(function (b) { return !b.partial; }), lb = done[done.length - 1] || bars[bars.length - 1];
    var c = cell(FI.str(doc.title), S.orders, 'pol-c-orders');
    function yearOf(b) { return 'the year from ' + C.periodLabel(b.t, 'monthly'); }
    c.appendChild(figure(C.fmtValue(lb.share, pf), [h('b', { text: 'of orders in ' + yearOf(lb) }), C.fmtValue(lb.k, {}) + ' of ' + C.fmtValue(lb.n, {})]));
    var read = h('p', { class: 'bx-read' });
    var open = bars[bars.length - 1];
    var dflt = open.partial ? [h('span', { text: 'Since ' + C.periodLabel(open.t, 'monthly') + ': ' + C.fmtValue(open.share, pf) + ' (' + open.k + ' of ' + open.n + ')' })] : [];
    function rd(b) {
      read.textContent = '';
      if (!b) { dflt.forEach(function (n) { read.appendChild(n.cloneNode(true)); }); return; }
      read.appendChild(h('b', { text: 'Year from ' + C.periodLabel(b.t, 'monthly') + ' ' }));
      if (b.party) { read.insertAdjacentHTML('beforeend', B.partyMark(b.party) + ' '); }
      read.appendChild(document.createTextNode(FI.str(b.seg).replace(/\s*\([^)]*\)\s*$/, '') + ' · ' + C.fmtValue(b.share, pf) + ' (' + b.k + ' of ' + b.n + ')'));
    }
    rd(null);
    c.appendChild(read);
    var box = h('div', { class: 'bx-chart bx-chart-wide', id: 'pol-chart-orders' });
    c.appendChild(box);
    host.appendChild(c);
    $('#whitehouse-sub').textContent = FI.str(doc.population);
    B.mount(box, function (W, H) {
      var fs = 12.5, x0 = bars[0].t, x1 = bars[bars.length - 1].t + YEAR;
      var ys = C.yScaleCap(bars.map(function (b) { return b.share; }), true, 4);
      var fr = C.frame(W, H, x0, x1, ys, C.tickLabels(ys, { kind: 'percent', decimals: 0, suffix: '%' }), fs, { mr: 6, mt: Math.ceil(fs * 2.6) });
      var plot = fr.plot, o = [fr.o.join('')];
      /* administrations: a rule over each one's years, its name and party mark above it */
      var segs = [];
      bars.forEach(function (b) { var s = segs[segs.length - 1]; if (s && s.seg === b.seg) { s.t1 = b.t + YEAR; } else { segs.push({ seg: b.seg, party: b.party, t0: b.t, t1: b.t + YEAR }); } });
      o.push('<g class="pol-admins">');
      segs.forEach(function (s) {
        var a = fr.X(s.t0) + 1.5, b = fr.X(s.t1) - 1.5, P = B.party(s.party);
        var nm = shortName(s.seg, b - a - 14, fs);
        o.push('<line class="bx-line pol-admin-rule' + (P ? ' ' + P.cls : '') + '"' + (P ? ' data-party="' + P.code + '"' : '') + ' x1="' + B.r2(a) + '" x2="' + B.r2(b) + '" y1="' + B.r2(plot.top - 5) + '" y2="' + B.r2(plot.top - 5) + '" stroke-width="2"' +
          (P && P.dash ? ' stroke-dasharray="' + P.dash + '"' : '') + '/>');
        if (P) { o.push(B.markSvg(P.shape, a + 4, plot.top - 15, 3.4, P.cls, false, ' data-party="' + P.code + '"')); }
        o.push('<text class="pol-admin" x="' + B.r2(a + 12) + '" y="' + B.r2(plot.top - 11) + '" fill="#000">' + C.esc(nm || (P ? P.letter : '')) + '</text>');
      });
      o.push('</g><g class="fi-data bx-data">');
      var meta = { plot: plot, x0: x0, x1: x1, ts: [], lines: [] };
      bars.forEach(function (b, i) {
        var a = fr.X(b.t), e = fr.X(b.t + YEAR), w = Math.max(2, (e - a) * 0.72), x = a + ((e - a) - w) / 2;
        var y = fr.Y(b.share), P = B.party(b.party);
        meta.ts.push(b.t + YEAR / 2);
        if (b.share > 0) {
          o.push('<rect class="bx-bar bx-rise' + (b.partial ? ' bx-hollow' : '') + (P ? ' ' + P.cls : '') + '"' + (P ? ' data-party="' + P.code + '"' : '') + ' data-t="' + b.t + '" x="' + B.r2(x) + '" y="' + B.r2(y) +
            '" width="' + B.r2(w) + '" height="' + B.r2(Math.max(0.5, plot.bottom - y)) + '"' + (b.partial ? ' stroke-width="1.2"' : '') + ' data-i="' + i + '"/>');
        } else {
          o.push('<line class="bx-line pol-zero' + (P ? ' ' + P.cls : '') + '"' + (P ? ' data-party="' + P.code + '"' : '') + ' x1="' + B.r2(x) + '" x2="' + B.r2(x + w) + '" y1="' + B.r2(plot.bottom - 1) + '" y2="' + B.r2(plot.bottom - 1) + '" stroke-width="2"/>');
        }
      });
      o.push('</g><g class="bx-hover" visibility="hidden" aria-hidden="true"><line class="bx-guide" x1="0" x2="0" y1="' + B.r2(plot.top) + '" y2="' + B.r2(plot.bottom) + '" stroke="#000" stroke-width="0.75"/></g>');
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" class="fi-chart bx-svg" font-size="' + fs + '" role="img" aria-label="' +
        C.esc(FI.str(doc.title) + ' as a share of all executive orders, by year of each presidential term; ' + yearOf(lb) + ': ' + C.fmtValue(lb.share, pf)) + '">' + o.join('') + '</svg>';
      return { svg: svg, meta: meta, onRead: function (t) { rd(t == null ? null : bars[meta.ts.indexOf(t)]); } };
    });
    /* bars rise one after another */
    return [doc];
  }

  /* ====================================================================== boot */

  function key() {
    var ul = $('#pol-key');
    ['d', 'r', 'i'].forEach(function (p) {
      var item = h('li', null, [B.partyLabel(p)]);
      if (p === 'i') { item.append(' and others'); }
      ul.appendChild(item);
    });
  }

  function boot() {
    var ids = [S.sponsor, S.both, S.support, S.orders].concat(S.feelings, S.trust);
    FI.loadCore({ series: ids, metadata: false, qa: false }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); B.ready(); return; }
      function extra(id) { var it = store.itemById[id]; return it ? FI.loadJSON(FI.ROOT + it.file) : Promise.resolve(null); }
      return Promise.all([extra(X.members), extra(X.map), extra(X.mix), extra(window.FIDebate.id), extra(window.FIGeography.policy)]).then(function (res) {
        key();
        window.FIDebate.mount(res[3]);
        window.FIGeography.mount(res[3]);
        window.FIGeography.mount(res[4]);
        var used = congress();
        policyAreas(res[2]);
        if (!used.length && !res[2]) { $('#congress').hidden = true; } else { sources($('#congress-src'), used.concat([res[2]])); }
        if (members(res[0], res[1])) { sources($('#members-src'), [res[0]]); }
        var pub = publicOpinion();
        if (!pub.length) { $('#public').hidden = true; } else { sources($('#public-src'), pub); }
        var wh = whiteHouse();
        sources($('#whitehouse-src'), wh);
        return stateCards();
      }).then(function () {
        B.jump([{ id: 'diplomacy', label: 'UN speeches' }, { id: 'guidelines', label: 'AI guidelines' }, { id: 'congress', label: 'Congress' }, { id: 'members', label: 'Members' }, { id: 'public', label: 'The public' }, { id: 'whitehouse', label: 'White House' }]);
        B.ready();
        if (/^#(diplomacy|delegations|guidelines|congress|members|public|whitehouse)$/.test(location.hash)) { var el = document.getElementById(location.hash.slice(1)); if (el) { el.scrollIntoView({ block: 'start' }); } }
      });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); B.ready(); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
