/* Friction Index: index.html. With no ?stage= it is the home page (home.js draws it); index.html?stage=<id> shows
   only that stage's cards. This file loads the registry, picks the view and draws the stage view. The home page's
   scripts (assets/tilemap.js, assets/home.js) are fetched only when the home page is the view.
   Section guides are editorial. Headings, credits and readings come from the registry and series files. */
(function () {
  'use strict';
  var FI = window.FI, h = FI.h, $ = FI.$, store = FI.store;

  function param(k) {
    var m = new RegExp('[?&]' + k + '=([^&#]*)').exec(location.search);
    try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function labelOf(st) { return st.id === 'context' ? 'Background' : st.label; }
  function entriesOf(id) {
    return store.entries.filter(function (e) { return !e.section && (id === 'context' ? !e.chain : (e.chain && e.stage === id)); });
  }
  /* which view is on screen (view.js named it from the address before the registry was read) */
  function setView(name) {
    var c = document.documentElement.classList;
    c.toggle('home', name === 'home');
    c.toggle('stage', name === 'stage');
  }

  /* the home page's scripts, in order, once */
  // These two attributes are versioned by the same public build as normal script URLs.
  var loader = document.currentScript;
  var homeScripts = [loader.dataset.mapSrc, loader.dataset.homeSrc];
  var homeJob = null;
  function loadHome() {
    if (homeJob) { return homeJob; }
    homeJob = Promise.all(homeScripts.map(function (src) {
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = FI.ROOT + src;
        s.async = false;
        s.onload = resolve;
        s.onerror = function () { reject(new Error('a script could not be loaded')); };
        document.body.appendChild(s);
      });
    }));
    return homeJob;
  }
  if (document.documentElement.classList.contains('home')) { loadHome(); }

  /* A short guide to the question each section covers. The lead comes from the
     registry, never from the size or direction of the latest change. */
  var descriptions = {
    timeline: 'How model capabilities, computing infrastructure and AI research have changed over time.',
    exposure: 'How often people and businesses report using AI, and where it shows up at work.',
    impact: 'Where AI appears in court rulings, job cuts, medical devices and other reported outcomes.',
    sentiment: 'How people feel about AI at work, in schools and in daily life.',
    attention: 'How often AI appears in the news, online discussions and research.',
    response: 'How lawmakers, regulators and communities respond to AI.',
    context: 'Economic and social trends that put the AI measures in context.'
  };

  function footer() {
    var n = entriesOf('context').length;
    var slot = $('#foot-extra');
    if (!slot || !n) { return; }
    /* the separator travels with the link so a wrapped line never ends in a dot */
    slot.textContent = ' ';
    slot.appendChild(h('span', { class: 'nowrap' }, ['· ', h('a', { href: '?stage=context', text: 'Background (' + n + ')' })]));
  }

  function renderStage(st) {
    var view = $('#stage-view');
    view.hidden = false;
    $('#stage-h').textContent = labelOf(st);
    /* a stage page belongs to Charts but is not the page that link opens */
    var cur = $('.site-nav a[aria-current]');
    if (cur) { cur.setAttribute('aria-current', 'true'); }
    document.title = labelOf(st) + ' · Friction Index';
    var inStage = function (x) { return st.id === 'context' ? !x.chain : (x.chain && x.stage === st.id); };
    $('#site-desc').textContent = descriptions[st.id] || '';
    var links = [];
    if (store.items.some(function (x) { return x.kind === 'geo' && inStage(x); })) { links.push(h('a', { href: 'state.html', text: 'By state' })); }
    if (store.items.some(function (x) { return /^intl_/.test(x.kind) && inStage(x); })) { links.push(h('a', { href: 'world.html', text: 'By country' })); }
    var ll = $('#stage-links');
    if (links.length) {
      ll.hidden = false;
      links.forEach(function (a, i) { if (i) { ll.appendChild(document.createTextNode(' · ')); } ll.appendChild(a); });
    }
    $('#stage-h').parentNode.appendChild(ll);
    var grid = h('div', { class: 'grid' });
    $('#sections').appendChild(grid);
    var entries = entriesOf(st.id);
    var lead = entries.findIndex(function (e) { return e.id === st.lead; });
    if (lead > 0) { entries.unshift(entries.splice(lead, 1)[0]); }
    var cards = entries.map(function (e) {
      var c = FI.shell(e.id);
      grid.appendChild(c.el);
      return c;
    });
    /* the stage's link list is one item of the grid, after the first card: a phone's first screen leads with a chart;
       from 600 px wide it is placed above the cards (style.css) */
    var lh = $('#stage-list');
    if (lh && cards.length) { grid.insertBefore(lh, grid.children[1] || null); }
    return cards;
  }

  var axisTitles = {
    att_hn_ai_stories: 'Stories per month with “AI” in the title',
    tl_eci_frontier: 'Highest ECI score at month end',
    exp_btos_ai_use: 'Share of US employer businesses',
    imp_court_ai_fabrications_us: 'US decisions recorded per month',
    law_state_ai_bills_introduced: 'Bills introduced per month',
    ctx_residential_electricity_price: 'US cents per kilowatt-hour'
  };

  // Keep the section guide outside the heading so readers can navigate by title.
  function leadCopy(card, id) {
    var title = card.querySelector('.card-h'), deck = $('#site-desc');
    var copy = h('div', { class: 'lead-copy' });
    card.insertBefore(copy, title);
    deck.classList.add('paper-deck');
    copy.appendChild(title);
    copy.appendChild(deck);
    if (id !== 'att_hn_ai_stories') { return; }
    var rows = FI.C.cleanPoints(store.series[id]);
    var row = FI.C.latestPoint(rows);
    if (!row || row.partial || !(row.n > 0) || row.v > row.n) { return; }
    var dt = new Date(row.t);
    var period = dt.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
    title.querySelector('a').textContent = row.v.toLocaleString('en-US') + ' Hacker News Titles Mentioned AI in ' + period;
    dt.setUTCFullYear(dt.getUTCFullYear() - 1);
    var prior = rows.find(function (p) { return p.t === dt.getTime() && p.seg === row.seg &&
      !p.partial && p.n > 0 && p.v != null && p.v <= p.n; });
    var share = 'That was ' + (row.v * 100 / row.n).toFixed(1) + '% of the ' + row.n.toLocaleString('en-US') + ' stories submitted';
    if (prior) { share += ', compared with ' + (100 * prior.v / prior.n).toFixed(1) + '% a year earlier'; }
    deck.textContent = share + '.';
  }

  function boot() {
    FI.readHash();
    var want = param('stage');
    FI.loadCore({ series: false, extras: true }).then(function (ok) {
      if (!ok) { FI.fail('The data registry could not be loaded.'); return; }
      footer();
      var st = want ? store.stages.filter(function (s) { return s.id === want; })[0] : null;
      if (st) {
        setView('stage');
        var shells = renderStage(st);
        /* the stage's link lists (newest publications), above the cards */
        var listJob = window.FIList ? window.FIList.mount($('#stage-list'), window.FIList.lists().filter(function (x) { return x.chain && x.stage === st.id; }), { heading: 'h3' }) : null;
        return Promise.all([listJob, FI.loadSeries(shells.map(function (c) { return c.id; }))]).then(function () {
          shells.forEach(function (old) {
            // Measure the lead in place before exposing the page. A late series-break
            // note or short survey would otherwise shift every subsequent reading.
            var lead = old.id === st.lead;
            var c = FI.card(old.id, { lead: lead, manual: lead, axisTitle: lead && axisTitles[old.id], heading: 'h2' });
            old.el.parentNode.replaceChild(c.el, old.el);
            if (lead && c.start) { leadCopy(c.el, old.id); c.start(); }
          });
          document.documentElement.classList.add('fi-ready');
        });
      }
      /* no stage, or a stage the registry does not have: the home page */
      setView('home');
      return loadHome().then(function () { return window.FIHome.render(); });
    }).catch(function (err) { FI.fail('Part of the page could not be drawn: ' + (err && err.message || 'error')); document.documentElement.classList.add('fi-ready'); });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
