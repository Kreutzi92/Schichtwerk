// ======================================================================
// 29-klicks.js
// Zentrale Klick-Verteilung: data-…-Attribute an Knöpfen entscheiden, was passiert.
// Am Ende: erster Aufbau (migrate(); render();).
// ======================================================================

// ----- Klicks -----
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.v) showView(t.dataset.v);
  else if (t.dataset.back) showView(t.dataset.back, -1);
  else if (t.dataset.gm) {
    setCur(t.dataset.gm);
    showView('gdetail', 1);
  } else if (t.dataset.go) {
    const v = t.dataset.go;
    if (t.dataset.gid && t.dataset.gid !== cur) setCur(t.dataset.gid);
    if (v === 'heute') {
      sel = dstr(new Date());
      render();
    }
    if (v === 'woche') {
      wk0 = monday(dstr(new Date()));
      renderWeek();
    }
    showView(v, 1);
  } else if (t.dataset.sitm) {
    const id = t.dataset.sitm,
      R = run();
    if (R && R.m !== id) put({ ...R, m: id }, true);
    setCur(id);
    toast('Du sitzt jetzt auf ' + mName(id));
  } else if (t.closest('#gDetail') && t.dataset.medit) machForm(t.dataset.medit);
  else if (t.dataset.hand) handList(t.dataset.hand);
  else if (t.dataset.docs) docList(t.dataset.docs);
  else if (t.dataset.bstcam) bstForm(true);
  else if (t.dataset.hub)
    (
      ({ fuelv: fuelView, absv: absView, bst: bstForm, konto: kontoView, dmg: () => dmgList() })[
        t.dataset.hub
      ] || (() => {})
    )();
  else if (t.dataset.chk) {
    const D = day(sel);
    saveDay({ ...D, chk: { ...D.chk, [t.dataset.chk]: !D.chk[t.dataset.chk] }, drv: D.drv ?? drv });
  } else if (t.dataset.endc) {
    const D = day(sel);
    saveDay({
      ...D,
      end: { ...(D.end || {}), [t.dataset.endc]: !(D.end && D.end[t.dataset.endc]) },
      drv: D.drv ?? drv
    });
  } else if (t.dataset.wk) {
    const D = day(sel);
    saveDay({ ...D, wk: { ...D.wk, [t.dataset.wk]: !D.wk[t.dataset.wk] }, drv: D.drv ?? drv });
  } else if (t.id === 'allOk') {
    const D = day(sel),
      CK = CHK(curM()),
      full = CK.every(([k]) => D.chk[k]),
      c = { ...D.chk };
    CK.forEach(([k]) => (c[k] = !full));
    saveDay({ ...D, chk: c, drv: D.drv ?? drv });
    if (!full) toast('Abfahrtskontrolle abgehakt');
  } else if (t.dataset.goto) {
    sel = t.dataset.goto;
    document.querySelector('.tab[data-v=heute]').click();
    render();
  } else if (t.dataset.open === 'fuel') fuelForm();
  else if (t.dataset.open === 'shift') shiftForm();
  else if (t.dataset.done) doneForm(t.dataset.done);
  else if (t.dataset.del) {
    const old = S.get(t.dataset.del);
    del(t.dataset.del);
    toast('Gelöscht', old ? () => put(old) : null);
  } else if (t.dataset.z)
    ({ abs: absView, konto: kontoView, set: zeitView, frei: () => freeForm(monday(dstr(new Date()))) })[
      t.dataset.z
    ]();
  else if (t.dataset.dedit) dayEdit(t.dataset.dedit);
  else if (t.dataset.unb) unbView();
  else if (t.dataset.dmg) dmgDetail(t.dataset.dmg);
  else if (t.dataset.dmgnew) dmgForm(null, t.dataset.dmgnew);
  else if (t.dataset.pq) pauseAnswer(t.dataset.pq);
  else if (t.dataset.gw) {
    const m = S.get(t.dataset.gm);
    if (m) {
      put({ ...m, tasks: greifSet(m.tasks || [], t.dataset.gw) });
      const v = t.dataset.gw;
      toast(
        v === 'none'
          ? 'Kein Greifer – Erinnerung entfernt'
          : v === 'bst'
            ? 'Greifer: alle 10 Bst.'
            : 'Greifer: jeden ' + WDL[+v]
      );
    }
  } else if (t.dataset.pay) payReveal(t);
  else if (t.dataset.gto) {
    const el = $('#' + t.dataset.gto);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (t.dataset.gname) {
    const v = ($('#gName').value || '').trim();
    if (!v) {
      $('#gName').focus();
      return;
    }
    put({ ...(S.get('zeit') || { id: 'zeit', kind: 'zcfg' }), name: v, ts: Date.now() });
    toast('Hallo ' + v + '!');
  } else if (t.dataset.hintx) {
    try {
      localStorage.setItem(LS + '-help', '1');
    } catch (e) {}
    render();
  } else if (t.dataset.nav) nav(t.dataset.nav);
  else if (t.id === 'menuBtn') nav('menu');
  else if (t.id === 'stopChip') $('#stop').click();
  else if (t.id === 'editPause') {
    const R = run();
    openSheet(
      `<h2>Pause heute</h2><form class="f"><label>Pause in Minuten<input name="pm" inputmode="numeric" value="${Math.round(pauseMs(R) / 60000)}"></label><p class="note">Die automatische Pause wird dann nicht mehr zusätzlich abgezogen.</p>${btns('Speichern')}</form>`,
      d => {
        const R2 = run();
        if (R2) put({ ...R2, pm: (parseInt(d.pm) || 0) * 60000, ps: null, ap: 2, pc: 1 });
        toast('Pause gespeichert');
      }
    );
  } else if (t.dataset.eshift) {
    const e = S.get(t.dataset.eshift);
    if (e) shiftForm({ ...e });
  } else if (t.id === 'startRun') {
    const m = curM();
    put({ id: 'run', kind: 'run', m: m ? m.id : null, start: Date.now(), pm: 0, ps: null, bst0: null });
    toast('Schicht läuft seit ' + tstr(new Date()), () => del('run'));
  } else if (t.id === 'editRun') startForm();
  else if (t.id === 'pauseBtn') {
    const r = run();
    if (r.ps) put({ ...r, pm: (r.pm || 0) + Date.now() - r.ps, ps: null, ap: 2 });
    else {
      put({ ...r, ps: Date.now(), ap: 2 });
      toast('Pause läuft');
    }
  } else if (t.dataset.todo) {
    const k = t.dataset.todo,
      m = t.dataset.m,
      td = dstr(new Date());
    if (k === 'bst') {
      const b = num($('#tdBst').value);
      if (b == null) {
        $('#tdBst').focus();
        return;
      }
      const D = day(td, m);
      saveDay({ ...D, bst: b, drv: D.drv ?? drv });
      toast('Bst. ' + f1(b) + ' eingetragen');
    } else if (k === 'endok') {
      const D = day(td, m),
        e = {};
      ENDCHK.forEach(([x]) => (e[x] = true));
      saveDay({ ...D, end: e, drv: D.drv ?? drv });
      toast('Feierabend-Check erledigt', () => saveDay(D));
    } else if (k === 'allok') {
      const D = day(td, m),
        c = { ...D.chk };
      CHK(S.get(m)).forEach(([x]) => (c[x] = true));
      saveDay({ ...D, chk: c, drv: D.drv ?? drv });
      toast('Abfahrtskontrolle abgehakt', () => saveDay(D));
    } else if (k === 'done') {
      setCur(m);
      doneForm(t.dataset.t);
    } else if (k === 'rep') {
      const D = S.get(t.dataset.id);
      if (D) {
        saveDay({ ...D, rep: true });
        toast('Als gemeldet markiert', () => saveDay(D));
      }
    } else if (k === 'week') {
      wk0 = monday(td);
      document.querySelector('.tab[data-v=woche]').click();
      renderWeek();
    } else if (k === 'bk') $('#bkSave').click();
  } else if (t.dataset.tile) {
    setCur(t.dataset.tile);
    sel = dstr(new Date());
    wk0 = monday(sel);
    document.querySelector('.tab[data-v=heute]').click();
    render();
  } else if (t.id === 'stop') {
    const r = run(),
      s = new Date(r.start),
      pmin = Math.round(pauseMs(r) / 60000),
      h = (Date.now() - r.start) / 36e5;
    shiftForm({
      m: r.m,
      date: dstr(s),
      start: tstr(s),
      end: tstr(new Date()),
      pause: pmin || zc().sp || arbzgPause(h),
      bst0: r.bst0 ?? day(dstr(s), r.m || (curM() || {}).id).bst
    });
  } else if (t.id === 'cancelRun') {
    const old = run();
    del('run');
    toast('Schicht verworfen', () => put(old));
  } else if (t.id === 'editTasks') tasksForm();
  else if (t.id === 'mList') machList();
  else if (t.id === 'addM') machForm();
});
$('#mSel').addEventListener('change', e => setCur(e.target.value));
{
  const bm = document.querySelector('.meter>div:first-child');
  bm.setAttribute('role', 'button');
  bm.tabIndex = 0;
  bm.addEventListener('click', bstForm);
  bm.addEventListener('keydown', e => {
    if (e.key === 'Enter') bstForm();
  });
}
document.addEventListener('change', e => {
  if (e.target.id === 'runM') {
    const r = run();
    if (!r) return;
    const v = e.target.value || null;
    put({ ...r, m: v });
    if (v) {
      setCur(v);
      toast('Du sitzt jetzt auf ' + mName(v));
    }
  }
});

migrate();
render();
