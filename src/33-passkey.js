// ======================================================================
// 33-passkey.js
// Face ID / Passkey als Anmeldung (zählt erst nach Bestätigung mit Code).
// ======================================================================

// --- Face ID / Passkey ---
// Ein Passkey ersetzt Passwort + Code, zählt aber nur, wenn er mit Code bestätigt wurde
// (Tabelle passkey_trust, Regel in der Datenbank). Gerät und Face ID bleiben bei Apple.
const pkOK = () => !!(window.PublicKeyCredential && navigator.credentials && sb && sb.auth.passkey);
let meVia = '';
const pkErr = x => {
  const m = String((x && x.message) || x || '');
  if (/NotAllowed|abort|cancel|timed out/i.test(m) || (x && x.name === 'NotAllowedError'))
    return 'Abgebrochen.';
  if (/not support/i.test(m)) return 'Dieses Gerät oder dieser Browser kann keine Passkeys.';
  if (/InvalidState|already/i.test(m)) return 'Auf diesem Gerät ist schon ein Passkey für dein Konto.';
  return errTxt(x);
};
async function pkLogin(b) {
  b.disabled = true;
  msg('');
  try {
    const { error } = await sb.auth.signInWithPasskey();
    if (error) throw error;
    slkPass();
    await gate();
  } catch (x) {
    msg(
      /not found|no.*credential|unknown/i.test(String(x && x.message))
        ? 'Kein passender Passkey. Melde dich mit Passwort an und richte Face ID im Menü unter „Konto“ ein.'
        : pkErr(x)
    );
  } finally {
    if (b.isConnected) b.disabled = false;
  }
}
async function pkList() {
  const [{ data: L, error: e1 }, { data: T, error: e2 }] = await Promise.all([
    sb.auth.passkey.list(),
    sb.from('passkey_trust').select('cred_id')
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const ok = new Set((T || []).map(r => r.cred_id));
  const arr = Array.isArray(L) ? L : (L && (L.passkeys || L.data)) || [];
  return arr.map(p => ({ ...p, trusted: ok.has(p.id) }));
}
async function pkAdd() {
  const { data, error } = await sb.auth.registerPasskey();
  if (error) throw error;
  let id = data && (data.id || (data.passkey && data.passkey.id));
  if (!id) {
    const L = await pkList();
    const n = L.filter(p => !p.trusted).sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at))
    )[0];
    id = n && n.id;
  }
  if (!id) throw new Error('Passkey angelegt, aber nicht gefunden – bitte nochmal.');
  const { error: e2 } = await sb.from('passkey_trust').insert({ cred_id: id });
  if (e2) throw e2;
  lss(LS + '-pkask', '1');
}
async function pkDel(id) {
  const { error } = await sb.auth.passkey.delete({ passkeyId: id });
  if (error) throw error;
  await sb.from('passkey_trust').delete().eq('cred_id', id);
}
async function pkCard() {
  const el = $('#pkBox');
  if (!el) return;
  if (!pkOK()) {
    el.innerHTML = '<p class="note">Face ID: Dieser Browser kann keine Passkeys.</p>';
    return;
  }
  if (meVia === 'passkey') {
    el.innerHTML =
      '<p class="note">Angemeldet mit Face ID ✓ · Zum Verwalten der Passkeys einmal mit Passwort und Code anmelden.</p>';
    return;
  }
  let L = [];
  try {
    L = await pkList();
  } catch (x) {
    el.innerHTML = '<p class="note">Face ID: ' + esc(errTxt(x)) + '</p>';
    return;
  }
  const bad = L.filter(p => !p.trusted),
    dt = t => (t ? new Date(t).toLocaleDateString('de-DE') : '–');
  el.innerHTML = `<h3>Face ID</h3>${bad.length ? `<div class="warn">⚠ An deinem Konto hängt ${bad.length === 1 ? 'ein Passkey' : bad.length + ' Passkeys'}, ${bad.length === 1 ? 'den' : 'die'} du nicht mit Code bestätigt hast. Solange ${bad.length === 1 ? 'er' : 'sie'} da ${bad.length === 1 ? 'ist' : 'sind'}, geht keine Anmeldung per Face ID. Warst du das nicht, lösch ${bad.length === 1 ? 'ihn' : 'sie'} und ändere dein Passwort.</div>` : ''}
  ${
    L.length
      ? `<div class="list">${L.map(p => `<div class="it"><div><b>${esc(p.friendly_name || 'Passkey')}</b><div class="s">angelegt ${dt(p.created_at)} · zuletzt ${dt(p.last_used_at)}${p.trusted ? ' · bestätigt ✓' : ' · <b>nicht bestätigt</b>'}</div></div><div class="v"><button class="x" data-pkdel="${esc(p.id)}">Löschen</button></div></div>`).join('')}</div>`
      : '<p class="note">Melde dich künftig mit Face ID an – ohne Passwort und ohne Code. Der Schlüssel liegt im iCloud-Schlüsselbund und verlässt dein Gerät nicht ungeschützt.</p>'
  }
  <div class="row"><button class="btn ghost" id="pkAdd">${L.length ? 'Weiteres Gerät hinzufügen' : 'Face ID einrichten'}</button></div>`;
}
document.addEventListener('click', async e => {
  const t = e.target.closest('#pkAdd,[data-pkdel]');
  if (!t) return;
  t.disabled = true;
  try {
    if (t.id === 'pkAdd') {
      await pkAdd();
      toast('Face ID ist eingerichtet ✓');
    } else {
      if (!confirm('Diesen Passkey löschen?')) return;
      await pkDel(t.dataset.pkdel);
      toast('Passkey gelöscht');
    }
    await pkCard();
  } catch (x) {
    toast(pkErr(x));
  } finally {
    if (t.isConnected) t.disabled = false;
  }
});
async function pkOffer() {
  if (meVia !== 'aal2' || !pkOK() || lsg(LS + '-pkask') || !$('#ov').hidden || !$('#auth').hidden) return;
  let L = [];
  try {
    L = await pkList();
  } catch (e) {
    return;
  }
  if (L.length) {
    lss(LS + '-pkask', '1');
    return;
  }
  openSheet(
    `<h2>Face ID einrichten?</h2><form class="f"><p>Dann meldest du dich nächstes Mal nur mit Face ID an – ohne Passwort und ohne Code.</p><p class="note">Geht auch später: Menü → Konto.</p><div class="row"><button type="button" class="btn ghost" data-close id="pkNo">Später</button><button class="btn y">Einrichten</button></div></form>`,
    () => {
      pkAdd()
        .then(() => {
          toast('Face ID ist eingerichtet ✓');
          pkCard();
        })
        .catch(x => toast(pkErr(x)));
    }
  );
  const n = $('#pkNo');
  if (n) n.addEventListener('click', () => lss(LS + '-pkask', '1'));
}

const IDLE = 7 * 864e5,
  actGet = () => {
    try {
      return +localStorage.getItem(LS + '-act') || 0;
    } catch (e) {
      return 0;
    }
  },
  actSet = () => {
    try {
      localStorage.setItem(LS + '-act', String(Date.now()));
    } catch (e) {}
  };
document.addEventListener('visibilitychange', () => {
  if (me && !document.hidden && Date.now() - actGet() > IDLE) {
    logout(true).then(() =>
      authShow('login', 'Aus Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.')
    );
    return;
  }
  if (me) actSet();
});
setInterval(() => {
  if (me && !document.hidden) actSet();
}, 6e5);
async function gate() {
  let ses = null;
  try {
    const r = await sb.auth.getSession();
    ses = r.data.session;
  } catch (e) {}
  if (ses && actGet() && Date.now() - actGet() > IDLE) {
    await logout(true);
    return authShow('login', 'Aus Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.');
  }
  if (!ses && lsg(OWN) && actGet() && Date.now() - actGet() > IDLE) {
    me = null;
    acctUI();
    return authShow('login', 'Aus Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.');
  }
  if (!ses) {
    const own = lsg(OWN);
    if (own && !navigator.onLine) {
      me = { id: own, offline: true };
      authHide();
      slkNeed();
      syncInfo();
      acctUI();
      return;
    }
    me = null;
    acctUI();
    authShow('login');
    return;
  }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.currentLevel === 'aal2') {
    meVia = 'aal2';
    return enter(ses.user);
  }
  if (aal && (aal.currentAuthenticationMethods || []).some(m => m.method === 'passkey')) {
    const { data: ok, error } = await sb.rpc('session_ok');
    if (ok === true) {
      meVia = 'passkey';
      return enter(ses.user);
    }
    if (error && !navigator.onLine) {
      const own = lsg(OWN);
      if (own) {
        me = { id: own, offline: true };
        authHide();
        slkNeed();
        syncInfo();
        acctUI();
        return;
      }
    }
    try {
      await sb.auth.signOut();
    } catch (e) {}
    me = null;
    acctUI();
    return authShow(
      'login',
      'Face ID ist für dein Konto gerade gesperrt, weil dort ein Passkey hängt, den du nicht bestätigt hast. Melde dich mit Passwort und Code an und prüf unter Menü → Konto.'
    );
  }
  if (aal && aal.nextLevel === 'aal2') return authShow('mfa');
  authShow('enroll');
}
async function enter(u) {
  const prev = lsg(OWN);
  if (prev && prev !== u.id) {
    S.clear();
    outbox = {};
    saveOb();
    lss(LP, null);
    saveLocal();
  }
  if (!prev && S.size) {
    for (const id of S.keys()) outbox[id] = Date.now();
    saveOb();
    toast('Deine bisherigen Einträge werden in dein Konto übernommen');
  }
  lss(OWN, u.id);
  lss(LS + '-mail', u.email || '');
  me = u;
  actSet();
  authHide();
  slkNeed();
  slkUI();
  acctUI();
  render();
  await sync();
  acctUI();
  pushRefresh(true);
  autoRun();
  maybeSetup();
  setTimeout(pkOffer, 1500);
}
async function logout(force) {
  if (online()) await flush();
  if (
    !force &&
    Object.keys(outbox).length &&
    !confirm(
      'Einige Änderungen sind noch nicht hochgeladen und gehen auf diesem Handy verloren. Trotzdem abmelden?'
    )
  )
    return;
  try {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    const s = reg && (await reg.pushManager.getSubscription());
    if (s) {
      if (online()) await sb.from('push_subs').delete().eq('endpoint', s.endpoint);
      await s.unsubscribe();
    }
  } catch (e) {}
  try {
    await sb.auth.signOut();
  } catch (e) {}
  S.clear();
  saveLocal();
  outbox = {};
  saveOb();
  for (const k of [
    '-locks',
    '-pull',
    '-owner',
    '-cur',
    '-drv',
    '-bk',
    '-pwh',
    '-mail',
    '-wtok',
    '-pst',
    '-slkoff'
  ])
    lss(LS + k, null);
  me = null;
  render();
  acctUI();
  authShow('login');
}
