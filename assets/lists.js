/* Friction Index: link lists (extras kind "items", data/items/*.json). One row per item: date, publisher, title linking
   to the publisher's page. Newest first; the newest 3 shown, the rest and the licence line behind one disclosure
   (a phone's first screen stays a chart page). Every text is set with
   textContent; a link is drawn only for a plain https URL whose host the file lists for that item's publisher.
   A missing or empty file draws nothing. */
(function () {
  'use strict';
  var FI = window.FI, C = FI.C, h = FI.h, str = FI.str, isObj = FI.isObj, store = FI.store;
  var SHOW = 3;

  function lists() { return store.items.filter(function (x) { return x.kind === 'items'; }); }

  /* the publisher's own page for a URL, or null: https only, no credentials or port, host on the publisher's list */
  function allowedUrl(u, pub) {
    if (typeof u !== 'string' || /\s/.test(u) || !/^https:\/\//i.test(u)) { return null; }
    var p;
    try { p = new URL(u); } catch (e) { return null; }
    if (p.protocol !== 'https:' || p.username || p.password || p.port) { return null; }
    var hosts = Array.isArray(pub.hosts) ? pub.hosts.map(function (x) { return str(x).toLowerCase(); }) : [];
    return hosts.indexOf(p.hostname.toLowerCase()) >= 0 ? p.href : null;
  }

  /* rows of one file: valid items only, each with its publisher entry */
  function rowsOf(doc, meta) {
    if (!isObj(doc) || !Array.isArray(doc.items) || !Array.isArray(doc.publishers)) { return []; }
    var pubs = {};
    doc.publishers.forEach(function (p) { if (isObj(p) && str(p.key)) { pubs[p.key] = p; } });
    var out = [];
    doc.items.forEach(function (it, i) {
      if (!isObj(it)) { return; }
      var pub = pubs[str(it.publisher)];
      /* a real calendar date only (2026-13-45 is refused, not rolled over) */
      var date = str(it.date), t = /^\d{4}-\d{2}-\d{2}$/.test(date) ? C.parseDate(date) : null;
      if (t != null && (!isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date)) { t = null; }
      /* nor a date that has not happened yet (two days' grace for time zones) */
      if (t != null && t > Date.now() + 2 * C.DAY) { t = null; }
      var title = str(it.title).trim();
      var url = pub ? allowedUrl(it.url, pub) : null;
      if (!pub || t == null || !title || !url) { return; }
      out.push({ t: t, date: date, pub: pub, title: title, url: url, country: str(pub.country), id: meta.id, i: i });
    });
    return out;
  }

  /* docs: [{ meta, doc }]; opts.heading (tag), opts.country (country code beside the publisher), opts.fold (closed
     behind the heading) */
  function build(docs, opts) {
    opts = opts || {};
    var rows = [], cap = 0, titles = [];
    docs.forEach(function (x) {
      var r = rowsOf(x.doc, x.meta);
      if (!r.length) { return; }
      rows = rows.concat(r);
      cap = Math.max(cap, r.length);
      titles.push(str(x.doc.title) || x.meta.title);
    });
    if (!rows.length) { return null; }
    /* newest first; each file holds its own newest items, so the newest `cap` of the union are exact */
    rows.sort(function (a, b) { return b.t - a.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : a.i - b.i); });
    rows = rows.slice(0, cap);
    var heading = titles.filter(Boolean).sort(function (a, b) { return a.length - b.length; })[0] || '';
    var sec = h('section', { class: 'wl' + (opts.country ? ' wl-c' : ''), 'aria-label': heading || null });
    /* opts.fold: the whole list sits behind its heading (a chart page stays a chart page); else the heading, then rows */
    var body = sec;
    if (opts.fold && heading) {
      body = h('details', { class: 'wl-fold' }, [h('summary', null, [h(opts.heading || 'h2', { class: 'wl-h', text: heading })])]);
      sec.appendChild(body);
    } else if (heading) { sec.appendChild(h(opts.heading || 'h2', { class: 'wl-h', text: heading })); }
    function li(r) {
      var meta = h('span', { class: 'wl-meta' }, [h('time', { datetime: r.date, text: C.dateLabel(r.t) }), ' · ', h('span', { class: 'wl-pub', title: str(r.pub.name) || null, text: str(r.pub.key) })]);
      if (opts.country && r.country) { meta.appendChild(document.createTextNode(' · ' + r.country)); }
      return h('li', null, [meta, h('a', { class: 'wl-link', href: r.url, rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', text: r.title })]);
    }
    /* role="list": the bullets are removed in CSS, which makes WebKit drop the list role otherwise */
    var first = h('ol', { class: 'wl-list', role: 'list' });
    rows.slice(0, SHOW).forEach(function (r) { first.appendChild(li(r)); });
    body.appendChild(first);
    /* licence once for the list: each licence followed by the publishers it covers, in order of first appearance */
    var lic = [], by = {};
    rows.forEach(function (r) {
      var l = str(r.pub.license) || 'see publisher';
      if (!by[l]) { by[l] = []; lic.push(l); }
      if (by[l].indexOf(r.pub.key) < 0) { by[l].push(r.pub.key); }
    });
    var licP = h('p', { class: 'wl-lic small grey', text: 'License: ' + lic.map(function (l) { return l + ' \u2014 ' + by[l].join(', '); }).join(' · ') });
    /* the rest of the rows and the licence line sit behind one disclosure; with no further rows it is named for the licence */
    if (rows.length > SHOW) {
      var rest = h('ol', { class: 'wl-list', role: 'list', start: String(SHOW + 1) });
      rows.slice(SHOW).forEach(function (r) { rest.appendChild(li(r)); });
      body.appendChild(h('details', { class: 'wl-more' }, [h('summary', { text: 'all ' + rows.length }), rest, licP]));
    } else {
      body.appendChild(h('details', { class: 'wl-licfold' }, [h('summary', { text: 'license' }), licP]));
    }
    return sec;
  }

  /* load the given list items (default: every live list) and build one element; resolves to the element or null */
  function mount(host, items, opts) {
    items = items || lists();
    if (!host || !items.length) { return Promise.resolve(null); }
    return Promise.all(items.map(function (m) { return FI.loadJSON(FI.ROOT + m.file).then(function (d) { return { meta: m, doc: d }; }); }))
      .then(function (docs) {
        var el = build(docs.filter(function (x) { return isObj(x.doc); }), opts);
        if (el) { host.appendChild(el); host.hidden = false; }
        return el;
      });
  }

  /* lists that share a publisher host with a series' source URL (the series counts what the list names) */
  function relatedTo(doc) {
    var u = isObj(doc) && isObj(doc.source) ? str(doc.source.url) : '';
    var m = /^https:\/\/([^/?#:]+)/i.exec(u);
    if (!m) { return Promise.resolve([]); }
    var host = m[1].toLowerCase();
    var ls = lists().filter(function (x) { return x.stage === str(doc.stage); });
    return Promise.all(ls.map(function (x) { return FI.loadJSON(FI.ROOT + x.file).then(function (d) { return { meta: x, doc: d }; }); })).then(function (docs) {
      return docs.filter(function (x) {
        return isObj(x.doc) && Array.isArray(x.doc.publishers) && x.doc.publishers.some(function (p) {
          return isObj(p) && Array.isArray(p.hosts) && p.hosts.some(function (hh) { return str(hh).toLowerCase() === host; });
        });
      }).map(function (x) { return x.meta; });
    });
  }

  window.FIList = { lists: lists, build: build, mount: mount, relatedTo: relatedTo, allowedUrl: allowedUrl };
})();
