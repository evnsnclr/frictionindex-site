/* Published history is static. File verification runs entirely on the reader's device. */
(function () {
  'use strict';
  const { $, h } = FI;
  const repo = 'https://github.com/evnsnclr/frictionindex-site';
  const raw = 'https://raw.githubusercontent.com/evnsnclr/frictionindex-site/';
  const oid = /^[a-f0-9]{40}$/;
  const sha = /^[a-f0-9]{64}$/;
  const tag = /^edition-[a-f0-9]{40}$/;
  const link = (href, text) => h('a', { href, text });
  const code = text => h('code', { class: 'evidence-hash', text });
  const date = stamp => stamp.replace('T', ' ').replace('Z', ' UTC');
  let token = 0;
  const choice = $('#edition-file'), input = $('#edition-input'), result = $('#edition-result');
  const placeholder = result.textContent;
  const capable = window.crypto && window.crypto.subtle;
  const digest = FI.sha256;
  function history(ed, manifest) {
    const select = $('#edition-date');
    if (!ed.previous.length) { return; }
    const reset = FIArchive.controls(ed.current, manifest);
    const wanted = new URLSearchParams(location.search).get('build');
    for (const row of ed.previous) {
      if (!oid.test(row.ref) || !sha.test(row.manifest) || !sha.test(row.checksums || row.inventory)) {
        throw new Error('Invalid archive reference');
      }
      select.add(h('option', { value: row.ref, selected: row.ref === wanted, text: date(row.published) + ' · ' + row.ref.slice(0, 8) }));
    }
    const show = () => {
      if (select.selectedIndex < 0) { return; }
      const previous = ed.previous[select.selectedIndex], ref = previous.ref;
      reset(previous);
      const links = $('#past-links');
      links.replaceChildren(
        link(repo + '/archive/' + ref + '.zip', 'Download ZIP'),
        link(raw + ref + '/data/manifest.json', 'File manifest'),
        link(repo + '/tree/' + ref, 'Browse'));
      if (previous.workflow) { links.append(link(repo + '/actions/runs/' + previous.workflow, 'Publication record')); }
      if (ed.current.ref && !previous.recovered) {
        links.append(link(repo + '/compare/' + ref + '...' + ed.current.ref, 'Git changes'));
      }
      links.append(link('editions.html?build=' + ref + '#edition-history', 'Link to build'));
      $('#past-note').textContent = previous.manifest === ed.current.manifest ?
        'Both editions list the same data files and hashes. The pages or charts may differ.' :
        'The file manifests differ. Changes can include dates or source notes as well as measurements.';
      const receipt = $('#past-digest');
      receipt.replaceChildren('File manifest · SHA-256', code(previous.manifest));
      if (previous.checksums) { receipt.append('Checksum list · SHA-256', code(previous.checksums)); }
      else { receipt.append('Inventory calculated during recovery · SHA-256', code(previous.inventory)); }
    };
    select.addEventListener('change', () => {
      $('#past-unavailable').hidden = true;
      show();
      const url = new URL(location.href);
      url.searchParams.set('build', select.value);
      window.history.replaceState(null, '', url);
    });
    if (wanted !== null && !ed.previous.some(row => row.ref === wanted)) {
      $('#past-unavailable').hidden = false;
      select.selectedIndex = -1;
      $('#past-input').disabled = true;
      select.addEventListener('change', () => { $('#past-input').disabled = false; }, { once: true, capture: true });
    } else { show(); }
    $('#edition-history').hidden = false;
  }
  function inspect(rows, ref) {
    const initial = new URLSearchParams(location.search).get('file');
    for (const file of rows) {
      if (!sha.test(file.sha256) || !/^data\/[a-zA-Z0-9_./-]+$/.test(file.path) || !FI.relPath(file.path)) {
        throw new Error('Invalid manifest entry');
      }
      choice.add(h('option', { value: file.path, text: file.path, selected: initial === file.path }));
    }
    const update = () => {
      const file = rows[choice.selectedIndex];
      token++;
      input.value = '';
      result.textContent = capable ? placeholder : 'This browser needs a secure connection to check a file. Use the terminal steps instead.';
      input.disabled = !capable;
      delete result.dataset.match;
      $('#file-digest').replaceChildren('SHA-256', code(file.sha256));
      const links = $('#file-links');
      links.replaceChildren(link(file.path, 'Open original'));
      if (ref) { links.append(link(raw + ref + '/' + file.path, 'Permanent file link')); }
      if (file.id) { links.append(link('series.html?id=' + encodeURIComponent(file.id), 'View chart')); }
    };
    choice.addEventListener('change', () => {
      update();
      const url = new URL(location.href);
      url.searchParams.set('file', choice.value);
      window.history.replaceState(null, '', url);
    });
    input.addEventListener('change', async () => {
      const file = input.files[0], expected = rows[choice.selectedIndex], current = ++token;
      delete result.dataset.match;
      if (!file) { result.textContent = placeholder; return; }
      result.textContent = 'Checking…';
      try {
        if (file.size > 25 * 1024 * 1024) { result.textContent = 'Too large to be one of these files.'; return; }
        const actual = await digest(await file.arrayBuffer());
        if (current !== token) { return; }
        const match = actual === expected.sha256;
        result.dataset.match = String(match);
        result.textContent = match ? 'Exact match. The file is byte-for-byte identical.' :
          'Different file. Check the edition and choose the original file, before any reformatting.';
      } catch (e) { if (current === token) { result.textContent = 'Unable to read this file. Try the terminal steps.'; } }
    });
    update();
  }
  async function start() {
    const meta = $('meta[name="fi-manifest"]');
    if (!meta) { FI.fail('This source preview has no edition. See the published site for downloads.'); return; }
    const [index, response] = await Promise.all([fetch('editions.json', { cache: 'no-cache', credentials: 'omit' }),
      fetch('data/manifest.json', { cache: 'no-cache', credentials: 'omit' })]);
    const indexBytes = await index.arrayBuffer();
    if (!index.ok || !capable || await digest(indexBytes) !== $('meta[name="fi-editions"]').content) { throw new Error(); }
    const ed = JSON.parse(new TextDecoder().decode(indexBytes));
    if (!response.ok || !ed || ed.schema !== 1 || !ed.current || !Array.isArray(ed.previous)) { throw new Error(); }
    const bytes = await response.arrayBuffer();
    const manifest = JSON.parse(new TextDecoder().decode(bytes));
    const info = ed.current, ref = info.ref;
    if (info.manifest !== meta.content || (capable && await digest(bytes) !== info.manifest)
      || ref !== FI.editionRef() || (ref && !tag.test(ref)) || info.files !== manifest.files.length) { throw new Error(); }
    $('#edition-summary').textContent = info.generated + ' · ' + info.files + ' data files · ' +
      (ref ? 'build ' + ref.slice(8, 20) : 'local build');
    const links = $('#edition-links');
    if (ref) {
      links.append(link(repo + '/archive/refs/tags/' + ref + '.zip', 'Download full site ZIP'),
        link(repo + '/tree/' + ref, 'Browse edition'));
    }
    links.append(link('SHA256SUMS', 'Checksums'), link('editions.json', 'Edition index'));
    history(ed, manifest);
    inspect([{ path: 'data/manifest.json', sha256: info.manifest }, ...manifest.files], ref);
    $('#edition-tools').hidden = false;
  }
  start().catch(() => FI.fail('The page and file list could not be verified together. Reload before citing this edition.'))
    .finally(() => document.documentElement.classList.add('fi-ready'));
})();
