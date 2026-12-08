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
