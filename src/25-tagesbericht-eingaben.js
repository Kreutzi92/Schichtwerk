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
