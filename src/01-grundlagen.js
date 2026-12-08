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
