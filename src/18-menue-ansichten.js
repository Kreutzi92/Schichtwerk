// ======================================================================
// 18-menue-ansichten.js
// Unterseiten aus dem Menü: Schichten, Dienstplan-Wochen, Arbeitszeit, Eintritt, Gehalt,
// Geräte, Wartungsaufgaben.
// ======================================================================

// ----- Übersichten für die Menüpunkte -----
const ovRow = (l, v, attr) => `<div class="it"${attr || ''}><div>${l}</div><div class="v">${v}</div></div>`;
function shiftsView() {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    mo = monday(td);
  let wi = 0,
    ws = 0;
  for (let i = 0; i < 7; i++) {
    const r = dayRow(addD(mo, i), c, I);
    wi += r.ist + r.cr;
    ws += sollD(addD(mo, i), c);
  }
  const from = addD(td, -27),
    L = all('shift')
      .filter(e => e.date >= from && e.date <= td)
      .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  const by = {};
  for (const e of L) (by[e.date] = by[e.date] || []).push(e);
  const rows = Object.keys(by)
    .sort()
    .reverse()
    .map(d => {
      const r = dayRow(d, c, I);
      return `<button type="button" class="it" data-dedit="${d}" style="width:100%;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer"><div>${esc(fde(d))}<div class="s">${by[
        d
      ]
        .sort((a, b) => a.start.localeCompare(b.start))
        .map(
          e => esc(e.start + '–' + e.end) + (e.m ? ' · ' + esc(mName(e.m)) : '') + (e.auto ? ' · auto' : '')
        )
        .join(
          '\n'
        )}</div></div><div class="v">${hm(r.ist)} h<br><span class="${r.diff < -0.004 ? 'neg' : 'pos'}" style="font-weight:500">${fh(r.diff)}</span></div></button>`;
    })
    .join('');
  openSheet(
    `<h2>Schichten</h2><form class="f"><div class="zs"><div><span>Diese Woche</span><b>${hm(wi)}</b></div><div><span>Soll Woche</span><b>${hm(ws)}</b></div><div><span>Gleitzeit</span><b class="${saldo(c, I) < -0.004 ? 'neg' : 'pos'}">${fh(saldo(c, I))}</b></div></div>
  <h3>Letzte 4 Wochen</h3><div class="card list" style="margin:0">${rows || '<div class="empty">Noch keine Schichten in den letzten 4 Wochen.</div>'}</div>
  <p class="note">Tag antippen zum Ansehen oder Ändern.</p>
  <div class="row"><button type="button" class="btn y" id="svAdd">＋ Schicht nachtragen</button><button type="button" class="btn ghost" id="svK">Zeitkonto</button></div></form>`,
    () => {}
  );
  $('#svAdd').onclick = () =>
    shiftForm({ add: 1, date: td, start: c.sb, end: seD(c, td), pause: c.sp, m: (curM() || {}).id });
  $('#svK').onclick = kontoView;
}
let pvOff = 0;
function planView(off) {
  if (off != null) pvOff = off;
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    mo0 = addD(monday(td), 7 * pvOff),
    WS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const P = all('plan'),
    A = all('abs');
  const last = [...P.map(x => x.date), ...A.map(x => x.date)]
    .filter(d => d >= td)
    .sort()
    .pop();
  const nW = Math.max(2, Math.min(6, last ? Math.floor((pdate(monday(last)) - pdate(mo0)) / 6048e5) + 1 : 2));
  const cell = d => {
    const a = absOn(d),
      pl = planOn(d),
      h = holName(d, c),
      ist = I[d] || 0,
      isT = d === td,
      sd = workD(d, c);
    let t, cl;
    if (a) {
      t = a.typ === 'Frei' ? 'frei' : ABK[a.typ] || a.typ;
      cl = FREI(a.typ) ? 'f' : 'a';
    } else if (h) {
      t = 'Feiert.';
      cl = 'f';
    } else if (pl) {
      t = plLbl(pl);
      cl = 'w';
    } else if (sd) {
      t = 'Arbeit';
      cl = 'w o';
    } else {
      t = '–';
      cl = 'f';
    }
    return `<button type="button" class="pc ${cl}${isT ? ' t' : ''}${d < td ? ' past' : ''}" data-dedit="${d}"><small>${WS[(pdate(d).getDay() + 6) % 7]} ${pdate(d).getDate()}.</small><b>${esc(t)}</b>${ist ? `<small>${hm(ist)} h</small>` : ''}</button>`;
  };
  let weeks = '';
  for (let w = 0; w < nW; w++) {
    const mo = addD(mo0, 7 * w),
      kw = isoWeek(mo);
    weeks += `<h3>KW ${kw} · ${pdate(mo).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}–${pdate(addD(mo, 6)).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}${w === 0 && pvOff === 0 ? ' · diese Woche' : ''}</h3><div class="pgrid">${[0, 1, 2, 3, 4, 5, 6].map(i => cell(addD(mo, i))).join('')}</div>`;
  }
  const fut = [...Array(60)].map((_, i) => addD(td, i + 1));
  const nxW = fut.find(d => planOn(d) || (!absOn(d) && workD(d, c))),
    nxF = fut.find(d => {
      const a = absOn(d);
      return (a && a.typ !== 'Krank') || (!workD(d, c) && !planOn(d));
    });
  const gl = A.filter(a => a.date >= td && a.typ === 'Gleittag').length,
    ul = A.filter(a => a.date >= td && a.typ === 'Urlaub').length;
  const imp = P.length || A.some(a => a.typ === 'Sonntag');
  openSheet(
    `<div class="daynav" style="margin:0"><button type="button" class="btn ghost sm" data-pw="-1" aria-label="Früher">‹</button><h2 style="margin:0;text-align:center">Dienstplan</h2><button type="button" class="btn ghost sm" data-pw="1" aria-label="Später">›</button></div>
  <form class="f"><div class="zs"><div><span>Nächster Arbeitstag</span><b style="font-size:18px">${nxW ? esc(fde(nxW).slice(0, 10)) : '–'}</b><small>${nxW && planOn(nxW) ? (planOn(nxW).m && S.get(planOn(nxW).m) ? esc(mName(planOn(nxW).m)) : planOn(nxW).ein && EINS[planOn(nxW).ein] ? esc(EINS[planOn(nxW).ein]) : '') : ''}</small></div><div><span>Nächster freier Tag</span><b style="font-size:18px">${nxF ? esc(fde(nxF).slice(0, 10)) : '–'}</b></div><div><span>Geplant</span><b style="font-size:18px">${ul} U · ${gl} G</b><small>Urlaub · Gleittage</small></div></div>
  ${imp ? '' : '<div class="note">Noch kein Dienstplan übernommen – lade ein Foto hoch, dann siehst du ihn hier.</div>'}
  ${weeks}
  <div class="plg"><span class="pc w"></span>Arbeit <span class="pc f"></span>frei / Sonntag <span class="pc a"></span>Urlaub, Gleittag, Krank</div>
  <div class="row"><button type="button" class="btn y" id="pvFoto">📷 Neuen Dienstplan per Foto</button>${pvOff ? '<button type="button" class="btn ghost" data-pw="0">Heute</button>' : ''}</div></form>`,
    () => {}
  );
  $('#pvFoto').onclick = rosterForm;
  sheet
    .querySelectorAll('[data-pw]')
    .forEach(b =>
      b.addEventListener('click', () => planView(+b.dataset.pw === 0 ? 0 : pvOff + +b.dataset.pw))
    );
}
function isoWeek(s) {
  const d = pdate(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}
function zeitView() {
  const c = zc(),
    WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    days = c.mod6
      ? 'Mo–Sa laut Dienstplan'
      : [1, 2, 3, 4, 5, 6, 0]
          .filter(d => c.days.includes(d))
          .map(d => WD[d])
          .join(', ');
  openSheet(
    `<h2>Arbeitszeit</h2><form class="f"><div class="zs"><div><span>Vertrag</span><b>${f1(c.wh)} h</b><small>pro Woche</small></div><div><span>Soll pro Tag</span><b>${hm(perDay(c))}</b></div><div><span>Tagesdienst</span><b>${hm(Math.max(0, (tmin(c.se) - tmin(c.sb) - (c.sp || 0)) / 60))}</b><small>${esc(c.sb)}–${esc(c.se)}</small></div></div>
  <div class="card list" style="margin:0">${ovRow('Soll-Rechnung', monat(c) ? 'Monats-Soll (Mo–Fr, TVöD)' : 'nur geplante Arbeitstage')}${ovRow('Arbeitstage', esc(days))}${ovRow('Kommen / Gehen', esc((c.sb || '–') + ' – ' + (c.se || '–')))}${c.mod6 || c.days.includes(6) ? ovRow('Samstag', esc((c.sb || '–') + ' – ' + (c.sse || c.se))) : ''}${ovRow('Pause', `${c.sp || 0} min${c.ps ? ' ab ' + esc(c.ps) : ''} · in der Stempelzeit enthalten`)}${ovRow('Automatische Schicht', c.auto ? 'an' : 'aus')}${ovRow('Feiertage', c.fs === 'NRW' ? 'NRW' : 'keine')}${ovRow('Zeitkonto ab', c.start ? esc(fde(c.start)) : 'erste Schicht')}${ovRow('Startsaldo', fh(c.s0 || 0) + ' h')}</div>
  <div class="row"><button type="button" class="btn y" id="zvEd">Bearbeiten</button><button type="button" class="btn ghost" id="zvK">Zeitkonto</button></div></form>`,
    () => {}
  );
  $('#zvEd').onclick = () => zeitSet();
  $('#zvK').onclick = kontoView;
}
function eintrittView() {
  const c = zc(),
    e = c.eintritt;
  if (!e) return eintrittForm();
  const y = String(new Date().getFullYear()),
    s = payStats(),
    P = pc();
  openSheet(
    `<h2>Im Betrieb seit</h2><form class="f"><div class="zs"><div><span>Eintritt</span><b style="font-size:18px">${esc(pdate(e).toLocaleDateString('de-DE'))}</b></div><div><span>Dabei seit</span><b style="font-size:18px">${esc(tenure(e) || 'unter 1 Monat')}</b></div><div><span>Urlaub ${y}</span><b>${f1(ulYear(c, y))}</b><small>Tage${e.slice(0, 4) === y ? ' (anteilig)' : ''}</small></div></div>
  <div class="card list" style="margin:0">${ovRow('Zeitkonto zählt Soll ab', esc(pdate(e).toLocaleDateString('de-DE')))}${P && P.eg ? ovRow('Einstufung', `E ${esc(P.eg)} · Stufe ${P.stufe}`) : ''}${s && s.next ? ovRow('Nächste Stufe', s.next.months <= 0 ? `Stufe ${s.next.stufe} erreicht` : `Stufe ${s.next.stufe} in ${s.next.months} ${s.next.months === 1 ? 'Monat' : 'Monaten'}`) : ''}</div>
  <div class="row"><button type="button" class="btn y" id="evEd">Bearbeiten</button></div></form>`,
    () => {}
  );
  $('#evEd').onclick = eintrittForm;
}
function payView() {
  const P = pc(),
    s = payStats();
  if (!P || !P.brutto || !s) return payForm();
  const nx = s.next;
  openSheet(
    `<h2>Gehalt &amp; Einstufung</h2><form class="f"><div class="zs"><div><span>Einstufung</span><b>${P.eg ? 'E ' + esc(P.eg) : '–'}</b><small>Stufe ${P.stufe} · ${esc(P.tarif)}</small></div><div><span>Monat geschafft</span><b>${Math.round(s.pct)} %</b></div><div><span>Nächste Stufe</span><b>${nx ? (nx.months <= 0 ? 'jetzt' : nx.months + ' M.') : P.stufe >= 6 ? 'Ende' : '–'}</b><small>${nx ? 'Stufe ' + nx.stufe + (nx.pct ? ` · +${nx.pct.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %` : '') : ''}</small></div></div>
  <button type="button" class="card" id="pvShow" style="width:100%;margin:0;text-align:left;color:inherit;font:inherit;cursor:pointer"><b>Beträge anzeigen</b><div class="s note" id="pvAmt" style="margin:4px 0 0">Tippen zum Anzeigen · ••••</div></button>
  <p class="note">Schätzung, keine Gehaltsabrechnung. Samstagszuschlag nach § 8 TVöD (20 % für 13–21 Uhr, Basis Stufe 3) – ohne Gewähr, mit der ersten Abrechnung abgleichen. Beträge verschwinden nach 15 Sekunden wieder.</p>
  <div class="row"><button type="button" class="btn y" id="pyEd">Bearbeiten</button></div></form>`,
    () => {}
  );
  $('#pyEd').onclick = payForm;
  let tm = 0;
  $('#pvShow').onclick = () => {
    const v = $('#pvAmt');
    if (v.dataset.o) {
      delete v.dataset.o;
      v.textContent = 'Tippen zum Anzeigen · ••••';
      return;
    }
    v.dataset.o = 1;
    v.innerHTML = `Tabelle + Zulagen: <b>${eur(s.G)}</b> brutto/Monat${s.netQ ? ` · ca. ${eur(s.G * s.netQ)} netto` : ''}<br>Bisher diesen Monat: <b>${eur(s.earned)}</b> brutto${s.netQ ? ` · ${eur(s.earned * s.netQ)} netto` : ''}${s.angH ? `<br>Angeordnete Mehrarbeit: ${hm(s.angH)} h – falls ausgezahlt ca. ${eur(s.angH * (s.P.brutto / ((zc().wh || 39) * 4.348) + (s.rate / 0.2) * 0.3))} brutto inkl. 30 % Zuschlag` : ''}${s.satH ? `<br>davon Samstagszuschlag: ${eur(s.zus)} (${hm(s.satH)} h × 20 %, geschätzt)` : ''}<br>Heute: +${eur(s.today * (s.netQ || 1))}${s.netQ ? ' netto' : ' brutto'}`;
    clearTimeout(tm);
    tm = setTimeout(() => {
      if (v.isConnected) {
        delete v.dataset.o;
        v.textContent = 'Tippen zum Anzeigen · ••••';
      }
    }, 15000);
  };
}
function machView() {
  const M = machines();
  if (!M.length) return machForm();
  openSheet(
    `<h2>Meine Geräte</h2><form class="f"><div class="card list" style="margin:0">${M.map(m => {
      const s = mStats(m);
      return `<div class="it"><div><b>${esc(m.name)}</b>${s.here ? ' <span class="pos" style="font-size:13px">· du sitzt drauf</span>' : ''}<div class="s">${esc(m.model || m.typ || '')}${s.b != null ? ' · ' + f1(s.b) + ' Bst.' : ''}${s.due.length ? ` · <span class="neg">${s.due.length} fällig</span>` : ' · Wartung ok'}${s.dmg.length ? ` · <span class="neg">${s.dmg.length} Schaden</span>` : ''}</div></div><div class="v" style="display:grid;gap:6px"><button type="button" class="btn ghost sm" data-mvo="${esc(m.id)}">Öffnen</button><button type="button" class="btn ghost sm" data-mve="${esc(m.id)}">Bearbeiten</button></div></div>`;
    }).join('')}</div>
  <div class="row"><button type="button" class="btn y" id="mvAdd">＋ Gerät hinzufügen</button></div></form>`,
    () => {}
  );
  $('#mvAdd').onclick = () => machForm();
  sheet
    .querySelectorAll('[data-mve]')
    .forEach(b => b.addEventListener('click', () => machForm(b.dataset.mve)));
  sheet.querySelectorAll('[data-mvo]').forEach(b =>
    b.addEventListener('click', () => {
      closeSheet();
      setCur(b.dataset.mvo);
      showView('gdetail', 1);
    })
  );
}
function tasksView() {
  const m = curM();
  if (!m) return machForm();
  const st = tasks()
    .map(t => ({ t, s: taskState(t, m.id) }))
    .sort((a, b) => b.s.p - a.s.p);
  openSheet(
    `<h2>Wartung · ${esc(m.name)}</h2><form class="f"><div class="zs"><div><span>Fällig</span><b class="${st.some(x => x.s.due) ? 'neg' : 'pos'}">${st.filter(x => x.s.due).length}</b></div><div><span>Intervalle</span><b>${st.length}</b></div><div><span>${isKm(m) ? 'km-Stand' : 'Betriebsstd.'}</span><b>${bstOf(m.id) != null ? fU(m, bstOf(m.id)) : '–'}</b>${bstRate(m.id) ? `<small>Ø ${fU(m, bstRate(m.id))} ${U(m)} pro Arbeitstag</small>` : ''}</div></div>
  <div class="card list" style="margin:0">${st.map(({ t, s }) => `<div class="it"><div><b>${esc(t.name)}</b><div class="s">${esc(s.txt || '')}</div><div style="height:5px;border-radius:9px;background:var(--line);margin-top:6px;overflow:hidden"><div style="height:100%;width:${Math.round(Math.min(1, s.p || 0) * 100)}%;background:${s.due ? 'var(--red)' : s.p > 0.8 ? 'var(--y)' : 'var(--ok)'}"></div></div></div><div class="v">${s.due ? '<span class="neg">fällig</span>' : s.p != null ? Math.round(s.p * 100) + ' %' : ''}</div></div>`).join('') || '<div class="empty">Keine Intervalle.</div>'}</div>
  <div class="row"><button type="button" class="btn y" id="tvEd">Intervalle bearbeiten</button>${machines().length > 1 ? '<button type="button" class="btn ghost" id="tvM">Anderes Gerät</button>' : ''}</div></form>`,
    () => {}
  );
  $('#tvEd').onclick = tasksForm;
  const o = $('#tvM');
  if (o) o.onclick = machView;
}
