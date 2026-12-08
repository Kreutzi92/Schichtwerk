// ======================================================================
// 23-monatsbericht.js
// Monatsbericht für den Vorgesetzten: Daten (mnData), PDF (monthPdf), Abschluss (mnView).
// Nach dem Abschluss ist der Monat gesperrt (Server: supabase/monthly.sql).
// ======================================================================

// ----- Monatsbericht (für den Vorgesetzten; nach Abschluss unveränderbar) -----
const mnDefault = () => {
  const n = new Date();
  return n.getDate() <= 7
    ? (() => {
        const d = new Date(n.getFullYear(), n.getMonth() - 1, 1);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      })()
    : `${n.getFullYear()}-${pad(n.getMonth() + 1)}`;
};
function mnData(ym) {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    zs = zStart(c),
    [y, m] = ym.split('-').map(Number),
    first = ym + '-01',
    n = new Date(y, m, 0).getDate(),
    last = addD(first, n - 1);
  const rows = [];
  let ts = 0,
    ti = 0,
    tdf = 0,
    np = 0,
    nh = 0,
    nu = 0,
    nb = 0;
  for (let i = 0; i < n; i++) {
    const d = addD(first, i);
    if (d > td) break;
    const r = dayRow(d, c, I),
      pre = !kIn(d, zs, I);
    if (!r.soll && !r.ist && !r.a && !r.h && !sollD(d, c)) continue;
    const sh = all('shift')
        .filter(e => e.date === d)
        .sort((p, q) => p.start.localeCompare(q.start)),
      ang = angDay(d, c, I),
      ms = [...new Set(sh.map(e => mOf(e)).filter(Boolean))].map(mName);
    const pl = planOn(d),
      ein = pl && pl.ein ? EINS[pl.ein] || pl.ein : '';
    const info = [
      r.h || '',
      r.a ? r.a.typ + (r.a.half ? ' ½' : '') : '',
      ang > 0 ? 'angeordnet +' + hm(ang) : '',
      ms.join(', ') || ein
    ]
      .filter(Boolean)
      .join(' · ');
    if (!pre) {
      ts += r.soll;
      ti += r.ist + r.cr;
      tdf += r.diff;
    }
    const src = sh.length ? (sh.some(e => e.unb) ? 'unb' : sh.every(e => e.auto) ? 'plan' : 'hand') : '';
    if (src === 'plan') np++;
    else if (src === 'hand') nh++;
    else if (src === 'unb') nu++;
    const okL = sh.reduce((x, e) => {
      if (!e.okAt) return x;
      const o = dstr(new Date(e.okAt));
      return o > addD(d, 1) && (!x || o > x) ? o : x;
    }, '');
    if (okL) nb++;
    rows.push({
      d,
      von: sh.length ? sh[0].start : '',
      bis: sh.length ? sh[sh.length - 1].end : '',
      p: sh.reduce((x, e) => x + (+e.pause || 0), 0),
      ist: r.ist + r.cr,
      soll: r.soll,
      df: pre ? null : r.diff,
      info,
      src,
      okL
    });
  }
  const u = urlaub(c),
    A = angSum(first, last, c, I);
  return {
    ym,
    rows,
    ts,
    ti,
    tdf,
    ang: { h: A.h, n: A.n },
    sal: saldo(c, I, last),
    u: { t: u.t, pl: u.pl, rest: u.rest },
    src: { plan: np, hand: nh, unb: nu, ok: nb },
    done: last < td,
    cfg: { sb: c.sb, se: c.se, sp: c.sp, wh: c.wh }
  };
}
const ymName = ym => pdate(ym + '-01').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const prfNr = h =>
  String(h || '')
    .slice(0, 12)
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, '$1-');
async function monthPdf(rep, send) {
  let J;
  try {
    J = await loadPdf();
  } catch (e) {
    toast('PDF-Baustein lädt nicht – bitte mit Internet erneut versuchen');
    return;
  }
  const D = rep.data,
    o = D.opts || {},
    cf = D.cfg || {},
    doc = new J({ unit: 'mm', format: 'a4' }),
    X = 14,
    W = 182,
    G = [31, 74, 53],
    P = s => String(s).replace(/−/g, '-');
  let y = 16;
  const late = {};
  for (const e of rep.raw || []) {
    const d = e.data && e.data.date;
    if (!d || !e.updated_at || e.data.kind !== 'shift' || e.data.auto) continue;
    const u = new Date(e.updated_at),
      ud = `${u.getFullYear()}-${pad(u.getMonth() + 1)}-${pad(u.getDate())}`;
    if (ud > addD(d, 1) && (!late[d] || ud > late[d])) late[d] = ud;
  }
  if (rep.preview) {
    doc.setTextColor(235);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(90);
    doc.text('VORSCHAU', 105, 175, { angle: 35, align: 'center' });
    doc.setTextColor(0);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...G);
  doc.text('Monatsbericht ' + ymName(rep.ym), X, y);
  doc.setTextColor(0);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(
    P(`${rep.full_name || 'Name nicht hinterlegt'}${rep.pnr ? '  ·  Personal-Nr. ' + rep.pnr : ''}`),
    X,
    y
  );
  y += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  doc.text(P(`Arbeitszeit ${cf.sb}–${cf.se} inkl. ${cf.sp} min Pause · ${f1(cf.wh || 0)} h/Woche`), X, y);
  y += 4.5;
  if (rep.preview) {
    doc.setTextColor(190, 40, 30);
    doc.setFont('helvetica', 'bold');
    doc.text('VORSCHAU – Monat nicht abgeschlossen, Angaben können sich noch ändern.', X, y);
  } else {
    doc.setTextColor(...G);
    doc.setFont('helvetica', 'bold');
    const t = new Date(rep.closed_at);
    doc.text(
      P(
        `Abgeschlossen am ${t.toLocaleDateString('de-DE')} um ${t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr (Serverzeit) · Prüfnummer ${prfNr(rep.hash)}`
      ),
      X,
      y
    );
  }
  doc.setTextColor(0);
  doc.setFont('helvetica', 'normal');
  y += 6;
  const cols = [
      ['Tag', 22],
      ['Kommen', 15],
      ['Gehen', 14],
      ['Pause', 14],
      ['Ist', 14],
      ['Soll', 14],
      ['+/-', 14],
      ['Bemerkung', 75]
    ],
    RH = 5.6;
  const head = () => {
    doc.setFillColor(...G);
    doc.rect(X, y, W, RH, 'F');
    doc.setTextColor(255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    let cx = X;
    for (const [t, w] of cols) {
      doc.text(t, cx + 1.5, y + RH - 1.6);
      cx += w;
    }
    doc.setTextColor(0);
    y += RH;
  };
  head();
  doc.setFont('helvetica', 'normal');
  const fit = (t, w) => {
    t = String(t);
    if (doc.getTextWidth(t) <= w) return t;
    while (t.length > 1 && doc.getTextWidth(t + '…') > w) t = t.slice(0, -1);
    return t + '…';
  };
  (D.rows || []).forEach((r, i) => {
    if (y > 270) {
      doc.addPage();
      y = 16;
      head();
      doc.setFont('helvetica', 'normal');
    }
    const we = [0, 6].includes(pdate(r.d).getDay());
    if (i % 2 || we) {
      doc.setFillColor(we ? 236 : 245, we ? 241 : 247, we ? 238 : 246);
      doc.rect(X, y, W, RH, 'F');
    }
    const dm = x => pdate(x).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
      info = [
        r.src === 'unb'
          ? 'NICHT BESTÄTIGT'
          : late[r.d]
            ? 'nachgetragen ' + dm(late[r.d])
            : r.src === 'hand'
              ? 'von Hand'
              : r.okL
                ? 'bestätigt ' + dm(r.okL)
                : '',
        r.info
      ]
        .filter(Boolean)
        .join(' · ');
    const v = [
      pdate(r.d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }),
      r.von,
      r.bis,
      r.p ? r.p + ' min' : '',
      r.ist ? hm(r.ist) : '',
      r.soll ? hm(r.soll) : '',
      r.df == null ? '' : fh(r.df),
      info
    ];
    doc.setFontSize(8.5);
    let cx = X;
    v.forEach((t, k) => {
      if (k === 6 && r.df != null)
        doc.setTextColor(r.df < -0.004 ? 190 : 30, r.df < -0.004 ? 40 : 120, r.df < -0.004 ? 30 : 60);
      if (k === 7 && r.src === 'unb') doc.setTextColor(190, 40, 30);
      else if (k === 7 && (late[r.d] || r.src === 'hand' || r.okL)) doc.setTextColor(170, 90, 0);
      doc.text(fit(P(t), cols[k][1] - 2.5), cx + 1.5, y + RH - 1.6);
      doc.setTextColor(0);
      cx += cols[k][1];
    });
    y += RH;
  });
  doc.setDrawColor(...G);
  doc.setLineWidth(0.4);
  doc.line(X, y, X + W, y);
  y += 8;
  if (y > 230) {
    doc.addPage();
    y = 20;
  }
  const S2 = [
    ['Soll', hm(D.ts) + ' h'],
    ['Ist (inkl. Urlaub/Krank)', hm(D.ti) + ' h'],
    ['Monatssaldo', fh(D.tdf) + ' h']
  ];
  if (D.ang && D.ang.h)
    S2.push([
      'davon angeordnete Mehrarbeit',
      hm(D.ang.h) + ' h an ' + D.ang.n + ' Tag' + (D.ang.n > 1 ? 'en' : '')
    ]);
  if (D.src && (D.src.plan || D.src.hand)) {
    const T = n => n + ' Tag' + (n === 1 ? '' : 'e');
    S2.push(['Schichten', `${T(D.src.plan)} laut Dienstplan · ${T(D.src.hand)} von Hand`]);
    if (D.src.ok) S2.push(['davon später bestätigt', T(D.src.ok) + ' (App war zu)']);
    if (D.src.unb) S2.push(['NICHT BESTÄTIGT', T(D.src.unb)]);
  }
  if (o.gz)
    S2.push([
      rep.preview ? 'Gleitzeitkonto gesamt (heute)' : 'Gleitzeitkonto zum Monatsende',
      fh(D.sal) + ' h'
    ]);
  if (o.ul)
    S2.push([
      'Urlaub ' + rep.ym.slice(0, 4),
      `${f1(D.u.t)} genommen · ${f1(D.u.pl)} geplant · ${f1(D.u.rest)} Rest`
    ]);
  doc.setFontSize(10);
  S2.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.text(P(k), X, y);
    doc.setFont('helvetica', 'bold');
    doc.text(P(v), X + 70, y);
    y += 6;
  });
  y += 14;
  doc.setLineWidth(0.2);
  doc.setDrawColor(60);
  doc.line(X, y, X + 75, y);
  doc.line(X + W - 75, y, X + W, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Datum, Unterschrift Mitarbeiter/in', X, y + 4);
  doc.text('Datum, Unterschrift Vorgesetzte/r', X + W - 75, y + 4);
  doc.setFontSize(7.2);
  doc.setTextColor(120);
  doc.text(
    P(
      rep.preview
        ? 'Vorschau aus Schichtwerk. Erst der abgeschlossene Bericht ist gültig. Maßgeblich ist die betriebliche Zeiterfassung.'
        : 'Mit Schichtwerk erfasst. Name vom Admin hinterlegt, nicht änderbar. Nach Abschluss sind die Tage gesperrt. Maßgeblich ist die betriebliche Zeiterfassung.'
    ),
    X,
    286
  );
  if (!rep.preview)
    doc.text(
      'Ohne Vermerk = laut Dienstplan. "bestätigt" = App war zu, Tag später bestätigt. "von Hand" = selbst geändert, "nachgetragen" = über 1 Tag später.',
      X,
      289.5
    );
  const fname = `Monatsbericht_${rep.ym}${rep.full_name ? '_' + rep.full_name.replace(/[^\wÄÖÜäöüß-]+/g, '_') : ''}${rep.preview ? '_VORSCHAU' : ''}.pdf`;
  if (send && !rep.preview)
    return sendReport({
      kind: 'month',
      period: rep.ym,
      label: 'Monatsbericht ' + ymName(rep.ym),
      name: fname,
      blob: doc.output('blob')
    });
  await offerFile(fname, doc.output('blob'), 'application/pdf');
}
async function mnView(ym) {
  ym = ym || mnDefault();
  const nowYm = dstr(new Date()).slice(0, 7),
    past = ym < nowYm,
    [y, m] = ym.split('-').map(Number),
    c = zc();
  const nav = `<div class="daynav" style="margin:0"><button type="button" class="btn ghost sm" id="mnP" aria-label="Vormonat">‹</button><b style="text-align:center">${ymName(ym)}</b><button type="button" class="btn ghost sm" id="mnN" aria-label="Folgemonat"${ym >= nowYm ? ' disabled' : ''}>›</button></div>`;
  const wire = () => {
    $('#mnP').onclick = () => {
      const t = new Date(y, m - 2, 1);
      mnView(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`);
    };
    $('#mnN').onclick = () => {
      const t = new Date(y, m, 1);
      mnView(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`);
    };
  };
  if (!cloudOn || !me) {
    openSheet(
      `<h2>Monatsbericht Arbeitszeit</h2><form class="f"><p class="note">Der Monatsbericht braucht ein Konto. Nur so steht dein Name fest und der Monat lässt sich verbindlich abschließen.</p><div class="row"><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
      () => {}
    );
    return;
  }
  openSheet(
    `<h2>Monatsbericht Arbeitszeit</h2><form class="f">${nav}<p class="note">Lädt …</p></form>`,
    () => {}
  );
  wire();
  let prof = null,
    rep = null,
    err = '';
  if (online() && navigator.onLine) {
    try {
      const a1 = await sb.rpc('my_profile');
      if (a1.error) throw a1.error;
      prof = a1.data || {};
      const b1 = await sb.from('month_reports').select('*').eq('ym', ym).maybeSingle();
      if (b1.error) throw b1.error;
      rep = b1.data;
    } catch (e) {
      err = errTxt(e);
      if (/my_profile|month_reports|schema cache|does not exist|Could not find/i.test(err))
        err = 'Der Server ist für Monatsberichte noch nicht eingerichtet (Admin: monthly.sql ausführen).';
    }
  } else err = 'Keine Verbindung – der Monatsbericht braucht Internet.';
  if (!$('#mnP')) return;
  const D = rep ? rep.data : mnData(ym),
    name = rep ? rep.full_name : prof && prof.name,
    pnr = rep ? rep.pnr : prof && prof.pnr,
    mc = S.get('mnach') || {};
  const st = rep
    ? `<div class="note">🔒 <b>Abgeschlossen</b> am ${new Date(rep.closed_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · Prüfnummer ${prfNr(rep.hash)}<br>Die Tage dieses Monats sind gesperrt. Das PDF ist bei jedem Erstellen gleich.</div>`
    : past
      ? `<label class="cb"><input type="checkbox" name="gz"${mc.gz !== false ? ' checked' : ''}> Gleitzeitkonto gesamt mit angeben</label><label class="cb"><input type="checkbox" name="ul"${mc.ul ? ' checked' : ''}> Urlaubsstand mit angeben</label>
      <div class="note warn">Nach dem Abschluss kann <b>niemand</b> mehr Schichten oder Abwesenheiten in ${esc(ymName(ym))} ändern – auch du nicht. Prüf vorher alle Tage im Zeitkonto.</div>`
      : `<div class="note">Der Monat läuft noch. Abschließen geht ab dem 1. ${esc(pdate(`${m === 12 ? y + 1 : y}-${pad(m === 12 ? 1 : m + 1)}-01`).toLocaleDateString('de-DE', { month: 'long' }))}. Bis dahin gibt es nur eine Vorschau.</div>`;
  const noName = !rep && !(name && String(name).trim()),
    nU = rep ? 0 : unbAll(ym).length;
  openSheet(
    `<h2>Monatsbericht Arbeitszeit</h2><form class="f">${nav}
  <div class="zs"><div><span>Soll</span><b>${hm(D.ts)}</b></div><div><span>Ist</span><b>${hm(D.ti)}</b></div><div><span>Saldo</span><b class="${D.tdf < -0.004 ? 'neg' : 'pos'}">${fh(D.tdf)}</b></div></div>
  <div class="card list" style="margin:0"><div class="it"><div>Name<div class="s">vom Admin hinterlegt · nicht änderbar</div></div><div class="v"><b>${name ? esc(name) : '<span class="neg">fehlt</span>'}</b></div></div>${pnr ? `<div class="it"><div>Personal-Nr.</div><div class="v"><b>${esc(pnr)}</b></div></div>` : ''}</div>
  ${err ? `<div class="note warn">${esc(err)}</div>` : ''}${noName && !err ? '<div class="note warn">Dein Name ist noch nicht hinterlegt. Bitte den Admin, ihn bei deiner Freigabe einzutragen.</div>' : ''}
  ${nU && past ? `<div class="note warn">${nU} ${nU === 1 ? 'Tag ist' : 'Tage sind'} noch nicht bestätigt. Erst bestätigen, dann abschließen. <button type="button" class="lnk" data-unb="1">Jetzt prüfen</button></div>` : ''}${st}
  <div class="row">${rep ? '<button type="button" class="btn y" id="mnSend">An Vorgesetzte/n senden</button><button type="button" class="btn ghost" id="mnPdf">PDF erstellen</button>' : past ? `<button type="button" class="btn y" id="mnClose"${err || noName || nU ? ' disabled' : ''}>Monat abschließen</button>` : '<button type="button" class="btn ghost" id="mnPrev">Vorschau (PDF)</button>'}<button type="button" class="btn ghost" data-close>Schließen</button></div>
  ${past && !rep ? '<button type="button" class="lnk" id="mnPrev">Erst als Vorschau ansehen</button>' : ''}</form>`,
    () => {}
  );
  wire();
  const opts = () => {
    const f = sheet.querySelector('form');
    return { gz: !!(f.gz && f.gz.checked), ul: !!(f.ul && f.ul.checked) };
  };
  const pv = $('#mnPrev');
  if (pv)
    pv.onclick = () =>
      monthPdf({
        ym,
        preview: true,
        full_name: name || '',
        pnr: pnr || '',
        data: { ...mnData(ym), opts: opts() },
        raw: []
      });
  const pb = $('#mnPdf');
  if (pb) pb.onclick = () => monthPdf(rep);
  const sd = $('#mnSend');
  if (sd)
    sd.onclick = async () => {
      sd.disabled = true;
      try {
        await monthPdf(rep, true);
      } finally {
        sd.disabled = false;
      }
    };
  const cb = $('#mnClose');
  if (cb)
    cb.onclick = async () => {
      if (!cb.dataset.sure) {
        cb.dataset.sure = 1;
        cb.textContent = 'Ja, endgültig abschließen';
        cb.classList.remove('y');
        cb.classList.add('red');
        return;
      }
      cb.disabled = true;
      cb.textContent = 'Wird abgeschlossen …';
      const o = opts();
      put({ ...(S.get('mnach') || { id: 'mnach', kind: 'mcfg' }), ...o, ts: Date.now() }, true);
      try {
        await flush();
        if (
          Object.keys(outbox).filter(id => {
            const e = S.get(id);
            return e && (e.kind === 'shift' || e.kind === 'abs') && String(e.date).startsWith(ym);
          }).length
        )
          throw new Error('Es sind noch Änderungen nicht hochgeladen. Bitte mit Internet erneut versuchen.');
        const { data: r, error } = await sb.rpc('close_month', {
          p_ym: ym,
          p_data: { ...mnData(ym), opts: o }
        });
        if (error) throw error;
        await locksPull();
        toast(ymName(ym) + ' ist abgeschlossen');
        mnView(ym);
        await monthPdf(Array.isArray(r) ? r[0] : r);
      } catch (e) {
        cb.disabled = false;
        cb.textContent = 'Monat abschließen';
        delete cb.dataset.sure;
        cb.classList.add('y');
        cb.classList.remove('red');
        toast('Nicht abgeschlossen: ' + errTxt(e));
      }
    };
}
