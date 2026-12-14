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
