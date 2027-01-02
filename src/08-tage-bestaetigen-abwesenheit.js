// ======================================================================
// 08-tage-bestaetigen-abwesenheit.js
// Tage bestätigen: Schichten, die die App ohne laufende App aus dem Dienstplan nachgetragen hat
// (unb = unbestätigt), müssen bestätigt werden. Außerdem Tag bearbeiten (dayEdit) und
// Abwesenheit eintragen (absForm – ganztägig Krank/Urlaub entfernt die automatische Schicht).
// ======================================================================

const unbAll = ym =>
  all('shift')
    .filter(e => e.unb && !lockedE(e) && (!ym || String(e.date).startsWith(ym)))
    .sort((a, b) => a.date.localeCompare(b.date));
function unbOk(e) {
  put({ ...e, unb: false, okAt: Date.now(), ts: Date.now() }, true);
}
function unbView() {
  const L = unbAll();
  if (!L.length) {
    closeSheet();
    render();
    toast('Alle Tage bestätigt');
    return;
  }
  openSheet(
    `<h2>Warst du da arbeiten?</h2><form class="f"><p class="note">Die App war an diesen Tagen zu und hat deine Schicht laut Dienstplan eingetragen.<br><b>Ja ✓</b> = ich war arbeiten. <b>Nein</b> = ändern (krank, Urlaub, frei, andere Zeiten).</p>
  <div class="card list" style="margin:0">${L.map(e => `<div class="it"><div style="white-space:nowrap"><b>${pdate(e.date).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '')}</b><div class="s">${esc(e.start)}–${esc(e.end)}</div></div><div class="v" style="white-space:nowrap"><button type="button" class="btn y sm" data-uok="${esc(e.id)}">Ja ✓</button> <button type="button" class="btn ghost sm" data-ued="${esc(e.date)}">Nein</button></div></div>`).join('')}</div>
  ${L.length > 1 ? `<button type="button" class="btn ghost" id="uAll">Alle ${L.length} Tage: Ja, war da</button>` : ''}
  <p class="note">Im Monatsbericht steht später, wann du bestätigt hast. Den Monat abschließen geht erst, wenn alle Tage bestätigt sind.</p>
  <div class="row"><button type="button" class="btn ghost" data-close>Später</button></div></form>`,
    () => {}
  );
  sheet.querySelectorAll('[data-uok]').forEach(b =>
    b.addEventListener('click', () => {
      const e = S.get(b.dataset.uok);
      if (e) unbOk(e);
      unbView();
    })
  );
  sheet
    .querySelectorAll('[data-ued]')
    .forEach(b => b.addEventListener('click', () => dayEdit(b.dataset.ued)));
  const ua = $('#uAll');
  if (ua)
    ua.onclick = () => {
      if (!ua.dataset.sure) {
        ua.dataset.sure = 1;
        ua.textContent = `Sicher? Du bestätigst ${L.length} Arbeitstage`;
        ua.classList.add('red');
        return;
      }
      L.forEach(unbOk);
      unbView();
    };
}
function dayEdit(d) {
  const c = zc(),
    sh = all('shift')
      .filter(e => e.date === d)
      .sort((a, b) => a.start.localeCompare(b.start)),
    a = absOn(d),
    h = holName(d, c),
    rr = dayRow(d, c, istMap());
  openSheet(
    `<h2>${pdate(d).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}</h2><form class="f">
  <div class="zs"><div><span>Soll</span><b>${hm(sollD(d, c))}</b></div><div><span>Ist</span><b>${hm(rr.ist + rr.cr)}</b></div><div><span>±</span><b class="${rr.diff < -0.004 ? 'neg' : 'pos'}">${d > dstr(new Date()) ? '–' : fh(rr.diff)}</b></div></div>
  ${lockedYm(d) ? '<div class="note warn">🔒 Dieser Monat ist abgeschlossen. Schichten und Abwesenheiten sind nicht mehr änderbar.</div>' : ''}
  ${h ? `<div class="note">Feiertag: ${esc(h)}</div>` : ''}
  ${a ? `<div class="card" style="margin:0"><b>${esc(a.typ === 'Frei' ? 'Freier Tag' : a.typ)}</b>${a.half ? ' (halber Tag)' : ''}${a.typ === 'Krank' ? (a.au ? ' · AU ✓' : ' · ohne AU') + (a.note ? ' · ' + esc(a.note) : '') : ''} <button type="button" class="x" data-xabs="1">entfernen</button></div>` : ''}
  <div class="card list" style="margin:0">${sh.length ? sh.map(e => `<div class="it"><div><b>${esc(e.start)}–${esc(e.end)}</b><div class="s">${e.pause || 0} min Pause${e.auto ? ' · automatisch' : ''}${e.unb ? ' · <b class="neg">nicht bestätigt</b>' : ''}${e.ang ? ' · <b>angeordnet</b>' + (e.vb ? ' (' + esc(e.vb) + ')' : '') : ''}${e.m ? ' · ' + esc(mName(e.m)) : ''}</div></div><div class="v">${f1(shiftHours(e))} h<br>${e.unb && !lockedE(e) ? `<button type="button" class="x" data-uok="${esc(e.id)}">bestätigen</button> ` : ''}<button type="button" class="x" data-es="${esc(e.id)}">ändern</button> <button type="button" class="x" data-ds="${esc(e.id)}">löschen</button></div></div>`).join('') : '<div class="empty">Keine Schicht an diesem Tag.</div>'}</div>
  <div class="row"><button type="button" class="btn y" data-add="1">${sh.length ? 'Weitere Schicht' : 'Schicht eintragen'}</button>${a ? '' : '<button type="button" class="btn ghost" data-ab="1">Abwesenheit</button>'}</div>
  <div class="row"><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  const q = x => sheet.querySelectorAll(x);
  q('[data-es]').forEach(b => b.addEventListener('click', () => shiftForm({ ...S.get(b.dataset.es) })));
  q('[data-uok]').forEach(b =>
    b.addEventListener('click', () => {
      const e = S.get(b.dataset.uok);
      if (e) unbOk(e);
      toast('Bestätigt');
      dayEdit(d);
    })
  );
  q('[data-ds]').forEach(b =>
    b.addEventListener('click', () => {
      const old = S.get(b.dataset.ds);
      del(b.dataset.ds);
      toast('Schicht gelöscht', () => put(old));
      dayEdit(d);
    })
  );
  q('[data-add]').forEach(b =>
    b.addEventListener('click', () =>
      shiftForm({ add: 1, date: d, start: c.sb, end: seD(c, d), pause: c.sp, m: (curM() || {}).id })
    )
  );
  q('[data-ab]').forEach(b => b.addEventListener('click', () => absForm(d)));
  q('[data-xabs]').forEach(b =>
    b.addEventListener('click', () => {
      del('a-' + d);
      toast('Abwesenheit entfernt');
      dayEdit(d);
    })
  );
}
function absForm(pre) {
  const td = typeof pre === 'string' ? pre : dstr(new Date());
  openSheet(
    `<h2>Abwesenheit eintragen</h2><form class="f"><label>Art<select name="typ">${ABS.map(x => `<option>${x}</option>`).join('')}</select></label>
  <div class="g2"><label>Von<input type="date" name="von" value="${td}" required></label><label>Bis<input type="date" name="bis" value="${td}" required></label></div>
  <label class="cb"><input type="checkbox" name="half"> Halber Tag</label>
  <p class="note">Freie Tage und Feiertage werden übersprungen. Urlaub, Krank und Sonstiges zählen als erfüllte Sollzeit. Ein Gleittag geht vom Gleitzeitkonto ab.</p>${btns('Speichern')}</form>`,
    d => {
      if (d.bis < d.von) {
        toast('„Bis“ liegt vor „Von“');
        return false;
      }
      const c = zc();
      let n = 0;
      for (let x = d.von; x <= d.bis; x = addD(x, 1)) {
        if (!c.days.includes(pdate(x).getDay()) || (d.typ !== 'Feiertag' && holName(x, c))) continue;
        put({ id: 'a-' + x, kind: 'abs', date: x, typ: d.typ, half: !!d.half, ts: Date.now() }, true);
        if (!d.half) for (const e of all('shift')) if (e.date === x && e.auto && !lockedE(e)) del(e.id);
        n++;
      }
      render();
      toast(n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} eingetragen` : 'Keine Arbeitstage im Zeitraum');
    }
  );
}
