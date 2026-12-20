/* Friction Index: shared page core. Same-origin relative fetches only; no storage, no analytics.
   Exposes window.FI: data loading, hash state, open-period view, crosshair interaction, card builder, small DOM helpers. */
(function () {
  'use strict';

  var C = window.FIChart;
  /* data root relative to the page: <html data-root="./"> (the site lives at the repo root) */
  var ROOT = (document.documentElement.getAttribute('data-root') || './').replace(/[^A-Za-z0-9./_-]/g, '');
  var now = new Date();
  var TODAY = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  var printedOn = TODAY;
  var DAY = 864e5;
  // Locally served copies replay the data edition. Live sites still use the
  // reader's real day, so delayed updates continue to trigger freshness notices.
  var savedDay = document.querySelector('meta[name="fi-day"]');
  if (savedDay && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && realDay(savedDay.content)) {
    TODAY = C.parseDate(savedDay.content);
    if (TODAY !== printedOn && document.querySelector('footer.colophon')) {
      document.querySelector('footer.colophon').append(h('p', { class: 'replay-day',
        text: 'Local edition · Charts and freshness checks as of ' + savedDay.content }));
    }
  }

  /* ---------- DOM helpers ---------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) { return; }
        if (k === 'text') { e.textContent = v; }
        else if (k === 'class') { e.className = v; }
        else if (k === 'html') { e.innerHTML = v; }
        else { e.setAttribute(k, v === true ? '' : String(v)); }
      });
    }
    (kids || []).forEach(function (k) {
      if (k == null || k === false) { return; }
      e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
    });
    return e;
  }

  function str(v) { return typeof v === 'string' ? v : (typeof v === 'number' && isFinite(v) ? String(v) : ''); }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null; }
  function hostOf(u) { var m = /^https?:\/\/([^/?#]+)/i.exec(u || ''); return m ? m[1].replace(/^www\./, '') : (u || ''); }
  function extLink(u, text) {
    var href = safeUrl(u);
    if (!href) { return document.createTextNode(text || ''); }
    return h('a', { href: href, rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', text: text || hostOf(href) });
  }
  /* Never copy the current URL, free-form filters, account information or private paths into public reports. */
  function feedbackLink(kind, id, label) {
    var chart = validId(id) && metaOf(id) ? 'https://frictionindex.org/series.html?id=' + encodeURIComponent(id) : '';
    var proposal = kind === 'source';
    var heading = proposal ? 'Source proposal' : 'Correction';
    var prompts = proposal ? [
      'What question could this answer?', 'Who and where does the source cover?',
      'Publisher, public URL and example value', 'Update schedule, access terms and known limits'
    ] : [
      chart || 'Public page link', 'Place, date and measurement',
      'What is shown and what should change?', 'Public evidence or steps to reproduce'
    ];
    var u = new URL('https://github.com/evnsnclr/frictionindex-site/issues/new');
    u.searchParams.set('title', heading + (chart ? ' · ' + id : ''));
    u.searchParams.set('body', 'This is public. Omit personal records, restricted material and credentials.\n\n' + prompts.join('\n\n'));
    return extLink(u.href, label);
  }
  function relPath(p) {
    if (typeof p !== 'string' || !p || /^[a-z]+:|^\/|\.\.|\\/i.test(p)) { return null; }
    return p;
  }
  function validId(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id); }

  /* ---------- fetching (concurrency-capped) ---------- */

  var active = 0, queue = [], requested = 0, settled = 0;
  /* generated loading line: files requested and arrived so far (index.html #load-progress) */
  function progress() {
    var el = document.getElementById('load-progress');
    if (!el) { return; }
    el.textContent = (document.documentElement.classList.contains('fi-ready') && settled >= requested) ? loadedText() : 'loading data: ' + settled + ' of ' + requested + ' files';
  }
  function loadedText() { return settled + ' data files loaded'; }
  // Keep the actual response digest separate from parsed data. Transient CDN
  // skew must not put a newer file's receipt on an older chart or export.
  var responseDigests = new WeakMap();
  var pageManifest = $('meta[name="fi-manifest"]');
  async function readJSON(r) {
    if (!r.ok) { return null; }
    if (!pageManifest || !window.crypto || !window.crypto.subtle) { return r.json(); }
    var bytes = await r.arrayBuffer();
    var value = JSON.parse(new TextDecoder().decode(bytes));
    if (value && typeof value === 'object') { responseDigests.set(value, await sha256(bytes)); }
    return value;
  }
  function sameEdition(path, value, manifest) {
    if (!pageManifest) { return true; } // plain source preview, no release claim
    var file = store.files[path];
    return !!file && responseDigests.get(manifest || store.manifest) === pageManifest.content &&
      responseDigests.get(value) === file.sha256;
  }
  function pump() {
    while (active < 10 && queue.length) {
      var job = queue.shift();
      active++;
      fetch(job.url, { cache: 'no-cache', credentials: 'omit' })
        .then(readJSON)
        .catch(function () { return null; })
        .then((function (j) { return function (val) { active--; settled++; progress(); j.resolve(val); pump(); }; })(job));
    }
  }
  function loadJSON(url) {
    if (!url) { return Promise.resolve(null); }
    requested++; progress();
    return new Promise(function (resolve) { queue.push({ url: url, resolve: resolve }); pump(); });
  }

  var store = { registry: null, stages: [], entries: [], byId: {}, series: {}, status: {}, statusDoc: null, releases: [], releaseDoc: null, chatgpt: null,
    qa: null, extras: null, items: [], itemById: {}, site: null, manifest: null, files: {}, vint: {}, extraStatus: {} };

  function stagesOf(reg) {
    var out = [];
    (Array.isArray(reg && reg.stages) ? reg.stages : []).forEach(function (s) {
      if (isObj(s) && typeof s.id === 'string') { out.push({ id: s.id, label: str(s.label) || s.id, lead: validId(s.lead) ? s.lead : null }); }
    });
    return out;
  }

  function releaseMarks(doc) {
    var list = isObj(doc) && Array.isArray(doc.releases) ? doc.releases : [];
    var out = [];
    list.forEach(function (r) {
      if (!isObj(r) || (r.flagship !== true && r.anchor !== true)) { return; }
      var t = C.parseDate(r.date);
      if (t == null) { return; }
      var name = str(r.display_name) || str(r.name) || 'Release';
      var dark = r.anchor === true || /^chatgpt$/i.test(str(r.name).trim());
      out.push({ t: t, dark: dark, name: name, org: str(r.org), label: name + (str(r.org) ? ' (' + r.org + ')' : '') + ', ' + C.dateLabel(t) });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  /* opts.series: true = all live series files; array = only those ids; false = none.
     opts.progressive: resolve once registry, status, overlay (and qa/extras) are in; series files keep arriving.
     FI.seriesDone is a promise for all requested series; opts.onSeries(id) fires as each one settles. */
  function loadCore(opts) {
    opts = opts || {};
    return Promise.all([loadJSON(ROOT + 'data/registry.json'), loadJSON(ROOT + 'data/status.json')]).then(function (res) {
      var reg = res[0];
      if (!isObj(reg) || !Array.isArray(reg.series)) { return false; }
      store.registry = reg;
      store.stages = stagesOf(reg);
      if (isObj(res[1])) {
        store.statusDoc = res[1];
        footUpdated();
        (Array.isArray(res[1].series) ? res[1].series : []).forEach(function (x) {
          if (isObj(x) && typeof x.id === 'string') { store.status[x.id] = x; }
        });
        (Array.isArray(res[1].extras) ? res[1].extras : []).forEach(function (x) {
          if (isObj(x) && typeof x.id === 'string') { store.extraStatus[x.id] = x; }
        });
      }
      var order = {};
      store.stages.forEach(function (s, i) { order[s.id] = i; });
      reg.series.forEach(function (e, i) {
        if (!isObj(e) || !validId(e.id) || e.live !== true) { return; }
        var file = relPath(e.file) || ('data/series/' + e.id + '.json');
        var ent = { id: e.id, file: file, stage: str(e.stage), tier: str(e.tier), pipeline: str(e.pipeline), schedule: str(e.schedule), idx: i, missing: false,
          chain: e.chain !== false && str(e.stage) !== 'context', names_ai: e.names_ai === true, population: str(e.population), measure_kind: str(e.measure_kind),
          denominator: str(e.denominator), n_role: str(e.n_role), default_view: str(e.default_view), key_env: str(e.key_env), kind: 'series',
          /* a series that belongs to a page of its own (politics.html) and not to a stage's lists, the home page or the counts */
          section: str(e.section), sample: str(e.sample) };
        store.entries.push(ent);
        store.byId[e.id] = ent;
      });
      store.entries.sort(function (a, b) {
        var sa = order[a.stage] == null ? 99 : order[a.stage], sb = order[b.stage] == null ? 99 : order[b.stage];
        return sa - sb || a.idx - b.idx;
      });
      var want = opts.series === true ? store.entries : (Array.isArray(opts.series) ? store.entries.filter(function (e) { return opts.series.indexOf(e.id) >= 0; }) : []);
      /* queue order = request order: overlay and manifests first, then series files in chain order */
      var jobs = [];
      jobs.push(loadJSON(ROOT + (relPath(reg.overlay) || 'data/overlays/releases.json')).then(function (d) {
        store.releaseDoc = d; store.releases = releaseMarks(d);
        store.releases.forEach(function (r) { if (r.dark) { store.chatgpt = r.t; } });
      }));
      if (opts.qa !== false) { jobs.push(loadJSON(ROOT + 'data/qa.json').then(function (d) { store.qa = isObj(d) ? d : null; buildLagTable(); })); }
      if (opts.metadata !== false) {
        jobs.push(loadJSON(ROOT + 'data/site.json').then(function (d) { store.site = isObj(d) ? d : null; }));
        jobs.push(loadJSON(ROOT + 'data/manifest.json').then(function (d) {
          store.manifest = isObj(d) ? d : null;
          (store.manifest && Array.isArray(store.manifest.files) ? store.manifest.files : []).forEach(function (f) { if (isObj(f) && typeof f.path === 'string') { store.files[f.path] = f; } });
        }));
        jobs.push(loadJSON(ROOT + 'data/vintages/index.json').then(function (d) { store.vint = isObj(d) ? d : {}; }));
      }
      if (opts.extras !== false) {
        jobs.push(loadJSON(ROOT + 'data/extras.json').then(function (d) {
          store.extras = isObj(d) ? d : null;
          (store.extras && Array.isArray(store.extras.items) ? store.extras.items : []).forEach(function (it, i) {
            if (!isObj(it) || !validId(it.id) || it.live !== true || !relPath(it.file)) { return; }
            var x = { id: it.id, file: it.file, kind: str(it.kind), schedule: str(it.schedule), pipeline: str(it.pipeline), stage: str(it.stage), tier: str(it.tier), chain: it.chain !== false && str(it.stage) !== 'context',
              names_ai: it.names_ai === true, population: str(it.population), measure_kind: str(it.measure_kind), title: str(it.title), licence: Array.isArray(it.licence) ? it.licence : [], idx: i,
              section: str(it.section) };
            store.items.push(x); store.itemById[x.id] = x;
          });
          store.items.sort(function (a, b) { return (order[a.stage] == null ? 99 : order[a.stage]) - (order[b.stage] == null ? 99 : order[b.stage]) || a.idx - b.idx; });
        }));
      }
      var sjobs = want.map(function (e) {
        return loadJSON(ROOT + e.file).then(function (s) {
          if (isObj(s) && Array.isArray(s.points)) { store.series[e.id] = s; } else { e.missing = true; }
          e.settled = true;
          if (opts.onSeries) { try { opts.onSeries(e.id); } catch (err) { /* keep loading */ } }
        });
      });
      FI.seriesDone = Promise.all(sjobs);
      if (opts.progressive) { return Promise.all(jobs).then(function () { return true; }); }
      return Promise.all(jobs.concat(sjobs)).then(function () { return true; });
    });
  }

  /* "Updated <date>" (the date data/status.json was written), linking to the status page: in the footer of every
     page, and in the line under the home page's masthead */
  function footUpdated() {
    var g = store.statusDoc ? C.parseDate(str(store.statusDoc.generated)) : null;
    if (g == null) { return; }
    ['foot-updated', 'mast-updated'].forEach(function (id) {
      var a = document.getElementById(id);
      if (a) { a.textContent = 'Updated ' + C.dateLabel(g); }
    });
  }

  /* The bar that follows down a long page (nav#jump, .jump in style.css): the wordmark, then one link per part of
     the page. items: [{id, label}] of parts that are on the page; it shows once `after` (an element) has scrolled
     `offset` px or closer to the top edge. opts.min: fewest items worth a bar (2). */
  function jump(items, opts) {
    opts = opts || {};
    var bar = document.getElementById('jump'), after = opts.after, offset = opts.offset || 0;
    items = (items || []).filter(function (it) { it.el = document.getElementById(it.id); return it.el && !it.el.hidden; });
    if (!bar || !after || bar.firstChild || items.length < (opts.min || 2)) { return; }
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var inner = h('div', { class: 'jump-in' });
    inner.appendChild(h('a', { class: 'jump-home', href: '#top', text: $('.wordmark a').textContent }));
    var list = h('ol', { class: 'jump-list', role: 'list' });
    items.forEach(function (it) { it.a = h('a', { href: '#' + it.id, text: it.label }); list.appendChild(h('li', null, [it.a])); });
    inner.appendChild(list);
    bar.appendChild(inner);
    bar.hidden = false;
    var on = false, current = null, raf = 0;
    function update() {
      raf = 0;
      var show = after.getBoundingClientRect().bottom < offset;
      if (show !== on) { on = show; bar.classList.toggle('jump-on', on); }
      if (!on) { return; }
      var line = bar.offsetHeight + Math.max(24, window.innerHeight * 0.3), now = null;
      /* the part whose top has passed under the bar most recently, in page order; at the foot of the page the last
         part is the one on screen, however short it is */
      items.map(function (it) { return { it: it, top: it.el.getBoundingClientRect().top }; }).sort(function (a, b) { return a.top - b.top; })
        .forEach(function (x, i, all) {
          var foot = i === all.length - 1 && window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 2;
          if (x.top <= line || (foot && x.top < window.innerHeight)) { now = x.it; }
        });
      if (now === current) { return; }
      current = now;
      items.forEach(function (it) { if (it === now) { it.a.setAttribute('aria-current', 'location'); } else { it.a.removeAttribute('aria-current'); } });
      if (now && list.scrollWidth > list.clientWidth) {
        var left = Math.max(0, now.a.offsetLeft - (list.clientWidth - now.a.offsetWidth) / 2);
        if (list.scrollTo) { list.scrollTo({ left: left, behavior: still || opts.still ? 'auto' : 'smooth' }); } else { list.scrollLeft = left; }
      }
    }
    function queue() { if (!raf) { raf = requestAnimationFrame(update); } }
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    update();
  }

  function loadSeries(ids) {
    return Promise.all(ids.map(function (id) {
      var e = store.byId[id];
      if (!e || store.series[id]) { return Promise.resolve(); }
      return loadJSON(ROOT + e.file).then(function (s) { if (isObj(s) && Array.isArray(s.points)) { store.series[id] = s; } else { e.missing = true; } });
    }));
  }

  /* ---------- hash state ---------- */

  var state = { range: 'all', rel: false, open: false, q: '' };
  var listeners = [];

  function parseHash() {
    var out = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
      if (!kv) { return; }
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : kv.slice(i + 1);
      try { out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { /* ignore */ }
    });
    return out;
  }

  function readHash(extra) {
    var p = parseHash();
    state.range = /^(2y|5y|all)$/.test(p.range || '') ? p.range : 'all';
    state.rel = p.rel === 'on' || p.releases === 'on';
    state.open = p.open === 'on';
    state.q = typeof p.q === 'string' ? p.q.slice(0, 80) : '';
    (extra || []).forEach(function (k) { state[k] = p[k] != null ? p[k] : null; });
    return state;
  }

  function hashString(extra) {
    var parts = [];
    if (state.range !== 'all') { parts.push('range=' + state.range); }
    if (state.rel) { parts.push('rel=on'); }
    if (state.open) { parts.push('open=on'); }
    if (state.q) { parts.push('q=' + encodeURIComponent(state.q)); }
    (extra || []).forEach(function (k) { if (state[k] != null && state[k] !== '') { parts.push(k + '=' + encodeURIComponent(state[k])); } });
    return parts.length ? '#' + parts.join('&') : '';
  }

  /* push = new history entry (so Back restores); replace for typing */
  function writeHash(push, extra) {
    var s = hashString(extra);
    var url = location.pathname + location.search + s;
    try {
      if (push) { history.pushState(null, '', url); } else { history.replaceState(null, '', url); }
    } catch (e) { /* ignore */ }
  }

  function onState(fn) { listeners.push(fn); }
  function emit() { listeners.forEach(function (fn) { fn(state); }); }
  window.addEventListener('hashchange', function () { readHash(FI.hashExtra); emit(); });
  window.addEventListener('popstate', function () { readHash(FI.hashExtra); emit(); });

  /* ---------- views of a series ---------- */

  /* Series copy with open-period points removed unless the toggle is on. */
  function view(s, showOpen) {
    /* incomplete periods are always drawn (hollow last point); the old hide-open-period view is kept for exports only */
    if (!s || showOpen !== 'hide') { return s; }
    var pts = C.cleanPoints(s);
    var open = C.openPoints(pts, s.cadence, TODAY);
    if (!open.length) { return s; }
    var drop = {};
    open.forEach(function (p) { drop[p.iso] = true; });
    var copy = {};
    Object.keys(s).forEach(function (k) { copy[k] = s[k]; });
    copy.points = s.points.filter(function (p) { return !(p && drop[p.t] && p.partial === true); });
    var dropT = {};
    open.forEach(function (p) { dropT[p.t] = true; });
    if (s._lines) { copy._lines = s._lines.map(function (l) { return { key: l.key, label: l.label, kind: l.kind, party: l.party, pts: l.pts.filter(function (q) { return !dropT[q.t]; }) }; }); }
    copy._hiddenOpen = open;
    return copy;
  }

  function summaryOf(id, s) {
    var e = store.byId[id] || {};
    var raw = store.series[id] || s;
    var sm = C.summary(s, TODAY, { tier: e.tier || str(s && s.tier), status: store.status[id], stale: staleInfo(id, raw).stale });
    if (s && s._suppressed) { sm.flags.push(s._suppressed + ' below n ' + s._minN + ' not drawn'); }
    if (s && s._incomplete) { sm.flags.push(s._incomplete + ' incomplete not drawn'); }
    return sm;
  }

  /* ---------- metadata computed from the contract fields ---------- */

  function metaOf(id) { return store.byId[id] || store.itemById[id] || null; }
  function qaOf(id) { var q = store.qa; return q && isObj(q.by_id) && isObj(q.by_id[id]) ? q.by_id[id] : null; }
  function qaCheck(id, rule) {
    var q = qaOf(id);
    var list = q && Array.isArray(q.checks) ? q.checks : [];
    for (var i = 0; i < list.length; i++) { if (isObj(list[i]) && list[i].rule === rule) { return list[i]; } }
    return null;
  }
  /* minimum n for drawing a share: the QA small-n threshold for the series */
  function minN(id) {
    var c = qaCheck(id, 'small_n');
    var t = c && isObj(c.detail) ? C.toNum(c.detail.threshold) : null;
    return t != null && t > 0 ? t : null;
  }

  /* One staleness table: the QA rules' max_lag_days per series as written to data/qa.json, applied to today's date
     (lag = today - end of the last observed period, or data_through). Files QA does not cover (extras) use the
     cadence table in chart.js, which carries the QA defaults. */
  function buildLagTable() {}
  function lastObserved(s) {
    var nn = C.cleanPoints(s).filter(function (p) { return p.v != null; });
    return nn.length ? nn[nn.length - 1] : null;
  }
  function staleInfo(id, s) {
    var cad = str(s && s.cadence);
    var c = qaCheck(id, 'staleness');
    var max = c && isObj(c.detail) ? C.toNum(c.detail.max_lag_days) : null;
    var basis = max != null ? 'qa' : 'cadence';
    if (max == null) { max = C.staleDays(cad); }
    var last = lastObserved(s);
    if (s && Array.isArray(s.countries)) {
      s.countries.forEach(function (c) {
        var end = isObj(c) ? lastObserved(c) : null;
        if (end && (!last || end.t > last.t || (end.t === last.t && !end.partial))) { last = end; }
      });
    }
    var ref = null;
    if (s && C.parseDate(str(s.data_through)) != null) { ref = C.parseDate(str(s.data_through)); }
    else if (last) {
      // periodEnd is the exclusive upper bound used by the chart.
      var upper = C.periodEnd(last.t, cad);
      ref = upper == null ? last.t : Math.min(TODAY, upper - DAY);
    }
    var lag = ref == null ? null : Math.round((TODAY - ref) / DAY);
    return { stale: lag != null && lag > max, lag: lag, max: max, basis: basis, last: last };
  }
  /* an extras file: its period end (geo/mix), data_through, or last point of any line */
  function extraRef(doc) {
    if (!isObj(doc)) { return null; }
    if (isObj(doc.period) && C.parseDate(str(doc.period.to)) != null) { return C.parseDate(doc.period.to); }
    if (C.parseDate(str(doc.data_through)) != null) { return C.parseDate(doc.data_through); }
    var best = null;
    (Array.isArray(doc.countries) ? doc.countries : [{ points: doc.points }]).forEach(function (c) {
      var l = isObj(c) ? lastObserved({ points: c.points }) : null;
      if (l && (best == null || l.t > best)) { best = l.t; }
    });
    if (best == null && C.toNum(doc.year) != null) { best = Date.UTC(+doc.year, 11, 31); }
    return best;
  }

  var MEASURE = { count: 'count', share: 'share', index: 'index', rank: 'rank', price: 'price', survey_share: 'survey share', amount: 'amount', rate: 'rate' };
  /* short computed line under a subtitle: measure kind · population · what n counts */
  function popLine(m, s) {
    m = m || {};
    var kind = str(s && s.measure_kind) || m.measure_kind;
    var pop = str(s && s.population) || m.population;
    var den = str(s && s.denominator) || m.denominator;
    var parts = [];
    if (s && s._share) { kind = 'share'; }  /* the drawn view is 100 v / n, whatever the stored kind */
    if (kind) { parts.push(MEASURE[kind] || kind); }
    if (pop) { parts.push(pop); }
    if (den) { parts.push(((s && s.n_role) || m.n_role) === 'context' ? 'also shown · ' + den : 'out of: ' + den); }
    return parts.join(' · ');
  }
  /* licence ids that carry conditions beyond attribution (NC, SA, ODbL) for a deployed file */
  function licenceIds(path) {
    var f = store.files[path];
    return f && Array.isArray(f.licence) ? f.licence.map(str).filter(Boolean) : [];
  }
  function licenceTags(path) {
    return licenceIds(path).filter(function (x) { return /(?:^|-)(?:NC|SA)(?:-|$)|ODbL/.test(x); });  /* whole id parts: not "Licence" or "Usage" */
  }
  /* records-name-AI share for cards outside the chain */
  function aiShareText(s) {
    var a = s && isObj(s.ai_named_share) ? s.ai_named_share : null;
    if (!a) { return s && s.chain === false ? { text: 'records naming AI: not in file', title: 'not recorded for this series' } : null; }
    var v = C.toNum(a.v), n = C.toNum(a.n);
    if (v == null) { return { text: 'records naming AI: not computable', title: str(a.basis) }; }
    return { text: 'records naming AI: ' + C.fmtValue(v, { kind: 'percent', decimals: 1 }) + (n != null ? ' of ' + C.fmtValue(n, { kind: 'number' }) : ''), title: str(a.basis) };
  }
  function flagShareText(s) {
    var a = s && isObj(s.upstream_flag_share) ? s.upstream_flag_share : null;
    if (!a || C.toNum(a.v) == null) { return null; }
    return C.fmtValue(a.v, { kind: 'percent', decimals: 1 }) + (C.toNum(a.n) != null ? ' of ' + C.fmtValue(a.n, { kind: 'number' }) : '') + ' ' + str(a.label);
  }
  function shortLabel(label) { var t = str(label); var i = t.indexOf(':'); return (i > 0 ? t.slice(0, i) : t).trim(); }

  /* Display copy of a series file: share view (100*v/n) when the file defaults to it or mode asks,
     shares below the QA minimum n not drawn, second lines from `lines`, computed breaks from qa.json. */
  function shareAble(raw) {
    var pts = raw && Array.isArray(raw.points) ? raw.points : [];
    var complete = pts.filter(function (p) { return isObj(p) && C.toNum(p.v) != null && p.partial !== true; });
    if (!complete.length || str(raw.measure_kind) !== 'count' || raw.n_role === 'context') { return false; }
    return complete.some(function (p) { return C.toNum(p.n) > 0; }) && complete.every(function (p) {
      var v = C.toNum(p.v), n = C.toNum(p.n);
      return n != null && v >= 0 && v <= n;
    });
  }
  /* count-of-n: a share whose every point has the same small n (n <= OF_N_MAX, e.g. 12 District reports) reads as
     "9 of 12" rather than a percent; the chart axis stays in percent */
  var OF_N_MAX = 20;
  function fixedN(raw) {
    var ns = {}, k = 0, only = null;
    raw.points.forEach(function (p) { var n = isObj(p) && C.toNum(p.v) != null ? C.toNum(p.n) : null; if (n != null && !ns[n]) { ns[n] = true; k++; only = n; } });
    return k === 1 && only > 0 && only <= OF_N_MAX && Math.round(only) === only ? only : null;
  }
  /* coverage measures (amount, index, rate, price, rank) carry n as units covered: a partial period covering fewer
     units than the latest complete period is incomplete, not a fall, and is not drawn */
  var COVERAGE_KINDS = { amount: 1, index: 1, rate: 1, price: 1, rank: 1 };
  var COUNT_OF_N_MAX = 100;
  function smallBase(raw) {
    return raw.points.every(function (p) {
      if (!isObj(p) || C.toNum(p.v) == null) { return true; }
      var n = C.toNum(p.n);
      return n != null && n > 0 && n <= COUNT_OF_N_MAX && C.toNum(p.v) <= n;
    });
  }
  function lastCompleteN(raw) {
    var best = null, bt = '';
    raw.points.forEach(function (p) { if (isObj(p) && p.partial !== true && C.toNum(p.v) != null && C.toNum(p.n) != null && str(p.t) > bt) { bt = str(p.t); best = C.toNum(p.n); } });
    return best;
  }
  function display(id, raw, mode) {
    if (!isObj(raw) || !Array.isArray(raw.points)) { return raw; }
    var copy = {};
    Object.keys(raw).forEach(function (k) { copy[k] = raw[k]; });
    var share = shareAble(raw) && (mode === 'share' || (mode !== 'count' && str(raw.default_view) === 'share'));
    var decl = (Array.isArray(raw.lines) ? raw.lines : []).filter(function (l) { return isObj(l) && /^v_[A-Za-z0-9_]+$/.test(str(l.key)); });
    var keys = decl.map(function (l) { return l.key; });
    var thr = minN(id), supp = 0, inc = 0, maxShare = 0;
    var ofN = share ? fixedN(raw) : null;
    var covN = !share && COVERAGE_KINDS[str(raw.measure_kind)] ? lastCompleteN(raw) : null;
    /* a share is not drawn for a partial period whose denominator jumped past the QA n_change threshold */
    var nc = qaCheck(id, 'n_change'), jumped = {};
    if (share && nc && isObj(nc.detail) && Array.isArray(nc.detail.moved)) { nc.detail.moved.forEach(function (m) { if (isObj(m)) { jumped[str(m.t)] = true; } }); }
    copy.points = raw.points.map(function (p) {
      if (!isObj(p)) { return p; }
      var q = {};
      Object.keys(p).forEach(function (k) { q[k] = p[k]; });
      var n = C.toNum(p.n);
      if (share) {
        if (ofN != null && C.toNum(p.v) != null) { q._k = C.toNum(p.v); }
        q.v = n > 0 && C.toNum(p.v) != null && p.v >= 0 && p.v <= n ? 100 * p.v / n : null;
        keys.forEach(function (k) { if (C.toNum(p[k]) != null) { q[k] = n > 0 ? 100 * p[k] / n : null; } });
        if (q.v != null) { maxShare = Math.max(maxShare, q.v); }
      }
      if (p.partial === true && q.v != null && ((share && jumped[str(p.t)]) || (covN != null && n != null && n < covN))) {
        q.v = null; keys.forEach(function (k) { if (q[k] != null) { q[k] = null; } });
        q.incomplete = true; inc++;
      }
      var ratio = share || C.toNum(p.count) != null;
      if (ratio && thr != null && n != null && n < thr && q.v != null) {
        q.v = null; keys.forEach(function (k) { if (q[k] != null) { q[k] = null; } });
        q.suppressed = true; supp++;
      }
      return q;
    });
    if (share) {
      copy.format = { kind: 'percent', decimals: maxShare < 1 ? 2 : 1 };
      copy._share = true;
      if (copy.chart === 'bars') { copy.chart = 'line'; }
    }
    copy._shareAble = shareAble(raw);
    /* a count with its base on every point, all bases small (every n <= COUNT_OF_N_MAX), read in the count view:
       "0 of 21", the base of that period; the axis stays in counts */
    copy._countOfN = !share && copy._shareAble && smallBase(raw);
    copy._suppressed = supp; copy._minN = thr; copy._incomplete = inc; copy._ofN = ofN;
    var cb = [];
    var q = qaOf(id);
    (q && Array.isArray(q.computed_breaks) ? q.computed_breaks : []).forEach(function (b) {
      if (!isObj(b) || C.parseDate(str(b.t)) == null) { return; }
      var ln = decl.filter(function (l) { return l.key === b.line; })[0];
      /* "Reworded only, 10% or more of the total": the second line's short name and the share at which QA marks the break */
      var lab = [ln ? shortLabel(ln.label) : '', C.toNum(b.threshold_pct) != null ? b.threshold_pct + '% or more of the total' : ''].filter(Boolean).join(', ');
      cb.push({ t: b.t, label: lab, computed: true });
    });
    copy.breaks = (Array.isArray(raw.breaks) ? raw.breaks : []).concat(cb);
    copy._computedBreaks = cb;
    var segOf = {};
    C.cleanPoints(copy).forEach(function (cp) { segOf[cp.iso] = cp.seg; });
    copy._lines = decl.map(function (l) {
      var pts = [];
      copy.points.forEach(function (p) {
        if (!isObj(p)) { return; }
        var t = C.parseDate(p.t), v = C.toNum(p[l.key]);
        if (t != null && (v != null || p[l.key] === null)) { pts.push({ t: t, v: v, seg: segOf[p.t] || 0, partial: p.partial === true, withheld: p.suppressed === true || p.incomplete === true }); }
      });
      return { key: l.key, label: str(l.label) || l.key, kind: str(l.kind) || 'component', party: /^(d|r|i|other)$/.test(str(l.party)) ? l.party : '', pts: pts };
    }).filter(function (l) { return l.pts.length; });
    return copy;
  }

  /* Successful collection from status, changed values from the snapshot log. */
  function checkedChanged(id) {
    var v = isObj(store.vint[id]) ? store.vint[id] : null;
    return v ? { checked: C.parseDate(str((store.status[id] || {}).last_ok)), changed: C.parseDate(str(v.last_vintage)), vintages: C.toNum(v.vintages) } : null;
  }

  /* lines key: swatch + label per declared line */
  function linesKey(s) {
    var ls = s && s._lines ? s._lines : [];
    if (!ls.length) { return null; }
    var ul = h('ul', { class: 'lines-key', 'aria-label': 'Lines' });
    /* short labels: the main line by its file label or the title (a share or not: the axis already says percent),
       each second line by its label up to a colon (the full label in its tooltip) */
    var mainLabel = str(s.line_label) || shortLabel(str(s.title)) || MEASURE[str(s.measure_kind)] || 'value';
    ul.appendChild(h('li', null, [h('span', { class: 'sw', html: swatchSvg(C.STYLES[0]) }), h('span', { class: 'lk-label', text: mainLabel })]));
    ls.forEach(function (l, i) {
      var st = C.LINE_STYLES[l.kind === 'alt' ? 0 : 1 + (i % (C.LINE_STYLES.length - 1))];
      var sw = swatchSvg(st);
      if (s.chart === 'points') { sw = sw.replace('</svg>', C.shapeMark(i, 13, 5, st[1], l.key) + '</svg>'); }
      ul.appendChild(h('li', { 'data-key': l.key, title: l.label }, [h('span', { class: 'sw', html: sw }), h('span', { class: 'lk-label', text: shortLabel(l.label) || l.label })]));
    });
    partyMarks(ul, s);
    return ul;
  }
  function swatchSvg(st) {
    return '<svg width="26" height="10" viewBox="0 0 26 10" aria-hidden="true"><line x1="1" x2="25" y1="5" y2="5" stroke="' + st[1] + '" stroke-width="' + st[2] + '"' + (st[0] ? ' stroke-dasharray="' + st[0] + '"' : '') + '/></svg>';
  }

  /* ---------- crosshair: one model for mouse, touch, keyboard; shared across visible charts ---------- */

  var views = [];
  var lastTouch = 0;
  var cross = { t: null, pinned: false, source: null };
  var live = null, liveTimer = null, liveText = '';

  function announce(text) {
    if (!live) { live = $('#fi-live'); }
    if (!live) { return; }
    liveText = text;
    if (liveTimer) { return; }
    liveTimer = setTimeout(function () { liveTimer = null; live.textContent = liveText; }, 450);
  }

  function nearest(pts, t) {
    var best = null, bd = Infinity;
    for (var i = 0; i < pts.length; i++) {
      var d = Math.abs(pts[i].t - t);
      if (d < bd) { bd = d; best = pts[i]; }
    }
    return best;
  }

  function tolerance(v) {
    var span = v.meta.x ? v.meta.x.x1 - v.meta.x.x0 : 0;
    var pl = C.periodLen(v.series && v.series.cadence);
    return Math.max(pl || 0, span * 0.035);
  }

  function applyView(v) {
    var g = v.svg.querySelector('.fi-hover');
    if (!g) { return; }
    if (cross.t == null || !v.svg.isConnected) {
      g.setAttribute('visibility', 'hidden');
      v.onRead(null);
      return;
    }
    if (v.multi) { v.onCross(cross.t, g); return; }
    var p = nearest(v.meta.pts, cross.t);
    if (!p || (v !== cross.source && Math.abs(p.t - cross.t) > tolerance(v))) {
      g.setAttribute('visibility', 'hidden');
      v.onRead(null);
      return;
    }
    var guide = g.querySelector('.fi-guide'), dot = g.querySelector('.fi-hover-dot');
    guide.setAttribute('x1', p.x); guide.setAttribute('x2', p.x);
    if (dot) { dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y); }
    g.setAttribute('visibility', 'visible');
    v.onRead(p);
  }

  // A past observation may have no comparison. Keep the original caption's
  // space until the cursor leaves, so the plot stays under the pointer.
  function holdReadings(hold) {
    var rows = $$('.card-foot:not(.intl-foot, .strip-read)');
    var heights = hold && rows.map(function (el) { return el.getBoundingClientRect().height; });
    rows.forEach(function (el, i) { el.style.minHeight = hold ? heights[i] + 'px' : ''; });
  }

  function setCross(t, source, pinned) {
    if ((t == null) !== (cross.t == null)) { holdReadings(t != null); }
    cross.t = t; cross.source = source || null;
    if (pinned != null) { cross.pinned = pinned; }
    views = views.filter(function (v) { return v.svg.isConnected; });
    views.forEach(applyView);
    document.documentElement.classList.toggle('fi-crossing', t != null);
  }

  function clearCross() { setCross(null, null, false); }

  function register(v) {
    views = views.filter(function (x) { return x.svg.isConnected && x.key !== v.key; });
    views.push(v);
    attach(v);
    if (cross.t != null) { applyView(v); }
  }

  function svgX(v, clientX) {
    var box = v.svg.getBoundingClientRect();
    if (!box.width) { return null; }
    var x = (clientX - box.left) / box.width * v.meta.plot.width;
    var m = v.meta;
    return m.x.x0 + (x - m.plot.left) / (m.plot.right - m.plot.left) * (m.x.x1 - m.x.x0);
  }

  function snapT(v, t) {
    if (v.snap) { return v.snap(t); }
    if (v.multi) { return t; }
    var p = nearest(v.meta.pts, t);
    return p ? p.t : null;
  }

  function attach(v) {
    var svg = v.svg;
    svg.setAttribute('tabindex', v.noFocus ? '-1' : '0');
    svg.setAttribute('data-crosshair', '1');
    var down = null;
    svg.addEventListener('pointerdown', function (ev) {
      if (ev.button > 0) { return; }
      var t = svgX(v, ev.clientX);
      if (t == null) { return; }
      down = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, type: ev.pointerType };
      setCross(snapT(v, t), v, true);
    });
    svg.addEventListener('pointermove', function (ev) {
      var t;
      if (ev.pointerType === 'mouse') {
        /* compatibility mouse events that follow a touch tap must not replace the pinned touch crosshair */
        if (Date.now() - lastTouch < 700) { return; }
        if (cross.pinned && cross.source !== v && !down) { return; }
        t = svgX(v, ev.clientX);
        if (t != null) { setCross(snapT(v, t), v, down ? true : cross.pinned && cross.source === v); }
        return;
      }
      if (!down || down.id !== ev.pointerId) { return; }
      t = svgX(v, ev.clientX);
      if (t != null) { setCross(snapT(v, t), v, true); }
    });
    function up(ev) {
      if (ev.pointerType && ev.pointerType !== 'mouse') { lastTouch = Date.now(); }
      if (down && down.id === ev.pointerId) { down = null; }
    }
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('pointerleave', function (ev) {
      if (ev.pointerType === 'mouse' && Date.now() - lastTouch >= 700 && !cross.pinned && cross.source === v) { clearCross(); }
    });
    svg.addEventListener('keydown', function (ev) {
      var pts = v.multi ? v.keyPts() : v.meta.pts;
      if (!pts.length) { return; }
      var idx = -1;
      if (cross.t != null) {
        var p = nearest(pts, cross.t);
        idx = pts.indexOf(p);
      }
      var k = ev.key;
      if (k === 'ArrowRight' || k === 'ArrowUp') { idx = idx < 0 ? pts.length - 1 : Math.min(pts.length - 1, idx + 1); }
      else if (k === 'ArrowLeft' || k === 'ArrowDown') { idx = idx < 0 ? pts.length - 1 : Math.max(0, idx - 1); }
      else if (k === 'Home') { idx = 0; }
      else if (k === 'End') { idx = pts.length - 1; }
      else if (k === 'Escape') { clearCross(); return; }
      else { return; }
      ev.preventDefault();
      setCross(pts[idx].t, v, true);
    });
  }

  document.addEventListener('pointerdown', function (ev) {
    if (cross.t == null) { return; }
    var t = ev.target;
    if (t && t.closest && (t.closest('svg[data-crosshair]') || t.closest('.keep-cross'))) { return; }
    clearCross();
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && cross.t != null) { clearCross(); } });

  /* ---------- chart mounting (width-aware) ---------- */

  var uidCounter = 0;

  function drawInto(box, s, opts) {
    var w = Math.round(box.clientWidth);
    if (opts.height) { box.style.height = Math.round(opts.height) + 'px'; }
    var hgt = Math.round(box.clientHeight);
    if (!w) { return null; }
    var res;
    try {
      res = C.render(s, {
        axisTitle: opts.axisTitle, width: w, height: hgt || Math.round(w * 0.52), range: opts.range || state.range, today: TODAY, domain: opts.domain,
        releases: state.rel ? store.releases : [], large: !!opts.large, uid: (opts.large ? 'L' : 'c') + (uidCounter++),
        /* second lines on the large chart, where they are labelled; on a card only when the file names its
           main line (line_label): then both lines are drawn and named in a key under the chart */
        lines: (opts.large || opts.cardLines) && s && s._lines ? s._lines : null, lineKey: !!opts.lineKey || !!opts.cardLines, smooth: opts.smooth
      });
    } catch (err) {
      box.textContent = 'no data';
      return null;
    }
    box.innerHTML = res.svg;
    box.setAttribute('data-w', String(w));
    partyMarks(box, s);
    return { svg: box.querySelector('svg'), meta: res.meta };
  }

  /* Party colour, by rule: a line that the file gives a `party` (d, r, i, other) is classed pt-<party> on the pages
     of the politics section, where assets/party.css colours it; nowhere else, and never by a line's name. */
  function partyMarks(root, s) {
    var e = s && store.byId[s.id];
    if (!root || !e || e.section !== 'politics' || !s._lines) { return; }
    s._lines.forEach(function (l) {
      if (!l.party) { return; }
      Array.prototype.forEach.call(root.querySelectorAll('[data-key]'), function (n) {
        if (n.getAttribute('data-key') !== l.key) { return; }
        n.classList.add('pt-' + l.party);
        n.setAttribute('data-party', l.party);
        Array.prototype.forEach.call(n.querySelectorAll('line, path, circle, rect'), function (m) { m.classList.add('pt-' + l.party); });
      });
    });
  }

  /* Watch an element's width and call fn when it changes (debounced to a frame). */
  function onWidth(el, fn) {
    if (typeof ResizeObserver !== 'function') { return; }
    var last = el.clientWidth, raf = 0;
    var ro = new ResizeObserver(function () {
      var w = el.clientWidth;
      if (Math.abs(w - last) < 1) { return; }
      last = w;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fn);
    });
    ro.observe(el);
    return ro;
  }

  /* clean points of a display copy, computed once per copy (the change history is cached on this array) */
  function cleanOf(s) {
    if (!s) { return []; }
    if (!s._cp || s._cpFrom !== s.points) {
      try { Object.defineProperty(s, '_cp', { value: C.cleanPoints(s), configurable: true, writable: true, enumerable: false }); Object.defineProperty(s, '_cpFrom', { value: s.points, configurable: true, writable: true, enumerable: false }); }
      catch (e) { return C.cleanPoints(s); }
    }
    return s._cp;
  }
  function isIndex(s) { return !!s && (s.measure_kind === 'index' || s.measure_kind === 'rank'); }
  function isCount(s) { return !!s && str(s.measure_kind) === 'count' && !s._share; }
  /* value text of a clean point: "9 of 12" for a share with a small fixed n (display() sets _ofN), else the format */
  function valueText(s, p) {
    var k = s && s._ofN != null && p && p.raw ? C.toNum(p.raw._k) : null;
    if (k != null) { return C.fmtValue(k, { kind: 'number', decimals: 0 }) + ' of ' + s._ofN; }
    var n = s && s._countOfN && p && p.raw ? C.toNum(p.raw.n) : null;
    if (n != null && p.v != null) { return C.fmtValue(p.v, (s && s.format) || {}) + ' of ' + C.fmtValue(n, { kind: 'number', decimals: 0 }); }
    return C.fmtValue(p ? p.v : null, (s && s.format) || {});
  }
  /* the one change phrase: "▲ 12% vs Nov 2025" / "no clear change vs Nov 2025" (C.changeParts) */
  function changeOf(s, pts, p) {
    if (p && p.low != null && p.high != null) {
      // A point interval does not supply the variance of a change across waves.
      var interval = C.fmtValue(p.low, s.format) + '–' + C.fmtValue(p.high, s.format);
      var label = '95% CI ' + interval;
      return { text: label, full: label, cmp: '', title: 'Published 95% confidence interval', dir: 0, within: false };
    }
    var ch = C.changeParts(pts, s.format || {}, s.cadence, p, { count: isCount(s), index: isIndex(s), ofN: s && s._ofN != null ? s._ofN : null });
    ch.full = ch.text ? ch.text + (ch.cmp ? ' ' + ch.cmp : '') : '';
    return ch;
  }
  /* Readout for a point: "value · period" and its change. */
  function pointReadout(s, p) {
    var pts = cleanOf(s);
    var cp = null;
    for (var i = 0; i < pts.length; i++) { if (pts[i].t === p.t) { cp = pts[i]; break; } }
    cp = cp || p;
    var ch = changeOf(s, pts, cp);
    var flags = [];
    if (cp.partial) { flags.push('incomplete'); }
    (s._lines || []).forEach(function (l) {
      for (var k = 0; k < l.pts.length; k++) { if (l.pts[k].t === cp.t) { flags.push(shortLabel(l.label) + ' ' + C.fmtValue(l.pts[k].v, s.format)); break; } }
    });
    return { value: valueText(s, cp) + ' · ' + C.periodLabel(cp.t, s.cadence) + (cp.partial ? ' (incomplete)' : ''), delta: ch.full, deltaTitle: ch.title, within: ch.within, change: ch, flags: flags };
  }
  /* headline of a series: latest complete point (else the latest), its value line and change */
  function headline(s) {
    var pts = cleanOf(s);
    var latest = C.latestPoint(pts);
    if (!latest) { return { latest: null, value: 'No data', delta: '', deltaTitle: '', within: false, n: 0 }; }
    var ch = changeOf(s, pts, latest);
    var period = C.periodLabel(latest.t, s.cadence) + (latest.partial ? ' (incomplete)' : '');
    return { latest: latest, value: valueText(s, latest) + ' · ' + period, num: valueText(s, latest),
      period: period, delta: ch.full, deltaTitle: ch.title, within: ch.within, change: ch, n: pts.filter(function (q) { return q.v != null; }).length };
  }

  function nearestRelease(t, tol) {
    var best = null, bd = Infinity;
    store.releases.forEach(function (r) { var d = Math.abs(r.t - t); if (d < bd) { bd = d; best = r; } });
    return best && bd <= tol ? best : null;
  }

  /* ---------- "of what" for a share's value on a phone ----------
     The head noun of the series' denominator ("all published hearing transcripts with that hearing quarter" ->
     "transcripts"), shown only when the population names it too (so it is what the share is of). Drawn shares and
     stored shares; not surveys, not "k of n" values.
     A card over CARD_WORDS words with the phrase goes without it. */
  var CARD_WORDS = 12;
  var STOP = /^(that|with|whose|which|where|in|on|from|by|for|of|at|during|per|as|to|under|over|and|or)$/i;
  function headNoun(text) {
    var t = str(text).replace(/^\s*(?:all\s+)?(?:such\s+)?/i, '');
    var w = t.split(/\s+/).filter(Boolean), out = [];
    for (var i = 0; i < w.length; i++) {
      var x = w[i];
      if (/^[(\[]/.test(x)) { break; }
      /* "of" inside a name ("Compilation of Presidential Documents") does not end the phrase */
      var inName = x === 'of' && /^[A-Z]/.test(w[i - 1] || '') && /^[A-Z]/.test(w[i + 1] || '');
      if (i > 0 && !inName && (STOP.test(x) || /^[a-z]+ed$/.test(x))) { break; }
      out.push(x.replace(/[,;:)\]].*$/, ''));
      if (/[,;:]/.test(x)) { break; }
    }
    var head = out.length ? out[out.length - 1] : '';
    if (!/^[A-Za-z][A-Za-z-]*$/.test(head)) { return ''; }
    return /^[A-Z][a-z-]+$/.test(head) ? head.toLowerCase() : head;
  }
  function stem(x) { return str(x).toLowerCase().replace(/(?:es|s)$/, ''); }
  function ofWhat(id, s) {
    if (!s || s._ofN != null || str(s.measure_kind) === 'survey_share') { return ''; }
    if (!(s._share || str(s.measure_kind) === 'share')) { return ''; }
    var m = metaOf(id) || {};
    var den = str(s.denominator) || m.denominator, pop = str(s.population) || m.population;
    var head = headNoun(den);
    if (!pop) { return ''; }
    function inPop(w) { return !!w && pop.split(/[^A-Za-z-]+/).some(function (x) { return x && stem(x) === stem(w); }); }
    if (inPop(head)) { return head; }
    /* a share stored as the source publishes it, whose n counts something else (days of readings behind a monthly
       mean): the population is what the share is of, so its own head noun */
    if (!s._share && head) { var ph = headNoun(pop); return inPop(ph) ? ph : ''; }
    return '';
  }
  function countWords(t) { return str(t).split(/\s+/).filter(function (x) { return /[A-Za-z]/.test(x); }).length; }
  /* value text into an element: "27.9%" + (phones only) " of transcripts" + " · Sep 2024" */
  function valueInto(el, text, of) {
    el.textContent = '';
    var t = str(text), i = t.indexOf(' · ');
    if (i < 0) { el.textContent = t; return; }
    el.appendChild(h('span', { class: 'reading', text: t.slice(0, i) }));
    if (of) { el.appendChild(h('span', { class: 'of-what', text: ' of ' + of })); }
    el.appendChild(h('span', { class: 'period', text: t.slice(i) }));
  }

  /* A local key for exceptional marks, limited to the visible time window.
     Summarise long runs rather than crowding data off a small screen. */
  function plotNotes(host, meta, cadence) {
    host.textContent = '';
    var open = meta.pts.filter(function (p) { return p.partial; });
    function label(p) { return C.periodLabel(p.t, cadence); }
    if (open.length) {
      host.appendChild(h('span', { class: 'note-open', text: open.length === 1 ?
        label(open[0]) + ' is incomplete' : open.length + ' incomplete periods' }));
    }
    if (meta.breaks.length) {
      var dates = meta.breaks.map(label);
      host.appendChild(h('span', { class: 'note-break', text: dates.length > 2 ? dates.length + ' series breaks' :
        (dates.length === 1 ? 'Series break' : 'Series breaks') + ' before ' + dates.join(' and ') }));
    }
    host.hidden = !host.children.length;
  }

  /* Lazy drawing when a card comes near the viewport. Printing shows the whole page at once, so everything still
     waiting is drawn before a print (beforeprint, or the print media query turning on). */
  var io = null, waiting = [];
  function drawNow(el) {
    var f = el._fiDraw;
    if (!f) { return; }
    el._fiDraw = null;
    if (io) { io.unobserve(el); }
    f();
  }
  function drawWaiting() { var w = waiting; waiting = []; w.forEach(drawNow); }
  function lazy(el, fn) {
    if (typeof IntersectionObserver !== 'function') { fn(); return; }
    if (!io) {
      io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) { if (en.isIntersecting) { drawNow(en.target); } });
      }, { rootMargin: '800px 0px' });
      window.addEventListener('beforeprint', drawWaiting);
      var mq = window.matchMedia ? window.matchMedia('print') : null;
      if (mq && mq.addEventListener) { mq.addEventListener('change', function (ev) { if (ev.matches) { drawWaiting(); } }); }
      else if (mq && mq.addListener) { mq.addListener(function (ev) { if (ev.matches) { drawWaiting(); } }); }
    }
    el._fiDraw = fn;
    waiting.push(el);
    io.observe(el);
  }

  /* Headline, dated reading and plot. The reading stays in document order for screen readers.
     A section lead also carries a source credit. Fewer than four points use a single large number. */
  function card(id, opts) {
    opts = opts || {};
    var raw = store.series[id];
    var e = store.byId[id] || {};
    var art = h('article', { class: 'card', id: 'card-' + id + (opts.keySuffix || ''), 'data-id': id, 'data-stage': e.stage || '' });
    var fullTitle = raw ? (str(raw.title) || id) : id;
    var titleText = ({
      exp_state_business_names_ai: 'AI in CO/CT firm names',
      resp_agora_us_federal_ai_enacted: 'US federal AI policy records'
    })[id] || fullTitle;
    var href = (opts.linkBase || '') + 'series.html?id=' + encodeURIComponent(id);
    art.appendChild(h(opts.heading || 'h3', { class: 'card-h' }, [h('a', { class: 'card-title', href: href, target: opts.target || null, title: fullTitle, text: titleText })]));
    var foot = footParts();
    art.appendChild(foot.el);
    if (!raw) {
      art.classList.add('card-missing');
      art.appendChild(h('div', { class: 'chart chart-empty' }, [h('p', { class: 'grey', text: '–' })]));
      foot.fv.textContent = '–';
      return { el: art, redraw: function () {}, id: id };
    }
    var box = h('div', { class: 'chart' });
    art.appendChild(box);
    var notes;
    if (opts.lead) {
      art.classList.add('section-lead');
      var aside = h('div', { class: 'card-aside' });
      notes = h('p', { class: 'plot-notes', hidden: true });
      aside.appendChild(notes);
      var publisher = raw.source && shortSource(raw.source.name);
      if (publisher) { aside.appendChild(h('p', { class: 'card-credit', text: 'Source · ' + publisher })); }
      art.appendChild(aside);
    }
    var fv = foot.fv, fd = foot.fd;
    var s = null, hl = null, rv = null;

    /* phones: "of <what>" after a share's value (the subtitle that says it is not shown there), when the card stays
       within CARD_WORDS words */
    var of = '';
    function setValue(text) { valueInto(fv, text, of); }
    function defaults() {
      if (box.classList.contains('chart-big')) { fv.textContent = hl.period || ''; }
      else { setValue(hl.value); }
      fd.textContent = hl.delta || '';
      fd.title = hl.deltaTitle || '';
    }
    function fitOf() {
      var ph = ofWhat(id, s);
      var keyText = $$('.sv-key li', art).map(function (li) { return li.textContent; }).join(' ');
      var n = countWords(titleText + ' ' + (hl ? hl.value + ' ' + (hl.delta || '') : '') + ' ' + keyText);
      of = ph && n + countWords('of ' + ph) <= CARD_WORDS ? ph : '';
    }
    function shown() {
      var d = display(id, raw, opts.mode ? opts.mode() : null);
      /* "0 of 21" on a card only while the card stays within CARD_WORDS words (else the count alone; the series page
         keeps the base) */
      if (d && d._countOfN) {
        var hd = headline(d);
        if (countWords(titleText + ' ' + hd.value + ' ' + (hd.delta || '')) > CARD_WORDS) { d._countOfN = false; }
      }
      return d;
    }
    function draw() {
      s = shown();
      hl = headline(s);
      /* a survey on a card: the answer the value counts against the rest (every answer on the series page) */
      var sv = C.surveyModel(s, null, { card: true });
      if (sv) {
        box.className = 'chart chart-survey';
        box.style.height = '';
        box.textContent = '';
        var w = Math.min(720, Math.round(box.clientWidth) || 300);
        var res = C.surveyBars(sv, { width: w, uid: 'sv' + (uidCounter++), ariaLabel: titleText, card: true, title: titleText });
        box.insertAdjacentHTML('beforeend', res.svg);
        if (res.key.length) { box.appendChild(surveyKey(res.key)); }
        rv = null;
        fitOf();
        defaults();
        return;
      }
      if (hl.n < 4) {
        /* too few points for a line: the number itself */
        box.className = 'chart chart-big';
        box.textContent = '';
        box.appendChild(h('p', { class: 'big-num', text: hl.latest ? hl.num : '–' }));
        rv = null;
        defaults();
        return;
      }
      /* a card draws the main line only; second lines and their key are on the series page */
      box.className = 'chart';
      rv = drawInto(box, s, { axisTitle: opts.axisTitle,
        height: opts.height ? opts.height() : null, range: opts.range || '5y' });
      fitOf();
      defaults();
      if (!rv || !rv.svg) { return; }
      if (notes) { plotNotes(notes, rv.meta, s.cadence); }
      register({
        key: 'card-' + id + (opts.keySuffix || ''), svg: rv.svg, meta: rv.meta, series: s, noFocus: !!opts.noFocus,
        onRead: function (p) {
          if (!p) { defaults(); return; }
          var r = pointReadout(s, p);
          setValue(r.value); fd.textContent = r.delta; fd.title = r.deltaTitle || '';
          if (cross.source && cross.source.svg === rv.svg) { announce(titleText + ': ' + r.value + (r.delta ? ', ' + r.delta + ' ' + r.deltaTitle : '')); }
        }
      });
    }

    var drawn = false;
    function redraw() { if (drawn) { draw(); } }
    function first() { if (drawn) { return; } drawn = true; draw(); onWidth(box, draw); }
    if (opts.eager) { first(); } else if (!opts.manual) { lazy(art, first); }
    if (!drawn) { s = shown(); hl = headline(s); fitOf(); defaults(); }
    return { el: art, redraw: redraw, start: first, id: id, isDrawn: function () { return drawn; }, hasSvg: function () { return !!(rv && rv.svg && rv.svg.isConnected) || box.classList.contains('chart-big') || box.classList.contains('chart-survey'); } };
  }

  /* key under a survey split: swatch + answer, wrapping */
  function surveyKey(key) {
    var ul = h('ul', { class: 'sv-key', 'aria-hidden': 'true' });
    key.forEach(function (k) {
      var sw;
      if (k.tick) { sw = '<svg width="12" height="12" viewBox="0 0 12 12"><line x1="6" x2="6" y1="0" y2="12" stroke="#000" stroke-width="1.4"/></svg>'; }
      else if (k.hatch) { sw = '<svg width="12" height="12" viewBox="0 0 12 12"><rect x="0.5" y="0.5" width="11" height="11" fill="#fff" stroke="#000" stroke-width="0.5"/><path d="M0,4L4,0M0,8L8,0M0,12L12,0M4,12L12,4M8,12L12,8" stroke="#000" stroke-width="1"/></svg>'; }
      else { sw = '<svg width="12" height="12" viewBox="0 0 12 12"><rect x="0.5" y="0.5" width="11" height="11" fill="' + k.fill + '" stroke="' + (k.rest ? '#999' : '#000') + '" stroke-width="0.75"/></svg>'; }
      ul.appendChild(h('li', null, [h('span', { class: 'sw', html: sw }), h('span', { text: k.label })]));
    });
    return ul;
  }

  /* The value, period and comparison share one live readout. */
  function footParts() {
    var fv = h('span', { class: 'fv' }), fd = h('span', { class: 'fd' });
    return { el: h('p', { class: 'card-foot' }, [fv, fd]), fv: fv, fd: fd };
  }

  /* Placeholder with the same box model as a card, used while the file is still loading. */
  function shell(id, opts) {
    opts = opts || {};
    var e = store.byId[id] || {};
    var art = h('article', { class: 'card card-pending', id: 'card-' + id, 'data-id': id, 'data-stage': e.stage || '', 'aria-busy': 'true' });
    art.appendChild(h(opts.heading || 'h3', { class: 'card-h' }, [h('span', { class: 'card-title grey', text: ' ' })]));
    art.appendChild(footParts().el);
    art.appendChild(h('div', { class: 'chart chart-pending' }));
    return { el: art, redraw: function () {}, id: id, pending: true, isDrawn: function () { return false; } };
  }

  /* ---------- shared bits ---------- */

  /* "N of M series · k stale · checked <date> · c changed": checked = the latest successful collector date,
     changed = series whose data differed at that check */
  function checkSummary(ids) {
    var checked = null, changed = 0;
    ids.forEach(function (id) { var cc = checkedChanged(id); if (cc && cc.checked != null && (checked == null || cc.checked > checked)) { checked = cc.checked; } });
    ids.forEach(function (id) { var cc = checkedChanged(id); if (cc && checked != null && cc.changed === checked) { changed++; } });
    return { checked: checked, changed: changed };
  }
  /* the updater itself: days since data/status.json was written, and per series whether its last good run is
     older than twice its schedule period (status.json last_ok) */
  var UPDATER_LATE_DAYS = 2, PERIOD = { daily: 1, weekly: 7, monthly: 31 };
  function updaterAge() {
    var g = store.statusDoc ? C.parseDate(str(store.statusDoc.generated)) : null;
    return g == null ? null : Math.floor((TODAY - g) / DAY);
  }
  function notChecked(e) {
    var st = store.status[e.id];
    if (!st || st.skipped === 'no key') { return null; }
    var lo = C.parseDate(str(st.last_ok));
    var per = PERIOD[str(e.schedule)] || 31;
    if (lo == null) { return st.last_ok === null ? { since: null } : null; }
    return (TODAY - lo) / DAY > 2 * per + 1 ? { since: lo } : null;
  }
  /* a failure is said in the page, and the page then counts as drawn: nothing the shell holds back until .fi-ready
     (the footer, a page that arrives whole) stays hidden behind an error */
  function fail(msg) {
    var el = $('#load-error');
    if (el) { el.hidden = false; el.textContent = msg; }
    document.documentElement.classList.add('fi-ready');
  }

  /* Range buttons (one roving tab stop per group, arrow keys move) and the Releases toggle button.
     A [data-range] group whose block holds no time chart is hidden. */
  function bindControls(redraw, extra) {
    var btns = $$('[data-range]');
    function sync() {
      btns.forEach(function (b) {
        var on = b.getAttribute('data-range') === state.range;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
      var r = $('#t-rel'); if (r) { r.setAttribute('aria-pressed', state.rel ? 'true' : 'false'); }
      document.documentElement.classList.toggle('rel-on', state.rel);
      var pr = $('#print-ctx');
      if (pr) { pr.textContent = 'Range: ' + (state.range === 'all' ? 'All' : state.range.toUpperCase()) + ' · printed ' + C.dateLabel(printedOn); }
      $$('.ranges').forEach(function (g) {
        if (!g.querySelector('[data-range]')) { return; }
        var scope = g.closest('[data-chart-scope]') || g.parentElement;
        g.hidden = !(scope && !scope.querySelector('svg.fi-survey') && scope.querySelector('svg.fi-chart, .chart'));
      });
    }
    btns.forEach(function (b) {
      b.addEventListener('click', function () { state.range = b.getAttribute('data-range'); sync(); writeHash(true, extra); redraw(); sync(); });
      b.addEventListener('keydown', function (ev) {
        var grp = $$('[data-range]', b.parentNode), i = grp.indexOf(b), k = ev.key, n = -1;
        if (k === 'ArrowRight' || k === 'ArrowDown') { n = (i + 1) % grp.length; } else if (k === 'ArrowLeft' || k === 'ArrowUp') { n = (i - 1 + grp.length) % grp.length; }
        if (n < 0) { return; }
        ev.preventDefault(); grp[n].click(); grp[n].focus();
      });
    });
    var r = $('#t-rel');
    if (r) { r.addEventListener('click', function () { state.rel = !state.rel; sync(); writeHash(true, extra); redraw(); }); }
    onState(function () { sync(); redraw(); sync(); });
    sync();
    return sync;
  }

  /* The release tag pins all built files. The digest refers to the original
     manifest file, never to the reformatted CSV/JSON sent to a reader. */
  function editionRef() {
    var meta = $('meta[name="fi-edition"]');
    return meta && /^edition-[a-f0-9]{40}$/.test(meta.content) ? meta.content : null;
  }
  function reviewLinks(parent, path, model) {
    var meta = $('meta[name="fi-checks"]');
    if (!meta || !store.files[path]) { return; }
    var labels = { open: 'Open for independent review', changed: 'Review needed after revision',
      disputed: 'Independent reviewer found a discrepancy', unclear: 'Independent check inconclusive',
      confirmed: 'One result independently confirmed' };
    JSON.parse(meta.content).forEach(function (entry) {
      if (entry.file === path && entry.file_sha256 === store.files[path].sha256 && entry.model === (model || null)) {
        var label = labels[entry.status];
        parent.append(' · ', h('a', { href: 'review.html?task=' + encodeURIComponent(entry.id) + '#review-task',
          text: label, title: entry.title, 'aria-label': label + '. ' + entry.title }));
      }
    });
  }
  function receipt(path, value) {
    var file = store.files[path], ref = editionRef();
    var stamp = $('meta[name="fi-manifest"]');
    if (!file || !relPath(path) || !/^[a-f0-9]{64}$/.test(file.sha256) || !sameEdition(path, value)) { return {}; }
    return { original_file: path, original_file_sha256: file.sha256,
      edition_manifest_sha256: stamp ? stamp.content : '',
      archived_file: ref ? 'https://raw.githubusercontent.com/evnsnclr/frictionindex-site/' + ref + '/' + path : '' };
  }
  function realDay(day) {
    var t = C.parseDate(day);
    return t != null && C.isoDate(t) === day;
  }
  /* Historical logs retain the core observations. Only take current labels
     and units needed to read them. Exclude new overlays, estimates and notes. */
  function historicalData(raw, record) {
    var doc = { points: record.points, lines: [], updated: record.vintage,
      history_file: record.path, history_date: record.vintage, source: {},
      subtitle: 'Saved observations. Labels, units and attribution follow the current catalogue.' };
    ['id', 'title', 'cadence', 'format', 'population', 'measure_kind', 'denominator', 'n_role', 'default_view',
      'sample', 'unit', 'stage', 'chain'].forEach(function (k) { if (raw[k] != null) { doc[k] = raw[k]; } });
    ['name', 'attribution', 'url', 'license'].forEach(function (k) {
      if (raw.source && raw.source[k]) { doc.source[k] = raw.source[k]; }
    });
    if (responseDigests.has(record)) { responseDigests.set(doc, responseDigests.get(record)); }
    return doc;
  }
  /* export header: title, subtitle, population, attribution, licence, retrieval date, citation (CSV comment lines / JSON object) */
  function exportMeta(id, s, extra) {
    s = s || {};
    var src = isObj(s.source) ? s.source : {};
    var m = metaOf(id) || {};
    var out = {
      title: str(s.title) || id, subtitle: str(s.subtitle), population: popLine(m, s),
      attribution: str(src.attribution) || str(src.name), source_sha256: str(src.data_sha256), source_url: safeUrl(src.url) || '', licence: str(src.license),
      licence_ids: licenceIds(m.file || ''), retrieved: str(src.retrieved), updated: str(s.updated), id: id
    };
    Object.assign(out, receipt(s.history_file || m.file, s));
    Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
    return out;
  }
  function csvCell(c) {
    if (c == null) { return ''; }
    // Spreadsheet programs interpret leading formula characters in text. Numeric
    // cells retain their sign. Use the JSON download for exact unescaped text.
    if (typeof c === 'string' && /^[\s]*[=+@-]/.test(c)) { c = "'" + c; }
    c = String(c);
    return /[",\n\r#]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
  }
  function tabular(s) {
    return !!s && [s.points, s.countries, s.categories, s.cells].some(function (a) { return Array.isArray(a) && a.length; }) ||
      !!(s && isObj(s.values) && Object.keys(s.values).length);
  }
  function csvOf(s, meta) {
    var head = [];
    Object.keys(meta || {}).forEach(function (k) {
      var v = meta[k];
      if (Array.isArray(v)) { v = v.join('; '); }
      if (v !== '' && v != null) { head.push('# ' + k + ': ' + String(v).replace(/[\r\n]+/g, ' ')); }
    });
    var rows = [];
    if (Array.isArray(s.points) || Array.isArray(s.countries)) {
      var groups = Array.isArray(s.countries) ? s.countries : [s], multi = Array.isArray(s.countries);
      var fields = ['t', 'v', 'partial', 'segment', 'n', 'se', 'count', 'break', 'definition_differs', 'quality'];
      groups.forEach(function (g) {
        (g.points || []).forEach(function (p) {
          Object.keys(p).forEach(function (k) {
            if ((/^[vnk]_[a-zA-Z0-9_]+$/.test(k) || /^(moe|ci95_low|ci95_high|wave|field_start|field_end)$/.test(k)) && fields.indexOf(k) < 0) { fields.push(k); }
          });
        });
      });
      rows.push((multi ? [s.key === 'lang' ? 'language' : 'country', 'name'] : []).concat(['date', 'value'], fields.slice(2)));
      var breaks = new Set((s.breaks || []).map(function (b) { return b.t; }));
      groups.forEach(function (g) {
        (g.points || []).forEach(function (p) {
          var prefix = multi ? [g.lang || g.iso2, g.name] : [];
          rows.push(prefix.concat(fields.map(function (f) {
            if (f === 'break') { return p.break || breaks.has(p.t); }
            if (f === 'partial') { return !!p.partial; }
            return p[f];
          })));
        });
      });
    } else if (isObj(s.values)) {
      var components = Object.keys(s.components || {});
      var harm = isObj(s.values_mostly_harm);
      var shares = isObj(s.n) && isObj(s.k);
      rows.push(['code', 'name', 'from', 'to', 'value', 'n', 'partial'].concat(harm ? ['mostly_harm'] : [], shares ? ['k', 'min_n', 'min_k', 'withheld'] : [], components));
      Object.keys(s.values).sort().forEach(function (k) {
        var period = s.period || {};
        rows.push([k, (s.names || {})[k], period.from || s.year, period.to || s.year, s.values[k],
          isObj(s.n) ? s.n[k] : null, !!period.partial].concat(harm ? [s.values_mostly_harm[k]] : [],
            shares ? [s.k[k], s.suppress_below_n, s.suppress_below_k,
              (s.n[k] != null && s.n[k] < s.suppress_below_n) || (s.k[k] != null && s.k[k] < s.suppress_below_k)] : [],
            components.map(function (c) { return (s.components[c].values || {})[k]; })));
      });
    } else if (Array.isArray(s.categories)) {
      rows.push(['period', 'category', 'label', 'value', 'n', 'partial']);
      (s.table || [null]).forEach(function (p) {
        s.categories.forEach(function (c) {
          rows.push([p ? p.t : (s.period || {}).to, c.key, c.label, p ? (p.values || {})[c.key] : c.value,
            p ? p.n : null, !!(p ? p.partial : (s.period || {}).partial)]);
        });
      });
    } else if (Array.isArray(s.cells)) {
      rows.push(['release', 'series', 'date', 'day', 'index', 'raw']);
      s.cells.forEach(function (c) {
        (c.days || []).forEach(function (p) { rows.push([c.release, c.series, p.t, p.d, p.v, p.raw]); });
      });
    }
    if (rows.length < 2) { return ''; }
    return head.concat(rows.map(function (r) { return r.map(csvCell).join(','); })).join('\n') + '\n';
  }
  function jsonOf(s, meta) { return JSON.stringify({ export: meta, data: s }, null, 1) + '\n'; }
  /* download a generated text file through a blob URL */
  function download(name, text, type) {
    var blob = text instanceof Blob ? text : new Blob([text], { type: type || 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name, class: 'sr-only' });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  function copyButton(input, label) {
    var b = h('button', { type: 'button', class: 'btn', text: label || 'Copy' });
    b.addEventListener('click', function () {
      var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = label || 'Copy'; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(input.value).then(done, function () { input.select(); });
      } else { input.select(); try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ } }
    });
    return b;
  }

  /* ---------- vintages: the series as the site showed it on a date (data/vintages/<id>/<YYYY>.jsonl) ---------- */
  function loadText(url) {
    return fetch(url, { cache: 'no-cache', credentials: 'omit' }).then(function (r) { return r.ok ? r.text() : null; }).catch(function () { return null; });
  }
  function vintageYears(id) {
    var out = [];
    Object.keys(store.files).forEach(function (p) {
      var m = /^data\/vintages\/([A-Za-z0-9_-]+)\/(\d{4})\.jsonl$/.exec(p);
      if (m && m[1] === id) { out.push(+m[2]); }
    });
    return out.sort();
  }
  function applyVintage(text, asof) {
    var state = null, last = null, first = null, previous = null;
    var lines = String(text || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) { continue; }
      var rec;
      try { rec = JSON.parse(lines[i]); } catch (e) { return { invalid: true }; }
      if (!isObj(rec)) { return { invalid: true }; }
      if (rec.kind === 'obs') { continue; }
      if (!realDay(rec.vintage) || (previous && rec.vintage < previous) ||
          (rec.kind !== 'base' && (rec.kind !== 'delta' || !previous)) || !Array.isArray(rec.set) ||
          (rec.drop != null && !Array.isArray(rec.drop))) { return { invalid: true }; }
      if (first == null) { first = rec.vintage; }
      previous = rec.vintage;
      if (rec.vintage > asof) { continue; }
      if (rec.kind === 'base') { state = Object.create(null); }
      for (var t of rec.drop || []) {
        if (!Object.prototype.hasOwnProperty.call(state, t)) { return { invalid: true }; }
        delete state[t];
      }
      for (var row of rec.set) {
        if (!Array.isArray(row) || !realDay(row[0]) || !isObj(row[2])) { return { invalid: true }; }
        state[row[0]] = row;
      }
      last = rec;
    }
    if (!state || !last) { return { first: first }; }
    var pts = Object.keys(state).sort().map(function (t) {
      var r = state[t], f = r[2], p = { t: t, v: r[1] };
      if (f.p) { p.partial = true; }
      if (f.n != null) { p.n = f.n; }
      if (f.s != null) { p.segment = f.s; }
      return p;
    });
    return { points: pts, vintage: last.vintage, as_of: last.as_of || last.vintage, label: str(last.label), first: first };
  }
  async function sha256(bytes) {
    if (!window.crypto || !window.crypto.subtle) { return null; }
    var digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  async function loadVintage(id, asof) {
    if (!sameEdition('data/vintages/index.json', store.vint)) { return { invalid: true }; }
    var all = vintageYears(id);
    var rd = isObj(store.vint[id]) ? str(store.vint[id].redefined) : '';
    if (!realDay(asof) || (rd && asof < rd)) { return { none: true }; }
    for (var y of all.slice().reverse()) {
      if (y > +asof.slice(0, 4)) { continue; }
      var path = 'data/vintages/' + id + '/' + y + '.jsonl';
      var txt = await loadText(ROOT + path);
      if (!txt) { return { invalid: true }; }
      var digest = await sha256(new TextEncoder().encode(txt));
      if (!store.files[path] || (digest && store.files[path].sha256 !== digest) || (!digest && pageManifest)) { return { invalid: true }; }
      var r = applyVintage(txt, asof);
      if (r.invalid) { return r; }
      if (r.points) {
        if (rd && r.vintage < rd) { return { none: true }; }
        r.path = path;
        responseDigests.set(r, digest);
        return r;
      }
    }
    return { none: true };
  }

  /* plain short names: publisher before a colon / parenthesis / release tag; licence before its first qualifier */
  function shortSource(name) {
    var t = str(name).split(/\s*[:(]\s*|,\s*release\b|\s+[-–—]\s+/)[0].trim();
    /* a short list of publishers joined by semicolons is kept whole; a long tail after a semicolon is dropped */
    if (t.indexOf(';') >= 0 && t.length > 72) { t = t.split(/\s*;\s*/)[0].trim(); }
    return t || str(name);
  }
  function shortLicence(l) {
    /* a full stop after a single capital (U.S. federal) is an abbreviation, not the end of the name */
    var t = str(l).replace(/\b([A-Z])\.(?=\s)/g, '$1\u2024').split(/\s*[(;]\s*|\.\s/)[0].replace(/\u2024/g, '.').trim();
    return t.length > 60 ? t.slice(0, 59).replace(/\s+\S*$/, '') + '…' : t;
  }
  /* 1 -> 1st, 2 -> 2nd, 13 -> 13th */
  function ordinal(n) {
    var v = n % 100, s2 = (v >= 11 && v <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return n + s2;
  }
  /* first words of a text, with an ellipsis when cut */
  function words(t, n) {
    var w = str(t).split(/\s+/).filter(Boolean);
    return w.length <= n ? w.join(' ') : w.slice(0, n).join(' ').replace(/[,;:.]$/, '') + '…';
  }

  /* state page link (state.html?st=XX); no code = the state picker */
  function stateHref(code) { return 'state.html' + (typeof code === 'string' && /^[A-Z]{2}$/.test(code) ? '?st=' + code : ''); }

  var FI = window.FI = {
    editionRef: editionRef, receipt: receipt, sameEdition: sameEdition, reviewLinks: reviewLinks,
    realDay: realDay, historicalData: historicalData, sha256: sha256,
    C: C, ROOT: ROOT, TODAY: TODAY, DAY: DAY, $: $, $$: $$, h: h, str: str, isObj: isObj, safeUrl: safeUrl, hostOf: hostOf,
    extLink: extLink, feedbackLink: feedbackLink, relPath: relPath, validId: validId, loadedText: loadedText, loadJSON: loadJSON, loadCore: loadCore, loadSeries: loadSeries,
    store: store, state: state, readHash: readHash, writeHash: writeHash, hashString: hashString, onState: onState, hashExtra: null,
    view: view, summaryOf: summaryOf, headline: headline, valueText: valueText, plotNotes: plotNotes, register: register, setCross: setCross, clearCross: clearCross,
    cross: cross, announce: announce, drawInto: drawInto, onWidth: onWidth, pointReadout: pointReadout, nearestRelease: nearestRelease,
    card: card, shell: shell, ofWhat: ofWhat, valueInto: valueInto, headNoun: headNoun, countWords: countWords, CARD_WORDS: CARD_WORDS, surveyKey: surveyKey, changeOf: changeOf, cleanOf: cleanOf, isCount: isCount, isIndex: isIndex, footUpdated: footUpdated, jump: jump, shortSource: shortSource, shortLicence: shortLicence, ordinal: ordinal, words: words, updaterAge: updaterAge, notChecked: notChecked, fail: fail, bindControls: bindControls, csvOf: csvOf, csvCell: csvCell, tabular: tabular, copyButton: copyButton, lazy: lazy,
    metaOf: metaOf, qaOf: qaOf, qaCheck: qaCheck, minN: minN, staleInfo: staleInfo, extraRef: extraRef, popLine: popLine, licenceIds: licenceIds, licenceTags: licenceTags,
    aiShareText: aiShareText, flagShareText: flagShareText, shortLabel: shortLabel, display: display, shareAble: shareAble, checkedChanged: checkedChanged,
    partyMarks: partyMarks, stateHref: stateHref, checkSummary: checkSummary, loadVintage: loadVintage, applyVintage: applyVintage, vintageYears: vintageYears, loadText: loadText, linesKey: linesKey, swatchSvg: swatchSvg, exportMeta: exportMeta, jsonOf: jsonOf, download: download, MEASURE: MEASURE
  };
})();
