// ======================================================================
// 14-automatische-schicht.js
// Automatische Schicht (autoRun): startet/beendet die Schicht laut Dienstplan und
// trägt verpasste Tage nach (höchstens 14 Tage, dann als „unbestätigt“).
// ======================================================================

// ----- Automatische Schicht -----
function autoRun() {
  const c = zc();
  if (!c.setup || !c.auto || !c.sb || !c.se) return;
  const now = new Date(),
    td = dstr(now),
    nm = now.getHours() * 60 + now.getMinutes();
  let A = S.get('auto') || { id: 'auto', kind: 'autost', until: addD(td, -1), runDay: '' };
  const A0 = JSON.stringify(A);
  if (A.v !== 2) {
    const st = c.start && c.start < td ? c.start : td;
    A = {
      ...A,
      v: 2,
      until:
        [addD(st, -1), addD(td, -32)].sort()[1] < A.until ? [addD(st, -1), addD(td, -32)].sort()[1] : A.until
    };
  }
  const free = d => !workD(d, c) || !!absOn(d),
    hasShift = d => all('shift').some(e => e.date === d),
    mid = d => {
      const p = d && S.get('pl-' + d);
      if (p && p.m && S.get(p.m)) return p.m;
      const m = curM();
      return m ? m.id : null;
    };
  const mk = (d, st, pz, x) => {
    if (free(d) || hasShift(d)) return;
    put(
      {
        id: 'sa-' + d,
        kind: 'shift',
        m: mid(d),
        date: d,
        start: st || c.sb,
        end: seD(c, d),
        pause: pz ?? c.sp,
        auto: true,
        note: 'automatisch',
        ...(x || { unb: true })
      },
      true
    );
  };
  const rp = r => (r.ap ? Math.round(pauseMs(r) / 60000) : c.sp),
    rx = r => ({ pc: r.pc || 0, m: r.m || mid(dstr(new Date(r.start))) });
  // verpasste Tage (App war zu) nachtragen, höchstens 14 Tage zurück
  let d0 = A.until && A.until >= addD(td, -32) ? addD(A.until, 1) : addD(td, -31);
  for (let d = d0; d < td; d = addD(d, 1)) {
    const r = run();
    if (r && r.auto && dstr(new Date(r.start)) === d) {
      mk(d, tstr(new Date(r.start)), rp(r), rx(r));
      del('run');
    } else if (A.runDay !== d) mk(d);
  }
  if (A.until < addD(td, -1)) A.until = addD(td, -1);
  // heute
  const r = run(),
    sbm = tmin(c.sb),
    sem = tmin(seD(c, td)),
    psm = c.ps ? tmin(c.ps) : null;
  if (r && r.auto && dstr(new Date(r.start)) === td && free(td) && !hasShift(td)) {
    del('run');
    A.runDay = td;
    A.until = td;
    toast('Heute frei – automatische Schicht beendet');
  } else if (r && r.auto) {
    const rd = dstr(new Date(r.start));
    if (rd === td && nm >= sem) {
      mk(td, tstr(new Date(r.start)), rp(r), rx(r));
      del('run');
      A.until = td;
    } else if (rd === td && psm != null && c.sp) {
      const pst = new Date(now);
      pst.setHours(Math.floor(psm / 60), psm % 60, 0, 0);
      if (!r.ap && !r.ps && nm >= psm && nm < psm + c.sp)
        put({ ...r, ps: pst.getTime(), ap: 1, apAuto: 1 }, true);
      else if (r.ps && r.ap === 1 && nm >= psm + c.sp)
        put({ ...r, ps: null, pm: (r.pm || 0) + c.sp * 60000, ap: 2, apAuto: 1 }, true);
      else if (!r.ap && nm >= psm + c.sp)
        put({ ...r, pm: (r.pm || 0) + c.sp * 60000, ap: 2, apAuto: 1 }, true);
    }
  } else if (!r && A.until < td && A.runDay !== td && !free(td) && !hasShift(td)) {
    if (nm >= sem) {
      mk(td);
      A.until = td;
    } else if (nm >= sbm) {
      const st = new Date(now);
      st.setHours(Math.floor(sbm / 60), sbm % 60, 0, 0);
      A.runDay = td;
      let pm = 0,
        ps = null,
        ap = 0;
      if (psm != null && c.sp && nm >= psm) {
        if (nm >= psm + c.sp) {
          pm = c.sp * 60000;
          ap = 2;
        } else {
          const pst = new Date(now);
          pst.setHours(Math.floor(psm / 60), psm % 60, 0, 0);
          ps = pst.getTime();
          ap = 1;
        }
      }
      put(
        {
          id: 'run',
          kind: 'run',
          m: mid(td),
          start: st.getTime(),
          pm,
          ps,
          ap,
          apAuto: ap ? 1 : 0,
          bst0: null,
          auto: true
        },
        true
      );
      toast('Schicht läuft automatisch seit ' + c.sb);
    }
  }
  if (JSON.stringify(A) !== A0) put({ ...A, ts: Date.now() }, true);
  render();
}
