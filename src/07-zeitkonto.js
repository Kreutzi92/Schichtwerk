// ======================================================================
// 07-zeitkonto.js
// Zeitkonto-Rechnung: Einstellungen (zc), Feiertage NRW, Soll pro Tag (sollD), Ist (istMap),
// Gleitzeit-Saldo (saldo), Urlaub, angeordnete Mehrarbeit. Wichtig: Arbeitszeit = Gehen − Kommen − Pause.
// ======================================================================

// ----- Zeitkonto: Soll/Ist, Gleitzeit, Urlaub -----
const ZD = {
  model: 'monat',
  wh: 39,
  days: [1, 2, 3, 4, 5],
  ul: 30,
  rest: 0,
  start: '',
  s0: 0,
  fs: 'NRW',
  sb: '07:45',
  se: '17:15',
  sse: '15:15',
  sp: 30,
  ps: '12:30',
  mod6: false,
  auto: true,
  setup: false
};
// Soll-Modell: 'monat' (TVöD) = Mo–Fr × Wochenstunden/5 nach Kalender, freie Tage laut Plan senken das Soll nicht;
// 'woche' = Soll nur an geplanten Arbeitstagen (alte Rechnung)
const monat = c => c.model !== 'woche';
// Samstags gilt ein eigenes Arbeitsende (sse, Standard 15:15); cD = Einstellungen für diesen Tag
const seD = (c, d) => (d && c.sse && pdate(d).getDay() === 6 ? c.sse : c.se);
const cD = (c, d) => ({ ...c, se: seD(c, d) });
const perDay = c => c.wh / (monat(c) ? 5 : Math.max(1, c.mod6 ? 5 : c.days.length));
const wkd = d => {
  const g = pdate(d).getDay();
  return g >= 1 && g <= 5;
};
const addMin = (t, n) => {
  const [h, m] = t.split(':').map(Number),
    x = (((h * 60 + m + n) % 1440) + 1440) % 1440;
  return pad(Math.floor(x / 60)) + ':' + pad(x % 60);
};
const tmin = t => {
  const [h, m] = String(t || '0:0')
    .split(':')
    .map(Number);
  return h * 60 + m;
};
const zc = () => ({ ...ZD, ...(S.get('zeit') || {}) });
const ABS = ['Urlaub', 'Krank', 'Gleittag', 'Feiertag', 'Sonstiges'];
function easter(y) {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    n = h + l - 7 * m + 114;
  return dstr(new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1));
}
const HC = {};
function hol(y) {
  if (HC[y]) return HC[y];
  const o = easter(y);
  return (HC[y] = {
    [`${y}-01-01`]: 'Neujahr',
    [addD(o, -2)]: 'Karfreitag',
    [addD(o, 1)]: 'Ostermontag',
    [`${y}-05-01`]: 'Tag der Arbeit',
    [addD(o, 39)]: 'Christi Himmelfahrt',
    [addD(o, 50)]: 'Pfingstmontag',
    [addD(o, 60)]: 'Fronleichnam',
    [`${y}-10-03`]: 'Tag der Deutschen Einheit',
    [`${y}-11-01`]: 'Allerheiligen',
    [`${y}-12-25`]: '1. Weihnachtstag',
    [`${y}-12-26`]: '2. Weihnachtstag'
  });
}
const TVF = d => {
  const md = d.slice(5);
  return md === '12-24' ? 'Heiligabend (frei)' : md === '12-31' ? 'Silvester (frei)' : null;
}; // TVöD § 6 Abs. 3
const holName = (d, c) =>
  c.fs === 'NRW'
    ? hol(+d.slice(0, 4))[d] || (c.tvf !== false && TVF(d)) || null
    : (c.tvf !== false && TVF(d)) || null;
const isWork = (d, c) => c.days.includes(pdate(d).getDay()) && !holName(d, c);
const FREI = t => t === 'Frei' || t === 'Sonntag';
const workD = (d, c) => !(c.eintritt && d < c.eintritt) && isWork(d, c) && !(absOn(d) && FREI(absOn(d).typ)); // laut Plan Arbeitstag?
const sollD = (d, c) =>
  monat(c)
    ? !(c.eintritt && d < c.eintritt) && wkd(d) && !holName(d, c)
      ? perDay(c)
      : 0
    : workD(d, c)
      ? perDay(c)
      : 0;
const absOn = d => S.get('a-' + d);
const credit = (d, c) => {
  const a = absOn(d);
  if (!a || a.typ === 'Gleittag' || FREI(a.typ)) return 0;
  return (
    perDay(c) *
    ((monat(c) ? wkd(d) : c.days.includes(pdate(d).getDay())) ? 1 : 0) *
    (a.half ? 0.5 : 1) *
    (holName(d, c) ? 0 : 1)
  );
};
function istMap() {
  const M = {};
  for (const e of all('shift')) M[e.date] = (M[e.date] || 0) + shiftHours(e);
  return M;
}
const fh = h => {
  const m = Math.round(Math.abs(h) * 60);
  return (h < -0.004 ? '−' : '+') + Math.floor(m / 60) + ':' + pad(m % 60);
};
const hm = h => {
  const m = Math.round(h * 60);
  return Math.floor(m / 60) + ':' + pad(m % 60);
};
function zStart(c) {
  if (c.start) return c.start;
  const ds = all('shift')
    .map(e => e.date)
    .concat(all('abs').map(e => e.date))
    .sort();
  return ds[0] || dstr(new Date());
}
function dayRow(d, c, I) {
  const ist = I[d] || 0,
    a = absOn(d),
    cr = credit(d, c);
  let soll = sollD(d, c);
  if (d === dstr(new Date()) && !ist && !a) soll = 0;
  return { soll, ist, cr, diff: ist + cr - soll, a, h: holName(d, c) };
}
// Vor dem Kontostart zählen nur Tage, an denen du selbst etwas eingetragen hast (Schicht/Abwesenheit)
const kIn = (d, zs, I) => d >= zs || !!I[d] || !!absOn(d);
function kFrom(c) {
  const zs = zStart(c),
    ds = all('shift')
      .map(e => e.date)
      .concat(all('abs').map(e => e.date))
      .filter(d => d < zs)
      .sort();
  return ds[0] || zs;
}
const dayNet = (c, d) => Math.max(0, (tmin(seD(c, d)) - tmin(c.sb) - (c.sp || 0)) / 60);
// Angeordnete Mehrarbeit: Stunden über den Regeldienst an Tagen mit Haken „angeordnet“
function angDay(d, c, I) {
  const sh = all('shift').filter(e => e.date === d);
  if (!sh.some(e => e.ang)) return 0;
  return Math.max(0, (I[d] || 0) - (workD(d, c) ? dayNet(c, d) : 0));
}
function angSum(from, to, c, I) {
  let h = 0,
    n = 0;
  const ds = new Set(
    all('shift')
      .filter(e => e.ang && e.date >= from && e.date <= to)
      .map(e => e.date)
  );
  for (const d of ds) {
    const x = angDay(d, c, I);
    if (x > 0) {
      h += x;
      n++;
    }
  }
  return { h, n };
}
function gInfo(c, I) {
  const s = saldo(c, I),
    td = dstr(new Date()),
    mx = c.gmax ?? 45,
    mn = c.gmin ?? -10,
    me = td.slice(0, 8) + String(new Date(+td.slice(0, 4), +td.slice(5, 7), 0).getDate());
  let fc = s;
  for (let d = I[td] ? addD(td, 1) : td; d <= me; d = addD(d, 1))
    fc += (workD(d, c) ? dayNet(c, d) : 0) - sollD(d, c);
  const pd = dayNet(c) || perDay(c),
    over = Math.max(s, fc) - mx,
    fa = over > 0 ? Math.ceil(over / pd) : 0,
    end = pdate(me).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  let lv = 0,
    msg = '';
  if (s > mx) {
    lv = 2;
    msg = `Konto ${fh(s)} h – über der Grenze von +${mx} h, Prognose ${end}: ${fh(fc)} h. ${fa} FA-Tag${fa > 1 ? 'e' : ''} bis ${end} einplanen.`;
  } else if (fc > mx) {
    lv = 2;
    msg = `Prognose ${end}: ${fh(fc)} h – über der Grenze von +${mx} h. ${fa} FA-Tag${fa > 1 ? 'e' : ''} bis ${end} einplanen.`;
  } else if (s < mn) {
    lv = 2;
    msg = `Konto ${fh(s)} h – unter der Grenze von ${mn} h. Bitte Stunden aufbauen.`;
  } else if (fc > mx - 5) {
    lv = 1;
    msg = `Prognose ${end}: ${fh(fc)} h – nah an der Grenze von +${mx} h.`;
  } else if (s < mn + 2) {
    lv = 1;
    msg = `Konto ${fh(s)} h – nah an der Grenze von ${mn} h.`;
  }
  return { s, fc, mx, mn, lv, msg, end };
}
function saldo(c, I, upTo) {
  let s = c.s0 || 0;
  const td = upTo && upTo < dstr(new Date()) ? upTo : dstr(new Date()),
    zs = zStart(c);
  for (let d = kFrom(c); d <= td; d = addD(d, 1)) if (kIn(d, zs, I)) s += dayRow(d, c, I).diff;
  return s;
}
function urlaub(c) {
  const y = String(new Date().getFullYear()),
    td = dstr(new Date());
  let t = 0,
    pl = 0;
  for (const a of all('abs'))
    if (a.typ === 'Urlaub' && a.date.startsWith(y)) {
      const v = a.half ? 0.5 : 1;
      if (a.date <= td) t += v;
      else pl += v;
    }
  return { t, pl, ul: ulYear(c, y), rest: ulYear(c, y) + (c.rest || 0) - t - pl };
}
// TVöD § 26: im Eintrittsjahr 1/12 je vollem Monat, ab halbem Tag aufrunden
function ulYear(c, y) {
  const e = c.eintritt;
  if (!e || e.slice(0, 4) !== y) return c.ul;
  if (e.slice(0, 4) > y) return 0;
  const m = +e.slice(5, 7),
    full = e.slice(8) === '01' ? 13 - m : 12 - m,
    v = (c.ul * full) / 12;
  return v % 1 >= 0.5 ? Math.ceil(v) : Math.floor(v);
}
const ABK = {
  Urlaub: 'Urlaub',
  Krank: 'Krank',
  Gleittag: 'Gleit',
  Feiertag: 'Feiert.',
  Sonstiges: 'Sonst.',
  Frei: 'Frei',
  Sonntag: 'So.'
};
const liveH = () => {
  const r = run();
  return r && dstr(new Date(r.start)) === dstr(new Date())
    ? Math.max(0, (Date.now() - r.start - pauseMs(r)) / 36e5)
    : 0;
};
function renderZeit() {
  const c = zc(),
    I = istMap(),
    td = dstr(new Date()),
    mo = monday(td),
    lv = liveH();
  let wi = 0,
    ws = 0;
  const fw = c.mod6 ? freeOf(mo) : undefined;
  document.body.classList.toggle('mod6', !!c.mod6);
  for (let i = 0; i < 7; i++) {
    const d = addD(mo, i),
      rr = dayRow(d, c, I);
    wi += rr.ist + rr.cr;
    ws += sollD(d, c);
  }
  const sal = saldo(c, I),
    u = urlaub(c),
    n = c.mod6 || c.days.includes(6) ? 6 : 5,
    WS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  let cells = '';
  for (let i = 0; i < n; i++) {
    const d = addD(mo, i),
      rr = dayRow(d, c, I),
      a = absOn(d),
      h = holName(d, c),
      fut = d > td,
      isT = d === td,
      run_ = isT && lv > 0,
      sd = sollD(d, c);
    const val = a
      ? ABK[a.typ] || a.typ
      : h
        ? 'Feiert.'
        : run_
          ? hm(rr.ist + lv)
          : rr.ist
            ? hm(rr.ist)
            : fut
              ? sd
                ? hm(sd)
                : '–'
              : sd
                ? '0:00'
                : '–';
    const bar = run_
      ? 'run'
      : !fut && (rr.ist || sd) && !(a && FREI(a.typ))
        ? rr.diff < -0.004 && !isT
          ? 'neg'
          : 'ok'
        : '';
    cells += `<button class="wcell${isT ? ' t' : ''}${a || h || (!sd && !rr.ist) ? ' off' : ''}${fut ? ' fut' : ''}" data-dedit="${d}"><small>${WS[i]}</small><small>${pdate(d).getDate()}.</small><b>${esc(val)}</b><i class="${bar}"></i></button>`;
  }
  $('#zeitCard').innerHTML = `<div class="wstrip" style="--n:${n}">${cells}</div>
  ${c.eintritt && tenure(c.eintritt) ? `<p class="note">Im Betrieb seit ${pdate(c.eintritt).toLocaleDateString('de-DE')} · ${tenure(c.eintritt)}</p>` : ''}
`;
  $('#quick').innerHTML = [
    ['tab:heute', '✓', 'Kontrolle'],
    ['fuel', '⛽', 'Tanken'],
    ['shift', '＋', 'Nachtragen'],
    ['pdf', '⎙', 'Wochen-PDF']
  ]
    .map(([k, i, l]) => `<button class="qa" data-nav="${k}"><span>${i}</span>${l}</button>`)
    .join('');
}
