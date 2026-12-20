/* Geography within a single source. The populations and codes here cannot
   be pooled with the international rankings or with each other. */
(function () {
  'use strict';
  const { h } = FI;
  const policy = 'intl_govtech_ai_guidelines', brazil = 'intl_br_genai_use', speeches = 'intl_un_debate_ai';
  const url = new URLSearchParams(location.search);
  const link = (href, text) => h('a', { href, text });
  const button = (text, fn) => {
    const btn = h('button', { type: 'button', class: 'btn', text });
    btn.addEventListener('click', fn);
    return btn;
  };
  const pct = n => n.toFixed(1) + '%';
  const opt = (value, text) => h('option', { text, value });
  function choose(id, label, options) {
    const select = h('select', { id }, options);
    return [h('label', { for: id }, [label, select]), select];
  }
  function header(doc, host, title, download) {
    const links = h('div', { class: 'sec-sub geo-links' });
    if (document.body.dataset.page !== 'series') {
      const detail = link('series.html?id=' + doc.id + query(doc), 'Details');
      detail.className = 'geo-details';
      links.append(detail);
    } else {
      if (doc.id === brazil) { title = 'Residence and region, 2025'; }
      if (doc.id === policy) { title = 'Results by economy, 2025'; }
      links.append(link('editions.html#reproduce', 'Recalculate'));
    }
    links.append(link(doc.source.url, 'Source'), button('All rows CSV', download));
    host.setAttribute('aria-labelledby', host.id + '-title');
    host.replaceChildren(h('div', { class: 'sec-head' }, [
      h('h2', { class: 'sec-name', id: host.id + '-title', text: title }), links
    ]));
    host.hidden = false;
  }
  async function csv(doc, fields, cells) {
    // Politics needs the manifest only when a reader asks for a file receipt.
    const entry = FI.metaOf(doc.id);
    if (entry && !FI.store.files[entry.file]) {
      const manifest = await FI.loadJSON('data/manifest.json');
      const file = manifest && manifest.files.find(f => f.path === entry.file);
      if (!file) { FI.fail('Cannot verify the geographic data file. Reload before downloading.'); return; }
      FI.store.manifest = manifest;
      FI.store.files[file.path] = file;
    }
    if (!entry || !FI.sameEdition(entry.file, doc)) {
      FI.fail('The file and edition could not be verified together. Reload before downloading.'); return;
    }
    const notes = Object.entries(FI.exportMeta(doc.id, doc, {})).filter(pair => pair[1]).map(
      ([k, v]) => '# ' + k + ': ' + String(v).replace(/[\r\n]+/g, ' '));
    const rows = [fields, ...cells].map(row => row.map(FI.csvCell).join(','));
    FI.download(doc.id + '-geography.csv', notes.concat(rows).join('\r\n') + '\r\n', 'text/csv');
  }
  function table(label, names) {
    const body = h('tbody');
    return [h('table', { class: 'geo-table', 'aria-label': label }, [
      h('thead', null, [h('tr', null, names.map(text => h('th', { scope: 'col', text })))]), body
    ]), body];
  }
  function update(fields) {
    const u = new URL(location.href);
    Object.entries(fields).forEach(([k, v]) => { if (v) { u.searchParams.set(k, v); } else { u.searchParams.delete(k); } });
    history.replaceState(null, '', u);
    document.dispatchEvent(new CustomEvent('geography-change'));
  }

  // WPS 11531. Show one economy at a time. The two bars change the weight of
  // a firm, not who answered. Preserve the same selection in embeds and exports.
  const firms = 'intl_wb_firm_ai_use';
  const tech = { any: 'Any AI', generative: 'Chatbot or generative AI', automation: 'AI agent or automation' };
  const adjustments = { hired: 'Hired workers', laid_off: 'Laid workers off',
    slowed_or_froze: 'Slowed or froze hiring', reassigned: 'Reassigned workers' };
  const months = ['January', 'February', 'March', 'April', 'May'];
  function firmRow(doc) {
    const iso = params(doc).get('firm') || 'KE';
    return doc.study.economies.find(r => r.iso2 === iso);
  }
  function fieldwork(r) {
    return months[Number(r.start.slice(5)) - 1] + '–' + months[Number(r.end.slice(5)) - 1] + ' 2026';
  }
  function firmFigure(doc, width, height) {
    const row = firmRow(doc);
    const w = Math.max(276, Math.floor(width || 660)), small = w < 470;
    const step = Math.max(43, Math.min(77, Math.floor(((height || 282) - 56) / 3)));
    const size = small || step < 56 ? 13 : 16;
    const H = step * 3 + 56;
    const title = row.name + ' · ' + fieldwork(row);
    const desc = Object.entries(tech).map(([k, name]) =>
      name + '. Firm weighted ' + row[k].firm + '%. Employment weighted ' + row[k].employment + '%.');
    const el = (tag, attrs, text) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attrs)) { node.setAttribute(key, value); }
      if (text != null) { node.textContent = text; }
      return node;
    };
    const svg = el('svg', { viewBox: '0 0 ' + w + ' ' + H, width: '100%', height: H, role: 'img',
      class: 'fi-chart geo-snapshot', 'aria-label': [title, ...desc].join(' '),
      'font-family': 'Times New Roman, Times, serif', 'font-size': size });
    const text = (x, y, label, bold) => svg.append(el('text', { x, y, fill: '#111',
      'font-weight': bold ? 'bold' : 'normal' }, label));
    const rect = (x, y, width, height, fill) => svg.append(el('rect', { x, y, width, height, fill }));
    text(1, size, title, true);
    for (const [i, label] of ['Firm weight', 'Employment weight'].entries()) {
      const x = i * (small ? 110 : 148);
      rect(x + 1, size * 2 - 6, 17, 8, i ? '#777' : '#111');
      text(x + 24, 2 * size + 3, label);
    }
    // Both series have a full 0–100% scale. Labels sit outside the tracks.
    const length = w - 51;
    Object.entries(tech).forEach(([key, label], i) => {
      const top = 47 + step * i;
      text(1, top + size, label, true);
      const band = (step - size - 5) / 2;
      ['firm', 'employment'].forEach((weight, j) => {
        const y = top + size + 5 + j * band;
        const v = row[key][weight];
        rect(1, y, length, band * .67, '#eee');
        rect(1, y, length * v / 100, band * .67, j ? '#777' : '#111');
        text(length + 9, y + band * .34 + size * .31, v + '%', true);
      });
    });
    return svg;
  }

  function firmDownload(doc) {
    const cells = [], study = doc.study;
    for (const r of study.economies) {
      for (const key of Object.keys(tech)) {
        for (const weight of ['firm', 'employment']) {
          cells.push(['Figure 2', r.iso2, r.name, r.start, r.end, r.interviews, 'eligible firms', key, weight, r[key][weight]]);
        }
      }
    }
    for (const group of ['six', 'us']) {
      const six = group === 'six';
      const prefix = [six ? 'IN JO KE MX NG TH' : 'US', six ? 'Six economies' : 'United States',
        '2026-01', six ? '2026-05' : '2026-02', study.economies.filter(r => (r.iso2 !== 'US') === six).reduce((n, r) => n + r.interviews, 0)];
      const weight = six ? 'firm, then equal across six economies' : 'firm';
      cells.push(['Table 2', ...prefix, 'eligible firms', 'any', weight, study.any_ai[group]]);
      for (const key of Object.keys(adjustments)) {
        cells.push(['Figure 7', ...prefix, 'AI adopters answering item', key, weight, study.adjustments[key][group]]);
      }
    }
    return csv(doc, ['reference', 'economy_codes', 'area', 'field_start', 'field_end', 'survey_interviews',
      'base', 'measure', 'weight', 'percent'], cells);
  }

  function firmSurvey(doc, host) {
    const study = doc.study, rows = study.economies;
    header(doc, host, 'How firms use AI', () => firmDownload(doc));
    const [field, select] = choose('firm-economy', 'Survey economy', rows.map(r => opt(r.iso2, r.name)));
    select.value = firmRow(doc).iso2;
    const figure = h('div', { class: 'firm-figure' });
    const count = h('p', { class: 'geo-caption', id: 'firm-count', 'aria-live': 'polite' });
    const intro = h('div', { class: 'geo-intro' }, [
      h('div', { class: 'geo-fields' }, [field]),
      h('p', { text: 'The World Bank interviewed managers or owners at 4,205 establishments in seven economies between January and May 2026.' }),
      count,
      h('p', { class: 'geo-caption' }, [
        'The average share reporting any AI use was ', h('strong', { text: pct(study.any_ai.six) }),
        ' across India, Jordan, Kenya, Mexico, Nigeria and Thailand. Each economy counts equally. The study reports the US separately.'
      ])
    ]);
    host.append(h('div', { class: 'geo-pair' }, [intro, h('div', { class: 'firm-plot' }, [figure,
      h('p', { class: 'geo-caption', text: 'Each track runs from 0 to 100%. The first bar estimates the share of firms. The second gives larger firms more weight using their earlier headcount. Neither bar measures individual workers’ use. Technologies can overlap.' })])]));
    function paint() {
      const r = firmRow(doc);
      figure.replaceChildren(firmFigure(doc, figure.clientWidth));
      count.textContent = r.name + ' · ' + r.interviews.toLocaleString('en-US') + ' interviews · ' + fieldwork(r) + '.';
    }
    select.addEventListener('change', () => { update({ firm: select.value }); paint(); });
    paint();
    FI.onWidth(figure, paint);

    const [groupField, group] = choose('firm-group', 'Staffing results for',
      [opt('six', 'Six economies · equal average'), opt('us', 'United States')]);
    group.value = params(doc).get('staffing') || 'six';
    const [matrix, body] = table('Staffing changes attributed to AI by respondents', ['Reported adjustment', 'Share of adopters']);
    const base = h('p', { class: 'geo-caption', 'aria-live': 'polite' });
    function staff() {
      body.replaceChildren(...Object.entries(adjustments).map(([k, label]) => h('tr', {}, [
        h('th', { scope: 'row', text: label }), h('td', { class: 'num', text: pct(study.adjustments[k][group.value]) })])));
      const six = group.value === 'six';
      base.textContent = (six ? 'Average across the six economies' : 'United States') + ' · ' +
        pct(study.any_ai[group.value]) + ' of eligible firms used AI. Only adopters answering each item enter this table. Answers can overlap.';
    }
    group.addEventListener('change', () => { update({ staffing: group.value }); staff(); });
    staff();
    const fold = h('details', { class: 'geo-fold', id: 'firm-staffing' }, [
      h('summary', { text: 'What staffing changes did AI adopters report?' }),
      h('div', { class: 'geo-pair' }, [
        h('div', { class: 'geo-intro' }, [h('div', { class: 'geo-fields' }, [groupField]), base]),
        h('div', {}, [matrix, h('p', { class: 'geo-caption', text: 'Managers attributed these adjustments to AI. These percentages cannot tell us how many jobs changed or establish causation.' })])
      ]),
      h('p', { class: 'geo-caption' }, [
        'A wording conflict remains. Footnote 20 asks about expectations. We follow Figure 7, the ',
        link(study.india_questionnaire, 'India questionnaire (C.1a1–4)'), ' and the variables in fig_7.do, which describe reported actions. ',
        link('review.html?task=firm-staffing#review-task', 'Check the interpretation independently'), '.'
      ])
    ]);
    fold.open = params(doc).has('staffing') || location.hash === '#firm-staffing';
    host.append(fold, h('details', { class: 'geo-fold', id: 'firm-method' }, [
      h('summary', { text: 'Who was sampled and how were the figures calculated?' }),
      h('p', { text: 'The baseline survey covered registered establishments with five or more workers, at least one fiscal year of operation and some private ownership in manufacturing and most service sectors. The phone follow-up adjusted weights for response within sampling groups. The study excludes Malaysia and Türkiye because of low response.' }),
      h('p', { text: 'Table 1 gives interview counts, which can exceed the number answering each question. Figure 2 rounds percentages to whole points and supplies no uncertainty intervals. Table 2 uses unrounded estimates. Differences of a few points may reflect sampling variation.' }),
      h('p', { text: 'This is one survey. Managers recalled when adoption began. The study’s 2024 and 2025 estimates therefore stay outside our year-to-year comparisons.' }),
      h('p', { class: 'geo-caption' }, [link(study.paper, 'World Bank paper 11531 (PDF)'), ' · ',
        link(study.package, 'Replication outputs (ZIP)'), ' · ',
        link('review.html?task=firm-use#review-task', 'Review the adoption figures')])
    ]));
  }

  function residence(doc, host) {
    const groups = doc.breakdown;
    const fields = ['name', 'label_pt', 'row', 'v', 'moe', 'ci95_low', 'ci95_high', 'weighted_yes', 'weighted_base'];
    header(doc, host, 'Generative AI use across Brazil', () =>
      csv(doc, ['year', 'geography', 'original_label', 'M1_row', 'percent', 'margin_pp', 'ci95_low', 'ci95_high',
        'weighted_yes', 'weighted_base'], groups.map(row => [2025, ...fields.map(k => row[k])])));
    const [matrix, rows] = table('Brazil, generative AI use in the previous three months', ['Area', 'Share of internet users', 'Estimate', '95% interval']);
    matrix.classList.add('geo-intervals');
    const max = Math.max(50, Math.ceil(Math.max(...groups.map(a => a.ci95_high)) / 10) * 10);
    for (const [i, g] of groups.entries()) {
      const graph = h('span', { class: 'geo-track', 'aria-hidden': 'true' }, [
        h('span', { class: 'geo-span' }), h('span', { class: 'geo-dot' })
      ]);
      graph.style.setProperty('--midpoint', 100 * g.v / max + '%');
      graph.style.setProperty('--low', 100 * g.ci95_low / max + '%');
      graph.style.setProperty('--width', 100 * (g.ci95_high - g.ci95_low) / max + '%');
      const interval = g.ci95_low.toFixed(1) + '–' + pct(g.ci95_high);
      rows.append(h('tr', { class: i === 0 || i === 3 ? 'geo-start' : null, 'data-row': g.row }, [
        h('th', { scope: 'row', text: g.name, title: g.label_pt }),
        h('td', { class: 'geo-axis' }, [graph]), h('td', { class: 'num', text: pct(g.v) }),
        h('td', { class: 'num', text: interval })
      ]));
    }
    matrix.tHead.rows[0].cells[1].replaceChildren(h('span', { class: 'geo-scale' }, [0, max / 2, max].map(n => h('span', { text: n + '%' }))));
    const gap = groups[1].v - groups[2].v;
    const intro = h('div', { class: 'geo-intro' }, [
      h('p', { class: 'geo-stat' }, [h('strong', { text: gap.toFixed(1) }), ' percentage points']),
      h('p', { text: 'Urban use was higher than rural use among internet users aged 10 and older. Respondents reported their use over the previous three months.' }),
      h('p', { class: 'geo-caption', text: 'TIC Domicílios · March–September 2025. The bars show 95% sampling intervals for each group. A separate interval for the gap is unavailable.' }),
      h('p', { class: 'geo-caption' }, [link('https://cetic.br/pt/tics/domicilios/2025/individuos/M1/expandido/', 'Original M1 table in Portuguese')])
    ]);
    host.append(h('div', { class: 'geo-pair' }, [intro, h('div', null, [matrix,
      h('p', { class: 'geo-caption' }, ['For businesses, see ', link('series.html?id=intl_br_firm_ai_use', 'AI use by firms in Brazil'), '. That survey covers a wider range of technologies.']),
      h('p', { class: 'geo-caption', text: 'Residence and region describe the same population in two ways. The survey excludes people who do not use the internet.' })])]));
  }

  const areas = { AFR: 'Sub-Saharan Africa', EAP: 'East Asia and Pacific', ECA: 'Europe and Central Asia',
    LCR: 'Latin America and Caribbean', MNA: 'Middle East, North Africa, Afghanistan and Pakistan',
    NAM: 'North America', SAR: 'South Asia' };
  const methods = { S: 'Survey', R: 'Desk research' };
  const answers = { yes: 'In place', draft: 'Planned or draft', no: 'Coded no' };
  function government(doc, host) {
    const data = doc.breakdown;
    header(doc, host, 'AI ethics guidelines in government', () =>
      csv(doc, ['year', 'economy_code', 'economy', 'region', 'collection', 'I-41', 'response', 'sheet_row', 'comparison_key'],
        data.map(r => [2025, r.code, r.name, r.region, methods[r.method], { no: 0, draft: 1, yes: 2 }[r.answer], answers[r.answer], r.row, r.iso2])));
    const options = (names, all) => [opt('', all), ...Object.entries(names).map(([v, t]) => opt(v, t))];
    const [rLabel, region] = choose('gov-region', 'Region', options(areas, 'All regions'));
    const [mLabel, method] = choose('gov-method', 'Evidence', options(methods, 'Both methods'));
    const [cLabel, place] = choose('gov-place', 'Economy', []);
    const choices = h('div', { class: 'geo-fields' }, [rLabel, mLabel, cLabel]);
    const summary = h('p', { class: 'geo-byline', role: 'status' });
    const counts = h('div', { class: 'geo-counts' });
    const selected = h('div', { class: 'geo-intro', 'aria-live': 'polite' });
    const [matrix, rows] = table('World Bank GovTech 2025, question I-41', ['Economy', 'Guidelines', 'Evidence', 'Row']);
    const all = h('summary');
    const fold = h('details', { class: 'geo-fold' }, [all, matrix]);
    if (Object.hasOwn(areas, url.get('region'))) { region.value = url.get('region'); }
    if (Object.hasOwn(methods, url.get('method'))) { method.value = url.get('method'); }
    function choosePlace() {
      const row = data.find(x => x.code === place.value);
      selected.replaceChildren();
      if (!row) { return; }
      selected.append(h('p', { class: 'geo-byline', text: row.name + ' · ' + methods[row.method] }),
        h('p', { class: 'geo-stat' }, [h('strong', { text: answers[row.answer] })]),
        h('p', { class: 'geo-caption', text: areas[row.region] + ' · GTMI_Data, I-41, row ' + row.row }),
        h('p', { text: row.answer === 'yes' ? 'The Bank recorded institutionalized guidelines. Enforcement and effects are outside this measure.' :
          row.answer === 'draft' ? 'The Bank recorded plans or a draft. This category is separate from guidelines in place.' :
          'The Bank coded this “No”. Limited documentation can affect the result.' }));
    }
    function change() {
      choosePlace();
      update({ region: region.value, method: method.value, economy: place.value });
    }
    function draw(first) {
      const subset = data.filter(d => (!region.value || region.value === d.region) && (!method.value || method.value === d.method));
      const n = subset.length, survey = subset.filter(d => d.method === 'S').length;
      const prev = first ? url.get('economy') || 'KEN' : place.value;
      place.replaceChildren(...subset.map(r => opt(r.code, r.name)));
      place.disabled = !n;
      if (subset.some(r => r.code === prev)) { place.value = prev; }
      summary.textContent = n ? n + (n === 1 ? ' economy' : ' economies') + ' · ' + survey + ' survey · ' + (n - survey) + ' desk research' :
        'No economies match these filters. Try both methods.';
      counts.replaceChildren();
      if (n) {
        Object.entries(answers).forEach(([code, text]) => {
          const value = subset.filter(d => d.answer === code).length;
          const mark = h('span', { class: 'gov-fill', 'aria-hidden': 'true' });
          mark.style.setProperty('--portion', 100 * value / n + '%');
          counts.append(h('div', { class: 'gov-level', 'data-answer': code }, [
            h('span', { text }), h('span', { class: 'gov-track' }, [mark]),
            h('strong', { text: String(value) }), h('span', { text: pct(100 * value / n) })
          ]));
        });
      }
      all.textContent = n === 1 ? 'See the selected economy' : 'See all ' + n + ' economies in this selection';
      fold.hidden = !n;
      rows.replaceChildren(...subset.map(r => h('tr', { 'data-code': r.code }, [
        h('th', { scope: 'row', text: r.name }), h('td', { text: answers[r.answer] }),
        h('td', { text: methods[r.method] }), h('td', { text: String(r.row) })
      ])));
      if (first) { choosePlace(); } else { change(); }
    }
    [method, region].forEach(el => el.addEventListener('change', () => draw(false)));
    place.addEventListener('change', change);
    host.append(h('p', { class: 'geo-lead', text: 'Did governments have ethical guidelines for adopting AI? The World Bank first asked in 2025.' }),
      choices, h('div', { class: 'geo-pair gov-results' }, [selected, h('div', null, [summary, counts])]),
      h('p', { class: 'geo-caption', text: 'Each economy counts once. The World Bank combined survey responses with public evidence. Nicaragua was excluded.' }), fold);
    draw(true);
  }

  const match = { phrase: 'Full phrase', initials: 'Abbreviation only', neither: 'Neither', missing: 'No text' };
  const symbol = { phrase: '●', initials: '◐', neither: '○', missing: '—' };
  function delegations(doc, host) {
    const data = doc.breakdown, years = doc.points.map(p => p.t.slice(0, 4));
    header(doc, host, 'Which delegations mentioned AI?', () =>
      csv(doc, ['year', 'corpus_code', 'delegation', 'english_text_available', 'full_phrase', 'abbreviation_only', 'match'],
        data.flatMap(r => r.matches.map((m, i) => [years[i], r.code, r.name, m != null,
          m && m === 'phrase', m && m === 'initials', match[m || 'missing']]))));
    const pick = (name, label, fallback) => {
      const [field, el] = choose(name, label, data.map(r => opt(r.iso2, r.name)));
      el.value = data.some(r => r.iso2 === url.get(name)) ? url.get(name) : fallback;
      return [field, el];
    };
    const [first, left] = pick('speaker', 'Delegation', 'NG');
    const [second, right] = pick('second', 'Compare with', 'BD');
    const grid = h('div', { class: 'delegates' });
    const legend = h('div', { class: 'delegate-key' }, Object.keys(match).map(k =>
      h('span', null, [h('b', { class: 'match-' + k, text: symbol[k], 'aria-hidden': 'true' }), ' ' + match[k]])));
    const caption = h('p', { class: 'geo-caption', 'aria-live': 'polite' });
    function draw(write) {
      const selected = [left.value, right.value].filter((k, i, a) => a.indexOf(k) === i)
        .map(code => data.find(r => r.iso2 === code));
      grid.replaceChildren();
      selected.forEach(row => {
        const parts = h('ol', { class: 'delegate-cells', 'aria-label': row.name });
        const n = row.matches.filter(Boolean).length;
        const phrase = row.matches.filter(k => k === 'phrase').length;
        const initials = row.matches.filter(k => k === 'initials').length;
        grid.append(h('div', { class: 'delegate-summary' }, [
          h('strong', { text: row.name }), h('span', { text: 'Full phrase ' + phrase + ' · Initials alone ' + initials + ' · Texts ' + n })
        ]));
        row.matches.forEach((value, i) => {
          const k = value || 'missing';
          parts.append(h('li', { class: 'match-' + k, 'data-year': years[i], title: years[i] + ' · ' + match[k] }, [
            h('span', { text: years[i] }), h('b', { text: symbol[k], 'aria-hidden': 'true' }),
            h('span', { class: 'sr-only', text: ' ' + match[k] })
          ]));
        });
        grid.append(parts);
      });
      caption.textContent = selected.map(row => {
        const gaps = years.filter((year, i) => !row.matches[i]);
        return row.name + (gaps.length ? ' has no text for ' + gaps.join(', ') : ' appears in all ' + years.length + ' years') + '.';
      }).join(' ');
      if (write) { update({ speaker: left.value, second: right.value }); }
    }
    left.addEventListener('change', () => draw(true));
    right.addEventListener('change', () => draw(true));
    host.append(h('p', { class: 'geo-lead', text: 'The English texts can use “artificial intelligence”, the initials “AI” or “A.I.”, or neither.' }),
      h('div', { class: 'geo-fields' }, [first, second]), legend, grid, caption,
      h('p', { class: 'geo-caption' }, ['Includes observers and translations. A missing text tells us nothing about the speech. ',
        link('https://gadebate.un.org/en/', 'Find a statement at the UN')]));
    draw(false);
  }
  // Copy only the controls relevant to this chart, including their current selection.
  function params(doc) {
    const p = new URLSearchParams(location.search), clean = new URLSearchParams();
    if (doc.id === firms) {
      const selection = p.get('firm') || p.get('country');
      if (doc.study.economies.some(r => r.iso2 === selection)) { clean.set('firm', selection); }
      if (['six', 'us'].includes(p.get('staffing'))) { clean.set('staffing', p.get('staffing')); }
    } else if (doc.id === policy) {
      if (Object.hasOwn(areas, p.get('region'))) { clean.set('region', p.get('region')); }
      if (Object.hasOwn(methods, p.get('method'))) { clean.set('method', p.get('method')); }
      if (doc.breakdown.some(r => r.code === p.get('economy') &&
          (!clean.has('method') || r.method === clean.get('method')) &&
          (!clean.has('region') || r.region === clean.get('region')))) { clean.set('economy', p.get('economy')); }
    } else if (doc.id === speeches) {
      for (const name of ['speaker', 'second']) {
        if (doc.breakdown.some(r => r.iso2 === p.get(name))) { clean.set(name, p.get(name)); }
      }
    }
    return clean;
  }
  function query(doc) {
    if (!doc.breakdown && !doc.study) { return ''; }
    const text = params(doc).toString();
    return text ? '&' + text : '';
  }
  function single(doc) {
    if (doc.id === firms) { return Array.isArray(doc.study?.economies); }
    return (doc.id === policy || doc.id === brazil) && doc.points.length === 1 && Array.isArray(doc.breakdown);
  }
  // A single survey wave has no time axis. Exports and embeds use the same rows as the page.
  function snapshot(doc, width, height) {
    if (doc.id === firms) { return firmFigure(doc, width, height); }
    const br = doc.id === brazil, w = Math.round(Math.max(280, width || 720));
    const compact = w < 505, size = compact ? 13 : 16;
    const q = params(doc), region = q.get('region'), method = q.get('method');
    const data = doc.breakdown.filter(d => (!region || d.region === region) && (!method || d.method === method));
    const total = data.length;
    const rows = br ? data : Object.entries(answers).map(([key, name]) => {
      const k = data.filter(r => r.answer === key).length;
      return { name, k, v: total ? 100 * k / total : 0 };
    });
    const info = br ? ['2025 · Internet users aged 10+', 'Use in the past 3 months · 95% intervals'] :
      ['2025 · ' + total + (total === 1 ? ' economy' : ' economies') + ' · ' + (methods[method] || 'Both methods'),
        compact && region === 'MNA' ? 'MNA · World Bank region' : (areas[region] || 'All World Bank regions')];
    const top = compact ? 52 : 64;
    const step = Math.max(17, Math.min(br ? 35 : 52, Math.floor(((height || 400) - top - 4) / rows.length)));
    const H = top + step * rows.length + 4;
    const el = (tag, attrs, text) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attrs)) { node.setAttribute(key, value); }
      if (text != null) { node.textContent = text; }
      return node;
    };
    const root = el('svg', { viewBox: '0 0 ' + w + ' ' + H, width: '100%', height: H, role: 'img',
      'aria-label': [doc.title, ...info, ...rows.map(r => r.name + ' ' + (total ? pct(r.v) : 'no data'))].join('. '),
      class: 'fi-chart geo-snapshot', 'font-family': 'Times New Roman, Times, serif', 'font-size': size });
    const label = (x, y, value, align, bold) => root.append(el('text', { x, y, fill: '#111',
      'font-weight': bold ? 'bold' : 'normal', 'text-anchor': align || 'start' }, value));
    const line = (x1, y1, x2, y2, stroke, wt) => root.append(el('line', { x1, y1, x2, y2, stroke, 'stroke-width': wt }));
    const pad = compact ? 4 : 12;
    label(pad, size, info[0], null, true);
    label(pad, 2 * size + 3, info[1]);
    if (!total) { label(pad, top + step, 'No economies match these filters.'); return root; }
    const start = compact ? (br ? 83 : 97) : 135;
    const end = w - (compact ? (br ? 55 : 89) : (br ? 195 : 126));
    const max = br ? 50 : 100;
    const x = v => start + (end - start) * v / max;
    for (const tick of [0, max / 2, max]) {
      const a = x(tick);
      if (end - start < 110 && tick === max / 2) { continue; }
      label(a, top - 4, tick + '%', 'middle');
      line(a, top, a, H - 4, '#ccc', 1);
    }
    rows.forEach((row, i) => {
      const y = top + step * (i + .5);
      if (br && (i === 1 || i === 3)) { line(pad, y - step / 2, w - pad, y - step / 2, '#999', .6); }
      label(pad, y + size * .32, row.name);
      if (br) {
        line(x(row.ci95_low), y, x(row.ci95_high), y, '#444', 3);
        root.append(el('circle', { cx: x(row.v), cy: y, r: 4, fill: '#111' }));
        label(compact ? w - pad : w - 138, y + size * .32, pct(row.v), 'end', true);
        if (!compact) { label(w - pad, y + size * .32, row.ci95_low.toFixed(1) + '–' + pct(row.ci95_high), 'end'); }
      } else {
        line(start, y, x(row.v), y, '#222', Math.min(16, step * .5));
        label(w - pad, y + size * .32, row.k + ' (' + pct(row.v) + ')', 'end', true);
      }
    });
    return root;
  }
  const kinds = {
    [firms]: ['firms', firmSurvey],
    [policy]: ['guidelines', government],
    [brazil]: ['brazil', residence],
    [speeches]: ['delegations', delegations]
  };
  function mount(doc, target) {
    if (!doc || !kinds[doc.id] || !Array.isArray(doc.id === firms ? doc.study?.economies : doc.breakdown)) { return; }
    const [name, render] = kinds[doc.id];
    const host = target || document.getElementById(name);
    if (!host) { return; }
    host.classList.add('geographic');
    render(doc, host);
    document.addEventListener('geography-change', () => {
      const detail = host.querySelector('.geo-details');
      if (detail) { detail.href = 'series.html?id=' + doc.id + query(doc); }
    });
  }
  window.FIGeography = { mount, policy, brazil, speeches, firms, areas, query, single, snapshot };
})();
