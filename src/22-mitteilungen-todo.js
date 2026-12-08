// ======================================================================
// 22-mitteilungen-todo.js
// Laufende Schicht (Uhr, Pause), freier Tag (offDay), Glocke/Mitteilungen und die
// Liste „Zu tun heute“ (renderTodo).
// ======================================================================

function tick() {
  const r = run();
  if (!r) {
    $('#runClock').textContent = 'aus';
    $('#runLbl').textContent = 'Schicht';
    return;
  }
  const pm = pauseMs(r),
    s = Math.max(0, Math.floor((Date.now() - r.start - pm) / 1000)),
    c = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)} h`;
  $('#runLbl').textContent =
    (r.ps ? 'Pause · ' : 'Schicht seit ' + tstr(new Date(r.start))) + (r.m ? ' · ' + mName(r.m) : '');
  $('#runClock').textContent = c.slice(0, -2);
  const dc = $('#dashClock');
  if (dc) dc.textContent = (r.ps ? 'Pause ' : '') + c;
  const ds = $('#dashSub');
  if (ds)
    ds.textContent = `seit ${tstr(new Date(r.start))} Uhr · Pause ${Math.round(pm / 60000)} min${r.ps ? ' (läuft)' : ''}${s > 6 * 3600 && pm < 30 * 60000 ? ' · ab 6 h sind 30 min Pause Pflicht' : s > 9 * 3600 && pm < 45 * 60000 ? ' · ab 9 h sind 45 min Pause Pflicht' : ''}`;
}
function pauseMs(r) {
  return (r.pm || 0) + (r.ps ? Date.now() - r.ps : 0);
}
function arbzgPause(h, p) {
  const n = p == null ? h : h - p / 60;
  return n > 9.001 ? 45 : n > 6.001 ? 30 : 0;
}
// Freier Tag laut Plan/Abwesenheit/Feiertag/kein Soll – außer es wird trotzdem gearbeitet
function offDay(d) {
  const c = zc();
  d = d || dstr(new Date());
  const R = run();
  if (R && dstr(new Date(R.start)) === d) return false;
  if (all('shift').some(e => e.date === d)) return false;
  const a = absOn(d);
  if (a) return a.typ === 'Frei' || a.typ === 'Sonntag' ? 'frei' : a.typ;
  const h = holName(d, c);
  if (h) return h;
  return c.setup && !workD(d, c) ? 'frei' : false;
}
let TODO = [];
function bellUpd(n) {
  for (const id of ['bellN']) {
    const el = $('#' + id);
    if (el) {
      el.hidden = !n;
      el.textContent = n > 9 ? '9+' : String(n);
    }
  }
  const b = $('#bellBtn');
  if (b) b.setAttribute('aria-label', n ? `Mitteilungen (${n} offen)` : 'Mitteilungen');
  const v = $('#notifList');
  if (v && !$('#ov').hidden) notifView();
}
let HIDN = [];
const tKey = x => x[0] + '|' + x[1];
const seenKeys = () => {
  const z = S.get('seen');
  return z && z.date === dstr(new Date()) ? z.keys || [] : [];
};
function seenSet(keys) {
  put({ id: 'seen', kind: 'seen', date: dstr(new Date()), keys, ts: Date.now() });
}
function notifView() {
  const it = TODO.filter(x => x[4] !== 'off'),
    off = TODO.find(x => x[4] === 'off');
  const act = x => (x[0] === '#' ? '<button class="btn sm" data-hub="bst">Eintragen</button>' : x[3]);
  const html = `<h2>Mitteilungen</h2><form class="f">${off ? `<div class="note">☀ ${esc(off[1])} – ${esc(off[2])}</div>` : ''}
  <div class="card todo" id="notifList" style="margin:0">${it.length ? it.map(([d, t, s2, a, c]) => `<div class="td ${c || ''}"><span class="dot">${d}</span><div><div class="t">${esc(t)}</div><div class="s">${esc(s2)}</div></div><div class="act">${act([d, t, s2, a, c])}<button type="button" class="btn ghost sm" data-seen="${esc(tKey([d, t]))}" aria-label="Für heute ausblenden" title="Für heute ausblenden">✕</button></div></div>`).join('') : '<div class="alldone">✓ Keine offenen Mitteilungen</div>'}</div>
  ${it.length ? '<div class="row"><button type="button" class="btn ghost" id="seenAll">Alle als gesehen markieren</button></div>' : ''}
  ${HIDN.length ? `<div class="lnks"><button type="button" class="x" id="seenBack">${HIDN.length} ausgeblendet – wieder anzeigen</button></div>` : ''}
  <p class="note">✕ blendet einen Punkt nur für heute aus – morgen ist er wieder da, falls noch offen. Die Zahl an der Glocke und am App-Symbol zählt ihn dann nicht mehr.</p></form>`;
  if ($('#notifList') && !$('#ov').hidden) {
    const y = sheet.scrollTop;
    openSheet(html, () => {});
    sheet.scrollTop = y;
  } else openSheet(html, () => {});
  const sa = $('#seenAll');
  if (sa)
    sa.onclick = () => {
      seenSet([...seenKeys(), ...it.map(tKey)]);
      toast('Für heute ausgeblendet');
    };
  const sbk = $('#seenBack');
  if (sbk) sbk.onclick = () => seenSet([]);
  $('#notifList').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.seen) {
      e.stopPropagation();
      seenSet([...seenKeys(), b.dataset.seen]);
      return;
    }
    if (b.dataset.tile || b.dataset.todo === 'week' || b.dataset.dedit || b.dataset.unb) closeSheet();
    else if (b.dataset.todo)
      setTimeout(() => {
        if ($('#notifList')) notifView();
      }, 80);
  });
}
// Beim allerersten Zeichnen (29-klicks.js) ist cloudOn noch nicht angelegt (31-cloud-sync.js).
// Direkter Zugriff würde dann abbrechen und den Rest des App-Starts verhindern.
const cloudReady = () => {
  try {
    return cloudOn;
  } catch (e) {
    return false;
  }
};
function renderTodo(r) {
  const el = $('#todo'),
    m = (r && r.m && S.get(r.m)) || curM(),
    td = dstr(new Date());
  let items = [];
  if (!m) {
    el.innerHTML =
      '<div class="td"><span class="dot">+</span><div><div class="t">Erstes Gerät anlegen</div><div class="s">Bagger, Radlader …</div></div><div class="act"><button class="btn sm" id="addM">Anlegen</button></div></div>';
    return;
  }
  const D = day(td, m.id),
    n = chkN(m, D),
    NT = CHK(m).length,
    wd = (pdate(td).getDay() + 6) % 7,
    off = offDay(td);
  if (off)
    items.push([
      '☀',
      off === 'frei' ? 'Heute frei' : 'Heute: ' + off,
      'Keine Abfahrtskontrolle, keine Wartung, kein Dienstbeginn',
      `<button class="btn ghost sm" data-dedit="${td}">Doch arbeiten</button>`,
      'off'
    ]);
  if (!off && D.bst == null)
    items.push([
      '#',
      `${isKm(m) ? 'Kilometerstand' : 'Betriebsstunden'} bei Arbeitsbeginn eintragen`,
      `${m.name}: ${isKm(m) ? 'Zahl vom Tacho' : 'Zahl vom Display im Führerhaus (bei mehreren den höchsten)'} – oder Foto davon machen`,
      `<input id="tdBst" inputmode="decimal" placeholder="${inV(bstOf(m.id)) || 'Bst.'}" aria-label="Bst."><button class="btn sm" data-todo="bst" data-m="${esc(m.id)}">Speichern</button><button class="btn ghost sm" data-bstcam="1" aria-label="Per Foto">📷 Foto</button>`
    ]);
  if (!off && n < NT)
    items.push([
      '✓',
      `Abfahrtskontrolle: ${n} von ${NT} geprüft`,
      `${m.name} – alles in Ordnung? Dann „Alles OK“ tippen`,
      `<button class="btn sm" data-todo="allok" data-m="${esc(m.id)}">Alles OK</button><button class="btn ghost sm" data-tile="${esc(m.id)}">Einzeln prüfen</button>`
    ]);
  {
    const nm = new Date().getHours() * 60 + new Date().getMinutes(),
      en = ENDCHK.filter(([k]) => D.end && D.end[k]).length;
    if (!off && nm >= tmin(zc().se) - 30 && en < ENDCHK.length)
      items.push([
        '⏻',
        `Feierabend-Check ${en}/${ENDCHK.length}`,
        `${m.name}: aus, abgesenkt, abgeschlossen, Schlüssel & Bericht in den Container`,
        `<button class="btn sm" data-todo="endok" data-m="${esc(m.id)}">Alles erledigt</button><button class="btn ghost sm" data-tile="${esc(m.id)}">Einzeln</button>`
      ]);
  }
  const wo = wkItems(m).filter(
    ([k]) =>
      !(() => {
        for (let i = 0; i < 6; i++) if (day(addD(monday(td), i), m.id).wk[k]) return 1;
      })()
  );
  if (!off && wd >= 3 && wo.length)
    items.push([
      'W',
      `Wöchentliche Reinigung: ${wo.length} offen`,
      wo.map(x => x[1]).join(', '),
      `<button class="btn ghost sm" data-tile="${esc(m.id)}">Öffnen</button>`
    ]);
  {
    const fa = fuelAlert(m.id);
    if (fa)
      items.push([
        isE(m) ? '⚡' : '⛽',
        'Verbrauch auffällig',
        `${esc(m.name)}: ${consTxt(m, fa.v)} am ${fde(fa.e.date)} – sonst ~${consTxt(m, fa.med)} (+${fa.pct} %). ${isE(m) ? 'Akku, Reifendruck oder Tippfehler?' : 'Leck, Defekt oder Tippfehler?'}`,
        '<button class="btn sm" data-hub="fuelv">Ansehen</button>'
      ]);
  }
  if (!off)
    for (const t of m.tasks || DEFAULT_TASKS)
      if (taskState(t, m.id).due)
        items.push([
          '!',
          t.name,
          'Wartung fällig – wenn gemacht, „Erledigt“ tippen',
          `<button class="btn sm" data-todo="done" data-t="${esc(t.id)}" data-m="${esc(m.id)}">Erledigt</button>`
        ]);
  for (const x of dmgOpen())
    items.push([
      '!',
      `Schaden melden · ${mName(x.m)}`,
      `${x.part}${x.sev === 'steht' ? ' · Stillstand' : ''} – ${x.note.slice(0, 50)}`,
      `<button class="btn sm" data-dmg="${esc(x.id)}">Melden</button>`,
      'r'
    ]);
  for (const x of all('day'))
    if (x.dmgFlag && !x.rep)
      items.push([
        '!',
        `Schaden melden · ${mName(mOf(x))}`,
        fde(x.date) + (x.note ? ' – ' + x.note.slice(0, 60) : ''),
        `<button class="btn sm" data-todo="rep" data-id="${esc(x.id)}">Gemeldet</button>`,
        'r'
      ]);
  {
    const n0 = new Date(),
      pm = new Date(n0.getFullYear(), n0.getMonth() - 1, 1),
      pym = `${pm.getFullYear()}-${pad(pm.getMonth() + 1)}`;
    let mn = null;
    try {
      mn = localStorage.getItem(LS + '-mn');
    } catch (e) {}
    if (
      n0.getDate() <= 10 &&
      !lockedYm(pym) &&
      cloudReady() &&
      all('shift').some(e => e.date.startsWith(pym))
    )
      items.push([
        '📄',
        `Monat ${pm.toLocaleDateString('de-DE', { month: 'long' })} abschließen`,
        'Alle Tage prüfen, dann abschließen – der Bericht geht an deinen Vorgesetzten',
        '<button class="btn y sm" data-nav="mn">Öffnen</button>'
      ]);
  }
  if (wd >= 4 && !r && all('shift').some(e => e.date >= monday(td)))
    items.push([
      'KW',
      `Wochenbericht KW ${kw(td)} übertragen`,
      'Woche ansehen und auf den Bogen schreiben',
      `<button class="btn ghost sm" data-todo="week">Woche</button>`
    ]);
  if ($('#bkSave')) {
    let bk = null;
    try {
      bk = localStorage.getItem(LS + '-bk');
    } catch (e) {}
    if ((!bk || (pdate(td) - pdate(bk)) / 864e5 >= (me ? 30 : 7)) && S.size > 3)
      items.push([
        '☁',
        'Sicherung in iCloud speichern',
        bk ? 'Letzte: ' + pdate(bk).toLocaleDateString('de-DE') : 'Noch keine Sicherung',
        `<button class="btn ghost sm" data-todo="bk">Sichern</button>`
      ]);
  }
  {
    const U = unbAll();
    if (U.length)
      items.unshift([
        '?',
        `${U.length} ${U.length === 1 ? 'Tag' : 'Tage'} bestätigen`,
        'Die App war zu und hat laut Dienstplan eingetragen. Warst du da arbeiten?',
        '<button class="btn y sm" data-unb="1">Prüfen</button>',
        'r'
      ]);
  }
  try {
    if (cloudOn && me && !me.offline && S.get('push') && lsg(LS + '-pst') && lsg(LS + '-pst') !== 'ok')
      items.unshift([
        '🔕',
        'Push ist auf diesem Handy aus',
        'Sonst kommen keine Erinnerungen vor Beginn, Pause und Feierabend.',
        '<button class="btn y sm" data-pushon>Einschalten</button>'
      ]);
  } catch (e) {}
  const sk = seenKeys(),
    hid = items.filter(x => x[4] !== 'off' && sk.includes(tKey(x)));
  HIDN = hid;
  items = items.filter(x => !hid.includes(x));
  el.innerHTML =
    (items.length
      ? items
          .map(
            ([d, t, s2, a, c]) =>
              `<div class="td ${c || ''}"><span class="dot">${d}</span><div><div class="t">${esc(t)}</div><div class="s">${esc(s2)}</div></div><div class="act">${a}</div></div>`
          )
          .join('')
      : '<div class="alldone"><span class="ad">✓</span><div><b>Alles erledigt.</b><small>Stark – für heute ist nichts mehr offen.</small></div></div>') +
    (hid.length
      ? `<button type="button" class="x" id="seenShow" style="margin:8px 0 2px">${hid.length} für heute ausgeblendet – wieder anzeigen</button>`
      : '');
  TODO = items;
  const nb = items.filter(x => x[4] !== 'off').length;
  setBadge(nb);
  bellUpd(nb);
}
