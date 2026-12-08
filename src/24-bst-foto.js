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
      if (D.bst == null) saveDay({ ...D, bst: b, drv: D.drv ?? drv });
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
