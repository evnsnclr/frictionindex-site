/* A count of places with evidence, never a country score. Use exactly the same
   year window as the comparator. Only complete editions may report absences. */
(function () {
  'use strict';
  const { $, h, store } = FI;
  const imf = 'intl_imf_aiax_postings';
  const { platforms, internet, occupation } = window.FIIntl;
  // Multiple questions can come from the same survey of reported use.
  const surveys = new Map([
    ['intl_eurostat_genai_any', 'individuals'], ['intl_eurostat_genai_private', 'individuals'],
    ['intl_eurostat_genai_work', 'individuals'], ['intl_eurostat_genai_education', 'individuals'],
    ['intl_oecd_individuals_genai', 'individuals'], ['intl_eurostat_ent_ai', 'businesses'],
    ['intl_oecd_business_ai', 'businesses']
  ]);
  const groups = new Map([['use-surveys', 'Surveys of AI use'], ['individuals', 'AI use by individuals'],
    ['businesses', 'AI use by businesses']]);
  const areas = window.FIGeography.areas;
  const option = (value, text) => h('option', { value, text });

  function matched(sets, frame) {
    if (!frame || !Array.isArray(frame.breakdown) || !store.manifest || !Array.isArray(store.manifest.files)) { return false; }
    const required = store.manifest.files.filter(f =>
      (f.kind === 'intl_compare' || f.kind === 'intl_cross_section') &&
      f.id !== 'intl_wiki_ai_views_by_language' && f.id !== internet);
    const docs = new Map(sets.map(s => [s.doc.id, s.doc]));
    const keys = frame.breakdown.map(r => r.iso2);
    const source = FI.metaOf(frame.id);
    return source && FI.sameEdition(source.file, frame) && keys.length === 197 && new Set(keys).size === keys.length &&
      frame.breakdown.every(r => /^[A-Z]{2}$/.test(r.iso2) && Object.hasOwn(areas, r.region)) &&
      docs.size === sets.length && docs.size === required.length && docs.size > 0 &&
      Array.from(surveys.keys()).every(id => docs.get(id)?.measure_kind === 'survey_share') &&
      required.every(f => docs.has(f.id) && FI.sameEdition(f.path, docs.get(f.id)));
  }

  function matrix(sets, frame, names, yearCheck) {
    const members = new Set(frame.breakdown.map(r => r.iso2));
    const postingSet = sets.find(s => s.doc.id === imf);
    const profiles = new Map((postingSet ? postingSet.doc.countries : []).map(c => [c.iso2, c.postings]));
    const extra = Object.keys(names).filter(k => k !== 'EU' && !members.has(k))
      .map(k => ({ iso2: k, name: names[k], code: '', region: '' }));
    // A regional total alone cannot advance the cutoff for a country series.
    const ends = sets.map(s => s.dates.find(t => Object.keys(s.byDate[t]).some(k => k !== 'EU')));
    return [...frame.breakdown, ...extra].map(row => ({
      ...row, entries: sets.map((s, i) => {
        const t = s.dates.find(date => s.byDate[date][row.iso2]);
        const check = yearCheck(s, row.iso2, t);
        return { doc: s.doc, date: t, latest: ends[i], reason: check.reason || '', from: check.t,
          sample: s.doc.id === imf ? profiles.get(row.iso2) : null };
      })
    }));
  }

  function save(rows, frame) {
    const tag = FI.editionRef() || '';
    const meta = $('meta[name="fi-manifest"]');
    const frameFile = store.files[FI.metaOf(frame.id).file];
    const table = [['region', 'govtech_code', 'place_code', 'place', 'dataset_id', 'last_complete_here',
      'last_complete_anywhere', 'year_start', 'one_year_available', 'why_unavailable', 'at_latest_period',
      'sample_year', 'lightcast_group', 'postings_english_pct', 'postings_any_skills_pct',
      'file_sha256', 'frame_sha256', 'edition_manifest_sha256', 'edition', 'ai_use_survey', 'activity_platform']];
    for (const row of rows) {
      for (const e of row.entries) {
        const profile = e.sample || {};
        table.push([row.region, row.code, row.iso2, row.name, e.doc.id, e.date, e.latest, e.from,
          e.from ? 1 : 0, e.reason, e.date && e.date === e.latest ? 1 : 0,
          profile.year, profile.group, profile.english_pct, profile.skills_pct, store.files[FI.metaOf(e.doc.id).file].sha256,
          frameFile.sha256, meta ? meta.content : '', tag, surveys.get(e.doc.id) || '', platforms.get(e.doc.id) || '']);
      }
    }
    FI.download('friction-country-coverage.csv', table.map(r => r.map(FI.csvCell).join(',')).join('\r\n') + '\r\n', 'text/csv');
  }

  function count(rows, allowed) {
    let value = 0, annual = 0, only = 0;
    for (const row of rows) {
      const present = row.entries.filter(e => e.date && allowed(e));
      const changes = present.filter(e => e.from);
      if (present.length) { value++; }
      if (changes.length) { annual++; }
      if (changes.length === 1 && changes[0].doc.id === imf) { only++; }
    }
    return { value, annual, only, n: rows.length };
  }

  function bar(k, n) {
    const fill = h('span');
    fill.style.width = (100 * k / n) + '%';
    return h('td', {}, [h('span', { class: 'coverage-ratio', text: k + ' / ' + n }),
      h('span', { class: 'coverage-track', 'aria-hidden': 'true' }, [fill])]);
  }

  function mount(sets, names, frame, yearCheck, nationalLinks) {
    if (!matched(sets, frame)) { $('#coverage-error').hidden = false; return; }
    const sorted = sets.slice().sort((a, b) => a.doc.id.localeCompare(b.doc.id));
    const rows = matrix(sorted, frame, names, yearCheck);
    const included = rows.filter(r => r.region);
    const measure = $('#coverage-measure'), time = $('#coverage-date'), place = $('#coverage-place');
    const details = $('#coverage-detail'), method = $('#coverage-method');
    const params = new URLSearchParams(location.search);
    const inScope = e => {
      if (measure.value === 'occupations') { return occupation(e.doc.id); }
      if (measure.value === 'platforms') { return platforms.has(e.doc.id); }
      if (measure.value === 'without-platforms') { return !platforms.has(e.doc.id); }
      if (measure.value === 'without-platforms-imf') { return !platforms.has(e.doc.id) && e.doc.id !== imf; }
      if (measure.value === 'use-surveys') { return surveys.has(e.doc.id); }
      if (groups.has(measure.value)) { return surveys.get(e.doc.id) === measure.value; }
      return measure.value === 'all' || measure.value === 'limited-imf' ||
        (measure.value === 'without-imf' ? e.doc.id !== imf : e.doc.id === measure.value);
    };
    const excluded = e => measure.value === 'limited-imf' && e.doc.id === imf && (!e.sample || e.sample.group > 2);
    const current = e => time.value === 'local' || e.date === e.latest;
    measure.add(option('all', 'All ' + sorted.length + ' measures'));
    for (const [key, label] of groups) { measure.add(option(key, label)); }
    measure.add(option('platforms', 'ChatGPT and GitHub activity'));
    measure.add(option('occupations', 'Occupational employment shares'));
    measure.add(option('without-platforms', 'Exclude ChatGPT and GitHub'));
    measure.add(option('without-platforms-imf', 'Exclude ChatGPT, GitHub and IMF job ads'));
    if (sorted.some(s => s.doc.id === imf)) {
      measure.add(option('without-imf', 'Exclude IMF job postings'));
      measure.add(option('limited-imf', 'Limit IMF to Lightcast groups 1–2'));
    }
    for (const { doc } of sorted.slice().sort((a, b) => a.doc.title.localeCompare(b.doc.title))) {
      measure.add(option(doc.id, doc.title));
    }
    for (const row of rows.slice().sort((a, b) => a.name.localeCompare(b.name))) {
      place.add(option(row.iso2, row.name + (row.region ? '' : ' · outside study')));
    }
    function choose(el, value) {
      if (Array.from(el.options).some(o => o.value === value)) { el.value = value; }
    }
    choose(measure, params.get('coverage'));
    choose(time, params.get('cutoff'));
    choose(place, params.get('inspect') || $('#country').value);
    details.open = location.hash === '#coverage-detail' || !!params.get('inspect');
    method.open = location.hash === '#coverage-method';
    $('#coverage a[href="#coverage-method"]').addEventListener('click', () => { method.open = true; });
    window.addEventListener('hashchange', () => {
      if (location.hash === '#coverage-method') { method.open = true; }
      if (location.hash === '#coverage-detail') { details.open = true; }
    });

    function showPlace() {
      const row = rows.find(r => r.iso2 === place.value);
      const area = areas[row.region] || 'Outside the 2025 GovTech study';
      const caption = $('#coverage-place-caption');
      caption.replaceChildren(row.name + ' · ' + area);
      if (row.entries.some(e => inScope(e) && e.date)) {
        caption.append(' · ', h('a', { href: 'world.html?country=' + row.iso2 + '&peer=', text: 'See values' }));
      }
      const posting = row.entries.find(e => e.sample && inScope(e));
      if (posting) {
        const p = posting.sample;
        caption.append(h('span', { class: 'coverage-sample', text: 'IMF · ' + p.year + ' Lightcast group ' + p.group +
          '. Of the captured ads, ' + p.english_pct + '% were in English and ' + p.skills_pct + '% listed a skill.' }));
      }
      nationalLinks($('#coverage-studies'), [row.iso2]);
      const body = $('#coverage-items');
      body.replaceChildren();
      const order = e => !e.date ? 2 : e.reason || excluded(e) || !current(e) ? 1 : 0;
      for (const e of row.entries.filter(inScope).sort((a, b) => order(a) - order(b))) {
        const label = !e.date ? e.reason : excluded(e) ? 'Excluded by coverage group' :
          !current(e) ? 'Earlier than ' + e.latest : e.reason || 'Available';
        const url = e.date ? 'series.html?id=' + e.doc.id + '&country=' + row.iso2 : '#' + e.doc.id;
        body.append(h('tr', { 'data-measure': e.doc.id }, [
          h('th', { scope: 'row' }, [h('a', { href: url, text: e.doc.title })]),
          h('td', { text: e.date ? (e.doc.year ? String(e.doc.year) :
            FI.C.periodLabel(FI.C.parseDate(e.date), e.doc.cadence)) : '—' }), h('td', { text: label })
        ]));
      }
    }

    function render() {
      const eligible = e => inScope(e) && !excluded(e) && current(e);
      const { value, annual, only, n } = count(included, eligible);
      const outside = rows.filter(r => !r.region && r.entries.some(e => e.date && eligible(e)));
      const host = $('#coverage-readout');
      host.replaceChildren(h('p', { class: 'geo-stat' }, [
        h('strong', { text: annual + ' of ' + n }), 'economies have enough data for a one-year comparison.'
      ]), h('p', { text: value + ' have a complete value. ' + (n - value) + ' have none for this selection.' }));
      const filtered = (key, text) => {
        const url = new URL(location.href);
        url.searchParams.set('coverage', key);
        url.hash = 'coverage';
        const a = h('a', { href: 'world.html' + url.search + url.hash, text });
        a.addEventListener('click', event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
          event.preventDefault();
          measure.value = key;
          render();
          persist();
          measure.focus();
        });
        return a;
      };
      if (measure.value === 'all') {
        const use = count(included, e => current(e) && surveys.has(e.doc.id));
        const rest = count(included, e => current(e) && !platforms.has(e.doc.id));
        host.append(h('p', {}, ['For ' + (annual - rest.annual) + ', the only year comparisons come from ',
          filtered('platforms', 'ChatGPT or GitHub'), '. ', filtered('without-platforms', 'Exclude both'),
          ' to see the other ' + rest.annual + '.']));
        host.append(h('p', {}, [use.annual + ' economies have a year comparison from ',
          filtered('use-surveys', 'surveys of AI use'), '.']));
      }
      if (measure.value === 'occupations' || occupation(measure.value)) {
        host.append(h('p', { class: 'geo-caption', text: 'Annual and quarterly ILO figures use different employment definitions. We count a year of change only within one series and survey. The shares describe occupations across industries.' }));
      }
      if (measure.value === 'platforms' || platforms.has(measure.value)) {
        host.append(h('p', { class: 'geo-caption' }, [
          'ChatGPT counts messages classified as work-related. GitHub counts developers by repository tag. ',
          'Neither measures population adoption. ', filtered('use-surveys', 'See surveys of AI use'), '.'
        ]));
      }
      if (measure.value === 'use-surveys') {
        const people = count(included, e => current(e) && surveys.get(e.doc.id) === 'individuals').annual;
        const firms = count(included, e => current(e) && surveys.get(e.doc.id) === 'businesses').annual;
        host.append(h('p', {}, ['Year comparisons cover ', filtered('individuals', people + ' economies for individuals'),
          ' and ', filtered('businesses', firms + ' for businesses'), '. ' + (people + firms - annual) + ' have both.']));
      }
      if (groups.has(measure.value)) {
        const scope = { 'use-surveys': 'These Eurostat and OECD surveys ask people or businesses about their own use.',
          individuals: 'People aged 16–74 reporting generative AI use in the prior three months.',
          businesses: 'Businesses with at least 10 people reporting AI use. The technologies and industries covered can vary.' };
        host.append(h('p', { class: 'geo-caption', text: scope[measure.value] +
          ' The surveys can overlap. Counts show where a comparison is possible, regardless of the direction of change.' }));
        host.append(h('p', { class: 'geo-caption' }, [h('a', { href: '#national', text: 'National studies' }),
          ' and the ', h('a', { href: '#firms', text: 'World Bank firm survey' }), ' stay outside these counts.']));
      }
      if (['all', 'without-platforms'].includes(measure.value) && only) {
        host.append(h('p', {}, ['For ' + only + ', the only year-to-year comparison uses ',
          h('a', { href: '#' + imf, text: 'IMF job postings' }), '.']));
      }
      if (measure.value === 'limited-imf') {
        host.append(h('p', { text: 'Only the IMF series is restricted to economies with more comprehensive Lightcast coverage in 2025.' }));
      }
      if (measure.value.startsWith('intl_')) {
        const e = rows[0].entries.find(inScope);
        host.append(h('p', { class: 'geo-caption' }, [
          h('a', { href: '#' + e.doc.id, text: e.doc.title }), ' · latest period begins ' + e.latest]));
      }
      if (outside.length) {
        const extra = outside.map(r => r.name).sort().join(', ');
        host.append(h('p', { class: 'geo-caption', text: 'The totals exclude other reporting places (' + extra + ').' }));
      }
      const regionRows = $('#coverage-regions');
      regionRows.replaceChildren();
      for (const [key, title] of Object.entries(areas)) {
        const stats = count(included.filter(r => r.region === key), eligible);
        if (stats.n) {
          regionRows.append(h('tr', { 'data-region': key }, [
            h('th', { scope: 'row', text: title }), bar(stats.value, stats.n), bar(stats.annual, stats.n)]));
        }
      }
      showPlace();
    }

    function persist() {
      const url = new URL(location.href);
      for (const [key, value] of [['coverage', measure.value !== 'all' && measure.value],
        ['cutoff', time.value !== 'local' && time.value], ['inspect', details.open && place.value]]) {
        if (value) { url.searchParams.set(key, value); } else { url.searchParams.delete(key); }
      }
      url.hash = details.open ? 'coverage-detail' : 'coverage';
      history.replaceState(null, '', url);
    }
    for (const control of [measure, time]) { control.addEventListener('change', () => { render(); persist(); }); }
    place.addEventListener('change', () => { showPlace(); persist(); });
    $('#country').addEventListener('change', event => {
      if (!details.open && event.target.value !== 'EU') { choose(place, event.target.value); showPlace(); }
    });
    // Do not change the URL on initial rendering or unrelated page navigation.
    details.querySelector('summary').addEventListener('click', () => { requestAnimationFrame(persist); });
    const download = $('#coverage-export');
    download.addEventListener('click', () => save(rows, frame));
    download.hidden = false;
    render();
    $('#coverage-panel').hidden = false;
  }
  window.FICoverage = { mount };
})();
