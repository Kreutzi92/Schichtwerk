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
