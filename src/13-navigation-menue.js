// ======================================================================
// 13-navigation-menue.js
// Navigation: Menü (nav), Wischgesten, Hintergrund sperren bei offenen Fenstern,
// Ziehen zum Aktualisieren, Einmal-Umstellungen alter Daten (migSun, pushMig, maybeSetup).
// ======================================================================

document.addEventListener(
  'toggle',
  e => {
    const g = e.target;
    if (g.matches && g.matches('details.grp') && g.open)
      document.querySelectorAll('details.grp').forEach(x => {
        if (x !== g) x.open = false;
      });
  },
  true
);
function nav(k) {
  const D = $('#drawer');
  if (k === 'menu') {
    D.hidden = false;
    const u = typeof me !== 'undefined' && me && me.email;
    $('#drUser').textContent = u || zc().name || 'Dein Arbeitstag. Erledigt.';
    const v = (document.querySelector('.tab[aria-selected=true]') || {}).dataset;
    D.querySelectorAll('[data-nav^="tab:"]').forEach(b =>
      b.classList.toggle('cur', b.dataset.nav === 'tab:' + curV)
    );
    D.querySelectorAll('details.grp').forEach(g => (g.open = !!g.querySelector('.cur')));
    return;
  }
  if (k === 'close') {
    drClose();
    return;
  }
  D.hidden = true;
  D.querySelector('.dr').style.cssText = '';
  D.querySelector('.drbg').style.cssText = '';
  const td = dstr(new Date());
  if (k.startsWith('tab:')) {
    document.querySelector(`.tab[data-v=${k.slice(4)}]`).click();
    return;
  }
  if (k.startsWith('sec:')) {
    const el0 = $('#' + k.slice(4)),
      s0 = el0 && el0.closest('main section');
    showView(s0 ? s0.id.slice(2) : 'einst');
    setTimeout(() => {
      const el = $('#' + k.slice(4));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: el.tagName === 'H2' ? 'start' : 'center' });
    }, 60);
    return;
  }
  if (k === 'sit') {
    const R = run(),
      cm = (R && R.m) || (curM() || {}).id;
    openSheet(
      `<h2>Auf welchem Gerät sitzt du?</h2><form class="f"><div class="glines">${machines()
        .map(
          m =>
            `<button type="button" class="tile${m.id === cm ? ' on' : ''}" data-sit="${esc(m.id)}" style="text-align:left"><span class="ic">${icon(m)}</span><b>${esc(m.name)}</b><span class="s">${esc(m.model || m.typ || '')}</span></button>`
        )
        .join('')}</div>
    <div class="row"><button type="button" class="btn ghost" data-sit="new">+ Neues Gerät</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
      () => {}
    );
    sheet.querySelectorAll('[data-sit]').forEach(b =>
      b.addEventListener('click', () => {
        const v = b.dataset.sit;
        if (v === 'new') {
          machForm();
          return;
        }
        $('#ov').hidden = true;
        const R2 = run();
        if (R2) put({ ...R2, m: v }, true);
        setCur(v);
        toast('Du sitzt jetzt auf ' + mName(v));
      })
    );
    return;
  }
  (
    ({
      mn: () => mnView(),
      help: helpView,
      dmg: () => dmgList(),
      notif: notifView,
      eintritt: eintrittView,
      plan: () => planView(0),
      pay: payView,
      shift: shiftsView,
      konto: kontoView,
      abs: absView,
      krank: () => krankView(),
      frei: () => freeForm(monday(td)),
      set: zeitView,
      fuel: fuelView,
      mach: machView,
      tasks: tasksView,
      pdf: weekPdf,
      csv: () => $('#dlCsv').click(),
      bk: () => $('#bkSave').click()
    })[k] || (() => {})
  )();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#drawer').hidden) drClose();
});
// Wischen im Inhalt: links/rechts = nächster/vorheriger Reiter, in Unterseiten rechts = zurück.
// Der Inhalt folgt dem Finger, der orange Reiter unten wandert mit (--tp), beim Loslassen
// fliegt die Seite raus und die neue kommt rein (showView). Bei „weniger Bewegung“ ohne Mitziehen.
(() => {
  let g = null;
  const blk = t => t.closest('input,select,textarea,canvas,.scroll,.sheet,#drawer,.tabs,[data-noswipe]'),
    calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    tabs = () => document.querySelector('nav.tabs'),
    sec = () => {
      const a = [$('#v-' + curV)];
      if (curV === 'start' && $('#greet')) a.push($('#greet'));
      return a.filter(Boolean);
    };
  const ziel = dx => {
    if (SUBV[curV]) return dx > 0 ? { v: SUBV[curV], d: -1 } : null;
    const i = MAINV.indexOf(curV);
    if (dx < 0 && i >= 0 && i < MAINV.length - 1) return { v: MAINV[i + 1], d: 1 };
    if (dx > 0 && i > 0) return { v: MAINV[i - 1], d: -1 };
    return null;
  };
  const reset = (el, weich) => {
    const n = tabs();
    if (n) {
      n.classList.remove('drag');
      n.style.removeProperty('--tp');
    }
    for (const x of el || []) {
      if (weich) {
        x.style.transition = 'transform .22s cubic-bezier(.3,1.3,.5,1),opacity .18s';
        x.style.transform = '';
        x.style.opacity = '';
        setTimeout(() => (x.style.transition = ''), 230);
      } else x.style.transition = x.style.transform = x.style.opacity = '';
    }
  };
  document.addEventListener(
    'touchstart',
    e => {
      if (
        e.touches.length !== 1 ||
        !$('#ov').hidden ||
        !$('#drawer').hidden ||
        !$('#auth').hidden ||
        blk(e.target)
      ) {
        g = null;
        return;
      }
      const t = e.touches[0];
      if (t.clientX <= 30) {
        g = null;
        return;
      }
      g = { x: t.clientX, y: t.clientY, t: Date.now(), h: false, el: sec() };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!g || calm() || !g.el || !g.el.length) return;
      const t = e.touches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y;
      if (!g.h) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
          g.el = null;
          return;
        }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        g.h = true;
      }
      const z = ziel(dx),
        w = innerWidth || 390,
        x = z ? dx : dx * 0.22;
      for (const el of g.el) {
        el.style.transition = 'none';
        el.style.transform = `translateX(${x}px)`;
        el.style.opacity = String(1 - Math.min(0.45, Math.abs(x) / w));
      }
      const n = tabs();
      if (n && z && MAINV.includes(z.v)) {
        n.classList.add('drag');
        n.style.setProperty('--tp', String(Math.max(-1, Math.min(1, -dx / (w * 0.6)))));
      }
    },
    { passive: true }
  );
  document.addEventListener(
    'touchend',
    e => {
      if (!g) return;
      const t = e.changedTouches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y,
        dt = Date.now() - g.t,
        el = g.el,
        h = g.h;
      g = null;
      const ok = !(Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5 || (dt > 700 && !h));
      const z = ok ? ziel(dx) : null;
      if (!z) {
        reset(el, true);
        if (ok && dx > 0 && MAINV.indexOf(curV) === 0) nav('menu');
        return;
      }
      if (!el || !el.length || calm()) {
        reset(el);
        showView(z.v, z.d);
        return;
      }
      for (const x of el) {
        x.style.transition = 'transform .08s ease-in,opacity .08s ease-in';
        x.style.transform = `translateX(${-z.d * (innerWidth || 390) * 0.45}px)`;
        x.style.opacity = '0';
      }
      setTimeout(() => {
        reset(el);
        showView(z.v, z.d);
      }, 70);
    },
    { passive: true }
  );
  document.addEventListener('touchcancel', () => {
    if (g) reset(g.el, true);
    g = null;
  });
})();
// Eintrittsdatum: eigener Menüpunkt, gespeichert bei den Arbeitszeiten (nicht beim Gehalt)
function eintrittForm() {
  const c = zc();
  openSheet(
    `<h2>Im Betrieb seit</h2><form class="f"><label>Eintrittsdatum<input type="date" name="eintritt" value="${esc(c.eintritt || '')}"></label><div class="note" id="eiHint"></div>
  <p class="note">Wird für das Zeitkonto (vorher kein Soll), den anteiligen Urlaub im Eintrittsjahr und die Betriebszugehörigkeit genutzt.</p>${btns('Speichern')}</form>`,
    d => {
      const z = S.get('zeit') || { id: 'zeit', kind: 'zcfg' },
        e = d.eintritt || '';
      const n = { ...z, eintritt: e, ts: Date.now() };
      if (e && n.start && n.start < e) n.start = e;
      put(n, true);
      render();
      toast(e ? 'Im Betrieb seit ' + pdate(e).toLocaleDateString('de-DE') : 'Eintrittsdatum entfernt');
    }
  );
  const f = sheet.querySelector('form'),
    h = () => {
      const e = f.eintritt.value,
        y = String(new Date().getFullYear());
      $('#eiHint').textContent = !e
        ? ''
        : e > dstr(new Date())
          ? 'Liegt in der Zukunft – vorher zählt kein Soll.'
          : 'Betriebszugehörigkeit: ' +
            (tenure(e) || 'unter 1 Monat') +
            (e.slice(0, 4) === y
              ? ` · Urlaub ${y} anteilig: ${ulYear({ ...zc(), eintritt: e }, y)} Tage`
              : '');
    };
  f.eintritt.addEventListener('input', h);
  h();
}
// Hintergrund sperren, solange Menü oder Fenster offen ist (iOS braucht position:fixed)
// ohne position:fixed – das verschiebt auf iOS (PWA) alle Fenster nach oben
(() => {
  let on = false;
  const upd = (window.lockUpd = () => {
    const want = !$('#drawer').hidden || !$('#ov').hidden;
    if (want === on) return;
    on = want;
    document.documentElement.classList.toggle('scrlk', on);
  });
  document.addEventListener(
    'touchmove',
    e => {
      if (!on || e.touches.length !== 1) return;
      const sc = e.target.closest && e.target.closest('.dr,.sheet,.scroll');
      if (
        !sc ||
        (sc.scrollHeight <= sc.clientHeight + 1 &&
          !e.target.closest('.sheet .scroll') &&
          !(
            sc.closest('.sheet') && sc.closest('.sheet').scrollHeight > sc.closest('.sheet').clientHeight + 1
          ))
      )
        e.preventDefault();
    },
    { passive: false }
  );
  const mo = new MutationObserver(upd);
  mo.observe($('#drawer'), { attributes: true, attributeFilter: ['hidden'] });
  mo.observe($('#ov'), { attributes: true, attributeFilter: ['hidden'] });
  $('#drawer .drbg').addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  $('#ov').addEventListener(
    'touchmove',
    e => {
      if (e.target === $('#ov')) e.preventDefault();
    },
    { passive: false }
  );
})();
// Menü: wischen zum Öffnen/Schließen, Tipp daneben schließt
// Ziehen zum Aktualisieren (ganz oben nach unten ziehen)
(() => {
  const P = $('#ptr'),
    sv = P.querySelector('svg'),
    TH = 75;
  let g = null,
    busy = false;
  const set = (d, an) => {
    const k = Math.min(1, d / TH);
    P.style.transition = an ? 'transform .25s,opacity .25s' : 'none';
    P.style.transform = `translateY(${Math.min(d, TH) * 0.8 - 20}px)`;
    P.style.opacity = String(k);
    sv.style.transform = `rotate(${k * 270}deg)`;
  };
  document.addEventListener(
    'touchstart',
    e => {
      if (
        busy ||
        e.touches.length !== 1 ||
        window.scrollY > 0 ||
        !$('#ov').hidden ||
        !$('#drawer').hidden ||
        !$('#auth').hidden ||
        !$('#lock').hidden ||
        !$('#slk').hidden ||
        e.target.closest('input,select,textarea,canvas,.scroll,#drawer')
      ) {
        g = null;
        return;
      }
      const t = e.touches[0];
      g = { x: t.clientX, y: t.clientY, on: false };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!g) return;
      const t = e.touches[0],
        dy = t.clientY - g.y,
        dx = t.clientX - g.x;
      if (!g.on) {
        if (Math.abs(dx) > Math.abs(dy) || dy < 8 || window.scrollY > 0) {
          if (Math.abs(dx) > 12 || dy < -8) g = null;
          return;
        }
        g.on = true;
      }
      g.d = Math.max(0, (dy - 8) * 0.55);
      set(g.d);
    },
    { passive: true }
  );
  const end = async () => {
    if (!g || !g.on) {
      g = null;
      return;
    }
    const go = g.d >= TH;
    g = null;
    if (!go) {
      set(0, 1);
      return;
    }
    busy = true;
    P.classList.add('go');
    set(TH, 1);
    try {
      if (navigator.vibrate) navigator.vibrate(10);
      if (typeof sync === 'function' && cloudOn && me)
        await Promise.race([sync(), new Promise(r => setTimeout(r, 8000))]);
      autoRun();
      render();
      if (typeof photoFlush === 'function') photoFlush();
    } catch (e) {}
    setTimeout(() => {
      P.classList.remove('go');
      set(0, 1);
      busy = false;
      toast('Aktualisiert');
    }, 350);
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();
function drClose() {
  const D = $('#drawer'),
    N = D.querySelector('.dr'),
    B = D.querySelector('.drbg');
  if (D.hidden) return;
  N.style.animation = 'none';
  N.style.transition = 'transform .2s ease-in';
  N.style.transform = 'translateX(-105%)';
  B.style.opacity = '0';
  setTimeout(() => {
    D.hidden = true;
    N.style.cssText = '';
    B.style.cssText = '';
  }, 200);
}
$('#drawer .drbg').addEventListener('click', drClose);
(() => {
  const D = $('#drawer'),
    N = D.querySelector('.dr'),
    B = D.querySelector('.drbg');
  let g = null;
  const busy = () =>
    !$('#ov').hidden ||
    !$('#slk').hidden ||
    !$('#auth').hidden ||
    (document.getElementById('lock') && !$('#lock').hidden);
  const noSwipe = t => t.closest('input,select,textarea,canvas,[data-noswipe],.sheet');
  const set = x => {
    const w = N.offsetWidth || 300;
    x = Math.max(-w, Math.min(0, x));
    N.style.transform = `translateX(${x}px)`;
    B.style.opacity = String(1 + x / w);
  };
  document.addEventListener(
    'touchstart',
    e => {
      if (e.touches.length !== 1) {
        g = null;
        return;
      }
      const t = e.touches[0];
      if (D.hidden) {
        if (busy() || noSwipe(e.target) || t.clientX > 30) {
          g = null;
          return;
        }
        g = { m: 'open', x: t.clientX, y: t.clientY, t: Date.now(), on: 0 };
      } else g = { m: 'close', x: t.clientX, y: t.clientY, t: Date.now(), on: 0 };
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!g) return;
      const t = e.touches[0],
        dx = t.clientX - g.x,
        dy = t.clientY - g.y;
      if (!g.on) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          g = null;
          return;
        }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        if ((g.m === 'open' && dx < 0) || (g.m === 'close' && dx > 0)) {
          g = null;
          return;
        }
        g.on = 1;
        g.x = t.clientX;
        g.w = N.offsetWidth || 300;
        if (g.m === 'open') {
          nav('menu');
          N.style.animation = 'none';
        }
        N.style.transition = 'none';
        B.style.transition = 'none';
      }
      e.preventDefault();
      const d = t.clientX - g.x;
      g.d = d;
      g.v = d / Math.max(1, Date.now() - g.t);
      set(g.m === 'open' ? d - g.w : d);
    },
    { passive: false }
  );
  const end = () => {
    if (!g || !g.on) {
      g = null;
      return;
    }
    const w = g.w,
      d = g.d || 0,
      fast = Math.abs(g.v || 0) > 0.45;
    const open = g.m === 'open' ? d > w * 0.35 || (fast && d > 20) : !(-d > w * 0.35 || (fast && d < -20));
    g = null;
    N.style.transition = 'transform .2s ease-out';
    B.style.transition = 'opacity .2s';
    if (open) {
      N.style.transform = 'translateX(0)';
      B.style.opacity = '1';
      setTimeout(() => {
        N.style.cssText = '';
        B.style.cssText = '';
        N.style.animation = 'none';
      }, 210);
    } else {
      N.style.transform = 'translateX(-105%)';
      B.style.opacity = '0';
      setTimeout(() => {
        D.hidden = true;
        N.style.cssText = '';
        B.style.cssText = '';
      }, 200);
    }
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();
function migSun() {
  if (S.get('mig-sun')) return;
  for (const a of all('abs'))
    if (a.typ === 'Sonstiges' && pdate(a.date).getDay() === 0)
      put({ ...a, typ: 'Sonntag', ts: Date.now() }, true);
  put({ id: 'mig-sun', kind: 'mig', ts: Date.now() }, true);
}
function pushMig() {
  let s = S.get('push');
  if (s && s.v === 4) {
    // v5: Samstag eigener Feierabend-Push (end-sa)
    put({ ...s, v: 5, ts: Date.now(), items: pushSa(s.items || []) }, true);
    return;
  }
  if (!s || s.v >= 4) return;
  const T = pushT();
  if (s.v === 3) {
    const it = (s.items || []).map(x =>
      x.id === 'end' && x.body === PUSH_END3 ? { ...x, body: PUSH_B.end } : x
    );
    if (!it.some(x => x.id === 'frost')) it.push({ ...PUSH_DEF[4], t: T.frost, days: zc().days });
    put({ ...s, v: 4, ts: Date.now(), items: it }, true);
    return;
  }
  if ((s.v || 1) < 2)
    s = {
      ...s,
      items: (s.items || []).map(x => ({
        ...x,
        t: T[x.id] || x.t,
        body: x.body === PUSH_OLD[x.id] ? PUSH_B[x.id] : x.body
      }))
    };
  const it = (s.items || []).map(x =>
    x.id === 'end' && x.body === PUSH_END3 ? { ...x, body: PUSH_B.end } : x
  );
  if (!it.some(x => x.id === 'free')) it.push({ ...PUSH_DEF[3], t: '20:00', days: [0, 1, 2, 3, 4, 5, 6] });
  if (!it.some(x => x.id === 'frost')) it.push({ ...PUSH_DEF[4], t: T.frost, days: zc().days });
  put({ ...s, v: 4, ts: Date.now(), items: it }, true);
}
function maybeSetup() {
  migSun();
  pushMig();
  if (!zc().setup && $('#ov').hidden && $('#auth').hidden) {
    zeitSet(true);
    return true;
  }
  maybeFree();
  return false;
}
