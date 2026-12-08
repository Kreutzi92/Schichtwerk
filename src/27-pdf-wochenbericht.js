// ======================================================================
// 27-pdf-wochenbericht.js
// Wochenbericht als PDF im Layout des Bogens; Datei teilen/speichern (offerFile);
// Zahl am App-Symbol (setBadge).
// ======================================================================

const PDFLIB = 'jspdf.umd.min.js';
// ----- Wochenbericht als PDF im Layout des Bogens -----
let jsp = null;
function loadPdf() {
  return (
    jsp ||
    (jsp = new Promise((res, rej) => {
      if (window.jspdf) return res(window.jspdf.jsPDF);
      const s = document.createElement('script');
      s.src = PDFLIB;
      s.onload = () => (window.jspdf ? res(window.jspdf.jsPDF) : rej());
      s.onerror = () => {
        jsp = null;
        rej();
      };
      document.head.append(s);
    }))
  );
}
async function offerFile(name, blob, type) {
  if (window.claude) {
    const dl = await claude.use('downloads').catch(() => null);
    if (dl) {
      try {
        await dl.save({ filename: name, data: blob });
        toast('PDF gespeichert');
      } catch (e) {
        if (!e || e.code !== 'declined') toast('Speichern ging nicht (' + ((e && e.code) || 'Fehler') + ')');
      }
      return;
    }
  }
  if (typeof saveFile === 'function') {
    await saveFile(name, blob, type);
    return;
  }
  toast('Speichern ist hier nicht möglich');
}
async function weekPdf(send) {
  const cm = curM();
  if (!cm) {
    toast('Zuerst ein Gerät anlegen');
    return;
  }
  const btn = $(send ? '#wSend' : '#wPdf'),
    lbl = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'PDF wird erstellt …';
  let J;
  try {
    J = await loadPdf();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = lbl;
    toast('PDF-Baustein lädt nicht – bitte mit Internet erneut versuchen');
    return;
  }
  try {
    const doc = new J({ orientation: 'landscape', unit: 'mm', format: 'a4' }),
      MAG = [140, 29, 107],
      X = 10,
      W = 277,
      LW = 78,
      CW = (W - LW) / 6,
      RH = 5.1;
    let y = 10;
    const ds = [0, 1, 2, 3, 4, 5].map(i => addD(wk0, i)),
      Ds = ds.map(d => day(d, cm.id)),
      Fs = ds.map(d => fuelsOn(d, cm.id)),
      K = kw(wk0),
      yr = pdate(addD(wk0, 3)).getFullYear();
    const fx = v => (v == null || v === '' ? '' : f1(v)),
      fj = (i, k) =>
        Fs[i]
          .map(e => (e[k] != null ? f1(e[k]) : ''))
          .filter(Boolean)
          .join(' / ');
    doc.setLineWidth(0.2);
    doc.setDrawColor(40);
    const txt = (t, x, yy, o) => doc.text(String(t), x, yy, o || {});
    const bar = (t, left) => {
      doc.setFillColor(...MAG);
      doc.rect(X, y, W, RH, 'FD');
      doc.setTextColor(255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(left ? 10 : 8.5);
      left ? txt(t, X + 1.5, y + RH - 1.4) : txt(t, X + W / 2, y + RH - 1.4, { align: 'center' });
      doc.setTextColor(0);
      y += RH;
    };
    const check = (cx, cy) => {
      doc.setLineWidth(0.55);
      doc.lines(
        [
          [1.1, 1.3],
          [2.5, -3]
        ],
        cx - 1.7,
        cy + 0.1
      );
      doc.setLineWidth(0.2);
    };
    const row = (label, vals, bold) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.rect(X, y, LW, RH);
      txt(label, X + 1.5, y + RH - 1.4);
      for (let i = 0; i < 6; i++) {
        const cx = X + LW + i * CW;
        doc.rect(cx, y, CW, RH);
        const v = vals[i];
        if (v === true) check(cx + CW / 2, y + RH / 2);
        else if (v != null && v !== '' && v !== false) {
          doc.setFont('helvetica', bold ? 'bold' : 'normal');
          doc.setFontSize(9);
          txt(v, cx + CW / 2, y + RH - 1.35, { align: 'center', maxWidth: CW - 2 });
        }
      }
      y += RH;
    };
    bar(`Wochenbericht ${cm.typ || 'Bagger'} ${cm.model || cm.name}`, true);
    doc.rect(X, y, LW, RH);
    doc.rect(X + LW, y, CW, RH);
    doc.rect(X + LW + CW, y, W - LW - CW, RH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    txt('Typenbezeichnung:', X + 1.5, y + RH - 1.4);
    doc.setFont('helvetica', 'normal');
    txt(cm.model || cm.name, X + LW + 1.5, y + RH - 1.4);
    doc.setTextColor(200, 30, 30);
    doc.setFontSize(7.5);
    txt(
      'Schäden sind unmittelbar nach Bekanntwerden zu dokumentieren und der Betriebs- und Fuhrparkleitung zu melden!',
      X + LW + CW + (W - LW - CW) / 2,
      y + RH - 1.5,
      { align: 'center' }
    );
    doc.setTextColor(0);
    y += RH;
    doc.setTextColor(...MAG);
    row(
      'KW ' + K,
      WD.map(d => d + ':'),
      true
    );
    doc.setTextColor(0);
    row(
      'Datum',
      ds.map(d => pdate(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }))
    );
    row(
      'Geräteführer*in',
      Ds.map(D => D.drv || '')
    );
    row(
      isKm(cm) ? 'Kilometerstand bei Arbeitsbeginn' : 'Betriebsstunden bei Arbeitsbeginn',
      Ds.map(D => fx(D.bst))
    );
    bar('tägliche Abfahrtskontrolle / Endreinigung:');
    CHK(cm).forEach(([k, l]) =>
      row(
        l + ':',
        Ds.map(D => !!D.chk[k])
      )
    );
    bar('wöchentliche Reinigungsarbeiten:');
    wkItems(cm).forEach(([k, l]) =>
      row(
        l + ':',
        Ds.map(D => !!D.wk[k])
      )
    );
    bar('Kraftstoffe:');
    row(
      'Betriebsstundenstand bei Betankung:',
      ds.map((d, i) => fj(i, 'bst'))
    );
    row(
      'HVO 100:',
      ds.map((d, i) => fj(i, 'liter'))
    );
    row(
      'AdBlue:',
      ds.map((d, i) => fj(i, 'adblue'))
    );
    bar('sonstige Betriebsstoffe:');
    row(
      'Motorenöl:',
      Ds.map(D => fx(D.motoroel))
    );
    row(
      'Hydrauliköl:',
      Ds.map(D => fx(D.hydoel))
    );
    bar('vermerkte Schäden / Wartungsarbeiten durch Instandsetzer / Fachfirma');
    const boxTop = y,
      boxH = 199 - y;
    doc.rect(X, boxTop, W, boxH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let ty = boxTop + 4.5;
    Ds.forEach((D, i) => {
      if (!D.note) return;
      const head = `${WD[i].slice(0, 2)}, ${pdate(ds[i]).toLocaleDateString('de-DE')}: `,
        tail = D.dmgFlag ? (D.rep ? ' [Schaden – gemeldet]' : ' [Schaden – NOCH NICHT gemeldet]') : '';
      const lines = doc.splitTextToSize(head + D.note.replace(/\s*\n\s*/g, '; ') + tail, W - 4);
      for (const l of lines) {
        if (ty > boxTop + boxH - 1.5) break;
        txt(l, X + 2, ty);
        ty += 4.2;
      }
    });
    doc.setFontSize(7);
    doc.setTextColor(120);
    txt(
      `Persönliches Gedächtnisprotokoll · erstellt am ${new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`,
      X,
      205
    );
    txt(`${cm.name} · KW ${K} / ${yr}`, X + W, 205, { align: 'right' });
    const name = `Wochenbericht_${(cm.model || cm.name).replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, '-')}_KW${K}_${yr}.pdf`;
    if (send)
      await sendReport({
        kind: 'week',
        period: `${yr}-KW${K}-${cm.id}`,
        label: `Wochenbericht ${cm.model || cm.name}${cm.model && cm.name && cm.name !== cm.model ? ` (${cm.name})` : ''} · KW ${K} / ${yr}`,
        name,
        blob: doc.output('blob')
      });
    else await offerFile(name, doc.output('blob'), 'application/pdf');
  } catch (e) {
    toast('PDF-Fehler: ' + ((e && e.message) || e));
  } finally {
    btn.disabled = false;
    btn.textContent = lbl;
  }
}
$('#wPdf').addEventListener('click', () => weekPdf());
$('#wSend').addEventListener('click', () => weekPdf(true));
const APPURL = location.origin + location.pathname;
// ----- Zahl am App-Symbol (nur installierte App, nur mit Erlaubnis) -----
const badgeOk = () => !window.claude && 'setAppBadge' in navigator && 'Notification' in window;
function setBadge(n) {
  try {
    if (!badgeOk() || Notification.permission !== 'granted') return;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  } catch (e) {}
}
