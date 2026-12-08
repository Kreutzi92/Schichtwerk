// ======================================================================
// 15-gehalt.js
// Gehalt & Einstufung (nur Schätzung, TVöD-VKA E 6). Lässt sich in den Einstellungen ausblenden.
// ======================================================================

// ----- Gehalt & Einstufung (Spaß-Funktion, Schätzung) -----
// TVöD-VKA, gültig 01.05.2026–31.03.2027 (Tarifeinigung 06.04.2025, +2,8 %). Nur E 6 hinterlegt; Stufen 3–5 gerundet. Ohne Gewähr.
const TAB = { 'TVöD-VKA': { bis: '2027-03-31', E6: [3240.3, 3440.25, 3580, 3719, 3856, 3926.2] } };
const STUFE_JAHRE = [1, 2, 3, 4, 5]; // Laufzeit in Stufe 1..5 bis zur nächsten (§ 16 TVöD)
const pc = () => S.get('pay') || null,
  eur = n => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const tabVal = (t, eg, st) => {
  const T = TAB[t],
    row = T && T['E' + String(eg).replace(/\D/g, '')];
  return (row && row[st - 1]) || null;
};
function payStats() {
  const P = pc();
  if (!P || !P.brutto) return null;
  const c = zc(),
    I = istMap(),
    now = new Date(),
    td = dstr(now),
    m0 = td.slice(0, 8) + '01',
    n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
    lv = liveH();
  let sollM = 0,
    done = 0,
    today = 0;
  for (let i = 0; i < n; i++) {
    const d = addD(m0, i);
    let sd = sollD(d, c);
    if (!monat(c) && c.mod6 && sd && freeOf(monday(d)) === undefined) sd *= 5 / 6;
    sollM += sd;
    if (d > td) continue;
    const rr = dayRow(d, c, I),
      ist = (I[d] || 0) + (d === td ? lv : 0) + rr.cr,
      v = Math.min(ist, sd || 0);
    done += v;
    if (d === td) today = v;
  }
  const G = (P.brutto || 0) + (P.zul || 0),
    f = sollM ? G / sollM : 0,
    netQ = P.netto ? P.netto / G : null;
  let next = null;
  if (P.seit && P.stufe && P.stufe < 6) {
    const [y, mo] = P.seit.split('-').map(Number),
      dt = new Date(y, mo - 1 + 12 * STUFE_JAHRE[P.stufe - 1], 1),
      months = (dt.getFullYear() - now.getFullYear()) * 12 + dt.getMonth() - now.getMonth();
    const nv = tabVal(P.tarif, P.eg, P.stufe + 1);
    next = {
      stufe: P.stufe + 1,
      date: dt,
      months,
      pct: nv && P.brutto ? ((nv - P.brutto) / P.brutto) * 100 : null
    };
  }
  const b3 = tabVal(P.tarif, P.eg, 3) || P.brutto,
    rate = (b3 / ((c.wh || 39) * 4.348)) * 0.2;
  let satH = 0;
  for (const e of all('shift'))
    if (e.date >= m0 && e.date <= td && pdate(e.date).getDay() === 6) {
      const a = Math.max(tmin(e.start), 780),
        z = Math.min(tmin(e.end), 1260);
      satH += Math.max(0, z - a) / 60;
    }
  const zus = satH * rate,
    angH = angSum(m0, td, c, I).h;
  return {
    G,
    pct: sollM ? (done / sollM) * 100 : 0,
    earned: done * f + zus,
    today: today * f,
    netQ,
    next,
    P,
    satH,
    zus,
    rate,
    angH
  };
}
function tenure(d) {
  if (!d) return '';
  const [y, m, t] = d.split('-').map(Number),
    n = new Date();
  let mo = (n.getFullYear() - y) * 12 + n.getMonth() - (m - 1);
  if (n.getDate() < t) mo--;
  if (mo < 0) return '';
  const J = Math.floor(mo / 12),
    M = mo % 12;
  return (
    (J ? J + (J === 1 ? ' Jahr' : ' Jahre') : '') +
    (J && M ? ' ' : '') +
    (M || !J ? M + (M === 1 ? ' Monat' : ' Monate') : '')
  );
}
function payLine() {
  const s = payStats();
  if (!s || !s.P.show || nopay()) return '';
  const nx = s.next;
  const nxt = nx
    ? nx.months <= 0
      ? `Stufe ${nx.stufe} ist erreicht – bitte in „Gehalt“ eintragen`
      : `Stufe ${nx.stufe} in ${nx.months} ${nx.months === 1 ? 'Monat' : 'Monaten'}${nx.pct ? ` (+${nx.pct.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %)` : ''}`
    : s.P.stufe >= 6
      ? 'Endstufe erreicht'
      : '';
  return `<div class="glines"><button class="gline pay" data-pay="1"><span>💶</span><div><small>Monat ${Math.round(s.pct)} % geschafft${nxt ? ' · ' + esc(nxt) : ''}</small><b class="pv">Tippen zum Anzeigen · ••••</b></div></button></div>`;
}
let payT = 0;
function payReveal(b) {
  const s = payStats();
  if (!s) return payForm();
  const v = b.querySelector('.pv');
  if (b.dataset.open) {
    delete b.dataset.open;
    v.textContent = 'Tippen zum Anzeigen · ••••';
    return;
  }
  b.dataset.open = 1;
  v.textContent = `ca. ${eur(s.earned)} brutto${s.netQ ? ' · ' + eur(s.earned * s.netQ) + ' netto' : ''} · heute +${eur(s.today * (s.netQ || 1))}${s.netQ ? '' : ' brutto'}`;
  clearTimeout(payT);
  payT = setTimeout(() => {
    if (b.isConnected) {
      delete b.dataset.open;
      v.textContent = 'Tippen zum Anzeigen · ••••';
    }
  }, 15000);
}
function payForm() {
  const P = pc() || {
    tarif: 'TVöD-VKA',
    eg: '',
    stufe: 2,
    seit: '',
    brutto: null,
    zul: 0,
    netto: null,
    show: true
  };
  openSheet(
    `<h2>Gehalt &amp; Einstufung</h2><form class="f"><p class="note">Nur zum Spaß und als Schätzung – keine Gehaltsabrechnung. Beträge sind auf dem Dashboard verdeckt und erscheinen erst nach Antippen.</p>
  <label>Tarif<select name="tarif">${['TVöD-VKA', 'TV-V', 'anderer'].map(t => `<option${P.tarif === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
  <div class="g2"><label>Entgeltgruppe<input name="eg" inputmode="numeric" value="${esc(P.eg)}" placeholder="z. B. 6"></label><label>Stufe<select name="stufe">${[1, 2, 3, 4, 5, 6].map(i => `<option${+P.stufe === i ? ' selected' : ''}>${i}</option>`).join('')}</select></label></div>
  <label>In dieser Stufe seit<input type="month" name="seit" value="${esc(P.seit || '')}"></label>
  <div class="g2"><label>Tabellenentgelt brutto €/Monat<input name="brutto" inputmode="decimal" value="${inV(P.brutto)}" placeholder="laut Abrechnung"></label><label>Feste Zulagen €/Monat<input name="zul" inputmode="decimal" value="${inV(P.zul)}"></label></div>
  <div class="note" id="payHint"></div>
  <label>Netto laut letzter Abrechnung (optional)<input name="netto" inputmode="decimal" value="${inV(P.netto)}" placeholder="für die Netto-Schätzung"></label>
  <label class="cb"><input type="checkbox" name="show"${P.show !== false ? ' checked' : ''}> Auf dem Dashboard anzeigen</label>
  <p class="note">Gezählt werden gearbeitete Stunden bis zum Tagessoll sowie Urlaub und Krank. Gleitzeit-Plus und Jahressonderzahlung zählen nicht mit. Stufenaufstieg nach § 16 TVöD (Stufe 1→2 nach 1 Jahr, 2→3 nach 2, 3→4 nach 3, 4→5 nach 4, 5→6 nach 5 Jahren).</p>${btns('Speichern')}</form>`,
    d => {
      put({
        id: 'pay',
        kind: 'pay',
        tarif: d.tarif,
        eg: d.eg.trim(),
        stufe: +d.stufe,
        seit: d.seit || '',
        brutto: num(d.brutto),
        zul: num(d.zul) || 0,
        netto: num(d.netto),
        show: !!d.show,
        ts: Date.now()
      });
      toast('Gespeichert');
    }
  );
  const f = sheet.querySelector('form');
  if (!f.seit.value && zc().eintritt) f.seit.value = zc().eintritt.slice(0, 7);
  const hint = () => {
    const v = tabVal(f.tarif.value, f.eg.value, +f.stufe.value),
      T = TAB[f.tarif.value];
    $('#payHint').innerHTML = v
      ? `Tabelle ${esc(f.tarif.value)} E ${esc(f.eg.value)} Stufe ${f.stufe.value}: ca. <b>${v.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €</b> (gültig bis ${pdate(T.bis).toLocaleDateString('de-DE')}, ohne Gewähr). <button type="button" class="x" id="payUse">übernehmen</button>`
      : 'Für diese Einstufung ist keine Tabelle hinterlegt – bitte das Tabellenentgelt von deiner Abrechnung eintragen.';
    const u = $('#payUse');
    if (u)
      u.onclick = () => {
        f.brutto.value = String(v).replace('.', ',');
      };
  };
  f.addEventListener('change', hint);
  f.eg.addEventListener('input', hint);
  hint();
  if (!P.brutto) {
    const v = tabVal(P.tarif, P.eg, P.stufe);
    if (v) f.brutto.value = String(v).replace('.', ',');
  }
}
