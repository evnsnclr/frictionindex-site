/* No account lookups, posting or preselected conclusions. Public reports are checked at publication. */
(function () {
  'use strict';
  const { $, h } = FI;
  const issues = 'https://github.com/evnsnclr/frictionindex-site/issues/';
  const archive = 'https://raw.githubusercontent.com/evnsnclr/frictionindex-site/';
  const status = { open: 'Awaiting review', changed: 'Changed since review', disputed: 'Disputed',
    unclear: 'Inconclusive', confirmed: 'Confirmed' };
  const verdict = { agrees: 'Agrees', differs: 'Differs', unclear: 'Unclear' };
  const link = (href, text) => h('a', { href, text });
  const taskURL = task => 'review.html?task=' + encodeURIComponent(task.id) + '#review-task';
  const fileURL = task => (FI.editionRef() ? archive + FI.editionRef() + '/' : '') + task.file;
  const code = text => h('code', { class: 'evidence-hash', text });
  const panel = $('#review-task'), list = $('#review-list'), filter = $('#review-filter'), chooser = $('#review-choice');
  const overview = $('#review-overview');
  function report(task, queue, finding) {
    const body = ['task=' + task.id, 'file_sha256=' + task.file_sha256,
      'task_sha256=' + task.task_sha256, 'finding=' + finding, '',
      'https://frictionindex.org/' + taskURL(task)];
    if (FI.editionRef()) { body.push(fileURL(task)); }
    return [...body, '', ...queue.fields.map(key => key + ' — '), '', ...queue.declarations.map(text => '- [ ] ' + text)];
  }
  function worksheet(task, queue) {
    const button = h('button', { type: 'button', id: 'review-worksheet', class: 'btn', text: 'Download blank worksheet' });
    button.addEventListener('click', () => {
      const lines = ['# ' + task.title, '', task.place + ' · ' + task.language, '',
        'Record your own result and its limits before comparing with the site. Keep a copy of your notes.', '',
        '## Original sources', '', ...Object.entries(task.sources).map(([label, url]) => '- [' + label + '](' + url + ')'),
        '', '## What to check', '', ...task.steps.map((text, i) => (i + 1) + '. ' + text),
        '', 'Source edition, retrieval date and table or page', '', '', 'Calculation and result', '', '',
        'Uncertainty, missing evidence and possible conflicts', '', '',
        '## After your own check', '',
        'Compare both SHA-256 values below with the question on the site. If either changed, identify the older version in your notes.',
        'Enter agrees, differs or unclear after finding=. Complete all three prompts and tick only declarations you can make.',
        'Sharing is optional. GitHub issues are public. Omit personal records, credentials and restricted source files.',
        '', '## Report', '', ...report(task, queue, ''), ''];
      FI.download('friction-review-' + task.id + '-' + task.task_sha256.slice(0, 12) + '.md',
        lines.join('\n'), 'text/markdown;charset=utf-8');
    });
    return button;
  }
  function draft(task, queue) {
    const choose = h('select', { id: 'review-finding' }, [h('option', { value: '', text: 'Select your finding' })]);
    for (const [value, text] of Object.entries(verdict)) { choose.add(h('option', { value, text })); }
    const next = h('a', { id: 'review-draft', hidden: true, text: 'Open draft on GitHub', rel: 'noreferrer' });
    choose.addEventListener('change', () => {
      next.hidden = !choose.value;
      next.removeAttribute('href');
      if (!choose.value) { return; }
      next.href = issues + 'new?' + new URLSearchParams({
        title: 'Independent review · ' + task.place + ' · ' + task.id, body: report(task, queue, choose.value).join('\n')
      });
    });
    return h('div', { class: 'review-draft' }, [
      h('h3', { text: 'Share your findings' }),
      h('p', { text: 'In the draft, add your sources, method, result and limitations after the three prompts. Tick only declarations you can make.' }),
      h('p', {}, ['GitHub sign-in is required. Nothing is sent until you submit the public issue. ',
        link('about.html#contribute', 'Report a correction separately'), '.']),
      h('div', { class: 'evidence-choices' }, [h('label', { for: 'review-finding' }, ['Your result', choose]), next])
    ]);
  }
  function evidence(task) {
    const rows = h('ul');
    for (const r of task.reports) {
      const current = r.task_sha256 === task.task_sha256 && r.file_sha256 === task.file_sha256;
      const url = issues + r.issue;
      rows.append(h('li', {}, [verdict[r.finding] + (current ? '' : ' · earlier version') + ' · ',
        link(url, '@' + r.reviewer), ' · ' + r.date + ' · ', link(url + '#issuecomment-' + r.comment, 'Decision')]));
    }
    return rows;
  }
  function render(task, queue) {
    panel.replaceChildren();
    if (!task) {
      panel.append(h('h2', { id: 'task-name', text: 'No questions with this status' }),
        link('review.html', 'See all questions'));
      return;
    }
    const values = h('dl', { id: 'review-answer' });
    for (const [label, value] of Object.entries(task.answer)) {
      values.append(h('dt', { text: label }), h('dd', { text: String(value) }));
    }
    const sources = Object.entries(task.sources).map(([text, url]) => h('li', {}, [FI.extLink(url, text)]));
    if (task.id === 'brazil-use') {
      values.append(h('dt', { text: 'Urban minus rural (points)' }),
        h('dd', { text: (task.answer['Urban percent'] - task.answer['Rural percent']).toFixed(4) }));
    }
    const details = h('details', { class: 'evidence-fold' }, [
      h('summary', { text: 'Compare with the published result' }), values,
      h('p', { class: 'evidence-links' }, [link(fileURL(task), 'Published file'),
        link('editions.html?file=' + encodeURIComponent(task.file), 'Check a copy'),
        link(task.model ? 'timeline.html?model=' + encodeURIComponent(task.model) :
          'series.html?id=' + encodeURIComponent(task.dataset), 'View on site')]),
      'File SHA-256', code(task.file_sha256), 'Question SHA-256', code(task.task_sha256)]);
    panel.append(h('p', { class: 'review-place', text: task.place + ' · ' + task.language + ' · ' + status[task.status] }),
      h('h2', { id: 'task-name', text: task.title }),
      h('h3', { text: 'Original sources' }), h('ul', {}, sources),
      h('h3', { text: 'What to check' }), h('ol', {}, task.steps.map(text => h('li', { text }))),
      h('p', { class: 'evidence-links' }, [worksheet(task, queue)]),
      details, draft(task, queue),
      h('p', { class: 'evidence-links' }, [link(taskURL(task), 'Link to this question'), link('#independence', 'Review policy')]));
    if (task.reports.length) { panel.append(h('h3', { text: 'Reports and decisions' }), evidence(task)); }
  }
  function mount(queue) {
    const tasks = queue.tasks;
    const count = who => tasks.filter(t => t.status === who).length;
    const summary = [count('confirmed') + ' of ' + tasks.length + ' checks confirmed by independent reviewers'];
    for (const s of ['disputed', 'unclear', 'changed']) {
      if (count(s)) { summary.push(count(s) + ' ' + status[s].toLowerCase()); }
    }
    overview.append(h('strong', { text: summary.join(' · ') }));
    const notice = h('p');
    overview.append(notice);
    function show(id, file, navigate) {
      const rows = tasks.filter(t => !filter.value || t.status === filter.value);
      const match = rows.find(t => id ? t.id === id : t.file === file);
      const current = match || rows[0];
      notice.replaceChildren();
      if ((id || file) && !match) {
        notice.append('There is no matching question in this edition. ', link('about.html#contribute', 'Report an issue'),
          ' or choose another check.');
      }
      list.replaceChildren();
      chooser.replaceChildren();
      chooser.disabled = !rows.length;
      for (const row of rows) {
        const a = h('a', { href: taskURL(row), 'aria-current': current === row ? 'true' : null },
          [h('strong', { text: row.place }), h('span', { text: row.title }),
            h('span', { class: 'small', text: row.language + ' · ' + status[row.status] })]);
        a.addEventListener('click', e => {
          if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
          e.preventDefault();
          show(row.id, null, true);
        });
        list.append(a);
        chooser.add(h('option', { value: row.id, text: row.place + ' · ' + row.title, selected: row === current }));
      }
      render(current, queue);
      if (navigate) {
        const url = new URL(current ? taskURL(current) : 'review.html', location.href);
        if (filter.value) { url.searchParams.set('status', filter.value); }
        history.pushState(null, '', url);
        if (current) {
          panel.focus({ preventScroll: true });
          if (panel.getBoundingClientRect().top < 0 || matchMedia('(max-width: 760px)').matches) {
            panel.scrollIntoView({ block: 'start' });
          }
        }
      }
    }
    const fromLink = () => {
      const q = new URLSearchParams(location.search);
      filter.value = Object.hasOwn(status, q.get('status')) ? q.get('status') : '';
      show(q.get('task'), q.get('file'), false);
    };
    filter.addEventListener('change', () => show(null, null, true));
    chooser.addEventListener('change', () => show(chooser.value, null, true));
    window.addEventListener('popstate', fromLink);
    $('#review-grid').hidden = false;
    fromLink();
    if (location.hash === '#review-task') { requestAnimationFrame(() => panel.scrollIntoView()); }
  }
  async function start() {
    const meta = $('meta[name="fi-review"]');
    if (!meta) { FI.fail('This preview has no review register. Open the published edition to see the checks.'); return; }
    const response = await fetch('review-queue.json', { cache: 'no-cache', credentials: 'omit' });
    if (!response.ok) { throw new Error(); }
    const bytes = await response.arrayBuffer();
    if (await FI.sha256(bytes) !== meta.content) { throw new Error(); }
    const queue = JSON.parse(new TextDecoder().decode(bytes));
    if (queue.version !== 1 || queue.manifest !== $('meta[name="fi-manifest"]').content) { throw new Error(); }
    mount(queue);
  }
  start().catch(() => FI.fail('The review register could not be verified. Open the secure site and reload before using a result.'))
    .finally(() => document.documentElement.classList.add('fi-ready'));
})();
