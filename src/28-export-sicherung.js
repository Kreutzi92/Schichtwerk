// ======================================================================
// 28-export-sicherung.js
// Export als CSV und Sicherung (JSON) speichern/laden.
// ======================================================================

// ----- Export -----
function csv() {
  const qq = v => `"${String(v ?? '').replace(/"/g, '""')}"`,
    fx = n => (n == null ? '' : String(n).replace('.', ','));
  const rows = [
    [
      'Gerät',
      'Typ',
      'Datum',
      'Zeit',
      'Ende',
      'Pause min',
      'Stunden',
      'Bst. Beginn',
      'Bst. Ende/Stand',
      'HVO l',
      'AdBlue l',
      'Motoröl l',
      'Hydrauliköl l',
      'Abfahrtskontrolle',
      'Wöchentlich',
      'Aufgabe/Vermerk'
    ]
  ];
  for (const D of all('day'))
    rows.push([
      mName(mOf(D)),
      'Tagesbericht',
      D.date,
      '',
      '',
      '',
      '',
      fx(D.bst),
      '',
      '',
      '',
      fx(D.motoroel),
      fx(D.hydoel),
      `${chkN(S.get(mOf(D)), D)}/${CHK(S.get(mOf(D))).length}`,
      WEEKLY.filter(([k]) => D.wk && D.wk[k])
        .map(x => x[1])
        .join(', '),
      (D.note || '') + (D.dmgFlag ? (D.rep ? ' [Schaden, gemeldet]' : ' [Schaden, NICHT gemeldet]') : '')
    ]);
  for (const e of all('shift'))
    rows.push([
      mName(mOf(e)),
      'Schicht',
      e.date,
      e.start,
      e.end,
      e.pause,
      fx(shiftHours(e).toFixed(2)),
      fx(e.bst0),
      fx(e.bst1),
      '',
      '',
      '',
      '',
      '',
      '',
      (e.note || '') +
        (e.ang ? (e.note ? ' · ' : '') + 'Mehrarbeit angeordnet' + (e.vb ? ' von ' + e.vb : '') : '')
    ]);
  for (const e of all('bst'))
    rows.push([
      mName(mOf(e)),
      'Bst.-Stand',
      e.date,
      e.time,
      '',
      '',
      '',
      '',
      fx(e.bst),
      '',
      '',
      '',
      '',
      '',
      '',
      ''
    ]);
  for (const e of all('abs'))
    rows.push([
      '',
      'Abwesenheit',
      e.date,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      e.typ + (e.half ? ' (halber Tag)' : '')
    ]);
  for (const e of all('fuel'))
    rows.push([
      mName(mOf(e)),
      'Tanken',
      e.date,
      e.time,
      '',
      '',
      '',
      '',
      fx(e.bst),
      fx(e.liter),
      fx(e.adblue),
      '',
      '',
      '',
      '',
      e.note
    ]);
  for (const e of all('maint')) {
    const mt = (S.get(mOf(e)) || {}).tasks || DEFAULT_TASKS;
    rows.push([
      mName(mOf(e)),
      'Erinnerung',
      e.date,
      e.time,
      '',
      '',
      '',
      '',
      fx(e.bst),
      '',
      '',
      '',
      '',
      '',
      '',
      (mt.find(t => t.id === e.task) || { name: e.task }).name + (e.note ? ' – ' + e.note : '')
    ]);
  }
  rows.sort((a, b) => (a === rows[0] ? -1 : b === rows[0] ? 1 : (a[2] + a[3]).localeCompare(b[2] + b[3])));
  return '﻿' + rows.map(r => r.map(qq).join(';')).join('\r\n');
}
$('#cpCsv').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(csv());
    toast('CSV kopiert');
  } catch (e) {
    toast('Kopieren nicht erlaubt');
  }
});
async function saveFile(name, text, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return false;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 2000);
  return true;
}
$('#dlCsv').addEventListener('click', () =>
  saveFile(`bagger-logbuch-${dstr(new Date())}.csv`, csv(), 'text/csv')
);
const blob64 = b =>
  new Promise(res => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = () => res('');
    fr.readAsDataURL(b);
  });
{
  const bf = $('#bigFont');
  if (bf) {
    bf.checked = big();
    bf.addEventListener('change', () => setBig(bf.checked));
  }
}
{
  const pp = $('#privPay');
  if (pp) {
    pp.checked = nopay();
    pp.addEventListener('change', () => {
      try {
        pp.checked ? localStorage.setItem(LS + '-nopay', '1') : localStorage.removeItem(LS + '-nopay');
      } catch (e) {}
      render();
      toast(pp.checked ? 'Gehalt ist ausgeblendet' : 'Gehalt wird wieder angezeigt');
    });
  }
}
$('#bkSave').addEventListener('click', async () => {
  const photos = {},
    pids = [...all('dmg'), ...all('doc')].flatMap(d => d.photos || []);
  for (const p of pids) {
    try {
      let b = await PDB.get(p);
      if (!b && cloudOn && me && online()) {
        const r = await sb.storage.from('fotos').download(me.id + '/' + p);
        b = r.data;
      }
      if (b) photos[p] = await blob64(b);
    } catch (e) {}
  }
  const ok = await saveFile(
    `schichtwerk-sicherung-${dstr(new Date())}.json`,
    JSON.stringify({
      app: 'bagger-logbuch',
      v: 2,
      at: new Date().toISOString(),
      data: [...S.values()],
      photos
    }),
    'application/json'
  );
  if (ok) {
    try {
      localStorage.setItem(LS + '-bk', dstr(new Date()));
    } catch (e) {}
    bkInfo();
    toast('Sicherung erstellt');
  }
});
$('#bkLoad').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== 'bagger-logbuch' || !Array.isArray(j.data)) throw 0;
    openSheet(
      `<h2>Sicherung laden?</h2><form class="f"><p>Sicherung vom ${esc(new Date(j.at).toLocaleString('de-DE'))} mit ${j.data.length} Einträgen.</p><p class="note">Einträge aus der Sicherung werden übernommen. Was du seitdem neu eingetragen hast, bleibt erhalten.</p>${btns('Übernehmen')}</form>`,
      async () => {
        for (const x of j.data)
          if (x && typeof x.id === 'string' && x.id.length <= 100 && typeof x.kind === 'string') {
            const c = S.get(x.id);
            if (!c || (x.ts || 0) >= (c.ts || 0)) {
              S.set(x.id, x);
              if (onChange) onChange(x.id);
            }
          }
        saveLocal();
        render();
        let n = 0;
        for (const [p, v] of Object.entries(j.photos || {})) {
          if (!/^p[a-z0-9]+\.jpg$/.test(p) || typeof v !== 'string') continue;
          try {
            const bin = Uint8Array.from(atob(v), c => c.charCodeAt(0));
            await PDB.put(p, new Blob([bin], { type: 'image/jpeg' }));
            await PDB.qAdd(p);
            n++;
          } catch (e) {}
        }
        photoFlush();
        toast('Sicherung geladen' + (n ? ` · ${n} Fotos` : ''));
      }
    );
  } catch (err) {
    toast('Das ist keine gültige Sicherung');
  }
});
function bkInfo() {
  let d = null;
  try {
    d = localStorage.getItem(LS + '-bk');
  } catch (e) {}
  const days = d ? Math.round((pdate(dstr(new Date())) - pdate(d)) / 864e5) : null;
  $('#bkInfo').textContent =
    `${me ? 'Deine Daten sind in deinem Konto gesichert. Eine eigene Sicherungsdatei geht zusätzlich.' : 'Deine Daten liegen nur auf diesem Handy.'} ${d ? `Letzte Sicherung: ${pdate(d).toLocaleDateString('de-DE')}${days >= 7 ? ' – mach mal wieder eine!' : ''}.` : 'Noch keine Sicherung gemacht.'} Speicher sie z. B. in iCloud Drive, Google Drive oder schick sie dir per Mail.`;
}
bkInfo();
