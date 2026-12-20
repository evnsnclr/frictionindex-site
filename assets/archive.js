/* Read the small, single-root ZIPs emitted by GitHub. Never extract paths or
   execute archived code. Authenticate the complete file set before using JSON. */
(function () {
  'use strict';
  const MiB = 1024 * 1024;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const encoder = new TextEncoder();
  const check = ok => { if (!ok) { throw new Error('Invalid site archive'); } };

  function directory(bytes) {
    const view = new DataView(bytes.buffer);
    const word = i => view.getUint16(i, true), number = i => view.getUint32(i, true);
    let end = bytes.length - 22;
    const limit = Math.max(0, end - 65535);
    while (end >= limit && (number(end) !== 0x06054b50 || end + 22 + word(end + 20) !== bytes.length)) { end--; }
    check(end >= limit && !number(end + 4));
    const count = word(end + 10), start = number(end + 16);
    check(count && count <= 10000 && count === word(end + 8) && start + number(end + 12) === end);
    let cursor = start, parent, total = 0, head = 0;
    const entries = new Map();
    for (let i = 0; i < count; i++) {
      check(number(cursor) === 0x02014b50);
      const flags = word(cursor + 8), method = word(cursor + 10), size = number(cursor + 20);
      const length = number(cursor + 24), nameSize = word(cursor + 28), local = number(cursor + 42);
      // Stored or raw DEFLATE only. No encrypted, linked, split or ZIP64 inputs.
      check(!(flags & ~0x806) && (method === 0 || method === 8) && word(cursor + 34) === 0 &&
        number(cursor + 38) >>> 28 !== 10 && length <= 25 * MiB && (total += length) <= 128 * MiB);
      const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize));
      check(nameSize <= 512 && /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_./-]*$/.test(name) &&
        !name.includes('//') && !name.split('/').some(p => p === '.' || p === '..'));
      const root = name.slice(0, name.indexOf('/') + 1);
      if (!parent) { parent = root; }
      check(parent === root && local === head && number(local) === 0x04034b50 &&
        word(local + 6) === flags && word(local + 8) === method && number(local + 18) === size &&
        number(local + 22) === length && word(local + 26) === nameSize &&
        decoder.decode(bytes.subarray(local + 30, local + 30 + nameSize)) === name);
      const offset = local + 30 + nameSize + word(local + 28);
      head = offset + size;
      check(head <= start);
      cursor += 46 + nameSize + word(cursor + 30) + word(cursor + 32);
      if (name.endsWith('/')) { check(!size && !length); continue; }
      const path = name.slice(parent.length);
      check(!entries.has(path));
      entries.set(path, { method, length, bytes: bytes.subarray(offset, head) });
    }
    check(cursor === end && head === start && entries.has('data/manifest.json'));
    return entries;
  }

  async function inflate(entry) {
    const { bytes, method, length } = entry;
    if (!method) { check(bytes.length === length); return bytes; }
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const result = new Uint8Array(length);
    let offset = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) { break; }
        check(offset + value.length <= length);
        result.set(value, offset);
        offset += value.length;
      }
    } finally { await reader.cancel(); }
    check(offset === length);
    return result;
  }

  async function verify(file, row, cancelled) {
    check(file.size > 0 && file.size <= 64 * MiB);
    const entries = directory(new Uint8Array(await file.arrayBuffer()));
    const hasList = entries.has('SHA256SUMS');
    check(hasList === !!row.checksums);
    const hashes = new Map();
    // Limit uncompressed memory and stop on selection changes.
    for (const [key, entry] of entries) {
      check(!cancelled());
      hashes.set(key, await FI.sha256(await inflate(entry)));
    }
    check(hashes.get('data/manifest.json') === row.manifest);
    const lines = Array.from(entries.keys()).filter(k => k !== 'SHA256SUMS').sort().map(k => hashes.get(k) + '  ' + k);
    if (hasList) {
      check(hashes.get('SHA256SUMS') === row.checksums);
      const list = decoder.decode(await inflate(entries.get('SHA256SUMS'))).trimEnd().split('\n').sort();
      check(lines.length === list.length && lines.sort().every((line, i) => line === list[i]));
    } else {
      check(await FI.sha256(encoder.encode(lines.join('\n') + '\n')) === row.inventory);
    }
    const read = async path => JSON.parse(decoder.decode(await inflate(entries.get(path))));
    const manifest = await read('data/manifest.json');
    check(manifest.files.every(f => hashes.get(f.path) === f.sha256 && entries.get(f.path).length === f.bytes));
    return { read, manifest, total: entries.size };
  }

  const { h, $ } = FI;
  const csv = (name, rows) => FI.download(name + '.csv',
    rows.map(row => row.map(FI.csvCell).join(',')).join('\r\n') + '\r\n', 'text/csv');
  const link = (href, text) => h('a', { href, text });
  const map = files => new Map(files.map(f => [f.path, f]));
  const union = (a, b) => Array.from(new Set([...a.keys(), ...b.keys()])).sort();

  function changes(old, now) {
    const periods = doc => {
      const points = new Map();
      for (const p of doc.points) {
        check(typeof p.t === 'string' && !points.has(p.t) && (p.v == null || Number.isFinite(p.v)));
        points.set(p.t, p);
      }
      return points;
    };
    const a = periods(old), b = periods(now), out = [];
    for (const date of union(a, b).reverse()) {
      const x = a.get(date), y = b.get(date);
      const change = !x ? 'Added' : !y ? 'Removed' : x.v !== y.v ? 'Revised' :
        !!x.partial !== !!y.partial ? 'Period status' : '';
      if (change) { out.push({ date, x, y, change }); }
    }
    return out;
  }

  function table(panel, before, after, file, row, current) {
    const delta = changes(before, after);
    panel.replaceChildren(h('h3', { text: after.title }));
    const revisions = delta.filter(r => r.change === 'Revised').length;
    const both = before.points.length - delta.filter(r => r.change === 'Removed').length;
    const summary = delta.length === 0 ? '0 periods changed. All ' + both + ' main values and partial flags match.' :
      revisions + ' of ' + both + ' shared periods have different main values. ' +
      (delta.length > revisions ? (delta.length - revisions) + ' other periods were added, removed or changed status. ' : '') +
      (delta.length > 10 ? 'Showing the latest ten changes.' : '');
    panel.append(h('p', {}, [h('strong', { text: summary }), ' Other fields can change separately.']));
    const definitions = doc => ({
      Description: doc.subtitle, Population: doc.population, Base: doc.denominator, Frequency: doc.cadence,
      Measure: doc.measure_kind, Unit: doc.unit || (doc.format && (doc.format.suffix || doc.format.kind)),
      'Series breaks': (doc.breaks || []).map(b => b.t).join(', ')
    });
    const earlier = definitions(before), now = definitions(after);
    const different = Object.keys(earlier).filter(k => earlier[k] !== now[k]);
    if (before.title !== after.title) { panel.append(h('p', { class: 'small', text: 'Previously titled “' + before.title + '”' })); }
    if (different.length) {
      panel.append(h('details', { class: 'evidence-fold', open: true }, [
        h('summary', { text: 'Check comparability before using these values' }),
        ...different.map(k => h('p', {}, [h('strong', { text: k + ' · ' }),
          'Earlier · ' + (earlier[k] || 'Unspecified'), h('br'), 'This edition · ' + (now[k] || 'Unspecified')]))
      ]));
    }
    const value = p => !p ? 'Absent' : (p.v == null ? 'Missing' : String(p.v)) + (p.partial ? ' (partial)' : '');
    const state = p => !p ? 'absent' : p.partial ? 'partial' : 'present';
    const links = h('p', { class: 'evidence-links' }, [
      link('https://raw.githubusercontent.com/evnsnclr/frictionindex-site/' + row.ref + '/' + file.path, 'Earlier data'),
      link(file.path, 'Current data'), link('series.html?id=' + encodeURIComponent(file.id), 'Current chart')]);
    if (delta.length) {
      const body = h('tbody');
      for (const r of delta.slice(0, 10)) {
        body.append(h('tr', {}, [h('th', { scope: 'row', text: r.date }),
          ...[value(r.x), value(r.y), r.change].map(text => h('td', { text }))]));
      }
      panel.append(h('table', { class: 'archive-table' }, [
        h('caption', { text: 'Published values in original units' }),
        h('thead', {}, [h('tr', {}, ['Period', 'Earlier', 'This edition', 'Change'].map(text => h('th', { scope: 'col', text })))]), body]));
      const button = h('button', { class: 'btn', type: 'button', text: 'Changed periods CSV' });
      button.addEventListener('click', () => csv('friction-' + file.id + '-' + row.ref.slice(0, 8),
        [['dataset', 'period', 'change', 'earlier_value', 'earlier_status', 'current_value', 'current_status',
          'earlier_ref', 'earlier_sha256', 'current_ref', 'current_sha256'],
        ...delta.map(r => [file.id, r.date, r.change, r.x && r.x.v, state(r.x), r.y && r.y.v, state(r.y),
          row.ref, file.was.sha256, current.ref, file.sha256])]));
      links.prepend(button);
    }
    panel.append(links);
  }

  function controls(current, manifest) {
    const input = $('#past-input'), note = $('#archive-status'), box = $('#archive-results');
    const picker = $('#archive-series'), show = $('#archive-show'), panel = $('#archive-comparison');
    const results = $('#archive-values'), exportFiles = $('#archive-files');
    const right = map(manifest.files), initial = note.textContent;
    let version = 0, comparison = 0, selected;
    const clear = () => {
      version++;
      comparison++;
      panel.replaceChildren();
      picker.replaceChildren();
      box.hidden = results.hidden = true;
      note.textContent = initial;
      delete note.dataset.match;
      exportFiles.onclick = show.onclick = null;
    };
    picker.addEventListener('change', () => { comparison++; panel.replaceChildren(); });
    input.addEventListener('change', async () => {
      clear();
      const zip = input.files[0], stamp = version, row = selected;
      if (!zip) { return; }
      note.textContent = 'Checking the archive on this device…';
      try {
        const { read, manifest: previous, total } = await verify(zip, row, () => version !== stamp);
        const left = map(previous.files), counts = { Added: 0, Removed: 0, Changed: 0, Unchanged: 0 };
        const rows = [['path', 'change', 'earlier_ref', 'earlier_sha256', 'current_ref', 'current_sha256']];
        const candidates = [];
        for (const path of union(left, right)) {
          const a = left.get(path), b = right.get(path);
          const key = !a ? 'Added' : !b ? 'Removed' : a.sha256 === b.sha256 ? 'Unchanged' : 'Changed';
          counts[key]++;
          rows.push([path, key, row.ref, a && a.sha256, current.ref, b && b.sha256]);
          if (key === 'Changed' && a.id === b.id && a.kind === 'series' && b.kind === 'series') {
            const doc = await read(path);
            if (stamp !== version) { return; }
            if (doc.id === b.id && Array.isArray(doc.points)) { candidates.push({ ...b, was: a, doc }); }
          }
        }
        if (stamp !== version) { return; }
        note.textContent = 'Verified all ' + total + ' files in the ZIP against build ' + row.ref.slice(0, 8) + '.';
        note.dataset.match = 'true';
        $('#archive-counts').textContent = 'Since this build, ' + counts.Added + ' data files were added, ' +
          counts.Removed + ' removed, ' + counts.Changed + ' changed and ' + counts.Unchanged + ' stayed the same.';
        exportFiles.onclick = () => csv('friction-files-' + row.ref.slice(0, 8), rows);
        box.hidden = false;
        if (!candidates.length) { return; }
        const path = $('#edition-file').value;
        const preferred = candidates.some(f => f.path === path) ? path : 'data/series/exp_state_business_names_ai.json';
        candidates.sort((a, b) => a.doc.title.localeCompare(b.doc.title, 'en'));
        for (const c of candidates) { picker.add(h('option', { value: c.id, text: c.doc.title, selected: c.path === preferred })); }
        results.hidden = false;
        show.onclick = async () => {
          const file = candidates[picker.selectedIndex], generation = ++comparison;
          panel.textContent = 'Checking this edition…';
          try {
            const response = await fetch(file.path, { cache: 'no-cache', credentials: 'omit' });
            const bytes = await response.arrayBuffer();
            check(response.ok && await FI.sha256(bytes) === file.sha256);
            const doc = JSON.parse(decoder.decode(bytes));
            check(doc.id === file.id);
            if (generation === comparison) { table(panel, file.doc, doc, file, row, current); }
          } catch (error) {
            if (generation === comparison) { panel.textContent = 'Could not verify both series. Reload before comparing.'; }
          }
        };
      } catch (error) {
        if (stamp !== version) { return; }
        note.dataset.match = 'false';
        note.textContent = 'Could not verify this ZIP. Check the selected build or use the offline Python check below.';
      }
    });
    return row => {
      selected = row;
      input.value = '';
      clear();
      try { new DecompressionStream('deflate-raw'); }
      catch (error) {
        input.disabled = true;
        note.textContent = 'This browser cannot read compressed ZIPs. Use the offline Python check below.';
      }
    };
  }
  window.FIArchive = { verify, controls };
})();
