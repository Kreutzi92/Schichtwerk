// ======================================================================
// 06-tagesbericht-woche.js
// Tagesbericht (renderDay), Wochenansicht (renderWeek, weekText) und render():
// zeichnet die ganze Oberfläche neu, nachdem sich etwas geändert hat.
// ======================================================================

function renderDay() {
  const v = $('#dayView'),
    cm = curM();
  if (v.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    renderDay.dirty = 1;
    return;
  }
  $('#dSel').value = sel;
  if (!cm) {
    v.innerHTML =
      '<div class="card"><div class="empty">Leg oben zuerst ein Gerät an, z. B. „Liebherr LH 18“.</div></div>';
    return;
  }
  const D = day(sel),
    n = chkN(cm, D),
    F = fuelsOn(sel, cm.id),
    CK = CHK(cm),
    en = ENDCHK.filter(([k]) => D.end && D.end[k]).length;
  const openDmg = all('day').filter(x => mOf(x) === cm.id && x.dmgFlag && !x.rep);
  v.innerHTML = `${openDmg.length ? `<div class="warn">Schaden noch nicht gemeldet: ${openDmg.map(x => esc(fde(x.date))).join(', ')}. Schäden sind unmittelbar der Betriebs- und Fuhrparkleitung zu melden.</div>` : ''}
  <h2>${esc(WD[(pdate(sel).getDay() + 6) % 7] || 'Sonntag')}, ${esc(pdate(sel).toLocaleDateString('de-DE'))} · KW ${kw(sel)}</h2>
  <div class="card"><div class="g2"><label class="fl">Geräteführer*in<input data-f="drv" value="${esc(D.drv ?? drv)}" autocomplete="name"></label><label class="fl">${isKm(cm) ? 'km' : 'Bst.'} bei Arbeitsbeginn<input data-f="bst" inputmode="decimal" value="${inV(D.bst)}" placeholder="z. B. 968"></label></div></div>
  <div class="card sec"><h3>Tägliche Abfahrtskontrolle / Endreinigung <small>${n} von ${CK.length}</small></h3>
  ${CK.map(([k, l]) => `<button class="chk" data-chk="${k}" aria-pressed="${!!D.chk[k]}"><span class="bx">${D.chk[k] ? '✓' : ''}</span><span>${l}</span></button>`).join('')}
  <div class="row"><button class="btn y" id="allOk">${n === CK.length ? 'Alle wieder abwählen' : 'Alles geprüft – alle abhaken'}</button></div></div>
  <div class="card sec"><h3>Feierabend-Check <small>${en} von ${ENDCHK.length}</small></h3>${ENDCHK.map(([k, l]) => `<button class="chk" data-endc="${k}" aria-pressed="${!!(D.end && D.end[k])}"><span class="bx">${D.end && D.end[k] ? '✓' : ''}</span><span>${l}</span></button>`).join('')}</div>
  <div class="card sec"><h3>Wöchentliche Reinigungsarbeiten <small>KW ${kw(sel)}</small></h3>
  ${wkItems(cm)
    .map(([k, l]) => {
      const on = !!D.wk[k],
        o = !on && wkDoneOn(k, cm.id);
      return `<button class="chk" data-wk="${k}" aria-pressed="${on}"><span class="bx">${on ? '✓' : ''}</span><span>${l}</span><span class="s">${o ? 'erledigt ' + esc(fde(o).slice(0, 2)) : on ? '' : 'offen'}</span></button>`;
    })
    .join('')}</div>
  <div class="card sec"><h3>Kraftstoffe</h3>
  ${F.length ? `<div class="list">${F.map(e => `<div class="it"><div>${esc(e.time || '')} · bei ${f1(e.bst)} Bst.${e.note ? `<div class="s">${esc(e.note)}</div>` : ''}</div><div class="v">HVO ${f1(e.liter)} l${e.adblue ? `<br>AdBlue ${f1(e.adblue)} l` : ''}<br><button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`).join('')}</div>` : '<div class="empty">Heute nicht getankt.</div>'}
  <div class="row"><button class="btn ghost" data-open="fuel">+ Tanken eintragen</button></div></div>
  <div class="card sec"><h3>Sonstige Betriebsstoffe <small>nachgefüllt, Liter</small></h3>
  <div class="g2"><label class="fl">Motorenöl<input data-f="motoroel" inputmode="decimal" value="${inV(D.motoroel)}"></label><label class="fl">Hydrauliköl<input data-f="hydoel" inputmode="decimal" value="${inV(D.hydoel)}"></label></div></div>
  <div class="card sec"><h3>Vermerkte Schäden / Wartungsarbeiten</h3>
  <textarea data-f="note" aria-label="Vermerk" placeholder="z. B. Greifer und Bolzen abgeschmiert">${esc(D.note || '')}</textarea>
  <label class="cb"><input type="checkbox" data-c="dmgFlag" ${D.dmgFlag ? 'checked' : ''}> Das ist ein Schaden</label>
  <button type="button" class="btn ghost" data-dmgnew="${esc(cm.id)}" style="width:100%">📷 Schaden mit Fotos erfassen</button>
  ${D.dmgFlag ? `<label class="cb"><input type="checkbox" data-c="rep" ${D.rep ? 'checked' : ''}> An Betriebs- und Fuhrparkleitung gemeldet</label>${D.rep ? '' : '<div class="hint">Schäden sind unmittelbar nach Bekanntwerden zu dokumentieren und zu melden.</div>'}` : ''}</div>
  ${(() => {
    const due = tasks().filter(t => taskState(t).due);
    return due.length
      ? `<div class="card"><h3>Erinnerungen fällig</h3>${due.map(taskRow).join('')}</div>`
      : '';
  })()}`;
  renderDay.dirty = 0;
}

function renderWeek() {
  const cm = curM(),
    t = $('#wTable');
  try {
    $('#wSendRow').hidden = !(cloudOn && me);
  } catch (e) {} // cloudOn wird erst später (31-cloud-sync) gesetzt
  $('#wTitle').textContent = 'KW ' + kw(wk0) + ' · ' + pdate(wk0).getFullYear();
  if (!cm) {
    t.innerHTML = '';
    $('#wSub').textContent = 'Noch kein Gerät angelegt.';
    $('#wNotes').innerHTML = '';
    return;
  }
  $('#wSub').textContent =
    `Wochenbericht ${cm.name}${cm.model ? ' · ' + cm.model : ''}. Tippe auf einen Tag, um ihn zu bearbeiten.`;
  const ds = [0, 1, 2, 3, 4, 5].map(i => addD(wk0, i)),
    Ds = ds.map(d => day(d, cm.id)),
    Fs = ds.map(d => fuelsOn(d, cm.id)),
    today = dstr(new Date());
  const r = (l, f) => `<tr><td>${l}</td>${Ds.map((D, i) => `<td>${f(D, i)}</td>`).join('')}</tr>`,
    ck = v => (v ? '<span class="ok">✓</span>' : ''),
    bar = l => `<tr class="bar"><td colspan="7">${l}</td></tr>`;
  const fj = (i, k) =>
    Fs[i]
      .map(e => (e[k] != null ? f1(e[k]) : ''))
      .filter(Boolean)
      .join(' / ');
  t.innerHTML = `<thead><tr><th>KW ${kw(wk0)}</th>${ds.map((d, i) => `<th class="${d === today ? 'today' : ''}"><button data-goto="${d}">${WD[i].slice(0, 2)}<br>${pdate(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</button></th>`).join('')}</tr></thead><tbody>
  ${r('Geräteführer*in', D => esc(D.drv || ''))}${r((isKm(cm) ? 'km' : 'Bst.') + ' bei Arbeitsbeginn', D => (D.bst != null ? fU(cm, D.bst) : ''))}
  ${bar('tägliche Abfahrtskontrolle / Endreinigung')}${CHK(cm)
    .map(([k, l]) => r(l, D => ck(D.chk[k])))
    .join('')}
  ${bar('wöchentliche Reinigungsarbeiten')}${wkItems(cm)
    .map(([k, l]) => r(l, D => ck(D.wk[k])))
    .join('')}
  ${bar('Kraftstoffe')}${r('Bst.-Stand bei Betankung', (D, i) => fj(i, 'bst'))}${r('HVO 100', (D, i) => fj(i, 'liter'))}${r('AdBlue', (D, i) => fj(i, 'adblue'))}
  ${bar('sonstige Betriebsstoffe')}${r('Motorenöl', D => (D.motoroel != null ? f1(D.motoroel) : ''))}${r('Hydrauliköl', D => (D.hydoel != null ? f1(D.hydoel) : ''))}</tbody>`;
  const notes = Ds.filter(D => D.note);
  $('#wNotes').innerHTML = notes.length
    ? notes
        .map(
          D =>
            `<div class="it"><div>${esc(fde(D.date))}<div class="s">${esc(D.note)}</div></div><div class="v">${D.dmgFlag ? (D.rep ? 'Schaden · gemeldet' : '<span class="pill">Schaden nicht gemeldet</span>') : ''}</div></div>`
        )
        .join('')
    : '<div class="empty">Keine Vermerke in dieser Woche.</div>';
}

function weekText() {
  const cm = curM();
  if (!cm) return '';
  const ds = [0, 1, 2, 3, 4, 5].map(i => addD(wk0, i));
  let o = `Wochenbericht ${cm.name}${cm.model ? ' (' + cm.model + ')' : ''} – KW ${kw(wk0)}\n`;
  ds.forEach((d, i) => {
    const D = day(d, cm.id),
      F = fuelsOn(d, cm.id);
    if (!D.bst && !Object.keys(D.chk).length && !F.length && !D.note) return;
    o += `\n${WD[i]} ${pdate(d).toLocaleDateString('de-DE')}${D.drv ? ' · ' + D.drv : ''}${D.bst != null ? ' · Bst. ' + f1(D.bst) : ''}\n`;
    const CK = CHK(cm),
      c = chkN(cm, D);
    o += `Abfahrtskontrolle: ${c}/${CK.length}${
      c < CK.length
        ? ' (offen: ' +
          CK.filter(([k]) => !D.chk[k])
            .map(x => x[1])
            .join(', ') +
          ')'
        : ''
    }\n`;
    const w = wkItems(cm)
      .filter(([k]) => D.wk[k])
      .map(x => x[1]);
    if (w.length) o += `Wöchentlich: ${w.join(', ')}\n`;
    F.forEach(
      e =>
        (o += `Getankt bei ${f1(e.bst)} Bst.: HVO ${f1(e.liter)} l${e.adblue ? ', AdBlue ' + f1(e.adblue) + ' l' : ''}\n`)
    );
    if (D.motoroel || D.hydoel)
      o += `Nachgefüllt: ${D.motoroel ? 'Motoröl ' + f1(D.motoroel) + ' l ' : ''}${D.hydoel ? 'Hydrauliköl ' + f1(D.hydoel) + ' l' : ''}\n`;
    if (D.note) o += `Vermerk: ${D.note}\n`;
  });
  return o;
}

function render() {
  const M = machines(),
    cm = curM();
  $('#mSel').innerHTML = M.length
    ? M.map(
        m =>
          `<option value="${esc(m.id)}"${cm && m.id === cm.id ? ' selected' : ''}>${esc(m.name)}${m.model ? ' · ' + esc(m.model) : ''}</option>`
      ).join('')
    : '<option>Noch kein Gerät</option>';
  $('#mSel').disabled = !M.length;
  $('#mLbl').textContent = cm ? 'Bst. ' + cm.name : 'Betriebsstunden (Bst.)';
  const now = bstNow();
  $('#bstNow').textContent = now == null ? '–' : f1(now);
  $('#today').textContent = new Date().toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  const r = run();
  tick();
  renderDash();
  renderDay();
  renderWeek();
  const today = new Date(),
    mon = pdate(monday(dstr(today)));
  let w = 0,
    m = 0;
  for (const e of all('shift')) {
    const d = pdate(e.date),
      h = shiftHours(e);
    if (d >= mon) w += h;
    if (d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear()) m += h;
  }
  $('#sWeek').textContent = f1(w) + ' h';
  $('#sMonth').textContent = f1(m) + ' h';
  const fu = mine('fuel')
    .filter(e => e.bst != null)
    .sort((a, b) => a.bst - b.bst);
  $('#sFuel').textContent =
    fu.length > 1 && fu[fu.length - 1].bst > fu[0].bst
      ? consTxt(cm, fu.slice(1).reduce((s, e) => s + (amt(e) || 0), 0) / (fu[fu.length - 1].bst - fu[0].bst))
      : '–';
  $('#sFuelL').textContent = 'Ø Verbrauch' + (cm ? ' · ' + cm.name : '');
  $('#fuelH').textContent = (isE(cm) ? 'Laden' : 'Tanken') + (cm ? ' · ' + cm.name : '');
  const T = tasks();
  $('#taskList').innerHTML = !cm
    ? '<div class="empty">Leg oben zuerst ein Gerät an.</div>'
    : T.map(taskRow).join('') || '<div class="empty">Keine Erinnerungen.</div>';
  const fl = mine('fuel').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  $('#fuelList').innerHTML = fl.length
    ? fl
        .map((e, i) => {
          const prev = fl.slice(i + 1).find(p => p.bst != null);
          const diff = prev && e.bst != null ? e.bst - prev.bst : null;
          return `<div class="it"><div>${esc(fde(e.date))} ${esc(e.time || '')}<div class="s">${e.bst != null ? `bei ${fU(cm, e.bst)} ${U(cm)}` : ''}${diff != null ? ` · ${fU(cm, diff)} ${U(cm)} seit letztem Mal` : ''}${diff > 0 && amt(e) ? ` · ${consTxt(cm, amt(e) / diff)}` : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v">${e.kwh != null ? f1(e.kwh) + ' kWh' : (isKm(cm) ? '' : 'HVO ') + f1(e.liter) + ' l'}${e.adblue ? `<br>AdBlue ${f1(e.adblue)} l` : ''}<br><button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`;
        })
        .join('')
    : '<div class="empty">Für dieses Gerät noch nicht getankt.</div>';
  const sl = all('shift').sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  $('#shiftList').innerHTML = sl.length
    ? sl
        .map(
          e =>
            `<div class="it"><div>${esc(fde(e.date))}<div class="s">${esc(mName(mOf(e)))} · ${esc(e.start)}–${esc(e.end)}${e.pause ? ` · ${esc(e.pause)} min Pause` : ''}${e.bst0 != null && e.bst1 != null ? ` · Bst. ${f1(e.bst0)} → ${f1(e.bst1)}` : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v">${f1(shiftHours(e))} h${e.auto ? '<div class="s">automatisch</div>' : ''}<button class="x" data-eshift="${esc(e.id)}">ändern</button> <button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`
        )
        .join('')
    : '<div class="empty">Noch keine Schicht erfasst.</div>';
  const ml = mine('maint').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)),
    tn = id => (T.find(t => t.id === id) || { name: id }).name;
  $('#maintList').innerHTML = ml.length
    ? ml
        .slice(0, 200)
        .map(
          e =>
            `<div class="it"><div>${esc(tn(e.task))}<div class="s">${esc(fde(e.date))} ${esc(e.time || '')}${e.bst != null ? ' · ' + f1(e.bst) + ' Bst.' : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v"><button class="x" data-del="${esc(e.id)}">löschen</button></div></div>`
        )
        .join('')
    : '<div class="empty">Noch nichts eingetragen.</div>';
}
