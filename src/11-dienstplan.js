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
