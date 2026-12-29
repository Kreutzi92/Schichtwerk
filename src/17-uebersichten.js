// ======================================================================
// 17-uebersichten.js
// Reiter und Kacheln: Ansichten wechseln (showView), Kacheln (dtile), Geräte-Karten,
// Hilfe, große Schrift, Übersicht der Reiter (renderHub), Tanken, Abwesenheiten.
// ======================================================================

// ----- Übersichten: Start, Geräte, Gerät, Meine Zeit -----
const MAINV = ['start', 'geraete', 'zeit', 'verlauf'],
  SUBV = { gdetail: 'geraete', heute: 'gdetail', woche: 'gdetail', wartung: 'gdetail', einst: 'start' };
let curV = 'start';
function showView(v, dir) {
  const prev = curV;
  curV = v;
  const main = MAINV.includes(v) ? v : v === 'einst' ? '' : 'geraete';
  document.body.classList.toggle('on-start', !['heute', 'woche', 'wartung'].includes(v));
  document.body.classList.toggle('is-home', v === 'start');
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-selected', b.dataset.v === main));
  const ti = MAINV.indexOf(main),
    nt = document.querySelector('nav.tabs');
  if (nt) {
    nt.classList.toggle('noti', ti < 0);
    if (ti >= 0) nt.style.setProperty('--ti', ti);
  }
  if (ti >= 0) document.body.style.setProperty('--bgx', (1.5 - ti) * 3 + '%');
  document.querySelectorAll('main section').forEach(s => {
    s.hidden = s.id !== 'v-' + v;
    s.classList.remove('vin');
  });
  const sec = $('#v-' + v);
  if (sec && prev !== v) {
    if (dir == null) dir = MAINV.indexOf(v) >= MAINV.indexOf(prev) ? 1 : -1;
    sec.style.setProperty('--vx', (dir > 0 ? 40 : -40) + 'px');
    void sec.offsetWidth;
    sec.classList.add('vin');
    const gr = $('#greet');
    if (gr && v === 'start') {
      gr.style.setProperty('--vx', sec.style.getPropertyValue('--vx'));
      gr.classList.remove('vin');
      void gr.offsetWidth;
      gr.classList.add('vin');
    }
  }
  if (window.lockUpd) lockUpd();
  window.scrollTo(0, 0);
  renderHub();
}
const WDS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dtile = o =>
  `<button type="button" class="dt${o.cls ? ' ' + o.cls : ''}${o.val == null && !o.body ? ' slim' : ''}" ${o.attr || ''}><span class="k">${o.k}<i>${o.i || '›'}</i></span>${o.val != null ? `<span class="val ${o.vc || ''}">${o.val}</span>` : ''}${o.body || ''}${o.sub ? `<span class="sub">${o.sub}</span>` : ''}</button>`;
function mStats(m) {
  const td = dstr(new Date()),
    D = day(td, m.id),
    T = m.tasks || DEFAULT_TASKS,
    st = T.map(t => ({ t, s: taskState(t, m.id) }));
  const fu = all('fuel')
      .filter(e => mOf(e) === m.id)
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))),
    fb = fu.filter(e => e.bst != null).sort((a, b) => a.bst - b.bst);
  const r = run(),
    wd = all('day').filter(
      x => mOf(x) === m.id && x.date >= monday(td) && x.date <= addD(monday(td), 6)
    ).length;
  return {
    b: bstOf(m.id),
    n: chkN(m, D),
    nt: CHK(m).length,
    due: st.filter(x => x.s.due),
    next: st.filter(x => !x.s.due).sort((a, b) => b.s.p - a.s.p)[0],
    last: fu[0],
    cnt: fu.length,
    avg:
      fb.length > 1 && fb[fb.length - 1].bst > fb[0].bst
        ? fb.slice(1).reduce((s, e) => s + (amt(e) || 0), 0) / (fb[fb.length - 1].bst - fb[0].bst)
        : null,
    dmg: [...all('day').filter(x => mOf(x) === m.id && x.dmgFlag && !x.rep), ...dmgOpen(m.id)],
    here: !!(r && r.m === m.id),
    wd
  };
}
function mCard(m) {
  const s = mStats(m),
    cm = curM();
  return dtile({
    cls: 'wide' + (s.dmg.length || s.due.length ? ' alert' : '') + (s.here ? ' hl' : ''),
    attr: `data-gm="${esc(m.id)}"`,
    k:
      (s.here ? 'Hier sitze ich' : cm && cm.id === m.id ? 'Ausgewählt' : 'Gerät') +
      (m.fl ? ' · 👥 Betrieb' : ''),
    body: `<span class="mh"><span class="ic">${icon(m)}</span><span><b>${esc(m.name)}</b><span>${esc(m.model || m.typ || '')}</span></span></span>
    <span class="mk"><div><b>${s.b == null ? '–' : fU(m, s.b)}</b><span>${U(m)}</span></div><div>${offDay() ? '<b>frei</b>' : `<b class="${s.n === s.nt ? '' : 'neg'}">${s.n}/${s.nt}</b>`}<span>Kontrolle heute</span></div><div><b class="${s.due.length ? 'neg' : ''}">${s.due.length ? s.due.length + ' fällig' : 'ok'}</b><span>Wartung</span></div></span>`,
    sub: [
      s.last ? `Zuletzt getankt ${fde(s.last.date)} · ${f1(s.last.liter)} l` : 'Noch nicht getankt',
      s.dmg.length ? '<b class="neg">Schaden offen</b>' : ''
    ]
      .filter(Boolean)
      .join(' · ')
  });
}
const big = () => {
    try {
      return localStorage.getItem(LS + '-big') === '1';
    } catch (e) {
      return false;
    }
  },
  helpSeen = () => {
    try {
      return localStorage.getItem(LS + '-help') === '1';
    } catch (e) {
      return true;
    }
  };
function setBig(on) {
  try {
    on ? localStorage.setItem(LS + '-big', '1') : localStorage.removeItem(LS + '-big');
  } catch (e) {}
  document.body.classList.toggle('bigfont', on);
  const b = $('#bigFont');
  if (b) b.checked = on;
}
function helpView() {
  try {
    localStorage.setItem(LS + '-help', '1');
  } catch (e) {}
  const st = (n, t, s) =>
    `<div class="hstep"><b>${n}</b><div><div class="t">${t}</div><div class="s">${s}</div></div></div>`;
  openSheet(
    `<h2>So funktioniert die App</h2><form class="f">
  ${st(1, 'Morgens: Schicht starten', 'Auf <b>Start</b> den orangen Knopf „Schicht starten“ tippen.')}
  ${st(2, '„Zu tun heute“ abarbeiten', 'Betriebsstunden eintragen, Abfahrtskontrolle abhaken. Was erledigt ist, verschwindet von allein.')}
  ${st(3, 'Alles zum Gerät', 'Unten auf <b>Geräte</b> und das Gerät antippen: Tanken, Wartung, Schäden, Wochenbericht.')}
  ${st(4, 'Stunden & Urlaub', 'Unten auf <b>Zeit</b>: Woche, Gleitzeit, Urlaub, Dienstplan.')}
  ${st(5, 'Feierabend', '„Schicht beenden“ tippen. Fertig.')}
  <p class="note">Vertippt? Kein Problem – alles lässt sich später ändern: einfach den Tag antippen. Oben links (☰) findest du alles auf einen Blick.</p>
  <div class="row"><button type="button" class="btn ghost" id="hBig">${big() ? 'Normale Schrift' : 'Große Schrift'}</button><button type="button" class="btn y" data-close>Verstanden</button></div></form>`,
    () => {}
  );
  $('#hBig').onclick = () => {
    setBig(!big());
    $('#hBig').textContent = big() ? 'Normale Schrift' : 'Große Schrift';
  };
  render();
}
const nopay = () => {
  try {
    return localStorage.getItem(LS + '-nopay') === '1';
  } catch (e) {
    return false;
  }
};
function renderHub() {
  document.body.classList.toggle('nopay', nopay());
  document.body.classList.toggle('bigfont', big());
  {
    const hn = $('#hint');
    if (hn)
      hn.innerHTML = helpSeen()
        ? ''
        : `<div class="card hintc"><b>👋 Neu hier?</b><span>In einer Minute erklärt, wie die App funktioniert.</span><div class="row"><button class="btn y sm" data-nav="help">Kurz erklären</button><button class="btn ghost sm" data-hintx="1">Nicht nötig</button></div></div>`;
  }
  const M = machines(),
    cm = curM(),
    td = dstr(new Date()),
    c = zc(),
    I = istMap();
  document.querySelectorAll('.bkn').forEach(e => (e.textContent = cm ? cm.name : 'Gerät'));
  const gl = $('#gList');
  if (gl)
    gl.innerHTML =
      M.map(mCard).join('') +
      dtile({
        cls: 'wide',
        attr: 'data-nav="mach"',
        k: 'Neues Gerät',
        i: '＋',
        val: 'Gerät anlegen',
        sub: 'Bagger, Radlader, Dumper …'
      });
  const gd = $('#gDetail');
  if (gd) {
    if (!cm) gd.innerHTML = '<div class="card empty">Noch kein Gerät angelegt.</div>';
    else {
      const s = mStats(cm),
        id = esc(cm.id);
      gd.innerHTML = `<div class="gtitle"><span class="ic">${icon(cm)}</span><div><b class="gn">${esc(cm.name)}</b><span>${esc(cm.model || cm.typ || '')}${s.here ? ' · hier sitze ich' : ''}</span></div></div>
    ${run() && !s.here ? `<div class="gfoot"><button class="btn y" data-sitm="${id}">Laufende Schicht auf dieses Gerät setzen</button></div>` : ''}
    <div class="dash"><h2>Jeden Tag <small class="h2s">Kachel antippen</small></h2>
    ${dtile({ attr: 'data-hub="bst"', k: UL(cm), i: isKm(cm) ? '🛣' : '⏱', val: s.b == null ? '–' : fU(cm, s.b), sub: 'antippen zum Eintragen' })}
    ${offDay() ? dtile({ attr: `data-go="heute" data-gid="${id}"`, k: 'Kontrolle heute', i: '☀', val: 'frei', sub: 'heute keine täglichen Arbeiten' }) : dtile({ cls: s.n === s.nt ? '' : 'alert', attr: `data-go="heute" data-gid="${id}"`, k: 'Kontrolle heute', i: '✓', val: `${s.n}<small>/ ${s.nt}</small>`, vc: s.n === s.nt ? 'pos' : '', sub: s.n === s.nt ? 'alles geprüft' : 'antippen zum Abhaken' })}
    ${(() => {
      const fa = fuelAlert(cm.id);
      return dtile({
        cls: fa ? 'alert' : '',
        attr: 'data-hub="fuelv"',
        k: isE(cm) ? 'Laden' : 'Tanken',
        i: isE(cm) ? '⚡' : '⛽',
        val: s.last ? f1(amt(s.last)) + `<small>${aU(cm)}</small>` : '–',
        sub: fa
          ? `⚠ Verbrauch +${fa.pct} % (${consTxt(cm, fa.v)} statt ~${consTxt(cm, fa.med)})`
          : s.last
            ? `zuletzt ${fde(s.last.date)}${s.avg != null ? ' · Ø ' + consTxt(cm, s.avg) : ''}`
            : isE(cm)
              ? 'antippen zum Eintragen'
              : 'antippen zum Eintragen'
      });
    })()}
    ${(() => {
      const h = hands(cm.id)[0];
      return dtile({
        attr: `data-hand="${id}"`,
        k: 'Übergabe',
        i: '🤝',
        val: h ? fde(h.date) : '–',
        sub: h
          ? `${h.typ === 'ueber' ? 'an' : 'von'} ${esc(h.who || '–')} · ${esc(h.time || '')}`
          : 'an Kollegen übergeben'
      });
    })()}
    <h2>Bei Bedarf <small class="h2s">wenn nötig</small></h2>
    ${dtile({ cls: s.due.length ? 'alert' : '', attr: `data-go="wartung" data-gid="${id}"`, k: 'Wartung', i: '🔧', val: s.due.length ? s.due.length + ' fällig' : 'alles ok', vc: s.due.length ? 'neg' : '', sub: s.due.length ? esc(s.due.map(x => x.t.name).join(', ')) : s.next ? 'als Nächstes: ' + esc(s.next.t.name) : 'keine Erinnerungen' })}
    ${dtile({ attr: `data-go="woche" data-gid="${id}"`, k: 'Wochenbericht', i: '📄', val: 'KW ' + kw(td), sub: 'Woche ansehen & als PDF' })}
    ${dtile({ cls: s.dmg.length ? 'alert' : '', attr: `data-hub="dmg"`, k: 'Schäden', i: '⚠', val: s.dmg.length ? s.dmg.length + ' offen' : 'keine', vc: s.dmg.length ? 'neg' : '', sub: s.dmg.length ? 'noch nicht gemeldet' : 'Schaden melden mit Foto' })}
    ${(() => {
      const L = docs(cm.id);
      return dtile({
        attr: `data-docs="${id}"`,
        k: 'Anweisungen',
        i: '📋',
        val: L.length ? L.length + '' : '–',
        sub: L.length
          ? esc(
              L.slice(0, 2)
                .map(d => (d.nr ? 'Nr. ' + d.nr : d.title))
                .join(', ')
            ) + (L.length > 2 ? ' …' : '')
          : 'Aushänge als Foto speichern'
      });
    })()}
    </div>
    <div class="gfoot"><button class="btn ghost" data-medit="${id}">✎ Gerät bearbeiten</button></div>`;
    }
  }
  const sal = saldo(c, I),
    u = urlaub(c),
    mo = monday(td);
  let wi = 0,
    ws = 0;
  for (let i = 0; i < 7; i++) {
    const r = dayRow(addD(mo, i), c, I);
    wi += r.ist + r.cr;
    ws += sollD(addD(mo, i), c);
  }
  const ym = td.slice(0, 7),
    zs = zStart(c);
  let mi = 0,
    mdf = 0;
  for (let d = ym + '-01'; d <= td; d = addD(d, 1)) {
    if (!kIn(d, zs, I)) continue;
    const r = dayRow(d, c, I);
    mi += r.ist;
    mdf += r.diff;
  }
  const up = all('abs')
      .filter(a => a.date >= td && !FREI(a.typ))
      .sort((a, b) => a.date.localeCompare(b.date)),
    nx = up[0];
  const p7 = [...Array(7)]
    .map((_, i) => {
      const d = addD(td, i),
        a = absOn(d),
        pl = planOn(d),
        h = holName(d, c),
        sd = workD(d, c);
      const [cl, t] = a
        ? FREI(a.typ)
          ? ['f', a.typ === 'Sonntag' ? 'So.' : 'frei']
          : ['a', ABK[a.typ] || a.typ]
        : h
          ? ['f', 'Feiert.']
          : pl || sd
            ? ['w', plLbl(pl)]
            : ['f', 'frei'];
      return `<span class="${cl}">${WDS[pdate(d).getDay()]}<b>${esc(String(t))}</b></span>`;
    })
    .join('');
  const zd = $('#zDash');
  if (zd) {
    const fw = c.mod6 ? freeOf(mo) : undefined;
    zd.innerHTML = [
      '<h2>Konto &amp; Urlaub</h2>',
      dtile({
        attr: 'data-hub="konto"',
        k: 'Zeitkonto',
        i: '⏳',
        val: fh(sal),
        vc: sal < -0.004 ? 'neg' : 'pos',
        sub: (() => {
          const g = gInfo(c, I);
          return g.lv
            ? (g.lv > 1 ? '⚠ ' : '') + 'Prognose ' + fh(g.fc) + ' · Grenze +' + g.mx
            : 'Gleitzeit Plus/Minus · antippen';
        })()
      }),
      dtile({
        attr: 'data-hub="konto"',
        k: 'Diesen Monat',
        i: '📅',
        val: hm(mi) + '<small>h</small>',
        sub: `${mdf >= -0.004 ? 'Überstunden' : 'Minus'} ${fh(mdf)}`
      }),
      dtile({
        attr: 'data-hub="absv"',
        k: 'Urlaub',
        i: '🌴',
        val: f1(u.rest) + '<small>Tage frei</small>',
        sub: nx ? `nächster: ${fde(nx.date)} · ${esc(nx.typ)}` : `${f1(u.t)} genommen · ${f1(u.pl)} geplant`
      }),
      dtile({
        attr: 'data-nav="shift"',
        k: 'Schicht vergessen?',
        i: '＋',
        val: 'Eintragen',
        sub: 'Tag & Uhrzeit eintragen'
      }),
      '<h2>Monatsbericht</h2>',
      (() => {
        const ym = mnDefault(),
          L = locks()[ym],
          nowYm = td.slice(0, 7);
        return dtile({
          cls: 'wide',
          attr: 'data-nav="mn"',
          k: 'Monatsbericht',
          i: L ? '🔒' : '📄',
          val: pdate(ym + '-01').toLocaleDateString('de-DE', { month: 'long' }),
          sub: L
            ? 'abgeschlossen – PDF für den Vorgesetzten'
            : ym < nowYm
              ? 'jetzt abschließen & an den Vorgesetzten'
              : 'läuft noch – Vorschau möglich'
        });
      })(),
      '<h2>Planung</h2>',
      dtile({
        cls: 'wide',
        attr: 'data-nav="plan"',
        k: 'Dienstplan · nächste 7 Tage',
        i: '📷',
        body: `<span class="plan7">${p7}</span>`,
        sub: 'Foto vom Plan einlesen'
      }),
      c.mod6
        ? dtile({
            attr: 'data-nav="frei"',
            k: 'Freier Tag',
            i: '☀',
            val: fw
              ? WDS[pdate(fw).getDay()] + ' ' + pdate(fw).getDate() + '.'
              : fw === null
                ? 'keiner'
                : 'wählen',
            sub: 'diese Woche'
          })
        : '',
      '<h2>Meine Angaben</h2>',
      dtile({
        attr: 'data-nav="set"',
        k: 'Arbeitszeit',
        i: '⏱',
        val: f1(c.wh) + '<small>h/Woche</small>',
        sub: `${esc(c.sb)}–${esc(c.se)} · ${c.sp} min Pause`
      }),
      dtile({
        attr: 'data-nav="eintritt"',
        k: 'Im Betrieb seit',
        i: '🏢',
        val: c.eintritt
          ? pdate(c.eintritt).toLocaleDateString('de-DE', { month: 'short', year: 'numeric' })
          : '–',
        sub: c.eintritt ? esc(tenure(c.eintritt) || 'unter 1 Monat') : 'Eintrittsdatum eintragen'
      }),
      nopay()
        ? ''
        : dtile({
            attr: 'data-nav="pay"',
            k: 'Gehalt',
            i: '💶',
            val: 'Tarif',
            sub: 'Einstufung, Gruppe, Stufe'
          })
    ].join('');
  }
  const zw = $('#zWeek'),
    st = $('#zeitCard .wstrip');
  if (zw)
    zw.innerHTML =
      (st ? st.outerHTML : '') + `<p class="note" style="margin:8px 0 0">Tag antippen zum Bearbeiten</p>`;
  const sd = $('#sDash');
  if (sd) {
    sd.innerHTML = [
      dtile({
        attr: 'data-hub="konto"',
        k: 'Zeitkonto',
        i: '±',
        val: fh(sal),
        vc: sal < -0.004 ? 'neg' : 'pos',
        sub: `Woche ${hm(wi)} / ${hm(ws)} h`
      }),
      dtile({
        attr: 'data-hub="absv"',
        k: 'Urlaub',
        i: '🌴',
        val: f1(u.rest) + '<small>frei</small>',
        sub: nx ? `nächster: ${fde(nx.date)}` : 'nichts geplant'
      }),
      cm
        ? mCard(cm)
        : dtile({ cls: 'wide', attr: 'data-nav="mach"', k: 'Gerät', i: '＋', val: 'Gerät anlegen' }),
      dtile({
        cls: 'wide',
        attr: 'data-nav="plan"',
        k: 'Nächste 7 Tage',
        i: '📷',
        body: `<span class="plan7">${p7}</span>`
      })
    ].join('');
  }
}
function fuelView() {
  const m = curM();
  if (!m) return machForm();
  const s = mStats(m),
    fu = all('fuel')
      .filter(e => mOf(e) === m.id)
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  openSheet(
    `<h2>${isE(m) ? 'Laden' : 'Tanken'} · ${esc(m.name)}</h2><form class="f"><div class="zs"><div><span>Zuletzt</span><b>${s.last ? f1(amt(s.last)) + ' ' + aU(m) : '–'}</b></div><div><span>Ø Verbrauch</span><b style="font-size:18px">${s.avg != null ? consTxt(m, s.avg) : '–'}</b></div><div><span>${isE(m) ? 'Ladungen' : 'Tankungen'}</span><b>${s.cnt}</b></div></div>
  <div class="card list" style="margin:0">${
    fu
      .slice(0, 30)
      .map(
        e =>
          `<div class="it"><div>${esc(fde(e.date))} ${esc(e.time || '')}<div class="s">${e.bst != null ? 'bei ' + fU(m, e.bst) + ' ' + U(m) : ''}${e.soc != null ? ' · Akku ' + Math.round(e.soc) + ' %' : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="v">${e.kwh != null ? f1(e.kwh) + ' kWh' : (isKm(m) ? '' : 'HVO ') + f1(e.liter) + ' l'}${e.adblue ? `<br>AdBlue ${f1(e.adblue)} l` : ''}</div></div>`
      )
      .join('') || `<div class="empty">${isE(m) ? 'Noch nicht geladen.' : 'Noch nicht getankt.'}</div>`
  }</div>
  <div class="row"><button type="button" class="btn y" id="fvAdd">${isE(m) ? '⚡ Laden eintragen' : '⛽ Tanken eintragen'}</button></div></form>`,
    () => {}
  );
  $('#fvAdd').onclick = fuelForm;
}
function absView() {
  const c = zc(),
    u = urlaub(c),
    td = dstr(new Date()),
    y = td.slice(0, 4),
    L = all('abs')
      .filter(a => a.date >= y + '-01-01' && !FREI(a.typ))
      .sort((a, b) => a.date.localeCompare(b.date));
  const fut = L.filter(a => a.date >= td),
    past = L.filter(a => a.date < td)
      .reverse()
      .slice(0, 15);
  const row = a =>
    `<div class="it"><div>${esc(fde(a.date))}<div class="s">${esc(a.typ)}${a.half ? ' · halber Tag' : ''}</div></div><div class="v"><button type="button" class="x" data-avdel="${esc(a.date)}">entfernen</button></div></div>`;
  openSheet(
    `<h2>Urlaub & Abwesenheit</h2><form class="f"><div class="zs"><div><span>Anspruch ${y}</span><b>${f1(u.ul + (c.rest || 0))}</b></div><div><span>Genommen</span><b>${f1(u.t)}</b></div><div><span>Noch frei</span><b class="pos">${f1(u.rest)}</b></div></div>
  <h3>Geplant</h3><div class="card list" style="margin:0">${fut.map(row).join('') || '<div class="empty">Nichts geplant.</div>'}</div>
  ${past.length ? `<h3>Vergangen</h3><div class="card list" style="margin:0">${past.map(row).join('')}</div>` : ''}
  <div class="row"><button type="button" class="btn y" id="avAdd">＋ Urlaub / Abwesenheit eintragen</button><button type="button" class="btn" id="avKr">🤒 Krankmeldung</button></div></form>`,
    () => {}
  );
  $('#avAdd').onclick = () => absForm();
  $('#avKr').onclick = () => krankView();
  sheet.querySelectorAll('[data-avdel]').forEach(b =>
    b.addEventListener('click', () => {
      const d = b.dataset.avdel,
        o = S.get('a-' + d);
      del('a-' + d);
      render();
      absView();
      toast('Entfernt', () => {
        put(o, true);
        render();
      });
    })
  );
}
