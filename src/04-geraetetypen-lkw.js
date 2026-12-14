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
