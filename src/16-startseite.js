// ======================================================================
// 16-startseite.js
// Startseite: Daten fürs Sperrbildschirm-Widget (wsumPut), Begrüßung mit Ring (renderGreet),
// Pausenfrage, Übersicht (renderDash).
// ======================================================================

// ----- Sperrbildschirm-Widget (Scriptable): kleine Zusammenfassung, nur wenn ein Widget-Schlüssel existiert -----
function wsumPut(c, I, td, r, runToday, weekDone, weekSoll) {
  if (!me || !lsg(LS + '-wtok')) return;
  const nx = [];
  for (let i = 0; i < 8; i++) {
    const d = addD(td, i),
      o = i === 0 && runToday ? false : offDay(d);
    const p = S.get('pl-' + d);
    nx.push({
      d,
      w: !o && !!workD(d, c),
      t: typeof o === 'string' ? o : '',
      m: p && p.m && S.get(p.m) ? mName(p.m) : ''
    });
  }
  const tl = (TODO || [])
    .filter(x => x[4] !== 'off')
    .map(x => String(x[1]).slice(0, 60))
    .slice(0, 3);
  const o = {
    id: 'wsum',
    kind: 'wsum',
    v: 1,
    auto: !!c.auto,
    sb: c.sb || '',
    se: c.se || '',
    sse: zc().sse || '',
    ps: c.ps || '',
    sp: c.sp || 0,
    run: runToday
      ? { start: r.start, pm: r.pm || 0, ps: r.ps || null, auto: !!r.auto, m: r.m ? mName(r.m) : '' }
      : null,
    done: Math.round((I[td] || 0) * 60),
    soll: Math.round(sollD(td, c) * 60),
    wk: Math.round(weekDone * 60),
    wks: Math.round(weekSoll * 60),
    sal: Math.round(saldo(c, I) * 60),
    todo: tl.length ? (TODO || []).filter(x => x[4] !== 'off').length : 0,
    tl,
    nx,
    day: td
  };
  const old = S.get('wsum'),
    k = x => x && JSON.stringify({ ...x, ts: 0 });
  if (k(old) !== k(o)) put({ ...o, ts: Date.now() }, true);
}
function renderGreet() {
  const el = $('#greet');
  if (!el) return;
  const c = cD(zc(), dstr(new Date())),
    now = new Date(),
    h = now.getHours(),
    td = dstr(now),
    nm = h * 60 + now.getMinutes(),
    r = run(),
    nmn = c.name || (typeof me !== 'undefined' && me && me.email ? '' : '');
  const hi =
      h < 5 ? 'Hallo' : h < 11 ? 'Guten Morgen' : h < 14 ? 'Hallo' : h < 18 ? 'Guten Tag' : 'Guten Abend',
    aT = absOn(td),
    hT = holName(td, c),
    tdS = all('shift').filter(e => e.date === td),
    tot = tdS.reduce((x, y) => x + shiftHours(y), 0);
  let sub = '';
  if (r && dstr(new Date(r.start)) === td) {
    if (r.ps) {
      const pe = c.ps && r.apAuto ? tmin(c.ps) + c.sp - nm : 0;
      sub = `Genieß deine Pause${pe > 0 ? ` – noch ${pe} min` : ''}. ☕`;
    } else {
      const left = tmin(c.se) - nm;
      sub = `Seit ${tstr(new Date(r.start))} Uhr dabei.${left > 0 ? ` Feierabend um ${esc(c.se)}.` : ' Feierabend war um ' + esc(c.se) + ' – denk an den Feierabend-Check.'}`;
    }
  } else if (tdS.length)
    sub = `Feierabend! Heute ${hm(tot)} h erfasst.${pdate(td).getDay() === (c.mod6 ? 6 : 5) ? ' Schönes Wochenende!' : ' Bis morgen.'}`;
  else if (aT)
    sub =
      aT.typ === 'Frei'
        ? 'Heute ist dein freier Tag – genieß ihn!'
        : aT.typ === 'Krank'
          ? 'Gute Besserung!'
          : aT.typ === 'Urlaub'
            ? 'Schönen Urlaub!'
            : `Heute: ${esc(aT.typ)}.`;
  else if (hT) sub = `Heute ist ${esc(hT)} – genieß den freien Tag!`;
  else if (!workD(td, c)) sub = 'Heute ist kein Arbeitstag. Schönes Wochenende!';
  else if (c.setup && nm < tmin(c.sb))
    sub = `Heute geht's um ${esc(c.sb)} Uhr los.${c.auto ? ' Die Schicht startet automatisch.' : ''}`;
  else sub = 'Die Schicht läuft noch nicht. Unten auf „Schicht starten“ tippen.';
  // Rückfrage Pause
  let q = '';
  const tgt =
    r && r.auto && r.apAuto && !r.pc && dstr(new Date(r.start)) === td && !r.ps
      ? r
      : (() => {
          const e = S.get('sa-' + td);
          return e && e.auto && !e.pc && e.pause > 0 ? e : null;
        })();
  if (tgt && c.ps && nm >= tmin(c.ps) + c.sp)
    q = `<div class="gq"><b>Hast du heute deine Pause gemacht?</b><div class="note" style="margin:-4px 0 8px">Eingetragen sind ${tgt.kind === 'run' ? Math.round(pauseMs(tgt) / 60000) : tgt.pause} min ab ${esc(c.ps)}.</div><div class="gb"><button class="btn y" data-pq="ja">Ja</button><button class="btn ghost" data-pq="nein">Nein</button><button class="btn ghost" data-pq="anders">Andere Zeit</button></div></div>`;
  if (!q) {
    const gm = machines().find(
      m =>
        !['LKW', 'Brecher'].includes(m.typ) &&
        (m.tasks || []).some(t => t.id === 'greif' && (t.wd == null || t.wd === '') && t.mode !== 'bst')
    );
    if (gm)
      q = `<div class="gq"><b>An welchem Tag schmierst du den Greifer ab?</b><div class="note" style="margin:-4px 0 8px">${esc(gm.name)}${gm.model ? ' · ' + esc(gm.model) : ''} – dann erinnert dich die App jede Woche an diesem Tag.</div><div class="gb" style="display:grid;grid-template-columns:repeat(3,1fr)">${[1, 2, 3, 4, 5, 6].map(i => `<button class="btn ghost" data-gw="${i}" data-gm="${esc(gm.id)}">${WDL[i].slice(0, 2)}</button>`).join('')}</div><div class="row" style="margin-top:6px"><button class="lnk" data-gw="bst" data-gm="${esc(gm.id)}">nach Betriebsstunden</button><button class="lnk" data-gw="none" data-gm="${esc(gm.id)}">kein Greifer</button></div></div>`;
  }
  const nOpen = $('#todo') ? $('#todo').querySelectorAll('.td').length : 0;
  const I = istMap(),
    lv = liveH(),
    istT = (I[td] || 0) + lv,
    sollT = sollD(td, c),
    mo = monday(td);
  let wi = lv,
    ws = 0;
  for (let i = 0; i < 7; i++) {
    const d = addD(mo, i),
      rr = dayRow(d, c, I);
    wi += rr.ist + rr.cr;
    ws += sollD(d, c);
  }
  const sal = saldo(c, I) + (lv && !I[td] && lv > sollT ? lv - sollT : 0),
    left = tmin(c.se) - nm,
    runToday = r && dstr(new Date(r.start)) === td;
  const ende = runToday
    ? left > 0
      ? { b: esc(c.se), s: 'noch ' + hm(left / 60) + ' h' }
      : { b: 'jetzt', s: 'Schicht beenden' }
    : tdS.length
      ? { b: esc(tdS[tdS.length - 1].end), s: 'erledigt' }
      : sollT || workD(td, c)
        ? { b: esc(c.se), s: 'geplant' }
        : { b: 'frei', s: 'heute' };
  wsumPut(c, I, td, r, runToday, wi - lv, ws);
  const st = tdS.length ? tdS[0].start : null,
    s0 = runToday ? new Date(r.start).getHours() * 60 + new Date(r.start).getMinutes() : tmin(c.sb),
    e0 = tmin(c.se),
    off = !runToday && !tdS.length && (aT || hT || !(sollT || workD(td, c)));
  const R = runToday
    ? {
        p: (nm - s0) / Math.max(1, e0 - s0),
        b: left > 0 ? hm(left / 60) : 'jetzt',
        s: left > 0 ? 'bis Feierabend' : 'Feierabend!',
        h: r.ps ? 'Pause.<br>Durchatmen.' : left > 0 ? 'Läuft.' : 'Geschafft.<br>Ab nach Hause.'
      }
    : tdS.length
      ? { p: 1, b: hm(tot), s: 'Stunden heute', h: 'Feierabend.<br>Stark gemacht.' }
      : off
        ? {
            p: 0,
            b: 'frei',
            s: 'heute',
            h:
              aT && aT.typ === 'Urlaub'
                ? 'Urlaub.<br>Abschalten.'
                : aT && aT.typ === 'Krank'
                  ? 'Gute<br>Besserung.'
                  : 'Heute frei.<br>Genieß es.'
          }
        : nm < tmin(c.sb)
          ? { p: 0, b: esc(c.sb), s: 'Schichtbeginn', h: 'Bereit für<br>heute?' }
          : { p: 0, b: '0:00', s: 'nicht gestartet', h: 'Los geht’s.' };
  const P = Math.max(0, Math.min(1, R.p)),
    C = 2 * Math.PI * 54,
    pw = v => Math.max(0, Math.min(100, v * 100)).toFixed(0);
  const ring = `<svg viewBox="0 0 128 128" aria-hidden="true"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb340"/><stop offset="1" stop-color="#ff6a00"/></linearGradient></defs><circle cx="64" cy="64" r="54" class="rt"/><circle cx="64" cy="64" r="54" class="rp"${P < 0.01 ? ' style="display:none"' : ''} stroke-dasharray="${(C * P).toFixed(1)} ${C.toFixed(1)}"/></svg>`;
  el.innerHTML = `<div class="greet hero"><div class="hhead"><span>${hi}${nmn ? ', ' + esc(nmn) : ''}</span><span>${esc(now.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }))}</span></div>
  <div class="hmain"><button class="ring${runToday && !r.ps ? ' live' : ''}" data-gto="shiftCard" aria-label="Schicht: ${R.b} ${R.s}">${ring}<span class="rc"><b>${R.b}</b><small>${R.s}</small></span></button>
  <h3 class="hclaim">${R.h}</h3></div>
  <div class="hstats"><button class="hs" data-dedit="${td}"><span>Heute</span><b>${hm(istT)}</b><i><u style="width:${pw(sollT ? istT / sollT : 0)}%"></u></i></button>
  ${(() => {
    const ym0 = td.slice(0, 7),
      f = ym0 + '-01',
      n = new Date(+ym0.slice(0, 4), +ym0.slice(5), 0).getDate();
    let mi = lv,
      ms = 0;
    for (let i = 0; i < n; i++) {
      const d = addD(f, i);
      ms += sollD(d, c);
      if (d <= td) {
        const rr = dayRow(d, c, I);
        mi += rr.ist + rr.cr;
      }
    }
    return `<button class="hs" data-z="konto"><span>Monat</span><b>${hm(mi)}</b><i><u style="width:${pw(ms ? mi / ms : 0)}%"></u></i></button>`;
  })()}
  <button class="hs" data-z="konto"><span>Gleitzeit</span><b class="${sal < -0.004 ? 'neg' : 'pos'}">${fh(sal)}</b><i class="dot"></i></button></div>
  ${(() => {
    const gm = (runToday && r.m && S.get(r.m)) || curM();
    if (!gm)
      return `<div class="glines"><button class="gline" id="addM"><span>🚜</span><div><small>Heute auf</small><b>Noch kein Gerät – jetzt anlegen</b></div></button></div>`;
    return `<div class="glines"><button class="gline" data-nav="sit"><span>${icon(gm)}</span><div><small>Heute auf · antippen zum Wechseln</small><b>${esc(gm.name)}${gm.model ? ' · ' + esc(gm.model) : ''}</b></div></button></div>`;
  })()}
  ${payLine()}
  <p class="hsub">${sub}</p>
  ${!c.name ? `<div class="gname"><input id="gName" placeholder="Wie heißt du?" autocomplete="given-name" aria-label="Vorname"><button class="btn sm" data-gname="1">OK</button></div>` : ''}
  ${q}${nOpen ? `<div class="gchips"><button class="gchip" data-gto="todo">${nOpen} ${nOpen === 1 ? 'Punkt' : 'Punkte'} offen</button></div>` : ''}</div>`;
}
function pauseAnswer(a) {
  const c = cD(zc(), dstr(new Date())),
    td = dstr(new Date()),
    r = run(),
    e = S.get('sa-' + td),
    isRun = r && r.auto && dstr(new Date(r.start)) === td;
  if (a === 'ja') {
    if (isRun) put({ ...r, pc: 1 });
    else if (e) put({ ...e, pc: 1 });
    toast('Danke – Pause ist eingetragen');
  } else if (a === 'nein') {
    if (isRun) put({ ...r, pm: 0, ps: null, ap: 2, pc: 1 });
    else if (e) put({ ...e, pause: 0, pc: 1, auto: false });
    const lv = isRun ? liveH() : e ? shiftHours({ ...e, pause: 0 }) : 0;
    toast(lv > 6 ? 'Pause entfernt. Achtung: ab 6 h Arbeit sind 30 min Pause Pflicht.' : 'Pause entfernt');
  } else {
    if (isRun) $('#editPause').click();
    else if (e) shiftForm({ ...e, pc: 1 });
  }
}
function renderDash() {
  renderZeit();
  const r = run(),
    M = machines(),
    td = dstr(new Date());
  const hToday = all('shift')
    .filter(e => e.date === td)
    .reduce((a, e) => a + shiftHours(e), 0);
  const sitSel = `<label class="sit">Ich sitze gerade auf<select id="runM"><option value="">– Gerät wählen –</option>${M.map(m => `<option value="${esc(m.id)}"${r && r.m === m.id ? ' selected' : ''}>${esc(m.name)}${m.model ? ' · ' + esc(m.model) : ''}</option>`).join('')}</select></label>`;
  const c = cD(zc(), dstr(new Date())),
    tdS = all('shift')
      .filter(e => e.date === td)
      .sort((a, b) => a.start.localeCompare(b.start)),
    aT = absOn(td),
    hT = holName(td, c),
    nm = new Date().getHours() * 60 + new Date().getMinutes();
  const prog = (a, b, x) => Math.max(0, Math.min(100, ((x - a) / Math.max(1, b - a)) * 100)),
    dl = `<span class="note">${esc(pdate(td).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long' }))}</span>`;
  const pmark =
    c.ps && c.sp
      ? `<u style="left:${prog(tmin(c.sb), tmin(c.se), tmin(c.ps))}%;width:${(c.sp / Math.max(1, tmin(c.se) - tmin(c.sb))) * 100}%"></u>`
      : '';
  if (r) {
    const st = new Date(r.start),
      stm = st.getHours() * 60 + st.getMinutes(),
      pm = Math.round(pauseMs(r) / 60000);
    $('#shiftCard').innerHTML =
      `<div class="shtop"><span class="st${r.ps ? ' p' : ''}">${r.ps ? 'Pause' : 'Schicht läuft'}${r.auto ? ' · automatisch' : ''}</span>${dl}</div>
    <div class="shbig" id="dashClock"></div><div class="dprog"><i style="width:${prog(stm, tmin(c.se), nm)}%"></i>${pmark}</div><div class="dpl"><span>${tstr(st)}</span><span>${esc(c.se)}</span></div>
    <div class="tchips"><button class="tchip" id="editRun"><span>Beginn</span><b>${tstr(st)}</b></button><button class="tchip" id="editPause"><span>Pause</span><b>${pm} min</b></button><button class="tchip" id="stopChip"><span>Ende${r.auto ? ' (auto)' : ''}</span><b>${esc(c.se)}</b></button></div>
    <div class="s note" id="dashSub"></div>${r.m ? '' : sitSel}
    <div class="row"><button class="btn ${r.ps ? 'y' : 'ghost'}" id="pauseBtn">${r.ps ? 'Pause beenden' : 'Pause starten'}</button><button class="btn" id="stop">Schicht beenden</button></div>
    <div class="row" style="margin-top:4px"><button class="lnk" id="cancelRun">Verwerfen</button><button class="lnk" data-dedit="${td}">Ganzen Tag bearbeiten</button></div>`;
  } else if (tdS.length) {
    const e = tdS[tdS.length - 1],
      tot = tdS.reduce((x, y) => x + shiftHours(y), 0);
    $('#shiftCard').innerHTML =
      `<div class="shtop"><span class="st off">Schicht erledigt${e.auto ? ' · automatisch' : ''}</span>${dl}</div>
    <div class="shbig">${hm(tot)} h</div><div class="tchips"><button class="tchip" data-eshift="${esc(tdS[0].id)}"><span>Beginn</span><b>${esc(tdS[0].start)}</b></button><button class="tchip" data-eshift="${esc(e.id)}"><span>Pause</span><b>${tdS.reduce((x, y) => x + (y.pause || 0), 0)} min</b></button><button class="tchip" data-eshift="${esc(e.id)}"><span>Ende</span><b>${esc(e.end)}</b></button></div>
    <div class="row"><button class="btn ghost" data-dedit="${td}">Tag bearbeiten</button><button class="btn ghost" id="startRun">Neue Schicht</button></div>`;
  } else {
    const off = aT || hT || !workD(td, c),
      before = c.auto && c.setup && !off && nm < tmin(c.sb);
    $('#shiftCard').innerHTML =
      `<div class="shtop"><span class="st off">${off ? esc(aT ? (aT.typ === 'Frei' ? 'Heute frei' : aT.typ) : hT || 'Kein Arbeitstag') : before ? 'Startet automatisch um ' + esc(c.sb) : 'Keine Schicht'}</span>${dl}</div>
    <div class="shbig">${off ? 'Frei' : before ? esc(c.sb) + '–' + esc(c.se) : '0:00 h'}</div>
    <div class="note">${before ? `Pause ab ${esc(c.ps || '–')} · ${c.sp} min. Früher angefangen? Einfach jetzt starten.` : 'Ein Tipp startet die Schicht jetzt – die Uhrzeit kannst du danach ändern.'}</div>
    <div class="row"><button class="btn" id="startRun">Schicht starten</button><button class="btn ghost" data-dedit="${td}">Nachtragen</button></div>`;
  }
  renderTodo(r);
  const al = [];
  for (const m of M) {
    const dn = dmgOpen(m.id);
    if (dn.length)
      al.push(
        `<button type="button" class="warn" data-dmg="${esc(dn[0].id)}" style="width:100%;text-align:left;font:inherit;cursor:pointer">${esc(m.name)}: ${dn.length === 1 ? 'Schaden' : dn.length + ' Schäden'} noch nicht gemeldet (${dn.map(x => esc(x.part)).join(', ')}) – antippen</button>`
      );
    const dm = all('day').filter(x => mOf(x) === m.id && x.dmgFlag && !x.rep);
    if (dm.length)
      al.push(
        `<div class="warn">${esc(m.name)}: Schaden noch nicht gemeldet (${dm.map(x => esc(fde(x.date))).join(', ')}).</div>`
      );
  }
  $('#alerts').innerHTML = al.join('');
  $('#tiles').innerHTML =
    M.map(m => {
      const b = bstOf(m.id),
        D = day(td, m.id),
        n = chkN(m, D),
        NT = CHK(m).length,
        due = (m.tasks || DEFAULT_TASKS).filter(t => taskState(t, m.id).due).length,
        dmg = all('day').some(x => mOf(x) === m.id && x.dmgFlag && !x.rep) || dmgOpen(m.id).length > 0,
        here = r && r.m === m.id;
      return `<button class="tile${here ? ' on' : ''}" data-tile="${esc(m.id)}"><span class="ic">${icon(m)}</span><b>${esc(m.name)}</b><span class="s">${esc(m.model || m.typ || '')}</span><span class="s">Bst. ${b == null ? '–' : f1(b)}</span>
    <span class="tags">${here ? '<span class="tag y">Hier sitze ich</span>' : ''}${offDay(td) ? '<span class="tag g">heute frei</span>' : `<span class="tag ${n === NT ? 'g' : ''}">Kontrolle ${n}/${NT}</span>`}${due ? `<span class="tag r">${due} fällig</span>` : ''}${dmg ? '<span class="tag r">Schaden offen</span>' : ''}</span></button>`;
    }).join('') +
    `<button class="tile add" id="addM">+ Gerät anlegen<br><span class="s">Bagger, Radlader …</span></button>`;
  renderGreet();
  tick();
  renderHub();
}
