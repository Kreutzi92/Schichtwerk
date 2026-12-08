// ======================================================================
// 19-schaeden.js
// Schäden mit Fotos: Fotos werden im Handy verkleinert (IndexedDB) und hochgeladen, sobald online.
// Schaden erfassen, teilen.
// ======================================================================

// ----- Schäden mit Fotos -----
// Fotos: komprimiert im Handy (IndexedDB), Upload in den privaten Speicher, sobald online. Pfad: <user_id>/<foto-id>
const PDB = (() => {
  let p;
  const db = () =>
    p ||
    (p = new Promise((res, rej) => {
      const r = indexedDB.open('schichtwerk-fotos', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('f');
        r.result.createObjectStore('q');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  const tx = (st, mode, fn) =>
    db().then(
      d =>
        new Promise((res, rej) => {
          const t = d.transaction(st, mode),
            q = fn(t.objectStore(st));
          t.oncomplete = () => res(q && q.result);
          t.onerror = () => rej(t.error);
        })
    );
  return {
    get: k => tx('f', 'readonly', s => s.get(k)),
    put: (k, v) => tx('f', 'readwrite', s => s.put(v, k)),
    del: k => tx('f', 'readwrite', s => s.delete(k)),
    qAll: () => tx('q', 'readonly', s => s.getAllKeys()),
    qAdd: k => tx('q', 'readwrite', s => s.put(1, k)),
    qDel: k => tx('q', 'readwrite', s => s.delete(k))
  };
})();
const PURL = {};
async function photoUrl(pid) {
  if (PURL[pid]) return PURL[pid];
  let b = null;
  try {
    b = await PDB.get(pid);
  } catch (e) {}
  if (!b && cloudOn && me && online()) {
    const { data } = await sb.storage.from('fotos').download(me.id + '/' + pid);
    if (data) {
      b = data;
      PDB.put(pid, b).catch(() => {});
    }
  }
  return b ? (PURL[pid] = URL.createObjectURL(b)) : null;
}
async function photoAdd(file) {
  const cv = await loadImg(file, 1600),
    b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.74)),
    pid = 'p' + nid() + '.jpg';
  await PDB.put(pid, b);
  await PDB.qAdd(pid);
  return pid;
}
async function photoDel(pid) {
  try {
    await PDB.del(pid);
    await PDB.qDel(pid);
    await PDB.qAdd('x:' + pid);
  } catch (e) {}
  photoFlush();
}
let pfBusy = false;
async function photoFlush() {
  if (pfBusy || !cloudOn || !me || !online() || !navigator.onLine) return;
  pfBusy = true;
  try {
    for (const k of await PDB.qAll()) {
      if (k.startsWith('x:')) {
        const { error } = await sb.storage.from('fotos').remove([me.id + '/' + k.slice(2)]);
        if (!error) await PDB.qDel(k);
        continue;
      }
      const b = await PDB.get(k);
      if (!b) {
        await PDB.qDel(k);
        continue;
      }
      const { error } = await sb.storage
        .from('fotos')
        .upload(me.id + '/' + k, b, { contentType: 'image/jpeg', upsert: false });
      if (!error || /exist|duplicate/i.test(error.message || '') || error.statusCode === '409')
        await PDB.qDel(k);
      else console.warn(error);
    }
  } catch (e) {
    console.warn(e);
  } finally {
    pfBusy = false;
  }
}
function fillPhotos(root) {
  (root || document).querySelectorAll('img[data-pid]:not([src])').forEach(async im => {
    const u = await photoUrl(im.dataset.pid);
    if (u) im.src = u;
    else im.alt = 'Foto wird geladen, sobald du online bist';
  });
}
const DPARTS = [
  'Ketten / Laufwerk',
  'Reifen',
  'Hydraulik / Schläuche',
  'Motor',
  'Ausleger / Stiel',
  'Anbaugerät / Greifer',
  'Kabine / Scheiben',
  'Elektrik / Licht',
  'Sonstiges'
];
const DSEV = [
  ['leicht', 'leicht – weiterarbeiten möglich'],
  ['mittel', 'mittel – bald reparieren'],
  ['steht', 'Stillstand – Gerät steht']
];
const DST = { offen: 'offen', gemeldet: 'gemeldet', erledigt: 'erledigt' };
const dmgs = mid =>
  all('dmg')
    .filter(d => !mid || d.m === mid)
    .sort((a, b) => (b.date + (b.ts || '')).localeCompare(a.date + (a.ts || '')));
const dmgOpen = mid => dmgs(mid).filter(d => d.st === 'offen');
const sevTxt = s => (DSEV.find(x => x[0] === s) || ['', ''])[1].split(' – ')[0] || '';
function dmgForm(id, mid) {
  const o = id ? S.get(id) : null,
    M = machines(),
    m0 = o ? o.m : mid || (curM() || {}).id,
    td = dstr(new Date());
  if (!M.length) return machForm();
  let ph = [...((o && o.photos) || [])];
  const added = [];
  openSheet(
    `<h2>${o ? 'Schaden bearbeiten' : 'Schaden erfassen'}</h2><form class="f">
  <div class="g2"><label>Gerät<select name="m">${M.map(m => `<option value="${esc(m.id)}"${m.id === m0 ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label><label>Datum<input type="date" name="date" value="${o ? o.date : td}" required></label></div>
  <div class="g2"><label>Bauteil<select name="part">${DPARTS.map(p => `<option${o && o.part === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label><label>Bst.<input name="bst" inputmode="decimal" value="${inV(o ? o.bst : bstOf(m0))}"></label></div>
  <label>Wie schlimm?<select name="sev">${DSEV.map(([k, l]) => `<option value="${k}"${(o ? o.sev : 'leicht') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>Was ist passiert?<textarea name="note" required placeholder="z. B. Hydraulikschlauch am Stiel undicht, tropft">${esc(o ? o.note : '')}</textarea></label>
  <h3>Fotos</h3><div class="phg" id="dPh"></div>
  <label class="btn ghost" style="text-align:center;cursor:pointer">📷 Foto aufnehmen oder auswählen<input type="file" accept="image/*" multiple id="dPhIn" hidden></label>
  <div class="note" id="dMsg"></div>${btns(o ? 'Speichern' : 'Schaden speichern')}</form>`,
    d => {
      const e = {
        ...(o || {}),
        id: o ? o.id : 'dm-' + nid(),
        kind: 'dmg',
        m: d.m,
        date: d.date,
        part: d.part,
        sev: d.sev,
        note: (d.note || '').trim(),
        bst: num(d.bst),
        photos: ph,
        st: o ? o.st : 'offen',
        ts: Date.now()
      };
      ((o && o.photos) || []).filter(p => !ph.includes(p)).forEach(photoDel);
      put(e);
      photoFlush();
      setTimeout(() => dmgDetail(e.id), 0);
      toast(o ? 'Gespeichert' : 'Schaden gespeichert – jetzt melden');
    }
  );
  const box = $('#dPh'),
    draw = () => {
      box.innerHTML =
        ph
          .map(
            (p, i) =>
              `<div class="ph"><img data-pid="${esc(p)}" alt="Foto ${i + 1}"><button type="button" class="phx" data-rm="${i}" aria-label="Foto entfernen">✕</button></div>`
          )
          .join('') ||
        '<div class="note" style="grid-column:1/-1;margin:0">Noch kein Foto – am besten Übersicht und Nahaufnahme.</div>';
      fillPhotos(box);
    };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    const p = ph.splice(+b.dataset.rm, 1)[0];
    if (added.includes(p)) photoDel(p);
    draw();
  });
  $('#dPhIn').addEventListener('change', async e => {
    const fs = [...e.target.files];
    e.target.value = '';
    const msg = $('#dMsg');
    msg.textContent = `${fs.length} Foto(s) werden verkleinert …`;
    for (const f of fs) {
      try {
        const p = await photoAdd(f);
        ph.push(p);
        added.push(p);
      } catch (x) {
        msg.textContent = 'Foto konnte nicht gelesen werden.';
      }
    }
    msg.textContent = '';
    draw();
  });
  draw();
}
function dmgShareText(d) {
  const m = S.get(d.m) || {};
  return [
    `Schaden: ${m.name || ''}${m.model ? ' (' + m.model + ')' : ''}`,
    `Datum: ${pdate(d.date).toLocaleDateString('de-DE')}`,
    d.bst != null ? `Bst.: ${f1(d.bst)}` : '',
    `Bauteil: ${d.part}`,
    `Schwere: ${sevTxt(d.sev)}`,
    '',
    d.note,
    '',
    `Gemeldet von: ${(day(d.date, d.m) || {}).drv || drv || zc().name || ''}`
  ]
    .filter((x, i, a) => x !== '' || a[i - 1] !== '')
    .join('\n')
    .trim();
}
async function dmgShare(d) {
  const files = [];
  for (const p of d.photos || []) {
    try {
      let b = await PDB.get(p);
      if (!b && cloudOn && me) {
        const r = await sb.storage.from('fotos').download(me.id + '/' + p);
        b = r.data;
      }
      if (b) files.push(new File([b], p, { type: 'image/jpeg' }));
    } catch (e) {}
  }
  const data = { title: 'Schaden ' + mName(d.m), text: dmgShareText(d) };
  try {
    if (files.length && navigator.canShare && navigator.canShare({ files }))
      await navigator.share({ ...data, files });
    else if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(data.text);
      toast('Text kopiert – Fotos bitte einzeln anhängen');
    }
    if (d.st === 'offen') {
      put({ ...d, st: 'gemeldet', repAt: Date.now() });
      toast('Als gemeldet markiert', () => put(d));
    }
    dmgDetail(d.id);
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Teilen nicht möglich');
  }
}
