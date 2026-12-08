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
