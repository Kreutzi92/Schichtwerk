// ======================================================================
// 00-vorab.js
// Läuft ganz am Anfang, noch vor allem anderen: zeigt sofort den Sperrbildschirm,
// wenn die Start-Sperre an ist (damit kurz nichts Privates aufblitzt).
// ======================================================================

try {
  if (
    localStorage.getItem('bagger-logbuch-v1-owner') &&
    localStorage.getItem('bagger-logbuch-v1-slkoff') !== '1'
  ) {
    document.getElementById('slk').hidden = false;
    document.body.classList.add('locked');
  }
} catch (e) {}
{
// ======================================================================
// 01-grundlagen.js
// Kleine Helfer, die überall gebraucht werden: $ (Element suchen), esc (HTML sicher machen),
// Datum/Uhrzeit (dstr, pdate, addD, monday, kw), Zahlen (num, f1), toast (kurze Meldung unten).
// ======================================================================

const $ = s => document.querySelector(s);
const esc = v =>
  String(v ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tstr = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const pdate = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addD = (s, n) => {
  const d = pdate(s);
  d.setDate(d.getDate() + n);
  return dstr(d);
};
const fde = s =>
  pdate(s).toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit'
  });
const num = v => {
  if (v == null || v === '') return null;
  let t = String(v).trim();
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(t);
  return isFinite(n) ? n : null;
};
const f1 = n => (n == null ? '–' : n.toLocaleString('de-DE', { maximumFractionDigits: 1 }));
const inV = n => (n == null ? '' : String(n).replace('.', ','));
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const toast = (m, undo) => {
  const t = $('#toast');
  t.textContent = m;
  t.classList.toggle('act', !!undo);
  if (undo) {
    const b = document.createElement('button');
    b.textContent = 'Rückgängig';
    b.onclick = () => {
      undo();
      t.classList.remove('on', 'act');
    };
    t.append(b);
  }
  t.classList.add('on');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('on', 'act'), undo ? 5000 : 2200);
};
const monday = s => {
  const d = pdate(s);
  return addD(s, -((d.getDay() + 6) % 7));
};
const kw = s => {
  const d = pdate(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
};
const WD = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
// ======================================================================
// 02-pruefpunkte.js
// Feste Listen: tägliche Prüfpunkte (DAILY) und wöchentliche Reinigung (WEEKLY) wie auf dem
// Wochenbericht-Bogen, Standard-Wartungsaufgaben (DEFAULT_TASKS).
// ======================================================================

// Punkte exakt wie auf dem Wochenbericht
const DAILY = [
  ['motoroel', 'Motorölstand'],
  ['hydoel', 'Hydraulikölstand'],
  ['kuehlfl', 'Kühlflüssigkeit'],
  ['licht', 'Beleuchtung'],
  ['luftfilter', 'Luftfilterkontrolle'],
  ['wisch', 'Wischwasserbehälter'],
  ['kabine', 'Kabine innen gereinigt'],
  ['zsk', 'Kontrolle Zentralschmierung'],
  ['spm', 'Kontrolle Schmierpunkte Maschine'],
  ['spa', 'Kontrolle Schmierpunkte Anbaugerät'],
  ['zsf', 'Auffüllen Zentralschmierung']
];
const WEEKLY = [
  ['aussen', 'Außenreinigung'],
  ['kuehler', 'Kühlerreinigung'],
  ['drehkranz', 'Drehkranz von Bändern gereinigt'],
  ['antrieb', 'Antriebsstrang von Bändern gereinigt']
];
const DEFAULT_TASKS = [{ id: 'greif', name: 'Greifer & Bolzen abschmieren', h: 0, d: 0, wd: null }];
const OLD_IDS = ['rund', 'oel', 'hyd', 'dk', 'kuehl', 'ausl'];
// ======================================================================
// 03-speicher-geraete.js
// Datenspeicher: Alle Einträge liegen in der Map S (id -> Eintrag) und in localStorage.
// put() speichert, del() löscht – beide beachten gesperrte Monate (Monatsbericht).
// Außerdem: Geräteliste (machines), aktuelles Gerät (curM/setCur).
// ======================================================================

const S = new Map();
let db = null,
  uid = null,
  mode = 'local',
  me = null,
  onChange = null,
  onGone = null; // (id, alter Eintrag) vor dem Löschen – für gemeinsame Geräte (Betrieb)
// Arten, die an einem Gerät hängen. Ist das Gerät für einen Betrieb freigegeben (m.fl), gehört der Eintrag dem Betrieb.
const FK = ['day', 'bst', 'fuel', 'maint', 'dmg', 'hand', 'doc'];
const LS = 'bagger-logbuch-v1';
const saveLocal = () => {
  try {
    localStorage.setItem(LS, JSON.stringify([...S.values()]));
  } catch (e) {}
};
try {
  JSON.parse(localStorage.getItem(LS) || '[]').forEach(e => e && e.id && S.set(e.id, e));
} catch (e) {}
const q = {};
const LOCKK = LS + '-locks',
  locks = () => {
    try {
      return JSON.parse(localStorage.getItem(LOCKK) || '{}');
    } catch (e) {
      return {};
    }
  },
  lockedYm = d => !!(d && locks()[String(d).slice(0, 7)]),
  lockedE = e => !!e && (e.kind === 'shift' || e.kind === 'abs') && lockedYm(e.date);
const lockMsg = e =>
  toast(
    `${pdate(String(e.date).slice(0, 7) + '-01').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })} ist abgeschlossen – nicht mehr änderbar`
  );
function put(e, quiet) {
  {
    const o = S.get(e.id);
    if (lockedE(e) || lockedE(o)) {
      lockMsg(lockedE(e) ? e : o);
      if (!quiet) render();
      return;
    }
  }
  if (FK.includes(e.kind) && !e.fl) {
    const mm = S.get(e.m || mOf(e));
    if (mm && mm.fl) e = { ...e, fl: mm.fl };
  }
  S.set(e.id, e);
  saveLocal();
  if (onChange) onChange(e.id);
  if (!quiet) render();
  if (mode !== 'db') return;
  q[e.id] = (q[e.id] || Promise.resolve())
    .then(() => {
      const cur = S.get(e.id);
      return cur
        ? db
            .collection('data/users/' + uid)
            .doc(e.id)
            .set(cur)
        : null;
    })
    .catch(err => toast('Nicht gespeichert: ' + ((err && err.code) || 'Fehler')));
}
function del(id) {
  {
    const o = S.get(id);
    if (lockedE(o)) {
      lockMsg(o);
      render();
      return;
    }
  }
  if (onGone) onGone(id, S.get(id));
  S.delete(id);
  saveLocal();
  if (onChange) onChange(id);
  render();
  if (mode === 'db')
    q[id] = (q[id] || Promise.resolve())
      .then(() =>
        db
          .collection('data/users/' + uid)
          .doc(id)
          .delete()
      )
      .catch(() => toast('Löschen fehlgeschlagen'));
}

const all = k => [...S.values()].filter(e => e.kind === k);
const machines = () => all('mach').sort((a, b) => (a.ord || 0) - (b.ord || 0));
let cur = null;
try {
  cur = localStorage.getItem(LS + '-cur');
} catch (e) {}
const curM = () => {
  const M = machines();
  return M.find(m => m.id === cur) || M[0] || null;
};
const setCur = id => {
  cur = id;
  try {
    localStorage.setItem(LS + '-cur', id);
  } catch (e) {}
  render();
};
const mOf = e => e.m || (machines()[0] || {}).id;
const mine = k => {
  const m = curM();
  return m ? all(k).filter(e => mOf(e) === m.id) : [];
};
const tasks = () => {
  const m = curM();
  return m ? m.tasks || DEFAULT_TASKS : [];
};
const wkItems = m =>
  m && m.typ === 'LKW'
    ? WEEKLY.filter(([k]) => k === 'aussen')
    : WEEKLY.filter(([k]) => !(k === 'drehkranz' && m && ['Radlader', 'Brecher'].includes(m.typ)));
// ======================================================================
// 04-geraetetypen-lkw.js
// Unterschiede je Gerätetyp: Zusatz-Prüfpunkte, LKW (km statt Betriebsstunden),
// Elektro-LKW (kWh), Feierabend-Check (ENDCHK), Geräte-Symbole, Tagesbericht-Eintrag (day/saveDay).
// ======================================================================

// Zusätzliche Prüfpunkte je Gerät (Standard bei Bagger/Radlader: Schutzbelüftung, lt. Arbeitsanleitung)
const xslug = t =>
  'x_' +
  String(t)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
const XDEF = m =>
  m && ['Bagger', 'Radlader'].includes(m.typ) ? ['Schutzbelüftung auf Funktion geprüft'] : [];
const xItems = m => (m && Array.isArray(m.xchk) ? m.xchk : XDEF(m)).filter(Boolean).map(t => [xslug(t), t]);
// LKW: Kilometer statt Betriebsstunden (Werte liegen weiter in den bst-Feldern), Elektro-LKW: Laden in kWh
const isKm = m => !!m && m.typ === 'LKW',
  isE = m => isKm(m) && m.antrieb === 'elektro';
const U = m => (isKm(m) ? 'km' : 'Bst.'),
  UL = m => (isKm(m) ? 'Kilometerstand' : 'Betriebsstunden'),
  fU = (m, v) => (isKm(m) ? Math.round(v).toLocaleString('de-DE') : f1(v));
const amt = e => (e ? (e.kwh != null ? e.kwh : e.liter) : null),
  aU = m => (isE(m) ? 'kWh' : 'l');
const consTxt = (m, v) =>
  v == null ? '–' : isKm(m) ? f1(v * 100) + ' ' + aU(m) + '/100 km' : f1(v) + ' l/Bst.';
const LKWCHK = [
  ['reifen', 'Reifen & Luftdruck'],
  ['licht', 'Beleuchtung & Blinker'],
  ['bremse', 'Bremsen / Druckluft'],
  ['motoroel', 'Motorölstand'],
  ['kuehlfl', 'Kühlflüssigkeit'],
  ['spiegel', 'Spiegel & Scheiben'],
  ['ladung', 'Ladungssicherung / Plane'],
  ['karte', 'Fahrerkarte gesteckt']
];
const CHK = m => [
  ...(m && m.typ === 'LKW'
    ? m.antrieb === 'elektro'
      ? [...LKWCHK.filter(([k]) => k !== 'motoroel'), ['akku', 'Akkustand reicht für die Tour']]
      : LKWCHK
    : DAILY),
  ...xItems(m)
];
const chkN = (m, D) => CHK(m).filter(([k]) => D.chk && D.chk[k]).length;
// Feierabend-Check (Abstellen lt. Arbeitsanleitungen)
const ENDCHK = [
  ['aus', 'Maschine ausgeschaltet'],
  ['ab', 'Ausrüstung abgesenkt, standsicher, Feststellbremse'],
  ['zu', 'Kabine abgeschlossen, gegen Benutzen gesichert'],
  ['bericht', 'Wochenbericht & Schlüssel in den Sozialcontainer']
];
const TYPES = ['Bagger', 'Radlader', 'Brecher', 'LKW', 'Sonstiges'];
const ICON = {
  Bagger:
    '<svg viewBox="0 0 64 40" fill="currentColor"><rect x="4" y="31" width="30" height="7" rx="3.5"/><rect x="6" y="24" width="26" height="6" rx="1"/><rect x="8" y="12" width="12" height="12" rx="1.5"/><path d="M28 24l8-18 12 7" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M46 11l7 12-9 2z"/></svg>',
  Radlader:
    '<svg viewBox="0 0 64 40" fill="currentColor"><circle cx="13" cy="31" r="7"/><circle cx="40" cy="31" r="7"/><rect x="6" y="18" width="40" height="8" rx="2"/><rect x="24" y="5" width="13" height="13" rx="1.5"/><path d="M46 20l8-6" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M52 8h9v16l-12 2z"/></svg>',
  Sonstiges:
    '<svg viewBox="0 0 64 40" fill="currentColor"><rect x="6" y="16" width="44" height="12" rx="2"/><rect x="12" y="6" width="14" height="10" rx="1.5"/><circle cx="16" cy="32" r="6"/><circle cx="40" cy="32" r="6"/></svg>'
};
const icon = m => ICON[(m && m.typ) || 'Bagger'] || ICON.Sonstiges || ICON.Bagger;
const mName = id => {
  const m = S.get(id);
  return m && m.kind === 'mach' ? m.name : 'entferntes Gerät';
};
const run = () => (S.get('run') && S.get('run').start ? S.get('run') : null);
const dayId = (m, d) => 'd-' + m + '-' + d;
const day = (d, m) => {
  m = m || (curM() || {}).id;
  return S.get(dayId(m, d)) || { id: dayId(m, d), kind: 'day', m, date: d, chk: {}, wk: {} };
};
const saveDay = (o, quiet) => put({ ...o, ts: Date.now() }, quiet);
let drv = '';
try {
  drv = localStorage.getItem(LS + '-drv') || '';
} catch (e) {}
// Fahrername für den Tagesbogen. Gemeinsames Gerät (Betrieb): weitere Fahrer am selben Tag werden ergänzt.
const drvOf = D => {
  if (!D.drv) return drv;
  if (!D.fl || !drv) return D.drv;
  const L = String(D.drv).split(/\s*,\s*/);
  return L.includes(drv) ? D.drv : D.drv + ', ' + drv;
};

function bstNow() {
  const c = curM();
  return c ? bstOf(c.id) : null;
}
function bstOf(mid) {
  let m = null;
  for (const e of S.values()) {
    if (
      !['fuel', 'maint', 'shift', 'run', 'day', 'bst', 'hand'].includes(e.kind) ||
      (e.kind === 'run' ? e.m : mOf(e)) !== mid
    )
      continue;
    for (const v of [e.bst, e.bst0, e.bst1]) {
      if (typeof v === 'number' && (m == null || v > m)) m = v;
    }
  }
  return m;
}
// ======================================================================
// 05-betriebsstunden-wartung.js
// Betriebsstunden: aktueller Stand, Verlauf, Stunden pro Tag, Prognose.
// Tank-Auffälligkeiten (fuelAlert), Wartungsfälligkeit (taskState) und Wartungszeilen.
// ======================================================================

// Bst.-Verlauf: Stand je Tag (höchster Wert des Tages)
function bstHist(mid) {
  const H = {};
  for (const e of S.values()) {
    if (!['fuel', 'maint', 'shift', 'day', 'bst', 'hand'].includes(e.kind) || mOf(e) !== mid || !e.date)
      continue;
    for (const v of [e.bst, e.bst0, e.bst1])
      if (typeof v === 'number' && (H[e.date] == null || v > H[e.date])) H[e.date] = v;
  }
  return Object.entries(H).sort((a, b) => a[0].localeCompare(b[0]));
}
// Bst. pro Arbeitstag aus den letzten 60 Tagen (mind. 2 Stände, mind. 3 Arbeitstage Abstand)
function bstRate(mid) {
  const td = dstr(new Date()),
    H = bstHist(mid).filter(([d]) => d >= addD(td, -60));
  if (H.length < 2) return null;
  const [d0, b0] = H[0],
    [d1, b1] = H[H.length - 1];
  if (b1 <= b0) return null;
  const c = zc(),
    SD = new Set(all('shift').map(e => e.date));
  let n = 0;
  for (let d = addD(d0, 1); d <= d1; d = addD(d, 1)) if (workD(d, c) || SD.has(d)) n++;
  return n >= 3 ? (b1 - b0) / n : null;
}
// Datum, an dem noch r Bst. erreicht sind (über geplante Arbeitstage)
function bstWhen(mid, r) {
  const rt = bstRate(mid);
  if (!rt || r <= 0) return null;
  const c = zc();
  let d = dstr(new Date()),
    n = 0,
    left = r;
  for (let i = 0; i < 400 && left > 0; i++) {
    d = addD(d, 1);
    if (workD(d, c)) {
      left -= rt;
      n++;
    }
  }
  return left <= 0 ? { d, n } : null;
}
// Verbrauch je Tank-Intervall (l/Bst.) und Ausreißer
function fuelAlert(mid) {
  const fb = all('fuel')
      .filter(e => mOf(e) === mid && e.bst != null)
      .sort((a, b) => a.bst - b.bst),
    iv = [];
  const mm = S.get(mid),
    mind = isKm(mm) ? 50 : 3;
  for (let i = 1; i < fb.length; i++) {
    const db = fb[i].bst - fb[i - 1].bst,
      a = amt(fb[i]);
    if (db >= mind && a) iv.push({ e: fb[i], v: a / db });
  }
  if (iv.length < 4) return null;
  const last = iv[iv.length - 1],
    prev = iv
      .slice(-7, -1)
      .map(x => x.v)
      .sort((a, b) => a - b),
    med = prev[Math.floor(prev.length / 2)];
  return last.v > med * 1.25
    ? { v: last.v, med, pct: Math.round((last.v / med - 1) * 100), e: last.e }
    : null;
}
function shiftHours(e) {
  const [a, b] = [e.start, e.end].map(t => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  });
  let d = b - a;
  if (d < 0) d += 1440;
  return Math.max(0, d - (e.pause || 0)) / 60;
}
function lastDone(tid, mid) {
  mid = mid || (curM() || {}).id;
  let l = null;
  for (const e of all('maint'))
    if (mOf(e) === mid && e.task === tid && (!l || e.date + e.time > l.date + l.time)) l = e;
  return l;
}
const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
function taskState(t, mid) {
  const l = lastDone(t.id, mid),
    now = mid ? bstOf(mid) : bstNow();
  if (t.wd != null && t.wd !== '') {
    const td = dstr(new Date()),
      back = (pdate(td).getDay() - t.wd + 7) % 7,
      L = addD(td, -back),
      nx = addD(L, 7);
    const done = l && l.date >= L,
      before = t.wdFrom && L < t.wdFrom,
      due = !done && !before,
      soon = !due && addD(nx, -1) === td && !(l && l.date >= nx);
    const p = due ? 1 : Math.min(0.99, (pdate(td) - pdate(done ? L : addD(L, -7))) / 864e5 / 7);
    return {
      p,
      due,
      soon,
      txt: `Jeden ${WDL[t.wd]}${due ? (back === 0 ? ' · heute dran' : ` · seit ${WDL[t.wd]} offen`) : done ? ' · diese Woche erledigt ✓' : ''}${l ? ` · zuletzt ${fde(l.date)}` : ''}`
    };
  }
  if (!l) return { p: 1, due: true, txt: 'Noch nie eingetragen' };
  let p = 0,
    parts = [];
  if (t.h && l.bst != null && now != null) {
    const used = now - l.bst;
    p = Math.max(p, used / t.h);
    const um = S.get(mid || (curM() || {}).id);
    parts.push(`${fU(um, used)} von ${fU(um, t.h)} ${U(um)}`);
    const mi = mid || (curM() || {}).id,
      w = used < t.h && mi ? bstWhen(mi, t.h - used) : null;
    if (w)
      parts.push(
        `fällig ca. ${pdate(w.d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })} (in ${w.n} Arbeitstag${w.n > 1 ? 'en' : ''})`
      );
  }
  if (t.d) {
    const days = Math.round((pdate(dstr(new Date())) - pdate(l.date)) / 864e5);
    p = Math.max(p, days / t.d);
    parts.push(days === 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen`);
  }
  return {
    p,
    due: p >= 1,
    soon: p >= 0.8,
    txt: `Zuletzt ${fde(l.date)}${l.bst != null ? ' bei ' + fU(S.get(mid || (curM() || {}).id), l.bst) + ' ' + U(S.get(mid || (curM() || {}).id)) : ''}${parts.length ? ' · ' + parts.join(' · ') : ''}`
  };
}
const ivl = t =>
  [t.h ? `alle ${fU(curM(), t.h)} ${U(curM())}` : '', t.d ? (t.d === 1 ? 'täglich' : `alle ${t.d} Tage`) : '']
    .filter(Boolean)
    .join(' / ');
function taskRow(t) {
  const s = taskState(t),
    pct = Math.min(100, Math.round(s.p * 100));
  return `<div class="task ${s.due ? 'due' : s.soon ? 'soon' : ''}"><div><div class="n">${esc(t.name)}${s.due ? '<span class="pill">fällig</span>' : ''}</div><div class="s">${esc(ivl(t))} · ${esc(s.txt)}</div></div>
  <button class="btn y sm" data-done="${esc(t.id)}">Erledigt</button><div class="bar"><i style="width:${pct}%"></i></div></div>`;
}

let sel = dstr(new Date()),
  wk0 = monday(sel);
const fuelsOn = (d, m) =>
  all('fuel')
    .filter(e => e.date === d && mOf(e) === m)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
const wkDoneOn = (key, m) => {
  const mo = monday(sel);
  for (let i = 0; i < 6; i++) {
    const dd = addD(mo, i);
    if (day(dd, m).wk[key]) return dd;
  }
  return null;
};
// ======================================================================
// 06-tagesbericht-woche.js
// Tagesbericht (renderDay), Wochenansicht (renderWeek, weekText) und render():
// zeichnet die ganze Oberfläche neu, nachdem sich etwas geändert hat.
// ======================================================================

function renderDay() {
  const v = $('#dayView'),
    cm = curM();
  if (v.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    renderDay.dirty = 1;
    return;
  }
  $('#dSel').value = sel;
  if (!cm) {
    v.innerHTML =
      '<div class="card"><div class="empty">Leg oben zuerst ein Gerät an, z. B. „Liebherr LH 18“.</div></div>';
    return;
  }
  const D = day(sel),
    n = chkN(cm, D),
    F = fuelsOn(sel, cm.id),
    CK = CHK(cm),
    en = ENDCHK.filter(([k]) => D.end && D.end[k]).length;
  const openDmg = all('day').filter(x => mOf(x) === cm.id && x.dmgFlag && !x.rep);
  v.innerHTML = `${openDmg.length ? `<div class="warn">Schaden noch nicht gemeldet: ${openDmg.map(x => esc(fde(x.date))).join(', ')}. Schäden sind unmittelbar der Betriebs- und Fuhrparkleitung zu melden.</div>` : ''}
  <h2>${esc(WD[(pdate(sel).getDay() + 6) % 7] || 'Sonntag')}, ${esc(pdate(sel).toLocaleDateString('de-DE'))} · KW ${kw(sel)}</h2>
  <div class="card"><div class="g2"><label class="fl">Geräteführer*in<input data-f="drv" value="${esc(drvOf(D))}" autocomplete="name"></label><label class="fl">${isKm(cm) ? 'km' : 'Bst.'} bei Arbeitsbeginn<input data-f="bst" inputmode="decimal" value="${inV(D.bst)}" placeholder="z. B. 968"></label></div></div>
  <div class="card sec"><h3>Tägliche Abfahrtskontrolle / Endreinigung <small>${n} von ${CK.length}</small></h3>
  ${CK.map(([k, l]) => `<button class="chk" data-chk="${k}" aria-pressed="${!!D.chk[k]}"><span class="bx">${D.chk[k] ? '✓' : ''}</span><span>${l}</span></button>`).join('')}
  <div class="row"><button class="btn y" id="allOk">${n === CK.length ? 'Alle wieder abwählen' : 'Alles geprüft – alle abhaken'}</button></div></div>
  <div class="card sec"><h3>Feierabend-Check <small>${en} von ${ENDCHK.length}</small></h3>${ENDCHK.map(([k, l]) => `<button class="chk" data-endc="${k}" aria-pressed="${!!(D.end && D.end[k])}"><span class="bx">${D.end && D.end[k] ? '✓' : ''}</span><span>${l}</span></button>`).join('')}</div>
  <div class="card sec"><h3>Wöchentliche Reinigungsarbeiten <small>KW ${kw(sel)}</small></h3>
  ${wkItems(cm)
    .map(([k, l]) => {
      const on = !!D.wk[k],
        o = !on && wkDoneOn(k, cm.id);
      return `<button class="chk" data-wk="${k}" aria-pressed="${on}"><span class="bx">${on ? '✓' : ''}</span><span>${l}</span><span class="s">${o ? 'erledigt ' + esc(fde(o).slice(0, 2)) : on ? '' : 'offen'}</span></button>`;
    })
    .join('')}</div>
  <div class="card sec"><h3>Kraftstoffe</h3>
  ${F.length ? `<div class="list">${F.map(e => `<div class="it"><div>${esc(e.time || '')} · bei ${f1(e.bst)} Bst.${e.note ? `<div class="s">${esc(e.note)}</div>` : ''}</div><div class="v">HVO ${f1(e.liter)} l${e.adblue ? `<br>AdBlue ${f1(e.adblue)} l` : ''}<br><button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`).join('')}</div>` : '<div class="empty">Heute nicht getankt.</div>'}
  <div class="row"><button class="btn ghost" data-open="fuel">+ Tanken eintragen</button></div></div>
  <div class="card sec"><h3>Sonstige Betriebsstoffe <small>nachgefüllt, Liter</small></h3>
  <div class="g2"><label class="fl">Motorenöl<input data-f="motoroel" inputmode="decimal" value="${inV(D.motoroel)}"></label><label class="fl">Hydrauliköl<input data-f="hydoel" inputmode="decimal" value="${inV(D.hydoel)}"></label></div></div>
  <div class="card sec"><h3>Vermerkte Schäden / Wartungsarbeiten</h3>
  <textarea data-f="note" aria-label="Vermerk" placeholder="z. B. Greifer und Bolzen abgeschmiert">${esc(D.note || '')}</textarea>
  <label class="cb"><input type="checkbox" data-c="dmgFlag" ${D.dmgFlag ? 'checked' : ''}> Das ist ein Schaden</label>
  <button type="button" class="btn ghost" data-dmgnew="${esc(cm.id)}" style="width:100%">📷 Schaden mit Fotos erfassen</button>
  ${D.dmgFlag ? `<label class="cb"><input type="checkbox" data-c="rep" ${D.rep ? 'checked' : ''}> An Betriebs- und Fuhrparkleitung gemeldet</label>${D.rep ? '' : '<div class="hint">Schäden sind unmittelbar nach Bekanntwerden zu dokumentieren und zu melden.</div>'}` : ''}</div>
  ${(() => {
    const due = tasks().filter(t => taskState(t).due);
    return due.length
      ? `<div class="card"><h3>Erinnerungen fällig</h3>${due.map(taskRow).join('')}</div>`
      : '';
  })()}`;
  renderDay.dirty = 0;
}

function renderWeek() {
  const cm = curM(),
    t = $('#wTable');
  try {
    $('#wSendRow').hidden = !(cloudOn && me);
  } catch (e) {} // cloudOn wird erst später (31-cloud-sync) gesetzt
  $('#wTitle').textContent = 'KW ' + kw(wk0) + ' · ' + pdate(wk0).getFullYear();
  if (!cm) {
    t.innerHTML = '';
    $('#wSub').textContent = 'Noch kein Gerät angelegt.';
    $('#wNotes').innerHTML = '';
    return;
  }
  $('#wSub').textContent =
    `Wochenbericht ${cm.name}${cm.model ? ' · ' + cm.model : ''}. Tippe auf einen Tag, um ihn zu bearbeiten.`;
  const ds = [0, 1, 2, 3, 4, 5].map(i => addD(wk0, i)),
    Ds = ds.map(d => day(d, cm.id)),
    Fs = ds.map(d => fuelsOn(d, cm.id)),
    today = dstr(new Date());
  const r = (l, f) => `<tr><td>${l}</td>${Ds.map((D, i) => `<td>${f(D, i)}</td>`).join('')}</tr>`,
    ck = v => (v ? '<span class="ok">✓</span>' : ''),
    bar = l => `<tr class="bar"><td colspan="7">${l}</td></tr>`;
  const fj = (i, k) =>
    Fs[i]
      .map(e => (e[k] != null ? f1(e[k]) : ''))
      .filter(Boolean)
      .join(' / ');
  t.innerHTML = `<thead><tr><th>KW ${kw(wk0)}</th>${ds.map((d, i) => `<th class="${d === today ? 'today' : ''}"><button data-goto="${d}">${WD[i].slice(0, 2)}<br>${pdate(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</button></th>`).join('')}</tr></thead><tbody>
  ${r('Geräteführer*in', D => esc(D.drv || ''))}${r((isKm(cm) ? 'km' : 'Bst.') + ' bei Arbeitsbeginn', D => (D.bst != null ? fU(cm, D.bst) : ''))}
  ${bar('tägliche Abfahrtskontrolle / Endreinigung')}${CHK(cm)
    .map(([k, l]) => r(l, D => ck(D.chk[k])))
    .join('')}
  ${bar('wöchentliche Reinigungsarbeiten')}${wkItems(cm)
    .map(([k, l]) => r(l, D => ck(D.wk[k])))
    .join('')}
  ${bar('Kraftstoffe')}${r('Bst.-Stand bei Betankung', (D, i) => fj(i, 'bst'))}${r('HVO 100', (D, i) => fj(i, 'liter'))}${r('AdBlue', (D, i) => fj(i, 'adblue'))}
  ${bar('sonstige Betriebsstoffe')}${r('Motorenöl', D => (D.motoroel != null ? f1(D.motoroel) : ''))}${r('Hydrauliköl', D => (D.hydoel != null ? f1(D.hydoel) : ''))}</tbody>`;
  const notes = Ds.filter(D => D.note);
  $('#wNotes').innerHTML = notes.length
    ? notes
        .map(
          D =>
            `<div class="it"><div>${esc(fde(D.date))}<div class="s">${esc(D.note)}</div></div><div class="v">${D.dmgFlag ? (D.rep ? 'Schaden · gemeldet' : '<span class="pill">Schaden nicht gemeldet</span>') : ''}</div></div>`
        )
        .join('')
    : '<div class="empty">Keine Vermerke in dieser Woche.</div>';
}

function weekText() {
  const cm = curM();
  if (!cm) return '';
  const ds = [0, 1, 2, 3, 4, 5].map(i => addD(wk0, i));
  let o = `Wochenbericht ${cm.name}${cm.model ? ' (' + cm.model + ')' : ''} – KW ${kw(wk0)}\n`;
  ds.forEach((d, i) => {
    const D = day(d, cm.id),
      F = fuelsOn(d, cm.id);
    if (!D.bst && !Object.keys(D.chk).length && !F.length && !D.note) return;
    o += `\n${WD[i]} ${pdate(d).toLocaleDateString('de-DE')}${D.drv ? ' · ' + D.drv : ''}${D.bst != null ? ' · Bst. ' + f1(D.bst) : ''}\n`;
    const CK = CHK(cm),
      c = chkN(cm, D);
    o += `Abfahrtskontrolle: ${c}/${CK.length}${
      c < CK.length
        ? ' (offen: ' +
          CK.filter(([k]) => !D.chk[k])
            .map(x => x[1])
            .join(', ') +
          ')'
        : ''
    }\n`;
    const w = wkItems(cm)
      .filter(([k]) => D.wk[k])
      .map(x => x[1]);
    if (w.length) o += `Wöchentlich: ${w.join(', ')}\n`;
    F.forEach(
      e =>
        (o += `Getankt bei ${f1(e.bst)} Bst.: HVO ${f1(e.liter)} l${e.adblue ? ', AdBlue ' + f1(e.adblue) + ' l' : ''}\n`)
    );
    if (D.motoroel || D.hydoel)
      o += `Nachgefüllt: ${D.motoroel ? 'Motoröl ' + f1(D.motoroel) + ' l ' : ''}${D.hydoel ? 'Hydrauliköl ' + f1(D.hydoel) + ' l' : ''}\n`;
    if (D.note) o += `Vermerk: ${D.note}\n`;
  });
  return o;
}

function render() {
  const M = machines(),
    cm = curM();
  $('#mSel').innerHTML = M.length
    ? M.map(
        m =>
          `<option value="${esc(m.id)}"${cm && m.id === cm.id ? ' selected' : ''}>${esc(m.name)}${m.model ? ' · ' + esc(m.model) : ''}</option>`
      ).join('')
    : '<option>Noch kein Gerät</option>';
  $('#mSel').disabled = !M.length;
  $('#mLbl').textContent = cm ? 'Bst. ' + cm.name : 'Betriebsstunden (Bst.)';
  const now = bstNow();
  $('#bstNow').textContent = now == null ? '–' : f1(now);
  $('#today').textContent = new Date().toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  const r = run();
  tick();
  renderDash();
  renderDay();
  renderWeek();
  const today = new Date(),
    mon = pdate(monday(dstr(today)));
  let w = 0,
    m = 0;
  for (const e of all('shift')) {
    const d = pdate(e.date),
      h = shiftHours(e);
    if (d >= mon) w += h;
    if (d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear()) m += h;
  }
  $('#sWeek').textContent = f1(w) + ' h';
  $('#sMonth').textContent = f1(m) + ' h';
  const fu = mine('fuel')
    .filter(e => e.bst != null)
    .sort((a, b) => a.bst - b.bst);
  $('#sFuel').textContent =
    fu.length > 1 && fu[fu.length - 1].bst > fu[0].bst
      ? consTxt(cm, fu.slice(1).reduce((s, e) => s + (amt(e) || 0), 0) / (fu[fu.length - 1].bst - fu[0].bst))
      : '–';
  $('#sFuelL').textContent = 'Ø Verbrauch' + (cm ? ' · ' + cm.name : '');
  $('#fuelH').textContent = (isE(cm) ? 'Laden' : 'Tanken') + (cm ? ' · ' + cm.name : '');
  const T = tasks();
  $('#taskList').innerHTML = !cm
    ? '<div class="empty">Leg oben zuerst ein Gerät an.</div>'
    : T.map(taskRow).join('') || '<div class="empty">Keine Erinnerungen.</div>';
  const fl = mine('fuel').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  $('#fuelList').innerHTML = fl.length
    ? fl
        .map((e, i) => {
          const prev = fl.slice(i + 1).find(p => p.bst != null);
          const diff = prev && e.bst != null ? e.bst - prev.bst : null;
          return `<div class="it"><div>${esc(fde(e.date))} ${esc(e.time || '')}<div class="s">${e.bst != null ? `bei ${fU(cm, e.bst)} ${U(cm)}` : ''}${diff != null ? ` · ${fU(cm, diff)} ${U(cm)} seit letztem Mal` : ''}${diff > 0 && amt(e) ? ` · ${consTxt(cm, amt(e) / diff)}` : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v">${e.kwh != null ? f1(e.kwh) + ' kWh' : (isKm(cm) ? '' : 'HVO ') + f1(e.liter) + ' l'}${e.adblue ? `<br>AdBlue ${f1(e.adblue)} l` : ''}<br><button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`;
        })
        .join('')
    : '<div class="empty">Für dieses Gerät noch nicht getankt.</div>';
  const sl = all('shift').sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  $('#shiftList').innerHTML = sl.length
    ? sl
        .map(
          e =>
            `<div class="it"><div>${esc(fde(e.date))}<div class="s">${esc(mName(mOf(e)))} · ${esc(e.start)}–${esc(e.end)}${e.pause ? ` · ${esc(e.pause)} min Pause` : ''}${e.bst0 != null && e.bst1 != null ? ` · Bst. ${f1(e.bst0)} → ${f1(e.bst1)}` : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v">${f1(shiftHours(e))} h${e.auto ? '<div class="s">automatisch</div>' : ''}<button class="x" data-eshift="${esc(e.id)}">ändern</button> <button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`
        )
        .join('')
    : '<div class="empty">Noch keine Schicht erfasst.</div>';
  const ml = mine('maint').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)),
    tn = id => (T.find(t => t.id === id) || { name: id }).name;
  $('#maintList').innerHTML = ml.length
    ? ml
        .slice(0, 200)
        .map(
          e =>
            `<div class="it"><div>${esc(tn(e.task))}<div class="s">${esc(fde(e.date))} ${esc(e.time || '')}${e.bst != null ? ' · ' + f1(e.bst) + ' Bst.' : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v"><button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`
        )
        .join('')
    : '<div class="empty">Noch nichts eingetragen.</div>';
}
// ======================================================================
// 07-zeitkonto.js
// Zeitkonto-Rechnung: Einstellungen (zc), Feiertage NRW, Soll pro Tag (sollD), Ist (istMap),
// Gleitzeit-Saldo (saldo), Urlaub, angeordnete Mehrarbeit. Wichtig: Arbeitszeit = Gehen − Kommen − Pause.
// ======================================================================

// ----- Zeitkonto: Soll/Ist, Gleitzeit, Urlaub -----
const ZD = {
  model: 'monat',
  wh: 39,
  days: [1, 2, 3, 4, 5],
  ul: 30,
  rest: 0,
  start: '',
  s0: 0,
  fs: 'NRW',
  sb: '07:45',
  se: '17:15',
  sse: '15:15',
  sp: 30,
  ps: '12:30',
  mod6: false,
  auto: true,
  setup: false
};
// Soll-Modell: 'monat' (TVöD) = Mo–Fr × Wochenstunden/5 nach Kalender, freie Tage laut Plan senken das Soll nicht;
// 'woche' = Soll nur an geplanten Arbeitstagen (alte Rechnung)
const monat = c => c.model !== 'woche';
// Samstags gilt ein eigenes Arbeitsende (sse, Standard 15:15); cD = Einstellungen für diesen Tag
const seD = (c, d) => (d && c.sse && pdate(d).getDay() === 6 ? c.sse : c.se);
const cD = (c, d) => ({ ...c, se: seD(c, d) });
const perDay = c => c.wh / (monat(c) ? 5 : Math.max(1, c.mod6 ? 5 : c.days.length));
const wkd = d => {
  const g = pdate(d).getDay();
  return g >= 1 && g <= 5;
};
const addMin = (t, n) => {
  const [h, m] = t.split(':').map(Number),
    x = (((h * 60 + m + n) % 1440) + 1440) % 1440;
  return pad(Math.floor(x / 60)) + ':' + pad(x % 60);
};
const tmin = t => {
  const [h, m] = String(t || '0:0')
    .split(':')
    .map(Number);
  return h * 60 + m;
};
const zc = () => ({ ...ZD, ...(S.get('zeit') || {}) });
const ABS = ['Urlaub', 'Krank', 'Gleittag', 'Feiertag', 'Sonstiges'];
function easter(y) {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    n = h + l - 7 * m + 114;
  return dstr(new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1));
}
const HC = {};
function hol(y) {
  if (HC[y]) return HC[y];
  const o = easter(y);
  return (HC[y] = {
    [`${y}-01-01`]: 'Neujahr',
    [addD(o, -2)]: 'Karfreitag',
    [addD(o, 1)]: 'Ostermontag',
    [`${y}-05-01`]: 'Tag der Arbeit',
    [addD(o, 39)]: 'Christi Himmelfahrt',
    [addD(o, 50)]: 'Pfingstmontag',
    [addD(o, 60)]: 'Fronleichnam',
    [`${y}-10-03`]: 'Tag der Deutschen Einheit',
    [`${y}-11-01`]: 'Allerheiligen',
    [`${y}-12-25`]: '1. Weihnachtstag',
    [`${y}-12-26`]: '2. Weihnachtstag'
  });
}
const TVF = d => {
  const md = d.slice(5);
  return md === '12-24' ? 'Heiligabend (frei)' : md === '12-31' ? 'Silvester (frei)' : null;
}; // TVöD § 6 Abs. 3
const holName = (d, c) =>
  c.fs === 'NRW'
    ? hol(+d.slice(0, 4))[d] || (c.tvf !== false && TVF(d)) || null
    : (c.tvf !== false && TVF(d)) || null;
const isWork = (d, c) => c.days.includes(pdate(d).getDay()) && !holName(d, c);
const FREI = t => t === 'Frei' || t === 'Sonntag';
const workD = (d, c) => !(c.eintritt && d < c.eintritt) && isWork(d, c) && !(absOn(d) && FREI(absOn(d).typ)); // laut Plan Arbeitstag?
const sollD = (d, c) =>
  monat(c)
    ? !(c.eintritt && d < c.eintritt) && wkd(d) && !holName(d, c)
      ? perDay(c)
      : 0
    : workD(d, c)
      ? perDay(c)
      : 0;
const absOn = d => S.get('a-' + d);
const credit = (d, c) => {
  const a = absOn(d);
  if (!a || a.typ === 'Gleittag' || FREI(a.typ)) return 0;
  return (
    perDay(c) *
    ((monat(c) ? wkd(d) : c.days.includes(pdate(d).getDay())) ? 1 : 0) *
    (a.half ? 0.5 : 1) *
    (holName(d, c) ? 0 : 1)
  );
};
function istMap() {
  const M = {};
  for (const e of all('shift')) M[e.date] = (M[e.date] || 0) + shiftHours(e);
  return M;
}
const fh = h => {
  const m = Math.round(Math.abs(h) * 60);
  return (h < -0.004 ? '−' : '+') + Math.floor(m / 60) + ':' + pad(m % 60);
};
const hm = h => {
  const m = Math.round(h * 60);
  return Math.floor(m / 60) + ':' + pad(m % 60);
};
function zStart(c) {
  if (c.start) return c.start;
  const ds = all('shift')
    .map(e => e.date)
    .concat(all('abs').map(e => e.date))
    .sort();
  return ds[0] || dstr(new Date());
}
function dayRow(d, c, I) {
  const ist = I[d] || 0,
    a = absOn(d),
    cr = credit(d, c);
  let soll = sollD(d, c);
  if (d === dstr(new Date()) && !ist && !a) soll = 0;
  return { soll, ist, cr, diff: ist + cr - soll, a, h: holName(d, c) };
}
// Vor dem Kontostart zählen nur Tage, an denen du selbst etwas eingetragen hast (Schicht/Abwesenheit)
const kIn = (d, zs, I) => d >= zs || !!I[d] || !!absOn(d);
function kFrom(c) {
  const zs = zStart(c),
    ds = all('shift')
      .map(e => e.date)
      .concat(all('abs').map(e => e.date))
      .filter(d => d < zs)
      .sort();
  return ds[0] || zs;
}
const dayNet = (c, d) => Math.max(0, (tmin(seD(c, d)) - tmin(c.sb) - (c.sp || 0)) / 60);
// Angeordnete Mehrarbeit: Stunden über den Regeldienst an Tagen mit Haken „angeordnet“
function angDay(d, c, I) {
  const sh = all('shift').filter(e => e.date === d);
  if (!sh.some(e => e.ang)) return 0;
  return Math.max(0, (I[d] || 0) - (workD(d, c) ? dayNet(c, d) : 0));
}
function angSum(from, to, c, I) {
  let h = 0,
    n = 0;
  const ds = new Set(
    all('shift')
      .filter(e => e.ang && e.date >= from && e.date <= to)
      .map(e => e.date)
  );
  for (const d of ds) {
    const x = angDay(d, c, I);
    if (x > 0) {
      h += x;
      n++;
    }
  }
  return { h, n };
}
function gInfo(c, I) {
  const s = saldo(c, I),
    td = dstr(new Date()),
    mx = c.gmax ?? 45,
    mn = c.gmin ?? -10,
    me = td.slice(0, 8) + String(new Date(+td.slice(0, 4), +td.slice(5, 7), 0).getDate());
  let fc = s;
  for (let d = I[td] ? addD(td, 1) : td; d <= me; d = addD(d, 1))
    fc += (workD(d, c) ? dayNet(c, d) : 0) - sollD(d, c);
  const pd = dayNet(c) || perDay(c),
    over = Math.max(s, fc) - mx,
    fa = over > 0 ? Math.ceil(over / pd) : 0,
    end = pdate(me).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  let lv = 0,
    msg = '';
  if (s > mx) {
    lv = 2;
    msg = `Konto ${fh(s)} h – über der Grenze von +${mx} h, Prognose ${end}: ${fh(fc)} h. ${fa} FA-Tag${fa > 1 ? 'e' : ''} bis ${end} einplanen.`;
  } else if (fc > mx) {
    lv = 2;
    msg = `Prognose ${end}: ${fh(fc)} h – über der Grenze von +${mx} h. ${fa} FA-Tag${fa > 1 ? 'e' : ''} bis ${end} einplanen.`;
  } else if (s < mn) {
    lv = 2;
    msg = `Konto ${fh(s)} h – unter der Grenze von ${mn} h. Bitte Stunden aufbauen.`;
  } else if (fc > mx - 5) {
    lv = 1;
    msg = `Prognose ${end}: ${fh(fc)} h – nah an der Grenze von +${mx} h.`;
  } else if (s < mn + 2) {
    lv = 1;
    msg = `Konto ${fh(s)} h – nah an der Grenze von ${mn} h.`;
  }
  return { s, fc, mx, mn, lv, msg, end };
}
function saldo(c, I, upTo) {
  let s = c.s0 || 0;
  const td = upTo && upTo < dstr(new Date()) ? upTo : dstr(new Date()),
    zs = zStart(c);
  for (let d = kFrom(c); d <= td; d = addD(d, 1)) if (kIn(d, zs, I)) s += dayRow(d, c, I).diff;
  return s;
}
function urlaub(c) {
  const y = String(new Date().getFullYear()),
    td = dstr(new Date());
  let t = 0,
    pl = 0;
  for (const a of all('abs'))
    if (a.typ === 'Urlaub' && a.date.startsWith(y)) {
      const v = a.half ? 0.5 : 1;
      if (a.date <= td) t += v;
      else pl += v;
    }
  return { t, pl, ul: ulYear(c, y), rest: ulYear(c, y) + (c.rest || 0) - t - pl };
}
// TVöD § 26: im Eintrittsjahr 1/12 je vollem Monat, ab halbem Tag aufrunden
function ulYear(c, y) {
  const e = c.eintritt;
  if (!e || e.slice(0, 4) !== y) return c.ul;
  if (e.slice(0, 4) > y) return 0;
  const m = +e.slice(5, 7),
    full = e.slice(8) === '01' ? 13 - m : 12 - m,
    v = (c.ul * full) / 12;
  return v % 1 >= 0.5 ? Math.ceil(v) : Math.floor(v);
}
const ABK = {
  Urlaub: 'Urlaub',
  Krank: 'Krank',
  Gleittag: 'Gleit',
  Feiertag: 'Feiert.',
  Sonstiges: 'Sonst.',
  Frei: 'Frei',
  Sonntag: 'So.'
};
const liveH = () => {
  const r = run();
  return r && dstr(new Date(r.start)) === dstr(new Date())
    ? Math.max(0, (Date.now() - r.start - pauseMs(r)) / 36e5)
    : 0;
};
function renderZeit() {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    mo = monday(td),
    lv = liveH();
  let wi = 0,
    ws = 0;
  const fw = c.mod6 ? freeOf(mo) : undefined;
  document.body.classList.toggle('mod6', !!c.mod6);
  for (let i = 0; i < 7; i++) {
    const d = addD(mo, i),
      rr = dayRow(d, c, I);
    wi += rr.ist + rr.cr;
    ws += sollD(d, c);
  }
  const sal = saldo(c, I),
    u = urlaub(c),
    n = c.mod6 || c.days.includes(6) ? 6 : 5,
    WS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  let cells = '';
  for (let i = 0; i < n; i++) {
    const d = addD(mo, i),
      rr = dayRow(d, c, I),
      a = absOn(d),
      h = holName(d, c),
      fut = d > td,
      isT = d === td,
      run_ = isT && lv > 0,
      sd = sollD(d, c);
    const val = a
      ? ABK[a.typ] || a.typ
      : h
        ? 'Feiert.'
        : run_
          ? hm(rr.ist + lv)
          : rr.ist
            ? hm(rr.ist)
            : fut
              ? sd
                ? hm(sd)
                : '–'
              : sd
                ? '0:00'
                : '–';
    const bar = run_
      ? 'run'
      : !fut && (rr.ist || sd) && !(a && FREI(a.typ))
        ? rr.diff < -0.004 && !isT
          ? 'neg'
          : 'ok'
        : '';
    cells += `<button class="wcell${isT ? ' t' : ''}${a || h || (!sd && !rr.ist) ? ' off' : ''}${fut ? ' fut' : ''}" data-dedit="${d}"><small>${WS[i]}</small><small>${pdate(d).getDate()}.</small><b>${esc(val)}</b><i class="${bar}"></i></button>`;
  }
  $('#zeitCard').innerHTML = `<div class="wstrip" style="--n:${n}">${cells}</div>
  ${c.eintritt && tenure(c.eintritt) ? `<p class="note">Im Betrieb seit ${pdate(c.eintritt).toLocaleDateString('de-DE')} · ${tenure(c.eintritt)}</p>` : ''}
`;
  $('#quick').innerHTML = [
    ['tab:heute', '✓', 'Kontrolle'],
    ['fuel', '⛽', 'Tanken'],
    ['shift', '＋', 'Nachtragen'],
    ['pdf', '⎙', 'Wochen-PDF']
  ]
    .map(([k, i, l]) => `<button class="qa" data-nav="${k}"><span>${i}</span>${l}</button>`)
    .join('');
}
// ======================================================================
// 08-tage-bestaetigen-abwesenheit.js
// Tage bestätigen: Schichten, die die App ohne laufende App aus dem Dienstplan nachgetragen hat
// (unb = unbestätigt), müssen bestätigt werden. Außerdem Tag bearbeiten (dayEdit) und
// Abwesenheit eintragen (absForm – ganztägig Krank/Urlaub entfernt die automatische Schicht).
// ======================================================================

const unbAll = ym =>
  all('shift')
    .filter(e => e.unb && !lockedE(e) && (!ym || String(e.date).startsWith(ym)))
    .sort((a, b) => a.date.localeCompare(b.date));
function unbOk(e) {
  put({ ...e, unb: false, okAt: Date.now(), ts: Date.now() }, true);
}
function unbView() {
  const L = unbAll();
  if (!L.length) {
    closeSheet();
    render();
    toast('Alle Tage bestätigt');
    return;
  }
  openSheet(
    `<h2>Warst du da arbeiten?</h2><form class="f"><p class="note">Die App war an diesen Tagen zu und hat deine Schicht laut Dienstplan eingetragen.<br><b>Ja ✓</b> = ich war arbeiten. <b>Nein</b> = ändern (krank, Urlaub, frei, andere Zeiten).</p>
  <div class="card list" style="margin:0">${L.map(e => `<div class="it"><div style="white-space:nowrap"><b>${pdate(e.date).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '')}</b><div class="s">${esc(e.start)}–${esc(e.end)}</div></div><div class="v" style="white-space:nowrap"><button type="button" class="btn y sm" data-uok="${esc(e.id)}">Ja ✓</button> <button type="button" class="btn ghost sm" data-ued="${esc(e.date)}">Nein</button></div></div>`).join('')}</div>
  ${L.length > 1 ? `<button type="button" class="btn ghost" id="uAll">Alle ${L.length} Tage: Ja, war da</button>` : ''}
  <p class="note">Im Monatsbericht steht später, wann du bestätigt hast. Den Monat abschließen geht erst, wenn alle Tage bestätigt sind.</p>
  <div class="row"><button type="button" class="btn ghost" data-close>Später</button></div></form>`,
    () => {}
  );
  sheet.querySelectorAll('[data-uok]').forEach(b =>
    b.addEventListener('click', () => {
      const e = S.get(b.dataset.uok);
      if (e) unbOk(e);
      unbView();
    })
  );
  sheet
    .querySelectorAll('[data-ued]')
    .forEach(b => b.addEventListener('click', () => dayEdit(b.dataset.ued)));
  const ua = $('#uAll');
  if (ua)
    ua.onclick = () => {
      if (!ua.dataset.sure) {
        ua.dataset.sure = 1;
        ua.textContent = `Sicher? Du bestätigst ${L.length} Arbeitstage`;
        ua.classList.add('red');
        return;
      }
      L.forEach(unbOk);
      unbView();
    };
}
function dayEdit(d) {
  const c = zc(),
    sh = all('shift')
      .filter(e => e.date === d)
      .sort((a, b) => a.start.localeCompare(b.start)),
    a = absOn(d),
    h = holName(d, c),
    rr = dayRow(d, c, istMap());
  openSheet(
    `<h2>${pdate(d).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}</h2><form class="f">
  <div class="zs"><div><span>Soll</span><b>${hm(sollD(d, c))}</b></div><div><span>Ist</span><b>${hm(rr.ist + rr.cr)}</b></div><div><span>±</span><b class="${rr.diff < -0.004 ? 'neg' : 'pos'}">${d > dstr(new Date()) ? '–' : fh(rr.diff)}</b></div></div>
  ${lockedYm(d) ? '<div class="note warn">🔒 Dieser Monat ist abgeschlossen. Schichten und Abwesenheiten sind nicht mehr änderbar.</div>' : ''}
  ${h ? `<div class="note">Feiertag: ${esc(h)}</div>` : ''}
  ${a ? `<div class="card" style="margin:0"><b>${esc(a.typ === 'Frei' ? 'Freier Tag' : a.typ)}</b>${a.half ? ' (halber Tag)' : ''}${a.typ === 'Krank' ? (a.au ? ' · AU ✓' : ' · ohne AU') + (a.note ? ' · ' + esc(a.note) : '') : ''} <button type="button" class="x" data-xabs="1">entfernen</button></div>` : ''}
  <div class="card list" style="margin:0">${sh.length ? sh.map(e => `<div class="it"><div><b>${esc(e.start)}–${esc(e.end)}</b><div class="s">${e.pause || 0} min Pause${e.auto ? ' · automatisch' : ''}${e.unb ? ' · <b class="neg">nicht bestätigt</b>' : ''}${e.ang ? ' · <b>angeordnet</b>' + (e.vb ? ' (' + esc(e.vb) + ')' : '') : ''}${e.m ? ' · ' + esc(mName(e.m)) : ''}</div></div><div class="v">${f1(shiftHours(e))} h<br>${e.unb && !lockedE(e) ? `<button type="button" class="x" data-uok="${esc(e.id)}">bestätigen</button> ` : ''}<button type="button" class="x" data-es="${esc(e.id)}">ändern</button> <button type="button" class="x" data-ds="${esc(e.id)}">löschen</button></div></div>`).join('') : '<div class="empty">Keine Schicht an diesem Tag.</div>'}</div>
  <div class="row"><button type="button" class="btn y" data-add="1">${sh.length ? 'Weitere Schicht' : 'Schicht eintragen'}</button>${a ? '' : '<button type="button" class="btn ghost" data-ab="1">Abwesenheit</button>'}</div>
  <div class="row"><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  const q = x => sheet.querySelectorAll(x);
  q('[data-es]').forEach(b => b.addEventListener('click', () => shiftForm({ ...S.get(b.dataset.es) })));
  q('[data-uok]').forEach(b =>
    b.addEventListener('click', () => {
      const e = S.get(b.dataset.uok);
      if (e) unbOk(e);
      toast('Bestätigt');
      dayEdit(d);
    })
  );
  q('[data-ds]').forEach(b =>
    b.addEventListener('click', () => {
      const old = S.get(b.dataset.ds);
      del(b.dataset.ds);
      toast('Schicht gelöscht', () => put(old));
      dayEdit(d);
    })
  );
  q('[data-add]').forEach(b =>
    b.addEventListener('click', () =>
      shiftForm({ add: 1, date: d, start: c.sb, end: seD(c, d), pause: c.sp, m: (curM() || {}).id })
    )
  );
  q('[data-ab]').forEach(b => b.addEventListener('click', () => absForm(d)));
  q('[data-xabs]').forEach(b =>
    b.addEventListener('click', () => {
      del('a-' + d);
      toast('Abwesenheit entfernt');
      dayEdit(d);
    })
  );
}
function absForm(pre) {
  const td = typeof pre === 'string' ? pre : dstr(new Date());
  openSheet(
    `<h2>Abwesenheit eintragen</h2><form class="f"><label>Art<select name="typ">${ABS.map(x => `<option>${x}</option>`).join('')}</select></label>
  <div class="g2"><label>Von<input type="date" name="von" value="${td}" required></label><label>Bis<input type="date" name="bis" value="${td}" required></label></div>
  <label class="cb"><input type="checkbox" name="half"> Halber Tag</label>
  <p class="note">Freie Tage und Feiertage werden übersprungen. Urlaub, Krank und Sonstiges zählen als erfüllte Sollzeit. Ein Gleittag geht vom Gleitzeitkonto ab.</p>${btns('Speichern')}</form>`,
    d => {
      if (d.bis < d.von) {
        toast('„Bis“ liegt vor „Von“');
        return false;
      }
      const c = zc();
      let n = 0;
      for (let x = d.von; x <= d.bis; x = addD(x, 1)) {
        if (!c.days.includes(pdate(x).getDay()) || (d.typ !== 'Feiertag' && holName(x, c))) continue;
        put({ id: 'a-' + x, kind: 'abs', date: x, typ: d.typ, half: !!d.half, ts: Date.now() }, true);
        if (!d.half) for (const e of all('shift')) if (e.date === x && e.auto && !lockedE(e)) del(e.id);
        n++;
      }
      render();
      toast(n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} eingetragen` : 'Keine Arbeitstage im Zeitraum');
    }
  );
}
// ======================================================================
// 09-zeitkonto-ansichten.js
// Ansichten zum Zeitkonto: Monatskonto (kontoView) und Einrichtung der Arbeitszeit (zeitSet).
// ======================================================================

let kMon = null;
function kontoView() {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    zs = zStart(c);
  kMon = kMon || td.slice(0, 7);
  const [y, m] = kMon.split('-').map(Number),
    first = kMon + '-01',
    n = new Date(y, m, 0).getDate();
  let rows = '',
    ts = 0,
    ti = 0,
    tdf = 0,
    msoll = 0;
  for (let i = 0; i < n; i++) {
    const d = addD(first, i);
    if (kIn(d, zs, I) || d > td) msoll += sollD(d, c);
  }
  for (let i = 0; i < n; i++) {
    const d = addD(first, i),
      r = dayRow(d, c, I),
      fut = d > td,
      pre = !kIn(d, zs, I);
    if (!r.soll && !r.ist && !r.a && !r.h && !sollD(d, c)) continue;
    if (!fut && !pre) {
      ts += r.soll;
      ti += r.ist + r.cr;
      tdf += r.diff;
    }
    const info = [
      r.h || '',
      angDay(d, c, I) > 0 ? 'angeordnet +' + hm(angDay(d, c, I)) : '',
      r.a
        ? `${r.a.typ}${r.a.half ? ' ½' : ''} <button type="button" class="x" data-dabs="${d}">entfernen</button>`
        : ''
    ]
      .filter(Boolean)
      .join(' · ');
    rows += `<tr class="${fut || pre ? 'fut' : ''}"><td><button type="button" class="x" data-kd="${d}">${pdate(d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</button></td><td>${info}</td><td>${hm(r.soll)}</td><td>${r.ist ? hm(r.ist) : ''}</td><td class="${r.diff < -0.004 ? 'neg' : 'pos'}">${fut || pre ? '' : fh(r.diff)}</td></tr>`;
  }
  openSheet(
    `<form class="f"><div class="daynav" style="margin:0"><button type="button" class="btn ghost sm" data-km="-1" aria-label="Vormonat">‹</button><h2 style="margin:0;text-align:center">${pdate(first).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h2><button type="button" class="btn ghost sm" data-km="1" aria-label="Folgemonat">›</button></div>
  <div class="zs"><div><span>Soll bis heute</span><b>${hm(ts)}</b><small>Monat: ${hm(msoll)} h</small></div><div><span>Ist inkl. Urlaub/Krank</span><b>${hm(ti)}</b></div><div><span>Monat ±</span><b class="${tdf < -0.004 ? 'neg' : 'pos'}">${fh(tdf)}</b></div></div>
  ${(() => {
    const g = gInfo(c, I);
    return `<div class="note${g.lv ? ' warn' : ''}">${g.msg ? esc(g.msg) + '<br>' : ''}Prognose ${g.end}: <b>${fh(g.fc)} h</b> · Grenzen +${g.mx} / ${g.mn} h</div>`;
  })()}${(() => {
    const A = angSum(first, addD(first, n - 1), c, I);
    return A.h
      ? `<div class="note">Angeordnete Mehrarbeit im Monat: <b>${hm(A.h)} h</b> an ${A.n} Tag${A.n > 1 ? 'en' : ''} – steckt im Konto. Wird sie ausgezahlt statt abgebummelt, gibt es 30 % Zuschlag (§ 8 TVöD).</div>`
      : '';
  })()}<div class="note">Gleitzeitkonto gesamt: <b>${fh(saldo(c, I))} h</b> · Konto ab ${pdate(zs).toLocaleDateString('de-DE')}${kFrom(c) < zs ? ', frühere Tage mit Eintrag zählen mit' : ''}</div>
  <div class="scroll"><table class="kt"><thead><tr><th>Tag</th><th>Info</th><th>Soll</th><th>Ist</th><th>±</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Keine Arbeitstage</td></tr>'}</tbody></table></div>
  <div class="row"><button type="button" class="btn y" id="kMn">📄 Monatsbericht</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  $('#kMn').onclick = () => mnView(kMon);
  sheet.querySelectorAll('[data-km]').forEach(b =>
    b.addEventListener('click', () => {
      const dt = new Date(y, m - 1 + +b.dataset.km, 1);
      kMon = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
      kontoView();
    })
  );
  sheet.querySelectorAll('[data-kd]').forEach(b => b.addEventListener('click', () => dayEdit(b.dataset.kd)));
  sheet.querySelectorAll('[data-dabs]').forEach(b =>
    b.addEventListener('click', () => {
      del('a-' + b.dataset.dabs);
      toast('Abwesenheit entfernt');
      kontoView();
    })
  );
}
function zeitSet(first) {
  const c = zc();
  openSheet(
    `<h2>${first ? 'Einrichtung – deine Arbeitszeit' : 'Arbeitszeit'}</h2><form class="f">
  ${first ? '<p class="note">Einmal ausfüllen – danach läuft die Zeiterfassung automatisch. Alles lässt sich später ändern: unten auf „Zeit“ → „Arbeitszeit“.</p>' : ''}
  <label>Dein Vorname (für die Begrüßung)<input name="name" value="${esc(c.name || '')}" autocomplete="given-name"></label>
  <h3>Vertrag</h3><div class="g2"><label>Wochenstunden laut Vertrag<input name="wh" inputmode="decimal" value="${inV(c.wh)}" required></label><label>Urlaubstage pro Jahr<input name="ul" inputmode="decimal" value="${inV(c.ul)}"></label></div>
  <div class="g2"><label>Gleitzeit max. Plus (h)<input name="gmax" inputmode="decimal" value="${inV(c.gmax ?? 45)}"></label><label>Gleitzeit max. Minus (h)<input name="gmin" inputmode="decimal" value="${inV(Math.abs(c.gmin ?? -10))}"></label></div>
  <label>Im Betrieb seit (Eintrittsdatum)<input type="date" name="eintritt" value="${esc(c.eintritt || '')}"></label><div class="note" id="tenHint" style="margin-top:-6px"></div>
  <label>Arbeitswoche<select name="wm"><option value="5"${!c.mod6 ? ' selected' : ''}>Montag bis Freitag</option><option value="6"${c.mod6 ? ' selected' : ''}>Montag bis Samstag laut Dienstplan</option></select></label>
  <label>Soll-Stunden rechnen<select name="model"><option value="monat"${monat(c) ? ' selected' : ''}>Monats-Soll: Mo–Fr × Wochenstunden/5 (TVöD)</option><option value="woche"${!monat(c) ? ' selected' : ''}>Nur an geplanten Arbeitstagen</option></select></label>
  <p class="note" style="margin-top:-6px">Monats-Soll: Das Soll steht nach Kalender fest. Freie Tage laut Plan senken es nicht – die längeren Arbeitstage und Samstage gleichen sie aus. Urlaub und Krank zählen Mo–Fr mit dem Tages-Soll.</p>
  <label class="cb"><input type="checkbox" name="tvf"${c.tvf !== false ? ' checked' : ''}> 24.12. und 31.12. frei wie Feiertag (TVöD § 6 Abs. 3)</label>
  <h3>Stempelzeiten</h3><div class="g2">${timeIn('sb', 'Arbeitsbeginn (Kommen)', c.sb, 1)}${timeIn('se', 'Arbeitsende (Gehen)', c.se, 1)}</div>
  <div class="g2">${timeIn('sse', 'Samstag Arbeitsende', c.sse || ZD.sse, 1)}<p class="note" style="margin:auto 0 6px">Gilt nur samstags (Beginn und Pause wie unter der Woche).</p></div>
  <div class="g2">${timeIn('ps', 'Pause ab', c.ps || '12:30')}<label>Pause (Minuten)<input name="sp" inputmode="numeric" value="${c.sp}"></label></div>
  <p class="note" style="margin-top:-6px">Die Pause liegt <b>innerhalb</b> von Kommen und Gehen – Feierabend bleibt trotzdem um die Gehen-Zeit. Gezählt wird Gehen − Kommen − Pause.</p>
  <div class="card" id="zCalc" style="margin:0"></div>
  <label class="cb"><input type="checkbox" name="auto"${c.auto !== false ? ' checked' : ''}> Schicht automatisch starten und beenden</label>
  <p class="note" style="margin-top:-6px">An Arbeitstagen startet die Schicht um Arbeitsbeginn, die Pause läuft automatisch, und um Arbeitsende wird die Schicht gespeichert. Nicht an Urlaub, Krank, freien Tagen und Feiertagen. Alles lässt sich nachträglich ändern.</p>
  ${typeof cloudOn !== 'undefined' && cloudOn ? '<label class="cb"><input type="checkbox" name="push" checked> Push-Zeiten anpassen (je 5 min vor Beginn, Pause und Feierabend)</label>' : ''}
  <h3>Zeitkonto</h3><div class="g2"><label>Resturlaub Vorjahr<input name="rest" inputmode="decimal" value="${inV(c.rest)}"></label><label>Feiertage<select name="fs"><option value="NRW"${c.fs === 'NRW' ? ' selected' : ''}>NRW automatisch</option><option value=""${c.fs !== 'NRW' ? ' selected' : ''}>selbst eintragen</option></select></label></div>
  <div class="g2"><label>Zeitkonto zählt ab<input type="date" name="start" value="${c.start || zStart(c)}"></label><label>Startsaldo in h (z. B. 12,5 oder -3)<input name="s0" value="${inV(c.s0)}"></label></div>
  ${btns(first ? 'Fertig – loslegen' : 'Speichern')}</form>`,
    d => {
      const mod6 = d.wm === '6',
        days = mod6 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5],
        auto = !!d.auto;
      if (tmin(d.se) <= tmin(d.sb)) {
        toast('Arbeitsende muss nach Arbeitsbeginn liegen');
        return false;
      }
      if (d.eintritt && d.start && d.start < d.eintritt) d.start = d.eintritt;
      put(
        {
          id: 'zeit',
          kind: 'zcfg',
          gmax: Math.abs(num(d.gmax) ?? 45),
          gmin: -Math.abs(num(d.gmin) ?? 10),
          model: d.model === 'woche' ? 'woche' : 'monat',
          tvf: !!d.tvf,
          name: (d.name || '').trim(),
          eintritt: d.eintritt || '',
          wh: num(d.wh) || 0,
          ul: num(d.ul) || 0,
          rest: num(d.rest) || 0,
          days,
          mod6,
          fs: d.fs,
          start: d.start || '',
          s0: num(String(d.s0 || '').replace('−', '-')) || 0,
          sb: d.sb || ZD.sb,
          se: d.se || ZD.se,
          sse: d.sse || ZD.sse,
          sp: parseInt(d.sp) || 0,
          ps: d.ps || '',
          auto,
          setup: true,
          ts: Date.now()
        },
        true
      );
      if (auto) {
        const td0 = dstr(new Date()),
          st0 = d.start && d.start < td0 ? d.start : td0,
          A0 = S.get('auto');
        if (!A0 || !c.auto || !c.setup)
          put(
            {
              id: 'auto',
              kind: 'autost',
              v: 2,
              until: addD(st0 < addD(td0, -31) ? addD(td0, -31) : st0, -1),
              runDay: (A0 && A0.runDay) || '',
              ts: Date.now()
            },
            true
          );
      }
      if (d.push) {
        const P = pushCfg(),
          T = { start: addMin(d.sb, -5), pause: d.ps ? addMin(d.ps, -5) : P[1].t, end: addMin(d.se, -5) };
        put(
          {
            id: 'push',
            kind: 'pcfg',
            v: 3,
            ts: Date.now(),
            items: pushSa(
              P.map(p => ({ id: p.id, title: p.title, on: p.on, t: T[p.id] || p.t, body: p.body, days })),
              { ...c, days, sse: d.sse || ZD.sse }
            )
          },
          true
        );
      }
      render();
      toast(first ? 'Eingerichtet – los geht’s' : 'Arbeitszeit gespeichert');
      setTimeout(() => {
        autoRun();
        maybeFree();
      }, 400);
    }
  );
  const f = sheet.querySelector('form'),
    calc = () => {
      const v = n => f.elements.namedItem(n).value,
        brut = (tmin(v('se')) - tmin(v('sb'))) / 60,
        sp = parseInt(v('sp')) || 0,
        net = brut - sp / 60,
        wd = 5,
        wh = num(v('wh')) || 0,
        diff = net * wd - wh;
      const lawP = arbzgPause(net);
      $('#zCalc').innerHTML =
        brut > 0
          ? `<div class="zs"><div><span>Arbeit pro Tag</span><b>${hm(net)}</b></div><div><span>pro Woche (5 Tage)</span><b>${hm(net * wd)}</b></div><div><span>zum Vertrag</span><b class="${diff < -0.004 ? 'neg' : 'pos'}">${fh(diff)}</b></div></div>
      ${sp < lawP ? `<div class="note neg">Laut Arbeitszeitgesetz brauchst du bei ${hm(net)} h Arbeit mindestens ${lawP} min Pause.</div>` : ''}<div class="note">Pause wird abgezogen, die Rüstzeit am Abend zählt als Arbeitszeit, weil sie in der Stempelzeit liegt.</div>`
          : '';
    };
  const ten = () => {
    const e = f.eintritt.value,
      y = String(new Date().getFullYear());
    $('#tenHint').textContent = !e
      ? ''
      : e > dstr(new Date())
        ? 'Eintritt liegt in der Zukunft – vorher zählt kein Soll.'
        : 'Betriebszugehörigkeit: ' +
          (tenure(e) || 'unter 1 Monat') +
          (e.slice(0, 4) === y
            ? ` · Urlaub ${y} anteilig: ${ulYear({ ul: num(f.ul.value) || 0, eintritt: e }, y)} Tage (1/12 je vollem Monat)`
            : '') +
          (f.start.value && f.start.value < e ? ' · Zeitkonto beginnt dann ab Eintritt' : '');
  };
  f.addEventListener('input', calc);
  f.addEventListener('change', calc);
  f.addEventListener('change', ten);
  f.ul.addEventListener('input', ten);
  calc();
  ten();
}
// ======================================================================
// 10-freier-tag.js
// Freier Tag pro Woche (Mo–Sa-Woche).
// ======================================================================

// ----- Freier Tag pro Woche (Mo–Sa-Woche) -----
const freeOf = mo => {
  const w = S.get('fw-' + mo);
  if (w) return w.day || null;
  for (let i = 0; i < 6; i++) {
    const a = absOn(addD(mo, i));
    if (a && a.typ === 'Frei') return addD(mo, i);
  }
  return undefined;
};
function setFree(mo, dayStr) {
  for (let i = 0; i < 6; i++) {
    const d = addD(mo, i),
      a = absOn(d);
    if (a && a.typ === 'Frei') del('a-' + d);
  }
  if (dayStr) {
    if (absOn(dayStr)) toast('An dem Tag ist schon ' + absOn(dayStr).typ + ' eingetragen');
    else
      put({ id: 'a-' + dayStr, kind: 'abs', date: dayStr, typ: 'Frei', half: false, ts: Date.now() }, true);
    const r = run();
    if (r && r.auto && dstr(new Date(r.start)) === dayStr) del('run');
    const sa = S.get('sa-' + dayStr);
    if (sa && sa.auto) del('sa-' + dayStr);
  }
  put({ id: 'fw-' + mo, kind: 'fwk', day: dayStr || null, ts: Date.now() });
}
// ======================================================================
// 11-dienstplan.js
// Dienstplan per Foto, Teil 1: Typen, Einsatzorte (EINS), Plan je Tag (planOn),
// Bild laden und Farben der Zellen auswerten (läuft nur auf dem Handy).
// ======================================================================

// ----- Dienstplan per Foto -----
const RTYP = ['Arbeit', 'Frei', 'Sonntag', 'Gleittag', 'Urlaub', 'Krank', 'Sonstiges', '–'];
const EINS = {
    MVA: 'Müllverbrennungsanlage',
    RL: 'Radlader',
    BR: 'Brecher',
    WA: 'Waage',
    LKW: 'LKW fahren zur MVA',
    'LKW/MVA': 'LKW fahren zur MVA'
  },
  EINT = { RL: 'Radlader', BR: 'Brecher', LKW: 'LKW', 'LKW/MVA': 'LKW' },
  typM = c => (EINT[c] && (machines().find(m => m.typ === EINT[c]) || {}).id) || null,
  EIN_DEF = () =>
    ['MVA', 'RL', 'BR', 'WA', 'LKW', 'LKW/MVA'].map(c => ({ code: c, typ: 'Arbeit', m: typM(c) }));
const plLbl = pl =>
  pl && pl.m && S.get(pl.m) ? S.get(pl.m).name : pl && pl.ein && EINS[pl.ein] ? pl.ein : 'Arbeit';
const rcfg = () => {
  const r = S.get('rcfg');
  if (r) {
    const D = EIN_DEF(),
      add = D.filter(e => !r.codes.some(k => k.code.toUpperCase() === e.code)),
      fix = r.codes.map(k =>
        EINT[k.code.toUpperCase()] && !k.m && k.typ === 'Arbeit' ? { ...k, m: typM(k.code.toUpperCase()) } : k
      );
    return { ...r, codes: [...fix, ...add] };
  }
  const bg = machines().find(m => m.typ === 'Bagger') || machines()[0];
  return {
    id: 'rcfg',
    kind: 'rcfg',
    name: '',
    codes: [
      { code: 'B', typ: 'Arbeit', m: bg ? bg.id : null },
      { code: 'FA', typ: 'Gleittag', m: null },
      ...EIN_DEF()
    ]
  };
};
const planOn = d => S.get('pl-' + d);
// --- Auswertung auf dem Handy: Farben der Zellen in deiner Zeile, ohne Server, ohne Kosten ---
function rgbCls(r, g, b) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    v = mx / 255,
    s = mx ? (mx - mn) / mx : 0;
  let h = 0;
  if (mx !== mn) {
    h =
      mx === r
        ? 60 * ((g - b) / (mx - mn))
        : mx === g
          ? 60 * (2 + (b - r) / (mx - mn))
          : 60 * (4 + (r - g) / (mx - mn));
    if (h < 0) h += 360;
  }
  if (v < 0.35) return 'dunkel';
  if (s < 0.14) return v > 0.82 ? 'keine' : 'grau';
  if (h < 16 || h >= 340) return 'rot';
  if (h < 70) return s > 0.45 ? 'orange' : 'gelb';
  if (h < 170) return 'grün';
  if (h < 265) return s > 0.6 ? 'hellblau' : 'blau';
  return 'andere';
}
function loadImg(file, max = 1800) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file),
      im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)),
        cv = document.createElement('canvas');
      cv.width = Math.round(im.width * k);
      cv.height = Math.round(im.height * k);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(u);
      res(cv);
    };
    im.onerror = () => {
      URL.revokeObjectURL(u);
      rej(new Error('Bild konnte nicht gelesen werden'));
    };
    im.src = u;
  });
}
// Zwei Tipps: Mitte deines Montag-Felds und deines Sonntag-Felds. Dazwischen liegen 5 Tage in gleichen Schritten;
// geht auch bei schiefen oder unscharfen Fotos, weil nur Farbflächen gelesen werden, keine Linien.
function rosterCells(cv, a, b, xs) {
  const w = cv.width,
    h = cv.height,
    ctx = cv.getContext('2d'),
    D = ctx.getImageData(0, 0, w, h).data;
  const cl = (x, y) => {
    x = Math.max(0, Math.min(w - 1, Math.round(x)));
    y = Math.max(0, Math.min(h - 1, Math.round(y)));
    const i = (y * w + x) * 4;
    return rgbCls(D[i], D[i + 1], D[i + 2]);
  };
  const lu = (x, y) => {
    x = Math.max(0, Math.min(w - 1, Math.round(x)));
    y = Math.max(0, Math.min(h - 1, Math.round(y)));
    const i = (y * w + x) * 4;
    return 0.299 * D[i] + 0.587 * D[i + 1] + 0.114 * D[i + 2];
  };
  const dx = (b.x - a.x) / 6,
    dy = (b.y - a.y) / 6,
    step = Math.hypot(dx, dy),
    XS = xs || [0, 1, 2, 3, 4, 5, 6].map(i => a.x + dx * i),
    cw = i => (xs ? Math.min(...[xs[i] - xs[i - 1], xs[i + 1] - xs[i]].filter(v => v > 0)) : step);
  if (step < 8)
    return { err: 'Die zwei Tipps liegen zu dicht beieinander. Tipp auf Montag und dann auf Sonntag.' };
  if (Math.abs(dy) > Math.abs(dx) * 0.3)
    return { err: 'Montag und Sonntag liegen nicht in einer Zeile. Tipp bitte beide in deiner Zeile an.' };
  // Zeilenhöhe: vom Montag-Feld nach oben/unten, bis die Farbe wechselt
  const c0 = cl(a.x, a.y);
  let up = 0,
    dn = 0;
  const cap = step * 0.6;
  if (c0 !== 'keine' && c0 !== 'grau' && c0 !== 'dunkel') {
    const ref = lu(a.x, a.y),
      same = y =>
        [-0.3, -0.15, 0, 0.15, 0.3].filter(
          o => cl(a.x + o * step, y) === c0 && lu(a.x + o * step, y) > ref - 22
        ).length >= 3;
    while (up < cap && same(a.y - up - 1)) up++;
    while (dn < cap && same(a.y + dn + 1)) dn++;
  }
  let rh = up + dn + 1;
  if (rh < step * 0.1 || rh >= cap * 2 - 2) rh = step * 0.25;
  const cells = [];
  for (let i = 0; i < 7; i++) {
    const cx = XS[i],
      cy = a.y + dy * i,
      cnt = {},
      rx = Math.min(step, cw(i)) * 0.28,
      ry = rh * 0.28;
    for (let y = cy - ry; y <= cy + ry; y += Math.max(1, ry / 6))
      for (let x = cx - rx; x <= cx + rx; x += Math.max(1, rx / 10)) {
        const c = cl(x, y);
        if (c !== 'dunkel') cnt[c] = (cnt[c] || 0) + 1;
      }
    let col = Object.entries(cnt).sort((p, q) => q[1] - p[1]);
    col = col.length
      ? col[0][0] === 'grau' && col[1] && col[1][1] > col[0][1] * 0.5
        ? col[1][0]
        : col[0][0]
      : 'keine';
    const t = document.createElement('canvas'),
      th = 40;
    t.width = Math.max(8, Math.round((step / rh) * th));
    t.height = th;
    t.getContext('2d').drawImage(cv, cx - cw(i) / 2, cy - rh / 2, cw(i), rh, 0, 0, t.width, th);
    cells.push({
      cx,
      cy,
      w: cw(i),
      h: rh,
      color: col === 'grau' ? 'keine' : col,
      thumb: t.toDataURL('image/png')
    });
  }
  return { cells };
}
// ======================================================================
// 12-dienstplan-texterkennung.js
// Dienstplan per Foto, Teil 2: Texterkennung (Tesseract) findet Datumszeile, deinen Namen und
// die Kürzel; Formular zum Einlesen, Prüfen und Übernehmen (rosterForm/rosterReview/rosterApply).
// ======================================================================

// ----- Dienstplan automatisch: Texterkennung (Tesseract, läuft auf dem Handy) findet Kopfzeile mit Datum und deine Zeile über den Namen -----
let ocrW = null;
async function ocrWorker(prog) {
  if (ocrW) return ocrW;
  if (!window.Tesseract)
    await new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'ocr/tesseract.min.js';
      s.onload = res;
      s.onerror = () => rej(new Error('Texterkennung konnte nicht geladen werden – Internet an?'));
      document.head.appendChild(s);
    });
  const base = new URL('ocr/', location.href).href;
  ocrW = await Tesseract.createWorker('deu', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base,
    langPath: base,
    gzip: true,
    logger: m => {
      if (prog && m && m.status) prog(m);
    }
  });
  return ocrW;
}
const nrm = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z]/g, '');
function lev(a, b) {
  const m = a.length,
    n = b.length;
  if (!m || !n) return m || n;
  let p = [...Array(n + 1).keys()];
  for (let i = 1; i <= m; i++) {
    const c = [i];
    for (let j = 1; j <= n; j++)
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[n];
}
const MONS = {
  jan: 0,
  feb: 1,
  mar: 2,
  mrz: 2,
  apr: 3,
  mai: 4,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  okt: 9,
  oct: 9,
  nov: 10,
  dez: 11,
  dec: 11
};
function ocrWords(data) {
  const W = [];
  for (const b of data.blocks || [])
    for (const p of b.paragraphs || [])
      for (const l of p.lines || [])
        for (const w of l.words || []) {
          const t = (w.text || '').trim();
          if (t)
            W.push({
              t,
              x0: w.bbox.x0,
              y0: w.bbox.y0,
              x1: w.bbox.x1,
              y1: w.bbox.y1,
              cy: (w.bbox.y0 + w.bbox.y1) / 2,
              h: w.bbox.y1 - w.bbox.y0,
              c: w.confidence
            });
        }
  return W;
}
// Kopfzeile: 7 Tage mit Datum (7. Dez. / 07.12. / 07.12.2026) -> Montag + Spaltenmitten
function rosterHead(W) {
  const D = [];
  for (let i = 0; i < W.length; i++) {
    const w = W[i];
    let m,
      day,
      mon,
      x1 = w.x1;
    if ((m = w.t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})?$/))) {
      day = +m[1];
      mon = +m[2] - 1;
    } else if ((m = w.t.match(/^(\d{1,2})\.?([A-Za-zä]{3,})\.?$/))) {
      day = +m[1];
      mon = MONS[nrm(m[2]).slice(0, 3)];
    } else if (
      (m = w.t.match(/^(\d{1,2})\.$/)) &&
      W[i + 1] &&
      /^[A-Za-zä]{3,}\.?$/.test(W[i + 1].t) &&
      Math.abs(W[i + 1].y0 - w.y0) < Math.max(6, w.h) &&
      W[i + 1].x0 - w.x1 < Math.max(12, w.h * 2)
    ) {
      day = +m[1];
      mon = MONS[nrm(W[i + 1].t).slice(0, 3)];
      x1 = W[i + 1].x1;
    }
    if (day >= 1 && day <= 31 && mon >= 0 && mon <= 11)
      D.push({ day, mon, cx: (w.x0 + x1) / 2, cy: w.cy, h: Math.min(w.h, 40) });
  }
  const rows = [];
  for (const d of D) {
    const r = rows.find(r => Math.abs(r[0].cy - d.cy) < Math.max(8, d.h));
    if (r) r.push(d);
    else rows.push([d]);
  }
  const now = new Date();
  for (const r of rows.sort((a, b) => a[0].cy - b[0].cy)) {
    if (r.length < 4) continue;
    r.sort((a, b) => a.cx - b.cx);
    const best = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]
      .map(y => new Date(y, r[0].mon, r[0].day))
      .sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
    const dt = r.map(d => {
      let y = best.getFullYear();
      if (d.mon < r[0].mon) y++;
      return dstr(new Date(y, d.mon, d.day));
    });
    let ok = true;
    for (let i = 1; i < dt.length; i++)
      if (dt[i] <= dt[i - 1] || (pdate(dt[i]) - pdate(dt[i - 1])) / 864e5 > 2) ok = false;
    if (!ok) continue;
    const mo = monday(dt[0]);
    const pts = dt
      .map((d, i) => ({ o: Math.round((pdate(d) - pdate(mo)) / 864e5), x: r[i].cx }))
      .filter(p => p.o >= 0 && p.o < 7);
    if (pts.length < 4) continue;
    // fehlende Spalten über die Abstände ergänzen
    const xs = [...Array(7)].map((_, o) => {
      const e = pts.find(p => p.o === o);
      if (e) return e.x;
      const l = [...pts].filter(p => p.o < o).pop(),
        g = pts.find(p => p.o > o),
        sp = (pts[pts.length - 1].x - pts[0].x) / Math.max(1, pts[pts.length - 1].o - pts[0].o);
      return l && g
        ? l.x + ((g.x - l.x) * (o - l.o)) / (g.o - l.o)
        : l
          ? l.x + sp * (o - l.o)
          : g.x - sp * (g.o - o);
    });
    return { mo, xs, y: r[0].cy };
  }
  return null;
}
// Namen links der Montags-Spalte, zeilenweise
function rosterNames(W, H) {
  const sp = (H.xs[6] - H.xs[0]) / 6,
    lim = H.xs[0] - sp * 0.45,
    L = [];
  for (const w of W) {
    if (w.x1 > lim || w.cy <= H.y + 4) continue;
    const l = L.find(l => Math.abs(l.cy - w.cy) < Math.max(6, Math.min(w.h, 20) * 0.7));
    if (l) {
      l.w.push(w);
    } else L.push({ cy: w.cy, w: [w] });
  }
  return L.map(l => {
    l.w.sort((a, b) => a.x0 - b.x0);
    const t = l.w
        .map(w => w.t)
        .join(' ')
        .replace(/[|\[\]]/g, '')
        .trim(),
      toks = l.w.map(w => nrm(w.t)).filter(x => x.length >= 3);
    return { cy: l.cy, t, toks, ini: l.w.map(w => nrm(w.t)).filter(x => x.length === 1) };
  }).filter(
    l =>
      l.toks.length &&
      /[A-Za-zÄÖÜäöü]{3}/.test(l.t) &&
      !/^(kw|ger.tef|aushilf|schadstoff|name|mitarbeiter)/i.test(nrm(l.t))
  );
}
function rosterFind(names, me) {
  const T = String(me || '')
      .split(/[\s,]+/)
      .map(nrm)
      .filter(Boolean),
    sur = T.filter(x => x.length >= 3).sort((a, b) => b.length - a.length)[0],
    ini = T.find(x => x.length === 1);
  if (!sur) return null;
  const tol = Math.max(1, Math.round(sur.length / 5)),
    hit = names.filter(n => n.toks.some(t => lev(t, sur) <= tol));
  if (hit.length === 1) return hit[0];
  if (hit.length > 1 && ini) {
    const h2 = hit.filter(n => n.ini.includes(ini) || n.toks.some(t => t[0] === ini && t.length < 3));
    if (h2.length === 1) return h2[0];
  }
  return null;
}
// Kürzel im Feld lesen (z. B. B, RL, LKW, FA) – nur wenn sicher erkannt
async function cellCode(w, cv, k) {
  const t = document.createElement('canvas'),
    s = Math.max(1, 60 / k.h);
  t.width = Math.round(k.w * 0.9 * s);
  t.height = Math.round(k.h * s);
  const x = t.getContext('2d');
  x.drawImage(cv, k.cx - k.w * 0.45, k.cy - k.h / 2, k.w * 0.9, k.h, 0, 0, t.width, t.height);
  const im = x.getImageData(0, 0, t.width, t.height),
    d = im.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const th = sum / (d.length / 4) - 45;
  const W2 = t.width,
    H2 = t.height,
    bk = new Uint8Array(W2 * H2);
  for (let i = 0; i < bk.length; i++) {
    const j = i * 4;
    bk[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2] < th ? 1 : 0;
  }
  // Gitterlinien entfernen: Zeilen/Spalten, die fast durchgehend dunkel sind
  for (let y = 0; y < H2; y++) {
    let n = 0;
    for (let x2 = 0; x2 < W2; x2++) n += bk[y * W2 + x2];
    if (n > W2 * 0.6) for (let x2 = 0; x2 < W2; x2++) bk[y * W2 + x2] = 0;
  }
  for (let x2 = 0; x2 < W2; x2++) {
    let n = 0;
    for (let y = 0; y < H2; y++) n += bk[y * W2 + x2];
    if (n > H2 * 0.6) for (let y = 0; y < H2; y++) bk[y * W2 + x2] = 0;
  }
  for (let i = 0; i < bk.length; i++) {
    const j = i * 4;
    d[j] = d[j + 1] = d[j + 2] = bk[i] ? 0 : 255;
  }
  x.putImageData(im, 0, 0);
  const { data } = await w.recognize(t);
  const s2 = (data.text || '').replace(/\s+/g, '').toUpperCase();
  return data.confidence >= 70 && /^[A-Z]{1,4}(\/[A-Z]{1,4})?\??$/.test(s2) ? s2 : '';
}
async function rosterAuto(cv, wkSel, msg) {
  const R = rcfg();
  msg('Texterkennung wird geladen …');
  const w = await ocrWorker(m => {
    if (m.status === 'recognizing text') msg(`Plan wird gelesen … ${Math.round((m.progress || 0) * 100)} %`);
    else if (/load/i.test(m.status)) msg('Texterkennung wird geladen (nur beim ersten Mal, ca. 9 MB) …');
  });
  await w.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' });
  const { data } = await w.recognize(cv, {}, { blocks: true }),
    W = ocrWords(data),
    H = rosterHead(W);
  if (!H) return { err: 'Kopfzeile mit Datum nicht gefunden.' };
  const names = rosterNames(W, H);
  let row = rosterFind(names, R.name);
  if (!row) {
    row = await new Promise(res => {
      openSheet(
        `<h2>Welche Zeile bist du?</h2><form class="f"><p class="note">${R.name ? `„${esc(R.name)}“ habe ich nicht sicher gefunden. ` : ''}Einmal antippen – ab dann findet die App dich automatisch.</p>
      <div class="card list" style="margin:0">${names.map((n, i) => `<button type="button" class="it" data-nm="${i}" style="width:100%;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer"><div>${esc(n.t)}</div><div class="v">›</div></button>`).join('') || '<div class="empty">Keine Namen erkannt.</div>'}</div>
      <div class="row"><button type="button" class="btn ghost" id="nmTap">Zeile selbst antippen</button></div></form>`,
        () => {}
      );
      sheet.querySelectorAll('[data-nm]').forEach(b =>
        b.addEventListener('click', () => {
          const n = names[+b.dataset.nm];
          put({ ...rcfg(), name: n.t, ts: Date.now() }, true);
          res(n);
        })
      );
      $('#nmTap').onclick = () => res(null);
    });
    if (!row) return { err: '', pick: true, wk: H.mo };
  }
  const res = rosterCells(cv, { x: H.xs[0], y: row.cy }, { x: H.xs[6], y: row.cy }, H.xs);
  if (res.err) return { err: res.err, wk: H.mo };
  msg('Kürzel werden gelesen …');
  await w.setParameters({
    tessedit_pageseg_mode: '7',
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ/?'
  });
  for (const k of res.cells) {
    try {
      k.code =
        k.color === 'keine' || k.color === 'grün' || k.color === 'rot' || k.color === 'orange'
          ? ''
          : await cellCode(w, cv, k);
    } catch (e) {
      k.code = '';
    }
  }
  await w.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' });
  const D = rosterData(res, H.mo);
  D.person = row.t;
  D.notes =
    wkSel && wkSel !== H.mo ? `Woche aus dem Plan erkannt: KW ${kw(H.mo)} (nicht die ausgewählte).` : '';
  return { data: D };
}
function rosterForm() {
  const R = rcfg(),
    td = dstr(new Date()),
    wd = pdate(td).getDay(),
    mo = monday(td),
    def = wd === 0 || wd >= 5 ? addD(mo, 7) : mo;
  const wk = [-7, 0, 7, 14, 21].map(o => addD(mo, o));
  openSheet(
    `<h2>Dienstplan einlesen</h2><form class="f">
  <p class="note">Lade den Plan hoch, z. B. das Bild aus der WhatsApp-Gruppe. Die App liest Datum und deinen Namen selbst – direkt auf deinem Handy, kostenlos, das Bild verlässt das Gerät nicht.</p>
  <label>Welche Woche zeigt der Plan?<select name="wk">${wk.map(d => `<option value="${d}"${d === def ? ' selected' : ''}>KW ${kw(d)} · ${pdate(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}–${pdate(addD(d, 6)).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}${d === mo ? ' (diese Woche)' : d === addD(mo, 7) ? ' (nächste Woche)' : ''}</option>`).join('')}</select></label>
  <label>Dein Name auf dem Plan<input name="nm" value="${esc(R.name || '')}" placeholder="z. B. Mustermann M." autocomplete="off"></label>
  <label>Foto oder Screenshot<input type="file" name="foto" accept="image/*" required></label>
  <div class="note" id="rMsg" role="status"></div>
  ${btns('Weiter')}</form>`,
    (d, f) => {
      const file = f.foto.files[0];
      if (!file) return false;
      const nm = (d.nm || '').trim();
      if (nm !== (rcfg().name || '')) put({ ...rcfg(), name: nm, ts: Date.now() }, true);
      const msg = t => {
          const el = $('#rMsg');
          if (el) el.textContent = t;
        },
        bt = f.querySelector('button[type=submit],button:not([type])');
      if (bt) bt.disabled = true;
      loadImg(file, 2200)
        .then(async cv => {
          let a;
          try {
            a = await rosterAuto(cv, d.wk, msg);
          } catch (e) {
            a = { err: e.message || 'Texterkennung fehlgeschlagen.' };
          }
          if (a.data) return rosterReview(a.data, rcfg());
          rosterPick(cv, a.wk || d.wk);
          if (a.err)
            setTimeout(() => {
              const m = $('#rMsg');
              if (m)
                m.textContent = 'Automatisch ging es nicht (' + a.err + ') – bitte kurz selbst antippen.';
            }, 50);
        })
        .catch(e => {
          msg(e.message);
          if (bt) bt.disabled = false;
        });
      return false;
    }
  );
}
function rosterPick(cv, wk) {
  let z = 0,
    pts = [],
    res = null;
  const Z = [1, 1.8, 2.6, 3.6];
  openSheet(
    `<h2>Deine Zeile antippen</h2><form class="f"><p class="note" id="rStep"><b>1.</b> Vergrößere mit ＋ und tippe in <b>deiner</b> Zeile auf das Feld für <b>Montag</b>.</p>
  <div id="rBox" style="overflow:auto;max-height:52vh;border-radius:16px;border:1px solid var(--stroke);background:#fff;-webkit-overflow-scrolling:touch"><canvas id="rCv" style="display:block;touch-action:pan-x pan-y"></canvas></div>
  <div class="row"><button type="button" class="btn ghost" id="rZo">−</button><button type="button" class="btn ghost" id="rZi">＋</button><button type="button" class="btn ghost" id="rRe">Neu tippen</button></div>
  <div class="note" id="rMsg" role="status"></div>
  <div class="row"><button type="button" class="btn ghost" data-close>Abbrechen</button><button class="btn y" id="rOk" disabled>Weiter</button></div></form>`,
    () => {
      if (res && res.cells) rosterReview(rosterData(res, wk), rcfg());
      return false;
    }
  );
  const c = $('#rCv'),
    box = $('#rBox'),
    x = c.getContext('2d');
  c.width = cv.width;
  c.height = cv.height;
  const draw = () => {
    x.drawImage(cv, 0, 0);
    const r = Math.max(6, cv.width / 120);
    x.lineWidth = Math.max(2, cv.width / 450);
    if (res && res.cells)
      res.cells.forEach((k, i) => {
        x.strokeStyle = '#ff2d55';
        x.strokeRect(k.cx - k.w / 2 + 2, k.cy - k.h / 2, k.w - 4, k.h);
        x.fillStyle = '#ff2d55';
        x.font = `bold ${Math.round(Math.max(12, k.h * 0.5))}px sans-serif`;
        x.fillText(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i], k.cx - k.w / 2 + 4, k.cy - k.h / 2 - 4);
      });
    pts.forEach(p => {
      x.beginPath();
      x.arc(p.x, p.y, r, 0, 7);
      x.fillStyle = 'rgba(255,149,0,.85)';
      x.fill();
      x.strokeStyle = '#fff';
      x.stroke();
    });
  };
  const fit = () => {
    const W = box.clientWidth || 330;
    c.style.width = Math.round(W * Z[z]) + 'px';
  };
  const zoom = d => {
    const cx = (box.scrollLeft + box.clientWidth / 2) / c.clientWidth,
      cy = (box.scrollTop + box.clientHeight / 2) / c.clientHeight;
    z = Math.max(0, Math.min(Z.length - 1, z + d));
    fit();
    box.scrollLeft = cx * c.clientWidth - box.clientWidth / 2;
    box.scrollTop = cy * c.clientHeight - box.clientHeight / 2;
  };
  const step = $('#rStep'),
    m = $('#rMsg'),
    ok = $('#rOk'),
    reset = () => {
      pts = [];
      res = null;
      ok.disabled = true;
      m.textContent = '';
      step.innerHTML = '<b>1.</b> Tippe in <b>deiner</b> Zeile auf das Feld für <b>Montag</b>.';
      draw();
    };
  $('#rZi').onclick = () => zoom(1);
  $('#rZo').onclick = () => zoom(-1);
  $('#rRe').onclick = reset;
  c.addEventListener('click', e => {
    const r = c.getBoundingClientRect(),
      k = cv.width / r.width,
      p = { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
    if (pts.length >= 2) reset();
    pts.push(p);
    if (pts.length === 1) {
      step.innerHTML = '<b>2.</b> Jetzt in derselben Zeile auf <b>Sonntag</b> tippen.';
      draw();
      return;
    }
    res = rosterCells(cv, pts[0], pts[1]);
    draw();
    if (res.err) {
      m.textContent = res.err;
      ok.disabled = true;
      pts = [pts[0]];
      return;
    }
    step.innerHTML = 'Passt das? Die roten Kästen sollten auf deinen 7 Tagen liegen.';
    m.textContent = res.cells
      .map((k, i) => ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i] + ': ' + k.color)
      .join(' · ');
    ok.disabled = false;
  });
  draw();
  setTimeout(() => {
    z = 1;
    fit();
  }, 30);
}
function rosterData(res, wk) {
  return {
    person: '',
    period: 'KW ' + kw(wk),
    notes: '',
    days: res.cells.map((k, i) => ({
      date: addD(wk, i),
      code: k.code || '',
      color: k.color,
      free: k.color === 'grün',
      note: '',
      thumb: k.thumb,
      local: 1
    }))
  };
}
function rosterSuggest(x, R, td) {
  const code = String(x.code || '').trim(),
    hit = R.codes.find(k => k.code.toLowerCase() === code.toLowerCase());
  if (
    /orange/i.test(String(x.color || '')) ||
    (pdate(x.date).getDay() === 0 && !code && (!x.local || x.color === 'keine'))
  )
    return { t: 'Sonntag' };
  if (x.color === 'grün') return { t: 'Frei' };
  if (x.color === 'rot') return { t: '–', ask: 'Rot – bitte auswählen (Urlaub, Krank …)' };
  if (hit) return { t: hit.typ, m: hit.m };
  if (x.local) {
    const cm = (R.cmap || {})[x.color];
    if (cm) return { t: cm.typ, m: cm.m };
    if (x.color === 'blau') {
      const a = R.codes.find(k => k.typ === 'Arbeit');
      return { t: 'Arbeit', m: a ? a.m : null };
    }
    if (x.color === 'hellblau') return { t: 'Gleittag' };
    if (x.color === 'keine') return { t: '–' };
    return { t: '–', ask: 'Farbe unbekannt – bitte auswählen' };
  }
  if (!code) return { t: '–' };
  return { t: '–', ask: 'Kürzel unbekannt – bitte auswählen' };
}
function rosterReview(data, R) {
  const td = dstr(new Date()),
    M = machines(),
    WS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const days = (data.days || [])
    .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const rows = days
    .map((x, i) => {
      const s = rosterSuggest(x, R, td),
        past = x.date < td,
        t = past ? '–' : s.t,
        a = absOn(x.date);
      return `<div class="it rr" data-d="${x.date}"><div><b>${WS[pdate(x.date).getDay()]} ${pdate(x.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</b><div class="s">${x.thumb ? `<img src="${x.thumb}" alt="" style="height:30px;max-width:110px;border-radius:6px;vertical-align:middle;margin:4px 6px 2px 0">${esc(x.color === 'keine' ? 'leer' : x.color)}${x.code ? ' · ' + esc(x.code) : ''}` : `Plan: ${esc(x.code || 'leer')}${x.color && x.color !== 'keine' ? ' · ' + esc(x.color) : ''}`}${a ? ' · jetzt: ' + esc(a.typ) : ''}${x.note ? ' · ' + esc(x.note) : ''}${s.ask && !past ? ` · <b class="neg">${esc(s.ask)}</b>` : ''}${past ? ' · vorbei' : ''}</div></div>
    <div class="v" style="display:grid;gap:6px;min-width:150px"><select class="rrT" aria-label="Übernehmen als">${RTYP.map(o => `<option${o === t ? ' selected' : ''} value="${o}">${o === '–' ? 'nicht ändern' : o}</option>`).join('')}</select>
    <select class="rrM" aria-label="Gerät"${t === 'Arbeit' ? '' : ' hidden'}><option value="">– Gerät –</option>${M.map(m => `<option value="${esc(m.id)}"${(s.m || '') === m.id ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div></div>`;
    })
    .join('');
  openSheet(
    `<h2>Dienstplan prüfen</h2><form class="f"><p class="note">${[data.person || R.name, data.period, days.length + ' Tage erkannt'].filter(Boolean).map(esc).join(' · ')}. Prüf jeden Tag – übernommen wird nur, was du hier bestätigst.</p>
  ${data.notes ? `<div class="warn" style="font-weight:500">${esc(data.notes)}</div>` : ''}
  <div class="card list" style="margin:0">${rows || '<div class="empty">Keine Tage erkannt.</div>'}</div>
  <label class="cb"><input type="checkbox" name="learn" checked> ${days.some(x => x.local) ? 'Farben merken' : 'Neue Kürzel merken'}</label>
  ${btns('Übernehmen')}</form>`,
    (d, f) => {
      rosterApply(f, days, R, !!d.learn);
    }
  );
  sheet.querySelectorAll('.rrT').forEach(s =>
    s.addEventListener('change', () => {
      s.nextElementSibling.hidden = s.value !== 'Arbeit';
    })
  );
}
function rosterApply(f, days, R, learn) {
  const by = Object.fromEntries(days.map(x => [x.date, x])),
    codes = [...R.codes],
    cmap = { ...(R.cmap || {}) };
  let n = 0;
  const td = dstr(new Date()),
    wk = {};
  for (const el of f.querySelectorAll('.rr')) {
    const d = el.dataset.d,
      t = el.querySelector('.rrT').value,
      m = el.querySelector('.rrM').value || null,
      x = by[d],
      a = absOn(d);
    if (t === '–') continue;
    if (
      learn &&
      x &&
      x.local &&
      !['grün', 'rot', 'keine', 'orange'].includes(x.color) &&
      pdate(d).getDay() !== 0
    )
      cmap[x.color] = { typ: t, m: t === 'Arbeit' ? m : null };
    if (
      learn &&
      x &&
      x.code &&
      x.color !== 'grün' &&
      x.color !== 'rot' &&
      !codes.some(k => k.code.toLowerCase() === x.code.trim().toLowerCase())
    )
      codes.push({ code: x.code.trim(), typ: t, m: t === 'Arbeit' ? m : null });
    if (t === 'Arbeit') {
      if (a && a.typ === 'Frei') del('a-' + d);
      {
        const ec = x && x.code ? x.code.trim().toUpperCase().replace(/\?$/, '') : '';
        put(
          { id: 'pl-' + d, kind: 'plan', date: d, m, ...(EINS[ec] ? { ein: ec } : {}), ts: Date.now() },
          true
        );
      }
      if (m && d === td) {
        const r = run();
        if (r && !r.m) put({ ...r, m }, true);
        setCur(m);
      }
    } else {
      if (a && a.typ !== t) del('a-' + d);
      put({ id: 'a-' + d, kind: 'abs', date: d, typ: t, half: false, ts: Date.now() }, true);
      del('pl-' + d);
      if (t === 'Frei') {
        const mo = monday(d);
        if (!wk[mo]) {
          wk[mo] = 1;
          put({ id: 'fw-' + mo, kind: 'fwk', day: d, ts: Date.now() }, true);
        }
      }
      const r = run();
      if (r && r.auto && dstr(new Date(r.start)) === d) del('run');
      const sa = S.get('sa-' + d);
      if (sa && sa.auto) del('sa-' + d);
    }
    n++;
  }
  if (learn) put({ ...R, codes, cmap, ts: Date.now() }, true);
  for (const x of days) {
    const mo = monday(x.date);
    if (!wk[mo] && zc().mod6 && days.filter(y => monday(y.date) === mo).length >= 5 && !S.get('fw-' + mo)) {
      put({ id: 'fw-' + mo, kind: 'fwk', day: null, ts: Date.now() }, true);
      wk[mo] = 1;
    }
  }
  render();
  toast(n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} aus dem Dienstplan übernommen` : 'Nichts geändert');
}
function freeForm(mo) {
  const td = dstr(new Date()),
    cur = freeOf(mo),
    c = zc();
  openSheet(
    `<h2>Freier Tag ${mo === monday(td) ? 'diese' : 'nächste'} Woche</h2><form class="f"><p class="note">KW ${kw(mo)} · ${pdate(mo).toLocaleDateString('de-DE')} bis ${pdate(addD(mo, 5)).toLocaleDateString('de-DE')}. An deinem freien Tag startet keine Schicht und es kommt keine Push-Mitteilung.</p>
  <div class="chips" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${[0, 1, 2, 3, 4, 5]
    .map(i => {
      const d = addD(mo, i),
        h = holName(d, c);
      return `<button type="button" class="btn ${cur === d ? 'y' : 'ghost'} sm" data-fd="${d}"${h ? ' disabled title="Feiertag"' : ''}>${WD[i].slice(0, 2)} ${pdate(d).getDate()}.${h ? ' 🎉' : ''}</button>`;
    })
    .join('')}</div>
  <div class="row"><button type="button" class="btn ghost" data-fd="none">Diese Woche keiner</button></div><div class="row"><button type="button" class="btn ghost" data-close>Später</button></div></form>`,
    () => {}
  );
  sheet.querySelectorAll('[data-fd]').forEach(b =>
    b.addEventListener('click', () => {
      const v = b.dataset.fd;
      setFree(mo, v === 'none' ? null : v);
      try {
        localStorage.removeItem(LS + '-fwskip');
      } catch (e) {}
      $('#ov').hidden = true;
      render();
      toast(
        v === 'none'
          ? 'Diese Woche ohne freien Tag'
          : 'Frei: ' + pdate(v).toLocaleDateString('de-DE', { weekday: 'long' })
      );
    })
  );
  sheet.querySelector('[data-close]').addEventListener('click', () => {
    try {
      localStorage.setItem(LS + '-fwskip', dstr(new Date()));
    } catch (e) {}
  });
}
function maybeFree() {
  const c = zc();
  if (!c.setup || !c.mod6 || !$('#ov').hidden || !$('#auth').hidden) return;
  const td = dstr(new Date()),
    wd = pdate(td).getDay();
  let skip = null;
  try {
    skip = localStorage.getItem(LS + '-fwskip');
  } catch (e) {}
  if (skip === td) return;
  const mo = monday(td),
    nx = addD(mo, 7);
  if (freeOf(mo) === undefined && wd >= 1 && wd <= 5) return freeForm(mo);
  if ((wd === 6 || wd === 0) && freeOf(nx) === undefined) return freeForm(nx);
}
// ======================================================================
// 13-navigation-menue.js
// Navigation: Menü (nav), Wischgesten, Hintergrund sperren bei offenen Fenstern,
// Ziehen zum Aktualisieren, Einmal-Umstellungen alter Daten (migSun, pushMig, maybeSetup).
// ======================================================================

document.addEventListener(
  'toggle',
  e => {
    const g = e.target;
    if (g.matches && g.matches('details.grp') && g.open)
      document.querySelectorAll('details.grp').forEach(x => {
        if (x !== g) x.open = false;
      });
  },
  true
);
function nav(k) {
  const D = $('#drawer');
  if (k === 'menu') {
    D.hidden = false;
    const u = typeof me !== 'undefined' && me && me.email;
    $('#drUser').textContent = u || zc().name || 'Dein Arbeitstag. Erledigt.';
    const v = (document.querySelector('.tab[aria-selected=true]') || {}).dataset;
    D.querySelectorAll('[data-nav^="tab:"]').forEach(b =>
      b.classList.toggle('cur', b.dataset.nav === 'tab:' + curV)
    );
    D.querySelectorAll('details.grp').forEach(g => (g.open = !!g.querySelector('.cur')));
    return;
  }
  if (k === 'close') {
    drClose();
    return;
  }
  D.hidden = true;
  D.querySelector('.dr').style.cssText = '';
  D.querySelector('.drbg').style.cssText = '';
  const td = dstr(new Date());
  if (k.startsWith('tab:')) {
    document.querySelector(`.tab[data-v=${k.slice(4)}]`).click();
    return;
  }
  if (k.startsWith('sec:')) {
    const el0 = $('#' + k.slice(4)),
      s0 = el0 && el0.closest('main section');
    showView(s0 ? s0.id.slice(2) : 'einst');
    setTimeout(() => {
      const el = $('#' + k.slice(4));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: el.tagName === 'H2' ? 'start' : 'center' });
    }, 60);
    return;
  }
  if (k === 'sit') {
    const R = run(),
      cm = (R && R.m) || (curM() || {}).id;
    openSheet(
      `<h2>Auf welchem Gerät sitzt du?</h2><form class="f"><div class="glines">${machines()
        .map(
          m =>
            `<button type="button" class="tile${m.id === cm ? ' on' : ''}" data-sit="${esc(m.id)}" style="text-align:left"><span class="ic">${icon(m)}</span><b>${esc(m.name)}</b><span class="s">${esc(m.model || m.typ || '')}</span></button>`
        )
        .join('')}</div>
    <div class="row"><button type="button" class="btn ghost" data-sit="new">+ Neues Gerät</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
      () => {}
    );
    sheet.querySelectorAll('[data-sit]').forEach(b =>
      b.addEventListener('click', () => {
        const v = b.dataset.sit;
        if (v === 'new') {
          machForm();
          return;
        }
        $('#ov').hidden = true;
        const R2 = run();
        if (R2) put({ ...R2, m: v }, true);
        setCur(v);
        toast('Du sitzt jetzt auf ' + mName(v));
      })
    );
    return;
  }
  (
    ({
      mn: () => mnView(),
      help: helpView,
      dmg: () => dmgList(),
      notif: notifView,
      eintritt: eintrittView,
      plan: () => planView(0),
      pay: payView,
      shift: shiftsView,
      konto: kontoView,
      abs: absView,
      krank: () => krankView(),
      frei: () => freeForm(monday(td)),
      set: zeitView,
      fuel: fuelView,
      mach: machView,
      tasks: tasksView,
      pdf: weekPdf,
      csv: () => $('#dlCsv').click(),
      bk: () => $('#bkSave').click()
    })[k] || (() => {})
  )();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#drawer').hidden) drClose();
});
// Wischen im Inhalt: links/rechts = nächster/vorheriger Reiter, in Unterseiten rechts = zurück.
// Der Inhalt folgt dem Finger, der orange Reiter unten wandert mit (--tp), beim Loslassen
// fliegt die Seite raus und die neue kommt rein (showView). Bei „weniger Bewegung“ ohne Mitziehen.
(() => {
  let g = null;
  const blk = t => t.closest('input,select,textarea,canvas,.scroll,.sheet,#drawer,.tabs,[data-noswipe]'),
    calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    tabs = () => document.querySelector('nav.tabs'),
    sec = () => {
      const a = [$('#v-' + curV)];
      if (curV === 'start' && $('#greet')) a.push($('#greet'));
      return a.filter(Boolean);
    };
  const ziel = dx => {
    if (SUBV[curV]) return dx > 0 ? { v: SUBV[curV], d: -1 } : null;
    const i = MAINV.indexOf(curV);
    if (dx < 0 && i >= 0 && i < MAINV.length - 1) return { v: MAINV[i + 1], d: 1 };
    if (dx > 0 && i > 0) return { v: MAINV[i - 1], d: -1 };
    return null;
  };
  const reset = (el, weich) => {
    const n = tabs();
    if (n) {
      n.classList.remove('drag');
      n.style.removeProperty('--tp');
    }
    for (const x of el || []) {
      if (weich) {
        x.style.transition = 'transform .22s cubic-bezier(.3,1.3,.5,1),opacity .18s';
        x.style.transform = '';
        x.style.opacity = '';
        setTimeout(() => (x.style.transition = ''), 230);
      } else x.style.transition = x.style.transform = x.style.opacity = '';
    }
  };
  document.addEventListener(
    'touchstart',
    e => {
      if (
        e.touches.length !== 1 ||
        !$('#ov').hidden ||
        !$('#drawer').hidden ||
        !$('#auth').hidden ||
        blk(e.target)
      ) {
        g = null;
        return;
      }
      const t = e.touches[0];
      if (t.clientX <= 30) {
        g = null;
        return;
      }
      g = { x: t.clientX, y: t.clientY, t: Date.now(), h: false, el: sec() };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!g || calm() || !g.el || !g.el.length) return;
      const t = e.touches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y;
      if (!g.h) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
          g.el = null;
          return;
        }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        g.h = true;
      }
      const z = ziel(dx),
        w = innerWidth || 390,
        x = z ? dx : dx * 0.22;
      for (const el of g.el) {
        el.style.transition = 'none';
        el.style.transform = `translateX(${x}px)`;
        el.style.opacity = String(1 - Math.min(0.45, Math.abs(x) / w));
      }
      const n = tabs();
      if (n && z && MAINV.includes(z.v)) {
        n.classList.add('drag');
        n.style.setProperty('--tp', String(Math.max(-1, Math.min(1, -dx / (w * 0.6)))));
      }
    },
    { passive: true }
  );
  document.addEventListener(
    'touchend',
    e => {
      if (!g) return;
      const t = e.changedTouches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y,
        dt = Date.now() - g.t,
        el = g.el,
        h = g.h;
      g = null;
      const ok = !(Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5 || (dt > 700 && !h));
      const z = ok ? ziel(dx) : null;
      if (!z) {
        reset(el, true);
        if (ok && dx > 0 && MAINV.indexOf(curV) === 0) nav('menu');
        return;
      }
      if (!el || !el.length || calm()) {
        reset(el);
        showView(z.v, z.d);
        return;
      }
      for (const x of el) {
        x.style.transition = 'transform .08s ease-in,opacity .08s ease-in';
        x.style.transform = `translateX(${-z.d * (innerWidth || 390) * 0.45}px)`;
        x.style.opacity = '0';
      }
      setTimeout(() => {
        reset(el);
        showView(z.v, z.d);
      }, 70);
    },
    { passive: true }
  );
  document.addEventListener('touchcancel', () => {
    if (g) reset(g.el, true);
    g = null;
  });
})();
// Eintrittsdatum: eigener Menüpunkt, gespeichert bei den Arbeitszeiten (nicht beim Gehalt)
function eintrittForm() {
  const c = zc();
  openSheet(
    `<h2>Im Betrieb seit</h2><form class="f"><label>Eintrittsdatum<input type="date" name="eintritt" value="${esc(c.eintritt || '')}"></label><div class="note" id="eiHint"></div>
  <p class="note">Wird für das Zeitkonto (vorher kein Soll), den anteiligen Urlaub im Eintrittsjahr und die Betriebszugehörigkeit genutzt.</p>${btns('Speichern')}</form>`,
    d => {
      const z = S.get('zeit') || { id: 'zeit', kind: 'zcfg' },
        e = d.eintritt || '';
      const n = { ...z, eintritt: e, ts: Date.now() };
      if (e && n.start && n.start < e) n.start = e;
      put(n, true);
      render();
      toast(e ? 'Im Betrieb seit ' + pdate(e).toLocaleDateString('de-DE') : 'Eintrittsdatum entfernt');
    }
  );
  const f = sheet.querySelector('form'),
    h = () => {
      const e = f.eintritt.value,
        y = String(new Date().getFullYear());
      $('#eiHint').textContent = !e
        ? ''
        : e > dstr(new Date())
          ? 'Liegt in der Zukunft – vorher zählt kein Soll.'
          : 'Betriebszugehörigkeit: ' +
            (tenure(e) || 'unter 1 Monat') +
            (e.slice(0, 4) === y
              ? ` · Urlaub ${y} anteilig: ${ulYear({ ...zc(), eintritt: e }, y)} Tage`
              : '');
    };
  f.eintritt.addEventListener('input', h);
  h();
}
// Hintergrund sperren, solange Menü oder Fenster offen ist (iOS braucht position:fixed)
// ohne position:fixed – das verschiebt auf iOS (PWA) alle Fenster nach oben
(() => {
  let on = false;
  const upd = (window.lockUpd = () => {
    const want = !$('#drawer').hidden || !$('#ov').hidden;
    if (want === on) return;
    on = want;
    document.documentElement.classList.toggle('scrlk', on);
  });
  document.addEventListener(
    'touchmove',
    e => {
      if (!on || e.touches.length !== 1) return;
      const sc = e.target.closest && e.target.closest('.dr,.sheet,.scroll');
      if (
        !sc ||
        (sc.scrollHeight <= sc.clientHeight + 1 &&
          !e.target.closest('.sheet .scroll') &&
          !(
            sc.closest('.sheet') && sc.closest('.sheet').scrollHeight > sc.closest('.sheet').clientHeight + 1
          ))
      )
        e.preventDefault();
    },
    { passive: false }
  );
  const mo = new MutationObserver(upd);
  mo.observe($('#drawer'), { attributes: true, attributeFilter: ['hidden'] });
  mo.observe($('#ov'), { attributes: true, attributeFilter: ['hidden'] });
  $('#drawer .drbg').addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  $('#ov').addEventListener(
    'touchmove',
    e => {
      if (e.target === $('#ov')) e.preventDefault();
    },
    { passive: false }
  );
})();
// Menü: wischen zum Öffnen/Schließen, Tipp daneben schließt
// Ziehen zum Aktualisieren (ganz oben nach unten ziehen)
(() => {
  const P = $('#ptr'),
    sv = P.querySelector('svg'),
    TH = 75;
  let g = null,
    busy = false;
  const set = (d, an) => {
    const k = Math.min(1, d / TH);
    P.style.transition = an ? 'transform .25s,opacity .25s' : 'none';
    P.style.transform = `translateY(${Math.min(d, TH) * 0.8 - 20}px)`;
    P.style.opacity = String(k);
    sv.style.transform = `rotate(${k * 270}deg)`;
  };
  document.addEventListener(
    'touchstart',
    e => {
      if (
        busy ||
        e.touches.length !== 1 ||
        window.scrollY > 0 ||
        !$('#ov').hidden ||
        !$('#drawer').hidden ||
        !$('#auth').hidden ||
        !$('#lock').hidden ||
        !$('#slk').hidden ||
        e.target.closest('input,select,textarea,canvas,.scroll,#drawer')
      ) {
        g = null;
        return;
      }
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, on: false };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!g) return;
      const t = e.touches[0],
        dy = t.clientY - g.y,
        dx = t.clientX - g.x;
      if (!g.on) {
        if (Math.abs(dx) > Math.abs(dy) || dy < 8 || window.scrollY > 0) {
          if (Math.abs(dx) > 12 || dy < -8) g = null;
          return;
        }
        g.on = true;
      }
      g.d = Math.max(0, (dy - 8) * 0.55);
      set(g.d);
    },
    { passive: true }
  );
  const end = async () => {
    if (!g || !g.on) {
      g = null;
      return;
    }
    const go = g.d >= TH;
    g = null;
    if (!go) {
      set(0, 1);
      return;
    }
    busy = true;
    P.classList.add('go');
    set(TH, 1);
    try {
      if (navigator.vibrate) navigator.vibrate(10);
      if (typeof sync === 'function' && cloudOn && me)
        await Promise.race([sync(), new Promise(r => setTimeout(r, 8000))]);
      autoRun();
      render();
      if (typeof photoFlush === 'function') photoFlush();
    } catch (e) {}
    setTimeout(() => {
      P.classList.remove('go');
      set(0, 1);
      busy = false;
      toast('Aktualisiert');
    }, 350);
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();
function drClose() {
  const D = $('#drawer'),
    N = D.querySelector('.dr'),
    B = D.querySelector('.drbg');
  if (D.hidden) return;
  N.style.animation = 'none';
  N.style.transition = 'transform .2s ease-in';
  N.style.transform = 'translateX(-105%)';
  B.style.opacity = '0';
  setTimeout(() => {
    D.hidden = true;
    N.style.cssText = '';
    B.style.cssText = '';
  }, 200);
}
$('#drawer .drbg').addEventListener('click', drClose);
(() => {
  const D = $('#drawer'),
    N = D.querySelector('.dr'),
    B = D.querySelector('.drbg');
  let g = null;
  const busy = () =>
    !$('#ov').hidden ||
    !$('#slk').hidden ||
    !$('#auth').hidden ||
    (document.getElementById('lock') && !$('#lock').hidden);
  const noSwipe = t => t.closest('input,select,textarea,canvas,[data-noswipe],.sheet');
  const set = x => {
    const w = N.offsetWidth || 300;
    x = Math.max(-w, Math.min(0, x));
    N.style.transform = `translateX(${x}px)`;
    B.style.opacity = String(1 + x / w);
  };
  document.addEventListener(
    'touchstart',
    e => {
      if (e.touches.length !== 1) {
        g = null;
        return;
      }
      const t = e.touches[0];
      if (D.hidden) {
        if (busy() || noSwipe(e.target) || t.clientX > 30) {
          g = null;
          return;
        }
        g = { m: 'open', x: t.clientX, y: t.clientY, t: Date.now(), on: 0 };
      } else g = { m: 'close', x: t.clientX, y: t.clientY, t: Date.now(), on: 0 };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!g) return;
      const t = e.touches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y;
      if (!g.on) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          g = null;
          return;
        }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        if ((g.m === 'open' && dx < 0) || (g.m === 'close' && dx > 0)) {
          g = null;
          return;
        }
        g.on = 1;
        g.x = t.clientX;
        g.w = N.offsetWidth || 300;
        if (g.m === 'open') {
          nav('menu');
          N.style.animation = 'none';
        }
        N.style.transition = 'none';
        B.style.transition = 'none';
      }
      e.preventDefault();
      const d = t.clientX - g.x;
      g.d = d;
      g.v = d / Math.max(1, Date.now() - g.t);
      set(g.m === 'open' ? d - g.w : d);
    },
    { passive: false }
  );
  const end = () => {
    if (!g || !g.on) {
      g = null;
      return;
    }
    const w = g.w,
      d = g.d || 0,
      fast = Math.abs(g.v || 0) > 0.45;
    const open = g.m === 'open' ? d > w * 0.35 || (fast && d > 20) : !(-d > w * 0.35 || (fast && d < -20));
    g = null;
    N.style.transition = 'transform .2s ease-out';
    B.style.transition = 'opacity .2s';
    if (open) {
      N.style.transform = 'translateX(0)';
      B.style.opacity = '1';
      setTimeout(() => {
        N.style.cssText = '';
        B.style.cssText = '';
        N.style.animation = 'none';
      }, 210);
    } else {
      N.style.transform = 'translateX(-105%)';
      B.style.opacity = '0';
      setTimeout(() => {
        D.hidden = true;
        N.style.cssText = '';
        B.style.cssText = '';
      }, 200);
    }
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();
function migSun() {
  if (S.get('mig-sun')) return;
  for (const a of all('abs'))
    if (a.typ === 'Sonstiges' && pdate(a.date).getDay() === 0)
      put({ ...a, typ: 'Sonntag', ts: Date.now() }, true);
  put({ id: 'mig-sun', kind: 'mig', ts: Date.now() }, true);
}
function pushMig() {
  let s = S.get('push');
  if (s && s.v === 4) {
    // v5: Samstag eigener Feierabend-Push (end-sa)
    put({ ...s, v: 5, ts: Date.now(), items: pushSa(s.items || []) }, true);
    return;
  }
  if (!s || s.v >= 4) return;
  const T = pushT();
  if (s.v === 3) {
    const it = (s.items || []).map(x =>
      x.id === 'end' && x.body === PUSH_END3 ? { ...x, body: PUSH_B.end } : x
    );
    if (!it.some(x => x.id === 'frost')) it.push({ ...PUSH_DEF[4], t: T.frost, days: zc().days });
    put({ ...s, v: 4, ts: Date.now(), items: it }, true);
    return;
  }
  if ((s.v || 1) < 2)
    s = {
      ...s,
      items: (s.items || []).map(x => ({
        ...x,
        t: T[x.id] || x.t,
        body: x.body === PUSH_OLD[x.id] ? PUSH_B[x.id] : x.body
      }))
    };
  const it = (s.items || []).map(x =>
    x.id === 'end' && x.body === PUSH_END3 ? { ...x, body: PUSH_B.end } : x
  );
  if (!it.some(x => x.id === 'free')) it.push({ ...PUSH_DEF[3], t: '20:00', days: [0, 1, 2, 3, 4, 5, 6] });
  if (!it.some(x => x.id === 'frost')) it.push({ ...PUSH_DEF[4], t: T.frost, days: zc().days });
  put({ ...s, v: 4, ts: Date.now(), items: it }, true);
}
function maybeSetup() {
  migSun();
  pushMig();
  if (!zc().setup && $('#ov').hidden && $('#auth').hidden) {
    zeitSet(true);
    return true;
  }
  maybeFree();
  return false;
}
// ======================================================================
// 14-automatische-schicht.js
// Automatische Schicht (autoRun): startet/beendet die Schicht laut Dienstplan und
// trägt verpasste Tage nach (höchstens 14 Tage, dann als „unbestätigt“).
// ======================================================================

// ----- Automatische Schicht -----
function autoRun() {
  const c = zc();
  if (!c.setup || !c.auto || !c.sb || !c.se) return;
  const now = new Date(),
    td = dstr(now),
    nm = now.getHours() * 60 + now.getMinutes();
  let A = S.get('auto') || { id: 'auto', kind: 'autost', until: addD(td, -1), runDay: '' };
  const A0 = JSON.stringify(A);
  if (A.v !== 2) {
    const st = c.start && c.start < td ? c.start : td;
    A = {
      ...A,
      v: 2,
      until:
        [addD(st, -1), addD(td, -32)].sort()[1] < A.until ? [addD(st, -1), addD(td, -32)].sort()[1] : A.until
    };
  }
  const free = d => !workD(d, c) || !!absOn(d),
    hasShift = d => all('shift').some(e => e.date === d),
    mid = d => {
      const p = d && S.get('pl-' + d);
      if (p && p.m && S.get(p.m)) return p.m;
      const m = curM();
      return m ? m.id : null;
    };
  const mk = (d, st, pz, x) => {
    if (free(d) || hasShift(d)) return;
    put(
      {
        id: 'sa-' + d,
        kind: 'shift',
        m: mid(d),
        date: d,
        start: st || c.sb,
        end: seD(c, d),
        pause: pz ?? c.sp,
        auto: true,
        note: 'automatisch',
        ...(x || { unb: true })
      },
      true
    );
  };
  const rp = r => (r.ap ? Math.round(pauseMs(r) / 60000) : c.sp),
    rx = r => ({ pc: r.pc || 0, m: r.m || mid(dstr(new Date(r.start))) });
  // verpasste Tage (App war zu) nachtragen, höchstens 14 Tage zurück
  let d0 = A.until && A.until >= addD(td, -32) ? addD(A.until, 1) : addD(td, -31);
  for (let d = d0; d < td; d = addD(d, 1)) {
    const r = run();
    if (r && r.auto && dstr(new Date(r.start)) === d) {
      mk(d, tstr(new Date(r.start)), rp(r), rx(r));
      del('run');
    } else if (A.runDay !== d) mk(d);
  }
  if (A.until < addD(td, -1)) A.until = addD(td, -1);
  // heute
  const r = run(),
    sbm = tmin(c.sb),
    sem = tmin(seD(c, td)),
    psm = c.ps ? tmin(c.ps) : null;
  if (r && r.auto && dstr(new Date(r.start)) === td && free(td) && !hasShift(td)) {
    del('run');
    A.runDay = td;
    A.until = td;
    toast('Heute frei – automatische Schicht beendet');
  } else if (r && r.auto) {
    const rd = dstr(new Date(r.start));
    if (rd === td && nm >= sem) {
      mk(td, tstr(new Date(r.start)), rp(r), rx(r));
      del('run');
      A.until = td;
    } else if (rd === td && psm != null && c.sp) {
      const pst = new Date(now);
      pst.setHours(Math.floor(psm / 60), psm % 60, 0, 0);
      if (!r.ap && !r.ps && nm >= psm && nm < psm + c.sp)
        put({ ...r, ps: pst.getTime(), ap: 1, apAuto: 1 }, true);
      else if (r.ps && r.ap === 1 && nm >= psm + c.sp)
        put({ ...r, ps: null, pm: (r.pm || 0) + c.sp * 60000, ap: 2, apAuto: 1 }, true);
      else if (!r.ap && nm >= psm + c.sp)
        put({ ...r, pm: (r.pm || 0) + c.sp * 60000, ap: 2, apAuto: 1 }, true);
    }
  } else if (!r && A.until < td && A.runDay !== td && !free(td) && !hasShift(td)) {
    if (nm >= sem) {
      mk(td);
      A.until = td;
    } else if (nm >= sbm) {
      const st = new Date(now);
      st.setHours(Math.floor(sbm / 60), sbm % 60, 0, 0);
      A.runDay = td;
      let pm = 0,
        ps = null,
        ap = 0;
      if (psm != null && c.sp && nm >= psm) {
        if (nm >= psm + c.sp) {
          pm = c.sp * 60000;
          ap = 2;
        } else {
          const pst = new Date(now);
          pst.setHours(Math.floor(psm / 60), psm % 60, 0, 0);
          ps = pst.getTime();
          ap = 1;
        }
      }
      put(
        {
          id: 'run',
          kind: 'run',
          m: mid(td),
          start: st.getTime(),
          pm,
          ps,
          ap,
          apAuto: ap ? 1 : 0,
          bst0: null,
          auto: true
        },
        true
      );
      toast('Schicht läuft automatisch seit ' + c.sb);
    }
  }
  if (JSON.stringify(A) !== A0) put({ ...A, ts: Date.now() }, true);
  render();
}
// ======================================================================
// 15-gehalt.js
// Gehalt & Einstufung (nur Schätzung, TVöD-VKA E 6). Lässt sich in den Einstellungen ausblenden.
// ======================================================================

// ----- Gehalt & Einstufung (Spaß-Funktion, Schätzung) -----
// TVöD-VKA, gültig 01.05.2026–31.03.2027 (Tarifeinigung 06.04.2025, +2,8 %). Nur E 6 hinterlegt; Stufen 3–5 gerundet. Ohne Gewähr.
const TAB = { 'TVöD-VKA': { bis: '2027-03-31', E6: [3240.3, 3440.25, 3580, 3719, 3856, 3926.2] } };
const STUFE_JAHRE = [1, 2, 3, 4, 5]; // Laufzeit in Stufe 1..5 bis zur nächsten (§ 16 TVöD)
const pc = () => S.get('pay') || null,
  eur = n => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const tabVal = (t, eg, st) => {
  const T = TAB[t],
    row = T && T['E' + String(eg).replace(/\D/g, '')];
  return (row && row[st - 1]) || null;
};
function payStats() {
  const P = pc();
  if (!P || !P.brutto) return null;
  const c = zc(),
    I = istMap(),
    now = new Date(),
    td = dstr(now),
    m0 = td.slice(0, 8) + '01',
    n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
    lv = liveH();
  let sollM = 0,
    done = 0,
    today = 0;
  for (let i = 0; i < n; i++) {
    const d = addD(m0, i);
    let sd = sollD(d, c);
    if (!monat(c) && c.mod6 && sd && freeOf(monday(d)) === undefined) sd *= 5 / 6;
    sollM += sd;
    if (d > td) continue;
    const rr = dayRow(d, c, I),
      ist = (I[d] || 0) + (d === td ? lv : 0) + rr.cr,
      v = Math.min(ist, sd || 0);
    done += v;
    if (d === td) today = v;
  }
  const G = (P.brutto || 0) + (P.zul || 0),
    f = sollM ? G / sollM : 0,
    netQ = P.netto ? P.netto / G : null;
  let next = null;
  if (P.seit && P.stufe && P.stufe < 6) {
    const [y, mo] = P.seit.split('-').map(Number),
      dt = new Date(y, mo - 1 + 12 * STUFE_JAHRE[P.stufe - 1], 1),
      months = (dt.getFullYear() - now.getFullYear()) * 12 + dt.getMonth() - now.getMonth();
    const nv = tabVal(P.tarif, P.eg, P.stufe + 1);
    next = {
      stufe: P.stufe + 1,
      date: dt,
      months,
      pct: nv && P.brutto ? ((nv - P.brutto) / P.brutto) * 100 : null
    };
  }
  const b3 = tabVal(P.tarif, P.eg, 3) || P.brutto,
    rate = (b3 / ((c.wh || 39) * 4.348)) * 0.2;
  let satH = 0;
  for (const e of all('shift'))
    if (e.date >= m0 && e.date <= td && pdate(e.date).getDay() === 6) {
      const a = Math.max(tmin(e.start), 780),
        z = Math.min(tmin(e.end), 1260);
      satH += Math.max(0, z - a) / 60;
    }
  const zus = satH * rate,
    angH = angSum(m0, td, c, I).h;
  return {
    G,
    pct: sollM ? (done / sollM) * 100 : 0,
    earned: done * f + zus,
    today: today * f,
    netQ,
    next,
    P,
    satH,
    zus,
    rate,
    angH
  };
}
function tenure(d) {
  if (!d) return '';
  const [y, m, t] = d.split('-').map(Number),
    n = new Date();
  let mo = (n.getFullYear() - y) * 12 + n.getMonth() - (m - 1);
  if (n.getDate() < t) mo--;
  if (mo < 0) return '';
  const J = Math.floor(mo / 12),
    M = mo % 12;
  return (
    (J ? J + (J === 1 ? ' Jahr' : ' Jahre') : '') +
    (J && M ? ' ' : '') +
    (M || !J ? M + (M === 1 ? ' Monat' : ' Monate') : '')
  );
}
function payLine() {
  const s = payStats();
  if (!s || !s.P.show || nopay()) return '';
  const nx = s.next;
  const nxt = nx
    ? nx.months <= 0
      ? `Stufe ${nx.stufe} ist erreicht – bitte in „Gehalt“ eintragen`
      : `Stufe ${nx.stufe} in ${nx.months} ${nx.months === 1 ? 'Monat' : 'Monaten'}${nx.pct ? ` (+${nx.pct.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %)` : ''}`
    : s.P.stufe >= 6
      ? 'Endstufe erreicht'
      : '';
  return `<div class="glines"><button class="gline pay" data-pay="1"><span>💶</span><div><small>Monat ${Math.round(s.pct)} % geschafft${nxt ? ' · ' + esc(nxt) : ''}</small><b class="pv">Tippen zum Anzeigen · ••••</b></div></button></div>`;
}
let payT = 0;
function payReveal(b) {
  const s = payStats();
  if (!s) return payForm();
  const v = b.querySelector('.pv');
  if (b.dataset.open) {
    delete b.dataset.open;
    v.textContent = 'Tippen zum Anzeigen · ••••';
    return;
  }
  b.dataset.open = 1;
  v.textContent = `ca. ${eur(s.earned)} brutto${s.netQ ? ' · ' + eur(s.earned * s.netQ) + ' netto' : ''} · heute +${eur(s.today * (s.netQ || 1))}${s.netQ ? '' : ' brutto'}`;
  clearTimeout(payT);
  payT = setTimeout(() => {
    if (b.isConnected) {
      delete b.dataset.open;
      v.textContent = 'Tippen zum Anzeigen · ••••';
    }
  }, 15000);
}
function payForm() {
  const P = pc() || {
    tarif: 'TVöD-VKA',
    eg: '',
    stufe: 2,
    seit: '',
    brutto: null,
    zul: 0,
    netto: null,
    show: true
  };
  openSheet(
    `<h2>Gehalt &amp; Einstufung</h2><form class="f"><p class="note">Nur zum Spaß und als Schätzung – keine Gehaltsabrechnung. Beträge sind auf dem Dashboard verdeckt und erscheinen erst nach Antippen.</p>
  <label>Tarif<select name="tarif">${['TVöD-VKA', 'TV-V', 'anderer'].map(t => `<option${P.tarif === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
  <div class="g2"><label>Entgeltgruppe<input name="eg" inputmode="numeric" value="${esc(P.eg)}" placeholder="z. B. 6"></label><label>Stufe<select name="stufe">${[1, 2, 3, 4, 5, 6].map(i => `<option${+P.stufe === i ? ' selected' : ''}>${i}</option>`).join('')}</select></label></div>
  <label>In dieser Stufe seit<input type="month" name="seit" value="${esc(P.seit || '')}"></label>
  <div class="g2"><label>Tabellenentgelt brutto €/Monat<input name="brutto" inputmode="decimal" value="${inV(P.brutto)}" placeholder="laut Abrechnung"></label><label>Feste Zulagen €/Monat<input name="zul" inputmode="decimal" value="${inV(P.zul)}"></label></div>
  <div class="note" id="payHint"></div>
  <label>Netto laut letzter Abrechnung (optional)<input name="netto" inputmode="decimal" value="${inV(P.netto)}" placeholder="für die Netto-Schätzung"></label>
  <label class="cb"><input type="checkbox" name="show"${P.show !== false ? ' checked' : ''}> Auf dem Dashboard anzeigen</label>
  <p class="note">Gezählt werden gearbeitete Stunden bis zum Tagessoll sowie Urlaub und Krank. Gleitzeit-Plus und Jahressonderzahlung zählen nicht mit. Stufenaufstieg nach § 16 TVöD (Stufe 1→2 nach 1 Jahr, 2→3 nach 2, 3→4 nach 3, 4→5 nach 4, 5→6 nach 5 Jahren).</p>${btns('Speichern')}</form>`,
    d => {
      put({
        id: 'pay',
        kind: 'pay',
        tarif: d.tarif,
        eg: d.eg.trim(),
        stufe: +d.stufe,
        seit: d.seit || '',
        brutto: num(d.brutto),
        zul: num(d.zul) || 0,
        netto: num(d.netto),
        show: !!d.show,
        ts: Date.now()
      });
      toast('Gespeichert');
    }
  );
  const f = sheet.querySelector('form');
  if (!f.seit.value && zc().eintritt) f.seit.value = zc().eintritt.slice(0, 7);
  const hint = () => {
    const v = tabVal(f.tarif.value, f.eg.value, +f.stufe.value),
      T = TAB[f.tarif.value];
    $('#payHint').innerHTML = v
      ? `Tabelle ${esc(f.tarif.value)} E ${esc(f.eg.value)} Stufe ${f.stufe.value}: ca. <b>${v.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</b> (gültig bis ${pdate(T.bis).toLocaleDateString('de-DE')}, ohne Gewähr). <button type="button" class="x" id="payUse">übernehmen</button>`
      : 'Für diese Einstufung ist keine Tabelle hinterlegt – bitte das Tabellenentgelt von deiner Abrechnung eintragen.';
    const u = $('#payUse');
    if (u)
      u.onclick = () => {
        f.brutto.value = String(v).replace('.', ',');
      };
  };
  f.addEventListener('change', hint);
  f.eg.addEventListener('input', hint);
  hint();
  if (!P.brutto) {
    const v = tabVal(P.tarif, P.eg, P.stufe);
    if (v) f.brutto.value = String(v).replace('.', ',');
  }
}
// ======================================================================
// 16-startseite.js
// Startseite: Daten fürs Sperrbildschirm-Widget (wsumPut), Begrüßung mit Ring (renderGreet),
// Pausenfrage, Übersicht (renderDash).
// ======================================================================

// ----- Sperrbildschirm-Widget (Scriptable): kleine Zusammenfassung, nur wenn ein Widget-Schlüssel existiert -----
function wsumPut(c, I, td, r, runToday, weekDone, weekSoll) {
  if (!me || !lsg(LS + '-wtok')) return;
  const nx = [];
  for (let i = 0; i < 8; i++) {
    const d = addD(td, i),
      o = i === 0 && runToday ? false : offDay(d);
    const p = S.get('pl-' + d);
    nx.push({
      d,
      w: !o && !!workD(d, c),
      t: typeof o === 'string' ? o : '',
      m: p && p.m && S.get(p.m) ? mName(p.m) : ''
    });
  }
  const tl = (TODO || [])
    .filter(x => x[4] !== 'off')
    .map(x => String(x[1]).slice(0, 60))
    .slice(0, 3);
  const o = {
    id: 'wsum',
    kind: 'wsum',
    v: 1,
    auto: !!c.auto,
    sb: c.sb || '',
    se: c.se || '',
    sse: zc().sse || '',
    ps: c.ps || '',
    sp: c.sp || 0,
    run: runToday
      ? { start: r.start, pm: r.pm || 0, ps: r.ps || null, auto: !!r.auto, m: r.m ? mName(r.m) : '' }
      : null,
    done: Math.round((I[td] || 0) * 60),
    soll: Math.round(sollD(td, c) * 60),
    wk: Math.round(weekDone * 60),
    wks: Math.round(weekSoll * 60),
    sal: Math.round(saldo(c, I) * 60),
    todo: tl.length ? (TODO || []).filter(x => x[4] !== 'off').length : 0,
    tl,
    nx,
    day: td
  };
  const old = S.get('wsum'),
    k = x => x && JSON.stringify({ ...x, ts: 0 });
  if (k(old) !== k(o)) put({ ...o, ts: Date.now() }, true);
}
function renderGreet() {
  const el = $('#greet');
  if (!el) return;
  const c = cD(zc(), dstr(new Date())),
    now = new Date(),
    h = now.getHours(),
    td = dstr(now),
    nm = h * 60 + now.getMinutes(),
    r = run(),
    nmn = c.name || (typeof me !== 'undefined' && me && me.email ? '' : '');
  const hi =
      h < 5 ? 'Hallo' : h < 11 ? 'Guten Morgen' : h < 14 ? 'Hallo' : h < 18 ? 'Guten Tag' : 'Guten Abend',
    aT = absOn(td),
    hT = holName(td, c),
    tdS = all('shift').filter(e => e.date === td),
    tot = tdS.reduce((x, y) => x + shiftHours(y), 0);
  let sub = '';
  if (r && dstr(new Date(r.start)) === td) {
    if (r.ps) {
      const pe = c.ps && r.apAuto ? tmin(c.ps) + c.sp - nm : 0;
      sub = `Genieß deine Pause${pe > 0 ? ` – noch ${pe} min` : ''}. ☕`;
    } else {
      const left = tmin(c.se) - nm;
      sub = `Seit ${tstr(new Date(r.start))} Uhr dabei.${left > 0 ? ` Feierabend um ${esc(c.se)}.` : ' Feierabend war um ' + esc(c.se) + ' – denk an den Feierabend-Check.'}`;
    }
  } else if (tdS.length)
    sub = `Feierabend! Heute ${hm(tot)} h erfasst.${pdate(td).getDay() === (c.mod6 ? 6 : 5) ? ' Schönes Wochenende!' : ' Bis morgen.'}`;
  else if (aT)
    sub =
      aT.typ === 'Frei'
        ? 'Heute ist dein freier Tag – genieß ihn!'
        : aT.typ === 'Krank'
          ? 'Gute Besserung!'
          : aT.typ === 'Urlaub'
            ? 'Schönen Urlaub!'
            : `Heute: ${esc(aT.typ)}.`;
  else if (hT) sub = `Heute ist ${esc(hT)} – genieß den freien Tag!`;
  else if (!workD(td, c)) sub = 'Heute ist kein Arbeitstag. Schönes Wochenende!';
  else if (c.setup && nm < tmin(c.sb))
    sub = `Heute geht's um ${esc(c.sb)} Uhr los.${c.auto ? ' Die Schicht startet automatisch.' : ''}`;
  else sub = 'Die Schicht läuft noch nicht. Unten auf „Schicht starten“ tippen.';
  // Rückfrage Pause
  let q = '';
  const tgt =
    r && r.auto && r.apAuto && !r.pc && dstr(new Date(r.start)) === td && !r.ps
      ? r
      : (() => {
          const e = S.get('sa-' + td);
          return e && e.auto && !e.pc && e.pause > 0 ? e : null;
        })();
  if (tgt && c.ps && nm >= tmin(c.ps) + c.sp)
    q = `<div class="gq"><b>Hast du heute deine Pause gemacht?</b><div class="note" style="margin:-4px 0 8px">Eingetragen sind ${tgt.kind === 'run' ? Math.round(pauseMs(tgt) / 60000) : tgt.pause} min ab ${esc(c.ps)}.</div><div class="gb"><button class="btn y" data-pq="ja">Ja</button><button class="btn ghost" data-pq="nein">Nein</button><button class="btn ghost" data-pq="anders">Andere Zeit</button></div></div>`;
  if (!q) {
    const gm = machines().find(
      m =>
        !['LKW', 'Brecher'].includes(m.typ) &&
        (m.tasks || []).some(t => t.id === 'greif' && (t.wd == null || t.wd === '') && t.mode !== 'bst')
    );
    if (gm)
      q = `<div class="gq"><b>An welchem Tag schmierst du den Greifer ab?</b><div class="note" style="margin:-4px 0 8px">${esc(gm.name)}${gm.model ? ' · ' + esc(gm.model) : ''} – dann erinnert dich die App jede Woche an diesem Tag.</div><div class="gb" style="display:grid;grid-template-columns:repeat(3,1fr)">${[1, 2, 3, 4, 5, 6].map(i => `<button class="btn ghost" data-gw="${i}" data-gm="${esc(gm.id)}">${WDL[i].slice(0, 2)}</button>`).join('')}</div><div class="row" style="margin-top:6px"><button class="lnk" data-gw="bst" data-gm="${esc(gm.id)}">nach Betriebsstunden</button><button class="lnk" data-gw="none" data-gm="${esc(gm.id)}">kein Greifer</button></div></div>`;
  }
  const nOpen = $('#todo') ? $('#todo').querySelectorAll('.td').length : 0;
  const I = istMap(),
    lv = liveH(),
    istT = (I[td] || 0) + lv,
    sollT = sollD(td, c),
    mo = monday(td);
  let wi = lv,
    ws = 0;
  for (let i = 0; i < 7; i++) {
    const d = addD(mo, i),
      rr = dayRow(d, c, I);
    wi += rr.ist + rr.cr;
    ws += sollD(d, c);
  }
  const sal = saldo(c, I) + (lv && !I[td] && lv > sollT ? lv - sollT : 0),
    left = tmin(c.se) - nm,
    runToday = r && dstr(new Date(r.start)) === td;
  const ende = runToday
    ? left > 0
      ? { b: esc(c.se), s: 'noch ' + hm(left / 60) + ' h' }
      : { b: 'jetzt', s: 'Schicht beenden' }
    : tdS.length
      ? { b: esc(tdS[tdS.length - 1].end), s: 'erledigt' }
      : sollT || workD(td, c)
        ? { b: esc(c.se), s: 'geplant' }
        : { b: 'frei', s: 'heute' };
  wsumPut(c, I, td, r, runToday, wi - lv, ws);
  const st = tdS.length ? tdS[0].start : null,
    s0 = runToday ? new Date(r.start).getHours() * 60 + new Date(r.start).getMinutes() : tmin(c.sb),
    e0 = tmin(c.se),
    off = !runToday && !tdS.length && (aT || hT || !(sollT || workD(td, c)));
  const R = runToday
    ? {
        p: (nm - s0) / Math.max(1, e0 - s0),
        b: left > 0 ? hm(left / 60) : 'jetzt',
        s: left > 0 ? 'bis Feierabend' : 'Feierabend!',
        h: r.ps ? 'Pause.<br>Durchatmen.' : left > 0 ? 'Läuft.' : 'Geschafft.<br>Ab nach Hause.'
      }
    : tdS.length
      ? { p: 1, b: hm(tot), s: 'Stunden heute', h: 'Feierabend.<br>Stark gemacht.' }
      : off
        ? {
            p: 0,
            b: 'frei',
            s: 'heute',
            h:
              aT && aT.typ === 'Urlaub'
                ? 'Urlaub.<br>Abschalten.'
                : aT && aT.typ === 'Krank'
                  ? 'Gute<br>Besserung.'
                  : 'Heute frei.<br>Genieß es.'
          }
        : nm < tmin(c.sb)
          ? { p: 0, b: esc(c.sb), s: 'Schichtbeginn', h: 'Bereit für<br>heute?' }
          : { p: 0, b: '0:00', s: 'nicht gestartet', h: 'Los geht’s.' };
  const P = Math.max(0, Math.min(1, R.p)),
    C = 2 * Math.PI * 54,
    pw = v => Math.max(0, Math.min(100, v * 100)).toFixed(0);
  const ring = `<svg viewBox="0 0 128 128" aria-hidden="true"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb340"/><stop offset="1" stop-color="#ff6a00"/></linearGradient></defs><circle cx="64" cy="64" r="54" class="rt"/><circle cx="64" cy="64" r="54" class="rp"${P < 0.01 ? ' style="display:none"' : ''} stroke-dasharray="${(C * P).toFixed(1)} ${C.toFixed(1)}"/></svg>`;
  el.innerHTML = `<div class="greet hero"><div class="hhead"><span>${hi}${nmn ? ', ' + esc(nmn) : ''}</span><span>${esc(now.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }))}</span></div>
  <div class="hmain"><button class="ring${runToday && !r.ps ? ' live' : ''}" data-gto="shiftCard" aria-label="Schicht: ${R.b} ${R.s}">${ring}<span class="rc"><b>${R.b}</b><small>${R.s}</small></span></button>
  <h3 class="hclaim">${R.h}</h3></div>
  <div class="hstats"><button class="hs" data-dedit="${td}"><span>Heute</span><b>${hm(istT)}</b><i><u style="width:${pw(sollT ? istT / sollT : 0)}%"></u></i></button>
  ${(() => {
    const ym0 = td.slice(0, 7),
      f = ym0 + '-01',
      n = new Date(+ym0.slice(0, 4), +ym0.slice(5), 0).getDate();
    let mi = lv,
      ms = 0;
    for (let i = 0; i < n; i++) {
      const d = addD(f, i);
      ms += sollD(d, c);
      if (d <= td) {
        const rr = dayRow(d, c, I);
        mi += rr.ist + rr.cr;
      }
    }
    return `<button class="hs" data-z="konto"><span>Monat</span><b>${hm(mi)}</b><i><u style="width:${pw(ms ? mi / ms : 0)}%"></u></i></button>`;
  })()}
  <button class="hs" data-z="konto"><span>Gleitzeit</span><b class="${sal < -0.004 ? 'neg' : 'pos'}">${fh(sal)}</b><i class="dot"></i></button></div>
  ${(() => {
    const gm = (runToday && r.m && S.get(r.m)) || curM();
    if (!gm)
      return `<div class="glines"><button class="gline" id="addM"><span>🚜</span><div><small>Heute auf</small><b>Noch kein Gerät – jetzt anlegen</b></div></button></div>`;
    return `<div class="glines"><button class="gline" data-nav="sit"><span>${icon(gm)}</span><div><small>Heute auf · antippen zum Wechseln</small><b>${esc(gm.name)}${gm.model ? ' · ' + esc(gm.model) : ''}</b></div></button></div>`;
  })()}
  ${payLine()}
  <p class="hsub">${sub}</p>
  ${!c.name ? `<div class="gname"><input id="gName" placeholder="Wie heißt du?" autocomplete="given-name" aria-label="Vorname"><button class="btn sm" data-gname="1">OK</button></div>` : ''}
  ${q}${nOpen ? `<div class="gchips"><button class="gchip" data-gto="todo">${nOpen} ${nOpen === 1 ? 'Punkt' : 'Punkte'} offen</button></div>` : ''}</div>`;
}
function pauseAnswer(a) {
  const c = cD(zc(), dstr(new Date())),
    td = dstr(new Date()),
    r = run(),
    e = S.get('sa-' + td),
    isRun = r && r.auto && dstr(new Date(r.start)) === td;
  if (a === 'ja') {
    if (isRun) put({ ...r, pc: 1 });
    else if (e) put({ ...e, pc: 1 });
    toast('Danke – Pause ist eingetragen');
  } else if (a === 'nein') {
    if (isRun) put({ ...r, pm: 0, ps: null, ap: 2, pc: 1 });
    else if (e) put({ ...e, pause: 0, pc: 1, auto: false });
    const lv = isRun ? liveH() : e ? shiftHours({ ...e, pause: 0 }) : 0;
    toast(lv > 6 ? 'Pause entfernt. Achtung: ab 6 h Arbeit sind 30 min Pause Pflicht.' : 'Pause entfernt');
  } else {
    if (isRun) $('#editPause').click();
    else if (e) shiftForm({ ...e, pc: 1 });
  }
}
function renderDash() {
  renderZeit();
  const r = run(),
    M = machines(),
    td = dstr(new Date());
  const hToday = all('shift')
    .filter(e => e.date === td)
    .reduce((a, e) => a + shiftHours(e), 0);
  const sitSel = `<label class="sit">Ich sitze gerade auf<select id="runM"><option value="">– Gerät wählen –</option>${M.map(m => `<option value="${esc(m.id)}"${r && r.m === m.id ? ' selected' : ''}>${esc(m.name)}${m.model ? ' · ' + esc(m.model) : ''}</option>`).join('')}</select></label>`;
  const c = cD(zc(), dstr(new Date())),
    tdS = all('shift')
      .filter(e => e.date === td)
      .sort((a, b) => a.start.localeCompare(b.start)),
    aT = absOn(td),
    hT = holName(td, c),
    nm = new Date().getHours() * 60 + new Date().getMinutes();
  const prog = (a, b, x) => Math.max(0, Math.min(100, ((x - a) / Math.max(1, b - a)) * 100)),
    dl = `<span class="note">${esc(pdate(td).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long' }))}</span>`;
  const pmark =
    c.ps && c.sp
      ? `<u style="left:${prog(tmin(c.sb), tmin(c.se), tmin(c.ps))}%;width:${(c.sp / Math.max(1, tmin(c.se) - tmin(c.sb))) * 100}%"></u>`
      : '';
  if (r) {
    const st = new Date(r.start),
      stm = st.getHours() * 60 + st.getMinutes(),
      pm = Math.round(pauseMs(r) / 60000);
    $('#shiftCard').innerHTML =
      `<div class="shtop"><span class="st${r.ps ? ' p' : ''}">${r.ps ? 'Pause' : 'Schicht läuft'}${r.auto ? ' · automatisch' : ''}</span>${dl}</div>
    <div class="shbig" id="dashClock"></div><div class="dprog"><i style="width:${prog(stm, tmin(c.se), nm)}%"></i>${pmark}</div><div class="dpl"><span>${tstr(st)}</span><span>${esc(c.se)}</span></div>
    <div class="tchips"><button class="tchip" id="editRun"><span>Beginn</span><b>${tstr(st)}</b></button><button class="tchip" id="editPause"><span>Pause</span><b>${pm} min</b></button><button class="tchip" id="stopChip"><span>Ende${r.auto ? ' (auto)' : ''}</span><b>${esc(c.se)}</b></button></div>
    <div class="s note" id="dashSub"></div>${r.m ? '' : sitSel}
    <div class="row"><button class="btn ${r.ps ? 'y' : 'ghost'}" id="pauseBtn">${r.ps ? 'Pause beenden' : 'Pause starten'}</button><button class="btn" id="stop">Schicht beenden</button></div>
    <div class="row" style="margin-top:4px"><button class="lnk" id="cancelRun">Verwerfen</button><button class="lnk" data-dedit="${td}">Ganzen Tag bearbeiten</button></div>`;
  } else if (tdS.length) {
    const e = tdS[tdS.length - 1],
      tot = tdS.reduce((x, y) => x + shiftHours(y), 0);
    $('#shiftCard').innerHTML =
      `<div class="shtop"><span class="st off">Schicht erledigt${e.auto ? ' · automatisch' : ''}</span>${dl}</div>
    <div class="shbig">${hm(tot)} h</div><div class="tchips"><button class="tchip" data-eshift="${esc(tdS[0].id)}"><span>Beginn</span><b>${esc(tdS[0].start)}</b></button><button class="tchip" data-eshift="${esc(e.id)}"><span>Pause</span><b>${tdS.reduce((x, y) => x + (y.pause || 0), 0)} min</b></button><button class="tchip" data-eshift="${esc(e.id)}"><span>Ende</span><b>${esc(e.end)}</b></button></div>
    <div class="row"><button class="btn ghost" data-dedit="${td}">Tag bearbeiten</button><button class="btn ghost" id="startRun">Neue Schicht</button></div>`;
  } else {
    const off = aT || hT || !workD(td, c),
      before = c.auto && c.setup && !off && nm < tmin(c.sb);
    $('#shiftCard').innerHTML =
      `<div class="shtop"><span class="st off">${off ? esc(aT ? (aT.typ === 'Frei' ? 'Heute frei' : aT.typ) : hT || 'Kein Arbeitstag') : before ? 'Startet automatisch um ' + esc(c.sb) : 'Keine Schicht'}</span>${dl}</div>
    <div class="shbig">${off ? 'Frei' : before ? esc(c.sb) + '–' + esc(c.se) : '0:00 h'}</div>
    <div class="note">${before ? `Pause ab ${esc(c.ps || '–')} · ${c.sp} min. Früher angefangen? Einfach jetzt starten.` : 'Ein Tipp startet die Schicht jetzt – die Uhrzeit kannst du danach ändern.'}</div>
    <div class="row"><button class="btn" id="startRun">Schicht starten</button><button class="btn ghost" data-dedit="${td}">Nachtragen</button></div>`;
  }
  renderTodo(r);
  const al = [];
  for (const m of M) {
    const dn = dmgOpen(m.id);
    if (dn.length)
      al.push(
        `<button type="button" class="warn" data-dmg="${esc(dn[0].id)}" style="width:100%;text-align:left;font:inherit;cursor:pointer">${esc(m.name)}: ${dn.length === 1 ? 'Schaden' : dn.length + ' Schäden'} noch nicht gemeldet (${dn.map(x => esc(x.part)).join(', ')}) – antippen</button>`
      );
    const dm = all('day').filter(x => mOf(x) === m.id && x.dmgFlag && !x.rep);
    if (dm.length)
      al.push(
        `<div class="warn">${esc(m.name)}: Schaden noch nicht gemeldet (${dm.map(x => esc(fde(x.date))).join(', ')}).</div>`
      );
  }
  $('#alerts').innerHTML = al.join('');
  $('#tiles').innerHTML =
    M.map(m => {
      const b = bstOf(m.id),
        D = day(td, m.id),
        n = chkN(m, D),
        NT = CHK(m).length,
        due = (m.tasks || DEFAULT_TASKS).filter(t => taskState(t, m.id).due).length,
        dmg = all('day').some(x => mOf(x) === m.id && x.dmgFlag && !x.rep) || dmgOpen(m.id).length > 0,
        here = r && r.m === m.id;
      return `<button class="tile${here ? ' on' : ''}" data-tile="${esc(m.id)}"><span class="ic">${icon(m)}</span><b>${esc(m.name)}</b><span class="s">${esc(m.model || m.typ || '')}</span><span class="s">Bst. ${b == null ? '–' : f1(b)}</span>
    <span class="tags">${here ? '<span class="tag y">Hier sitze ich</span>' : ''}${offDay(td) ? '<span class="tag g">heute frei</span>' : `<span class="tag ${n === NT ? 'g' : ''}">Kontrolle ${n}/${NT}</span>`}${due ? `<span class="tag r">${due} fällig</span>` : ''}${dmg ? '<span class="tag r">Schaden offen</span>' : ''}</span></button>`;
    }).join('') +
    `<button class="tile add" id="addM">+ Gerät anlegen<br><span class="s">Bagger, Radlader …</span></button>`;
  renderGreet();
  tick();
  renderHub();
}
// Krankmeldung: eigene Übersicht der Krankheitstage (krankView) und Formular (krankForm).
// Gespeichert wird wie jede Abwesenheit als { kind:'abs', typ:'Krank' } pro Arbeitstag,
// dazu au (AU-Bescheinigung vom Arzt) und note. Bleibt privat – nie im Betrieb.
function krankZeiten(y) {
  const c = zc(),
    L = all('abs')
      .filter(a => a.typ === 'Krank' && a.date.startsWith(y))
      .sort((a, b) => a.date.localeCompare(b.date)),
    P = [];
  for (const a of L) {
    const p = P[P.length - 1];
    let zus = !!p;
    if (p) for (let x = addD(p.bis, 1); x < a.date; x = addD(x, 1)) if (isWork(x, c)) zus = false;
    if (zus) {
      p.bis = a.date;
      p.L.push(a);
    } else P.push({ von: a.date, bis: a.date, L: [a] });
  }
  for (const p of P) {
    p.tage = p.L.reduce((s, a) => s + (a.half ? 0.5 : 1), 0);
    p.kal = Math.round((pdate(p.bis) - pdate(p.von)) / 864e5) + 1;
    p.au = p.L.some(a => a.au);
    p.note = (p.L.find(a => a.note) || {}).note || '';
  }
  return P;
}
const kd = s => pdate(s).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
function krankView(y) {
  const td = dstr(new Date());
  y = String(y || td.slice(0, 4));
  const P = krankZeiten(y).reverse(),
    tage = P.reduce((s, p) => s + p.tage, 0),
    ohne = P.filter(p => !p.au).length;
  const row = (p, i) => {
    const jetzt = p.von <= td && p.bis >= td;
    return `<div class="it"><div>${p.von === p.bis ? esc(kd(p.von)) : `${esc(kd(p.von))} – ${esc(kd(p.bis))}`}${jetzt ? ' <b>· läuft</b>' : ''}<div class="s">${f1(p.tage)} ${p.tage === 1 ? 'Arbeitstag' : 'Arbeitstage'} · ${p.kal} ${p.kal === 1 ? 'Kalendertag' : 'Kalendertage'} · ${p.au ? 'AU vom Arzt ✓' : 'ohne AU'}${p.note ? ' · ' + esc(p.note) : ''}</div>${p.kal >= 35 ? '<div class="s neg">Bald 6 Wochen: danach zahlt die Krankenkasse Krankengeld statt Lohnfortzahlung.</div>' : ''}</div><div class="v"><button type="button" class="x" data-kred="${i}">ändern</button> <button type="button" class="x" data-krdel="${i}">entfernen</button></div></div>`;
  };
  openSheet(
    `<h2>Krankmeldung</h2><form class="f"><div style="display:flex;justify-content:space-between;align-items:center;margin:-4px 0 10px"><button type="button" class="x" id="krPrev">‹ ${+y - 1}</button><b>${y}</b><button type="button" class="x" id="krNext">${+y + 1} ›</button></div>
  <div class="zs"><div><span>Krankheitstage ${y}</span><b>${f1(tage)}</b><small>Arbeitstage</small></div><div><span>Krankmeldungen</span><b>${P.length}</b></div><div><span>Ohne AU</span><b>${ohne}</b></div></div>
  <div class="card list" style="margin:0">${P.map(row).join('') || `<div class="empty">${y} keine Krankheitstage – bleib gesund!</div>`}</div>
  <div class="row"><button type="button" class="btn y" id="krAdd">🤒 Krankmeldung eintragen</button></div>
  <p class="note">Nur für dich – wird nie mit dem Betrieb geteilt. Krankheitstage zählen als erfüllte Sollzeit. Ab dem 4. Kalendertag brauchst du eine AU vom Arzt (§ 5 EFZG), dein Arbeitgeber darf sie auch früher verlangen. Krankmelden musst du dich trotzdem sofort am ersten Tag. Lohnfortzahlung gibt es bis 6 Wochen je Erkrankung (§ 3 EFZG).</p></form>`,
    () => {}
  );
  $('#krAdd').onclick = () => krankForm();
  $('#krPrev').onclick = () => krankView(+y - 1);
  $('#krNext').onclick = () => krankView(+y + 1);
  sheet.querySelectorAll('[data-kred]').forEach(b => (b.onclick = () => krankForm(P[+b.dataset.kred])));
  sheet.querySelectorAll('[data-krdel]').forEach(
    b =>
      (b.onclick = () => {
        const p = P[+b.dataset.krdel];
        for (const a of p.L) del(a.id);
        render();
        krankView(y);
        toast('Krankmeldung entfernt', () => {
          for (const a of p.L) put(a, true);
          render();
          krankView(y);
        });
      })
  );
}
function krankForm(p) {
  const td = dstr(new Date());
  openSheet(
    `<h2>${p ? 'Krankmeldung ändern' : 'Krankmeldung eintragen'}</h2><form class="f">
  <div class="g2"><label>Krank ab<input type="date" name="von" value="${p ? p.von : td}" required></label><label>Voraussichtlich bis<input type="date" name="bis" value="${p ? p.bis : td}" required></label></div>
  <label class="cb"><input type="checkbox" name="au"${p && p.au ? ' checked' : ''}> AU-Bescheinigung vom Arzt</label>
  <label class="cb"><input type="checkbox" name="half"${p && p.L.every(a => a.half) ? ' checked' : ''}> Nur halber Tag (z. B. mittags heimgegangen)</label>
  <label>Notiz<input name="note" maxlength="120" placeholder="z. B. Arzt, krankgemeldet bei …" value="${esc(p ? p.note : '')}"></label>
  <p class="note">Freie Tage und Feiertage werden übersprungen. Geht es länger, einfach „bis“ später ändern.</p>${btns('Speichern')}</form>`,
    d => {
      if (d.bis < d.von) {
        toast('„Bis“ liegt vor „Von“');
        return false;
      }
      const c = zc(),
        note = (d.note || '').trim().slice(0, 120);
      if (p) for (const a of p.L) del(a.id);
      let n = 0;
      for (let x = d.von; x <= d.bis; x = addD(x, 1)) {
        if (!c.days.includes(pdate(x).getDay()) || holName(x, c)) continue;
        put(
          {
            id: 'a-' + x,
            kind: 'abs',
            date: x,
            typ: 'Krank',
            half: !!d.half,
            au: !!d.au,
            note,
            ts: Date.now()
          },
          true
        );
        if (!d.half) for (const e of all('shift')) if (e.date === x && e.auto && !lockedE(e)) del(e.id);
        n++;
      }
      render();
      toast(
        n ? `Gute Besserung! ${n} ${n === 1 ? 'Tag' : 'Tage'} eingetragen` : 'Keine Arbeitstage im Zeitraum'
      );
      krankView(d.von.slice(0, 4));
      return false;
    }
  );
}
// ======================================================================
// 17-uebersichten.js
// Reiter und Kacheln: Ansichten wechseln (showView), Kacheln (dtile), Geräte-Karten,
// Hilfe, große Schrift, Übersicht der Reiter (renderHub), Tanken, Abwesenheiten.
// ======================================================================

// ----- Übersichten: Start, Geräte, Gerät, Meine Zeit -----
const MAINV = ['start', 'geraete', 'zeit', 'verlauf'],
  SUBV = { gdetail: 'geraete', heute: 'gdetail', woche: 'gdetail', wartung: 'gdetail', einst: 'start' };
let curV = 'start';
function showView(v, dir) {
  const prev = curV;
  curV = v;
  const main = MAINV.includes(v) ? v : v === 'einst' ? '' : 'geraete';
  document.body.classList.toggle('on-start', !['heute', 'woche', 'wartung'].includes(v));
  document.body.classList.toggle('is-home', v === 'start');
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-selected', b.dataset.v === main));
  const ti = MAINV.indexOf(main),
    nt = document.querySelector('nav.tabs');
  if (nt) {
    nt.classList.toggle('noti', ti < 0);
    if (ti >= 0) nt.style.setProperty('--ti', ti);
  }
  if (ti >= 0) document.body.style.setProperty('--bgx', (1.5 - ti) * 3 + '%');
  document.querySelectorAll('main section').forEach(s => {
    s.hidden = s.id !== 'v-' + v;
    s.classList.remove('vin');
  });
  const sec = $('#v-' + v);
  if (sec && prev !== v) {
    if (dir == null) dir = MAINV.indexOf(v) >= MAINV.indexOf(prev) ? 1 : -1;
    sec.style.setProperty('--vx', (dir > 0 ? 40 : -40) + 'px');
    void sec.offsetWidth;
    sec.classList.add('vin');
    const gr = $('#greet');
    if (gr && v === 'start') {
      gr.style.setProperty('--vx', sec.style.getPropertyValue('--vx'));
      gr.classList.remove('vin');
      void gr.offsetWidth;
      gr.classList.add('vin');
    }
  }
  if (window.lockUpd) lockUpd();
  window.scrollTo(0, 0);
  renderHub();
}
const WDS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dtile = o =>
  `<button type="button" class="dt${o.cls ? ' ' + o.cls : ''}${o.val == null && !o.body ? ' slim' : ''}" ${o.attr || ''}><span class="k">${o.k}<i>${o.i || '›'}</i></span>${o.val != null ? `<span class="val ${o.vc || ''}">${o.val}</span>` : ''}${o.body || ''}${o.sub ? `<span class="sub">${o.sub}</span>` : ''}</button>`;
function mStats(m) {
  const td = dstr(new Date()),
    D = day(td, m.id),
    T = m.tasks || DEFAULT_TASKS,
    st = T.map(t => ({ t, s: taskState(t, m.id) }));
  const fu = all('fuel')
      .filter(e => mOf(e) === m.id)
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))),
    fb = fu.filter(e => e.bst != null).sort((a, b) => a.bst - b.bst);
  const r = run(),
    wd = all('day').filter(
      x => mOf(x) === m.id && x.date >= monday(td) && x.date <= addD(monday(td), 6)
    ).length;
  return {
    b: bstOf(m.id),
    n: chkN(m, D),
    nt: CHK(m).length,
    due: st.filter(x => x.s.due),
    next: st.filter(x => !x.s.due).sort((a, b) => b.s.p - a.s.p)[0],
    last: fu[0],
    cnt: fu.length,
    avg:
      fb.length > 1 && fb[fb.length - 1].bst > fb[0].bst
        ? fb.slice(1).reduce((s, e) => s + (amt(e) || 0), 0) / (fb[fb.length - 1].bst - fb[0].bst)
        : null,
    dmg: [...all('day').filter(x => mOf(x) === m.id && x.dmgFlag && !x.rep), ...dmgOpen(m.id)],
    here: !!(r && r.m === m.id),
    wd
  };
}
function mCard(m) {
  const s = mStats(m),
    cm = curM();
  return dtile({
    cls: 'wide' + (s.dmg.length || s.due.length ? ' alert' : '') + (s.here ? ' hl' : ''),
    attr: `data-gm="${esc(m.id)}"`,
    k:
      (s.here ? 'Hier sitze ich' : cm && cm.id === m.id ? 'Ausgewählt' : 'Gerät') +
      (m.fl ? ' · 👥 Betrieb' : ''),
    body: `<span class="mh"><span class="ic">${icon(m)}</span><span><b>${esc(m.name)}</b><span>${esc(m.model || m.typ || '')}</span></span></span>
    <span class="mk"><div><b>${s.b == null ? '–' : fU(m, s.b)}</b><span>${U(m)}</span></div><div>${offDay() ? '<b>frei</b>' : `<b class="${s.n === s.nt ? '' : 'neg'}">${s.n}/${s.nt}</b>`}<span>Kontrolle heute</span></div><div><b class="${s.due.length ? 'neg' : ''}">${s.due.length ? s.due.length + ' fällig' : 'ok'}</b><span>Wartung</span></div></span>`,
    sub: [
      s.last ? `Zuletzt getankt ${fde(s.last.date)} · ${f1(s.last.liter)} l` : 'Noch nicht getankt',
      s.dmg.length ? '<b class="neg">Schaden offen</b>' : ''
    ]
      .filter(Boolean)
      .join(' · ')
  });
}
const big = () => {
    try {
      return localStorage.getItem(LS + '-big') === '1';
    } catch (e) {
      return false;
    }
  },
  helpSeen = () => {
    try {
      return localStorage.getItem(LS + '-help') === '1';
    } catch (e) {
      return true;
    }
  };
function setBig(on) {
  try {
    on ? localStorage.setItem(LS + '-big', '1') : localStorage.removeItem(LS + '-big');
  } catch (e) {}
  document.body.classList.toggle('bigfont', on);
  const b = $('#bigFont');
  if (b) b.checked = on;
}
function helpView() {
  try {
    localStorage.setItem(LS + '-help', '1');
  } catch (e) {}
  const st = (n, t, s) =>
    `<div class="hstep"><b>${n}</b><div><div class="t">${t}</div><div class="s">${s}</div></div></div>`;
  openSheet(
    `<h2>So funktioniert die App</h2><form class="f">
  ${st(1, 'Morgens: Schicht starten', 'Auf <b>Start</b> den orangen Knopf „Schicht starten“ tippen.')}
  ${st(2, '„Zu tun heute“ abarbeiten', 'Betriebsstunden eintragen, Abfahrtskontrolle abhaken. Was erledigt ist, verschwindet von allein.')}
  ${st(3, 'Alles zum Gerät', 'Unten auf <b>Geräte</b> und das Gerät antippen: Tanken, Wartung, Schäden, Wochenbericht.')}
  ${st(4, 'Stunden & Urlaub', 'Unten auf <b>Zeit</b>: Woche, Gleitzeit, Urlaub, Dienstplan.')}
  ${st(5, 'Feierabend', '„Schicht beenden“ tippen. Fertig.')}
  <p class="note">Vertippt? Kein Problem – alles lässt sich später ändern: einfach den Tag antippen. Oben links (☰) findest du alles auf einen Blick.</p>
  <div class="row"><button type="button" class="btn ghost" id="hBig">${big() ? 'Normale Schrift' : 'Große Schrift'}</button><button type="button" class="btn y" data-close>Verstanden</button></div></form>`,
    () => {}
  );
  $('#hBig').onclick = () => {
    setBig(!big());
    $('#hBig').textContent = big() ? 'Normale Schrift' : 'Große Schrift';
  };
  render();
}
const nopay = () => {
  try {
    return localStorage.getItem(LS + '-nopay') === '1';
  } catch (e) {
    return false;
  }
};
function renderHub() {
  document.body.classList.toggle('nopay', nopay());
  document.body.classList.toggle('bigfont', big());
  {
    const hn = $('#hint');
    if (hn)
      hn.innerHTML = helpSeen()
        ? ''
        : `<div class="card hintc"><b>👋 Neu hier?</b><span>In einer Minute erklärt, wie die App funktioniert.</span><div class="row"><button class="btn y sm" data-nav="help">Kurz erklären</button><button class="btn ghost sm" data-hintx="1">Nicht nötig</button></div></div>`;
  }
  const M = machines(),
    cm = curM(),
    td = dstr(new Date()),
    c = zc(),
    I = istMap();
  document.querySelectorAll('.bkn').forEach(e => (e.textContent = cm ? cm.name : 'Gerät'));
  const gl = $('#gList');
  if (gl)
    gl.innerHTML =
      M.map(mCard).join('') +
      dtile({
        cls: 'wide',
        attr: 'data-nav="mach"',
        k: 'Neues Gerät',
        i: '＋',
        val: 'Gerät anlegen',
        sub: 'Bagger, Radlader, Dumper …'
      });
  const gd = $('#gDetail');
  if (gd) {
    if (!cm) gd.innerHTML = '<div class="card empty">Noch kein Gerät angelegt.</div>';
    else {
      const s = mStats(cm),
        id = esc(cm.id);
      gd.innerHTML = `<div class="gtitle"><span class="ic">${icon(cm)}</span><div><b class="gn">${esc(cm.name)}</b><span>${esc(cm.model || cm.typ || '')}${s.here ? ' · hier sitze ich' : ''}</span></div></div>
    ${run() && !s.here ? `<div class="gfoot"><button class="btn y" data-sitm="${id}">Laufende Schicht auf dieses Gerät setzen</button></div>` : ''}
    <div class="dash"><h2>Jeden Tag <small class="h2s">Kachel antippen</small></h2>
    ${dtile({ attr: 'data-hub="bst"', k: UL(cm), i: isKm(cm) ? '🛣' : '⏱', val: s.b == null ? '–' : fU(cm, s.b), sub: 'antippen zum Eintragen' })}
    ${offDay() ? dtile({ attr: `data-go="heute" data-gid="${id}"`, k: 'Kontrolle heute', i: '☀', val: 'frei', sub: 'heute keine täglichen Arbeiten' }) : dtile({ cls: s.n === s.nt ? '' : 'alert', attr: `data-go="heute" data-gid="${id}"`, k: 'Kontrolle heute', i: '✓', val: `${s.n}<small>/ ${s.nt}</small>`, vc: s.n === s.nt ? 'pos' : '', sub: s.n === s.nt ? 'alles geprüft' : 'antippen zum Abhaken' })}
    ${(() => {
      const fa = fuelAlert(cm.id);
      return dtile({
        cls: fa ? 'alert' : '',
        attr: 'data-hub="fuelv"',
        k: isE(cm) ? 'Laden' : 'Tanken',
        i: isE(cm) ? '⚡' : '⛽',
        val: s.last ? f1(amt(s.last)) + `<small>${aU(cm)}</small>` : '–',
        sub: fa
          ? `⚠ Verbrauch +${fa.pct} % (${consTxt(cm, fa.v)} statt ~${consTxt(cm, fa.med)})`
          : s.last
            ? `zuletzt ${fde(s.last.date)}${s.avg != null ? ' · Ø ' + consTxt(cm, s.avg) : ''}`
            : isE(cm)
              ? 'antippen zum Eintragen'
              : 'antippen zum Eintragen'
      });
    })()}
    ${(() => {
      const h = hands(cm.id)[0];
      return dtile({
        attr: `data-hand="${id}"`,
        k: 'Übergabe',
        i: '🤝',
        val: h ? fde(h.date) : '–',
        sub: h
          ? `${h.typ === 'ueber' ? 'an' : 'von'} ${esc(h.who || '–')} · ${esc(h.time || '')}`
          : 'an Kollegen übergeben'
      });
    })()}
    <h2>Bei Bedarf <small class="h2s">wenn nötig</small></h2>
    ${dtile({ cls: s.due.length ? 'alert' : '', attr: `data-go="wartung" data-gid="${id}"`, k: 'Wartung', i: '🔧', val: s.due.length ? s.due.length + ' fällig' : 'alles ok', vc: s.due.length ? 'neg' : '', sub: s.due.length ? esc(s.due.map(x => x.t.name).join(', ')) : s.next ? 'als Nächstes: ' + esc(s.next.t.name) : 'keine Erinnerungen' })}
    ${dtile({ attr: `data-go="woche" data-gid="${id}"`, k: 'Wochenbericht', i: '📄', val: 'KW ' + kw(td), sub: 'Woche ansehen & als PDF' })}
    ${dtile({ cls: s.dmg.length ? 'alert' : '', attr: `data-hub="dmg"`, k: 'Schäden', i: '⚠', val: s.dmg.length ? s.dmg.length + ' offen' : 'keine', vc: s.dmg.length ? 'neg' : '', sub: s.dmg.length ? 'noch nicht gemeldet' : 'Schaden melden mit Foto' })}
    ${(() => {
      const L = docs(cm.id);
      return dtile({
        attr: `data-docs="${id}"`,
        k: 'Anweisungen',
        i: '📋',
        val: L.length ? L.length + '' : '–',
        sub: L.length
          ? esc(
              L.slice(0, 2)
                .map(d => (d.nr ? 'Nr. ' + d.nr : d.title))
                .join(', ')
            ) + (L.length > 2 ? ' …' : '')
          : 'Aushänge als Foto speichern'
      });
    })()}
    </div>
    <div class="gfoot"><button class="btn ghost" data-medit="${id}">✎ Gerät bearbeiten</button></div>`;
    }
  }
  const sal = saldo(c, I),
    u = urlaub(c),
    mo = monday(td);
  let wi = 0,
    ws = 0;
  for (let i = 0; i < 7; i++) {
    const r = dayRow(addD(mo, i), c, I);
    wi += r.ist + r.cr;
    ws += sollD(addD(mo, i), c);
  }
  const ym = td.slice(0, 7),
    zs = zStart(c);
  let mi = 0,
    mdf = 0;
  for (let d = ym + '-01'; d <= td; d = addD(d, 1)) {
    if (!kIn(d, zs, I)) continue;
    const r = dayRow(d, c, I);
    mi += r.ist;
    mdf += r.diff;
  }
  const up = all('abs')
      .filter(a => a.date >= td && !FREI(a.typ))
      .sort((a, b) => a.date.localeCompare(b.date)),
    nx = up[0];
  const p7 = [...Array(7)]
    .map((_, i) => {
      const d = addD(td, i),
        a = absOn(d),
        pl = planOn(d),
        h = holName(d, c),
        sd = workD(d, c);
      const [cl, t] = a
        ? FREI(a.typ)
          ? ['f', a.typ === 'Sonntag' ? 'So.' : 'frei']
          : ['a', ABK[a.typ] || a.typ]
        : h
          ? ['f', 'Feiert.']
          : pl || sd
            ? ['w', plLbl(pl)]
            : ['f', 'frei'];
      return `<span class="${cl}">${WDS[pdate(d).getDay()]}<b>${esc(String(t))}</b></span>`;
    })
    .join('');
  const zd = $('#zDash');
  if (zd) {
    const fw = c.mod6 ? freeOf(mo) : undefined;
    zd.innerHTML = [
      '<h2>Konto &amp; Urlaub</h2>',
      dtile({
        attr: 'data-hub="konto"',
        k: 'Zeitkonto',
        i: '⏳',
        val: fh(sal),
        vc: sal < -0.004 ? 'neg' : 'pos',
        sub: (() => {
          const g = gInfo(c, I);
          return g.lv
            ? (g.lv > 1 ? '⚠ ' : '') + 'Prognose ' + fh(g.fc) + ' · Grenze +' + g.mx
            : 'Gleitzeit Plus/Minus · antippen';
        })()
      }),
      dtile({
        attr: 'data-hub="konto"',
        k: 'Diesen Monat',
        i: '📅',
        val: hm(mi) + '<small>h</small>',
        sub: `${mdf >= -0.004 ? 'Überstunden' : 'Minus'} ${fh(mdf)}`
      }),
      dtile({
        attr: 'data-hub="absv"',
        k: 'Urlaub',
        i: '🌴',
        val: f1(u.rest) + '<small>Tage frei</small>',
        sub: nx ? `nächster: ${fde(nx.date)} · ${esc(nx.typ)}` : `${f1(u.t)} genommen · ${f1(u.pl)} geplant`
      }),
      dtile({
        attr: 'data-nav="shift"',
        k: 'Schicht vergessen?',
        i: '＋',
        val: 'Eintragen',
        sub: 'Tag & Uhrzeit eintragen'
      }),
      '<h2>Monatsbericht</h2>',
      (() => {
        const ym = mnDefault(),
          L = locks()[ym],
          nowYm = td.slice(0, 7);
        return dtile({
          cls: 'wide',
          attr: 'data-nav="mn"',
          k: 'Monatsbericht',
          i: L ? '🔒' : '📄',
          val: pdate(ym + '-01').toLocaleDateString('de-DE', { month: 'long' }),
          sub: L
            ? 'abgeschlossen – PDF für den Vorgesetzten'
            : ym < nowYm
              ? 'jetzt abschließen & an den Vorgesetzten'
              : 'läuft noch – Vorschau möglich'
        });
      })(),
      '<h2>Planung</h2>',
      dtile({
        cls: 'wide',
        attr: 'data-nav="plan"',
        k: 'Dienstplan · nächste 7 Tage',
        i: '📷',
        body: `<span class="plan7">${p7}</span>`,
        sub: 'Foto vom Plan einlesen'
      }),
      c.mod6
        ? dtile({
            attr: 'data-nav="frei"',
            k: 'Freier Tag',
            i: '☀',
            val: fw
              ? WDS[pdate(fw).getDay()] + ' ' + pdate(fw).getDate() + '.'
              : fw === null
                ? 'keiner'
                : 'wählen',
            sub: 'diese Woche'
          })
        : '',
      '<h2>Meine Angaben</h2>',
      dtile({
        attr: 'data-nav="set"',
        k: 'Arbeitszeit',
        i: '⏱',
        val: f1(c.wh) + '<small>h/Woche</small>',
        sub: `${esc(c.sb)}–${esc(c.se)} · ${c.sp} min Pause`
      }),
      dtile({
        attr: 'data-nav="eintritt"',
        k: 'Im Betrieb seit',
        i: '🏢',
        val: c.eintritt
          ? pdate(c.eintritt).toLocaleDateString('de-DE', { month: 'short', year: 'numeric' })
          : '–',
        sub: c.eintritt ? esc(tenure(c.eintritt) || 'unter 1 Monat') : 'Eintrittsdatum eintragen'
      }),
      nopay()
        ? ''
        : dtile({
            attr: 'data-nav="pay"',
            k: 'Gehalt',
            i: '💶',
            val: 'Tarif',
            sub: 'Einstufung, Gruppe, Stufe'
          })
    ].join('');
  }
  const zw = $('#zWeek'),
    st = $('#zeitCard .wstrip');
  if (zw)
    zw.innerHTML =
      (st ? st.outerHTML : '') + `<p class="note" style="margin:8px 0 0">Tag antippen zum Bearbeiten</p>`;
  const sd = $('#sDash');
  if (sd) {
    sd.innerHTML = [
      dtile({
        attr: 'data-hub="konto"',
        k: 'Zeitkonto',
        i: '±',
        val: fh(sal),
        vc: sal < -0.004 ? 'neg' : 'pos',
        sub: `Woche ${hm(wi)} / ${hm(ws)} h`
      }),
      dtile({
        attr: 'data-hub="absv"',
        k: 'Urlaub',
        i: '🌴',
        val: f1(u.rest) + '<small>frei</small>',
        sub: nx ? `nächster: ${fde(nx.date)}` : 'nichts geplant'
      }),
      cm
        ? mCard(cm)
        : dtile({ cls: 'wide', attr: 'data-nav="mach"', k: 'Gerät', i: '＋', val: 'Gerät anlegen' }),
      dtile({
        cls: 'wide',
        attr: 'data-nav="plan"',
        k: 'Nächste 7 Tage',
        i: '📷',
        body: `<span class="plan7">${p7}</span>`
      })
    ].join('');
  }
}
function fuelView() {
  const m = curM();
  if (!m) return machForm();
  const s = mStats(m),
    fu = all('fuel')
      .filter(e => mOf(e) === m.id)
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  openSheet(
    `<h2>${isE(m) ? 'Laden' : 'Tanken'} · ${esc(m.name)}</h2><form class="f"><div class="zs"><div><span>Zuletzt</span><b>${s.last ? f1(amt(s.last)) + ' ' + aU(m) : '–'}</b></div><div><span>Ø Verbrauch</span><b style="font-size:18px">${s.avg != null ? consTxt(m, s.avg) : '–'}</b></div><div><span>${isE(m) ? 'Ladungen' : 'Tankungen'}</span><b>${s.cnt}</b></div></div>
  <div class="card list" style="margin:0">${
    fu
      .slice(0, 30)
      .map(
        e =>
          `<div class="it"><div>${esc(fde(e.date))} ${esc(e.time || '')}<div class="s">${e.bst != null ? 'bei ' + fU(m, e.bst) + ' ' + U(m) : ''}${e.soc != null ? ' · Akku ' + Math.round(e.soc) + ' %' : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v">${e.kwh != null ? f1(e.kwh) + ' kWh' : (isKm(m) ? '' : 'HVO ') + f1(e.liter) + ' l'}${e.adblue ? `<br>AdBlue ${f1(e.adblue)} l` : ''}</div></div>`
      )
      .join('') || `<div class="empty">${isE(m) ? 'Noch nicht geladen.' : 'Noch nicht getankt.'}</div>`
  }</div>
  <div class="row"><button type="button" class="btn y" id="fvAdd">${isE(m) ? '⚡ Laden eintragen' : '⛽ Tanken eintragen'}</button></div></form>`,
    () => {}
  );
  $('#fvAdd').onclick = fuelForm;
}
function absView() {
  const c = zc(),
    u = urlaub(c),
    td = dstr(new Date()),
    y = td.slice(0, 4),
    L = all('abs')
      .filter(a => a.date >= y + '-01-01' && !FREI(a.typ))
      .sort((a, b) => a.date.localeCompare(b.date));
  const fut = L.filter(a => a.date >= td),
    past = L.filter(a => a.date < td)
      .reverse()
      .slice(0, 15);
  const row = a =>
    `<div class="it"><div>${esc(fde(a.date))}<div class="s">${esc(a.typ)}${a.half ? ' · halber Tag' : ''}</div></div><div class="v"><button type="button" class="x" data-avdel="${esc(a.date)}">entfernen</button></div></div>`;
  openSheet(
    `<h2>Urlaub & Abwesenheit</h2><form class="f"><div class="zs"><div><span>Anspruch ${y}</span><b>${f1(u.ul + (c.rest || 0))}</b></div><div><span>Genommen</span><b>${f1(u.t)}</b></div><div><span>Noch frei</span><b class="pos">${f1(u.rest)}</b></div></div>
  <h3>Geplant</h3><div class="card list" style="margin:0">${fut.map(row).join('') || '<div class="empty">Nichts geplant.</div>'}</div>
  ${past.length ? `<h3>Vergangen</h3><div class="card list" style="margin:0">${past.map(row).join('')}</div>` : ''}
  <div class="row"><button type="button" class="btn y" id="avAdd">＋ Urlaub / Abwesenheit eintragen</button><button type="button" class="btn" id="avKr">🤒 Krankmeldung</button></div></form>`,
    () => {}
  );
  $('#avAdd').onclick = () => absForm();
  $('#avKr').onclick = () => krankView();
  sheet.querySelectorAll('[data-avdel]').forEach(b =>
    b.addEventListener('click', () => {
      const d = b.dataset.avdel,
        o = S.get('a-' + d);
      del('a-' + d);
      render();
      absView();
      toast('Entfernt', () => {
        put(o, true);
        render();
      });
    })
  );
}
// ======================================================================
// 18-menue-ansichten.js
// Unterseiten aus dem Menü: Schichten, Dienstplan-Wochen, Arbeitszeit, Eintritt, Gehalt,
// Geräte, Wartungsaufgaben.
// ======================================================================

// ----- Übersichten für die Menüpunkte -----
const ovRow = (l, v, attr) => `<div class="it"${attr || ''}><div>${l}</div><div class="v">${v}</div></div>`;
function shiftsView() {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    mo = monday(td);
  let wi = 0,
    ws = 0;
  for (let i = 0; i < 7; i++) {
    const r = dayRow(addD(mo, i), c, I);
    wi += r.ist + r.cr;
    ws += sollD(addD(mo, i), c);
  }
  const from = addD(td, -27),
    L = all('shift')
      .filter(e => e.date >= from && e.date <= td)
      .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  const by = {};
  for (const e of L) (by[e.date] = by[e.date] || []).push(e);
  const rows = Object.keys(by)
    .sort()
    .reverse()
    .map(d => {
      const r = dayRow(d, c, I);
      return `<button type="button" class="it" data-dedit="${d}" style="width:100%;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer"><div>${esc(fde(d))}<div class="s">${by[
        d
      ]
        .sort((a, b) => a.start.localeCompare(b.start))
        .map(
          e => esc(e.start + '–' + e.end) + (e.m ? ' · ' + esc(mName(e.m)) : '') + (e.auto ? ' · auto' : '')
        )
        .join(
          '\n'
        )}</div></div><div class="v">${hm(r.ist)} h<br><span class="${r.diff < -0.004 ? 'neg' : 'pos'}" style="font-weight:500">${fh(r.diff)}</span></div></button>`;
    })
    .join('');
  openSheet(
    `<h2>Schichten</h2><form class="f"><div class="zs"><div><span>Diese Woche</span><b>${hm(wi)}</b></div><div><span>Soll Woche</span><b>${hm(ws)}</b></div><div><span>Gleitzeit</span><b class="${saldo(c, I) < -0.004 ? 'neg' : 'pos'}">${fh(saldo(c, I))}</b></div></div>
  <h3>Letzte 4 Wochen</h3><div class="card list" style="margin:0">${rows || '<div class="empty">Noch keine Schichten in den letzten 4 Wochen.</div>'}</div>
  <p class="note">Tag antippen zum Ansehen oder Ändern.</p>
  <div class="row"><button type="button" class="btn y" id="svAdd">＋ Schicht nachtragen</button><button type="button" class="btn ghost" id="svK">Zeitkonto</button></div></form>`,
    () => {}
  );
  $('#svAdd').onclick = () =>
    shiftForm({ add: 1, date: td, start: c.sb, end: seD(c, td), pause: c.sp, m: (curM() || {}).id });
  $('#svK').onclick = kontoView;
}
let pvOff = 0;
function planView(off) {
  if (off != null) pvOff = off;
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    mo0 = addD(monday(td), 7 * pvOff),
    WS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const P = all('plan'),
    A = all('abs');
  const last = [...P.map(x => x.date), ...A.map(x => x.date)]
    .filter(d => d >= td)
    .sort()
    .pop();
  const nW = Math.max(2, Math.min(6, last ? Math.floor((pdate(monday(last)) - pdate(mo0)) / 6048e5) + 1 : 2));
  const cell = d => {
    const a = absOn(d),
      pl = planOn(d),
      h = holName(d, c),
      ist = I[d] || 0,
      isT = d === td,
      sd = workD(d, c);
    let t, cl;
    if (a) {
      t = a.typ === 'Frei' ? 'frei' : ABK[a.typ] || a.typ;
      cl = FREI(a.typ) ? 'f' : 'a';
    } else if (h) {
      t = 'Feiert.';
      cl = 'f';
    } else if (pl) {
      t = plLbl(pl);
      cl = 'w';
    } else if (sd) {
      t = 'Arbeit';
      cl = 'w o';
    } else {
      t = '–';
      cl = 'f';
    }
    return `<button type="button" class="pc ${cl}${isT ? ' t' : ''}${d < td ? ' past' : ''}" data-dedit="${d}"><small>${WS[(pdate(d).getDay() + 6) % 7]} ${pdate(d).getDate()}.</small><b>${esc(t)}</b>${ist ? `<small>${hm(ist)} h</small>` : ''}</button>`;
  };
  let weeks = '';
  for (let w = 0; w < nW; w++) {
    const mo = addD(mo0, 7 * w),
      kw = isoWeek(mo);
    weeks += `<h3>KW ${kw} · ${pdate(mo).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}–${pdate(addD(mo, 6)).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}${w === 0 && pvOff === 0 ? ' · diese Woche' : ''}</h3><div class="pgrid">${[0, 1, 2, 3, 4, 5, 6].map(i => cell(addD(mo, i))).join('')}</div>`;
  }
  const fut = [...Array(60)].map((_, i) => addD(td, i + 1));
  const nxW = fut.find(d => planOn(d) || (!absOn(d) && workD(d, c))),
    nxF = fut.find(d => {
      const a = absOn(d);
      return (a && a.typ !== 'Krank') || (!workD(d, c) && !planOn(d));
    });
  const gl = A.filter(a => a.date >= td && a.typ === 'Gleittag').length,
    ul = A.filter(a => a.date >= td && a.typ === 'Urlaub').length;
  const imp = P.length || A.some(a => a.typ === 'Sonntag');
  openSheet(
    `<div class="daynav" style="margin:0"><button type="button" class="btn ghost sm" data-pw="-1" aria-label="Früher">‹</button><h2 style="margin:0;text-align:center">Dienstplan</h2><button type="button" class="btn ghost sm" data-pw="1" aria-label="Später">›</button></div>
  <form class="f"><div class="zs"><div><span>Nächster Arbeitstag</span><b style="font-size:18px">${nxW ? esc(fde(nxW).slice(0, 10)) : '–'}</b><small>${nxW && planOn(nxW) ? (planOn(nxW).m && S.get(planOn(nxW).m) ? esc(mName(planOn(nxW).m)) : planOn(nxW).ein && EINS[planOn(nxW).ein] ? esc(EINS[planOn(nxW).ein]) : '') : ''}</small></div><div><span>Nächster freier Tag</span><b style="font-size:18px">${nxF ? esc(fde(nxF).slice(0, 10)) : '–'}</b></div><div><span>Geplant</span><b style="font-size:18px">${ul} U · ${gl} G</b><small>Urlaub · Gleittage</small></div></div>
  ${imp ? '' : '<div class="note">Noch kein Dienstplan übernommen – lade ein Foto hoch, dann siehst du ihn hier.</div>'}
  ${weeks}
  <div class="plg"><span class="pc w"></span>Arbeit <span class="pc f"></span>frei / Sonntag <span class="pc a"></span>Urlaub, Gleittag, Krank</div>
  <div class="row"><button type="button" class="btn y" id="pvFoto">📷 Neuen Dienstplan per Foto</button>${pvOff ? '<button type="button" class="btn ghost" data-pw="0">Heute</button>' : ''}</div></form>`,
    () => {}
  );
  $('#pvFoto').onclick = rosterForm;
  sheet
    .querySelectorAll('[data-pw]')
    .forEach(b =>
      b.addEventListener('click', () => planView(+b.dataset.pw === 0 ? 0 : pvOff + +b.dataset.pw))
    );
}
function isoWeek(s) {
  const d = pdate(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}
function zeitView() {
  const c = zc(),
    WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    days = c.mod6
      ? 'Mo–Sa laut Dienstplan'
      : [1, 2, 3, 4, 5, 6, 0]
          .filter(d => c.days.includes(d))
          .map(d => WD[d])
          .join(', ');
  openSheet(
    `<h2>Arbeitszeit</h2><form class="f"><div class="zs"><div><span>Vertrag</span><b>${f1(c.wh)} h</b><small>pro Woche</small></div><div><span>Soll pro Tag</span><b>${hm(perDay(c))}</b></div><div><span>Tagesdienst</span><b>${hm(Math.max(0, (tmin(c.se) - tmin(c.sb) - (c.sp || 0)) / 60))}</b><small>${esc(c.sb)}–${esc(c.se)}</small></div></div>
  <div class="card list" style="margin:0">${ovRow('Soll-Rechnung', monat(c) ? 'Monats-Soll (Mo–Fr, TVöD)' : 'nur geplante Arbeitstage')}${ovRow('Arbeitstage', esc(days))}${ovRow('Kommen / Gehen', esc((c.sb || '–') + ' – ' + (c.se || '–')))}${c.mod6 || c.days.includes(6) ? ovRow('Samstag', esc((c.sb || '–') + ' – ' + (c.sse || c.se))) : ''}${ovRow('Pause', `${c.sp || 0} min${c.ps ? ' ab ' + esc(c.ps) : ''} · in der Stempelzeit enthalten`)}${ovRow('Automatische Schicht', c.auto ? 'an' : 'aus')}${ovRow('Feiertage', c.fs === 'NRW' ? 'NRW' : 'keine')}${ovRow('Zeitkonto ab', c.start ? esc(fde(c.start)) : 'erste Schicht')}${ovRow('Startsaldo', fh(c.s0 || 0) + ' h')}</div>
  <div class="row"><button type="button" class="btn y" id="zvEd">Bearbeiten</button><button type="button" class="btn ghost" id="zvK">Zeitkonto</button></div></form>`,
    () => {}
  );
  $('#zvEd').onclick = () => zeitSet();
  $('#zvK').onclick = kontoView;
}
function eintrittView() {
  const c = zc(),
    e = c.eintritt;
  if (!e) return eintrittForm();
  const y = String(new Date().getFullYear()),
    s = payStats(),
    P = pc();
  openSheet(
    `<h2>Im Betrieb seit</h2><form class="f"><div class="zs"><div><span>Eintritt</span><b style="font-size:18px">${esc(pdate(e).toLocaleDateString('de-DE'))}</b></div><div><span>Dabei seit</span><b style="font-size:18px">${esc(tenure(e) || 'unter 1 Monat')}</b></div><div><span>Urlaub ${y}</span><b>${f1(ulYear(c, y))}</b><small>Tage${e.slice(0, 4) === y ? ' (anteilig)' : ''}</small></div></div>
  <div class="card list" style="margin:0">${ovRow('Zeitkonto zählt Soll ab', esc(pdate(e).toLocaleDateString('de-DE')))}${P && P.eg ? ovRow('Einstufung', `E ${esc(P.eg)} · Stufe ${P.stufe}`) : ''}${s && s.next ? ovRow('Nächste Stufe', s.next.months <= 0 ? `Stufe ${s.next.stufe} erreicht` : `Stufe ${s.next.stufe} in ${s.next.months} ${s.next.months === 1 ? 'Monat' : 'Monaten'}`) : ''}</div>
  <div class="row"><button type="button" class="btn y" id="evEd">Bearbeiten</button></div></form>`,
    () => {}
  );
  $('#evEd').onclick = eintrittForm;
}
function payView() {
  const P = pc(),
    s = payStats();
  if (!P || !P.brutto || !s) return payForm();
  const nx = s.next;
  openSheet(
    `<h2>Gehalt &amp; Einstufung</h2><form class="f"><div class="zs"><div><span>Einstufung</span><b>${P.eg ? 'E ' + esc(P.eg) : '–'}</b><small>Stufe ${P.stufe} · ${esc(P.tarif)}</small></div><div><span>Monat geschafft</span><b>${Math.round(s.pct)} %</b></div><div><span>Nächste Stufe</span><b>${nx ? (nx.months <= 0 ? 'jetzt' : nx.months + ' M.') : P.stufe >= 6 ? 'Ende' : '–'}</b><small>${nx ? 'Stufe ' + nx.stufe + (nx.pct ? ` · +${nx.pct.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %` : '') : ''}</small></div></div>
  <button type="button" class="card" id="pvShow" style="width:100%;margin:0;text-align:left;color:inherit;font:inherit;cursor:pointer"><b>Beträge anzeigen</b><div class="s note" id="pvAmt" style="margin:4px 0 0">Tippen zum Anzeigen · ••••</div></button>
  <p class="note">Schätzung, keine Gehaltsabrechnung. Samstagszuschlag nach § 8 TVöD (20 % für 13–21 Uhr, Basis Stufe 3) – ohne Gewähr, mit der ersten Abrechnung abgleichen. Beträge verschwinden nach 15 Sekunden wieder.</p>
  <div class="row"><button type="button" class="btn y" id="pyEd">Bearbeiten</button></div></form>`,
    () => {}
  );
  $('#pyEd').onclick = payForm;
  let tm = 0;
  $('#pvShow').onclick = () => {
    const v = $('#pvAmt');
    if (v.dataset.o) {
      delete v.dataset.o;
      v.textContent = 'Tippen zum Anzeigen · ••••';
      return;
    }
    v.dataset.o = 1;
    v.innerHTML = `Tabelle + Zulagen: <b>${eur(s.G)}</b> brutto/Monat${s.netQ ? ` · ca. ${eur(s.G * s.netQ)} netto` : ''}<br>Bisher diesen Monat: <b>${eur(s.earned)}</b> brutto${s.netQ ? ` · ${eur(s.earned * s.netQ)} netto` : ''}${s.angH ? `<br>Angeordnete Mehrarbeit: ${hm(s.angH)} h – falls ausgezahlt ca. ${eur(s.angH * (s.P.brutto / ((zc().wh || 39) * 4.348) + (s.rate / 0.2) * 0.3))} brutto inkl. 30 % Zuschlag` : ''}${s.satH ? `<br>davon Samstagszuschlag: ${eur(s.zus)} (${hm(s.satH)} h × 20 %, geschätzt)` : ''}<br>Heute: +${eur(s.today * (s.netQ || 1))}${s.netQ ? ' netto' : ' brutto'}`;
    clearTimeout(tm);
    tm = setTimeout(() => {
      if (v.isConnected) {
        delete v.dataset.o;
        v.textContent = 'Tippen zum Anzeigen · ••••';
      }
    }, 15000);
  };
}
function machView() {
  const M = machines();
  if (!M.length) return machForm();
  openSheet(
    `<h2>Meine Geräte</h2><form class="f"><div class="card list" style="margin:0">${M.map(m => {
      const s = mStats(m);
      return `<div class="it"><div><b>${esc(m.name)}</b>${s.here ? ' <span class="pos" style="font-size:13px">· du sitzt drauf</span>' : ''}<div class="s">${esc(m.model || m.typ || '')}${s.b != null ? ' · ' + f1(s.b) + ' Bst.' : ''}${s.due.length ? ` · <span class="neg">${s.due.length} fällig</span>` : ' · Wartung ok'}${s.dmg.length ? ` · <span class="neg">${s.dmg.length} Schaden</span>` : ''}</div></div><div class="v" style="display:grid;gap:6px"><button type="button" class="btn ghost sm" data-mvo="${esc(m.id)}">Öffnen</button><button type="button" class="btn ghost sm" data-mve="${esc(m.id)}">Bearbeiten</button></div></div>`;
    }).join('')}</div>
  <div class="row"><button type="button" class="btn y" id="mvAdd">＋ Gerät hinzufügen</button></div></form>`,
    () => {}
  );
  $('#mvAdd').onclick = () => machForm();
  sheet
    .querySelectorAll('[data-mve]')
    .forEach(b => b.addEventListener('click', () => machForm(b.dataset.mve)));
  sheet.querySelectorAll('[data-mvo]').forEach(b =>
    b.addEventListener('click', () => {
      closeSheet();
      setCur(b.dataset.mvo);
      showView('gdetail', 1);
    })
  );
}
function tasksView() {
  const m = curM();
  if (!m) return machForm();
  const st = tasks()
    .map(t => ({ t, s: taskState(t, m.id) }))
    .sort((a, b) => b.s.p - a.s.p);
  openSheet(
    `<h2>Wartung · ${esc(m.name)}</h2><form class="f"><div class="zs"><div><span>Fällig</span><b class="${st.some(x => x.s.due) ? 'neg' : 'pos'}">${st.filter(x => x.s.due).length}</b></div><div><span>Intervalle</span><b>${st.length}</b></div><div><span>${isKm(m) ? 'km-Stand' : 'Betriebsstd.'}</span><b>${bstOf(m.id) != null ? fU(m, bstOf(m.id)) : '–'}</b>${bstRate(m.id) ? `<small>Ø ${fU(m, bstRate(m.id))} ${U(m)} pro Arbeitstag</small>` : ''}</div></div>
  <div class="card list" style="margin:0">${st.map(({ t, s }) => `<div class="it"><div><b>${esc(t.name)}</b><div class="s">${esc(s.txt || '')}</div><div style="height:5px;border-radius:9px;background:var(--line);margin-top:6px;overflow:hidden"><div style="height:100%;width:${Math.round(Math.min(1, s.p || 0) * 100)}%;background:${s.due ? 'var(--red)' : s.p > 0.8 ? 'var(--y)' : 'var(--ok)'}"></div></div></div><div class="v">${s.due ? '<span class="neg">fällig</span>' : s.p != null ? Math.round(s.p * 100) + ' %' : ''}</div></div>`).join('') || '<div class="empty">Keine Intervalle.</div>'}</div>
  <div class="row"><button type="button" class="btn y" id="tvEd">Intervalle bearbeiten</button>${machines().length > 1 ? '<button type="button" class="btn ghost" id="tvM">Anderes Gerät</button>' : ''}</div></form>`,
    () => {}
  );
  $('#tvEd').onclick = tasksForm;
  const o = $('#tvM');
  if (o) o.onclick = machView;
}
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
// ======================================================================
// 20-uebergabe.js
// Maschinenübergabe: Übergabe/Übernahme mit Tank, Betriebsstunden, Fotos; als Text teilen.
// ======================================================================

// ----- Maschinenübergabe -----
const TANK = ['voll', '¾', '½', '¼', 'Reserve'],
  AKKU = ['über 80 %', '50–80 %', '20–50 %', 'unter 20 %'],
  ADB = ['ok', 'niedrig', 'leer'],
  HZ = [
    ['sauber', 'Kabine sauber'],
    ['schm', 'Abgeschmiert'],
    ['key', 'Schlüssel übergeben']
  ];
const hands = mid =>
  all('hand')
    .filter(h => h.m === mid)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
function handText(h) {
  const m = S.get(h.m) || {},
    ue = h.typ === 'ueber',
    me_ = zc().name || drv || '';
  const L = [
    `${ue ? 'Maschinenübergabe' : 'Maschinenübernahme'}: ${m.name || ''}${m.model ? ' (' + m.model + ')' : ''}`,
    `${pdate(h.date).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}, ${h.time} Uhr`,
    ue ? `Von: ${me_} → An: ${h.who || '–'}` : `Von: ${h.who || '–'} → An: ${me_}`,
    '',
    h.bst != null ? `${UL(m)}: ${fU(m, h.bst)}` : '',
    `${isE(m) ? 'Akku' : 'Tank'}: ${h.tank}`,
    isE(m) ? '' : `AdBlue: ${h.adb}`,
    h.ort ? `Standort: ${h.ort}` : '',
    h.anb ? `Anbaugerät: ${h.anb}` : '',
    `Abfahrtskontrolle heute: ${h.chk}/${h.chkT || DAILY.length}${h.chk === (h.chkT || DAILY.length) ? ' ✓' : ''}`,
    ...HZ.filter(([k]) => !(isKm(m) && k === 'schm')).map(
      ([k, t]) => `${t}: ${h.z && h.z[k] ? 'ja' : 'nein'}`
    ),
    ''
  ];
  L.push(
    h.dmg && h.dmg.length
      ? 'Offene Schäden:\n' +
          h.dmg
            .map(d => `• ${d.part}${d.sev ? ' (' + d.sev + ')' : ''}${d.note ? ' – ' + d.note : ''}`)
            .join('\n')
      : 'Offene Schäden: keine'
  );
  if (h.due && h.due.length) L.push('Fällige Wartung: ' + h.due.join(', '));
  if (h.note) L.push('', 'Hinweise: ' + h.note);
  return L.filter((x, i, a) => x !== '' || a[i - 1] !== '')
    .join('\n')
    .trim();
}
async function handShare(h) {
  const files = [];
  if (h.pics)
    for (const d of all('dmg').filter(d => (h.dmg || []).some(x => x.id === d.id)))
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
  const data = { title: (h.typ === 'ueber' ? 'Übergabe ' : 'Übernahme ') + mName(h.m), text: handText(h) };
  try {
    if (files.length && navigator.canShare && navigator.canShare({ files }))
      await navigator.share({ ...data, files });
    else if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(data.text);
      toast('Protokoll kopiert');
    }
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Teilen nicht möglich');
  }
}
function handForm(mid, typ) {
  const m = S.get(mid);
  if (!m) return;
  const s = mStats(m),
    last = hands(mid)[0] || {},
    now = new Date(),
    td = dstr(now),
    od = dmgOpen(mid);
  const names = [
    ...new Set(
      all('hand')
        .map(h => h.who)
        .filter(Boolean)
    )
  ];
  typ = typ || 'ueber';
  openSheet(
    `<h2>${esc(m.name)}</h2><form class="f">
  <div class="seg"><label><input type="radio" name="typ" value="ueber"${typ === 'ueber' ? ' checked' : ''}> Ich übergebe</label><label><input type="radio" name="typ" value="unter"${typ === 'unter' ? ' checked' : ''}> Ich übernehme</label></div>
  <label><span id="hWho">${typ === 'ueber' ? 'An Kollegen' : 'Von Kollegen'}</span><input name="who" list="hNames" autocomplete="off" placeholder="Name"><datalist id="hNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
  <div class="g2"><label>Datum<input type="date" name="date" value="${td}" required></label><label>Uhrzeit<input type="time" name="time" value="${tstr(now)}" required></label></div>
  <label>${UL(m)}<input name="bst" inputmode="decimal" value="${isKm(m) && s.b != null ? Math.round(s.b) : inV(s.b)}"></label>
  <div class="g2"><label>${isE(m) ? 'Akku' : 'Tank'}<select name="tank">${(isE(m) ? AKKU : TANK).map(t => `<option>${t}</option>`).join('')}</select></label>
  ${isE(m) ? '<input type="hidden" name="adb" value="ok">' : `<label>AdBlue<select name="adb">${ADB.map(t => `<option>${t}</option>`).join('')}</select></label>`}</div>
  <div class="g2"><label>Standort<input name="ort" value="${esc(last.ort || '')}" placeholder="z. B. Halle 2"></label>${isKm(m) ? '' : `<label>Anbaugerät<input name="anb" value="${esc(last.anb || '')}" placeholder="z. B. Sortiergreifer"></label>`}</div>
  <p class="note">Abfahrtskontrolle heute: <b>${s.n}/${s.nt}</b>${s.n < s.nt ? ' – noch nicht alles abgehakt' : ' ✓'}</p>
  ${HZ.filter(([k]) => !(isKm(m) && k === 'schm'))
    .map(([k, t]) => `<label class="cb"><input type="checkbox" name="z_${k}"> ${t}</label>`)
    .join('')}
  <div class="card list" style="margin:0">${od.length ? od.map(d => `<div class="it"><div><b>${esc(d.part)}</b><div class="s">${esc(sevTxt(d.sev))} · ${fde(d.date)}${d.note ? ' · ' + esc(d.note) : ''}</div></div></div>`).join('') : '<div class="it"><div class="s">Keine offenen Schäden</div></div>'}${s.due.length ? `<div class="it"><div><b class="neg">Wartung fällig</b><div class="s">${esc(s.due.map(x => x.t.name).join(', '))}</div></div></div>` : ''}</div>
  ${od.some(d => (d.photos || []).length) ? '<label class="cb"><input type="checkbox" name="pics" checked> Schadensfotos mitschicken</label>' : ''}
  <label>Hinweise für den Kollegen<textarea name="note" rows="3" placeholder="z. B. Löffel wackelt leicht, Restmüll-Bunker fast voll"></textarea></label>
  <p class="note">Wird in deinem Verlauf gespeichert und danach zum Teilen geöffnet (WhatsApp, Mail …).</p>
  ${btns('Speichern & teilen')}</form>`,
    d => {
      const b = num(d.bst),
        lb = bstOf(mid);
      if (b != null && lb != null && b < lb && !confirmLow(b, lb)) return false;
      const h = {
        id: 'h-' + nid(),
        kind: 'hand',
        m: mid,
        typ: d.typ === 'unter' ? 'unter' : 'ueber',
        who: (d.who || '').trim(),
        date: d.date,
        time: d.time,
        bst: b,
        tank: [...TANK, ...AKKU].includes(d.tank) ? d.tank : '',
        adb: ADB.includes(d.adb) ? d.adb : '',
        ort: (d.ort || '').trim(),
        anb: (d.anb || '').trim(),
        chk: s.n,
        chkT: s.nt,
        z: Object.fromEntries(HZ.map(([k]) => [k, !!d['z_' + k]])),
        dmg: od.map(x => ({ id: x.id, part: x.part, sev: sevTxt(x.sev), note: x.note || '' })),
        due: s.due.map(x => x.t.name),
        pics: !!d.pics,
        note: (d.note || '').trim(),
        ts: Date.now()
      };
      put(h);
      toast('Protokoll gespeichert');
      handShare(h);
    }
  );
  sheet.querySelectorAll('[name=typ]').forEach(r =>
    r.addEventListener('change', () => {
      $('#hWho').textContent = r.value === 'ueber' ? 'An Kollegen' : 'Von Kollegen';
    })
  );
}
function handList(mid) {
  const H = hands(mid);
  openSheet(
    `<h2>Übergaben · ${esc(mName(mid))}</h2><form class="f"><div class="row"><button type="button" class="btn y" data-hnew="ueber">Ich übergebe</button><button type="button" class="btn ghost" data-hnew="unter">Ich übernehme</button></div>
  <div class="card list" style="margin:0">${
    H.length
      ? H.slice(0, 30)
          .map(
            h =>
              `<div class="it"><div><b>${h.typ === 'ueber' ? '→ an' : '← von'} ${esc(h.who || '–')}</b><div class="s">${fde(h.date)} ${esc(h.time)}${h.bst != null ? ' · ' + fU(S.get(mid), h.bst) + ' ' + U(S.get(mid)) : ''} · ${isE(S.get(mid)) ? 'Akku' : 'Tank'} ${esc(h.tank)}${h.dmg && h.dmg.length ? ` · <span class="neg">${h.dmg.length} Schaden</span>` : ''}</div></div><div class="v" style="display:grid;gap:6px"><button type="button" class="btn ghost sm" data-hsh="${esc(h.id)}">Teilen</button><button type="button" class="btn ghost sm" data-hdel="${esc(h.id)}">Löschen</button></div></div>`
          )
          .join('')
      : '<div class="it"><div class="s">Noch keine Übergabe erfasst.</div></div>'
  }</div>
  <div class="row"><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  sheet
    .querySelectorAll('[data-hnew]')
    .forEach(b => b.addEventListener('click', () => handForm(mid, b.dataset.hnew)));
  sheet
    .querySelectorAll('[data-hsh]')
    .forEach(b => b.addEventListener('click', () => handShare(S.get(b.dataset.hsh))));
  sheet.querySelectorAll('[data-hdel]').forEach(b =>
    b.addEventListener('click', () => {
      const h = S.get(b.dataset.hdel);
      if (!h) return;
      del(h.id);
      toast('Gelöscht', () => put(h));
      handList(mid);
    })
  );
}
function dmgDetail(id) {
  const d = S.get(id);
  if (!d) return;
  const m = S.get(d.m) || {};
  openSheet(
    `<h2>${esc(d.part)} · ${esc(m.name || '')}</h2><form class="f">
  <div class="zs"><div><span>Status</span><b class="${d.st === 'offen' ? 'neg' : d.st === 'erledigt' ? 'pos' : ''}" style="font-size:20px">${DST[d.st]}</b></div><div><span>Schwere</span><b style="font-size:20px" class="${d.sev === 'steht' ? 'neg' : ''}">${esc(sevTxt(d.sev))}</b></div><div><span>Datum</span><b style="font-size:20px">${esc(pdate(d.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }))}</b><small>${d.bst != null ? f1(d.bst) + ' Bst.' : ''}</small></div></div>
  <div class="card" style="margin:0;white-space:pre-line">${esc(d.note)}</div>
  ${(d.photos || []).length ? `<div class="phg big">${d.photos.map((p, i) => `<button type="button" class="ph" data-big="${esc(p)}"><img data-pid="${esc(p)}" alt="Foto ${i + 1}"></button>`).join('')}</div>` : '<div class="note">Keine Fotos.</div>'}
  ${d.repAt ? `<div class="note">Gemeldet am ${new Date(d.repAt).toLocaleDateString('de-DE')}${d.doneAt ? ' · erledigt am ' + new Date(d.doneAt).toLocaleDateString('de-DE') : ''}</div>` : ''}
  <div class="row"><button type="button" class="btn y" id="dmS">📤 ${d.st === 'offen' ? 'Melden (WhatsApp, Mail …)' : 'Nochmal teilen'}</button></div>
  <div class="row">${d.st === 'offen' ? '<button type="button" class="btn ghost" data-st="gemeldet">Ist gemeldet</button>' : ''}${d.st !== 'erledigt' ? '<button type="button" class="btn ghost" data-st="erledigt">Repariert</button>' : '<button type="button" class="btn ghost" data-st="offen">Wieder offen</button>'}</div>
  <div class="row"><button type="button" class="btn ghost" id="dmE">Bearbeiten</button><button type="button" class="btn ghost" id="dmD">Löschen</button></div>
  <div class="lnks"><button type="button" class="x" id="dmL">‹ Alle Schäden ${esc(m.name || '')}</button></div></form>`,
    () => {}
  );
  fillPhotos(sheet);
  $('#dmS').onclick = () => dmgShare(d);
  $('#dmE').onclick = () => dmgForm(d.id);
  $('#dmL').onclick = () => dmgList(d.m);
  $('#dmD').onclick = () => {
    if (!confirm('Schaden mit allen Fotos löschen?')) return;
    (d.photos || []).forEach(photoDel);
    del(d.id);
    dmgList(d.m);
    toast('Schaden gelöscht');
  };
  sheet.querySelectorAll('[data-st]').forEach(b =>
    b.addEventListener('click', () => {
      const st = b.dataset.st;
      put({
        ...d,
        st,
        repAt: st !== 'offen' ? d.repAt || Date.now() : d.repAt,
        doneAt: st === 'erledigt' ? Date.now() : null
      });
      dmgDetail(d.id);
    })
  );
  sheet.querySelectorAll('[data-big]').forEach(b =>
    b.addEventListener('click', async () => {
      const u = await photoUrl(b.dataset.big);
      if (!u) return;
      const v = document.createElement('div');
      v.className = 'phv';
      v.innerHTML = `<img src="${u}" alt=""><button type="button" class="shx" aria-label="Schließen">✕</button>`;
      v.onclick = () => v.remove();
      document.body.appendChild(v);
    })
  );
}
// ======================================================================
// 21-anleitungen.js
// Arbeitsanleitungen/Betriebsanweisungen als Fotos (nur im eigenen Konto) und Schadensliste je Gerät.
// ======================================================================

// ----- Arbeitsanleitungen / Betriebsanweisungen (Fotos, nur im eigenen Konto) -----
const docs = mid =>
  all('doc')
    .filter(d => !d.m || d.m === mid)
    .sort(
      (a, b) =>
        String(a.nr || '').localeCompare(String(b.nr || ''), 'de', { numeric: true }) ||
        String(a.title).localeCompare(b.title)
    );
async function docPhotoAdd(file) {
  const cv = await loadImg(file, 2000);
  let q = 0.78,
    b;
  for (let i = 0; i < 4; i++) {
    b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
    if (b.size < 9e5) break;
    q -= 0.1;
  }
  const pid = 'p' + nid() + '.jpg';
  await PDB.put(pid, b);
  await PDB.qAdd(pid);
  return pid;
}
function docList(mid) {
  const m = S.get(mid);
  if (!m) return;
  const L = docs(mid);
  openSheet(
    `<h2>Anweisungen · ${esc(m.name)}</h2><form class="f"><p class="note">Fotos der Aushänge (Arbeits- und Betriebsanweisungen). Sie liegen nur in deinem Konto und sind nicht öffentlich.</p>
  <div class="card list" style="margin:0">${L.length ? L.map(d => `<div class="it"><div><b>${d.nr ? 'Nr. ' + esc(d.nr) + ' · ' : ''}${esc(d.title)}</b><div class="s">${d.stand ? 'Stand ' + esc(pdate(d.stand).toLocaleDateString('de-DE')) + ' · ' : ''}${d.m ? 'nur dieses Gerät' : 'alle Geräte'} · ${(d.photos || []).length} Foto${(d.photos || []).length === 1 ? '' : 's'}</div></div><div class="v"><button type="button" class="btn ghost sm" data-dov="${esc(d.id)}">Öffnen</button></div></div>`).join('') : '<div class="it"><div class="s">Noch keine Anweisung gespeichert.</div></div>'}</div>
  <div class="row"><button type="button" class="btn y" id="docNew">+ Anweisung fotografieren</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  $('#docNew').onclick = () => docForm(mid);
  sheet
    .querySelectorAll('[data-dov]')
    .forEach(b => b.addEventListener('click', () => docView(b.dataset.dov, mid)));
}
function docForm(mid, id) {
  const o = id ? S.get(id) : null,
    ph = [...((o && o.photos) || [])],
    added = [];
  openSheet(
    `<h2>${o ? 'Anweisung bearbeiten' : 'Neue Anweisung'}</h2><form class="f">
  <label class="btn ghost" style="text-align:center;cursor:pointer">📷 Foto(s) aufnehmen<input type="file" accept="image/*" capture="environment" multiple id="docIn" hidden></label>
  <div id="docPh" class="phg"></div><div class="note" id="docMsg"></div>
  <div class="g2"><label>Nr.<input name="nr" inputmode="numeric" value="${esc((o && o.nr) || '')}" placeholder="z. B. 102"></label><label>Stand<input type="date" name="stand" value="${esc((o && o.stand) || '')}"></label></div>
  <label>Titel<input name="title" required value="${esc((o && o.title) || '')}" placeholder="z. B. Umgang mit dem Umschlagbagger"></label>
  <label>Gilt für<select name="m"><option value="${esc(mid)}"${!o || o.m ? ' selected' : ''}>nur ${esc(mName(mid))}</option><option value=""${o && !o.m ? ' selected' : ''}>alle Geräte</option></select></label>
  <p class="note">Tipp: gerade von vorne fotografieren, ohne Spiegelung in der Scheibe. Mehrere Seiten = mehrere Fotos.</p>
  ${btns('Speichern')}</form>`,
    d => {
      if (!ph.length) {
        toast('Bitte mindestens ein Foto aufnehmen');
        return false;
      }
      const t = (d.title || '').trim();
      if (!t) {
        toast('Bitte Titel angeben');
        return false;
      }
      put({
        ...(o || {}),
        id: o ? o.id : 'doc-' + nid(),
        kind: 'doc',
        m: d.m || null,
        nr: (d.nr || '').trim().slice(0, 10),
        title: t.slice(0, 80),
        stand: d.stand || '',
        photos: ph,
        ts: Date.now()
      });
      photoFlush();
      toast('Anweisung gespeichert');
      setTimeout(() => docList(mid), 50);
    }
  );
  const draw = async () => {
    const el = $('#docPh');
    if (!el) return;
    el.innerHTML = ph
      .map(
        (p, i) =>
          `<div class="ph"><img alt="Seite ${i + 1}" data-pi="${i}"><button type="button" class="phx" data-prm="${i}" aria-label="Foto entfernen">✕</button></div>`
      )
      .join('');
    for (const im of el.querySelectorAll('img')) {
      const u = await photoUrl(ph[+im.dataset.pi]);
      if (u) im.src = u;
    }
    el.querySelectorAll('[data-prm]').forEach(b =>
      b.addEventListener('click', () => {
        const p = ph.splice(+b.dataset.prm, 1)[0];
        if (added.includes(p)) photoDel(p);
        draw();
      })
    );
  };
  $('#docIn').addEventListener('change', async e => {
    const fs = [...e.target.files];
    e.target.value = '';
    const msg = $('#docMsg');
    msg.textContent = `${fs.length} Foto(s) werden gespeichert …`;
    for (const f of fs) {
      try {
        const p = await docPhotoAdd(f);
        ph.push(p);
        added.push(p);
      } catch (x) {
        msg.textContent = 'Foto konnte nicht gelesen werden.';
      }
    }
    if (msg.textContent.endsWith('…')) msg.textContent = '';
    draw();
  });
  draw();
}
async function docView(id, mid) {
  const d = S.get(id);
  if (!d) return;
  openSheet(
    `<h2>${d.nr ? 'Nr. ' + esc(d.nr) + ' · ' : ''}${esc(d.title)}</h2><form class="f"><p class="note">${d.stand ? 'Stand ' + esc(pdate(d.stand).toLocaleDateString('de-DE')) + ' · ' : ''}Bild antippen zum Vergrößern</p>
  <div id="docImgs" style="display:grid;gap:10px">${(d.photos || []).map((p, i) => `<div class="docz"><img alt="Seite ${i + 1}" data-pi="${i}" style="width:100%;border-radius:14px;display:block"></div>`).join('')}</div>
  <div class="row"><button type="button" class="btn ghost" id="docEd">Bearbeiten</button><button type="button" class="btn ghost" id="docDel">Löschen</button></div>
  <div class="row"><button type="button" class="btn ghost" id="docBack">Zurück</button></div></form>`,
    () => {}
  );
  for (const im of sheet.querySelectorAll('#docImgs img')) {
    const u = await photoUrl(d.photos[+im.dataset.pi]);
    if (u) im.src = u;
    else im.alt = 'Foto nicht verfügbar (offline?)';
  }
  sheet.querySelectorAll('.docz img').forEach(im =>
    im.addEventListener('click', () => {
      if (!im.src) return;
      const v = document.createElement('div');
      v.className = 'docv';
      v.innerHTML = `<img src="${im.src}" alt=""><div class="docb"><button type="button" class="btn y sm" data-zz="1">Größer</button><button type="button" class="btn ghost sm" data-zx="1">Schließen</button></div>`;
      const ii = v.querySelector('img');
      let z = 1;
      v.querySelector('[data-zz]').onclick = e => {
        z = z === 1 ? 2.2 : z === 2.2 ? 3.5 : 1;
        ii.style.width = z * 100 + '%';
        e.target.textContent = z === 3.5 ? 'Kleiner' : 'Größer';
      };
      v.querySelector('[data-zx]').onclick = () => v.remove();
      document.body.appendChild(v);
    })
  );
  $('#docEd').onclick = () => docForm(mid, id);
  $('#docBack').onclick = () => docList(mid);
  const del_ = $('#docDel');
  del_.onclick = () => {
    if (!del_.dataset.arm) {
      del_.dataset.arm = 1;
      del_.textContent = 'Wirklich löschen?';
      return;
    }
    for (const p of d.photos || []) photoDel(p);
    del(d.id);
    toast('Anweisung gelöscht');
    docList(mid);
  };
}
function dmgList(mid) {
  const m = mid ? S.get(mid) : curM();
  if (!m) return machForm();
  const L = dmgs(m.id),
    leg = all('day').filter(x => mOf(x) === m.id && x.dmgFlag && !x.rep);
  const row = d =>
    `<button type="button" class="it dmr" data-dm="${esc(d.id)}"><div class="dth">${(d.photos || []).length ? `<img data-pid="${esc(d.photos[0])}" alt="">` : '⚠'}</div><div style="flex:1;min-width:0"><b>${esc(d.part)}</b> <span class="pill ${d.st}">${DST[d.st]}</span><div class="s">${esc(fde(d.date))}${d.sev === 'steht' ? ' · <b class="neg">Stillstand</b>' : ''} · ${esc(d.note.slice(0, 70))}</div></div></button>`;
  openSheet(
    `<h2>Schäden · ${esc(m.name)}</h2><form class="f"><div class="zs"><div><span>Offen</span><b class="${L.some(d => d.st === 'offen') || leg.length ? 'neg' : ''}">${L.filter(d => d.st === 'offen').length + leg.length}</b></div><div><span>Gemeldet</span><b>${L.filter(d => d.st === 'gemeldet').length}</b><small>noch nicht repariert</small></div><div><span>Erledigt</span><b class="pos">${L.filter(d => d.st === 'erledigt').length}</b></div></div>
  <div class="card list" style="margin:0">${
    L.filter(d => d.st !== 'erledigt')
      .map(row)
      .join('') || '<div class="empty">Keine offenen Schäden.</div>'
  }</div>
  ${leg.length ? `<h3>Aus dem Tagesbericht, noch nicht gemeldet</h3><div class="card list" style="margin:0">${leg.map(x => `<div class="it"><div>${esc(fde(x.date))}<div class="s">${esc(x.note || '')}</div></div><div class="v"><button type="button" class="btn ghost sm" data-todo="rep" data-id="${esc(x.id)}">Gemeldet</button></div></div>`).join('')}</div>` : ''}
  ${
    L.some(d => d.st === 'erledigt')
      ? `<h3>Erledigt</h3><div class="card list" style="margin:0">${L.filter(d => d.st === 'erledigt')
          .slice(0, 20)
          .map(row)
          .join('')}</div>`
      : ''
  }
  <div class="row"><button type="button" class="btn y" id="dlA">＋ Schaden erfassen</button>${machines().length > 1 ? '<button type="button" class="btn ghost" id="dlM">Anderes Gerät</button>' : ''}</div></form>`,
    () => {}
  );
  fillPhotos(sheet);
  $('#dlA').onclick = () => dmgForm(null, m.id);
  const o = $('#dlM');
  if (o)
    o.onclick = () => {
      openSheet(
        `<h2>Welches Gerät?</h2><form class="f"><div class="card list" style="margin:0">${machines()
          .map(
            x =>
              `<button type="button" class="it dmr" data-dlm="${esc(x.id)}"><div style="flex:1">${esc(x.name)}</div><div class="v">${dmgOpen(x.id).length ? '<span class="neg">' + dmgOpen(x.id).length + ' offen</span>' : '›'}</div></button>`
          )
          .join('')}</div></form>`,
        () => {}
      );
      sheet
        .querySelectorAll('[data-dlm]')
        .forEach(b => b.addEventListener('click', () => dmgList(b.dataset.dlm)));
    };
  sheet
    .querySelectorAll('[data-dm]')
    .forEach(b => b.addEventListener('click', () => dmgDetail(b.dataset.dm)));
  sheet
    .querySelectorAll('[data-todo=rep]')
    .forEach(b => b.addEventListener('click', () => setTimeout(() => dmgList(m.id), 60)));
}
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
// ======================================================================
// 23-monatsbericht.js
// Monatsbericht für den Vorgesetzten: Daten (mnData), PDF (monthPdf), Abschluss (mnView).
// Nach dem Abschluss ist der Monat gesperrt (Server: supabase/monthly.sql).
// ======================================================================

// ----- Monatsbericht (für den Vorgesetzten; nach Abschluss unveränderbar) -----
const mnDefault = () => {
  const n = new Date();
  return n.getDate() <= 7
    ? (() => {
        const d = new Date(n.getFullYear(), n.getMonth() - 1, 1);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      })()
    : `${n.getFullYear()}-${pad(n.getMonth() + 1)}`;
};
function mnData(ym) {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    zs = zStart(c),
    [y, m] = ym.split('-').map(Number),
    first = ym + '-01',
    n = new Date(y, m, 0).getDate(),
    last = addD(first, n - 1);
  const rows = [];
  let ts = 0,
    ti = 0,
    tdf = 0,
    np = 0,
    nh = 0,
    nu = 0,
    nb = 0;
  for (let i = 0; i < n; i++) {
    const d = addD(first, i);
    if (d > td) break;
    const r = dayRow(d, c, I),
      pre = !kIn(d, zs, I);
    if (!r.soll && !r.ist && !r.a && !r.h && !sollD(d, c)) continue;
    const sh = all('shift')
        .filter(e => e.date === d)
        .sort((p, q) => p.start.localeCompare(q.start)),
      ang = angDay(d, c, I),
      ms = [...new Set(sh.map(e => mOf(e)).filter(Boolean))].map(mName);
    const pl = planOn(d),
      ein = pl && pl.ein ? EINS[pl.ein] || pl.ein : '';
    const info = [
      r.h || '',
      r.a ? r.a.typ + (r.a.half ? ' ½' : '') : '',
      ang > 0 ? 'angeordnet +' + hm(ang) : '',
      ms.join(', ') || ein
    ]
      .filter(Boolean)
      .join(' · ');
    if (!pre) {
      ts += r.soll;
      ti += r.ist + r.cr;
      tdf += r.diff;
    }
    const src = sh.length ? (sh.some(e => e.unb) ? 'unb' : sh.every(e => e.auto) ? 'plan' : 'hand') : '';
    if (src === 'plan') np++;
    else if (src === 'hand') nh++;
    else if (src === 'unb') nu++;
    const okL = sh.reduce((x, e) => {
      if (!e.okAt) return x;
      const o = dstr(new Date(e.okAt));
      return o > addD(d, 1) && (!x || o > x) ? o : x;
    }, '');
    if (okL) nb++;
    rows.push({
      d,
      von: sh.length ? sh[0].start : '',
      bis: sh.length ? sh[sh.length - 1].end : '',
      p: sh.reduce((x, e) => x + (+e.pause || 0), 0),
      ist: r.ist + r.cr,
      soll: r.soll,
      df: pre ? null : r.diff,
      info,
      src,
      okL
    });
  }
  const u = urlaub(c),
    A = angSum(first, last, c, I);
  return {
    ym,
    rows,
    ts,
    ti,
    tdf,
    ang: { h: A.h, n: A.n },
    sal: saldo(c, I, last),
    u: { t: u.t, pl: u.pl, rest: u.rest },
    src: { plan: np, hand: nh, unb: nu, ok: nb },
    done: last < td,
    cfg: { sb: c.sb, se: c.se, sp: c.sp, wh: c.wh }
  };
}
const ymName = ym => pdate(ym + '-01').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const prfNr = h =>
  String(h || '')
    .slice(0, 12)
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, '$1-');
async function monthPdf(rep, send) {
  let J;
  try {
    J = await loadPdf();
  } catch (e) {
    toast('PDF-Baustein lädt nicht – bitte mit Internet erneut versuchen');
    return;
  }
  const D = rep.data,
    o = D.opts || {},
    cf = D.cfg || {},
    doc = new J({ unit: 'mm', format: 'a4' }),
    X = 14,
    W = 182,
    G = [34, 37, 43],
    P = s => String(s).replace(/−/g, '-');
  let y = 16;
  const late = {};
  for (const e of rep.raw || []) {
    const d = e.data && e.data.date;
    if (!d || !e.updated_at || e.data.kind !== 'shift' || e.data.auto) continue;
    const u = new Date(e.updated_at),
      ud = `${u.getFullYear()}-${pad(u.getMonth() + 1)}-${pad(u.getDate())}`;
    if (ud > addD(d, 1) && (!late[d] || ud > late[d])) late[d] = ud;
  }
  if (rep.preview) {
    doc.setTextColor(235);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(90);
    doc.text('VORSCHAU', 105, 175, { angle: 35, align: 'center' });
    doc.setTextColor(0);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...G);
  doc.text('Monatsbericht ' + ymName(rep.ym), X, y);
  doc.setTextColor(0);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(
    P(`${rep.full_name || 'Name nicht hinterlegt'}${rep.pnr ? '  ·  Personal-Nr. ' + rep.pnr : ''}`),
    X,
    y
  );
  y += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  doc.text(P(`Arbeitszeit ${cf.sb}–${cf.se} inkl. ${cf.sp} min Pause · ${f1(cf.wh || 0)} h/Woche`), X, y);
  y += 4.5;
  if (rep.preview) {
    doc.setTextColor(190, 40, 30);
    doc.setFont('helvetica', 'bold');
    doc.text('VORSCHAU – Monat nicht abgeschlossen, Angaben können sich noch ändern.', X, y);
  } else {
    doc.setTextColor(...G);
    doc.setFont('helvetica', 'bold');
    const t = new Date(rep.closed_at);
    doc.text(
      P(
        `Abgeschlossen am ${t.toLocaleDateString('de-DE')} um ${t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr (Serverzeit) · Prüfnummer ${prfNr(rep.hash)}`
      ),
      X,
      y
    );
  }
  doc.setTextColor(0);
  doc.setFont('helvetica', 'normal');
  y += 6;
  const cols = [
      ['Tag', 22],
      ['Kommen', 15],
      ['Gehen', 14],
      ['Pause', 14],
      ['Ist', 14],
      ['Soll', 14],
      ['+/-', 14],
      ['Bemerkung', 75]
    ],
    RH = 5.6;
  const head = () => {
    doc.setFillColor(...G);
    doc.rect(X, y, W, RH, 'F');
    doc.setTextColor(255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    let cx = X;
    for (const [t, w] of cols) {
      doc.text(t, cx + 1.5, y + RH - 1.6);
      cx += w;
    }
    doc.setTextColor(0);
    y += RH;
  };
  head();
  doc.setFont('helvetica', 'normal');
  const fit = (t, w) => {
    t = String(t);
    if (doc.getTextWidth(t) <= w) return t;
    while (t.length > 1 && doc.getTextWidth(t + '…') > w) t = t.slice(0, -1);
    return t + '…';
  };
  (D.rows || []).forEach((r, i) => {
    if (y > 270) {
      doc.addPage();
      y = 16;
      head();
      doc.setFont('helvetica', 'normal');
    }
    const we = [0, 6].includes(pdate(r.d).getDay());
    if (i % 2 || we) {
      doc.setFillColor(we ? 236 : 245, we ? 241 : 247, we ? 238 : 246);
      doc.rect(X, y, W, RH, 'F');
    }
    const dm = x => pdate(x).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
      info = [
        r.src === 'unb'
          ? 'NICHT BESTÄTIGT'
          : late[r.d]
            ? 'nachgetragen ' + dm(late[r.d])
            : r.src === 'hand'
              ? 'von Hand'
              : r.okL
                ? 'bestätigt ' + dm(r.okL)
                : '',
        r.info
      ]
        .filter(Boolean)
        .join(' · ');
    const v = [
      pdate(r.d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }),
      r.von,
      r.bis,
      r.p ? r.p + ' min' : '',
      r.ist ? hm(r.ist) : '',
      r.soll ? hm(r.soll) : '',
      r.df == null ? '' : fh(r.df),
      info
    ];
    doc.setFontSize(8.5);
    let cx = X;
    v.forEach((t, k) => {
      if (k === 6 && r.df != null)
        doc.setTextColor(r.df < -0.004 ? 190 : 30, r.df < -0.004 ? 40 : 120, r.df < -0.004 ? 30 : 60);
      if (k === 7 && r.src === 'unb') doc.setTextColor(190, 40, 30);
      else if (k === 7 && (late[r.d] || r.src === 'hand' || r.okL)) doc.setTextColor(170, 90, 0);
      doc.text(fit(P(t), cols[k][1] - 2.5), cx + 1.5, y + RH - 1.6);
      doc.setTextColor(0);
      cx += cols[k][1];
    });
    y += RH;
  });
  doc.setDrawColor(...G);
  doc.setLineWidth(0.4);
  doc.line(X, y, X + W, y);
  y += 8;
  if (y > 230) {
    doc.addPage();
    y = 20;
  }
  const S2 = [
    ['Soll', hm(D.ts) + ' h'],
    ['Ist (inkl. Urlaub/Krank)', hm(D.ti) + ' h'],
    ['Monatssaldo', fh(D.tdf) + ' h']
  ];
  if (D.ang && D.ang.h)
    S2.push([
      'davon angeordnete Mehrarbeit',
      hm(D.ang.h) + ' h an ' + D.ang.n + ' Tag' + (D.ang.n > 1 ? 'en' : '')
    ]);
  if (D.src && (D.src.plan || D.src.hand)) {
    const T = n => n + ' Tag' + (n === 1 ? '' : 'e');
    S2.push(['Schichten', `${T(D.src.plan)} laut Dienstplan · ${T(D.src.hand)} von Hand`]);
    if (D.src.ok) S2.push(['davon später bestätigt', T(D.src.ok) + ' (App war zu)']);
    if (D.src.unb) S2.push(['NICHT BESTÄTIGT', T(D.src.unb)]);
  }
  if (o.gz)
    S2.push([
      rep.preview ? 'Gleitzeitkonto gesamt (heute)' : 'Gleitzeitkonto zum Monatsende',
      fh(D.sal) + ' h'
    ]);
  if (o.ul)
    S2.push([
      'Urlaub ' + rep.ym.slice(0, 4),
      `${f1(D.u.t)} genommen · ${f1(D.u.pl)} geplant · ${f1(D.u.rest)} Rest`
    ]);
  doc.setFontSize(10);
  S2.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.text(P(k), X, y);
    doc.setFont('helvetica', 'bold');
    doc.text(P(v), X + 70, y);
    y += 6;
  });
  y += 14;
  doc.setLineWidth(0.2);
  doc.setDrawColor(60);
  doc.line(X, y, X + 75, y);
  doc.line(X + W - 75, y, X + W, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Datum, Unterschrift Mitarbeiter/in', X, y + 4);
  doc.text('Datum, Unterschrift Vorgesetzte/r', X + W - 75, y + 4);
  doc.setFontSize(7.2);
  doc.setTextColor(120);
  doc.text(
    P(
      rep.preview
        ? 'Vorschau aus Schichtwerk. Erst der abgeschlossene Bericht ist gültig. Maßgeblich ist die betriebliche Zeiterfassung.'
        : 'Mit Schichtwerk erfasst. Name vom Admin hinterlegt, nicht änderbar. Nach Abschluss sind die Tage gesperrt. Maßgeblich ist die betriebliche Zeiterfassung.'
    ),
    X,
    286
  );
  if (!rep.preview)
    doc.text(
      'Ohne Vermerk = laut Dienstplan. "bestätigt" = App war zu, Tag später bestätigt. "von Hand" = selbst geändert, "nachgetragen" = über 1 Tag später.',
      X,
      289.5
    );
  const fname = `Monatsbericht_${rep.ym}${rep.full_name ? '_' + rep.full_name.replace(/[^\wÄÖÜäöüß-]+/g, '_') : ''}${rep.preview ? '_VORSCHAU' : ''}.pdf`;
  if (send && !rep.preview)
    return sendReport({
      kind: 'month',
      period: rep.ym,
      label: 'Monatsbericht ' + ymName(rep.ym),
      name: fname,
      blob: doc.output('blob')
    });
  await offerFile(fname, doc.output('blob'), 'application/pdf');
}
async function mnView(ym) {
  ym = ym || mnDefault();
  const nowYm = dstr(new Date()).slice(0, 7),
    past = ym < nowYm,
    [y, m] = ym.split('-').map(Number),
    c = zc();
  const nav = `<div class="daynav" style="margin:0"><button type="button" class="btn ghost sm" id="mnP" aria-label="Vormonat">‹</button><b style="text-align:center">${ymName(ym)}</b><button type="button" class="btn ghost sm" id="mnN" aria-label="Folgemonat"${ym >= nowYm ? ' disabled' : ''}>›</button></div>`;
  const wire = () => {
    $('#mnP').onclick = () => {
      const t = new Date(y, m - 2, 1);
      mnView(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`);
    };
    $('#mnN').onclick = () => {
      const t = new Date(y, m, 1);
      mnView(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`);
    };
  };
  if (!cloudOn || !me) {
    openSheet(
      `<h2>Monatsbericht Arbeitszeit</h2><form class="f"><p class="note">Der Monatsbericht braucht ein Konto. Nur so steht dein Name fest und der Monat lässt sich verbindlich abschließen.</p><div class="row"><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
      () => {}
    );
    return;
  }
  openSheet(
    `<h2>Monatsbericht Arbeitszeit</h2><form class="f">${nav}<p class="note">Lädt …</p></form>`,
    () => {}
  );
  wire();
  let prof = null,
    rep = null,
    err = '';
  if (online() && navigator.onLine) {
    try {
      const a1 = await sb.rpc('my_profile');
      if (a1.error) throw a1.error;
      prof = a1.data || {};
      const b1 = await sb.from('month_reports').select('*').eq('ym', ym).maybeSingle();
      if (b1.error) throw b1.error;
      rep = b1.data;
    } catch (e) {
      err = errTxt(e);
      if (/my_profile|month_reports|schema cache|does not exist|Could not find/i.test(err))
        err = 'Der Server ist für Monatsberichte noch nicht eingerichtet (Admin: monthly.sql ausführen).';
    }
  } else err = 'Keine Verbindung – der Monatsbericht braucht Internet.';
  if (!$('#mnP')) return;
  const D = rep ? rep.data : mnData(ym),
    name = rep ? rep.full_name : prof && prof.name,
    pnr = rep ? rep.pnr : prof && prof.pnr,
    mc = S.get('mnach') || {};
  const st = rep
    ? `<div class="note">🔒 <b>Abgeschlossen</b> am ${new Date(rep.closed_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · Prüfnummer ${prfNr(rep.hash)}<br>Die Tage dieses Monats sind gesperrt. Das PDF ist bei jedem Erstellen gleich.</div>`
    : past
      ? `<label class="cb"><input type="checkbox" name="gz"${mc.gz !== false ? ' checked' : ''}> Gleitzeitkonto gesamt mit angeben</label><label class="cb"><input type="checkbox" name="ul"${mc.ul ? ' checked' : ''}> Urlaubsstand mit angeben</label>
      <div class="note warn">Nach dem Abschluss kann <b>niemand</b> mehr Schichten oder Abwesenheiten in ${esc(ymName(ym))} ändern – auch du nicht. Prüf vorher alle Tage im Zeitkonto.</div>`
      : `<div class="note">Der Monat läuft noch. Abschließen geht ab dem 1. ${esc(pdate(`${m === 12 ? y + 1 : y}-${pad(m === 12 ? 1 : m + 1)}-01`).toLocaleDateString('de-DE', { month: 'long' }))}. Bis dahin gibt es nur eine Vorschau.</div>`;
  const noName = !rep && !(name && String(name).trim()),
    nU = rep ? 0 : unbAll(ym).length;
  openSheet(
    `<h2>Monatsbericht Arbeitszeit</h2><form class="f">${nav}
  <div class="zs"><div><span>Soll</span><b>${hm(D.ts)}</b></div><div><span>Ist</span><b>${hm(D.ti)}</b></div><div><span>Saldo</span><b class="${D.tdf < -0.004 ? 'neg' : 'pos'}">${fh(D.tdf)}</b></div></div>
  <div class="card list" style="margin:0"><div class="it"><div>Name<div class="s">vom Admin hinterlegt · nicht änderbar</div></div><div class="v"><b>${name ? esc(name) : '<span class="neg">fehlt</span>'}</b></div></div>${pnr ? `<div class="it"><div>Personal-Nr.</div><div class="v"><b>${esc(pnr)}</b></div></div>` : ''}</div>
  ${err ? `<div class="note warn">${esc(err)}</div>` : ''}${noName && !err ? '<div class="note warn">Dein Name ist noch nicht hinterlegt. Bitte den Admin, ihn bei deiner Freigabe einzutragen.</div>' : ''}
  ${nU && past ? `<div class="note warn">${nU} ${nU === 1 ? 'Tag ist' : 'Tage sind'} noch nicht bestätigt. Erst bestätigen, dann abschließen. <button type="button" class="lnk" data-unb="1">Jetzt prüfen</button></div>` : ''}${st}
  <div class="row">${rep ? '<button type="button" class="btn y" id="mnSend">An Vorgesetzte/n senden</button><button type="button" class="btn ghost" id="mnPdf">PDF erstellen</button>' : past ? `<button type="button" class="btn y" id="mnClose"${err || noName || nU ? ' disabled' : ''}>Monat abschließen</button>` : '<button type="button" class="btn ghost" id="mnPrev">Vorschau (PDF)</button>'}<button type="button" class="btn ghost" data-close>Schließen</button></div>
  ${past && !rep ? '<button type="button" class="lnk" id="mnPrev">Erst als Vorschau ansehen</button>' : ''}</form>`,
    () => {}
  );
  wire();
  const opts = () => {
    const f = sheet.querySelector('form');
    return { gz: !!(f.gz && f.gz.checked), ul: !!(f.ul && f.ul.checked) };
  };
  const pv = $('#mnPrev');
  if (pv)
    pv.onclick = () =>
      monthPdf({
        ym,
        preview: true,
        full_name: name || '',
        pnr: pnr || '',
        data: { ...mnData(ym), opts: opts() },
        raw: []
      });
  const pb = $('#mnPdf');
  if (pb) pb.onclick = () => monthPdf(rep);
  const sd = $('#mnSend');
  if (sd)
    sd.onclick = async () => {
      sd.disabled = true;
      try {
        await monthPdf(rep, true);
      } finally {
        sd.disabled = false;
      }
    };
  const cb = $('#mnClose');
  if (cb)
    cb.onclick = async () => {
      if (!cb.dataset.sure) {
        cb.dataset.sure = 1;
        cb.textContent = 'Ja, endgültig abschließen';
        cb.classList.remove('y');
        cb.classList.add('red');
        return;
      }
      cb.disabled = true;
      cb.textContent = 'Wird abgeschlossen …';
      const o = opts();
      put({ ...(S.get('mnach') || { id: 'mnach', kind: 'mcfg' }), ...o, ts: Date.now() }, true);
      try {
        await flush();
        if (
          Object.keys(outbox).filter(id => {
            const e = S.get(id);
            return e && (e.kind === 'shift' || e.kind === 'abs') && String(e.date).startsWith(ym);
          }).length
        )
          throw new Error('Es sind noch Änderungen nicht hochgeladen. Bitte mit Internet erneut versuchen.');
        const { data: r, error } = await sb.rpc('close_month', {
          p_ym: ym,
          p_data: { ...mnData(ym), opts: o }
        });
        if (error) throw error;
        await locksPull();
        toast(ymName(ym) + ' ist abgeschlossen');
        mnView(ym);
        await monthPdf(Array.isArray(r) ? r[0] : r);
      } catch (e) {
        cb.disabled = false;
        cb.textContent = 'Monat abschließen';
        delete cb.dataset.sure;
        cb.classList.add('y');
        cb.classList.remove('red');
        toast('Nicht abgeschlossen: ' + errTxt(e));
      }
    };
}
// ======================================================================
// 24-bst-foto.js
// Betriebsstunden per Foto (Texterkennung auf dem Handy) und erste Klick-Verknüpfungen.
// ======================================================================

// ----- Bst. per Foto (Texterkennung auf dem Handy) -----
function bstParse(txt, L, span = 400) {
  const C = new Map(),
    add = (v, w) => {
      if (v >= 10 && v < 1e6) {
        v = Math.round(v * 10) / 10;
        C.set(v, Math.max(C.get(v) || 0, w));
      }
    };
  for (const raw of String(txt)
    .replace(/[oO]/g, '0')
    .replace(/[lI|]/g, '1')
    .split(/\n/)
    .flatMap(l => l.match(/\d[\d., ]*\d|\d/g) || [])) {
    const t = raw.replace(/\s/g, '');
    let v = null;
    if (/^\d{1,3}(\.\d{3})+,\d$/.test(t)) v = +t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(,\d{3})+\.\d$/.test(t)) v = +t.replace(/,/g, '');
    else if (/^\d{1,3}([.,]\d{3})+$/.test(t)) v = +t.replace(/[.,]/g, '');
    else if (/^\d+[.,]\d$/.test(t)) v = +t.replace(',', '.');
    else if (/^\d+$/.test(t)) v = +t;
    else {
      const m = t.match(/\d+[.,]?\d*/g);
      if (m) for (const x of m) add(+x.replace(',', '.'), 0.5);
      continue;
    }
    add(v, t.length);
    if (/^\d+$/.test(t) && t.length >= 4) add(v / 10, t.length - 0.5);
  }
  let A = [...C.entries()].map(([v, w]) => ({ v, w }));
  if (L != null) {
    const ok = A.filter(x => x.v >= L - 0.05 && x.v <= L + span);
    if (ok.length) return ok.sort((a, b) => a.v - L - (b.v - L)).map(x => x.v);
  }
  return A.sort((a, b) => b.w - a.w || b.v - a.v)
    .map(x => x.v)
    .slice(0, 4);
}
async function bstOcr(file, L, span, prog) {
  const cv = await loadImg(file, 1600),
    W = await ocrWorker(prog),
    out = [];
  const g = document.createElement('canvas');
  g.width = cv.width;
  g.height = cv.height;
  const x = g.getContext('2d');
  x.drawImage(cv, 0, 0);
  const im = x.getImageData(0, 0, g.width, g.height),
    d = im.data;
  let mn = 255,
    mx = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = v;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  const k = 255 / Math.max(1, mx - mn);
  for (let i = 0; i < d.length; i += 4) {
    const v = (d[i] - mn) * k;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  x.putImageData(im, 0, 0);
  const inv = document.createElement('canvas');
  inv.width = g.width;
  inv.height = g.height;
  const y = inv.getContext('2d');
  y.filter = 'invert(1)';
  y.drawImage(g, 0, 0);
  try {
    for (const [c, psm] of [
      [g, '6'],
      [inv, '6'],
      [g, '11'],
      [inv, '11']
    ]) {
      await W.setParameters({ tessedit_char_whitelist: '0123456789.,h', tessedit_pageseg_mode: psm });
      const { data } = await W.recognize(c);
      out.push(data.text || '');
      const C = bstParse(out.join('\n'), L, span);
      if (C.length && L != null && C[0] >= L - 0.05 && C[0] <= L + span) break;
    }
  } finally {
    try {
      await W.setParameters({ tessedit_char_whitelist: '', tessedit_pageseg_mode: '3' });
    } catch (e) {}
  }
  return bstParse(out.join('\n'), L, span);
}
function bstForm(cam) {
  const m = (run() && run().m && S.get(run().m)) || curM();
  if (!m) return machForm();
  const td = dstr(new Date()),
    D = day(td, m.id);
  openSheet(
    `<h2>${isKm(m) ? 'Kilometerstand' : 'Bst.-Stand'} · ${esc(m.name)}</h2><form class="f"><input class="bigin" name="b" inputmode="decimal" placeholder="${inV(bstOf(m.id)) || '0'}" aria-label="${UL(m)}" required>
  <label class="btn ghost" style="text-align:center;cursor:pointer">📷 Foto vom Display<input type="file" accept="image/*" capture="environment" id="bstCam" hidden></label><div class="note" id="bstMsg" aria-live="polite"></div>
  <p class="note">${D.bst == null ? 'Wird als „Bst. bei Arbeitsbeginn“ in den Tagesbericht von heute übernommen.' : 'Wird als aktueller Stand gespeichert.'} Zuletzt: ${bstOf(m.id) != null ? fU(m, bstOf(m.id)) : '–'}${isKm(m) ? ' km' : ' · Bei mehreren Anzeigen den <b>höchsten</b> Wert eintragen.'}</p>${btns('Speichern')}</form>`,
    d => {
      const b = num(d.b);
      if (b == null) {
        toast('Bitte Zahl eingeben');
        return false;
      }
      const last = bstOf(m.id);
      if (last != null && b < last && !confirmLow(b, last)) return false;
      if (D.bst == null) saveDay({ ...D, bst: b, drv: drvOf(D) });
      else put({ id: nid(), kind: 'bst', m: m.id, date: td, time: tstr(new Date()), bst: b });
      toast((isKm(m) ? 'Kilometerstand ' : 'Bst. ') + fU(m, b) + ' gespeichert');
    }
  );
  const ci = $('#bstCam'),
    msg = $('#bstMsg'),
    f = sheet.querySelector('form');
  ci.addEventListener('change', async () => {
    const fl = ci.files[0];
    ci.value = '';
    if (!fl) return;
    msg.textContent = 'Lese Display …';
    try {
      const L = bstOf(m.id),
        C = await bstOcr(fl, L, isKm(m) ? 3000 : 400, p => {
          if (p.status === 'loading language traineddata' || p.status === 'loading tesseract core')
            msg.textContent = 'Texterkennung wird geladen …';
        });
      if (!C.length) {
        msg.textContent = 'Keine Zahl erkannt – bitte näher ran, ohne Spiegelung, oder eintippen.';
        return;
      }
      f.b.value = String(C[0]).replace('.', ',');
      msg.innerHTML = `Erkannt: <b>${f1(C[0])}</b> – bitte mit dem Display vergleichen.${
        C.length > 1
          ? ' Andere: ' +
            C.slice(1, 4)
              .map(v => `<button type="button" class="btn ghost sm" data-bv="${v}">${f1(v)}</button>`)
              .join(' ')
          : ''
      }`;
      msg.querySelectorAll('[data-bv]').forEach(b =>
        b.addEventListener('click', () => {
          f.b.value = String(b.dataset.bv).replace('.', ',');
        })
      );
    } catch (e) {
      msg.textContent = (e && e.message) || 'Foto konnte nicht gelesen werden.';
    }
  });
  if (cam === true) ci.click();
}
let lowOk = 0;
function confirmLow(b, last) {
  if (lowOk === b) {
    lowOk = 0;
    return true;
  }
  lowOk = b;
  toast(`${f1(b)} ist kleiner als ${f1(last)} – nochmal speichern zum Bestätigen`);
  return false;
}
const tickTimer = setInterval(() => {
  tick();
  if (!document.hidden) renderGreet();
}, 15000);
$('#bellBtn').addEventListener('click', notifView);
$('#todo').addEventListener('click', e => {
  if (e.target.id === 'seenShow') seenSet([]);
});
$('#todo').addEventListener('click', e => {
  if (e.target.closest('.act,button,input,a')) return;
  const row = e.target.closest('.td');
  if (!row) return;
  const inp = row.querySelector('.act input');
  if (inp) {
    inp.focus();
    return;
  }
  const b = row.querySelector('.act button.ghost') || row.querySelector('.act button');
  if (b) b.click();
});
{
  const ms = document.querySelectorAll('.meter>div');
  if (ms[1]) {
    ms[1].setAttribute('role', 'button');
    ms[1].tabIndex = 0;
    ms[1].addEventListener('click', () => {
      if (run()) startForm();
      else {
        document.querySelector('.tab[data-v=start]').click();
        setTimeout(() => $('#shiftCard').scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      }
    });
  }
}
$('#sync').addEventListener('click', () =>
  nav(typeof cloudOn !== 'undefined' && cloudOn ? 'sec:acct' : 'sec:bkInfo')
);
$('#today').addEventListener('click', () => dayEdit(dstr(new Date())));
// ======================================================================
// 25-tagesbericht-eingaben.js
// Eingaben im Tagesbericht und Blättern zwischen Tagen/Wochen.
// ======================================================================

// Tagesbericht-Eingaben
$('#dayView').addEventListener('change', e => {
  const el = e.target,
    D = { ...day(sel) };
  if (el.dataset.f) {
    const k = el.dataset.f;
    if (k === 'drv' || k === 'note') {
      D[k] = el.value.trim();
      if (k === 'drv' && !D.drv.includes(',')) {
        // Mehrere Fahrer (gemeinsames Gerät, „A, B“) ändern den eigenen gemerkten Namen nicht
        drv = D.drv;
        try {
          localStorage.setItem(LS + '-drv', drv);
        } catch (x) {}
      }
    } else D[k] = num(el.value);
    saveDay(D, true);
    if (renderDay.dirty) render();
  } else if (el.dataset.c) {
    D[el.dataset.c] = el.checked;
    if (el.dataset.c === 'dmgFlag' && !el.checked) D.rep = false;
    saveDay(D);
  }
});
$('#dayView').addEventListener('focusout', () =>
  setTimeout(() => {
    if (renderDay.dirty) render();
  }, 0)
);
$('#dSel').addEventListener('change', e => {
  if (e.target.value) {
    sel = e.target.value;
    wk0 = monday(sel);
    render();
  }
});
$('#dPrev').addEventListener('click', () => {
  sel = addD(sel, -1);
  wk0 = monday(sel);
  render();
});
$('#dNext').addEventListener('click', () => {
  sel = addD(sel, 1);
  wk0 = monday(sel);
  render();
});
$('#wPrev').addEventListener('click', () => {
  wk0 = addD(wk0, -7);
  renderWeek();
});
$('#wNext').addEventListener('click', () => {
  wk0 = addD(wk0, 7);
  renderWeek();
});
$('#wCopy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(weekText());
    toast('Woche kopiert');
  } catch (e) {
    toast('Kopieren nicht erlaubt');
  }
});
// ======================================================================
// 26-formulare.js
// Fenster (openSheet/closeSheet) und Formulare: Tanken, Schicht, Start, Wartung erledigt,
// Aufgaben, Geräte anlegen/bearbeiten. Am Ende: Umstellung alter Daten (migrate).
// ======================================================================

// ----- Formulare -----
const ov = $('#ov'),
  sheet = $('#sheet');
function openSheet(html, onSubmit) {
  sheet.innerHTML = '<button type="button" class="shx" aria-label="Schließen">✕</button>' + html;
  sheet.scrollTop = 0;
  ov.hidden = false;
  const f = sheet.querySelector('form');
  sheet.querySelector('.shx').addEventListener('click', closeSheet);
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    if (onSubmit(d, f) !== false) closeSheet();
  });
  sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
  sheet.querySelectorAll('[data-now]').forEach(b =>
    b.addEventListener('click', ev => {
      ev.preventDefault();
      const i = f.querySelector(`[name="${b.dataset.now}"]`);
      if (i) {
        i.value = tstr(new Date());
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })
  );
  const i = f.querySelector('input,select');
  if (i) i.focus();
}
function closeSheet() {
  ov.hidden = true;
  sheet.innerHTML = '';
  sheet.style.cssText = '';
}
// Fenster nach unten wegwischen (wenn ganz oben gescrollt)
(() => {
  let g = null;
  sheet.addEventListener(
    'touchstart',
    e => {
      if (e.touches.length !== 1 || e.target.closest('input,select,textarea,canvas,#rBox,.scroll')) {
        g = null;
        return;
      }
      const t = e.touches[0];
      g = { y: t.clientY, x: t.clientX, t: Date.now(), on: 0, top: sheet.scrollTop <= 0 };
    },
    { passive: true }
  );
  sheet.addEventListener(
    'touchmove',
    e => {
      if (!g || !g.top) return;
      const t = e.touches[0],
        dy = t.clientY - g.y,
        dx = t.clientX - g.x;
      if (!g.on) {
        if (dy < -6 || Math.abs(dx) > Math.abs(dy)) {
          g = null;
          return;
        }
        if (dy < 10) return;
        g.on = 1;
        g.y = t.clientY;
        sheet.style.transition = 'none';
      }
      e.preventDefault();
      g.d = Math.max(0, t.clientY - g.y);
      g.v = g.d / Math.max(1, Date.now() - g.t);
      sheet.style.transform = `translateY(${g.d}px)`;
    },
    { passive: false }
  );
  const end = () => {
    if (!g || !g.on) {
      g = null;
      return;
    }
    const d = g.d || 0,
      close = d > 110 || (g.v > 0.6 && d > 30);
    g = null;
    sheet.style.transition = 'transform .2s ease-out';
    if (close) {
      sheet.style.transform = 'translateY(110%)';
      setTimeout(closeSheet, 190);
    } else {
      sheet.style.transform = '';
      setTimeout(() => (sheet.style.cssText = ''), 210);
    }
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
})();
ov.addEventListener('click', e => {
  if (e.target === ov) closeSheet();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !ov.hidden) closeSheet();
});
const btns = lbl =>
  `<div class="row"><button class="btn y" type="submit">${lbl}</button><button class="btn ghost" type="button" data-close>Abbrechen</button></div>`;
const timeIn = (n, l, v, req) =>
  `<label>${l}<span class="tn"><input type="time" name="${n}" value="${v || ''}"${req ? ' required' : ''}><button type="button" class="btn ghost" data-now="${n}">Jetzt</button></span></label>`;
const bstIn = (n, l, v) =>
  `<label>${l}<input name="${n}" inputmode="decimal" placeholder="z. B. 968" value="${v ?? ''}"></label>`;

function fuelForm() {
  if (!curM()) return machForm();
  setTimeout(
    () =>
      sheet.querySelectorAll('[data-lit]').forEach(b =>
        b.addEventListener('click', () => {
          sheet.querySelector('[name=liter]').value = String(b.dataset.lit).replace('.', ',');
        })
      ),
    0
  );
  const n = new Date(),
    t = sel === dstr(n) ? tstr(n) : '12:00';
  const M = curM(),
    E = isE(M);
  openSheet(
    `<h2>${E ? 'Laden' : 'Tanken'} · ${esc(M.name)}</h2><form class="f">
  <div class="g2"><label>Datum<input type="date" name="date" value="${sel}" required></label>${timeIn('time', 'Uhrzeit', '')}</div>
  ${bstIn('bst', isKm(M) ? 'Kilometerstand' : 'Bst.-Stand bei Betankung', isKm(M) ? (bstNow() != null ? String(Math.round(bstNow())) : '') : inV(bstNow()))}
  ${
    E
      ? `<div class="g2"><label>Geladen (kWh)<input name="kwh" inputmode="decimal" required></label><label>Akku danach (%)<input name="soc" inputmode="numeric" placeholder="optional"></label></div>`
      : `<div class="chips" aria-label="Schnellauswahl Liter">${[
          ...new Set(
            mine('fuel')
              .filter(e => e.liter != null)
              .map(e => e.liter)
              .slice(-6)
              .concat(isKm(M) ? [100, 200, 300] : [100, 150, 200])
          )
        ]
          .slice(0, 6)
          .map(v => `<button type="button" data-lit="${v}">${f1(v)} l</button>`)
          .join('')}</div>
  <div class="g2"><label>${isKm(M) ? 'Diesel / HVO (Liter)' : 'HVO 100 (Liter)'}<input name="liter" inputmode="decimal" required></label><label>AdBlue (Liter)<input name="adblue" inputmode="decimal" placeholder="falls getankt"></label></div>`
  }
  <label>Notiz<input name="note" placeholder="${E ? 'optional, z. B. Ladesäule' : 'optional'}"></label>${btns('Speichern')}</form>`,
    d => {
      if (E) {
        const k = num(d.kwh);
        if (k == null) {
          toast('Bitte geladene kWh angeben');
          return false;
        }
        const sc = num(d.soc);
        put({
          id: nid(),
          kind: 'fuel',
          m: M.id,
          date: d.date,
          time: d.time,
          kwh: k,
          soc: sc != null ? Math.max(0, Math.min(100, sc)) : null,
          liter: null,
          bst: num(d.bst),
          note: d.note.trim()
        });
        toast('Laden gespeichert');
        return;
      }
      const l = num(d.liter);
      if (l == null) {
        toast('Bitte Liter angeben');
        return false;
      }
      put({
        id: nid(),
        kind: 'fuel',
        m: M.id,
        date: d.date,
        time: d.time,
        liter: l,
        adblue: num(d.adblue),
        bst: num(d.bst),
        note: d.note.trim()
      });
      toast('Tanken gespeichert');
    }
  );
}

// Überstunden einer Schicht: Tages-Ist (mit dieser Schicht) minus Soll des Tages
function shiftOT(e) {
  const c = zc(),
    I = istMap();
  if (e.id && S.get(e.id)) {
    const o = S.get(e.id);
    I[o.date] = (I[o.date] || 0) - shiftHours(o);
  }
  I[e.date] = (I[e.date] || 0) + shiftHours(e);
  const r = dayRow(e.date, c, I);
  return { h: shiftHours(e), soll: r.soll, diff: r.diff, pre: false, zs: c.start, a: r.a, hol: r.h };
}
const otTxt = o =>
  Math.abs(o.diff) < 0.004
    ? 'genau im Soll'
    : o.diff > 0
      ? fh(o.diff) + ' Überstunden'
      : fh(o.diff) + ' Minusstunden';
function shiftForm(pre) {
  if (!curM() && !pre) return machForm();
  const n = new Date(),
    p = pre || {},
    pm = p.m || (pre && pre.id ? '' : (curM() || {}).id);
  openSheet(
    `<h2>${p.id ? 'Schicht bearbeiten' : pre && !p.add ? 'Schicht beenden' : 'Schicht nachtragen'}</h2><form class="f">
  <div class="g2"><label>Gerät<select name="m"><option value="">– ohne Gerät –</option>${machines()
    .map(m => `<option value="${esc(m.id)}"${m.id === pm ? ' selected' : ''}>${esc(m.name)}</option>`)
    .join(
      ''
    )}</select></label><label>Datum<input type="date" name="date" value="${p.date || sel}" required></label></div>
  <div class="g2">${timeIn('start', 'Beginn', p.start, 1)}${timeIn('end', 'Ende', p.end, 1)}</div>
  <div class="g2"><label>Pause (Minuten)<input name="pause" inputmode="numeric" value="${p.pause ?? zc().sp}"></label><label>Vorlage<button type="button" class="btn ghost" id="regel" style="min-height:46px;font-size:17px">Regelschicht ${zc().sb}–${zc().se}</button></label></div>
  <div class="g2">${bstIn('bst0', 'Bst. bei Beginn', inV(p.bst0))}${bstIn('bst1', 'Bst. bei Ende', inV(bstNow()))}</div>
  <div class="zs" id="shOT"></div><div class="note" id="shOTn" style="margin-top:-6px"></div>
  <label class="cb"><input type="checkbox" name="ang"${p.ang ? ' checked' : ''}> Mehrarbeit angeordnet</label>
  <label id="angVb"${p.ang ? '' : ' hidden'}>Angeordnet von<input name="vb" placeholder="z. B. Vorarbeiter Müller" value="${esc(p.vb || '')}"></label>
  <label>Notiz<input name="note" placeholder="optional" value="${esc(p.note && p.note !== 'automatisch' ? p.note : '')}"></label>${btns('Schicht speichern')}</form>`,
    d => {
      const e = {
        id: p.id || nid(),
        kind: 'shift',
        pc: 1,
        m: d.m || null,
        date: d.date,
        start: d.start,
        end: d.end,
        pause: parseInt(d.pause) || 0,
        bst0: num(d.bst0),
        bst1: num(d.bst1),
        note: d.note.trim(),
        ...(d.ang ? { ang: true, vb: (d.vb || '').trim() } : {})
      };
      if (e.bst0 != null && e.bst1 != null && e.bst1 < e.bst0) {
        toast('Bst. Ende ist kleiner als Beginn');
        return false;
      }
      {
        const need = arbzgPause(shiftHours(e));
        if (e.pause < need) toast('Hinweis: Laut Arbeitszeitgesetz mind. ' + need + ' min Pause');
      }
      put(e);
      if (e.bst0 != null) {
        const D = day(e.date, e.m);
        if (D.bst == null) saveDay({ ...D, bst: e.bst0 });
      }
      const o = shiftOT(e);
      if (pre && !p.id && !p.add) del('run');
      toast(`Schicht gespeichert: ${hm(o.h)} h${o.pre ? '' : ' · ' + otTxt(o)}`);
    }
  );
  {
    const F = sheet.querySelector('form'),
      upd = () => {
        const el = F.elements,
          st = el.namedItem('start').value,
          en = el.namedItem('end').value,
          dt = el.namedItem('date').value;
        const box = $('#shOT'),
          nt = $('#shOTn');
        if (!st || !en || !dt) {
          box.innerHTML = '';
          nt.textContent = '';
          return;
        }
        const o = shiftOT({
          id: p.id,
          date: dt,
          start: st,
          end: en,
          pause: parseInt(el.namedItem('pause').value) || 0
        });
        box.innerHTML = `<div><span>Arbeitszeit</span><b>${hm(o.h)}</b></div><div><span>Soll am Tag</span><b>${hm(o.soll)}</b></div><div><span>${o.diff < -0.004 ? 'Minus' : 'Überstunden'}</span><b class="${o.diff < -0.004 ? 'neg' : 'pos'}">${o.pre ? '–' : fh(o.diff)}</b></div>`;
        nt.textContent = o.pre
          ? `Zählt nicht fürs Zeitkonto – das beginnt erst am ${pdate(o.zs).toLocaleDateString('de-DE')} (änderbar unter Arbeitszeit).`
          : !o.soll
            ? `${o.hol ? 'Feiertag' : o.a && o.a.typ === 'Frei' ? 'Freier Tag' : 'Kein Arbeitstag'} – die ganze Schicht zählt als Überstunden.`
            : '';
      };
    F.addEventListener('input', upd);
    F.addEventListener('change', upd);
    F.addEventListener('click', () => setTimeout(upd, 0));
    upd();
  }
  const rg = sheet.querySelector('#regel');
  if (rg)
    rg.addEventListener('click', ev => {
      ev.preventDefault();
      const f = sheet.querySelector('form').elements,
        c = zc();
      f.namedItem('start').value = c.sb;
      f.namedItem('end').value = seD(c, f.namedItem('date') && f.namedItem('date').value);
      f.namedItem('pause').value = c.sp;
    });
}

function startForm() {
  const R = run(),
    cm = (R && R.m && S.get(R.m)) || curM(),
    D = day(dstr(new Date()));
  openSheet(
    `<h2>${R ? 'Schicht bearbeiten' : 'Schicht starten'}</h2><form class="f">${timeIn('t', 'Beginn', tstr(R ? new Date(R.start) : new Date()), 1)}
  <label>Ich sitze auf<select name="m"><option value="">– später wählen –</option>${machines()
    .map(
      m =>
        `<option value="${esc(m.id)}"${cm && m.id === cm.id ? ' selected' : ''}>${esc(m.name)}${m.model ? ' · ' + esc(m.model) : ''}</option>`
    )
    .join('')}</select></label>
  ${bstIn('bst0', 'Bst. bei Arbeitsbeginn (optional)', cm ? inV(D.bst ?? bstNow()) : '')}
  <p class="note">Wird auch im Tagesbericht als „Bst. bei Arbeitsbeginn“ eingetragen. Die Uhr läuft ab der gewählten Zeit.</p>${btns('Los geht’s')}</form>`,
    d => {
      const b = num(d.bst0);
      const [hh, mm] = (d.t || tstr(new Date())).split(':').map(Number),
        st = new Date();
      st.setHours(hh, mm, 0, 0);
      if (st > new Date()) st.setDate(st.getDate() - 1);
      const mid = d.m || null;
      put({
        ...(run() || { pm: 0, ps: null }),
        id: 'run',
        kind: 'run',
        m: mid,
        start: st.getTime(),
        bst0: mid ? b : null
      });
      if (mid) {
        setCur(mid);
        if (b != null) {
          const T = day(dstr(new Date()), mid);
          saveDay({ ...T, bst: b, drv: drvOf(T) });
        }
      }
      toast('Schicht läuft');
    }
  );
}

function doneForm(tid) {
  const t = tasks().find(x => x.id === tid),
    n = new Date();
  if (!t) return;
  openSheet(
    `<h2>${esc(t.name)}</h2><form class="f">
  <div class="g2"><label>Datum<input type="date" name="date" value="${dstr(n)}" required></label>${timeIn('time', 'Uhrzeit', '')}</div>
  ${bstIn('bst', 'Bst.-Stand', inV(bstNow()))}<label>Notiz<input name="note" placeholder="optional"></label>
  <label class="cb"><input type="checkbox" name="toNote" checked> Auch als Vermerk im Tagesbericht eintragen</label>${btns('Als erledigt speichern')}</form>`,
    d => {
      const m = curM().id;
      put({
        id: nid(),
        kind: 'maint',
        m,
        task: t.id,
        date: d.date,
        time: d.time,
        bst: num(d.bst),
        note: d.note.trim()
      });
      if (d.toNote) {
        const D = day(d.date, m),
          line = `${t.name} am ${pdate(d.date).toLocaleDateString('de-DE')}`;
        saveDay({ ...D, note: D.note ? D.note + '\n' + line : line });
      }
      toast('Erledigt ✓');
    }
  );
}

function tasksForm() {
  if (!curM()) return machForm();
  let list = tasks().map(t => ({ ...t }));
  const row = (t, i) => `<div class="card"><label>Aufgabe<input name="n${i}" value="${esc(t.name)}"></label>
  <label>Fester Wochentag<select name="w${i}"><option value="">– kein fester Tag –</option>${[1, 2, 3, 4, 5, 6].map(k => `<option value="${k}"${+t.wd === k ? ' selected' : ''}>jeden ${WDL[k]}</option>`).join('')}</select></label>
  <div class="g2"><label>oder alle … ${U(curM())} (0 = nicht)<input name="h${i}" inputmode="decimal" value="${t.h || 0}"></label><label>oder alle … Tage (0 = nicht)<input name="d${i}" inputmode="numeric" value="${t.d || 0}"></label></div>
  <input type="hidden" name="id${i}" value="${esc(t.id)}"><button type="button" class="x" data-rm="${i}">entfernen</button></div>`;
  const draw = () => {
    sheet.querySelector('#tl').innerHTML = list.map(row).join('');
  };
  openSheet(
    `<h2>Erinnerungen · ${esc(curM().name)}</h2><form class="f"><div id="tl"></div><button type="button" class="btn ghost" id="addT">+ Erinnerung hinzufügen</button>${btns('Speichern')}</form>`,
    d => {
      const old = Object.fromEntries(tasks().map(t => [t.id, t]));
      const out = list
        .map((t, i) => {
          const id = d['id' + i] || nid(),
            wd = d['w' + i] ? +d['w' + i] : null,
            o = old[id] || {};
          return {
            id,
            name: (d['n' + i] || '').trim(),
            h: wd ? 0 : num(d['h' + i]) || 0,
            d: wd ? 0 : parseInt(d['d' + i]) || 0,
            wd,
            wdFrom: wd ? (o.wd === wd && o.wdFrom ? o.wdFrom : dstr(new Date())) : null,
            mode: wd ? 'wd' : o.mode === 'bst' ? 'bst' : o.mode
          };
        })
        .filter(t => t.name);
      put({ ...curM(), tasks: out, v: 2 });
      toast('Gespeichert');
    }
  );
  const sync = () => {
    const fd = Object.fromEntries(new FormData(sheet.querySelector('form')));
    list = list.map((t, i) => ({
      ...t,
      id: fd['id' + i],
      name: fd['n' + i],
      h: num(fd['h' + i]) || 0,
      d: parseInt(fd['d' + i]) || 0,
      wd: fd['w' + i] ? +fd['w' + i] : null
    }));
  };
  draw();
  sheet.querySelector('#addT').addEventListener('click', () => {
    sync();
    list.push({ id: nid(), name: '', h: 0, d: 7 });
    draw();
    sheet.querySelector(`[name=n${list.length - 1}]`).focus();
  });
  sheet.querySelector('#tl').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (b) {
      sync();
      list.splice(+b.dataset.rm, 1);
      draw();
    }
  });
}

function machList() {
  const M = machines();
  openSheet(
    `<h2>Meine Geräte</h2><form class="f"><div class="card list">${M.length ? M.map(m => `<div class="it"><div>${esc(m.name)}<div class="s">${esc(m.model || 'ohne Modell')}</div></div><div class="v"><button type="button" class="btn ghost sm" data-medit="${esc(m.id)}">Bearbeiten</button></div></div>`).join('') : '<div class="empty">Noch kein Gerät.</div>'}</div>
  ${btns('+ Gerät hinzufügen')}</form>`,
    () => {
      setTimeout(() => machForm(), 0);
    }
  );
  sheet
    .querySelectorAll('[data-medit]')
    .forEach(b => b.addEventListener('click', () => machForm(b.dataset.medit)));
}
function machForm(id) {
  const m = id ? S.get(id) : null;
  openSheet(
    `<h2>${m ? 'Gerät bearbeiten' : 'Neues Gerät'}</h2><form class="f">
  <label>Name<input name="name" required placeholder="z. B. Bagger Halle 1" value="${esc(m ? m.name : '')}"></label>
  <label>Art<select name="typ">${TYPES.map(t => `<option${((m && m.typ) || 'Bagger') === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>Modell<input name="model" placeholder="z. B. Liebherr LH 18" value="${esc(m ? m.model : '')}"></label>
  <label id="mAntr"${m && m.typ === 'LKW' ? '' : ' hidden'}>Antrieb (nur LKW)<select name="antrieb"><option value="diesel"${!m || m.antrieb !== 'elektro' ? ' selected' : ''}>Diesel / HVO</option><option value="elektro"${m && m.antrieb === 'elektro' ? ' selected' : ''}>Elektro (wird geladen)</option></select></label>
  ${(() => {
    const g = m ? (m.tasks || []).find(t => t.id === 'greif') : DEFAULT_TASKS[0],
      v = !g ? 'none' : g.wd != null && g.wd !== '' ? String(g.wd) : m && g.mode === 'bst' ? 'bst' : '';
    return `<label>An welchem Tag schmierst du den Greifer ab?<select name="greif"><option value=""${v === '' ? ' selected' : ''}>– bitte wählen –</option>${[1, 2, 3, 4, 5, 6].map(i => `<option value="${i}"${v === String(i) ? ' selected' : ''}>jeden ${WDL[i]}</option>`).join('')}<option value="bst"${v === 'bst' ? ' selected' : ''}>nach Betriebsstunden (alle 10 Bst.)</option><option value="none"${v === 'none' ? ' selected' : ''}>kein Greifer an diesem Gerät</option></select></label>`;
  })()}
  <label>Zusätzliche Prüfpunkte zur Abfahrtskontrolle<textarea name="xchk" rows="2" placeholder="einer pro Zeile, z. B. Befeuchtungskanone geprüft">${esc((m ? xItems(m) : [['', 'Schutzbelüftung auf Funktion geprüft']]).map(x => x[1]).join('\n'))}</textarea></label>
  ${btns(m ? 'Speichern' : 'Gerät anlegen')}${m ? `<button type="button" class="x" id="mDel">Gerät entfernen</button>` : ''}</form>`,
    d => {
      const name = d.name.trim();
      if (!name) {
        toast('Bitte Namen angeben');
        return false;
      }
      if (['LKW', 'Brecher'].includes(d.typ) && !d.greif) d.greif = 'none';
      const xchk = String(d.xchk || '')
        .split('\n')
        .map(x => x.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 8);
      const antrieb = d.typ === 'LKW' ? (d.antrieb === 'elektro' ? 'elektro' : 'diesel') : undefined;
      if (m) {
        put({
          ...m,
          xchk,
          antrieb,
          name,
          typ: d.typ,
          model: d.model.trim(),
          tasks: greifSet(m.tasks || DEFAULT_TASKS.map(t => ({ ...t })), d.greif)
        });
      } else {
        const first = !machines().length;
        const nm = {
          id: 'm' + nid(),
          kind: 'mach',
          xchk,
          antrieb,
          name,
          typ: d.typ,
          model: d.model.trim(),
          ord: Date.now(),
          v: 2,
          tasks: greifSet(
            DEFAULT_TASKS.map(t => ({ ...t })),
            d.greif
          )
        };
        if (first) {
          for (const e of [...S.values()])
            if (['fuel', 'maint', 'shift', 'run'].includes(e.kind) && !e.m) put({ ...e, m: nm.id }, true);
        }
        put(nm);
        setCur(nm.id);
      }
      toast('Gerät gespeichert');
    }
  );
  const b = sheet.querySelector('#mDel');
  if (b)
    b.addEventListener('click', () => {
      if (b.dataset.arm) {
        del(m.id);
        closeSheet();
        toast('Gerät entfernt – Einträge bleiben im Verlauf');
      } else {
        b.dataset.arm = 1;
        b.textContent = 'Wirklich entfernen? Nochmal tippen';
      }
    });
}
function greifSet(tasks, v) {
  const td = dstr(new Date());
  let T = tasks.map(t => ({ ...t }));
  const i = T.findIndex(t => t.id === 'greif');
  if (v === 'none') return T.filter(t => t.id !== 'greif');
  const g = i >= 0 ? T[i] : { ...DEFAULT_TASKS[0] };
  const n =
    v === 'bst'
      ? { ...g, h: 10, d: 0, wd: null, mode: 'bst' }
      : v
        ? { ...g, h: 0, d: 0, wd: +v, wdFrom: g.wd === +v && g.wdFrom ? g.wdFrom : td, mode: 'wd' }
        : g;
  if (i >= 0) T[i] = n;
  else T.unshift(n);
  return T;
}
// Alte Standard-Aufgaben entfernen, die jetzt im Tagesbericht stehen
function migrate() {
  const pp = S.get('pay'),
    zz = S.get('zeit');
  if (pp && pp.eintritt && zz) {
    if (!zz.eintritt) put({ ...zz, eintritt: pp.eintritt }, true);
    const { eintritt, ...rest } = pp;
    put(rest, true);
  }
  for (const m of machines()) {
    if (m.v !== 2) {
      const t = (m.tasks || []).filter(x => !OLD_IDS.includes(x.id));
      put({ ...m, v: 2, tasks: t.length ? t : DEFAULT_TASKS.map(x => ({ ...x })) }, true);
    }
    const n = S.get(m.id);
    if (n && (n.tasks || []).some(x => x.id === 'dkv'))
      put({ ...n, tasks: n.tasks.filter(x => x.id !== 'dkv') }, true);
  }
}
// ======================================================================
// 27-pdf-wochenbericht.js
// Wochenbericht als PDF im Layout des Bogens; Datei teilen/speichern (offerFile);
// Zahl am App-Symbol (setBadge).
// ======================================================================

const PDFLIB = 'jspdf.umd.min.js';
// ----- Wochenbericht als PDF im Layout des Bogens -----
let jsp = null;
function loadPdf() {
  return (
    jsp ||
    (jsp = new Promise((res, rej) => {
      if (window.jspdf) return res(window.jspdf.jsPDF);
      const s = document.createElement('script');
      s.src = PDFLIB;
      s.onload = () => (window.jspdf ? res(window.jspdf.jsPDF) : rej());
      s.onerror = () => {
        jsp = null;
        rej();
      };
      document.head.append(s);
    }))
  );
}
async function offerFile(name, blob, type) {
  if (window.claude) {
    const dl = await claude.use('downloads').catch(() => null);
    if (dl) {
      try {
        await dl.save({ filename: name, data: blob });
        toast('PDF gespeichert');
      } catch (e) {
        if (!e || e.code !== 'declined') toast('Speichern ging nicht (' + ((e && e.code) || 'Fehler') + ')');
      }
      return;
    }
  }
  if (typeof saveFile === 'function') {
    await saveFile(name, blob, type);
    return;
  }
  toast('Speichern ist hier nicht möglich');
}
async function weekPdf(send) {
  const cm = curM();
  if (!cm) {
    toast('Zuerst ein Gerät anlegen');
    return;
  }
  const btn = $(send ? '#wSend' : '#wPdf'),
    lbl = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'PDF wird erstellt …';
  let J;
  try {
    J = await loadPdf();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = lbl;
    toast('PDF-Baustein lädt nicht – bitte mit Internet erneut versuchen');
    return;
  }
  try {
    const doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a4' }),
      MAG = [140, 29, 107],
      X = 10,
      W = 277,
      LW = 78,
      CW = (W - LW) / 6,
      RH = 5.1;
    let y = 10;
    const ds = [0, 1, 2, 3, 4, 5].map(i => addD(wk0, i)),
      Ds = ds.map(d => day(d, cm.id)),
      Fs = ds.map(d => fuelsOn(d, cm.id)),
      K = kw(wk0),
      yr = pdate(addD(wk0, 3)).getFullYear();
    const fx = v => (v == null || v === '' ? '' : f1(v)),
      fj = (i, k) =>
        Fs[i]
          .map(e => (e[k] != null ? f1(e[k]) : ''))
          .filter(Boolean)
          .join(' / ');
    doc.setLineWidth(0.2);
    doc.setDrawColor(40);
    const txt = (t, x, yy, o) => doc.text(String(t), x, yy, o || {});
    const bar = (t, left) => {
      doc.setFillColor(...MAG);
      doc.rect(X, y, W, RH, 'FD');
      doc.setTextColor(255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(left ? 10 : 8.5);
      left ? txt(t, X + 1.5, y + RH - 1.4) : txt(t, X + W / 2, y + RH - 1.4, { align: 'center' });
      doc.setTextColor(0);
      y += RH;
    };
    const check = (cx, cy) => {
      doc.setLineWidth(0.55);
      doc.lines(
        [
          [1.1, 1.3],
          [2.5, -3]
        ],
        cx - 1.7,
        cy + 0.1
      );
      doc.setLineWidth(0.2);
    };
    const row = (label, vals, bold) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.rect(X, y, LW, RH);
      txt(label, X + 1.5, y + RH - 1.4);
      for (let i = 0; i < 6; i++) {
        const cx = X + LW + i * CW;
        doc.rect(cx, y, CW, RH);
        const v = vals[i];
        if (v === true) check(cx + CW / 2, y + RH / 2);
        else if (v != null && v !== '' && v !== false) {
          doc.setFont('helvetica', bold ? 'bold' : 'normal');
          doc.setFontSize(9);
          txt(v, cx + CW / 2, y + RH - 1.35, { align: 'center', maxWidth: CW - 2 });
        }
      }
      y += RH;
    };
    bar(`Wochenbericht ${cm.typ || 'Bagger'} ${cm.model || cm.name}`, true);
    doc.rect(X, y, LW, RH);
    doc.rect(X + LW, y, CW, RH);
    doc.rect(X + LW + CW, y, W - LW - CW, RH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    txt('Typenbezeichnung:', X + 1.5, y + RH - 1.4);
    doc.setFont('helvetica', 'normal');
    txt(cm.model || cm.name, X + LW + 1.5, y + RH - 1.4);
    doc.setTextColor(200, 30, 30);
    doc.setFontSize(7.5);
    txt(
      'Schäden sind unmittelbar nach Bekanntwerden zu dokumentieren und der Betriebs- und Fuhrparkleitung zu melden!',
      X + LW + CW + (W - LW - CW) / 2,
      y + RH - 1.5,
      { align: 'center' }
    );
    doc.setTextColor(0);
    y += RH;
    doc.setTextColor(...MAG);
    row(
      'KW ' + K,
      WD.map(d => d + ':'),
      true
    );
    doc.setTextColor(0);
    row(
      'Datum',
      ds.map(d => pdate(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }))
    );
    row(
      'Geräteführer*in',
      Ds.map(D => D.drv || '')
    );
    row(
      isKm(cm) ? 'Kilometerstand bei Arbeitsbeginn' : 'Betriebsstunden bei Arbeitsbeginn',
      Ds.map(D => fx(D.bst))
    );
    bar('tägliche Abfahrtskontrolle / Endreinigung:');
    CHK(cm).forEach(([k, l]) =>
      row(
        l + ':',
        Ds.map(D => !!D.chk[k])
      )
    );
    bar('wöchentliche Reinigungsarbeiten:');
    wkItems(cm).forEach(([k, l]) =>
      row(
        l + ':',
        Ds.map(D => !!D.wk[k])
      )
    );
    bar('Kraftstoffe:');
    row(
      'Betriebsstundenstand bei Betankung:',
      ds.map((d, i) => fj(i, 'bst'))
    );
    row(
      'HVO 100:',
      ds.map((d, i) => fj(i, 'liter'))
    );
    row(
      'AdBlue:',
      ds.map((d, i) => fj(i, 'adblue'))
    );
    bar('sonstige Betriebsstoffe:');
    row(
      'Motorenöl:',
      Ds.map(D => fx(D.motoroel))
    );
    row(
      'Hydrauliköl:',
      Ds.map(D => fx(D.hydoel))
    );
    bar('vermerkte Schäden / Wartungsarbeiten durch Instandsetzer / Fachfirma');
    const boxTop = y,
      boxH = 199 - y;
    doc.rect(X, boxTop, W, boxH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let ty = boxTop + 4.5;
    Ds.forEach((D, i) => {
      if (!D.note) return;
      const head = `${WD[i].slice(0, 2)}, ${pdate(ds[i]).toLocaleDateString('de-DE')}: `,
        tail = D.dmgFlag ? (D.rep ? ' [Schaden – gemeldet]' : ' [Schaden – NOCH NICHT gemeldet]') : '';
      const lines = doc.splitTextToSize(head + D.note.replace(/\s*\n\s*/g, '; ') + tail, W - 4);
      for (const l of lines) {
        if (ty > boxTop + boxH - 1.5) break;
        txt(l, X + 2, ty);
        ty += 4.2;
      }
    });
    doc.setFontSize(7);
    doc.setTextColor(120);
    txt(
      `Persönliches Gedächtnisprotokoll · erstellt am ${new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`,
      X,
      205
    );
    txt(`${cm.name} · KW ${K} / ${yr}`, X + W, 205, { align: 'right' });
    const name = `Wochenbericht_${(cm.model || cm.name).replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, '-')}_KW${K}_${yr}.pdf`;
    if (send)
      await sendReport({
        kind: 'week',
        period: `${yr}-KW${K}-${cm.id}`,
        label: `Wochenbericht ${cm.model || cm.name}${cm.model && cm.name && cm.name !== cm.model ? ` (${cm.name})` : ''} · KW ${K} / ${yr}`,
        name,
        blob: doc.output('blob')
      });
    else await offerFile(name, doc.output('blob'), 'application/pdf');
  } catch (e) {
    toast('PDF-Fehler: ' + ((e && e.message) || e));
  } finally {
    btn.disabled = false;
    btn.textContent = lbl;
  }
}
$('#wPdf').addEventListener('click', () => weekPdf());
$('#wSend').addEventListener('click', () => weekPdf(true));
const APPURL = location.origin + location.pathname;
// ----- Zahl am App-Symbol (nur installierte App, nur mit Erlaubnis) -----
const badgeOk = () => !window.claude && 'setAppBadge' in navigator && 'Notification' in window;
function setBadge(n) {
  try {
    if (!badgeOk() || Notification.permission !== 'granted') return;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  } catch (e) {}
}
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
// ======================================================================
// 29-klicks.js
// Zentrale Klick-Verteilung: data-…-Attribute an Knöpfen entscheiden, was passiert.
// Am Ende: erster Aufbau (migrate(); render();).
// ======================================================================

// ----- Klicks -----
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.v) showView(t.dataset.v);
  else if (t.dataset.back) showView(t.dataset.back, -1);
  else if (t.dataset.gm) {
    setCur(t.dataset.gm);
    showView('gdetail', 1);
  } else if (t.dataset.go) {
    const v = t.dataset.go;
    if (t.dataset.gid && t.dataset.gid !== cur) setCur(t.dataset.gid);
    if (v === 'heute') {
      sel = dstr(new Date());
      render();
    }
    if (v === 'woche') {
      wk0 = monday(dstr(new Date()));
      renderWeek();
    }
    showView(v, 1);
  } else if (t.dataset.sitm) {
    const id = t.dataset.sitm,
      R = run();
    if (R && R.m !== id) put({ ...R, m: id }, true);
    setCur(id);
    toast('Du sitzt jetzt auf ' + mName(id));
  } else if (t.closest('#gDetail') && t.dataset.medit) machForm(t.dataset.medit);
  else if (t.dataset.hand) handList(t.dataset.hand);
  else if (t.dataset.docs) docList(t.dataset.docs);
  else if (t.dataset.bstcam) bstForm(true);
  else if (t.dataset.hub)
    (
      ({ fuelv: fuelView, absv: absView, bst: bstForm, konto: kontoView, dmg: () => dmgList() })[
        t.dataset.hub
      ] || (() => {})
    )();
  else if (t.dataset.chk) {
    const D = day(sel);
    saveDay({ ...D, chk: { ...D.chk, [t.dataset.chk]: !D.chk[t.dataset.chk] }, drv: drvOf(D) });
  } else if (t.dataset.endc) {
    const D = day(sel);
    saveDay({
      ...D,
      end: { ...(D.end || {}), [t.dataset.endc]: !(D.end && D.end[t.dataset.endc]) },
      drv: drvOf(D)
    });
  } else if (t.dataset.wk) {
    const D = day(sel);
    saveDay({ ...D, wk: { ...D.wk, [t.dataset.wk]: !D.wk[t.dataset.wk] }, drv: drvOf(D) });
  } else if (t.id === 'allOk') {
    const D = day(sel),
      CK = CHK(curM()),
      full = CK.every(([k]) => D.chk[k]),
      c = { ...D.chk };
    CK.forEach(([k]) => (c[k] = !full));
    saveDay({ ...D, chk: c, drv: drvOf(D) });
    if (!full) toast('Abfahrtskontrolle abgehakt');
  } else if (t.dataset.goto) {
    sel = t.dataset.goto;
    document.querySelector('.tab[data-v=heute]').click();
    render();
  } else if (t.dataset.open === 'fuel') fuelForm();
  else if (t.dataset.open === 'shift') shiftForm();
  else if (t.dataset.done) doneForm(t.dataset.done);
  else if (t.dataset.del) {
    const old = S.get(t.dataset.del);
    del(t.dataset.del);
    toast('Gelöscht', old ? () => put(old) : null);
  } else if (t.dataset.z)
    ({ abs: absView, konto: kontoView, set: zeitView, frei: () => freeForm(monday(dstr(new Date()))) })[
      t.dataset.z
    ]();
  else if (t.dataset.dedit) dayEdit(t.dataset.dedit);
  else if (t.dataset.unb) unbView();
  else if (t.dataset.dmg) dmgDetail(t.dataset.dmg);
  else if (t.dataset.dmgnew) dmgForm(null, t.dataset.dmgnew);
  else if (t.dataset.pq) pauseAnswer(t.dataset.pq);
  else if (t.dataset.gw) {
    const m = S.get(t.dataset.gm);
    if (m) {
      put({ ...m, tasks: greifSet(m.tasks || [], t.dataset.gw) });
      const v = t.dataset.gw;
      toast(
        v === 'none'
          ? 'Kein Greifer – Erinnerung entfernt'
          : v === 'bst'
            ? 'Greifer: alle 10 Bst.'
            : 'Greifer: jeden ' + WDL[+v]
      );
    }
  } else if (t.dataset.pay) payReveal(t);
  else if (t.dataset.gto) {
    const el = $('#' + t.dataset.gto);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (t.dataset.gname) {
    const v = ($('#gName').value || '').trim();
    if (!v) {
      $('#gName').focus();
      return;
    }
    put({ ...(S.get('zeit') || { id: 'zeit', kind: 'zcfg' }), name: v, ts: Date.now() });
    toast('Hallo ' + v + '!');
  } else if (t.dataset.hintx) {
    try {
      localStorage.setItem(LS + '-help', '1');
    } catch (e) {}
    render();
  } else if (t.dataset.nav) nav(t.dataset.nav);
  else if (t.id === 'menuBtn') nav('menu');
  else if (t.id === 'stopChip') $('#stop').click();
  else if (t.id === 'editPause') {
    const R = run();
    openSheet(
      `<h2>Pause heute</h2><form class="f"><label>Pause in Minuten<input name="pm" inputmode="numeric" value="${Math.round(pauseMs(R) / 60000)}"></label><p class="note">Die automatische Pause wird dann nicht mehr zusätzlich abgezogen.</p>${btns('Speichern')}</form>`,
      d => {
        const R2 = run();
        if (R2) put({ ...R2, pm: (parseInt(d.pm) || 0) * 60000, ps: null, ap: 2, pc: 1 });
        toast('Pause gespeichert');
      }
    );
  } else if (t.dataset.eshift) {
    const e = S.get(t.dataset.eshift);
    if (e) shiftForm({ ...e });
  } else if (t.id === 'startRun') {
    const m = curM();
    put({ id: 'run', kind: 'run', m: m ? m.id : null, start: Date.now(), pm: 0, ps: null, bst0: null });
    toast('Schicht läuft seit ' + tstr(new Date()), () => del('run'));
  } else if (t.id === 'editRun') startForm();
  else if (t.id === 'pauseBtn') {
    const r = run();
    if (r.ps) put({ ...r, pm: (r.pm || 0) + Date.now() - r.ps, ps: null, ap: 2 });
    else {
      put({ ...r, ps: Date.now(), ap: 2 });
      toast('Pause läuft');
    }
  } else if (t.dataset.todo) {
    const k = t.dataset.todo,
      m = t.dataset.m,
      td = dstr(new Date());
    if (k === 'bst') {
      const b = num($('#tdBst').value);
      if (b == null) {
        $('#tdBst').focus();
        return;
      }
      const D = day(td, m);
      saveDay({ ...D, bst: b, drv: drvOf(D) });
      toast('Bst. ' + f1(b) + ' eingetragen');
    } else if (k === 'endok') {
      const D = day(td, m),
        e = {};
      ENDCHK.forEach(([x]) => (e[x] = true));
      saveDay({ ...D, end: e, drv: drvOf(D) });
      toast('Feierabend-Check erledigt', () => saveDay(D));
    } else if (k === 'allok') {
      const D = day(td, m),
        c = { ...D.chk };
      CHK(S.get(m)).forEach(([x]) => (c[x] = true));
      saveDay({ ...D, chk: c, drv: drvOf(D) });
      toast('Abfahrtskontrolle abgehakt', () => saveDay(D));
    } else if (k === 'done') {
      setCur(m);
      doneForm(t.dataset.t);
    } else if (k === 'rep') {
      const D = S.get(t.dataset.id);
      if (D) {
        saveDay({ ...D, rep: true });
        toast('Als gemeldet markiert', () => saveDay(D));
      }
    } else if (k === 'week') {
      wk0 = monday(td);
      document.querySelector('.tab[data-v=woche]').click();
      renderWeek();
    } else if (k === 'bk') $('#bkSave').click();
  } else if (t.dataset.tile) {
    setCur(t.dataset.tile);
    sel = dstr(new Date());
    wk0 = monday(sel);
    document.querySelector('.tab[data-v=heute]').click();
    render();
  } else if (t.id === 'stop') {
    const r = run(),
      s = new Date(r.start),
      pmin = Math.round(pauseMs(r) / 60000),
      h = (Date.now() - r.start) / 36e5;
    shiftForm({
      m: r.m,
      date: dstr(s),
      start: tstr(s),
      end: tstr(new Date()),
      pause: pmin || zc().sp || arbzgPause(h),
      bst0: r.bst0 ?? day(dstr(s), r.m || (curM() || {}).id).bst
    });
  } else if (t.id === 'cancelRun') {
    const old = run();
    del('run');
    toast('Schicht verworfen', () => put(old));
  } else if (t.id === 'editTasks') tasksForm();
  else if (t.id === 'mList') machList();
  else if (t.id === 'addM') machForm();
});
$('#mSel').addEventListener('change', e => setCur(e.target.value));
{
  const bm = document.querySelector('.meter>div:first-child');
  bm.setAttribute('role', 'button');
  bm.tabIndex = 0;
  bm.addEventListener('click', bstForm);
  bm.addEventListener('keydown', e => {
    if (e.key === 'Enter') bstForm();
  });
}
document.addEventListener('change', e => {
  if (e.target.id === 'runM') {
    const r = run();
    if (!r) return;
    const v = e.target.value || null;
    put({ ...r, m: v });
    if (v) {
      setCur(v);
      toast('Du sitzt jetzt auf ' + mName(v));
    }
  }
});

migrate();
render();
// ======================================================================
// 30-app-sperre-pin.js
// App-Sperre mit PIN (nur ohne Konto; PBKDF2-Hash, nur auf dem Gerät).
// ======================================================================

// ----- App-Sperre (PIN) -----
const PK = LS + '-pin';
let pinCfg = null;
try {
  pinCfg = JSON.parse(localStorage.getItem(PK) || 'null');
} catch (e) {}
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))),
  ub64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
async function pinHash(pin, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits'
  ]);
  return b64(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, k, 256)
  );
}
const canPin = !!(window.crypto && crypto.subtle);
const kp = document.querySelector('.pad');
kp.innerHTML =
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('') +
  '<button type="button" class="t" data-k="c">Löschen</button><button type="button" data-k="0">0</button><button type="button" class="t" data-k="b">←</button>';
let entry = '',
  lmode = 'unlock',
  first = '',
  fails = 0,
  waitUntil = 0,
  hiddenAt = 0;
const LEN = () => (lmode === 'unlock' ? (pinCfg && pinCfg.len) || 4 : 6);
function dots() {
  const n = lmode === 'unlock' ? LEN() : Math.max(4, entry.length);
  $('#lkD').innerHTML = Array.from(
    { length: lmode === 'unlock' ? n : Math.max(4, entry.length) },
    (_, i) => `<i class="${i < entry.length ? 'f' : ''}"></i>`
  ).join('');
}
function showLock(m) {
  lmode = m;
  entry = '';
  first = '';
  $('#lkM').textContent = '';
  $('#lkT').textContent =
    m === 'unlock' ? 'Schichtwerk gesperrt' : m === 'new' ? 'Neue PIN' : 'PIN bestätigen';
  $('#lkS').textContent = m === 'unlock' ? 'PIN eingeben' : '4 bis 6 Ziffern, dann ✓ tippen';
  $('#lkF').textContent = m === 'unlock' ? 'PIN vergessen?' : 'Abbrechen';
  kp.querySelector('[data-k=c]').textContent = m === 'unlock' ? 'Löschen' : '✓';
  $('#lock').hidden = false;
  if (m === 'unlock') document.body.classList.add('locked');
  dots();
}
function hideLock() {
  $('#lock').hidden = true;
  document.body.classList.remove('locked');
  entry = '';
}
async function tryUnlock() {
  if (Date.now() < waitUntil) {
    $('#lkM').textContent = `Zu viele Versuche. Warte ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`;
    entry = '';
    dots();
    return;
  }
  const h = await pinHash(entry, ub64(pinCfg.salt));
  if (h === pinCfg.hash) {
    fails = 0;
    hideLock();
    render();
  } else {
    fails++;
    entry = '';
    dots();
    if (fails >= 5) {
      waitUntil = Date.now() + 30000 * Math.pow(2, fails - 5);
      $('#lkM').textContent = 'Falsche PIN. Kurz warten …';
    } else $('#lkM').textContent = `Falsche PIN (${fails}/5)`;
  }
}
kp.addEventListener('click', async e => {
  const k = e.target.closest('button');
  if (!k) return;
  const v = k.dataset.k;
  if (v === 'b') {
    entry = entry.slice(0, -1);
    dots();
    return;
  }
  if (v === 'c') {
    if (lmode === 'unlock') {
      entry = '';
      dots();
      return;
    }
    if (entry.length < 4) {
      $('#lkM').textContent = 'Mindestens 4 Ziffern';
      return;
    }
    if (lmode === 'new') {
      first = entry;
      lmode = 'confirm';
      entry = '';
      $('#lkT').textContent = 'PIN bestätigen';
      $('#lkS').textContent = 'Gleiche PIN noch mal, dann ✓';
      $('#lkM').textContent = '';
      dots();
      return;
    }
    if (entry !== first) {
      $('#lkM').textContent = 'PINs stimmen nicht überein';
      lmode = 'new';
      entry = '';
      first = '';
      $('#lkT').textContent = 'Neue PIN';
      dots();
      return;
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    pinCfg = { salt: b64(salt), hash: await pinHash(entry, salt), len: entry.length };
    try {
      localStorage.setItem(PK, JSON.stringify(pinCfg));
    } catch (x) {}
    hideLock();
    pinUI();
    toast('App-Sperre ist an');
    return;
  }
  if (entry.length >= 6) return;
  entry += v;
  dots();
  if (lmode === 'unlock' && entry.length === LEN()) tryUnlock();
});
$('#lkF').addEventListener('click', () => {
  if (lmode !== 'unlock') {
    hideLock();
    return;
  }
  openSheet(
    `<h2>PIN vergessen?</h2><form class="f"><p>Die PIN lässt sich nicht wiederherstellen. Du kannst die App auf diesem Handy <b>komplett zurücksetzen</b>. Dabei werden alle Einträge gelöscht. Danach holst du sie über „Sicherung laden“ aus iCloud Drive zurück.</p>
  <label>Zum Bestätigen LÖSCHEN eintippen<input name="ok" autocomplete="off"></label>${btns('Alles löschen und zurücksetzen')}</form>`,
    d => {
      if (d.ok.trim().toUpperCase() !== 'LÖSCHEN') {
        toast('Bitte LÖSCHEN eintippen');
        return false;
      }
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(LS)) localStorage.removeItem(k);
      } catch (x) {}
      S.clear();
      pinCfg = null;
      hideLock();
      render();
      pinUI();
      toast('App zurückgesetzt');
    }
  );
  $('#ov').style.zIndex = 60;
});
function pinUI() {
  if (window.CLOUD && window.CLOUD.url) return setTimeout(slkUI);
  $('#pinInfo').textContent = !canPin
    ? 'App-Sperre geht nur über die installierte App (https).'
    : pinCfg
      ? 'Die App fragt beim Öffnen und nach 2 Minuten im Hintergrund nach deiner PIN.'
      : 'Schützt deine Einträge, wenn jemand dein entsperrtes Handy in der Hand hat.';
  $('#pinBtns').innerHTML = !canPin
    ? ''
    : pinCfg
      ? '<button class="btn ghost" id="pinChg">PIN ändern</button><button class="btn ghost" id="pinOff">Sperre ausschalten</button>'
      : '<button class="btn y" id="pinOn">PIN festlegen</button>';
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'pinOn' || t.id === 'pinChg') showLock('new');
  else if (t.id === 'pinOff') {
    if (t.dataset.arm) {
      pinCfg = null;
      try {
        localStorage.removeItem(PK);
      } catch (x) {}
      pinUI();
      toast('App-Sperre aus');
    } else {
      t.dataset.arm = 1;
      t.textContent = 'Wirklich ausschalten?';
    }
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (pinCfg && hiddenAt && Date.now() - hiddenAt > 120000 && $('#lock').hidden) showLock('unlock');
});
if (window.CLOUD && window.CLOUD.url) {
  pinCfg = null;
  try {
    localStorage.removeItem(PK);
  } catch (x) {}
}
pinUI();
if (pinCfg && canPin) showLock('unlock');
// ======================================================================
// 31-cloud-sync.js
// Konto & Cloud (Supabase): Warteschlange (outbox), hochladen (flush), herunterladen (pull),
// Monats-Sperren laden (locksPull), Abgleich (sync).
// ======================================================================

// ----- Konto & Cloud (Supabase): Anmeldung, 2-Faktor, Abgleich, Push -----
const CL = window.CLOUD || {},
  cloudOn = !!(CL.url && CL.key && window.supabase);
let sb = null,
  flushT = 0,
  busy = false;
const OB = LS + '-outbox',
  LP = LS + '-pull',
  OWN = LS + '-owner',
  lsg = k => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  lss = (k, v) => {
    try {
      v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch (e) {}
  };
let outbox = {};
try {
  outbox = JSON.parse(lsg(OB) || '{}');
} catch (e) {}
const saveOb = () => lss(OB, JSON.stringify(outbox));
// ----- Betrieb (gemeinsame Geräte) -----
// fleets: meine Betriebe [{id,name,role}] (zwischengespeichert). tomb: Betrieb gelöschter Einträge bis zum Upload.
// Ein Outbox-Schlüssel "~p~<id>" heißt: die private Kopie in entries löschen (Gerät wurde für den Betrieb freigegeben).
const FLK = LS + '-fleets',
  TBK = LS + '-tomb',
  PRV = '~p~';
let fleets = [],
  tomb = {};
try {
  fleets = JSON.parse(lsg(FLK) || '[]');
  tomb = JSON.parse(lsg(TBK) || '{}');
} catch (e) {}
const saveTomb = () => lss(TBK, JSON.stringify(tomb));
onGone = (id, o) => {
  if (o && o.fl) {
    tomb[id] = o.fl;
    saveTomb();
  }
};
const flOf = id => {
  const e = S.get(id);
  return e ? e.fl || null : tomb[id] || null;
};
// Tagesbogen zweier Fahrer zusammenführen: Haken aus beiden, Namen aus beiden, sonst gilt der eigene Stand
function mergeDay(mine, theirs) {
  if (!theirs || theirs.kind !== 'day' || !mine || mine.kind !== 'day') return mine || theirs;
  const or = (a, b) => {
    const r = { ...(b || {}) };
    for (const [k, v] of Object.entries(a || {})) if (v) r[k] = v;
    return r;
  };
  const names = [mine.drv, theirs.drv]
    .flatMap(x => String(x || '').split(/\s*,\s*/))
    .filter((x, i, A) => x && A.indexOf(x) === i);
  return {
    ...theirs,
    ...mine,
    chk: or(mine.chk, theirs.chk),
    wk: or(mine.wk, theirs.wk),
    end: or(mine.end, theirs.end),
    bst: mine.bst ?? theirs.bst,
    note: mine.note || theirs.note,
    drv: names.join(', ') || undefined
  };
}
const online = () => me && !me.offline;
onChange = id => {
  if (!cloudOn) return;
  outbox[id] = Date.now();
  saveOb();
  clearTimeout(flushT);
  flushT = setTimeout(flush, 700);
  syncInfo();
};
async function flush() {
  if (!online() || busy || !navigator.onLine) return;
  const snap = { ...outbox },
    ids = Object.keys(snap);
  if (!ids.length) return;
  busy = true;
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200),
        own = [],
        byF = {};
      for (const id of part) {
        if (id.startsWith(PRV)) {
          own.push({ user_id: me.id, id: id.slice(PRV.length), data: null, deleted: true });
          continue;
        }
        const e = S.get(id),
          f = flOf(id);
        if (f) (byF[f] = byF[f] || []).push({ fleet_id: f, id, data: e || null, deleted: !e });
        else own.push({ user_id: me.id, id, data: e || null, deleted: !e });
      }
      if (own.length) {
        const { error } = await sb.from('entries').upsert(own);
        if (error) throw error;
      }
      for (const rows of Object.values(byF)) {
        const { error } = await sb.from('fleet_entries').upsert(rows);
        if (error) throw error;
      }
    }
    for (const id of ids)
      if (outbox[id] === snap[id]) {
        delete outbox[id];
        if (!S.get(id)) delete tomb[id];
      }
    saveOb();
    saveTomb();
  } catch (e) {
    console.warn(e);
  } finally {
    busy = false;
    syncInfo();
  }
}
async function pull() {
  if (!online() || !navigator.onLine) return;
  let since = lsg(LP),
    ch = false;
  for (let n = 0; n < 50; n++) {
    let qq = sb.from('entries').select('id,data,deleted,updated_at').order('updated_at').limit(1000);
    if (since) qq = qq.gt('updated_at', since);
    const { data, error } = await qq;
    if (error) {
      console.warn(error);
      break;
    }
    for (const r of data) {
      since = r.updated_at;
      if (outbox[r.id]) continue;
      if (r.deleted) {
        if (S.delete(r.id)) ch = true;
      } else {
        S.set(r.id, r.data);
        ch = true;
      }
    }
    if (data.length < 1000) break;
  }
  if (since) lss(LP, since);
  if (await fleetPull()) ch = true;
  if (ch) {
    saveLocal();
    render();
  }
}
// Betriebe laden und deren gemeinsame Einträge abgleichen. true = etwas hat sich geändert.
async function fleetPull() {
  let ch = false;
  try {
    const { data: F, error } = await sb.rpc('my_fleets');
    if (error) return false; // betrieb.sql noch nicht ausgeführt
    const ids = new Set((F || []).map(f => f.id));
    // Aus einem Betrieb entfernt: dessen Einträge vom Handy nehmen
    for (const f of fleets)
      if (!ids.has(f.id)) {
        for (const [k, e] of [...S]) if (e && e.fl === f.id && !outbox[k]) S.delete(k) && (ch = true);
        lss(LP + '-' + f.id, null);
      }
    fleets = F || [];
    lss(FLK, JSON.stringify(fleets));
    for (const f of fleets) {
      let since = lsg(LP + '-' + f.id);
      for (let n = 0; n < 50; n++) {
        let qq = sb
          .from('fleet_entries')
          .select('id,data,deleted,updated_at')
          .eq('fleet_id', f.id)
          .order('updated_at')
          .limit(1000);
        if (since) qq = qq.gt('updated_at', since);
        const { data, error: e2 } = await qq;
        if (e2) {
          console.warn(e2);
          break;
        }
        for (const r of data) {
          since = r.updated_at;
          if (outbox[r.id]) {
            // Eigene, noch nicht hochgeladene Änderung: Tagesbogen zusammenführen, sonst gilt die eigene
            const l = S.get(r.id);
            if (l && r.data && !r.deleted && l.kind === 'day') {
              S.set(r.id, mergeDay(l, r.data));
              ch = true;
            }
            continue;
          }
          if (r.deleted) {
            if (S.delete(r.id)) ch = true;
          } else {
            S.set(r.id, { ...r.data, fl: f.id });
            ch = true;
          }
        }
        if (data.length < 1000) break;
      }
      if (since) lss(LP + '-' + f.id, since);
    }
  } catch (e) {
    console.warn(e);
  }
  return ch;
}
// Gerät mit allem, was daran hängt, für einen Betrieb freigeben (verschiebt es aus dem eigenen Konto)
function shareMachine(mid, fid) {
  const m = S.get(mid);
  if (!m || m.kind !== 'mach' || m.fl) return 0;
  let n = 0;
  for (const [id, e] of [...S]) {
    if (!e || e.fl) continue;
    if (id === mid || (FK.includes(e.kind) && mOf(e) === mid)) {
      S.set(id, e.kind === 'mach' ? { ...e, fl: fid } : { ...e, m: mid, fl: fid });
      outbox[id] = Date.now();
      outbox[PRV + id] = Date.now();
      n++;
    }
  }
  saveOb();
  saveLocal();
  render();
  clearTimeout(flushT);
  flushT = setTimeout(flush, 300);
  return n;
}
async function locksPull() {
  if (!online() || !navigator.onLine) return;
  try {
    const { data, error } = await sb.from('month_reports').select('ym,closed_at,hash');
    if (error) return;
    const L = {};
    for (const r of data || []) L[r.ym] = { at: r.closed_at, h: r.hash };
    const ch = JSON.stringify(L) !== JSON.stringify(locks());
    lss(LOCKK, JSON.stringify(L));
    if (ch) render();
  } catch (e) {}
}
async function sync() {
  await flush();
  await pull();
  await locksPull();
  syncInfo();
  photoFlush();
}
function syncInfo() {
  const el = $('#sync');
  if (!el) return;
  if (!cloudOn || !me) return;
  const n = Object.keys(outbox).length;
  el.textContent =
    me.offline || !navigator.onLine
      ? `Offline · ${n ? n + ' Änderung(en) warten auf Upload' : 'alles auf dem Handy gespeichert'}`
      : n
        ? `${n} Änderung(en) werden hochgeladen …`
        : 'In deinem Konto gesichert · funktioniert auch ohne Netz';
}
// ======================================================================
// 32-anmeldung.js
// Anmeldung, Registrierung, 2-Faktor (Code-App), Passwort-Prüfung (pwned).
// ======================================================================

// --- Anmeldung ---
const ERR = {
  'Database error saving new user':
    'Für diese E-Mail ist keine Registrierung freigegeben. Frag den Admin der App.',
  'Invalid login credentials': 'E-Mail oder Passwort falsch.',
  'Email not confirmed': 'E-Mail ist noch nicht bestätigt. Schau in dein Postfach (auch Spam).',
  'User already registered': 'Für diese E-Mail gibt es schon ein Konto.'
};
const errTxt = e => {
  const m = (e && e.message) || String(e);
  if (ERR[m]) return ERR[m];
  if (/rate|too many|security purposes/i.test(m)) return 'Zu viele Versuche. Bitte etwas warten.';
  if (/invalid.*(totp|code)|code.*invalid|expired/i.test(m)) return 'Code falsch oder abgelaufen.';
  if (/fetch|network/i.test(m)) return 'Keine Verbindung zum Server.';
  return m;
};
const u8 = b => {
  const s = atob(b.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b.length % 4)) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function pwned(pw) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw)))]
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), {
      headers: { 'Add-Padding': 'true' }
    });
    if (!r.ok) return false;
    return (await r.text()).split('\n').some(l => {
      const [s, c] = l.trim().split(':');
      return s === h.slice(5) && +c > 0;
    });
  } catch (e) {
    return false;
  }
}
async function pwProblem(pw, pw2, mail) {
  if (pw.length < 12) return 'Passwort: mindestens 12 Zeichen.';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw))
    return 'Passwort: braucht Klein- und Großbuchstaben und eine Zahl.';
  if (pw !== pw2) return 'Die Passwörter stimmen nicht überein.';
  const lp = (mail || '').split('@')[0].toLowerCase();
  if (lp.length > 3 && pw.toLowerCase().includes(lp))
    return 'Das Passwort darf nicht deine E-Mail enthalten.';
  if (new Set(pw).size < 6) return 'Das Passwort ist zu einfach.';
  if (await pwned(pw)) return 'Dieses Passwort ist aus Datenlecks bekannt. Bitte ein anderes wählen.';
  return '';
}
const AU = $('#auth'),
  auB = $('#auB');
let afterMfa = null;
const fld = (n, l, t = 'text', ac = '', x = '') =>
  `<label>${l}<input name="${n}" type="${t}" autocomplete="${ac}" required ${x}></label>`;
const msg = (t, ok) => {
  const m = AU.querySelector('.msg');
  if (m) {
    m.textContent = t;
    m.classList.toggle('ok', !!ok);
  }
};
function authHide() {
  AU.hidden = true;
  document.body.classList.remove('authed-out');
}
async function authShow(mode, info, opt = {}) {
  AU.hidden = false;
  slkHide();
  document.body.classList.add('authed-out');
  const H = {
    login: 'Anmelden',
    register: 'Konto erstellen',
    reset: 'Passwort vergessen',
    newpw: 'Neues Passwort',
    enroll: 'Zweiten Faktor einrichten',
    mfa: 'Bestätigungscode',
    sent: 'Fast geschafft',
    confirmed: 'E-Mail bestätigt'
  };
  $('#auT').textContent = opt.firma ? 'Konto einrichten' : H[mode] || '';
  AU.dataset.mode = mode;
  let h = '';
  if (mode === 'login')
    h = `<form data-m="login">${fld('mail', 'E-Mail', 'email', 'username')}${fld('pw', 'Passwort', 'password', 'current-password')}<div class="msg" role="alert">${esc(info || '')}</div><button class="btn y">Anmelden</button>
    ${pkOK() ? '<button type="button" class="btn ghost" data-au="pk">Mit Face ID anmelden</button>' : ''}
    <div class="lnks"><button type="button" class="x" data-au="reset">Passwort vergessen?</button></div><p class="hint">Neu hier? Du bekommst vom Admin eine Einladung per E-Mail. Tippe auf den Link darin.</p></form>`;
  else if (mode === 'register')
    h = `<form data-m="register">${fld('mail', 'E-Mail', 'email', 'username')}${fld('pw', 'Passwort (mind. 12 Zeichen, Aa + Zahl)', 'password', 'new-password', 'minlength="12"')}${fld('pw2', 'Passwort wiederholen', 'password', 'new-password', 'minlength="12"')}
    <p class="hint">Deine Einträge werden auf einem Server in Frankfurt gespeichert (Supabase). Andere Nutzer sehen sie nicht. Wer die App betreibt, kann technisch auf die Datenbank zugreifen.</p>
    <label class="cb"><input type="checkbox" name="ok" required> Verstanden</label><div class="msg" role="alert"></div><button class="btn y">Konto erstellen</button>
    <div class="lnks"><button type="button" class="x" data-au="login">Ich habe schon ein Konto</button></div></form>`;
  else if (mode === 'reset')
    h = `<form data-m="reset">${fld('mail', 'E-Mail', 'email', 'username')}<div class="msg" role="alert"></div><button class="btn y">Link zum Zurücksetzen schicken</button><div class="lnks"><button type="button" class="x" data-au="login">Zurück</button></div></form>`;
  else if (mode === 'newpw')
    h = `<form data-m="newpw">${info ? `<p class="hint">${esc(info)}</p>` : ''}${opt.firma ? fld('firma', 'Wo arbeitest du? (Betrieb / Arbeitgeber)', 'text', 'organization', 'minlength="2" maxlength="80"') : ''}${fld('pw', 'Neues Passwort (mind. 12 Zeichen, Aa + Zahl)', 'password', 'new-password', 'minlength="12"')}${fld('pw2', 'Wiederholen', 'password', 'new-password', 'minlength="12"')}${opt.firma ? '<p class="hint">Deine Einträge werden auf einem Server in Frankfurt gespeichert (Supabase). Andere Nutzer sehen sie nicht. Der Admin sieht nur deinen Namen und deinen Betrieb. Wer die App betreibt, kann technisch auf die Datenbank zugreifen.</p><label class="cb"><input type="checkbox" name="ok" required> Verstanden</label>' : ''}<div class="msg" role="alert"></div><button class="btn y">${opt.firma ? 'Konto einrichten' : 'Passwort speichern'}</button></form>`;
  else if (mode === 'sent')
    h = `<form data-m="none"><p>${esc(info)}</p><p class="hint">Keine Mail da? Schau im Spam-Ordner nach.</p><div class="lnks"><button type="button" class="x" data-au="login">Zur Anmeldung</button></div></form>`;
  else if (mode === 'confirmed')
    h = `<form data-m="none"><p>Deine E-Mail ist bestätigt ✓</p><p class="hint">Hast du die App auf dem Home-Bildschirm? Dann öffne sie jetzt dort und melde dich an. Sonst geht es hier weiter.</p><button type="button" class="btn y" data-au="go">Hier weiter</button></form>`;
  else if (mode === 'mfa')
    h = `<form data-m="mfa"><p class="hint">Gib den 6-stelligen Code aus deiner Authenticator-App ein.</p><input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required><div class="msg" role="alert"></div><button class="btn y">Bestätigen</button><div class="lnks"><button type="button" class="x" data-au="out">Abmelden</button></div></form>`;
  else if (mode === 'enroll') {
    h = `<form data-m="none"><div class="hint">Einen Moment …</div></form>`;
    auB.innerHTML = h;
    try {
      const { data: fl } = await sb.auth.mfa.listFactors();
      for (const f of (fl && fl.all) || [])
        if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Handy ' + Date.now().toString(36)
      });
      if (error) throw error;
      AU.dataset.fid = data.id;
      h = `<form data-m="enroll"><p class="hint">Zum Schutz deines Kontos brauchst du bei jeder Anmeldung zusätzlich einen Code. Richte dafür eine Authenticator-App ein (z. B. die Passwörter-App vom iPhone, Google oder Microsoft Authenticator).</p>
      <a class="btn ghost" href="${esc(data.totp.uri)}">In Authenticator-App öffnen</a><img class="qr" alt="QR-Code" src="${esc(data.totp.qr_code)}"><div class="hint">Oder Schlüssel abtippen:</div><code>${esc(data.totp.secret)}</code>
      <label>Code aus der App<input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label><div class="msg" role="alert"></div><button class="btn y">Einrichten</button>
      <div class="lnks"><button type="button" class="x" data-au="out">Abmelden</button></div></form>`;
    } catch (e) {
      h = `<form data-m="none"><div class="msg" role="alert">${esc(errTxt(e))}</div><button type="button" class="btn y" data-au="go">Nochmal versuchen</button><div class="lnks"><button type="button" class="x" data-au="out">Abmelden</button></div></form>`;
    }
  }
  auB.innerHTML = h;
  const i = auB.querySelector('input');
  if (i && mode !== 'login') setTimeout(() => i.focus(), 50);
}
auB.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target,
    m = f.dataset.m,
    d = Object.fromEntries(new FormData(f)),
    b = f.querySelector('.btn.y');
  if (m === 'none') return;
  if (b) b.disabled = true;
  msg('');
  try {
    if (m === 'login') {
      const { data: li, error } = await sb.auth.signInWithPassword({ email: d.mail.trim(), password: d.pw });
      if (error) throw error;
      slkPass();
      if (li && li.user) pwhSave(d.pw, li.user.id);
      await gate();
    } else if (m === 'register') {
      const p = await pwProblem(d.pw, d.pw2, d.mail);
      if (p) {
        msg(p);
        return;
      }
      const { data, error } = await sb.auth.signUp({
        email: d.mail.trim(),
        password: d.pw,
        options: { emailRedirectTo: location.origin + location.pathname }
      });
      if (error) throw error;
      if (data.user && data.user.identities && !data.user.identities.length)
        throw new Error('User already registered');
      if (data.session) await gate();
      else
        authShow(
          'sent',
          `Wir haben dir eine Mail an ${d.mail.trim()} geschickt. Tippe auf den Link darin, dann meldest du dich hier an.`
        );
    } else if (m === 'reset') {
      const { error } = await sb.auth.resetPasswordForEmail(d.mail.trim(), {
        redirectTo: location.origin + location.pathname
      });
      if (error) throw error;
      authShow('sent', 'Falls es ein Konto mit dieser E-Mail gibt, ist ein Link zum Zurücksetzen unterwegs.');
    } else if (m === 'newpw') {
      const p = await pwProblem(d.pw, d.pw2, '');
      if (p) {
        msg(p);
        return;
      }
      if (f.firma && (d.firma || '').trim().length < 2) {
        msg('Bitte angeben, wo du arbeitest.');
        return;
      }
      const { data: nu, error } = await sb.auth.updateUser({ password: d.pw });
      if (error) throw error;
      if (f.firma) {
        const { error: e2 } = await sb.rpc('set_my_company', { p: d.firma.trim() });
        if (e2) toast('Betrieb nicht gespeichert – bitte später in den Einstellungen eintragen');
      }
      if (nu && nu.user) pwhSave(d.pw, nu.user.id);
      toast('Passwort geändert');
      await gate();
    } else if (m === 'enroll') {
      const { error } = await sb.auth.mfa.challengeAndVerify({
        factorId: AU.dataset.fid,
        code: d.code.trim()
      });
      if (error) throw error;
      toast('Zweiter Faktor ist eingerichtet');
      await gate();
    } else if (m === 'mfa') {
      const { data: fl } = await sb.auth.mfa.listFactors();
      const fa = fl && fl.totp && fl.totp[0];
      if (!fa) {
        authShow('enroll');
        return;
      }
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fa.id, code: d.code.trim() });
      if (error) throw error;
      const a = afterMfa;
      afterMfa = null;
      if (a) a();
      else await gate();
    }
  } catch (x) {
    msg(errTxt(x));
  } finally {
    if (b && b.isConnected) b.disabled = false;
  }
});
auB.addEventListener('click', e => {
  const t = e.target.closest('[data-au]');
  if (!t) return;
  const a = t.dataset.au;
  if (a === 'out') logout(true);
  else if (a === 'go') gate();
  else if (a === 'pk') pkLogin(t);
  else authShow(a);
});
// ======================================================================
// 33-passkey.js
// Face ID / Passkey als Anmeldung (zählt erst nach Bestätigung mit Code).
// ======================================================================

// --- Face ID / Passkey ---
// Ein Passkey ersetzt Passwort + Code, zählt aber nur, wenn er mit Code bestätigt wurde
// (Tabelle passkey_trust, Regel in der Datenbank). Gerät und Face ID bleiben bei Apple.
const pkOK = () => !!(window.PublicKeyCredential && navigator.credentials && sb && sb.auth.passkey);
let meVia = '';
const pkErr = x => {
  const m = String((x && x.message) || x || '');
  if (/NotAllowed|abort|cancel|timed out/i.test(m) || (x && x.name === 'NotAllowedError'))
    return 'Abgebrochen.';
  if (/not support/i.test(m)) return 'Dieses Gerät oder dieser Browser kann keine Passkeys.';
  if (/InvalidState|already/i.test(m)) return 'Auf diesem Gerät ist schon ein Passkey für dein Konto.';
  return errTxt(x);
};
async function pkLogin(b) {
  b.disabled = true;
  msg('');
  try {
    const { error } = await sb.auth.signInWithPasskey();
    if (error) throw error;
    slkPass();
    await gate();
  } catch (x) {
    msg(
      /not found|no.*credential|unknown/i.test(String(x && x.message))
        ? 'Kein passender Passkey. Melde dich mit Passwort an und richte Face ID im Menü unter „Konto“ ein.'
        : pkErr(x)
    );
  } finally {
    if (b.isConnected) b.disabled = false;
  }
}
async function pkList() {
  const [{ data: L, error: e1 }, { data: T, error: e2 }] = await Promise.all([
    sb.auth.passkey.list(),
    sb.from('passkey_trust').select('cred_id')
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const ok = new Set((T || []).map(r => r.cred_id));
  const arr = Array.isArray(L) ? L : (L && (L.passkeys || L.data)) || [];
  return arr.map(p => ({ ...p, trusted: ok.has(p.id) }));
}
async function pkAdd() {
  const { data, error } = await sb.auth.registerPasskey();
  if (error) throw error;
  let id = data && (data.id || (data.passkey && data.passkey.id));
  if (!id) {
    const L = await pkList();
    const n = L.filter(p => !p.trusted).sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at))
    )[0];
    id = n && n.id;
  }
  if (!id) throw new Error('Passkey angelegt, aber nicht gefunden – bitte nochmal.');
  const { error: e2 } = await sb.from('passkey_trust').insert({ cred_id: id });
  if (e2) throw e2;
  lss(LS + '-pkask', '1');
}
async function pkDel(id) {
  const { error } = await sb.auth.passkey.delete({ passkeyId: id });
  if (error) throw error;
  await sb.from('passkey_trust').delete().eq('cred_id', id);
}
async function pkCard() {
  const el = $('#pkBox');
  if (!el) return;
  if (!pkOK()) {
    el.innerHTML = '<p class="note">Face ID: Dieser Browser kann keine Passkeys.</p>';
    return;
  }
  if (meVia === 'passkey') {
    el.innerHTML =
      '<p class="note">Angemeldet mit Face ID ✓ · Zum Verwalten der Passkeys einmal mit Passwort und Code anmelden.</p>';
    return;
  }
  let L = [];
  try {
    L = await pkList();
  } catch (x) {
    el.innerHTML = '<p class="note">Face ID: ' + esc(errTxt(x)) + '</p>';
    return;
  }
  const bad = L.filter(p => !p.trusted),
    dt = t => (t ? new Date(t).toLocaleDateString('de-DE') : '–');
  el.innerHTML = `<h3>Face ID</h3>${bad.length ? `<div class="warn">⚠ An deinem Konto hängt ${bad.length === 1 ? 'ein Passkey' : bad.length + ' Passkeys'}, ${bad.length === 1 ? 'den' : 'die'} du nicht mit Code bestätigt hast. Solange ${bad.length === 1 ? 'er' : 'sie'} da ${bad.length === 1 ? 'ist' : 'sind'}, geht keine Anmeldung per Face ID. Warst du das nicht, lösch ${bad.length === 1 ? 'ihn' : 'sie'} und ändere dein Passwort.</div>` : ''}
  ${
    L.length
      ? `<div class="list">${L.map(p => `<div class="it"><div><b>${esc(p.friendly_name || 'Passkey')}</b><div class="s">angelegt ${dt(p.created_at)} · zuletzt ${dt(p.last_used_at)}${p.trusted ? ' · bestätigt ✓' : ' · <b>nicht bestätigt</b>'}</div></div><div class="v"><button class="x" data-pkdel="${esc(p.id)}">Löschen</button></div></div>`).join('')}</div>`
      : '<p class="note">Melde dich künftig mit Face ID an – ohne Passwort und ohne Code. Der Schlüssel liegt im iCloud-Schlüsselbund und verlässt dein Gerät nicht ungeschützt.</p>'
  }
  <div class="row"><button class="btn ghost" id="pkAdd">${L.length ? 'Weiteres Gerät hinzufügen' : 'Face ID einrichten'}</button></div>`;
}
document.addEventListener('click', async e => {
  const t = e.target.closest('#pkAdd,[data-pkdel]');
  if (!t) return;
  t.disabled = true;
  try {
    if (t.id === 'pkAdd') {
      await pkAdd();
      toast('Face ID ist eingerichtet ✓');
    } else {
      if (!confirm('Diesen Passkey löschen?')) return;
      await pkDel(t.dataset.pkdel);
      toast('Passkey gelöscht');
    }
    await pkCard();
  } catch (x) {
    toast(pkErr(x));
  } finally {
    if (t.isConnected) t.disabled = false;
  }
});
async function pkOffer() {
  if (meVia !== 'aal2' || !pkOK() || lsg(LS + '-pkask') || !$('#ov').hidden || !$('#auth').hidden) return;
  let L = [];
  try {
    L = await pkList();
  } catch (e) {
    return;
  }
  if (L.length) {
    lss(LS + '-pkask', '1');
    return;
  }
  openSheet(
    `<h2>Face ID einrichten?</h2><form class="f"><p>Dann meldest du dich nächstes Mal nur mit Face ID an – ohne Passwort und ohne Code.</p><p class="note">Geht auch später: Menü → Konto.</p><div class="row"><button type="button" class="btn ghost" data-close id="pkNo">Später</button><button class="btn y">Einrichten</button></div></form>`,
    () => {
      pkAdd()
        .then(() => {
          toast('Face ID ist eingerichtet ✓');
          pkCard();
        })
        .catch(x => toast(pkErr(x)));
    }
  );
  const n = $('#pkNo');
  if (n) n.addEventListener('click', () => lss(LS + '-pkask', '1'));
}

const IDLE = 7 * 864e5,
  actGet = () => {
    try {
      return +localStorage.getItem(LS + '-act') || 0;
    } catch (e) {
      return 0;
    }
  },
  actSet = () => {
    try {
      localStorage.setItem(LS + '-act', String(Date.now()));
    } catch (e) {}
  };
document.addEventListener('visibilitychange', () => {
  if (me && !document.hidden && Date.now() - actGet() > IDLE) {
    logout(true).then(() =>
      authShow('login', 'Aus Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.')
    );
    return;
  }
  if (me) actSet();
});
setInterval(() => {
  if (me && !document.hidden) actSet();
}, 6e5);
async function gate() {
  let ses = null;
  try {
    const r = await sb.auth.getSession();
    ses = r.data.session;
  } catch (e) {}
  if (ses && actGet() && Date.now() - actGet() > IDLE) {
    await logout(true);
    return authShow('login', 'Aus Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.');
  }
  if (!ses && lsg(OWN) && actGet() && Date.now() - actGet() > IDLE) {
    me = null;
    acctUI();
    return authShow('login', 'Aus Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.');
  }
  if (!ses) {
    const own = lsg(OWN);
    if (own && !navigator.onLine) {
      me = { id: own, offline: true };
      authHide();
      slkNeed();
      syncInfo();
      acctUI();
      return;
    }
    me = null;
    acctUI();
    authShow('login');
    return;
  }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.currentLevel === 'aal2') {
    meVia = 'aal2';
    return enter(ses.user);
  }
  if (aal && (aal.currentAuthenticationMethods || []).some(m => m.method === 'passkey')) {
    const { data: ok, error } = await sb.rpc('session_ok');
    if (ok === true) {
      meVia = 'passkey';
      return enter(ses.user);
    }
    if (error && !navigator.onLine) {
      const own = lsg(OWN);
      if (own) {
        me = { id: own, offline: true };
        authHide();
        slkNeed();
        syncInfo();
        acctUI();
        return;
      }
    }
    try {
      await sb.auth.signOut();
    } catch (e) {}
    me = null;
    acctUI();
    return authShow(
      'login',
      'Face ID ist für dein Konto gerade gesperrt, weil dort ein Passkey hängt, den du nicht bestätigt hast. Melde dich mit Passwort und Code an und prüf unter Menü → Konto.'
    );
  }
  if (aal && aal.nextLevel === 'aal2') return authShow('mfa');
  authShow('enroll');
}
async function enter(u) {
  const prev = lsg(OWN);
  if (prev && prev !== u.id) {
    S.clear();
    outbox = {};
    saveOb();
    lss(LP, null);
    saveLocal();
  }
  if (!prev && S.size) {
    for (const id of S.keys()) outbox[id] = Date.now();
    saveOb();
    toast('Deine bisherigen Einträge werden in dein Konto übernommen');
  }
  lss(OWN, u.id);
  lss(LS + '-mail', u.email || '');
  me = u;
  actSet();
  authHide();
  slkNeed();
  slkUI();
  acctUI();
  render();
  await sync();
  acctUI();
  pushRefresh(true);
  autoRun();
  maybeSetup();
  setTimeout(pkOffer, 1500);
}
async function logout(force) {
  if (online()) await flush();
  if (
    !force &&
    Object.keys(outbox).length &&
    !confirm(
      'Einige Änderungen sind noch nicht hochgeladen und gehen auf diesem Handy verloren. Trotzdem abmelden?'
    )
  )
    return;
  try {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    const s = reg && (await reg.pushManager.getSubscription());
    if (s) {
      if (online()) await sb.from('push_subs').delete().eq('endpoint', s.endpoint);
      await s.unsubscribe();
    }
  } catch (e) {}
  try {
    await sb.auth.signOut();
  } catch (e) {}
  S.clear();
  saveLocal();
  outbox = {};
  saveOb();
  for (const k of [
    '-locks',
    '-pull',
    '-owner',
    '-cur',
    '-drv',
    '-bk',
    '-pwh',
    '-mail',
    '-wtok',
    '-pst',
    '-slkoff'
  ])
    lss(LS + k, null);
  me = null;
  render();
  acctUI();
  authShow('login');
}
// ======================================================================
// 34-start-sperre.js
// Start-Sperre: bei jedem Start Face ID/Fingerabdruck oder Passwort.
// ======================================================================

// --- Start-Sperre: bei jedem Start (und nach 5 Min. im Hintergrund) Face ID / Fingerabdruck oder Passwort ---
// Face ID/Fingerabdruck: eigener Geräteschlüssel nur für die Sperre (WebAuthn, Prüfung der Person erzwungen).
// Passwort: Konto-Passwort, online gegen Supabase geprüft (ohne die laufende Anmeldung anzufassen), offline gegen einen lokalen Hash.
const SLK = $('#slk'),
  BIO = LS + '-bio',
  PWH = LS + '-pwh',
  SLK_BG = 5 * 60e3;
const BIO_N =
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document)
    ? 'Face ID'
    : /Android/.test(navigator.userAgent)
      ? 'Fingerabdruck'
      : 'Biometrie';
let slkOK = false,
  slkBg = 0,
  slkFails = 0,
  slkWait = 0,
  slkAuto = false;
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const jget = k => {
  try {
    return JSON.parse(lsg(k) || 'null');
  } catch (e) {
    return null;
  }
};
const bioCan = async () => {
  try {
    return !!(
      window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch (e) {
    return false;
  }
};
const bioMine = () => {
  const b = jget(BIO);
  return b && b.uid === lsg(OWN) ? b : null;
};
async function bioAdd() {
  const c = await navigator.credentials.create({
    publicKey: {
      challenge: rnd(32),
      rp: { name: 'Schichtwerk Start-Sperre' },
      user: { id: rnd(16), name: 'Schichtwerk Start-Sperre', displayName: 'Schichtwerk Start-Sperre' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 }
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged'
      },
      timeout: 60000,
      attestation: 'none'
    }
  });
  lss(BIO, JSON.stringify({ uid: lsg(OWN), id: b64(c.rawId) }));
}
async function bioCheck() {
  const b = bioMine();
  if (!b) return false;
  const a = await navigator.credentials.get({
    publicKey: {
      challenge: rnd(32),
      allowCredentials: [{ type: 'public-key', id: ub64(b.id) }],
      userVerification: 'required',
      timeout: 60000
    }
  });
  const ad = new Uint8Array(a.response.authenticatorData);
  return !!(ad.length > 32 && ad[32] & 4);
} // Bit „Person geprüft“
async function pwHash(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, [
    'deriveBits'
  ]);
  return b64(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, k, 256)
  );
}
async function pwhSave(pw, uid) {
  try {
    const salt = rnd(16);
    lss(PWH, JSON.stringify({ uid, salt: b64(salt), hash: await pwHash(pw, salt) }));
  } catch (e) {}
}
async function pwCheck(pw) {
  const uid = lsg(OWN),
    h = jget(PWH);
  if (h && h.uid === uid && (await pwHash(pw, ub64(h.salt))) === h.hash) return true;
  const mail = lsg(LS + '-mail');
  if (!navigator.onLine || !mail || !cloudOn) {
    if (!h || h.uid !== uid) throw new Error('offline');
    return false;
  }
  const c = window.supabase.createClient(CL.url, CL.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'sw-pwcheck'
    }
  });
  const { data, error } = await c.auth.signInWithPassword({ email: mail, password: pw });
  if (error) {
    if (/invalid|credentials/i.test(error.message || '')) return false;
    throw error;
  }
  try {
    await c.auth.signOut({ scope: 'local' });
  } catch (e) {}
  if (!data.user || data.user.id !== uid) return false;
  pwhSave(pw, uid);
  return true;
}
function slkHide() {
  SLK.hidden = true;
  document.body.classList.remove('locked');
}
function slkPass() {
  slkOK = true;
  slkFails = 0;
  slkHide();
}
const slkOff = () => lsg(LS + '-slkoff') === '1';
function slkNeed() {
  if (slkOff()) {
    slkOK = true;
    slkHide();
    return;
  }
  if (!slkOK) slkShow();
}
async function slkShow(pw) {
  slkOK = false;
  const can = await bioCan(),
    bio = can && bioMine(),
    mail = lsg(LS + '-mail') || '';
  SLK.innerHTML = `<div class="au"><img class="logo" src="apple-touch-icon.png" alt=""><h1>Schichtwerk</h1><div class="sub">Gesperrt – bitte bestätigen, dass du es bist</div>
  ${bio ? `<button type="button" class="btn y" id="slkBio">${BIO_N === 'Face ID' ? '🙂' : '👆'} Mit ${BIO_N} entsperren</button>` : ''}
  <form id="slkF"${bio && !pw ? ' hidden' : ''}><input type="email" name="u" value="${esc(mail)}" autocomplete="username" hidden>
    <label>Passwort deines Kontos<input type="password" name="pw" autocomplete="current-password" required></label><div class="msg" role="alert"></div>
    <button class="btn ${bio ? 'ghost' : 'y'}">Mit Passwort entsperren</button></form>
  ${bio ? `<div class="msg" id="slkM" role="alert"></div>` : ''}
  <div class="lnks">${bio && !pw ? '<button type="button" class="x" id="slkPw">Passwort benutzen</button>' : '<span></span>'}<button type="button" class="x" id="slkOut">Abmelden</button></div></div>`;
  SLK.hidden = false;
  document.body.classList.add('locked');
  if (!bio || pw) {
    const i = SLK.querySelector('input[name=pw]');
    setTimeout(() => i && i.focus(), 80);
  }
  if (bio && !pw && !slkAuto) {
    slkAuto = true;
    slkBioGo(true);
  }
}
const slkMsg = t => {
  const m = SLK.querySelector('#slkF:not([hidden]) .msg') || $('#slkM') || SLK.querySelector('.msg');
  if (m) m.textContent = t;
};
async function slkBioGo(auto) {
  const b = $('#slkBio');
  if (b) b.disabled = true;
  try {
    if (await bioCheck()) return slkPass();
    slkMsg(BIO_N + ' nicht bestätigt.');
  } catch (x) {
    const n = x && x.name;
    if (auto && n === 'NotAllowedError') return; // iOS erlaubt den Aufruf oft erst nach Antippen
    slkMsg(
      n === 'NotAllowedError'
        ? 'Abgebrochen. Nochmal tippen oder Passwort benutzen.'
        : n === 'InvalidStateError' || n === 'NotFoundError'
          ? BIO_N + '-Schlüssel nicht mehr da. Bitte mit Passwort entsperren und neu einrichten.'
          : BIO_N + ' ging nicht. Bitte Passwort benutzen.'
    );
  } finally {
    if (b && b.isConnected) b.disabled = false;
  }
}
SLK.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'slkBio') slkBioGo(false);
  else if (t.id === 'slkPw') slkShow(true);
  else if (t.id === 'slkOut') {
    if (confirm('Abmelden? Danach meldest du dich mit E-Mail, Passwort und Code neu an.'))
      logout(false).then(() => {
        slkOK = false;
      });
  }
});
SLK.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target,
    b = f.querySelector('.btn'),
    pw = f.pw.value;
  if (Date.now() < slkWait) {
    slkMsg(`Zu viele Versuche. Warte ${Math.ceil((slkWait - Date.now()) / 1000)} s.`);
    return;
  }
  b.disabled = true;
  slkMsg('Wird geprüft …');
  try {
    if (await pwCheck(pw)) {
      const had = bioMine();
      slkPass();
      if (!had && (await bioCan()) && !lsg(LS + '-bioask')) slkOffer();
      return;
    }
    slkFails++;
    f.pw.value = '';
    if (slkFails >= 5) slkWait = Date.now() + 30000 * Math.pow(2, slkFails - 5);
    slkMsg(slkFails >= 5 ? 'Falsches Passwort. Kurz warten …' : `Falsches Passwort (${slkFails}/5)`);
  } catch (x) {
    slkMsg(
      String(x && x.message) === 'offline'
        ? 'Ohne Internet kann das Passwort hier noch nicht geprüft werden. Internet an oder ' +
            BIO_N +
            ' benutzen.'
        : 'Prüfen ging nicht: ' + errTxt(x)
    );
  } finally {
    if (b.isConnected) b.disabled = false;
  }
});
function slkOffer() {
  openSheet(
    `<h2>${BIO_N} zum Entsperren?</h2><form class="f"><p>Dann öffnest du die App künftig mit ${BIO_N} statt mit dem Passwort.</p><p class="note">Geht auch später: Menü → Einstellungen → Start-Sperre.</p><div class="row"><button type="button" class="btn ghost" data-close id="bioNo">Später</button><button class="btn y">Einrichten</button></div></form>`,
    () => {
      bioAdd()
        .then(() => {
          toast(BIO_N + ' ist eingerichtet ✓');
          pinUI();
        })
        .catch(x =>
          toast(
            x && x.name === 'NotAllowedError'
              ? 'Abgebrochen.'
              : BIO_N + ' ging nicht: ' + ((x && x.message) || x)
          )
        );
    }
  );
  const n = $('#bioNo');
  if (n) n.addEventListener('click', () => lss(LS + '-bioask', '1'));
}
async function slkUI() {
  const i = $('#pinInfo'),
    bt = $('#pinBtns');
  if (!i) return;
  const can = await bioCan(),
    bio = bioMine();
  const off = slkOff();
  i.innerHTML = off
    ? `Start-Sperre ist <b>aus</b>: Die App öffnet sich ohne ${can ? BIO_N + ' oder ' : ''}Passwort. Wer dein entsperrtes Handy hat, sieht deine Einträge.`
    : `Start-Sperre ist <b>an</b>: Die App fragt bei jedem Start und nach 5 Minuten im Hintergrund nach ${can ? BIO_N + ' oder ' : ''}deinem Passwort.<br>${!me ? '' : !can ? 'Dieses Gerät bietet kein ' + BIO_N + ' für Web-Apps – du entsperrst mit dem Passwort.' : bio ? BIO_N + ' ist eingerichtet ✓' : BIO_N + ' ist noch nicht eingerichtet – du entsperrst mit dem Passwort.'}`;
  const tg = !me
    ? ''
    : off
      ? '<button class="btn y" id="slkOn">Start-Sperre einschalten</button>'
      : '<button class="btn ghost" id="slkOffB">Start-Sperre ausschalten</button>';
  bt.innerHTML =
    tg +
    (off || !me || !can
      ? ''
      : bio
        ? `<button class="btn ghost" id="bioSet">${BIO_N} neu einrichten</button><button class="btn ghost" id="bioDel">${BIO_N} entfernen</button>`
        : `<button class="btn y" id="bioSet">${BIO_N} einrichten</button>`);
}
document.addEventListener('click', async e => {
  const t = e.target.closest('#slkOn,#slkOffB');
  if (!t) return;
  if (t.id === 'slkOn') {
    lss(LS + '-slkoff', null);
    toast('Start-Sperre ist an');
    slkUI();
    return;
  }
  if (!t.dataset.arm) {
    t.dataset.arm = 1;
    t.textContent = 'Wirklich ausschalten?';
    return;
  }
  // Ausschalten nur mit Bestätigung durch Face ID/Fingerabdruck, falls eingerichtet
  if (bioMine() && (await bioCan())) {
    t.disabled = true;
    try {
      if (!(await bioCheck())) {
        toast('Nicht bestätigt');
        return;
      }
    } catch (x) {
      toast('Nicht bestätigt');
      return;
    } finally {
      t.disabled = false;
    }
  }
  lss(LS + '-slkoff', '1');
  toast('Start-Sperre ist aus');
  slkUI();
});
document.addEventListener('click', async e => {
  const t = e.target.closest('#bioSet,#bioDel');
  if (!t) return;
  if (t.id === 'bioDel') {
    if (!t.dataset.arm) {
      t.dataset.arm = 1;
      t.textContent = 'Wirklich entfernen?';
      return;
    }
    lss(BIO, null);
    toast('Entfernt – entsperren nur noch mit Passwort');
    slkUI();
    return;
  }
  t.disabled = true;
  try {
    await bioAdd();
    toast(BIO_N + ' ist eingerichtet ✓');
  } catch (x) {
    toast(
      x && x.name === 'NotAllowedError' ? 'Abgebrochen.' : BIO_N + ' ging nicht: ' + ((x && x.message) || x)
    );
  } finally {
    slkUI();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    slkBg = Date.now();
    return;
  }
  if (me && slkOK && !slkOff() && slkBg && Date.now() - slkBg > SLK_BG && $('#auth').hidden) {
    slkOK = false;
    slkAuto = false;
    slkShow();
  }
});

const WG_SRC =
  '// Schichtwerk \u2013 Widget f\u00fcr Sperr- und Home-Bildschirm (Scriptable)\n// Enth\u00e4lt deinen pers\u00f6nlichen Widget-Schl\u00fcssel: nicht weitergeben.\n// Er kann nur deinen Schicht-Status lesen, nichts \u00e4ndern. Sperren: Schichtwerk \u2192 Einstellungen \u2192 Sperrbildschirm-Widget.\nconst API = "__API__", KEY = "__KEY__", TOK = "__TOK__";\nconst fm = FileManager.local(), CF = fm.joinPath(fm.documentsDirectory(), "schichtwerk-widget.json");\nlet d = null, alt = false;\ntry {\n  const q = new Request(API); q.method = "POST"; q.timeoutInterval = 10;\n  q.headers = { "apikey": KEY, "Content-Type": "application/json" }; q.body = JSON.stringify({ tok: TOK });\n  const j = await q.loadJSON(); if (j && j.v) { d = j; fm.writeString(CF, JSON.stringify(j)); }\n} catch (e) {}\nif (!d && fm.fileExists(CF)) { try { d = JSON.parse(fm.readString(CF)); alt = true; } catch (e) {} }\nif (d && d.sse && new Date().getDay() === 6) d.se = d.sse; // samstags eigenes Arbeitsende\n\nconst fam = config.widgetFamily || (config.runsInApp ? "accessoryRectangular" : "systemSmall");\nconst now = new Date(), p2 = n => String(n).padStart(2, "0");\nconst ds = x => x.getFullYear() + "-" + p2(x.getMonth() + 1) + "-" + p2(x.getDate());\nconst at = t => { const a = String(t || "0:0").split(":").map(Number), x = new Date(now); x.setHours(a[0] || 0, a[1] || 0, 0, 0); return x; };\nconst sg = m => { const s = m < 0 ? "\u2212" : "+", a = Math.abs(Math.round(m)); return s + Math.floor(a / 60) + ":" + p2(a % 60); };\nconst hh = m => { const a = Math.max(0, Math.round(m)); return Math.floor(a / 60) + ":" + p2(a % 60); };\nconst tm = x => p2(x.getHours()) + ":" + p2(x.getMinutes());\nconst WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];\nlet refresh = new Date(now.getTime() + 15 * 60e3);\nconst soon = x => { if (x > now && x < refresh) refresh = x; };\n\n// ---------- Was gerade los ist ----------\n// V: { kind, icon, label, big (Date = l\u00e4uft live | Text), sub, frac (0\u20131 | null), left, right, todo, tl }\nlet V = { kind: "none", icon: "exclamationmark.circle", label: "SCHICHTWERK", big: "\u2013", sub: "App einmal \u00f6ffnen", frac: null, left: "Schichtwerk einmal \u00f6ffnen", right: "", todo: 0, tl: [] };\nif (d) {\n  const td = ds(now), today = (d.nx || []).find(x => x.d === td) || { w: false, t: "" };\n  const sb = at(d.sb), se = at(d.se), ps = d.ps ? at(d.ps) : null, pe = ps ? new Date(ps.getTime() + (d.sp || 0) * 60e3) : null;\n  let r = d.run && ds(new Date(d.run.start)) === td ? { start: d.run.start, pm: d.run.pm || 0, ps: d.run.ps, auto: d.run.auto } : null;\n  if (!r && d.auto && today.w && now >= sb && now < se && !(d.day === td && d.done)) r = { start: sb.getTime(), pm: 0, ps: null, auto: true };\n  if (r && (r.auto || d.auto) && ps && pe) { if (now >= pe && r.pm < (d.sp || 0) * 60e3 && !r.ps) r.pm = (d.sp || 0) * 60e3; else if (now >= ps && now < pe && !r.pm) r.ps = ps.getTime(); }\n  let done = d.day === td ? (d.done || 0) : 0;\n  // Automatische Schicht endet von selbst um Feierabend \u2013 auch wenn die App zu ist\n  if (r && r.auto && now >= se) { done += Math.max(0, (se - r.start - (r.ps ? se - r.ps : 0) - r.pm) / 60e3); r = null; }\n  [sb, ps, pe, se].forEach(x => x && soon(x));\n  const base = { todo: d.todo || 0, tl: d.tl || [], sal: d.sal || 0 };\n  if (r) {\n    const inP = !!r.ps, b = new Date(r.start + r.pm - done * 60e3);\n    const workMin = (now - b - (inP ? now - r.ps : 0)) / 60e3, leftMin = (se - now) / 60e3;\n    const total = Math.max(1, (se - new Date(r.start)) / 60e3);\n    V = { ...base, kind: inP ? "pause" : "run", icon: inP ? "cup.and.saucer.fill" : "timer",\n      label: inP ? "PAUSE SEIT " + tm(new Date(r.ps)) : "IN SCHICHT \u00b7 SEIT " + tm(new Date(r.start)),\n      big: inP ? hh(workMin) : b, sub: "gearbeitet", frac: Math.min(1, Math.max(0, 1 - leftMin / total)),\n      left: leftMin > 0 ? "Feierabend " + d.se : "Feierabend war " + d.se, right: leftMin > 0 ? "noch " + hh(leftMin) : "beenden",\n      end: leftMin > 0 ? se : null, leftMin };\n  } else if (today.w && now < sb) {\n    V = { ...base, kind: "pre", icon: "sunrise.fill", label: "HEUTE " + d.sb + "\u2013" + d.se + (today.m ? " \u00b7 " + today.m.toUpperCase() : ""),\n      big: sb, sub: "bis Schichtbeginn", frac: null, left: "Gleitzeit " + sg(base.sal), right: "" };\n  } else {\n    const nxt = (d.nx || []).find(x => x.w && (x.d > td || (x.d === td && now < sb)));\n    const autoDone = !done && !(d.run && ds(new Date(d.run.start)) === td) && d.auto && today.w && now >= se ? (se - sb) / 60e3 - (d.sp || 0) : 0;\n    const nd = nxt ? new Date(nxt.d + "T12:00:00") : null;\n    V = done || autoDone\n      ? { ...base, kind: "done", icon: "checkmark.seal.fill", label: "FEIERABEND", big: (autoDone ? "~" : "") + hh(done || autoDone) + " h", sub: "heute gearbeitet", frac: 1,\n          left: "Gleitzeit " + sg(base.sal), right: nd ? WD[nd.getDay()] + " " + d.sb : "" }\n      : { ...base, kind: "off", icon: "moon.stars.fill", label: today.t && today.t !== "frei" ? today.t.toUpperCase() : "HEUTE FREI",\n          big: nd ? WD[nd.getDay()] + " " + d.sb : "\u2013", sub: "n\u00e4chste Schicht", frac: null, left: "Gleitzeit " + sg(base.sal), right: "" };\n  }\n}\n\n// ---------- Bausteine ----------\nconst ACC = fam.indexOf("accessory") === 0;\nconst GREEN = new Color("#2a2f37"), DEEP = new Color("#121418"), NIGHT = new Color("#07080a"), ORANGE = new Color("#ff9f0a"), WHITE = Color.white();\nconst F = (n, s) => ({ r: Font.regularRoundedSystemFont, m: Font.mediumRoundedSystemFont, s: Font.semiboldRoundedSystemFont, b: Font.boldRoundedSystemFont, h: Font.heavyRoundedSystemFont })[n](s);\nfunction T(st, s, font, color, op) { const t = st.addText(String(s)); t.font = font; t.lineLimit = 1; t.minimumScaleFactor = 0.6; if (color) t.textColor = color; if (op != null) t.textOpacity = op; return t; }\nfunction D(st, dt, font, color) { const t = st.addDate(dt); t.applyTimerStyle(); t.font = font; t.lineLimit = 1; t.minimumScaleFactor = 0.6; t.leftAlignText(); if (color) t.textColor = color; return t; }\nfunction sym(st, name, size, color) { const s = SFSymbol.named(name) || SFSymbol.named("clock"); s.applyFont(Font.boldSystemFont(size)); const i = st.addImage(s.image); i.imageSize = new Size(size, size); if (color) i.tintColor = color; return i; }\nfunction bar(w, h, frac, track, fill) {\n  const c = new DrawContext(); c.size = new Size(w * 3, h * 3); c.opaque = false; c.respectScreenScale = false;\n  const rr = (x, wd, col) => { const p = new Path(); p.addRoundedRect(new Rect(x, 0, wd, h * 3), h * 1.5, h * 1.5); c.addPath(p); c.setFillColor(col); c.fillPath(); };\n  rr(0, w * 3, track); if (frac > 0) rr(0, Math.max(h * 3, w * 3 * frac), fill); return c.getImage();\n}\nfunction ring(sz, frac, track, fill) {\n  const S = sz * 3, c = new DrawContext(); c.size = new Size(S, S); c.opaque = false; c.respectScreenScale = false;\n  const lw = S * 0.1, R = S / 2 - lw, arc = (a0, a1, col) => { const p = new Path(), pts = []; for (let i = 0; i <= 90; i++) { const a = a0 + (a1 - a0) * i / 90; pts.push(new Point(S / 2 + R * Math.cos(a), S / 2 + R * Math.sin(a))); } p.addLines(pts); c.addPath(p); c.setStrokeColor(col); c.setLineWidth(lw); c.strokePath(); };\n  arc(-Math.PI / 2, Math.PI * 1.5, track); if (frac > 0) arc(-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, fill); return c.getImage();\n}\nconst big = (st, size, color) => V.big instanceof Date ? D(st, V.big, F("b", size), color) : T(st, V.big, F("b", size), color);\n\nconst w = new ListWidget(); w.url = "https://kreutzi92.github.io/Schichtwerk/";\n\nif (fam === "accessoryInline") {\n  // Zeile \u00fcber der Uhr: ein Symbol, ein Satz\n  const st = w.addStack(); sym(st, V.icon, 12);\n  const nb = V.big instanceof Date ? "" : V.big;\n  const s = " " + ({ run: V.end ? "noch " + hh(V.leftMin) + " \u00b7 bis " + (d && d.se) : "Schicht beenden", pause: "Pause \u00b7 " + nb + " h gearbeitet",\n    pre: "Heute ab " + (d && d.sb), done: "Feierabend \u00b7 " + nb, off: "Frei \u00b7 n\u00e4chste " + nb, none: "Schichtwerk \u00f6ffnen" })[V.kind];\n  T(st, s, F("s", 13));\n} else if (fam === "accessoryCircular") {\n  // Rund: Fortschritt der Schicht, in der Mitte die Restzeit\n  w.addAccessoryWidgetBackground = true;\n  if (V.frac != null) w.backgroundImage = ring(76, V.frac, new Color("#ffffff", 0.25), WHITE);\n  const c = w.addStack(); c.layoutVertically(); c.centerAlignContent();\n  const r1 = c.addStack(); r1.addSpacer(); sym(r1, V.icon, 11); r1.addSpacer();\n  const r2 = c.addStack(); r2.addSpacer(); T(r2, V.kind === "run" ? hh(V.leftMin || 0) : V.kind === "pause" ? "Pause" : V.kind === "done" ? "\u2713" : V.kind === "pre" ? d.sb : "frei", F("b", 15)); r2.addSpacer();\n  if (V.kind === "run") { const r3 = c.addStack(); r3.addSpacer(); T(r3, "noch", F("m", 9), null, 0.7); r3.addSpacer(); }\n} else if (ACC) {\n  // Sperrbildschirm breit \u2013 ruhig und klar: Kopfzeile (Kapit\u00e4lchen), gro\u00dfe Zahl, feiner Fortschrittsbalken.\n  // Parameter "rest" = gro\u00dfer Countdown bis Feierabend\n  const rest = String(args.widgetParameter || "").toLowerCase().indexOf("rest") === 0 && V.end;\n  w.addAccessoryWidgetBackground = true; w.setPadding(6, 10, 7, 10);\n  let hl = "", hr = "", ic = V.icon;\n  if (rest) { ic = "flag.checkered"; hl = "BIS FEIERABEND"; hr = Math.round(V.frac * 100) + " %"; }\n  else if (V.kind === "run") { hl = "SEIT " + V.label.split("SEIT ")[1]; hr = V.end ? "NOCH " + hh(V.leftMin) : "\u00dcBER " + d.se; }\n  else if (V.kind === "pause") { hl = "PAUSE"; hr = V.end ? "NOCH " + hh(V.leftMin) : ""; }\n  else if (V.kind === "pre") { hl = "BEGINN " + d.sb; hr = "BIS " + d.se; }\n  else if (V.kind === "done") { hl = "FEIERABEND"; hr = V.right ? "N\u00c4CHSTE " + V.right.toUpperCase() : ""; }\n  else if (V.kind === "off") { hl = V.label; hr = "GLEITZEIT " + sg(V.sal || 0); }\n  else { hl = "SCHICHTWERK"; hr = ""; }\n  const h = w.addStack(); h.centerAlignContent(); h.spacing = 4;\n  if (V.todo) { sym(h, "bell.fill", 9); T(h, String(V.todo), F("b", 10)); T(h, "\u00b7", F("b", 10), null, 0.5); } else sym(h, ic, 9);\n  T(h, hl, F("s", 10), null, 0.72); h.addSpacer(); if (hr) T(h, hr, F("b", 10));\n  w.addSpacer();\n  const m = w.addStack(); m.bottomAlignContent();\n  if (rest) D(m, V.end, F("b", 28));\n  else if (V.big instanceof Date) D(m, V.big, F("b", 28));\n  else { T(m, V.big, F("b", 28)); if (V.kind === "pause") { m.addSpacer(4); T(m, "h", F("s", 13), null, 0.6); } }\n  if (V.kind === "off" && !(V.big instanceof Date)) { m.addSpacer(5); T(m, "n\u00e4chste Schicht", F("m", 10), null, 0.6); }\n  w.addSpacer();\n  if (V.frac != null) w.addImage(bar(140, 3, V.frac, new Color("#ffffff", 0.22), WHITE)).imageSize = new Size(140, 3);\n} else {\n  // ---------- Home-Bildschirm: Schichtwerk-Look \u2013 Grafit, Glas-Karten, Orange, Fortschrittsring ----------\n  const g = new LinearGradient(); g.colors = [new Color("#262a31"), new Color("#121418"), new Color("#07080a")]; g.locations = [0, 0.5, 1];\n  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g;\n  const fz = fam.replace(/^system/i, "").toLowerCase(), big = fz === "large" || fz === "extralarge", med = fz === "medium" || big;\n  w.setPadding(13, 14, 13, 14);\n  const glass = (st, r) => { st.backgroundColor = new Color("#ffffff", 0.08); st.borderColor = new Color("#ffffff", 0.16); st.borderWidth = 1; st.cornerRadius = r || 16; return st; };\n  const pillTxt = { run: "IN SCHICHT", pause: "PAUSE", pre: "HEUTE", done: "FEIERABEND", off: "FREI", none: "SCHICHTWERK" }[V.kind];\n  function pill(st) { const p = st.addStack(); p.backgroundColor = new Color("#ff9f0a", 0.2); p.borderColor = new Color("#ff9f0a", 0.45); p.borderWidth = 1; p.cornerRadius = 9; p.setPadding(3, 7, 3, 8); p.centerAlignContent(); p.spacing = 4;\n    sym(p, V.icon, 9, ORANGE); T(p, pillTxt, F("b", 9), ORANGE); }\n  function bell(st) { if (!V.todo) return; const b = st.addStack(); glass(b, 9); b.setPadding(3, 6, 3, 7); b.centerAlignContent(); b.spacing = 3; sym(b, "bell.fill", 9, WHITE); T(b, String(V.todo), F("b", 10), WHITE); }\n  // Ring mit Inhalt in der Mitte\n  function dial(st, D0) {\n    const r = st.addStack(); r.size = new Size(D0, D0); r.layoutVertically(); r.centerAlignContent();\n    const C = new DrawContext(), S = D0 * 3; C.size = new Size(S, S); C.opaque = false; C.respectScreenScale = false;\n    const lw = S * 0.075, R = S / 2 - lw / 2 - 2;\n    C.setFillColor(new Color("#ffffff", 0.06)); C.fillEllipse(new Rect(lw, lw, S - 2 * lw, S - 2 * lw));\n    const arc = (a0, a1, col) => { const p = new Path(), pts = []; for (let i = 0; i <= 120; i++) { const a = a0 + (a1 - a0) * i / 120; pts.push(new Point(S / 2 + R * Math.cos(a), S / 2 + R * Math.sin(a))); } p.addLines(pts); C.addPath(p); C.setStrokeColor(col); C.setLineWidth(lw); C.strokePath(); };\n    arc(-Math.PI / 2, Math.PI * 1.5, new Color("#ffffff", 0.13));\n    const fr = V.frac == null ? 0 : V.frac;\n    if (fr > 0) { arc(-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fr, ORANGE);\n      const a = -Math.PI / 2 + Math.PI * 2 * fr; C.setFillColor(WHITE); C.fillEllipse(new Rect(S / 2 + R * Math.cos(a) - lw * 0.42, S / 2 + R * Math.sin(a) - lw * 0.42, lw * 0.84, lw * 0.84)); }\n    r.backgroundImage = C.getImage();\n    const line = (fn) => { const l = r.addStack(); l.addSpacer(); fn(l); l.addSpacer(); };\n    r.addSpacer();\n    const sz = Math.round(D0 * 0.19);\n    if (V.kind === "off") line(l => sym(l, "moon.stars.fill", Math.round(D0 * 0.24), WHITE));\n    else if (V.big instanceof Date) line(l => { const t = D(l, V.big, F("b", sz), WHITE); t.centerAlignText(); });\n    else line(l => T(l, String(V.big).replace(" h", ""), F("b", sz + 2), WHITE));\n    line(l => T(l, { run: "gearbeitet", pause: "Pause", pre: "bis Beginn", done: "Std. heute", off: "heute frei", none: "keine Daten" }[V.kind], F("s", Math.max(9, Math.round(D0 * 0.085))), WHITE, 0.6));\n    r.addSpacer();\n  }\n  if (!med) {\n    // Klein: Status, Ring, Fu\u00dfzeile\n    const h = w.addStack(); h.centerAlignContent(); pill(h); h.addSpacer(); bell(h);\n    w.addSpacer();\n    const c = w.addStack(); c.addSpacer(); dial(c, 92); c.addSpacer();\n    w.addSpacer();\n    const f = w.addStack(); f.centerAlignContent();\n    const fl = V.kind === "run" || V.kind === "pause" ? "bis " + d.se : V.kind === "pre" ? d.sb + "\u2013" + d.se : V.kind === "done" || V.kind === "off" ? "n\u00e4chste" : "";\n    const fr = V.kind === "run" || V.kind === "pause" ? (V.end ? "noch " + hh(V.leftMin) : "beenden") : V.kind === "pre" ? "" : V.kind === "done" ? V.right : V.kind === "off" ? String(V.big) : "";\n    T(f, fl, F("m", 11), WHITE, 0.65); f.addSpacer(); T(f, fr, F("b", 12), ORANGE);\n  } else {\n    // Mittel/Gro\u00df: Ring links, Glas-Karten rechts\n    const row = w.addStack(); row.centerAlignContent();\n    dial(row, 126); row.addSpacer(14);\n    const col = row.addStack(); col.layoutVertically(); col.spacing = 7;\n    const h = col.addStack(); h.centerAlignContent(); pill(h); h.addSpacer(); bell(h);\n    const c1 = glass(col.addStack()); c1.layoutVertically(); c1.setPadding(8, 11, 8, 11); c1.spacing = 1;\n        if (V.end) { T(c1, "BIS FEIERABEND " + d.se, F("s", 9), WHITE, 0.6); D(c1, V.end, F("b", 22), ORANGE); }\n    else if (V.kind === "pre") { T(c1, "SCHICHT HEUTE", F("s", 9), WHITE, 0.6); T(c1, d.sb + " \u2013 " + d.se, F("b", 20), ORANGE); }\n    else if (V.kind === "run") { T(c1, "FEIERABEND WAR", F("s", 9), WHITE, 0.6); T(c1, d.se, F("b", 22), ORANGE); }\n    else { T(c1, "N\u00c4CHSTE SCHICHT", F("s", 9), WHITE, 0.6); T(c1, (V.kind === "done" ? V.right : String(V.big)) || "\u2013", F("b", 20), ORANGE); }\n    const c2 = glass(col.addStack()); c2.setPadding(7, 11, 7, 11); c2.centerAlignContent();\n    const c2l = c2.addStack(); c2l.layoutVertically(); T(c2l, "GLEITZEIT", F("s", 9), WHITE, 0.6); T(c2l, sg(V.sal || 0) + " h", F("b", 14), WHITE);\n    c2.addSpacer();\n    if (V.frac != null && (V.kind === "run" || V.kind === "pause")) { const c2r = c2.addStack(); c2r.layoutVertically(); T(c2r, "GESCHAFFT", F("s", 9), WHITE, 0.6); T(c2r, Math.round(V.frac * 100) + " %", F("b", 14), WHITE); }\n    else if (d && d.wks) { const c2r = c2.addStack(); c2r.layoutVertically(); T(c2r, "WOCHE IST / SOLL", F("s", 9), WHITE, 0.6); T(c2r, hh(d.wk || 0) + " / " + hh(d.wks), F("b", 14), WHITE); }\n    if (big) {\n      w.addSpacer(12);\n      const t = glass(w.addStack(), 18); t.layoutVertically(); t.setPadding(10, 12, 10, 12); t.spacing = 6;\n      T(t, "AUFGABEN", F("s", 9), WHITE, 0.6);\n      const L = (V.tl && V.tl.length) ? V.tl : ["Alles erledigt \u2713"];\n      for (const x of L.slice(0, 3)) { const r = t.addStack(); r.centerAlignContent(); r.spacing = 6; sym(r, V.tl && V.tl.length ? "circle.fill" : "checkmark.circle.fill", 6, ORANGE); T(r, x, F("m", 12), WHITE, 0.9); }\n      w.addSpacer();\n    }\n  }\n  if (alt) { w.addSpacer(4); T(w, "offline \u2013 letzter Stand", F("r", 9), WHITE, 0.45); }\n}\nw.refreshAfterDate = refresh;\nif (config.runsInWidget) Script.setWidget(w);\nelse await w.presentAccessoryRectangular();\nScript.complete();\n';
const b64u = a => b64(a).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = a => [...new Uint8Array(a)].map(x => x.toString(16).padStart(2, '0')).join('');
const wgScript = t =>
  WG_SRC.replace('__API__', CL.url + '/rest/v1/rpc/widget_status')
    .replace('__KEY__', CL.key)
    .replace('__TOK__', t);
function wgUI() {
  const el = $('#wgCard');
  if (!el) return;
  const tok = lsg(LS + '-wtok');
  if (!cloudOn || !me || me.offline) {
    el.innerHTML = '<p class="note">Zum Einrichten anmelden und Internet an.</p>';
    return;
  }
  el.innerHTML = tok
    ? `<p class="note">Widget-Zugang ist aktiv ✓ – dein Sperrbildschirm zeigt Schichtzeit, Feierabend und offene Aufgaben.</p><div class="row"><button class="btn ghost" id="wgShow">Anleitung &amp; Skript</button><button class="btn ghost" id="wgOff">Widget-Zugang sperren</button></div>`
    : `<p class="note">Auf dem Sperrbildschirm sehen, wie lange du schon arbeitest (läuft live mit), wann Feierabend ist und was noch offen ist. Läuft über die kostenlose iPhone-App „Scriptable“. Android: noch nicht möglich.</p><div class="row"><button class="btn y" id="wgOn">Widget einrichten</button></div>`;
}
async function wgNew() {
  const t = b64u(rnd(32)),
    h = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const { error: e1 } = await sb.from('widget_tokens').delete().eq('user_id', me.id);
  if (e1) throw e1;
  const { error: e2 } = await sb.from('widget_tokens').insert({ hash: h });
  if (e2) throw e2;
  lss(LS + '-wtok', t);
  renderGreet();
  flush && flush();
  return t;
}
function wgSheet() {
  const t = lsg(LS + '-wtok');
  if (!t) return;
  openSheet(
    `<h2>Sperrbildschirm-Widget</h2><form class="f"><ol class="note" style="padding-left:18px;margin:0;display:grid;gap:6px">
  <li><a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a> aus dem App Store laden (kostenlos).</li>
  <li><b>Skript kopieren</b> tippen, in Scriptable oben rechts <b>+</b>, einfügen, oben als Namen <b>Schichtwerk</b> eintragen, <b>Fertig</b>.</li>
  <li>Sperrbildschirm lange drücken → <b>Anpassen</b> → <b>Sperrbildschirm</b> → Widget-Feld unter der Uhr → <b>Scriptable</b> → das <b>breite</b> Widget (oder das runde mit Fortschrittsring) wählen.</li>
  <li>Das neue Widget antippen → bei <b>Script</b> „Schichtwerk“ wählen. Fertig.</li><li><b>Home-Bildschirm:</b> Home-Bildschirm lange drücken → <b>Bearbeiten</b> → <b>Widget hinzufügen</b> → <b>Scriptable</b> → klein, mittel oder groß wählen → Widget antippen → Script „Schichtwerk“. Erscheint nur auf dem Home-Bildschirm, nicht auf dem Sperrbildschirm.</li><li><b>Tipp:</b> Ein zweites breites Widget daneben, gleiches Skript, bei <b>Parameter</b> <code>rest</code> eintragen → großer Countdown bis Feierabend.</li></ol>
  <p class="note"><b>Schon eingerichtet?</b> Für ein neues Design einfach erneut „Skript kopieren“, in Scriptable das Skript „Schichtwerk“ öffnen, alles markieren, einfügen, Fertig.</p><p class="note">Die Arbeitszeit läuft im Widget live mit. Feierabend-Rest und Aufgaben frischt iOS etwa alle 15–30 Minuten auf. Geht auch als Widget auf dem Home-Bildschirm.</p>
  <p class="note"><b>Das Skript enthält deinen persönlichen Schlüssel.</b> Damit kann man nur deinen Schicht-Status lesen, nichts ändern. Trotzdem nicht weitergeben. Bei Verdacht: „Widget-Zugang sperren“.</p>
  <div class="row"><button type="button" class="btn y" id="wgCopy">Skript kopieren</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  $('#wgCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(wgScript(t));
      toast('Skript kopiert – jetzt in Scriptable einfügen');
    } catch (e) {
      toast('Kopieren nicht erlaubt');
    }
  });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('#wgOn,#wgShow,#wgOff');
  if (!b) return;
  if (b.id === 'wgShow') return wgSheet();
  if (b.id === 'wgOff') {
    if (!b.dataset.arm) {
      b.dataset.arm = 1;
      b.textContent = 'Wirklich sperren?';
      return;
    }
    b.disabled = true;
    const { error } = await sb.from('widget_tokens').delete().eq('user_id', me.id);
    if (error) {
      toast('Nicht gesperrt: ' + errTxt(error));
      b.disabled = false;
      return;
    }
    lss(LS + '-wtok', null);
    if (S.get('wsum')) del('wsum');
    toast('Widget-Zugang gesperrt – das Widget zeigt nichts Neues mehr');
    wgUI();
    return;
  }
  b.disabled = true;
  try {
    await wgNew();
    wgUI();
    wgSheet();
  } catch (x) {
    toast('Ging nicht: ' + errTxt(x));
    b.disabled = false;
  }
});
// ======================================================================
// 35-bericht-senden.js
// Wochen- und Monatsbericht per Mail (PDF im Anhang) an die eigene
// Vorgesetzte / den eigenen Vorgesetzten. Der Empfänger steht auf dem
// Server (Tabelle report_boss) – die Funktion "report" schickt nur dorthin.
// Braucht supabase/bericht.sql und die Funktion supabase/functions/report.
// ======================================================================

const BOSS_MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
async function bossGet() {
  const { data, error } = await sb.from('report_boss').select('boss_email,boss_name').maybeSingle();
  if (error) throw error;
  return data;
}
// Formular: Vorgesetzte/n eintragen oder ändern. done(boss) nach dem Speichern.
function bossSheet(cur, done) {
  openSheet(
    `<h2>Vorgesetzte/r</h2><form class="f"><label>Name<input name="n" value="${esc((cur && cur.boss_name) || '')}" maxlength="80" autocomplete="off" placeholder="z. B. Frau Muster"></label><label>E-Mail<input name="e" type="email" value="${esc((cur && cur.boss_email) || '')}" required maxlength="254" autocomplete="off" inputmode="email"></label><p class="note" style="margin:0">An diese Adresse schickt Schichtwerk deine Wochen- und Monatsberichte als PDF – aber nur, wenn du auf <b>An Vorgesetzte/n senden</b> tippst. Antworten gehen direkt an dich.</p>${btns('Speichern')}${cur ? '<button type="button" class="lnk" id="bossDel">Eintrag löschen</button>' : ''}</form>`,
    d => {
      const email = String(d.e || '')
          .trim()
          .toLowerCase(),
        name = String(d.n || '').trim();
      if (!BOSS_MAIL.test(email)) {
        toast('Bitte eine gültige E-Mail-Adresse eingeben');
        return false;
      }
      sb.from('report_boss')
        .upsert({
          user_id: me.id,
          boss_email: email,
          boss_name: name || null,
          updated_at: new Date().toISOString()
        })
        .then(({ error }) => {
          if (error) return toast('Nicht gespeichert: ' + errTxt(error));
          toast('Vorgesetzte/r gespeichert');
          if (done) done({ boss_email: email, boss_name: name || null });
        });
    }
  );
  const del = $('#bossDel');
  if (del)
    del.onclick = async () => {
      const { error } = await sb.from('report_boss').delete().eq('user_id', me.id);
      toast(error ? 'Nicht gelöscht: ' + errTxt(error) : 'Eintrag gelöscht');
      closeSheet();
      alCard();
    };
}
const blobB64 = b =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(new Error('Datei nicht lesbar'));
    r.readAsDataURL(b);
  });
async function reportFn(body) {
  // Funktion heißt "report"; im Dashboard angelegt evtl. "Report" (Adresse unterscheidet Groß/klein)
  let { data, error: e } = await sb.functions.invoke('report', { body });
  if (e && (!e.context || !e.context.status || e.context.status === 404))
    ({ data, error: e } = await sb.functions.invoke('Report', { body }));
  if (!e) return { data };
  let t = errTxt(e);
  try {
    const r = e.context,
      st = r && r.status,
      raw = r && typeof r.text === 'function' ? await r.text() : '';
    let j = {};
    try {
      j = JSON.parse(raw);
    } catch (x) {}
    const m = j.error || j.message || j.msg || raw;
    if (st === 401)
      t = 'Server lehnt die Anmeldung ab (401). Bei der Funktion „report“ „Verify JWT“ ausschalten.';
    else if (m) t = (st ? '(' + st + ') ' : '') + String(m).slice(0, 200);
  } catch (x) {}
  if (/not found|404|Failed to send/i.test(t))
    t = 'Auf dem Server noch nicht eingerichtet (Funktion „report“).';
  return { fehler: t };
}
const fmtSent = t =>
  new Date(t).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
// Bericht senden: o = { kind:'week'|'month', period, label, name, blob }
async function sendReport(o) {
  if (!cloudOn || !me) return toast('Senden geht nur mit Konto');
  if (me.offline || !online() || !navigator.onLine)
    return toast('Keine Verbindung – Senden braucht Internet');
  let boss, last;
  try {
    boss = await bossGet();
    const r = await sb
      .from('report_sends')
      .select('sent_at,to_email')
      .eq('kind', o.kind)
      .eq('period', o.period)
      .order('sent_at', { ascending: false })
      .limit(1);
    last = r.data && r.data[0];
  } catch (e) {
    const t = errTxt(e);
    return toast(
      /report_boss|report_sends|schema cache|does not exist|Could not find/i.test(t)
        ? 'Senden ist auf dem Server noch nicht eingerichtet (bericht.sql)'
        : 'Fehler: ' + t
    );
  }
  if (!boss) return bossSheet(null, b => sendAsk(o, b, null));
  sendAsk(o, boss, last);
}
function sendAsk(o, boss, last) {
  const an = boss.boss_name ? `${esc(boss.boss_name)} · ${esc(boss.boss_email)}` : esc(boss.boss_email);
  openSheet(
    `<h2>Bericht senden</h2><form class="f"><div class="card list" style="margin:0"><div class="it rs"><div><div class="s">Bericht</div><b>${esc(o.label)}</b></div></div><div class="it rs"><div><div class="s">An</div><b>${an}</b></div></div></div>${last ? `<div class="note warn">Schon gesendet am ${fmtSent(last.sent_at)} an ${esc(last.to_email)}. Nochmal senden?</div>` : ''}<p class="note" style="margin:0">Die PDF geht als Anhang per Mail raus. Antworten kommen an deine Adresse.</p><div class="row"><button type="button" class="btn y" id="rsGo">${last ? 'Nochmal senden' : 'Jetzt senden'}</button><button type="button" class="btn ghost" data-close>Abbrechen</button></div><button type="button" class="lnk" id="rsBoss">Empfänger ändern</button></form>`,
    () => {}
  );
  $('#rsBoss').onclick = () => bossSheet(boss, b => sendAsk(o, b, last));
  const go = $('#rsGo');
  go.onclick = async () => {
    go.disabled = true;
    go.textContent = 'Wird gesendet …';
    try {
      if (o.blob.size > 5 * 1024 * 1024) throw new Error('PDF ist zu groß (über 5 MB)');
      const { data, fehler } = await reportFn({
        kind: o.kind,
        period: o.period,
        label: o.label,
        filename: o.name,
        pdf: await blobB64(o.blob)
      });
      if (fehler) throw new Error(fehler);
      closeSheet();
      toast('Gesendet an ' + ((data && data.to) || boss.boss_email));
    } catch (e) {
      go.disabled = false;
      go.textContent = 'Nochmal versuchen';
      toast('Nicht gesendet: ' + ((e && e.message) || e));
    }
  };
}
// Zeile für die Einstellungen (Konto-Karte)
async function bossRow() {
  let b = null;
  try {
    b = await bossGet();
  } catch (e) {
    return '';
  }
  return `<div class="it"><div>Vorgesetzte/r<div class="s">bekommt deine Berichte, wenn du sie sendest</div></div><div class="v">${b ? esc(b.boss_name || b.boss_email) : '<span class="s">nicht eingetragen</span>'} <button type="button" class="x" id="alBoss">${b ? 'ändern' : 'eintragen'}</button></div></div>`;
}
function bindBoss() {
  const x = $('#alBoss');
  if (x)
    x.onclick = async () => {
      let b = null;
      try {
        b = await bossGet();
      } catch (e) {}
      bossSheet(b, () => alCard());
    };
}
// ======================================================================
// 35-betrieb.js
// Einstellungen → „Betrieb & gemeinsame Geräte“: Betrieb anlegen (Admin), Kollegen hinzufügen,
// eigene Geräte für den Betrieb freigeben. Geteilt wird nur, was am Gerät hängt (FK);
// Arbeitszeit, Gleitzeit, Urlaub und Gehalt bleiben privat. Braucht supabase/betrieb.sql.
// ======================================================================

const FL_ROLE = { admin: 'Betriebs-Admin', fahrer: 'Fahrer/in' };
const flErr = e => {
  const t = errTxt(e);
  return /my_fleets|fleet_|schema cache|does not exist|Could not find/i.test(t)
    ? 'Auf dem Server noch nicht eingerichtet (Admin: betrieb.sql ausführen).'
    : t;
};
// Zwei Tipps zum Bestätigen: erster Tipp ändert die Beschriftung
const twoTap = (b, txt, go) => {
  b.onclick = () => {
    if (!b.dataset.sure) {
      b.dataset.sure = 1;
      b.textContent = txt;
      return;
    }
    b.disabled = true;
    go();
  };
};
// Formular „Betrieb anlegen“ (nur Hauptadmin)
async function newForm(more) {
  const { data: prof } = await sb.rpc('my_profile');
  return `<form class="f" id="flNew" style="margin:0">${more ? '<h3 style="margin:4px 0 6px">Weiteren Betrieb anlegen</h3>' : ''}<label>Name des Betriebs<input name="n" value="${more ? '' : esc((prof && prof.company) || '')}" required minlength="2" maxlength="80" autocomplete="organization"></label><div class="row"><button class="btn ${more ? 'ghost' : 'y'}">Betrieb anlegen</button></div></form>`;
}
function bindNew() {
  const f = $('#flNew');
  if (!f) return;
  f.onsubmit = async ev => {
    ev.preventDefault();
    const n = String(new FormData(ev.target).get('n') || '').trim();
    const { error: e } = await sb.rpc('fleet_create', { p_name: n });
    if (e) return toast('Nicht angelegt: ' + flErr(e));
    toast('Betrieb angelegt');
    await sync();
    flCard();
  };
}
async function flCard() {
  const box = $('#flBox');
  if (!box) return;
  const msg = h => (box.innerHTML = h);
  if (!cloudOn) return msg('<p class="note">Gibt es, sobald die Konten eingerichtet sind.</p>');
  if (!me) return msg('<p class="note">Nach der Anmeldung siehst du hier deinen Betrieb.</p>');
  if (me.offline || !online())
    return msg('<p class="note">Nur mit Internet. Bitte später noch einmal öffnen.</p>');
  const [{ data: F, error }, { data: adm }] = await Promise.all([sb.rpc('my_fleets'), sb.rpc('am_admin')]);
  if (error) return msg(`<p class="note warn">${esc(flErr(error))}</p>`);
  const info =
    '<p class="note" style="margin:0 0 10px">Gemeinsame Geräte sehen alle im Betrieb: Tagesbögen, Betriebsstunden, Tanken, Wartung, Schäden und Übergaben – egal, wer gerade fährt. <b>Deine Arbeitszeit, Gleitzeit, Urlaub und dein Gehalt bleiben privat.</b></p>';
  if (!F || !F.length) {
    if (adm !== true)
      return msg(
        info +
          '<p class="note" style="margin:0">Du gehörst noch zu keinem Betrieb. Der Admin kann dich hinzufügen.</p>'
      );
    msg(info + (await newForm()));
    bindNew();
    return;
  }
  const parts = [
    info +
      (adm === true
        ? '<p class="note" style="margin:0 0 10px">👑 Du bist <b>Hauptadmin</b> der App: Du siehst alle Betriebe und hast überall alle Rechte.</p>'
        : '')
  ];
  const binds = [];
  for (const f of F) {
    const isA = adm === true || f.role === 'admin',
      shared = machines().filter(m => m.fl === f.id),
      own = machines().filter(m => !m.fl);
    const { data: P } = await sb.rpc('fleet_people', { f: f.id });
    const people = P || [],
      self = String(me.email || '').toLowerCase();
    let h = `<h3 style="margin:4px 0 6px">${esc(f.name)}</h3><p class="note" style="margin:0 0 8px">Deine Rolle: <b>${adm === true ? 'Hauptadmin – alle Rechte' : FL_ROLE[f.role] || esc(f.role)}</b>${isA ? ` · <button type="button" class="lnk" data-flren="${esc(f.id)}" data-n="${esc(f.name)}">umbenennen</button>` : ''}${adm === true && !shared.length ? ` · <button type="button" class="lnk" data-fldel="${esc(f.id)}">Betrieb löschen</button>` : ''}</p>`;
    h += `<div class="list">${shared.map(m => `<div class="it"><div>${esc(m.name)}<div class="s">${esc([m.typ, m.model].filter(Boolean).join(' · '))}</div></div><div class="v">👥 gemeinsam</div></div>`).join('') || '<div class="empty">Noch keine gemeinsamen Geräte.</div>'}</div>`;
    if (isA && own.length) {
      h += `<h3 style="margin:14px 0 6px">Eigene Geräte freigeben</h3><p class="note" style="margin-top:0">Das Gerät wandert mit allen Tagesbögen, Betriebsstunden, Wartungen und Schäden in den Betrieb. Danach sehen und bearbeiten es alle Mitglieder. Das lässt sich nicht rückgängig machen.</p><div class="list">${own.map(m => `<div class="it"><div>${esc(m.name)}<div class="s">${esc([m.typ, m.model].filter(Boolean).join(' · '))}</div></div><div class="v"><button type="button" class="x" data-flshare="${esc(m.id)}" data-fl="${esc(f.id)}">freigeben</button></div></div>`).join('')}</div>`;
    }
    h += `<h3 style="margin:14px 0 6px">Mitglieder (${people.length})</h3><div class="list">${people
      .map(
        p =>
          `<div class="it" style="grid-template-columns:1fr"><div>${esc(p.full_name || p.email)}<div class="s">${esc(p.email)} · ${FL_ROLE[p.role] || esc(p.role)}</div></div>${isA && p.email !== self ? `<div class="row" style="margin-top:6px"><button type="button" class="x" data-flrole="${esc(p.email)}" data-to="${p.role === 'admin' ? 'fahrer' : 'admin'}" data-fl="${esc(f.id)}">${p.role === 'admin' ? 'zu Fahrer/in machen' : 'zu Admin machen'}</button><button type="button" class="x neg" data-flrm="${esc(p.email)}" data-fl="${esc(f.id)}">entfernen</button></div>` : ''}</div>`
      )
      .join('')}</div>`;
    if (isA) {
      let cand = [];
      const { data: L } = await sb.rpc('admin_users');
      if (Array.isArray(L)) {
        const inF = new Set(people.map(p => p.email));
        cand = L.filter(x => !inF.has(x.email) && x.status !== 'gesperrt');
      }
      h += cand.length
        ? `<div class="row"><select id="flAdd-${esc(f.id)}" aria-label="Kollege">${cand.map(x => `<option value="${esc(x.email)}">${esc(x.full_name || x.email)}</option>`).join('')}</select><button type="button" class="btn ghost" data-fladd="${esc(f.id)}">Hinzufügen</button></div>`
        : '<p class="note">Alle freigegebenen Kollegen sind schon im Betrieb. Neue Kollegen erst oben einladen.</p>';
    }
    parts.push(h);
    binds.push(f);
  }
  if (adm === true) parts.push(await newForm(true));
  msg(parts.join('<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">'));
  bindNew();
  box.querySelectorAll('[data-flren]').forEach(b => {
    b.onclick = () =>
      openSheet(
        `<h2>Betrieb umbenennen</h2><form class="f"><label>Name<input name="n" value="${esc(b.dataset.n)}" required minlength="2" maxlength="80"></label>${btns('Speichern')}</form>`,
        d => {
          sb.rpc('fleet_rename', { f: b.dataset.flren, p_name: String(d.n || '').trim() }).then(
            ({ error: e }) => {
              if (!e) sync();
              after(e, 'Betrieb umbenannt');
            }
          );
        }
      );
  });
  box.querySelectorAll('[data-fldel]').forEach(b =>
    twoTap(b, 'wirklich löschen?', async () => {
      const { error: e } = await sb.rpc('fleet_delete', { f: b.dataset.fldel });
      if (!e) await sync();
      after(e, 'Betrieb gelöscht');
    })
  );
  const after = async (e, ok) => {
    if (e) return toast('Nicht gespeichert: ' + flErr(e));
    toast(ok);
    flCard();
  };
  box.querySelectorAll('[data-flshare]').forEach(b =>
    twoTap(b, 'wirklich freigeben?', () => {
      const n = shareMachine(b.dataset.flshare, b.dataset.fl);
      toast(n ? `Freigegeben – ${n} Einträge gehen in den Betrieb` : 'Nicht freigegeben');
      flCard();
    })
  );
  box.querySelectorAll('[data-flrole]').forEach(b =>
    twoTap(b, 'Ja, ändern', async () => {
      const { error: e } = await sb.rpc('fleet_set_member', {
        f: b.dataset.fl,
        p_email: b.dataset.flrole,
        p_role: b.dataset.to
      });
      after(e, 'Rolle geändert');
    })
  );
  box.querySelectorAll('[data-flrm]').forEach(b =>
    twoTap(b, 'wirklich entfernen?', async () => {
      const { error: e } = await sb.rpc('fleet_remove_member', { f: b.dataset.fl, p_email: b.dataset.flrm });
      after(e, 'Aus dem Betrieb entfernt');
    })
  );
  box.querySelectorAll('[data-fladd]').forEach(b => {
    b.onclick = async () => {
      const sel = document.getElementById('flAdd-' + b.dataset.fladd);
      if (!sel || !sel.value) return;
      b.disabled = true;
      const { error: e } = await sb.rpc('fleet_set_member', {
        f: b.dataset.fladd,
        p_email: sel.value,
        p_role: 'fahrer'
      });
      after(e, 'Zum Betrieb hinzugefügt');
    };
  });
}
// ======================================================================
// 35-konto.js
// Konto-Bereich in der App (Einstellungen, Admin-Freigaben inkl. Name/Personal-Nr.).
// ======================================================================

// --- Konto-Bereich in der App ---
function acctUI() {
  const el = $('#acct');
  if (!el) return;
  if (!cloudOn) {
    el.innerHTML =
      '<p class="note">Konten sind noch nicht eingerichtet. Deine Daten liegen nur auf diesem Handy.</p>';
    pushUI();
    wgUI();
    alCard();
    return;
  }
  if (!me) {
    el.innerHTML = '<p class="note">Nicht angemeldet.</p>';
    pushUI();
    wgUI();
    alCard();
    return;
  }
  el.innerHTML = `<p class="note">Angemeldet als <b>${esc(me.email || '')}</b>${me.offline ? ' (offline)' : ''} · ${meVia === 'passkey' ? 'per Face ID' : 'Zwei-Faktor aktiv'} ✓<br>Deine Einträge werden in deinem Konto gesichert und auf allen deinen Geräten abgeglichen.</p>
  <div class="row"><button class="btn ghost" id="acSync">Jetzt abgleichen</button><button class="btn ghost" id="acPw">Passwort ändern</button></div>
  <div id="pkBox"></div>
  <div class="row"><button class="btn ghost" id="acOut">Abmelden</button><button class="x" id="acDel">Konto löschen</button></div>`;
  pushUI();
  wgUI();
  if (!me.offline) pkCard();
  alCard();
}
// Kollegen, Namen & Admin: immer sichtbar. Wer kein Admin ist, sieht seinen Namen und warum er nichts ändern kann.
async function alCard() {
  flCard();
  const box = $('#alBox');
  if (!box) return;
  const msg = h => (box.innerHTML = h);
  if (!cloudOn) return msg('<p class="note">Gibt es, sobald die Konten eingerichtet sind.</p>');
  if (!me)
    return msg('<p class="note">Nach der Anmeldung siehst du hier deinen Namen für den Monatsbericht.</p>');
  if (me.offline || !online())
    return msg('<p class="note">Nur mit Internet. Bitte später noch einmal öffnen.</p>');
  const [{ data: adm }, { data: prof }] = await Promise.all([sb.rpc('am_admin'), sb.rpc('my_profile')]);
  const firma = prof && prof.company;
  const mine = `<div class="list"><div class="it"><div>Dein Name im Monatsbericht<div class="s">vom Admin hinterlegt · nicht änderbar</div></div><div class="v">${prof && prof.name ? esc(prof.name) : '<span class="neg">fehlt</span>'}</div></div>${prof && prof.pnr ? `<div class="it"><div>Personal-Nr.</div><div class="v">${esc(prof.pnr)}</div></div>` : ''}<div class="it"><div>Dein Betrieb<div class="s">sieht nur der Admin</div></div><div class="v">${firma ? esc(firma) : '<span class="neg">fehlt</span>'} <button type="button" class="x" id="alFirma">ändern</button></div></div>${await bossRow()}<div class="it"><div>Rolle</div><div class="v">${adm === true ? 'Admin ✓' : 'Nutzer'}</div></div></div>`;
  const bindFirma = () => {
    bindBoss();
    const b = $('#alFirma');
    if (b)
      b.onclick = () =>
        openSheet(
          `<h2>Wo arbeitest du?</h2><form class="f"><label>Betrieb / Arbeitgeber<input name="c" value="${esc(firma || '')}" required minlength="2" maxlength="80" autocomplete="organization"></label><p class="note" style="margin:0">Sieht nur der Admin der App, zusammen mit deinem Namen. Deine Zeiten und Einträge sieht er nicht.</p>${btns('Speichern')}</form>`,
          d =>
            sb.rpc('set_my_company', { p: (d.c || '').trim() }).then(({ error: e }) => {
              toast(e ? 'Nicht gespeichert: ' + errTxt(e) : 'Betrieb gespeichert');
              alCard();
            })
        );
  };
  if (adm !== true) {
    msg(
      mine +
        '<p class="note" style="margin:10px 0 0">Kollegen einladen und Namen eintragen kann nur der Admin. Admin wird man einmalig auf dem Server (Datei <b>supabase/admin.sql</b>), nicht in der App – damit sich niemand selbst zum Admin machen kann.</p>'
    );
    bindFirma();
    return;
  }
  // Admin: Liste mit Name, Betrieb und Status (braucht supabase/invite.sql; sonst einfache Liste)
  let neu = true,
    { data: L, error } = await sb.rpc('admin_users');
  if (error) {
    neu = false;
    ({ data: L, error } = await sb
      .from('signup_allow')
      .select('email,added_at,full_name,pnr')
      .order('added_at'));
  }
  if (error) {
    msg(mine + '<p class="note warn">Liste konnte nicht geladen werden: ' + esc(errTxt(error)) + '</p>');
    bindFirma();
    return;
  }
  const self = String(me.email || '').toLowerCase(),
    ST = {
      aktiv: 'aktiv ✓',
      eingeladen: 'eingeladen – wartet',
      freigegeben: 'freigegeben, nicht eingeladen',
      gesperrt: '⛔ gesperrt – kein Zugang'
    };
  msg(`${mine}<h3 style="margin:14px 0 6px">Kollegen einladen</h3><p class="note" style="margin-top:0">E-Mail und Namen eintragen, dann <b>Einladen</b>: Der Kollege bekommt eine Mail mit Link. Darüber legt er Passwort und Betrieb fest. Den <b>Namen</b> kann er nicht ändern – er steht so im Monatsbericht. Seine Zeiten und Einträge siehst du nicht.</p>
  <div class="list">${(L || [])
    .map(
      x =>
        `<div class="it" style="grid-template-columns:1fr"><div>${esc(x.full_name || '')}${x.full_name ? '' : '<b class="neg">Name fehlt</b>'}<div class="s">${esc(x.email)}${x.company ? '\n' + esc(x.company) : neu && x.email !== self ? '\nBetrieb: noch nicht angegeben' : ''}${x.pnr ? ' · Nr. ' + esc(x.pnr) : ''}${neu ? '\n' + esc(x.email === self ? 'du · Admin' : ST[x.status] || x.status) : ''}</div><div class="row" style="margin:6px 0 0;gap:14px;justify-content:flex-start"><button type="button" class="x" data-alnm="${esc(x.email)}">Name</button>${x.email === self ? '' : `${neu && !x.blocked && x.status !== 'aktiv' ? ` <button type="button" class="x" data-alinv="${esc(x.email)}">Einladung neu</button>` : ''}${x.blocked ? ` <button type="button" class="x" data-alun="${esc(x.email)}">entsperren</button>` : ` <button type="button" class="x" data-alrm="${esc(x.email)}">sperren</button>`} <button type="button" class="x neg" data-aldel="${esc(x.email)}">löschen</button>`}</div></div>`
    )
    .join('')}</div>
  <div class="row"><input id="alIn" type="email" placeholder="E-Mail des Kollegen" autocomplete="off" style="flex:1 1 180px"><input id="alNm" placeholder="Nachname, Vorname" autocomplete="off" style="flex:1 1 180px"><button type="button" class="btn y" id="alAdd">Einladen</button></div>`);
  bindFirma();
  // Server-Funktion "invite" (einladen/löschen). Gibt { data } oder { fehler: Text } zurück.
  const callFn = async body => {
    // Funktion heißt "invite"; im Dashboard angelegt manchmal "Invite" (Adresse unterscheidet Groß/klein)
    let { data, error: e } = await sb.functions.invoke('invite', { body });
    if (e && (!e.context || !e.context.status || e.context.status === 404))
      ({ data, error: e } = await sb.functions.invoke('Invite', { body }));
    if (!e) return { data };
    let t = errTxt(e);
    try {
      const r = e.context,
        st = r && r.status,
        raw = r && typeof r.text === 'function' ? await r.text() : '';
      let j = {};
      try {
        j = JSON.parse(raw);
      } catch (x) {}
      const m = j.error || j.message || j.msg || raw;
      if (st === 401)
        t =
          'Server lehnt die Anmeldung ab (401). In Supabase bei der Funktion „invite“ „Verify JWT“ ausschalten.';
      else if (m) t = (st ? '(' + st + ') ' : '') + String(m).slice(0, 200);
    } catch (x) {}
    if (/not found|404|Failed to send/i.test(t))
      t = 'Auf dem Server noch nicht eingerichtet (Funktion „invite“).';
    return { fehler: t };
  };
  const invite = async (email, name, btn) => {
    if (btn) btn.disabled = true;
    try {
      const { data, fehler } = await callFn({ email, name });
      if (fehler) {
        toast('Nicht eingeladen: ' + fehler);
        return;
      }
      toast(
        data && data.existing
          ? email + ' hat schon ein Konto – ist freigegeben'
          : 'Einladung an ' + email + ' verschickt'
      );
      alCard();
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  };
  $('#alAdd').onclick = () => {
    const v = ($('#alIn').value || '').trim().toLowerCase(),
      n = ($('#alNm').value || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      toast('Bitte gültige E-Mail');
      return;
    }
    if (n.length < 2) {
      toast('Bitte den Namen eintragen');
      return;
    }
    invite(v, n, $('#alAdd'));
  };
  box.querySelectorAll('[data-alinv]').forEach(b =>
    b.addEventListener('click', () => {
      const x = (L || []).find(z => z.email === b.dataset.alinv) || {};
      if (!x.full_name) {
        toast('Erst den Namen eintragen');
        return;
      }
      invite(x.email, x.full_name, b);
    })
  );
  box.querySelectorAll('[data-alrm]').forEach(b =>
    b.addEventListener('click', async () => {
      if (b.dataset.sure !== '1') {
        b.dataset.sure = '1';
        b.textContent = 'wirklich sperren?';
        setTimeout(() => {
          if (b.isConnected) {
            b.dataset.sure = '';
            b.textContent = 'sperren';
          }
        }, 4000);
        return;
      }
      const x = (L || []).find(z => z.email === b.dataset.alrm) || {};
      // Mit kollegen.sql: sperren = markieren (umkehrbar). Ohne: aus der Freigabeliste nehmen.
      const { error: e } =
        'blocked' in x
          ? await sb.from('signup_allow').update({ blocked: true }).eq('email', x.email)
          : await sb.from('signup_allow').delete().eq('email', b.dataset.alrm);
      toast(e ? 'Nicht gesperrt: ' + errTxt(e) : 'Gesperrt – kein Zugang mehr');
      alCard();
    })
  );
  box.querySelectorAll('[data-alun]').forEach(b =>
    b.addEventListener('click', async () => {
      const { error: e } = await sb
        .from('signup_allow')
        .update({ blocked: false })
        .eq('email', b.dataset.alun);
      toast(e ? 'Nicht entsperrt: ' + errTxt(e) : 'Entsperrt – Zugang wieder frei');
      alCard();
    })
  );
  box.querySelectorAll('[data-aldel]').forEach(b =>
    b.addEventListener('click', () => {
      const x = (L || []).find(z => z.email === b.dataset.aldel) || {};
      openSheet(
        `<h2>Endgültig löschen?</h2><form class="f"><p style="margin:0"><b>${esc(x.full_name || x.email)}</b><br><span class="note">${esc(x.email)}</span></p>
    <div class="warn">Das löscht <b>für immer</b>: das Konto, alle Einträge (Zeiten, Geräte, Berichte), alle Fotos und abgeschlossene Monatsberichte. Das lässt sich nicht rückgängig machen.<br><br>Soll der Kollege nur nicht mehr rein, nimm lieber <b>sperren</b> – das kannst du wieder aufheben.</div>
    <div class="row"><button class="btn neg" id="alDelGo">Endgültig löschen</button><button type="button" class="btn ghost" data-close>Abbrechen</button></div></form>`,
        async () => {
          const { fehler } = await callFn({ action: 'delete', email: x.email });
          toast(fehler ? 'Nicht gelöscht: ' + fehler : (x.full_name || x.email) + ' wurde gelöscht');
          alCard();
        }
      );
    })
  );
  box.querySelectorAll('[data-alnm]').forEach(b =>
    b.addEventListener('click', () => {
      const x = (L || []).find(z => z.email === b.dataset.alnm) || {};
      openSheet(
        `<h2>Name für den Monatsbericht</h2><form class="f"><p class="note" style="margin:0">${esc(x.email || '')}</p><label>Name<input name="n" value="${esc(x.full_name || '')}" placeholder="Nachname, Vorname" required minlength="2" maxlength="80"></label><label>Personal-Nr. (freiwillig)<input name="p" value="${esc(x.pnr || '')}" maxlength="30"></label>
    <p class="note" style="margin:0">Schon abgeschlossene Monatsberichte behalten den Namen, der beim Abschluss galt.</p><div class="row"><button class="btn y">Speichern</button><button type="button" class="btn ghost" data-close>Abbrechen</button></div></form>`,
        d => {
          sb.from('signup_allow')
            .update({ full_name: (d.n || '').trim(), pnr: (d.p || '').trim() || null })
            .eq('email', x.email)
            .then(({ error: e }) => {
              toast(e ? 'Nicht gespeichert: ' + errTxt(e) : 'Name gespeichert');
              alCard();
            });
        }
      );
    })
  );
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-pushon]')) pushOn().catch(x => toast('Push nicht eingeschaltet: ' + errTxt(x)));
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t || !cloudOn) return;
  if (t.id === 'acSync') {
    if (!online()) {
      toast('Gerade offline');
      return;
    }
    await sync();
    toast('Abgeglichen');
  } else if (t.id === 'acOut') logout();
  else if (t.id === 'acPw') authShow('newpw');
  else if (t.id === 'acDel' && meVia === 'passkey')
    toast('Zum Löschen bitte einmal mit Passwort und Code anmelden');
  else if (t.id === 'acDel')
    openSheet(
      `<h2>Konto löschen?</h2><form class="f"><p>Dein Konto und <b>alle</b> Einträge auf dem Server werden endgültig gelöscht. Speicher vorher eine Sicherung, wenn du die Daten behalten willst.</p><label>Zum Bestätigen LÖSCHEN eintippen<input name="ok" autocomplete="off"></label>${btns('Konto endgültig löschen')}</form>`,
      d => {
        if (d.ok.trim().toUpperCase() !== 'LÖSCHEN') {
          toast('Bitte LÖSCHEN eintippen');
          return false;
        }
        sb.rpc('delete_my_account').then(({ error }) => {
          if (error) {
            toast('Nicht gelöscht: ' + errTxt(error));
            return;
          }
          outbox = {};
          saveOb();
          logout(true);
          toast('Konto gelöscht');
        });
      }
    );
  else if (t.id === 'puOn') pushOn().catch(x => toast('Push nicht eingeschaltet: ' + errTxt(x)));
  else if (t.id === 'puEdit') pushForm();
  else if (t.id === 'puTest') {
    t.disabled = true;
    try {
      const { data, error } = await sb.functions.invoke('push', { body: { test: true } });
      if (error) throw error;
      toast(data && data.sent ? 'Test-Mitteilung verschickt' : 'Kein Gerät für Push eingetragen');
    } catch (x) {
      toast('Test fehlgeschlagen: ' + errTxt(x));
    } finally {
      t.disabled = false;
    }
  }
});
// ======================================================================
// 36-push.js
// Push-Mitteilungen vor Beginn, Pause und Feierabend.
// ======================================================================

// --- Push-Mitteilungen ---
const PUSH_B = {
  start: 'In 5 Minuten geht’s los: Abfahrtskontrolle machen und Betriebsstunden eintragen.',
  pause: 'In 5 Minuten ist Pause.',
  end: 'In 5 Minuten ist Feierabend: Maschine absenken und aus, Kabine abschließen, Schlüssel & Wochenbericht in den Container.'
};
const PUSH_END3 = 'In 5 Minuten ist Feierabend: runterfahren, Endkontrolle, Schicht beenden.';
const PUSH_OLD = {
  start: 'Abfahrtskontrolle machen und Betriebsstunden eintragen.',
  pause: 'Zeit für deine Pause.',
  end: 'Runterfahren, Endkontrolle machen und Schicht beenden.'
};
const pushT = () => {
  const c = zc();
  return {
    start: addMin(c.sb || '07:45', -5),
    pause: addMin(c.ps || '12:30', -5),
    end: addMin(c.se || '17:15', -5),
    free: '20:00',
    frost: addMin(c.se || '17:15', -15)
  };
};
const PUSH_DEF = [
  { id: 'start', on: true, title: 'Arbeitsbeginn', body: PUSH_B.start },
  { id: 'pause', on: true, title: 'Pause', body: PUSH_B.pause },
  { id: 'end', on: true, title: 'Feierabend', body: PUSH_B.end },
  {
    id: 'free',
    on: true,
    title: 'Freier Tag morgen',
    body: 'Abends vorher, wenn du laut Dienstplan frei hast, Urlaub beginnt oder Feiertag ist.'
  },
  {
    id: 'frost',
    on: true,
    title: 'Frostwarnung',
    body: 'Nur wenn heute Nacht Frost angesagt ist: Schläuche und Staubbindemaschine entleeren.'
  }
];
// Samstag hat eigenes Arbeitsende: Feierabend-Push Mo–Fr aus „end“, samstags aus „end-sa“ (unsichtbar, folgt „end“)
function pushSa(items, c = zc()) {
  const L = items.filter(x => x.id !== 'end-sa'),
    e = L.find(x => x.id === 'end');
  if (!e || !c.sse || !(e.days || []).includes(6) || c.sse === c.se) return L;
  const d5 = e.days.filter(x => x !== 6);
  return L.map(x => (x === e ? { ...e, days: d5 } : x)).concat({
    ...e,
    id: 'end-sa',
    t: addMin(c.sse, -5),
    days: [6]
  });
}
const pushCfg = () => {
  const s = S.get('push'),
    T = pushT();
  return PUSH_DEF.map(x => ({
    ...x,
    t: T[x.id],
    days: zc().days,
    ...(((s && s.items) || []).find(y => y.id === x.id) || {})
  }));
};
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function pushSub() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg && (await reg.pushManager.getSubscription());
  } catch (e) {
    return null;
  }
}
async function pushUI() {
  const el = $('#pushCard');
  if (!el) return;
  if (!cloudOn || !me) {
    el.innerHTML = `<p class="note">${cloudOn ? 'Push gibt es nach der Anmeldung.' : 'Push kommt, sobald die Konten eingerichtet sind.'}</p>`;
    return;
  }
  if (!pushOk()) {
    el.innerHTML =
      '<p class="note">Push geht nur in der App vom Home-Bildschirm (iPhone: iOS 16.4 oder neuer). Öffne die Seite in Safari → Teilen → „Zum Home-Bildschirm“.</p>';
    return;
  }
  const sub = await pushSub(),
    on = sub && Notification.permission === 'granted' && lsg(LS + '-pst') !== 'err',
    P = pushCfg(),
    sa = ((S.get('push') || {}).items || []).find(x => x.id === 'end-sa' && x.on),
    WDN = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  el.innerHTML = `${pushErr ? `<div class="warn">⚠ Handy konnte nicht beim Server angemeldet werden: ${esc(pushErr)}</div>` : ''}<p class="note">${on ? 'Push ist an auf diesem Handy ✓ An Urlaubs-, Krank- und Gleittagen sowie Feiertagen in NRW kommt nichts.' : 'Mitteilungen aufs Handy zu festen Zeiten, auch wenn die App zu ist.'}</p>
  <div class="list">${P.map(p => `<div class="it"><div><b>${esc(p.title)}</b><div class="s">${esc(p.body)}</div></div><div class="v">${p.on ? esc(p.t) : 'aus'}<div class="s">${p.id === 'free' ? 'vor freien Tagen' : p.id === 'frost' ? (S.get('push') && S.get('push').lat != null ? 'nur bei Frost' : 'Ort fehlt') : p.days.map(d => WDN[d]).join(' ') + (p.id === 'end' && sa ? ' · Sa ' + esc(sa.t) : '')}</div></div></div>`).join('')}</div>
  <div class="row">${on ? '<button class="btn ghost" id="puTest">Test-Mitteilung</button>' : '<button class="btn y" id="puOn">Push einschalten</button>'}<button class="btn ghost" id="puEdit">Zeiten ändern</button></div>`;
}
async function pushOn() {
  if (!CL.vapid) throw new Error('Push ist auf dem Server noch nicht eingerichtet.');
  const p = await Notification.requestPermission();
  if (p !== 'granted') {
    toast('Nicht erlaubt – iPhone-Einstellungen › Mitteilungen › Schichtwerk');
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(CL.vapid) });
  await saveSub(s);
  if (!S.get('push')) put({ id: 'push', kind: 'pcfg', v: 4, items: pushSa(pushCfg()), ts: Date.now() }, true);
  lss(LS + '-pst', 'ok');
  await flush();
  toast('Push ist an');
  pushUI();
  render();
}
async function saveSub(s) {
  const j = s.toJSON();
  const { error } = await sb.from('push_subs').upsert({
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    ua: navigator.userAgent.slice(0, 200),
    user_id: me.id
  });
  if (error) throw error;
}
let pushChk = 0,
  pushErr = '';
async function pushRefresh(force) {
  if (!online() || !pushOk() || !CL.vapid) return;
  if (!force && Date.now() - pushChk < 36e5) return;
  pushChk = Date.now();
  let st = 'off';
  pushErr = '';
  try {
    if (Notification.permission === 'granted') {
      let s = await pushSub();
      if (!s) {
        try {
          const reg = await navigator.serviceWorker.ready;
          s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(CL.vapid) });
        } catch (e) {}
      }
      if (s) {
        const { data, error } = await sb
          .from('push_subs')
          .select('endpoint')
          .eq('endpoint', s.endpoint)
          .maybeSingle();
        if (error) throw error;
        if (!data) await saveSub(s);
        st = 'ok';
      }
    }
  } catch (x) {
    st = 'err';
    pushErr = errTxt(x);
  }
  const was = lsg(LS + '-pst');
  lss(LS + '-pst', st);
  pushUI();
  if (was !== st) render();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && me) pushRefresh();
});
function pushForm() {
  const P = pushCfg();
  openSheet(
    `<h2>Push-Zeiten</h2><form class="f"><p class="note">Kommen an deinen Arbeitstagen (${esc(
      zc()
        .days.map(d => ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d])
        .join(', ')
    )} – änderbar unter „Meine Zeit“). Nicht an Urlaub, Krank, Gleittag und Feiertagen.</p>
  ${P.map((p, i) => `<div class="card" style="margin:0"><label class="cb" style="margin-top:0"><input type="checkbox" name="on${i}"${p.on ? ' checked' : ''}> <b>${esc(p.title)}</b></label>${timeIn('t' + i, 'Uhrzeit', p.t)}${p.id === 'free' ? '<p class="note" style="margin:0">Text kommt automatisch: freier Tag, Urlaubsbeginn oder Feiertag.</p>' : p.id === 'frost' ? `<p class="note" style="margin:0">Kommt nur, wenn für die Nacht 1 °C oder kälter angesagt ist (Wetterdienst Open-Meteo). Dafür braucht die App den Ort deiner Arbeit – auf ca. 1 km gerundet, nur in deinem Konto.</p><input type="hidden" name="lat" value="${esc(S.get('push') && S.get('push').lat != null ? S.get('push').lat : '')}"><input type="hidden" name="lon" value="${esc(S.get('push') && S.get('push').lon != null ? S.get('push').lon : '')}"><button type="button" class="btn ghost" id="frLoc">${S.get('push') && S.get('push').lat != null ? '📍 Ort gespeichert – neu übernehmen' : '📍 Jetzigen Standort als Arbeitsort übernehmen'}</button>` : `<label>Text<input name="b${i}" value="${esc(p.body)}" maxlength="120"></label>`}</div>`).join('')}
  ${btns('Speichern')}</form>`,
    d => {
      const la = num(d.lat),
        lo = num(d.lon);
      put({
        ...(S.get('push') || {}),
        id: 'push',
        kind: 'pcfg',
        v: 4,
        lat: la != null ? la : null,
        lon: lo != null ? lo : null,
        ts: Date.now(),
        items: pushSa(
          P.map((p, i) => ({
            id: p.id,
            title: p.title,
            on: !!d['on' + i],
            t: d['t' + i] || p.t,
            body: (d['b' + i] || p.body).trim(),
            days: zc().days
          }))
        )
      });
      toast('Push-Zeiten gespeichert');
      pushUI();
    }
  );
  const fl = $('#frLoc');
  if (fl)
    fl.onclick = () => {
      if (!navigator.geolocation) {
        toast('Standort wird nicht unterstützt');
        return;
      }
      fl.textContent = 'Standort wird ermittelt …';
      navigator.geolocation.getCurrentPosition(
        p => {
          const f = sheet.querySelector('form');
          f.lat.value = (Math.round(p.coords.latitude * 100) / 100).toFixed(2);
          f.lon.value = (Math.round(p.coords.longitude * 100) / 100).toFixed(2);
          fl.textContent = '📍 Ort übernommen – bitte speichern';
        },
        () => {
          fl.textContent = '📍 Standort nicht erlaubt – iPhone-Einstellungen › Datenschutz › Ortungsdienste';
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 6e5 }
      );
    };
}
// ======================================================================
// 37-start.js
// Start der App: Anmeldung prüfen, Daten laden, automatische Schicht.
// ======================================================================

// --- Start ---
async function cloudInit() {
  if (!cloudOn) {
    acctUI();
    autoRun();
    maybeSetup();
    return;
  }
  const hash = location.hash,
    recovery = /type=(recovery|invite)/.test(hash),
    invite = /type=invite/.test(hash),
    confirmed = /type=(signup|email)/.test(hash),
    bad = /error_description=([^&]+)/.exec(hash);
  sb = supabase.createClient(CL.url, CL.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: LS + '-auth' }
  });
  if (bad) {
    history.replaceState(null, '', location.pathname);
    authShow(
      'login',
      decodeURIComponent(bad[1].replace(/\+/g, ' ')).includes('expired')
        ? 'Der Link ist abgelaufen. Bitte neu anfordern.'
        : 'Der Link war ungültig.'
    );
    return;
  }
  if (recovery || confirmed) {
    await new Promise(r => setTimeout(r, 300));
    history.replaceState(null, '', location.pathname);
  }
  if (recovery) {
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      afterMfa = () => authShow('newpw');
      authShow('mfa');
    } else
      authShow(
        'newpw',
        invite ? 'Willkommen bei Schichtwerk! Richte jetzt dein Konto ein.' : '',
        invite ? { firma: true } : {}
      );
    return;
  }
  if (confirmed) {
    authShow('confirmed');
    return;
  }
  await gate();
}
window.addEventListener('online', () => {
  if (cloudOn && me && me.offline) gate();
  else if (online()) sync();
});
window.addEventListener('offline', syncInfo);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && online()) sync();
});
setInterval(() => {
  if (!document.hidden && online()) sync();
  if (!cloudOn || me) autoRun();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!cloudOn || me)) {
    autoRun();
    maybeFree();
  }
});
cloudInit();
// ======================================================================
// 38-offline.js
// Offline-Betrieb: Service Worker registrieren, Versionsanzeige.
// ======================================================================

// ----- Offline & Speicher -----
if (!cloudOn) $('#sync').textContent = 'Gespeichert auf diesem Handy · funktioniert auch ohne Netz';
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadCtl = !!navigator.serviceWorker.controller;
  let pend = false;
  const reload = () => {
    if (!ov.hidden || !$('#drawer').hidden) {
      pend = true;
      return;
    }
    location.reload();
  };
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then(reg => {
      const chk = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') chk();
      });
      setInterval(chk, 30 * 60000);
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadCtl) reload();
  });
  setInterval(() => {
    if (pend && ov.hidden && $('#drawer').hidden) location.reload();
  }, 2000);
  caches
    .keys()
    .then(k => {
      const v = k.find(x => x.startsWith('bagger-logbuch-'));
      if (v) $('#drVer').textContent = 'Version ' + v.slice(15);
    })
    .catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
}
// ======================================================================
// 99-nachlauf.js
// Kleine Formular-Helfer, die außerhalb des Blocks laufen.
// ======================================================================

document.addEventListener('change', e => {
  if (e.target && e.target.name === 'ang') {
    const v = document.getElementById('angVb');
    if (v) v.hidden = !e.target.checked;
  }
});
document.addEventListener('change', e => {
  if (e.target && e.target.name === 'typ' && e.target.tagName === 'SELECT') {
    const a = document.getElementById('mAntr');
    if (a) a.hidden = e.target.value !== 'LKW';
  }
});
