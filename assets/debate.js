/* The full phrase is a subset of the broader search. Both use the full
   session as denominator. The balanced panel is a separate calculation. */
(function () {
  'use strict';
  const FI = window.FI, h = FI.h;
  const id = 'intl_un_debate_ai';
  function mount(doc) {
    const section = document.querySelector('#diplomacy');
    if (!section || !doc || !Array.isArray(doc.points) || !doc.points.length) { return; }
    const pts = doc.points, last = pts.length - 1;
    const year = p => p.t.slice(0, 4);
    const pct = (count, n) => (100 * count / n).toFixed(1) + '%';
    const href = 'series.html?id=' + id;
    const header = h('div', { class: 'sec-head' }, [
      h('h2', { class: 'sec-name', id: 'debate-title', text: doc.title }),
      h('div', { class: 'sec-sub' }, [h('a', { href: href, text: 'Data' }), ' · ',
        h('a', { href: doc.source.url, text: 'Source' })])
    ]);
    const grid = h('div', { class: 'un-grid' });
    const controls = h('div', { class: 'un-controls', role: 'group', 'aria-label': 'Speeches to include' });
    const all = h('button', { type: 'button', text: 'All speeches' });
    const fixed = h('button', { type: 'button', text: 'Same ' + pts[last].n_fixed + ' delegations' });
    controls.append(all, fixed);
    const side = h('div', { class: 'un-summary' });
    const value = h('div', { class: 'un-number' });
    const counts = h('p', { class: 'un-counts' });
    const broad = h('p', { class: 'un-broad' });
    const readout = h('div', { class: 'un-readout', 'aria-live': 'polite', 'aria-atomic': 'true' }, [value, counts, broad]);
    const subtitle = h('p', { class: 'un-note' });
    side.append(controls, readout, subtitle);
    const key = h('p', { class: 'un-legend' });
    const select = h('select', { 'aria-label': 'Year of General Debate', class: 'un-hint' },
      pts.map((p, i) => h('option', { value: String(i), text: year(p) })));
    select.addEventListener('change', () => pick(Number(select.value), false));
    const plot = h('div', { class: 'un-plot', role: 'group', 'aria-label': 'Yearly share of available speeches. Use the arrow keys to change year.' });
    const columns = h('div', { class: 'un-columns' });
    plot.style.setProperty('--waves', String(pts.length));
    const scale = Math.max(20, 20 * Math.ceil(Math.max(...pts.map(p => Math.max(p.v_broad, p.v_fixed))) / 20));
    for (let i = 0; i <= 4; i++) {
      const tick = h('span', { class: 'un-tick', 'aria-hidden': 'true' }, [h('span', { text: i * scale / 4 + '%' })]);
      tick.style.setProperty('--at', i * 25 + '%');
      plot.append(tick);
    }
    plot.append(columns);
    let panel = false, chosen = last;
    function numbers(p) {
      return panel ? [p.k_fixed, p.n_fixed] : [p.count, p.n];
    }
    function pick(index, focus) {
      chosen = index;
      select.value = String(index);
      const p = pts[index], [k, n] = numbers(p);
      value.replaceChildren(h('strong', { text: pct(k, n) }), ' in ' + year(p));
      counts.textContent = k + ' of ' + n + ' speeches used “artificial intelligence”.';
      broad.textContent = panel ? 'Only delegations present every year.' :
        'Including “AI”, ' + p.k_broad + ' of ' + n + ' (' + pct(p.k_broad, n) + ').';
      Array.from(columns.children).forEach((el, j) => {
        el.tabIndex = j === index ? 0 : -1;
        el.setAttribute('aria-pressed', String(j === index));
      });
      if (focus) { columns.children[index].focus({ preventScroll: true }); }
    }
    function draw(usePanel) {
      panel = usePanel;
      all.setAttribute('aria-pressed', String(!panel));
      fixed.setAttribute('aria-pressed', String(panel));
      subtitle.textContent = 'English texts include translations. Mentions can signal support or opposition.';
      key.replaceChildren(h('span', { class: 'un-key-strict', text: 'Full phrase' }));
      if (!panel) { key.append(h('span', { class: 'un-key-only', text: '“AI” only' })); }
      key.append(select);
      columns.replaceChildren();
      pts.forEach((p, i) => {
        const [k, n] = numbers(p);
        const label = year(p) + ', full phrase in ' + k + ' of ' + n + ' speeches' +
          (panel ? '' : ', another ' + (p.k_broad - k) + ' use the abbreviation alone');
        const col = h('button', { type: 'button', 'aria-label': label, class: 'un-year', 'data-year': year(p) });
        const bar = h('span', { class: 'un-bar' });
        const extra = h('span', { class: 'un-only' });
        if (!k && (panel || !p.k_broad)) { col.classList.add('un-zero'); }
        col.style.setProperty('--phrase', 10000 * k / n / scale + '%');
        col.style.setProperty('--extra', panel ? '0%' : 10000 * (p.k_broad - k) / n / scale + '%');
        col.append(extra, bar, h('span', { class: 'un-x', text: year(p), 'aria-hidden': 'true' }));
        col.addEventListener('click', () => pick(i, false));
        col.addEventListener('pointerenter', e => {
          if (e.pointerType === 'mouse' && !columns.contains(document.activeElement)) { pick(i, false); }
        });
        col.addEventListener('keydown', e => {
          const keys = { Home: 0, End: last, ArrowLeft: Math.max(0, i - 1), ArrowRight: Math.min(last, i + 1),
            ArrowUp: Math.max(0, i - 1), ArrowDown: Math.min(last, i + 1) };
          if (!Object.hasOwn(keys, e.key)) { return; }
          e.preventDefault();
          pick(keys[e.key], true);
        });
        columns.append(col);
      });
      pick(chosen, false);
    }
    all.addEventListener('click', () => draw(false));
    fixed.addEventListener('click', () => draw(true));
    draw(false);
    grid.append(side, h('div', { class: 'un-figure' }, [key, plot]));
    const links = h('p', { class: 'un-links' }, [
      h('a', { href: '#delegations', text: 'Compare delegations' }), ' · ',
      h('a', { href: 'series.html?id=intl_br_bills_ai', text: 'Brazilian bills' }), ' · ',
      h('a', { href: 'series.html?id=intl_uk_spoken_contributions_ai', text: 'UK debates' }), ' · ',
      h('a', { href: 'timeline.html?view=policy', text: 'Model launches' })]);
    section.replaceChildren(header, grid, links);
    section.hidden = false;
  }
  window.FIDebate = { id: id, mount: mount };
})();
