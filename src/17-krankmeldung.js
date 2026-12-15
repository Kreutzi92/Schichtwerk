// Krankmeldung: eigene Übersicht der Krankheitstage (krankView) und Formular (krankForm).
// Gespeichert wird wie jede Abwesenheit als { kind:'abs', typ:'Krank' } pro Arbeitstag,
// dazu au (AU-Bescheinigung vom Arzt) und note. Bleibt privat – nie im Betrieb.
function krankZeiten(y) {
  const c = zc(),
    L = all('abs')
      .filter(a => a.typ === 'Krank' && a.date.startsWith(y))
      .sort((a, b) => a.date.localeCompare(b.date)),
    P = [];
  for (const a of L) {
    const p = P[P.length - 1];
    let zus = !!p;
    if (p) for (let x = addD(p.bis, 1); x < a.date; x = addD(x, 1)) if (isWork(x, c)) zus = false;
    if (zus) {
      p.bis = a.date;
      p.L.push(a);
    } else P.push({ von: a.date, bis: a.date, L: [a] });
  }
  for (const p of P) {
    p.tage = p.L.reduce((s, a) => s + (a.half ? 0.5 : 1), 0);
    p.kal = Math.round((pdate(p.bis) - pdate(p.von)) / 864e5) + 1;
    p.au = p.L.some(a => a.au);
    p.note = (p.L.find(a => a.note) || {}).note || '';
  }
  return P;
}
const kd = s => pdate(s).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
function krankView(y) {
  const td = dstr(new Date());
  y = String(y || td.slice(0, 4));
  const P = krankZeiten(y).reverse(),
    tage = P.reduce((s, p) => s + p.tage, 0),
    ohne = P.filter(p => !p.au).length;
  const row = (p, i) => {
    const jetzt = p.von <= td && p.bis >= td;
    return `<div class="it"><div>${p.von === p.bis ? esc(kd(p.von)) : `${esc(kd(p.von))} – ${esc(kd(p.bis))}`}${jetzt ? ' <b>· läuft</b>' : ''}<div class="s">${f1(p.tage)} ${p.tage === 1 ? 'Arbeitstag' : 'Arbeitstage'} · ${p.kal} ${p.kal === 1 ? 'Kalendertag' : 'Kalendertage'} · ${p.au ? 'AU vom Arzt ✓' : 'ohne AU'}${p.note ? ' · ' + esc(p.note) : ''}</div>${p.kal >= 35 ? '<div class="s neg">Bald 6 Wochen: danach zahlt die Krankenkasse Krankengeld statt Lohnfortzahlung.</div>' : ''}</div><div class="v"><button type="button" class="x" data-kred="${i}">ändern</button> <button type="button" class="x" data-krdel="${i}">entfernen</button></div></div>`;
  };
  openSheet(
    `<h2>Krankmeldung</h2><form class="f"><div style="display:flex;justify-content:space-between;align-items:center;margin:-4px 0 10px"><button type="button" class="x" id="krPrev">‹ ${+y - 1}</button><b>${y}</b><button type="button" class="x" id="krNext">${+y + 1} ›</button></div>
  <div class="zs"><div><span>Krankheitstage ${y}</span><b>${f1(tage)}</b><small>Arbeitstage</small></div><div><span>Krankmeldungen</span><b>${P.length}</b></div><div><span>Ohne AU</span><b>${ohne}</b></div></div>
  <div class="card list" style="margin:0">${P.map(row).join('') || `<div class="empty">${y} keine Krankheitstage – bleib gesund!</div>`}</div>
  <div class="row"><button type="button" class="btn y" id="krAdd">🤒 Krankmeldung eintragen</button></div>
  <p class="note">Nur für dich – wird nie mit dem Betrieb geteilt. Krankheitstage zählen als erfüllte Sollzeit. Ab dem 4. Kalendertag brauchst du eine AU vom Arzt (§ 5 EFZG), dein Arbeitgeber darf sie auch früher verlangen. Krankmelden musst du dich trotzdem sofort am ersten Tag. Lohnfortzahlung gibt es bis 6 Wochen je Erkrankung (§ 3 EFZG).</p></form>`,
    () => {}
  );
  $('#krAdd').onclick = () => krankForm();
  $('#krPrev').onclick = () => krankView(+y - 1);
  $('#krNext').onclick = () => krankView(+y + 1);
  sheet.querySelectorAll('[data-kred]').forEach(b => (b.onclick = () => krankForm(P[+b.dataset.kred])));
  sheet.querySelectorAll('[data-krdel]').forEach(
    b =>
      (b.onclick = () => {
        const p = P[+b.dataset.krdel];
        for (const a of p.L) del(a.id);
        render();
        krankView(y);
        toast('Krankmeldung entfernt', () => {
          for (const a of p.L) put(a, true);
          render();
          krankView(y);
        });
      })
  );
}
function krankForm(p) {
  const td = dstr(new Date());
  openSheet(
    `<h2>${p ? 'Krankmeldung ändern' : 'Krankmeldung eintragen'}</h2><form class="f">
  <div class="g2"><label>Krank ab<input type="date" name="von" value="${p ? p.von : td}" required></label><label>Voraussichtlich bis<input type="date" name="bis" value="${p ? p.bis : td}" required></label></div>
  <label class="cb"><input type="checkbox" name="au"${p && p.au ? ' checked' : ''}> AU-Bescheinigung vom Arzt</label>
  <label class="cb"><input type="checkbox" name="half"${p && p.L.every(a => a.half) ? ' checked' : ''}> Nur halber Tag (z. B. mittags heimgegangen)</label>
  <label>Notiz<input name="note" maxlength="120" placeholder="z. B. Arzt, krankgemeldet bei …" value="${esc(p ? p.note : '')}"></label>
  <p class="note">Freie Tage und Feiertage werden übersprungen. Geht es länger, einfach „bis“ später ändern.</p>${btns('Speichern')}</form>`,
    d => {
      if (d.bis < d.von) {
        toast('„Bis“ liegt vor „Von“');
        return false;
      }
      const c = zc(),
        note = (d.note || '').trim().slice(0, 120);
      if (p) for (const a of p.L) del(a.id);
      let n = 0;
      for (let x = d.von; x <= d.bis; x = addD(x, 1)) {
        if (!c.days.includes(pdate(x).getDay()) || holName(x, c)) continue;
        put(
          {
            id: 'a-' + x,
            kind: 'abs',
            date: x,
            typ: 'Krank',
            half: !!d.half,
            au: !!d.au,
            note,
            ts: Date.now()
          },
          true
        );
        if (!d.half) for (const e of all('shift')) if (e.date === x && e.auto && !lockedE(e)) del(e.id);
        n++;
      }
      render();
      toast(
        n ? `Gute Besserung! ${n} ${n === 1 ? 'Tag' : 'Tage'} eingetragen` : 'Keine Arbeitstage im Zeitraum'
      );
      krankView(d.von.slice(0, 4));
      return false;
    }
  );
}
