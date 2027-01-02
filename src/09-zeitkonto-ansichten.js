// ======================================================================
// 09-zeitkonto-ansichten.js
// Ansichten zum Zeitkonto: Monatskonto (kontoView) und Einrichtung der Arbeitszeit (zeitSet).
// ======================================================================

let kMon = null;
function kontoView() {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    zs = zStart(c);
  kMon = kMon || td.slice(0, 7);
  const [y, m] = kMon.split('-').map(Number),
    first = kMon + '-01',
    n = new Date(y, m, 0).getDate();
  let rows = '',
    ts = 0,
    ti = 0,
    tdf = 0,
    msoll = 0;
  for (let i = 0; i < n; i++) {
    const d = addD(first, i);
    if (kIn(d, zs, I) || d > td) msoll += sollD(d, c);
  }
  for (let i = 0; i < n; i++) {
    const d = addD(first, i),
      r = dayRow(d, c, I),
      fut = d > td,
      pre = !kIn(d, zs, I);
    if (!r.soll && !r.ist && !r.a && !r.h && !sollD(d, c)) continue;
    if (!fut && !pre) {
      ts += r.soll;
      ti += r.ist + r.cr;
      tdf += r.diff;
    }
    const info = [
      r.h || '',
      angDay(d, c, I) > 0 ? 'angeordnet +' + hm(angDay(d, c, I)) : '',
      r.a
        ? `${r.a.typ}${r.a.half ? ' ½' : ''} <button type="button" class="x" data-dabs="${d}">entfernen</button>`
        : ''
    ]
      .filter(Boolean)
      .join(' · ');
    rows += `<tr class="${fut || pre ? 'fut' : ''}"><td><button type="button" class="x" data-kd="${d}">${pdate(d).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</button></td><td>${info}</td><td>${hm(r.soll)}</td><td>${r.ist ? hm(r.ist) : ''}</td><td class="${r.diff < -0.004 ? 'neg' : 'pos'}">${fut || pre ? '' : fh(r.diff)}</td></tr>`;
  }
  openSheet(
    `<form class="f"><div class="daynav" style="margin:0"><button type="button" class="btn ghost sm" data-km="-1" aria-label="Vormonat">‹</button><h2 style="margin:0;text-align:center">${pdate(first).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h2><button type="button" class="btn ghost sm" data-km="1" aria-label="Folgemonat">›</button></div>
  <div class="zs"><div><span>Soll bis heute</span><b>${hm(ts)}</b><small>Monat: ${hm(msoll)} h</small></div><div><span>Ist inkl. Urlaub/Krank</span><b>${hm(ti)}</b></div><div><span>Monat ±</span><b class="${tdf < -0.004 ? 'neg' : 'pos'}">${fh(tdf)}</b></div></div>
  ${(() => {
    const g = gInfo(c, I);
    return `<div class="note${g.lv ? ' warn' : ''}">${g.msg ? esc(g.msg) + '<br>' : ''}Prognose ${g.end}: <b>${fh(g.fc)} h</b> · Grenzen +${g.mx} / ${g.mn} h</div>`;
  })()}${(() => {
    const A = angSum(first, addD(first, n - 1), c, I);
    return A.h
      ? `<div class="note">Angeordnete Mehrarbeit im Monat: <b>${hm(A.h)} h</b> an ${A.n} Tag${A.n > 1 ? 'en' : ''} – steckt im Konto. Wird sie ausgezahlt statt abgebummelt, gibt es 30 % Zuschlag (§ 8 TVöD).</div>`
      : '';
  })()}<div class="note">Gleitzeitkonto gesamt: <b>${fh(saldo(c, I))} h</b> · Konto ab ${pdate(zs).toLocaleDateString('de-DE')}${kFrom(c) < zs ? ', frühere Tage mit Eintrag zählen mit' : ''}</div>
  <div class="scroll"><table class="kt"><thead><tr><th>Tag</th><th>Info</th><th>Soll</th><th>Ist</th><th>±</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Keine Arbeitstage</td></tr>'}</tbody></table></div>
  <div class="row"><button type="button" class="btn y" id="kMn">📄 Monatsbericht</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  $('#kMn').onclick = () => mnView(kMon);
  sheet.querySelectorAll('[data-km]').forEach(b =>
    b.addEventListener('click', () => {
      const dt = new Date(y, m - 1 + +b.dataset.km, 1);
      kMon = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
      kontoView();
    })
  );
  sheet.querySelectorAll('[data-kd]').forEach(b => b.addEventListener('click', () => dayEdit(b.dataset.kd)));
  sheet.querySelectorAll('[data-dabs]').forEach(b =>
    b.addEventListener('click', () => {
      del('a-' + b.dataset.dabs);
      toast('Abwesenheit entfernt');
      kontoView();
    })
  );
}
function zeitSet(first) {
  const c = zc();
  openSheet(
    `<h2>${first ? 'Einrichtung – deine Arbeitszeit' : 'Arbeitszeit'}</h2><form class="f">
  ${first ? '<p class="note">Einmal ausfüllen – danach läuft die Zeiterfassung automatisch. Alles lässt sich später ändern: unten auf „Zeit“ → „Arbeitszeit“.</p>' : ''}
  <label>Dein Vorname (für die Begrüßung)<input name="name" value="${esc(c.name || '')}" autocomplete="given-name"></label>
  <h3>Vertrag</h3><div class="g2"><label>Wochenstunden laut Vertrag<input name="wh" inputmode="decimal" value="${inV(c.wh)}" required></label><label>Urlaubstage pro Jahr<input name="ul" inputmode="decimal" value="${inV(c.ul)}"></label></div>
  <div class="g2"><label>Gleitzeit max. Plus (h)<input name="gmax" inputmode="decimal" value="${inV(c.gmax ?? 45)}"></label><label>Gleitzeit max. Minus (h)<input name="gmin" inputmode="decimal" value="${inV(Math.abs(c.gmin ?? -10))}"></label></div>
  <label>Im Betrieb seit (Eintrittsdatum)<input type="date" name="eintritt" value="${esc(c.eintritt || '')}"></label><div class="note" id="tenHint" style="margin-top:-6px"></div>
  <label>Arbeitswoche<select name="wm"><option value="5"${!c.mod6 ? ' selected' : ''}>Montag bis Freitag</option><option value="6"${c.mod6 ? ' selected' : ''}>Montag bis Samstag laut Dienstplan</option></select></label>
  <label>Soll-Stunden rechnen<select name="model"><option value="monat"${monat(c) ? ' selected' : ''}>Monats-Soll: Mo–Fr × Wochenstunden/5 (TVöD)</option><option value="woche"${!monat(c) ? ' selected' : ''}>Nur an geplanten Arbeitstagen</option></select></label>
  <p class="note" style="margin-top:-6px">Monats-Soll: Das Soll steht nach Kalender fest. Freie Tage laut Plan senken es nicht – die längeren Arbeitstage und Samstage gleichen sie aus. Urlaub und Krank zählen Mo–Fr mit dem Tages-Soll.</p>
  <label class="cb"><input type="checkbox" name="tvf"${c.tvf !== false ? ' checked' : ''}> 24.12. und 31.12. frei wie Feiertag (TVöD § 6 Abs. 3)</label>
  <h3>Stempelzeiten</h3><div class="g2">${timeIn('sb', 'Arbeitsbeginn (Kommen)', c.sb, 1)}${timeIn('se', 'Arbeitsende (Gehen)', c.se, 1)}</div>
  <div class="g2">${timeIn('sse', 'Samstag Arbeitsende', c.sse || ZD.sse, 1)}<p class="note" style="margin:auto 0 6px">Gilt nur samstags (Beginn und Pause wie unter der Woche).</p></div>
  <div class="g2">${timeIn('ps', 'Pause ab', c.ps || '12:30')}<label>Pause (Minuten)<input name="sp" inputmode="numeric" value="${c.sp}"></label></div>
  <p class="note" style="margin-top:-6px">Die Pause liegt <b>innerhalb</b> von Kommen und Gehen – Feierabend bleibt trotzdem um die Gehen-Zeit. Gezählt wird Gehen − Kommen − Pause.</p>
  <div class="card" id="zCalc" style="margin:0"></div>
  <label class="cb"><input type="checkbox" name="auto"${c.auto !== false ? ' checked' : ''}> Schicht automatisch starten und beenden</label>
  <p class="note" style="margin-top:-6px">An Arbeitstagen startet die Schicht um Arbeitsbeginn, die Pause läuft automatisch, und um Arbeitsende wird die Schicht gespeichert. Nicht an Urlaub, Krank, freien Tagen und Feiertagen. Alles lässt sich nachträglich ändern.</p>
  ${typeof cloudOn !== 'undefined' && cloudOn ? '<label class="cb"><input type="checkbox" name="push" checked> Push-Zeiten anpassen (je 5 min vor Beginn, Pause und Feierabend)</label>' : ''}
  <h3>Zeitkonto</h3><div class="g2"><label>Resturlaub Vorjahr<input name="rest" inputmode="decimal" value="${inV(c.rest)}"></label><label>Feiertage<select name="fs"><option value="NRW"${c.fs === 'NRW' ? ' selected' : ''}>NRW automatisch</option><option value=""${c.fs !== 'NRW' ? ' selected' : ''}>selbst eintragen</option></select></label></div>
  <div class="g2"><label>Zeitkonto zählt ab<input type="date" name="start" value="${c.start || zStart(c)}"></label><label>Startsaldo in h (z. B. 12,5 oder -3)<input name="s0" value="${inV(c.s0)}"></label></div>
  ${btns(first ? 'Fertig – loslegen' : 'Speichern')}</form>`,
    d => {
      const mod6 = d.wm === '6',
        days = mod6 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5],
        auto = !!d.auto;
      if (tmin(d.se) <= tmin(d.sb)) {
        toast('Arbeitsende muss nach Arbeitsbeginn liegen');
        return false;
      }
      if (d.eintritt && d.start && d.start < d.eintritt) d.start = d.eintritt;
      put(
        {
          id: 'zeit',
          kind: 'zcfg',
          gmax: Math.abs(num(d.gmax) ?? 45),
          gmin: -Math.abs(num(d.gmin) ?? 10),
          model: d.model === 'woche' ? 'woche' : 'monat',
          tvf: !!d.tvf,
          name: (d.name || '').trim(),
          eintritt: d.eintritt || '',
          wh: num(d.wh) || 0,
          ul: num(d.ul) || 0,
          rest: num(d.rest) || 0,
          days,
          mod6,
          fs: d.fs,
          start: d.start || '',
          s0: num(String(d.s0 || '').replace('−', '-')) || 0,
          sb: d.sb || ZD.sb,
          se: d.se || ZD.se,
          sse: d.sse || ZD.sse,
          sp: parseInt(d.sp) || 0,
          ps: d.ps || '',
          auto,
          setup: true,
          ts: Date.now()
        },
        true
      );
      if (auto) {
        const td0 = dstr(new Date()),
          st0 = d.start && d.start < td0 ? d.start : td0,
          A0 = S.get('auto');
        if (!A0 || !c.auto || !c.setup)
          put(
            {
              id: 'auto',
              kind: 'autost',
              v: 2,
              until: addD(st0 < addD(td0, -31) ? addD(td0, -31) : st0, -1),
              runDay: (A0 && A0.runDay) || '',
              ts: Date.now()
            },
            true
          );
      }
      if (d.push) {
        const P = pushCfg(),
          T = { start: addMin(d.sb, -5), pause: d.ps ? addMin(d.ps, -5) : P[1].t, end: addMin(d.se, -5) };
        put(
          {
            id: 'push',
            kind: 'pcfg',
            v: 3,
            ts: Date.now(),
            items: pushSa(
              P.map(p => ({ id: p.id, title: p.title, on: p.on, t: T[p.id] || p.t, body: p.body, days })),
              { ...c, days, sse: d.sse || ZD.sse }
            )
          },
          true
        );
      }
      render();
      toast(first ? 'Eingerichtet – los geht’s' : 'Arbeitszeit gespeichert');
      setTimeout(() => {
        autoRun();
        maybeFree();
      }, 400);
    }
  );
  const f = sheet.querySelector('form'),
    calc = () => {
      const v = n => f.elements.namedItem(n).value,
        brut = (tmin(v('se')) - tmin(v('sb'))) / 60,
        sp = parseInt(v('sp')) || 0,
        net = brut - sp / 60,
        wd = 5,
        wh = num(v('wh')) || 0,
        diff = net * wd - wh;
      const lawP = arbzgPause(net);
      $('#zCalc').innerHTML =
        brut > 0
          ? `<div class="zs"><div><span>Arbeit pro Tag</span><b>${hm(net)}</b></div><div><span>pro Woche (5 Tage)</span><b>${hm(net * wd)}</b></div><div><span>zum Vertrag</span><b class="${diff < -0.004 ? 'neg' : 'pos'}">${fh(diff)}</b></div></div>
      ${sp < lawP ? `<div class="note neg">Laut Arbeitszeitgesetz brauchst du bei ${hm(net)} h Arbeit mindestens ${lawP} min Pause.</div>` : ''}<div class="note">Pause wird abgezogen, die Rüstzeit am Abend zählt als Arbeitszeit, weil sie in der Stempelzeit liegt.</div>`
          : '';
    };
  const ten = () => {
    const e = f.eintritt.value,
      y = String(new Date().getFullYear());
    $('#tenHint').textContent = !e
      ? ''
      : e > dstr(new Date())
        ? 'Eintritt liegt in der Zukunft – vorher zählt kein Soll.'
        : 'Betriebszugehörigkeit: ' +
          (tenure(e) || 'unter 1 Monat') +
          (e.slice(0, 4) === y
            ? ` · Urlaub ${y} anteilig: ${ulYear({ ul: num(f.ul.value) || 0, eintritt: e }, y)} Tage (1/12 je vollem Monat)`
            : '') +
          (f.start.value && f.start.value < e ? ' · Zeitkonto beginnt dann ab Eintritt' : '');
  };
  f.addEventListener('input', calc);
  f.addEventListener('change', calc);
  f.addEventListener('change', ten);
  f.ul.addEventListener('input', ten);
  calc();
  ten();
}
