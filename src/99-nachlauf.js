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
