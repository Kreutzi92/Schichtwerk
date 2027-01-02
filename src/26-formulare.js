// ======================================================================
// 26-formulare.js
// Fenster (openSheet/closeSheet) und Formulare: Tanken, Schicht, Start, Wartung erledigt,
// Aufgaben, Geräte anlegen/bearbeiten. Am Ende: Umstellung alter Daten (migrate).
// ======================================================================

// ----- Formulare -----
const ov = $('#ov'),
  sheet = $('#sheet');
function openSheet(html, onSubmit) {
  sheet.innerHTML = '<button type="button" class="shx" aria-label="Schließen">✕</button>' + html;
  sheet.scrollTop = 0;
  ov.hidden = false;
  const f = sheet.querySelector('form');
  sheet.querySelector('.shx').addEventListener('click', closeSheet);
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    if (onSubmit(d, f) !== false) closeSheet();
  });
  sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
  sheet.querySelectorAll('[data-now]').forEach(b =>
    b.addEventListener('click', ev => {
      ev.preventDefault();
      const i = f.querySelector(`[name="${b.dataset.now}"]`);
      if (i) {
        i.value = tstr(new Date());
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })
  );
  const i = f.querySelector('input,select');
  if (i) i.focus();
}
function closeSheet() {
  ov.hidden = true;
  sheet.innerHTML = '';
  sheet.style.cssText = '';
}
// Fenster nach unten wegwischen (wenn ganz oben gescrollt)
(() => {
  let g = null;
  sheet.addEventListener(
    'touchstart',
    e => {
      if (e.touches.length !== 1 || e.target.closest('input,select,textarea,canvas,#rBox,.scroll')) {
        g = null;
        return;
      }
      const t = e.touches[0];
      g = { y: t.clientY, x: t.clientX, t: Date.now(), on: 0, top: sheet.scrollTop <= 0 };
    },
    { passive: true }
  );
  sheet.addEventListener(
    'touchmove',
    e => {
      if (!g || !g.top) return;
      const t = e.touches[0],
        dy = t.clientY - g.y,
        dx = t.clientX - g.x;
      if (!g.on) {
        if (dy < -6 || Math.abs(dx) > Math.abs(dy)) {
          g = null;
          return;
        }
        if (dy < 10) return;
        g.on = 1;
        g.y = t.clientY;
        sheet.style.transition = 'none';
      }
      e.preventDefault();
      g.d = Math.max(0, t.clientY - g.y);
      g.v = g.d / Math.max(1, Date.now() - g.t);
      sheet.style.transform = `translateY(${g.d}px)`;
    },
    { passive: false }
  );
  const end = () => {
    if (!g || !g.on) {
      g = null;
      return;
    }
    const d = g.d || 0,
      close = d > 110 || (g.v > 0.6 && d > 30);
    g = null;
    sheet.style.transition = 'transform .2s ease-out';
    if (close) {
      sheet.style.transform = 'translateY(110%)';
      setTimeout(closeSheet, 190);
    } else {
      sheet.style.transform = '';
      setTimeout(() => (sheet.style.cssText = ''), 210);
    }
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
})();
ov.addEventListener('click', e => {
  if (e.target === ov) closeSheet();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !ov.hidden) closeSheet();
});
const btns = lbl =>
  `<div class="row"><button class="btn y" type="submit">${lbl}</button><button class="btn ghost" type="button" data-close>Abbrechen</button></div>`;
const timeIn = (n, l, v, req) =>
  `<label>${l}<span class="tn"><input type="time" name="${n}" value="${v || ''}"${req ? ' required' : ''}><button type="button" class="btn ghost" data-now="${n}">Jetzt</button></span></label>`;
const bstIn = (n, l, v) =>
  `<label>${l}<input name="${n}" inputmode="decimal" placeholder="z. B. 968" value="${v ?? ''}"></label>`;

function fuelForm() {
  if (!curM()) return machForm();
  setTimeout(
    () =>
      sheet.querySelectorAll('[data-lit]').forEach(b =>
        b.addEventListener('click', () => {
          sheet.querySelector('[name=liter]').value = String(b.dataset.lit).replace('.', ',');
        })
      ),
    0
  );
  const n = new Date(),
    t = sel === dstr(n) ? tstr(n) : '12:00';
  const M = curM(),
    E = isE(M);
  openSheet(
    `<h2>${E ? 'Laden' : 'Tanken'} · ${esc(M.name)}</h2><form class="f">
  <div class="g2"><label>Datum<input type="date" name="date" value="${sel}" required></label>${timeIn('time', 'Uhrzeit', '')}</div>
  ${bstIn('bst', isKm(M) ? 'Kilometerstand' : 'Bst.-Stand bei Betankung', isKm(M) ? (bstNow() != null ? String(Math.round(bstNow())) : '') : inV(bstNow()))}
  ${
    E
      ? `<div class="g2"><label>Geladen (kWh)<input name="kwh" inputmode="decimal" required></label><label>Akku danach (%)<input name="soc" inputmode="numeric" placeholder="optional"></label></div>`
      : `<div class="chips" aria-label="Schnellauswahl Liter">${[
          ...new Set(
            mine('fuel')
              .filter(e => e.liter != null)
              .map(e => e.liter)
              .slice(-6)
              .concat(isKm(M) ? [100, 200, 300] : [100, 150, 200])
          )
        ]
          .slice(0, 6)
          .map(v => `<button type="button" data-lit="${v}">${f1(v)} l</button>`)
          .join('')}</div>
  <div class="g2"><label>${isKm(M) ? 'Diesel / HVO (Liter)' : 'HVO 100 (Liter)'}<input name="liter" inputmode="decimal" required></label><label>AdBlue (Liter)<input name="adblue" inputmode="decimal" placeholder="falls getankt"></label></div>`
  }
  <label>Notiz<input name="note" placeholder="${E ? 'optional, z. B. Ladesäule' : 'optional'}"></label>${btns('Speichern')}</form>`,
    d => {
      if (E) {
        const k = num(d.kwh);
        if (k == null) {
          toast('Bitte geladene kWh angeben');
          return false;
        }
        const sc = num(d.soc);
        put({
          id: nid(),
          kind: 'fuel',
          m: M.id,
          date: d.date,
          time: d.time,
          kwh: k,
          soc: sc != null ? Math.max(0, Math.min(100, sc)) : null,
          liter: null,
          bst: num(d.bst),
          note: d.note.trim()
        });
        toast('Laden gespeichert');
        return;
      }
      const l = num(d.liter);
      if (l == null) {
        toast('Bitte Liter angeben');
        return false;
      }
      put({
        id: nid(),
        kind: 'fuel',
        m: M.id,
        date: d.date,
        time: d.time,
        liter: l,
        adblue: num(d.adblue),
        bst: num(d.bst),
        note: d.note.trim()
      });
      toast('Tanken gespeichert');
    }
  );
}

// Überstunden einer Schicht: Tages-Ist (mit dieser Schicht) minus Soll des Tages
function shiftOT(e) {
  const c = zc(),
    I = istMap();
  if (e.id && S.get(e.id)) {
    const o = S.get(e.id);
    I[o.date] = (I[o.date] || 0) - shiftHours(o);
  }
  I[e.date] = (I[e.date] || 0) + shiftHours(e);
  const r = dayRow(e.date, c, I);
  return { h: shiftHours(e), soll: r.soll, diff: r.diff, pre: false, zs: c.start, a: r.a, hol: r.h };
}
const otTxt = o =>
  Math.abs(o.diff) < 0.004
    ? 'genau im Soll'
    : o.diff > 0
      ? fh(o.diff) + ' Überstunden'
      : fh(o.diff) + ' Minusstunden';
function shiftForm(pre) {
  if (!curM() && !pre) return machForm();
  const n = new Date(),
    p = pre || {},
    pm = p.m || (pre && pre.id ? '' : (curM() || {}).id);
  openSheet(
    `<h2>${p.id ? 'Schicht bearbeiten' : pre && !p.add ? 'Schicht beenden' : 'Schicht nachtragen'}</h2><form class="f">
  <div class="g2"><label>Gerät<select name="m"><option value="">– ohne Gerät –</option>${machines()
    .map(m => `<option value="${esc(m.id)}"${m.id === pm ? ' selected' : ''}>${esc(m.name)}</option>`)
    .join(
      ''
    )}</select></label><label>Datum<input type="date" name="date" value="${p.date || sel}" required></label></div>
  <div class="g2">${timeIn('start', 'Beginn', p.start, 1)}${timeIn('end', 'Ende', p.end, 1)}</div>
  <div class="g2"><label>Pause (Minuten)<input name="pause" inputmode="numeric" value="${p.pause ?? zc().sp}"></label><label>Vorlage<button type="button" class="btn ghost" id="regel" style="min-height:46px;font-size:17px">Regelschicht ${zc().sb}–${zc().se}</button></label></div>
  <div class="g2">${bstIn('bst0', 'Bst. bei Beginn', inV(p.bst0))}${bstIn('bst1', 'Bst. bei Ende', inV(bstNow()))}</div>
  <div class="zs" id="shOT"></div><div class="note" id="shOTn" style="margin-top:-6px"></div>
  <label class="cb"><input type="checkbox" name="ang"${p.ang ? ' checked' : ''}> Mehrarbeit angeordnet</label>
  <label id="angVb"${p.ang ? '' : ' hidden'}>Angeordnet von<input name="vb" placeholder="z. B. Vorarbeiter Müller" value="${esc(p.vb || '')}"></label>
  <label>Notiz<input name="note" placeholder="optional" value="${esc(p.note && p.note !== 'automatisch' ? p.note : '')}"></label>${btns('Schicht speichern')}</form>`,
    d => {
      const e = {
        id: p.id || nid(),
        kind: 'shift',
        pc: 1,
        m: d.m || null,
        date: d.date,
        start: d.start,
        end: d.end,
        pause: parseInt(d.pause) || 0,
        bst0: num(d.bst0),
        bst1: num(d.bst1),
        note: d.note.trim(),
        ...(d.ang ? { ang: true, vb: (d.vb || '').trim() } : {})
      };
      if (e.bst0 != null && e.bst1 != null && e.bst1 < e.bst0) {
        toast('Bst. Ende ist kleiner als Beginn');
        return false;
      }
      {
        const need = arbzgPause(shiftHours(e));
        if (e.pause < need) toast('Hinweis: Laut Arbeitszeitgesetz mind. ' + need + ' min Pause');
      }
      put(e);
      if (e.bst0 != null) {
        const D = day(e.date, e.m);
        if (D.bst == null) saveDay({ ...D, bst: e.bst0 });
      }
      const o = shiftOT(e);
      if (pre && !p.id && !p.add) del('run');
      toast(`Schicht gespeichert: ${hm(o.h)} h${o.pre ? '' : ' · ' + otTxt(o)}`);
    }
  );
  {
    const F = sheet.querySelector('form'),
      upd = () => {
        const el = F.elements,
          st = el.namedItem('start').value,
          en = el.namedItem('end').value,
          dt = el.namedItem('date').value;
        const box = $('#shOT'),
          nt = $('#shOTn');
        if (!st || !en || !dt) {
          box.innerHTML = '';
          nt.textContent = '';
          return;
        }
        const o = shiftOT({
          id: p.id,
          date: dt,
          start: st,
          end: en,
          pause: parseInt(el.namedItem('pause').value) || 0
        });
        box.innerHTML = `<div><span>Arbeitszeit</span><b>${hm(o.h)}</b></div><div><span>Soll am Tag</span><b>${hm(o.soll)}</b></div><div><span>${o.diff < -0.004 ? 'Minus' : 'Überstunden'}</span><b class="${o.diff < -0.004 ? 'neg' : 'pos'}">${o.pre ? '–' : fh(o.diff)}</b></div>`;
        nt.textContent = o.pre
          ? `Zählt nicht fürs Zeitkonto – das beginnt erst am ${pdate(o.zs).toLocaleDateString('de-DE')} (änderbar unter Arbeitszeit).`
          : !o.soll
            ? `${o.hol ? 'Feiertag' : o.a && o.a.typ === 'Frei' ? 'Freier Tag' : 'Kein Arbeitstag'} – die ganze Schicht zählt als Überstunden.`
            : '';
      };
    F.addEventListener('input', upd);
    F.addEventListener('change', upd);
    F.addEventListener('click', () => setTimeout(upd, 0));
    upd();
  }
  const rg = sheet.querySelector('#regel');
  if (rg)
    rg.addEventListener('click', ev => {
      ev.preventDefault();
      const f = sheet.querySelector('form').elements,
        c = zc();
      f.namedItem('start').value = c.sb;
      f.namedItem('end').value = seD(c, f.namedItem('date') && f.namedItem('date').value);
      f.namedItem('pause').value = c.sp;
    });
}

function startForm() {
  const R = run(),
    cm = (R && R.m && S.get(R.m)) || curM(),
    D = day(dstr(new Date()));
  openSheet(
    `<h2>${R ? 'Schicht bearbeiten' : 'Schicht starten'}</h2><form class="f">${timeIn('t', 'Beginn', tstr(R ? new Date(R.start) : new Date()), 1)}
  <label>Ich sitze auf<select name="m"><option value="">– später wählen –</option>${machines()
    .map(
      m =>
        `<option value="${esc(m.id)}"${cm && m.id === cm.id ? ' selected' : ''}>${esc(m.name)}${m.model ? ' · ' + esc(m.model) : ''}</option>`
    )
    .join('')}</select></label>
  ${bstIn('bst0', 'Bst. bei Arbeitsbeginn (optional)', cm ? inV(D.bst ?? bstNow()) : '')}
  <p class="note">Wird auch im Tagesbericht als „Bst. bei Arbeitsbeginn“ eingetragen. Die Uhr läuft ab der gewählten Zeit.</p>${btns('Los geht’s')}</form>`,
    d => {
      const b = num(d.bst0);
      const [hh, mm] = (d.t || tstr(new Date())).split(':').map(Number),
        st = new Date();
      st.setHours(hh, mm, 0, 0);
      if (st > new Date()) st.setDate(st.getDate() - 1);
      const mid = d.m || null;
      put({
        ...(run() || { pm: 0, ps: null }),
        id: 'run',
        kind: 'run',
        m: mid,
        start: st.getTime(),
        bst0: mid ? b : null
      });
      if (mid) {
        setCur(mid);
        if (b != null) {
          const T = day(dstr(new Date()), mid);
          saveDay({ ...T, bst: b, drv: drvOf(T) });
        }
      }
      toast('Schicht läuft');
    }
  );
}

function doneForm(tid) {
  const t = tasks().find(x => x.id === tid),
    n = new Date();
  if (!t) return;
  openSheet(
    `<h2>${esc(t.name)}</h2><form class="f">
  <div class="g2"><label>Datum<input type="date" name="date" value="${dstr(n)}" required></label>${timeIn('time', 'Uhrzeit', '')}</div>
  ${bstIn('bst', 'Bst.-Stand', inV(bstNow()))}<label>Notiz<input name="note" placeholder="optional"></label>
  <label class="cb"><input type="checkbox" name="toNote" checked> Auch als Vermerk im Tagesbericht eintragen</label>${btns('Als erledigt speichern')}</form>`,
    d => {
      const m = curM().id;
      put({
        id: nid(),
        kind: 'maint',
        m,
        task: t.id,
        date: d.date,
        time: d.time,
        bst: num(d.bst),
        note: d.note.trim()
      });
      if (d.toNote) {
        const D = day(d.date, m),
          line = `${t.name} am ${pdate(d.date).toLocaleDateString('de-DE')}`;
        saveDay({ ...D, note: D.note ? D.note + '\n' + line : line });
      }
      toast('Erledigt ✓');
    }
  );
}

function tasksForm() {
  if (!curM()) return machForm();
  let list = tasks().map(t => ({ ...t }));
  const row = (t, i) => `<div class="card"><label>Aufgabe<input name="n${i}" value="${esc(t.name)}"></label>
  <label>Fester Wochentag<select name="w${i}"><option value="">– kein fester Tag –</option>${[1, 2, 3, 4, 5, 6].map(k => `<option value="${k}"${+t.wd === k ? ' selected' : ''}>jeden ${WDL[k]}</option>`).join('')}</select></label>
  <div class="g2"><label>oder alle … ${U(curM())} (0 = nicht)<input name="h${i}" inputmode="decimal" value="${t.h || 0}"></label><label>oder alle … Tage (0 = nicht)<input name="d${i}" inputmode="numeric" value="${t.d || 0}"></label></div>
  <input type="hidden" name="id${i}" value="${esc(t.id)}"><button type="button" class="x" data-rm="${i}">entfernen</button></div>`;
  const draw = () => {
    sheet.querySelector('#tl').innerHTML = list.map(row).join('');
  };
  openSheet(
    `<h2>Erinnerungen · ${esc(curM().name)}</h2><form class="f"><div id="tl"></div><button type="button" class="btn ghost" id="addT">+ Erinnerung hinzufügen</button>${btns('Speichern')}</form>`,
    d => {
      const old = Object.fromEntries(tasks().map(t => [t.id, t]));
      const out = list
        .map((t, i) => {
          const id = d['id' + i] || nid(),
            wd = d['w' + i] ? +d['w' + i] : null,
            o = old[id] || {};
          return {
            id,
            name: (d['n' + i] || '').trim(),
            h: wd ? 0 : num(d['h' + i]) || 0,
            d: wd ? 0 : parseInt(d['d' + i]) || 0,
            wd,
            wdFrom: wd ? (o.wd === wd && o.wdFrom ? o.wdFrom : dstr(new Date())) : null,
            mode: wd ? 'wd' : o.mode === 'bst' ? 'bst' : o.mode
          };
        })
        .filter(t => t.name);
      put({ ...curM(), tasks: out, v: 2 });
      toast('Gespeichert');
    }
  );
  const sync = () => {
    const fd = Object.fromEntries(new FormData(sheet.querySelector('form')));
    list = list.map((t, i) => ({
      ...t,
      id: fd['id' + i],
      name: fd['n' + i],
      h: num(fd['h' + i]) || 0,
      d: parseInt(fd['d' + i]) || 0,
      wd: fd['w' + i] ? +fd['w' + i] : null
    }));
  };
  draw();
  sheet.querySelector('#addT').addEventListener('click', () => {
    sync();
    list.push({ id: nid(), name: '', h: 0, d: 7 });
    draw();
    sheet.querySelector(`[name=n${list.length - 1}]`).focus();
  });
  sheet.querySelector('#tl').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (b) {
      sync();
      list.splice(+b.dataset.rm, 1);
      draw();
    }
  });
}

function machList() {
  const M = machines();
  openSheet(
    `<h2>Meine Geräte</h2><form class="f"><div class="card list">${M.length ? M.map(m => `<div class="it"><div>${esc(m.name)}<div class="s">${esc(m.model || 'ohne Modell')}</div></div><div class="v"><button type="button" class="btn ghost sm" data-medit="${esc(m.id)}">Bearbeiten</button></div></div>`).join('') : '<div class="empty">Noch kein Gerät.</div>'}</div>
  ${btns('+ Gerät hinzufügen')}</form>`,
    () => {
      setTimeout(() => machForm(), 0);
    }
  );
  sheet
    .querySelectorAll('[data-medit]')
    .forEach(b => b.addEventListener('click', () => machForm(b.dataset.medit)));
}
function machForm(id) {
  const m = id ? S.get(id) : null;
  openSheet(
    `<h2>${m ? 'Gerät bearbeiten' : 'Neues Gerät'}</h2><form class="f">
  <label>Name<input name="name" required placeholder="z. B. Bagger Halle 1" value="${esc(m ? m.name : '')}"></label>
  <label>Art<select name="typ">${TYPES.map(t => `<option${((m && m.typ) || 'Bagger') === t ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>Modell<input name="model" placeholder="z. B. Liebherr LH 18" value="${esc(m ? m.model : '')}"></label>
  <label id="mAntr"${m && m.typ === 'LKW' ? '' : ' hidden'}>Antrieb (nur LKW)<select name="antrieb"><option value="diesel"${!m || m.antrieb !== 'elektro' ? ' selected' : ''}>Diesel / HVO</option><option value="elektro"${m && m.antrieb === 'elektro' ? ' selected' : ''}>Elektro (wird geladen)</option></select></label>
  ${(() => {
    const g = m ? (m.tasks || []).find(t => t.id === 'greif') : DEFAULT_TASKS[0],
      v = !g ? 'none' : g.wd != null && g.wd !== '' ? String(g.wd) : m && g.mode === 'bst' ? 'bst' : '';
    return `<label>An welchem Tag schmierst du den Greifer ab?<select name="greif"><option value=""${v === '' ? ' selected' : ''}>– bitte wählen –</option>${[1, 2, 3, 4, 5, 6].map(i => `<option value="${i}"${v === String(i) ? ' selected' : ''}>jeden ${WDL[i]}</option>`).join('')}<option value="bst"${v === 'bst' ? ' selected' : ''}>nach Betriebsstunden (alle 10 Bst.)</option><option value="none"${v === 'none' ? ' selected' : ''}>kein Greifer an diesem Gerät</option></select></label>`;
  })()}
  <label>Zusätzliche Prüfpunkte zur Abfahrtskontrolle<textarea name="xchk" rows="2" placeholder="einer pro Zeile, z. B. Befeuchtungskanone geprüft">${esc((m ? xItems(m) : [['', 'Schutzbelüftung auf Funktion geprüft']]).map(x => x[1]).join('\n'))}</textarea></label>
  ${btns(m ? 'Speichern' : 'Gerät anlegen')}${m ? `<button type="button" class="x" id="mDel">Gerät entfernen</button>` : ''}</form>`,
    d => {
      const name = d.name.trim();
      if (!name) {
        toast('Bitte Namen angeben');
        return false;
      }
      if (['LKW', 'Brecher'].includes(d.typ) && !d.greif) d.greif = 'none';
      const xchk = String(d.xchk || '')
        .split('\n')
        .map(x => x.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 8);
      const antrieb = d.typ === 'LKW' ? (d.antrieb === 'elektro' ? 'elektro' : 'diesel') : undefined;
      if (m) {
        put({
          ...m,
          xchk,
          antrieb,
          name,
          typ: d.typ,
          model: d.model.trim(),
          tasks: greifSet(m.tasks || DEFAULT_TASKS.map(t => ({ ...t })), d.greif)
        });
      } else {
        const first = !machines().length;
        const nm = {
          id: 'm' + nid(),
          kind: 'mach',
          xchk,
          antrieb,
          name,
          typ: d.typ,
          model: d.model.trim(),
          ord: Date.now(),
          v: 2,
          tasks: greifSet(
            DEFAULT_TASKS.map(t => ({ ...t })),
            d.greif
          )
        };
        if (first) {
          for (const e of [...S.values()])
            if (['fuel', 'maint', 'shift', 'run'].includes(e.kind) && !e.m) put({ ...e, m: nm.id }, true);
        }
        put(nm);
        setCur(nm.id);
      }
      toast('Gerät gespeichert');
    }
  );
  const b = sheet.querySelector('#mDel');
  if (b)
    b.addEventListener('click', () => {
      if (b.dataset.arm) {
        del(m.id);
        closeSheet();
        toast('Gerät entfernt – Einträge bleiben im Verlauf');
      } else {
        b.dataset.arm = 1;
        b.textContent = 'Wirklich entfernen? Nochmal tippen';
      }
    });
}
function greifSet(tasks, v) {
  const td = dstr(new Date());
  let T = tasks.map(t => ({ ...t }));
  const i = T.findIndex(t => t.id === 'greif');
  if (v === 'none') return T.filter(t => t.id !== 'greif');
  const g = i >= 0 ? T[i] : { ...DEFAULT_TASKS[0] };
  const n =
    v === 'bst'
      ? { ...g, h: 10, d: 0, wd: null, mode: 'bst' }
      : v
        ? { ...g, h: 0, d: 0, wd: +v, wdFrom: g.wd === +v && g.wdFrom ? g.wdFrom : td, mode: 'wd' }
        : g;
  if (i >= 0) T[i] = n;
  else T.unshift(n);
  return T;
}
// Alte Standard-Aufgaben entfernen, die jetzt im Tagesbericht stehen
function migrate() {
  const pp = S.get('pay'),
    zz = S.get('zeit');
  if (pp && pp.eintritt && zz) {
    if (!zz.eintritt) put({ ...zz, eintritt: pp.eintritt }, true);
    const { eintritt, ...rest } = pp;
    put(rest, true);
  }
  for (const m of machines()) {
    if (m.v !== 2) {
      const t = (m.tasks || []).filter(x => !OLD_IDS.includes(x.id));
      put({ ...m, v: 2, tasks: t.length ? t : DEFAULT_TASKS.map(x => ({ ...x })) }, true);
    }
    const n = S.get(m.id);
    if (n && (n.tasks || []).some(x => x.id === 'dkv'))
      put({ ...n, tasks: n.tasks.filter(x => x.id !== 'dkv') }, true);
  }
}
