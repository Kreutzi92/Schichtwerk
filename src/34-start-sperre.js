// ======================================================================
// 34-start-sperre.js
// Start-Sperre: bei jedem Start Face ID/Fingerabdruck oder Passwort.
// ======================================================================

// --- Start-Sperre: bei jedem Start (und nach 5 Min. im Hintergrund) Face ID / Fingerabdruck oder Passwort ---
// Face ID/Fingerabdruck: eigener Geräteschlüssel nur für die Sperre (WebAuthn, Prüfung der Person erzwungen).
// Passwort: Konto-Passwort, online gegen Supabase geprüft (ohne die laufende Anmeldung anzufassen), offline gegen einen lokalen Hash.
const SLK = $('#slk'),
  BIO = LS + '-bio',
  PWH = LS + '-pwh',
  SLK_BG = 5 * 60e3;
const BIO_N =
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document)
    ? 'Face ID'
    : /Android/.test(navigator.userAgent)
      ? 'Fingerabdruck'
      : 'Biometrie';
let slkOK = false,
  slkBg = 0,
  slkFails = 0,
  slkWait = 0,
  slkAuto = false;
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const jget = k => {
  try {
    return JSON.parse(lsg(k) || 'null');
  } catch (e) {
    return null;
  }
};
const bioCan = async () => {
  try {
    return !!(
      window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch (e) {
    return false;
  }
};
const bioMine = () => {
  const b = jget(BIO);
  return b && b.uid === lsg(OWN) ? b : null;
};
async function bioAdd() {
  const c = await navigator.credentials.create({
    publicKey: {
      challenge: rnd(32),
      rp: { name: 'Schichtwerk Start-Sperre' },
      user: { id: rnd(16), name: 'Schichtwerk Start-Sperre', displayName: 'Schichtwerk Start-Sperre' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 }
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged'
      },
      timeout: 60000,
      attestation: 'none'
    }
  });
  lss(BIO, JSON.stringify({ uid: lsg(OWN), id: b64(c.rawId) }));
}
async function bioCheck() {
  const b = bioMine();
  if (!b) return false;
  const a = await navigator.credentials.get({
    publicKey: {
      challenge: rnd(32),
      allowCredentials: [{ type: 'public-key', id: ub64(b.id) }],
      userVerification: 'required',
      timeout: 60000
    }
  });
  const ad = new Uint8Array(a.response.authenticatorData);
  return !!(ad.length > 32 && ad[32] & 4);
} // Bit „Person geprüft“
async function pwHash(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, [
    'deriveBits'
  ]);
  return b64(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, k, 256)
  );
}
async function pwhSave(pw, uid) {
  try {
    const salt = rnd(16);
    lss(PWH, JSON.stringify({ uid, salt: b64(salt), hash: await pwHash(pw, salt) }));
  } catch (e) {}
}
async function pwCheck(pw) {
  const uid = lsg(OWN),
    h = jget(PWH);
  if (h && h.uid === uid && (await pwHash(pw, ub64(h.salt))) === h.hash) return true;
  const mail = lsg(LS + '-mail');
  if (!navigator.onLine || !mail || !cloudOn) {
    if (!h || h.uid !== uid) throw new Error('offline');
    return false;
  }
  const c = window.supabase.createClient(CL.url, CL.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'sw-pwcheck'
    }
  });
  const { data, error } = await c.auth.signInWithPassword({ email: mail, password: pw });
  if (error) {
    if (/invalid|credentials/i.test(error.message || '')) return false;
    throw error;
  }
  try {
    await c.auth.signOut({ scope: 'local' });
  } catch (e) {}
  if (!data.user || data.user.id !== uid) return false;
  pwhSave(pw, uid);
  return true;
}
function slkHide() {
  SLK.hidden = true;
  document.body.classList.remove('locked');
}
function slkPass() {
  slkOK = true;
  slkFails = 0;
  slkHide();
}
const slkOff = () => lsg(LS + '-slkoff') === '1';
function slkNeed() {
  if (slkOff()) {
    slkOK = true;
    slkHide();
    return;
  }
  if (!slkOK) slkShow();
}
async function slkShow(pw) {
  slkOK = false;
  const can = await bioCan(),
    bio = can && bioMine(),
    mail = lsg(LS + '-mail') || '';
  SLK.innerHTML = `<div class="au"><img class="logo" src="apple-touch-icon.png" alt=""><h1>Schichtwerk</h1><div class="sub">Gesperrt – bitte bestätigen, dass du es bist</div>
  ${bio ? `<button type="button" class="btn y" id="slkBio">${BIO_N === 'Face ID' ? '🙂' : '👆'} Mit ${BIO_N} entsperren</button>` : ''}
  <form id="slkF"${bio && !pw ? ' hidden' : ''}><input type="email" name="u" value="${esc(mail)}" autocomplete="username" hidden>
    <label>Passwort deines Kontos<input type="password" name="pw" autocomplete="current-password" required></label><div class="msg" role="alert"></div>
    <button class="btn ${bio ? 'ghost' : 'y'}">Mit Passwort entsperren</button></form>
  ${bio ? `<div class="msg" id="slkM" role="alert"></div>` : ''}
  <div class="lnks">${bio && !pw ? '<button type="button" class="x" id="slkPw">Passwort benutzen</button>' : '<span></span>'}<button type="button" class="x" id="slkOut">Abmelden</button></div></div>`;
  SLK.hidden = false;
  document.body.classList.add('locked');
  if (!bio || pw) {
    const i = SLK.querySelector('input[name=pw]');
    setTimeout(() => i && i.focus(), 80);
  }
  if (bio && !pw && !slkAuto) {
    slkAuto = true;
    slkBioGo(true);
  }
}
const slkMsg = t => {
  const m = SLK.querySelector('#slkF:not([hidden]) .msg') || $('#slkM') || SLK.querySelector('.msg');
  if (m) m.textContent = t;
};
async function slkBioGo(auto) {
  const b = $('#slkBio');
  if (b) b.disabled = true;
  try {
    if (await bioCheck()) return slkPass();
    slkMsg(BIO_N + ' nicht bestätigt.');
  } catch (x) {
    const n = x && x.name;
    if (auto && n === 'NotAllowedError') return; // iOS erlaubt den Aufruf oft erst nach Antippen
    slkMsg(
      n === 'NotAllowedError'
        ? 'Abgebrochen. Nochmal tippen oder Passwort benutzen.'
        : n === 'InvalidStateError' || n === 'NotFoundError'
          ? BIO_N + '-Schlüssel nicht mehr da. Bitte mit Passwort entsperren und neu einrichten.'
          : BIO_N + ' ging nicht. Bitte Passwort benutzen.'
    );
  } finally {
    if (b && b.isConnected) b.disabled = false;
  }
}
SLK.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'slkBio') slkBioGo(false);
  else if (t.id === 'slkPw') slkShow(true);
  else if (t.id === 'slkOut') {
    if (confirm('Abmelden? Danach meldest du dich mit E-Mail, Passwort und Code neu an.'))
      logout(false).then(() => {
        slkOK = false;
      });
  }
});
SLK.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target,
    b = f.querySelector('.btn'),
    pw = f.pw.value;
  if (Date.now() < slkWait) {
    slkMsg(`Zu viele Versuche. Warte ${Math.ceil((slkWait - Date.now()) / 1000)} s.`);
    return;
  }
  b.disabled = true;
  slkMsg('Wird geprüft …');
  try {
    if (await pwCheck(pw)) {
      const had = bioMine();
      slkPass();
      if (!had && (await bioCan()) && !lsg(LS + '-bioask')) slkOffer();
      return;
    }
    slkFails++;
    f.pw.value = '';
    if (slkFails >= 5) slkWait = Date.now() + 30000 * Math.pow(2, slkFails - 5);
    slkMsg(slkFails >= 5 ? 'Falsches Passwort. Kurz warten …' : `Falsches Passwort (${slkFails}/5)`);
  } catch (x) {
    slkMsg(
      String(x && x.message) === 'offline'
        ? 'Ohne Internet kann das Passwort hier noch nicht geprüft werden. Internet an oder ' +
            BIO_N +
            ' benutzen.'
        : 'Prüfen ging nicht: ' + errTxt(x)
    );
  } finally {
    if (b.isConnected) b.disabled = false;
  }
});
function slkOffer() {
  openSheet(
    `<h2>${BIO_N} zum Entsperren?</h2><form class="f"><p>Dann öffnest du die App künftig mit ${BIO_N} statt mit dem Passwort.</p><p class="note">Geht auch später: Menü → Einstellungen → Start-Sperre.</p><div class="row"><button type="button" class="btn ghost" data-close id="bioNo">Später</button><button class="btn y">Einrichten</button></div></form>`,
    () => {
      bioAdd()
        .then(() => {
          toast(BIO_N + ' ist eingerichtet ✓');
          pinUI();
        })
        .catch(x =>
          toast(
            x && x.name === 'NotAllowedError'
              ? 'Abgebrochen.'
              : BIO_N + ' ging nicht: ' + ((x && x.message) || x)
          )
        );
    }
  );
  const n = $('#bioNo');
  if (n) n.addEventListener('click', () => lss(LS + '-bioask', '1'));
}
async function slkUI() {
  const i = $('#pinInfo'),
    bt = $('#pinBtns');
  if (!i) return;
  const can = await bioCan(),
    bio = bioMine();
  const off = slkOff();
  i.innerHTML = off
    ? `Start-Sperre ist <b>aus</b>: Die App öffnet sich ohne ${can ? BIO_N + ' oder ' : ''}Passwort. Wer dein entsperrtes Handy hat, sieht deine Einträge.`
    : `Start-Sperre ist <b>an</b>: Die App fragt bei jedem Start und nach 5 Minuten im Hintergrund nach ${can ? BIO_N + ' oder ' : ''}deinem Passwort.<br>${!me ? '' : !can ? 'Dieses Gerät bietet kein ' + BIO_N + ' für Web-Apps – du entsperrst mit dem Passwort.' : bio ? BIO_N + ' ist eingerichtet ✓' : BIO_N + ' ist noch nicht eingerichtet – du entsperrst mit dem Passwort.'}`;
  const tg = !me
    ? ''
    : off
      ? '<button class="btn y" id="slkOn">Start-Sperre einschalten</button>'
      : '<button class="btn ghost" id="slkOffB">Start-Sperre ausschalten</button>';
  bt.innerHTML =
    tg +
    (off || !me || !can
      ? ''
      : bio
        ? `<button class="btn ghost" id="bioSet">${BIO_N} neu einrichten</button><button class="btn ghost" id="bioDel">${BIO_N} entfernen</button>`
        : `<button class="btn y" id="bioSet">${BIO_N} einrichten</button>`);
}
document.addEventListener('click', async e => {
  const t = e.target.closest('#slkOn,#slkOffB');
  if (!t) return;
  if (t.id === 'slkOn') {
    lss(LS + '-slkoff', null);
    toast('Start-Sperre ist an');
    slkUI();
    return;
  }
  if (!t.dataset.arm) {
    t.dataset.arm = 1;
    t.textContent = 'Wirklich ausschalten?';
    return;
  }
  // Ausschalten nur mit Bestätigung durch Face ID/Fingerabdruck, falls eingerichtet
  if (bioMine() && (await bioCan())) {
    t.disabled = true;
    try {
      if (!(await bioCheck())) {
        toast('Nicht bestätigt');
        return;
      }
    } catch (x) {
      toast('Nicht bestätigt');
      return;
    } finally {
      t.disabled = false;
    }
  }
  lss(LS + '-slkoff', '1');
  toast('Start-Sperre ist aus');
  slkUI();
});
document.addEventListener('click', async e => {
  const t = e.target.closest('#bioSet,#bioDel');
  if (!t) return;
  if (t.id === 'bioDel') {
    if (!t.dataset.arm) {
      t.dataset.arm = 1;
      t.textContent = 'Wirklich entfernen?';
      return;
    }
    lss(BIO, null);
    toast('Entfernt – entsperren nur noch mit Passwort');
    slkUI();
    return;
  }
  t.disabled = true;
  try {
    await bioAdd();
    toast(BIO_N + ' ist eingerichtet ✓');
  } catch (x) {
    toast(
      x && x.name === 'NotAllowedError' ? 'Abgebrochen.' : BIO_N + ' ging nicht: ' + ((x && x.message) || x)
    );
  } finally {
    slkUI();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    slkBg = Date.now();
    return;
  }
  if (me && slkOK && !slkOff() && slkBg && Date.now() - slkBg > SLK_BG && $('#auth').hidden) {
    slkOK = false;
    slkAuto = false;
    slkShow();
  }
});

const WG_SRC =
  '// Schichtwerk \u2013 Widget f\u00fcr Sperr- und Home-Bildschirm (Scriptable)\n// Enth\u00e4lt deinen pers\u00f6nlichen Widget-Schl\u00fcssel: nicht weitergeben.\n// Er kann nur deinen Schicht-Status lesen, nichts \u00e4ndern. Sperren: Schichtwerk \u2192 Einstellungen \u2192 Sperrbildschirm-Widget.\nconst API = "__API__", KEY = "__KEY__", TOK = "__TOK__";\nconst fm = FileManager.local(), CF = fm.joinPath(fm.documentsDirectory(), "schichtwerk-widget.json");\nlet d = null, alt = false;\ntry {\n  const q = new Request(API); q.method = "POST"; q.timeoutInterval = 10;\n  q.headers = { "apikey": KEY, "Content-Type": "application/json" }; q.body = JSON.stringify({ tok: TOK });\n  const j = await q.loadJSON(); if (j && j.v) { d = j; fm.writeString(CF, JSON.stringify(j)); }\n} catch (e) {}\nif (!d && fm.fileExists(CF)) { try { d = JSON.parse(fm.readString(CF)); alt = true; } catch (e) {} }\nif (d && d.sse && new Date().getDay() === 6) d.se = d.sse; // samstags eigenes Arbeitsende\n\nconst fam = config.widgetFamily || (config.runsInApp ? "accessoryRectangular" : "systemSmall");\nconst now = new Date(), p2 = n => String(n).padStart(2, "0");\nconst ds = x => x.getFullYear() + "-" + p2(x.getMonth() + 1) + "-" + p2(x.getDate());\nconst at = t => { const a = String(t || "0:0").split(":").map(Number), x = new Date(now); x.setHours(a[0] || 0, a[1] || 0, 0, 0); return x; };\nconst sg = m => { const s = m < 0 ? "\u2212" : "+", a = Math.abs(Math.round(m)); return s + Math.floor(a / 60) + ":" + p2(a % 60); };\nconst hh = m => { const a = Math.max(0, Math.round(m)); return Math.floor(a / 60) + ":" + p2(a % 60); };\nconst tm = x => p2(x.getHours()) + ":" + p2(x.getMinutes());\nconst WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];\nlet refresh = new Date(now.getTime() + 15 * 60e3);\nconst soon = x => { if (x > now && x < refresh) refresh = x; };\n\n// ---------- Was gerade los ist ----------\n// V: { kind, icon, label, big (Date = l\u00e4uft live | Text), sub, frac (0\u20131 | null), left, right, todo, tl }\nlet V = { kind: "none", icon: "exclamationmark.circle", label: "SCHICHTWERK", big: "\u2013", sub: "App einmal \u00f6ffnen", frac: null, left: "Schichtwerk einmal \u00f6ffnen", right: "", todo: 0, tl: [] };\nif (d) {\n  const td = ds(now), today = (d.nx || []).find(x => x.d === td) || { w: false, t: "" };\n  const sb = at(d.sb), se = at(d.se), ps = d.ps ? at(d.ps) : null, pe = ps ? new Date(ps.getTime() + (d.sp || 0) * 60e3) : null;\n  let r = d.run && ds(new Date(d.run.start)) === td ? { start: d.run.start, pm: d.run.pm || 0, ps: d.run.ps, auto: d.run.auto } : null;\n  if (!r && d.auto && today.w && now >= sb && now < se && !(d.day === td && d.done)) r = { start: sb.getTime(), pm: 0, ps: null, auto: true };\n  if (r && (r.auto || d.auto) && ps && pe) { if (now >= pe && r.pm < (d.sp || 0) * 60e3 && !r.ps) r.pm = (d.sp || 0) * 60e3; else if (now >= ps && now < pe && !r.pm) r.ps = ps.getTime(); }\n  let done = d.day === td ? (d.done || 0) : 0;\n  // Automatische Schicht endet von selbst um Feierabend \u2013 auch wenn die App zu ist\n  if (r && r.auto && now >= se) { done += Math.max(0, (se - r.start - (r.ps ? se - r.ps : 0) - r.pm) / 60e3); r = null; }\n  [sb, ps, pe, se].forEach(x => x && soon(x));\n  const base = { todo: d.todo || 0, tl: d.tl || [], sal: d.sal || 0 };\n  if (r) {\n    const inP = !!r.ps, b = new Date(r.start + r.pm - done * 60e3);\n    const workMin = (now - b - (inP ? now - r.ps : 0)) / 60e3, leftMin = (se - now) / 60e3;\n    const total = Math.max(1, (se - new Date(r.start)) / 60e3);\n    V = { ...base, kind: inP ? "pause" : "run", icon: inP ? "cup.and.saucer.fill" : "timer",\n      label: inP ? "PAUSE SEIT " + tm(new Date(r.ps)) : "IN SCHICHT \u00b7 SEIT " + tm(new Date(r.start)),\n      big: inP ? hh(workMin) : b, sub: "gearbeitet", frac: Math.min(1, Math.max(0, 1 - leftMin / total)),\n      left: leftMin > 0 ? "Feierabend " + d.se : "Feierabend war " + d.se, right: leftMin > 0 ? "noch " + hh(leftMin) : "beenden",\n      end: leftMin > 0 ? se : null, leftMin };\n  } else if (today.w && now < sb) {\n    V = { ...base, kind: "pre", icon: "sunrise.fill", label: "HEUTE " + d.sb + "\u2013" + d.se + (today.m ? " \u00b7 " + today.m.toUpperCase() : ""),\n      big: sb, sub: "bis Schichtbeginn", frac: null, left: "Gleitzeit " + sg(base.sal), right: "" };\n  } else {\n    const nxt = (d.nx || []).find(x => x.w && (x.d > td || (x.d === td && now < sb)));\n    const autoDone = !done && !(d.run && ds(new Date(d.run.start)) === td) && d.auto && today.w && now >= se ? (se - sb) / 60e3 - (d.sp || 0) : 0;\n    const nd = nxt ? new Date(nxt.d + "T12:00:00") : null;\n    V = done || autoDone\n      ? { ...base, kind: "done", icon: "checkmark.seal.fill", label: "FEIERABEND", big: (autoDone ? "~" : "") + hh(done || autoDone) + " h", sub: "heute gearbeitet", frac: 1,\n          left: "Gleitzeit " + sg(base.sal), right: nd ? WD[nd.getDay()] + " " + d.sb : "" }\n      : { ...base, kind: "off", icon: "moon.stars.fill", label: today.t && today.t !== "frei" ? today.t.toUpperCase() : "HEUTE FREI",\n          big: nd ? WD[nd.getDay()] + " " + d.sb : "\u2013", sub: "n\u00e4chste Schicht", frac: null, left: "Gleitzeit " + sg(base.sal), right: "" };\n  }\n}\n\n// ---------- Bausteine ----------\nconst ACC = fam.indexOf("accessory") === 0;\nconst GREEN = new Color("#2a2f37"), DEEP = new Color("#121418"), NIGHT = new Color("#07080a"), ORANGE = new Color("#ff9f0a"), WHITE = Color.white();\nconst F = (n, s) => ({ r: Font.regularRoundedSystemFont, m: Font.mediumRoundedSystemFont, s: Font.semiboldRoundedSystemFont, b: Font.boldRoundedSystemFont, h: Font.heavyRoundedSystemFont })[n](s);\nfunction T(st, s, font, color, op) { const t = st.addText(String(s)); t.font = font; t.lineLimit = 1; t.minimumScaleFactor = 0.6; if (color) t.textColor = color; if (op != null) t.textOpacity = op; return t; }\nfunction D(st, dt, font, color) { const t = st.addDate(dt); t.applyTimerStyle(); t.font = font; t.lineLimit = 1; t.minimumScaleFactor = 0.6; t.leftAlignText(); if (color) t.textColor = color; return t; }\nfunction sym(st, name, size, color) { const s = SFSymbol.named(name) || SFSymbol.named("clock"); s.applyFont(Font.boldSystemFont(size)); const i = st.addImage(s.image); i.imageSize = new Size(size, size); if (color) i.tintColor = color; return i; }\nfunction bar(w, h, frac, track, fill) {\n  const c = new DrawContext(); c.size = new Size(w * 3, h * 3); c.opaque = false; c.respectScreenScale = false;\n  const rr = (x, wd, col) => { const p = new Path(); p.addRoundedRect(new Rect(x, 0, wd, h * 3), h * 1.5, h * 1.5); c.addPath(p); c.setFillColor(col); c.fillPath(); };\n  rr(0, w * 3, track); if (frac > 0) rr(0, Math.max(h * 3, w * 3 * frac), fill); return c.getImage();\n}\nfunction ring(sz, frac, track, fill) {\n  const S = sz * 3, c = new DrawContext(); c.size = new Size(S, S); c.opaque = false; c.respectScreenScale = false;\n  const lw = S * 0.1, R = S / 2 - lw, arc = (a0, a1, col) => { const p = new Path(), pts = []; for (let i = 0; i <= 90; i++) { const a = a0 + (a1 - a0) * i / 90; pts.push(new Point(S / 2 + R * Math.cos(a), S / 2 + R * Math.sin(a))); } p.addLines(pts); c.addPath(p); c.setStrokeColor(col); c.setLineWidth(lw); c.strokePath(); };\n  arc(-Math.PI / 2, Math.PI * 1.5, track); if (frac > 0) arc(-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, fill); return c.getImage();\n}\nconst big = (st, size, color) => V.big instanceof Date ? D(st, V.big, F("b", size), color) : T(st, V.big, F("b", size), color);\n\nconst w = new ListWidget(); w.url = "https://kreutzi92.github.io/Schichtwerk/";\n\nif (fam === "accessoryInline") {\n  // Zeile \u00fcber der Uhr: ein Symbol, ein Satz\n  const st = w.addStack(); sym(st, V.icon, 12);\n  const nb = V.big instanceof Date ? "" : V.big;\n  const s = " " + ({ run: V.end ? "noch " + hh(V.leftMin) + " \u00b7 bis " + (d && d.se) : "Schicht beenden", pause: "Pause \u00b7 " + nb + " h gearbeitet",\n    pre: "Heute ab " + (d && d.sb), done: "Feierabend \u00b7 " + nb, off: "Frei \u00b7 n\u00e4chste " + nb, none: "Schichtwerk \u00f6ffnen" })[V.kind];\n  T(st, s, F("s", 13));\n} else if (fam === "accessoryCircular") {\n  // Rund: Fortschritt der Schicht, in der Mitte die Restzeit\n  w.addAccessoryWidgetBackground = true;\n  if (V.frac != null) w.backgroundImage = ring(76, V.frac, new Color("#ffffff", 0.25), WHITE);\n  const c = w.addStack(); c.layoutVertically(); c.centerAlignContent();\n  const r1 = c.addStack(); r1.addSpacer(); sym(r1, V.icon, 11); r1.addSpacer();\n  const r2 = c.addStack(); r2.addSpacer(); T(r2, V.kind === "run" ? hh(V.leftMin || 0) : V.kind === "pause" ? "Pause" : V.kind === "done" ? "\u2713" : V.kind === "pre" ? d.sb : "frei", F("b", 15)); r2.addSpacer();\n  if (V.kind === "run") { const r3 = c.addStack(); r3.addSpacer(); T(r3, "noch", F("m", 9), null, 0.7); r3.addSpacer(); }\n} else if (ACC) {\n  // Sperrbildschirm breit \u2013 ruhig und klar: Kopfzeile (Kapit\u00e4lchen), gro\u00dfe Zahl, feiner Fortschrittsbalken.\n  // Parameter "rest" = gro\u00dfer Countdown bis Feierabend\n  const rest = String(args.widgetParameter || "").toLowerCase().indexOf("rest") === 0 && V.end;\n  w.addAccessoryWidgetBackground = true; w.setPadding(6, 10, 7, 10);\n  let hl = "", hr = "", ic = V.icon;\n  if (rest) { ic = "flag.checkered"; hl = "BIS FEIERABEND"; hr = Math.round(V.frac * 100) + " %"; }\n  else if (V.kind === "run") { hl = "SEIT " + V.label.split("SEIT ")[1]; hr = V.end ? "NOCH " + hh(V.leftMin) : "\u00dcBER " + d.se; }\n  else if (V.kind === "pause") { hl = "PAUSE"; hr = V.end ? "NOCH " + hh(V.leftMin) : ""; }\n  else if (V.kind === "pre") { hl = "BEGINN " + d.sb; hr = "BIS " + d.se; }\n  else if (V.kind === "done") { hl = "FEIERABEND"; hr = V.right ? "N\u00c4CHSTE " + V.right.toUpperCase() : ""; }\n  else if (V.kind === "off") { hl = V.label; hr = "GLEITZEIT " + sg(V.sal || 0); }\n  else { hl = "SCHICHTWERK"; hr = ""; }\n  const h = w.addStack(); h.centerAlignContent(); h.spacing = 4;\n  if (V.todo) { sym(h, "bell.fill", 9); T(h, String(V.todo), F("b", 10)); T(h, "\u00b7", F("b", 10), null, 0.5); } else sym(h, ic, 9);\n  T(h, hl, F("s", 10), null, 0.72); h.addSpacer(); if (hr) T(h, hr, F("b", 10));\n  w.addSpacer();\n  const m = w.addStack(); m.bottomAlignContent();\n  if (rest) D(m, V.end, F("b", 28));\n  else if (V.big instanceof Date) D(m, V.big, F("b", 28));\n  else { T(m, V.big, F("b", 28)); if (V.kind === "pause") { m.addSpacer(4); T(m, "h", F("s", 13), null, 0.6); } }\n  if (V.kind === "off" && !(V.big instanceof Date)) { m.addSpacer(5); T(m, "n\u00e4chste Schicht", F("m", 10), null, 0.6); }\n  w.addSpacer();\n  if (V.frac != null) w.addImage(bar(140, 3, V.frac, new Color("#ffffff", 0.22), WHITE)).imageSize = new Size(140, 3);\n} else {\n  // ---------- Home-Bildschirm: Schichtwerk-Look \u2013 Grafit, Glas-Karten, Orange, Fortschrittsring ----------\n  const g = new LinearGradient(); g.colors = [new Color("#262a31"), new Color("#121418"), new Color("#07080a")]; g.locations = [0, 0.5, 1];\n  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g;\n  const fz = fam.replace(/^system/i, "").toLowerCase(), big = fz === "large" || fz === "extralarge", med = fz === "medium" || big;\n  w.setPadding(13, 14, 13, 14);\n  const glass = (st, r) => { st.backgroundColor = new Color("#ffffff", 0.08); st.borderColor = new Color("#ffffff", 0.16); st.borderWidth = 1; st.cornerRadius = r || 16; return st; };\n  const pillTxt = { run: "IN SCHICHT", pause: "PAUSE", pre: "HEUTE", done: "FEIERABEND", off: "FREI", none: "SCHICHTWERK" }[V.kind];\n  function pill(st) { const p = st.addStack(); p.backgroundColor = new Color("#ff9f0a", 0.2); p.borderColor = new Color("#ff9f0a", 0.45); p.borderWidth = 1; p.cornerRadius = 9; p.setPadding(3, 7, 3, 8); p.centerAlignContent(); p.spacing = 4;\n    sym(p, V.icon, 9, ORANGE); T(p, pillTxt, F("b", 9), ORANGE); }\n  function bell(st) { if (!V.todo) return; const b = st.addStack(); glass(b, 9); b.setPadding(3, 6, 3, 7); b.centerAlignContent(); b.spacing = 3; sym(b, "bell.fill", 9, WHITE); T(b, String(V.todo), F("b", 10), WHITE); }\n  // Ring mit Inhalt in der Mitte\n  function dial(st, D0) {\n    const r = st.addStack(); r.size = new Size(D0, D0); r.layoutVertically(); r.centerAlignContent();\n    const C = new DrawContext(), S = D0 * 3; C.size = new Size(S, S); C.opaque = false; C.respectScreenScale = false;\n    const lw = S * 0.075, R = S / 2 - lw / 2 - 2;\n    C.setFillColor(new Color("#ffffff", 0.06)); C.fillEllipse(new Rect(lw, lw, S - 2 * lw, S - 2 * lw));\n    const arc = (a0, a1, col) => { const p = new Path(), pts = []; for (let i = 0; i <= 120; i++) { const a = a0 + (a1 - a0) * i / 120; pts.push(new Point(S / 2 + R * Math.cos(a), S / 2 + R * Math.sin(a))); } p.addLines(pts); C.addPath(p); C.setStrokeColor(col); C.setLineWidth(lw); C.strokePath(); };\n    arc(-Math.PI / 2, Math.PI * 1.5, new Color("#ffffff", 0.13));\n    const fr = V.frac == null ? 0 : V.frac;\n    if (fr > 0) { arc(-Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fr, ORANGE);\n      const a = -Math.PI / 2 + Math.PI * 2 * fr; C.setFillColor(WHITE); C.fillEllipse(new Rect(S / 2 + R * Math.cos(a) - lw * 0.42, S / 2 + R * Math.sin(a) - lw * 0.42, lw * 0.84, lw * 0.84)); }\n    r.backgroundImage = C.getImage();\n    const line = (fn) => { const l = r.addStack(); l.addSpacer(); fn(l); l.addSpacer(); };\n    r.addSpacer();\n    const sz = Math.round(D0 * 0.19);\n    if (V.kind === "off") line(l => sym(l, "moon.stars.fill", Math.round(D0 * 0.24), WHITE));\n    else if (V.big instanceof Date) line(l => { const t = D(l, V.big, F("b", sz), WHITE); t.centerAlignText(); });\n    else line(l => T(l, String(V.big).replace(" h", ""), F("b", sz + 2), WHITE));\n    line(l => T(l, { run: "gearbeitet", pause: "Pause", pre: "bis Beginn", done: "Std. heute", off: "heute frei", none: "keine Daten" }[V.kind], F("s", Math.max(9, Math.round(D0 * 0.085))), WHITE, 0.6));\n    r.addSpacer();\n  }\n  if (!med) {\n    // Klein: Status, Ring, Fu\u00dfzeile\n    const h = w.addStack(); h.centerAlignContent(); pill(h); h.addSpacer(); bell(h);\n    w.addSpacer();\n    const c = w.addStack(); c.addSpacer(); dial(c, 92); c.addSpacer();\n    w.addSpacer();\n    const f = w.addStack(); f.centerAlignContent();\n    const fl = V.kind === "run" || V.kind === "pause" ? "bis " + d.se : V.kind === "pre" ? d.sb + "\u2013" + d.se : V.kind === "done" || V.kind === "off" ? "n\u00e4chste" : "";\n    const fr = V.kind === "run" || V.kind === "pause" ? (V.end ? "noch " + hh(V.leftMin) : "beenden") : V.kind === "pre" ? "" : V.kind === "done" ? V.right : V.kind === "off" ? String(V.big) : "";\n    T(f, fl, F("m", 11), WHITE, 0.65); f.addSpacer(); T(f, fr, F("b", 12), ORANGE);\n  } else {\n    // Mittel/Gro\u00df: Ring links, Glas-Karten rechts\n    const row = w.addStack(); row.centerAlignContent();\n    dial(row, 126); row.addSpacer(14);\n    const col = row.addStack(); col.layoutVertically(); col.spacing = 7;\n    const h = col.addStack(); h.centerAlignContent(); pill(h); h.addSpacer(); bell(h);\n    const c1 = glass(col.addStack()); c1.layoutVertically(); c1.setPadding(8, 11, 8, 11); c1.spacing = 1;\n        if (V.end) { T(c1, "BIS FEIERABEND " + d.se, F("s", 9), WHITE, 0.6); D(c1, V.end, F("b", 22), ORANGE); }\n    else if (V.kind === "pre") { T(c1, "SCHICHT HEUTE", F("s", 9), WHITE, 0.6); T(c1, d.sb + " \u2013 " + d.se, F("b", 20), ORANGE); }\n    else if (V.kind === "run") { T(c1, "FEIERABEND WAR", F("s", 9), WHITE, 0.6); T(c1, d.se, F("b", 22), ORANGE); }\n    else { T(c1, "N\u00c4CHSTE SCHICHT", F("s", 9), WHITE, 0.6); T(c1, (V.kind === "done" ? V.right : String(V.big)) || "\u2013", F("b", 20), ORANGE); }\n    const c2 = glass(col.addStack()); c2.setPadding(7, 11, 7, 11); c2.centerAlignContent();\n    const c2l = c2.addStack(); c2l.layoutVertically(); T(c2l, "GLEITZEIT", F("s", 9), WHITE, 0.6); T(c2l, sg(V.sal || 0) + " h", F("b", 14), WHITE);\n    c2.addSpacer();\n    if (V.frac != null && (V.kind === "run" || V.kind === "pause")) { const c2r = c2.addStack(); c2r.layoutVertically(); T(c2r, "GESCHAFFT", F("s", 9), WHITE, 0.6); T(c2r, Math.round(V.frac * 100) + " %", F("b", 14), WHITE); }\n    else if (d && d.wks) { const c2r = c2.addStack(); c2r.layoutVertically(); T(c2r, "WOCHE IST / SOLL", F("s", 9), WHITE, 0.6); T(c2r, hh(d.wk || 0) + " / " + hh(d.wks), F("b", 14), WHITE); }\n    if (big) {\n      w.addSpacer(12);\n      const t = glass(w.addStack(), 18); t.layoutVertically(); t.setPadding(10, 12, 10, 12); t.spacing = 6;\n      T(t, "AUFGABEN", F("s", 9), WHITE, 0.6);\n      const L = (V.tl && V.tl.length) ? V.tl : ["Alles erledigt \u2713"];\n      for (const x of L.slice(0, 3)) { const r = t.addStack(); r.centerAlignContent(); r.spacing = 6; sym(r, V.tl && V.tl.length ? "circle.fill" : "checkmark.circle.fill", 6, ORANGE); T(r, x, F("m", 12), WHITE, 0.9); }\n      w.addSpacer();\n    }\n  }\n  if (alt) { w.addSpacer(4); T(w, "offline \u2013 letzter Stand", F("r", 9), WHITE, 0.45); }\n}\nw.refreshAfterDate = refresh;\nif (config.runsInWidget) Script.setWidget(w);\nelse await w.presentAccessoryRectangular();\nScript.complete();\n';
const b64u = a => b64(a).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = a => [...new Uint8Array(a)].map(x => x.toString(16).padStart(2, '0')).join('');
const wgScript = t =>
  WG_SRC.replace('__API__', CL.url + '/rest/v1/rpc/widget_status')
    .replace('__KEY__', CL.key)
    .replace('__TOK__', t);
function wgUI() {
  const el = $('#wgCard');
  if (!el) return;
  const tok = lsg(LS + '-wtok');
  if (!cloudOn || !me || me.offline) {
    el.innerHTML = '<p class="note">Zum Einrichten anmelden und Internet an.</p>';
    return;
  }
  el.innerHTML = tok
    ? `<p class="note">Widget-Zugang ist aktiv ✓ – dein Sperrbildschirm zeigt Schichtzeit, Feierabend und offene Aufgaben.</p><div class="row"><button class="btn ghost" id="wgShow">Anleitung &amp; Skript</button><button class="btn ghost" id="wgOff">Widget-Zugang sperren</button></div>`
    : `<p class="note">Auf dem Sperrbildschirm sehen, wie lange du schon arbeitest (läuft live mit), wann Feierabend ist und was noch offen ist. Läuft über die kostenlose iPhone-App „Scriptable“. Android: noch nicht möglich.</p><div class="row"><button class="btn y" id="wgOn">Widget einrichten</button></div>`;
}
async function wgNew() {
  const t = b64u(rnd(32)),
    h = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const { error: e1 } = await sb.from('widget_tokens').delete().eq('user_id', me.id);
  if (e1) throw e1;
  const { error: e2 } = await sb.from('widget_tokens').insert({ hash: h });
  if (e2) throw e2;
  lss(LS + '-wtok', t);
  renderGreet();
  flush && flush();
  return t;
}
function wgSheet() {
  const t = lsg(LS + '-wtok');
  if (!t) return;
  openSheet(
    `<h2>Sperrbildschirm-Widget</h2><form class="f"><ol class="note" style="padding-left:18px;margin:0;display:grid;gap:6px">
  <li><a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a> aus dem App Store laden (kostenlos).</li>
  <li><b>Skript kopieren</b> tippen, in Scriptable oben rechts <b>+</b>, einfügen, oben als Namen <b>Schichtwerk</b> eintragen, <b>Fertig</b>.</li>
  <li>Sperrbildschirm lange drücken → <b>Anpassen</b> → <b>Sperrbildschirm</b> → Widget-Feld unter der Uhr → <b>Scriptable</b> → das <b>breite</b> Widget (oder das runde mit Fortschrittsring) wählen.</li>
  <li>Das neue Widget antippen → bei <b>Script</b> „Schichtwerk“ wählen. Fertig.</li><li><b>Home-Bildschirm:</b> Home-Bildschirm lange drücken → <b>Bearbeiten</b> → <b>Widget hinzufügen</b> → <b>Scriptable</b> → klein, mittel oder groß wählen → Widget antippen → Script „Schichtwerk“. Erscheint nur auf dem Home-Bildschirm, nicht auf dem Sperrbildschirm.</li><li><b>Tipp:</b> Ein zweites breites Widget daneben, gleiches Skript, bei <b>Parameter</b> <code>rest</code> eintragen → großer Countdown bis Feierabend.</li></ol>
  <p class="note"><b>Schon eingerichtet?</b> Für ein neues Design einfach erneut „Skript kopieren“, in Scriptable das Skript „Schichtwerk“ öffnen, alles markieren, einfügen, Fertig.</p><p class="note">Die Arbeitszeit läuft im Widget live mit. Feierabend-Rest und Aufgaben frischt iOS etwa alle 15–30 Minuten auf. Geht auch als Widget auf dem Home-Bildschirm.</p>
  <p class="note"><b>Das Skript enthält deinen persönlichen Schlüssel.</b> Damit kann man nur deinen Schicht-Status lesen, nichts ändern. Trotzdem nicht weitergeben. Bei Verdacht: „Widget-Zugang sperren“.</p>
  <div class="row"><button type="button" class="btn y" id="wgCopy">Skript kopieren</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  $('#wgCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(wgScript(t));
      toast('Skript kopiert – jetzt in Scriptable einfügen');
    } catch (e) {
      toast('Kopieren nicht erlaubt');
    }
  });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('#wgOn,#wgShow,#wgOff');
  if (!b) return;
  if (b.id === 'wgShow') return wgSheet();
  if (b.id === 'wgOff') {
    if (!b.dataset.arm) {
      b.dataset.arm = 1;
      b.textContent = 'Wirklich sperren?';
      return;
    }
    b.disabled = true;
    const { error } = await sb.from('widget_tokens').delete().eq('user_id', me.id);
    if (error) {
      toast('Nicht gesperrt: ' + errTxt(error));
      b.disabled = false;
      return;
    }
    lss(LS + '-wtok', null);
    if (S.get('wsum')) del('wsum');
    toast('Widget-Zugang gesperrt – das Widget zeigt nichts Neues mehr');
    wgUI();
    return;
  }
  b.disabled = true;
  try {
    await wgNew();
    wgUI();
    wgSheet();
  } catch (x) {
    toast('Ging nicht: ' + errTxt(x));
    b.disabled = false;
  }
});
