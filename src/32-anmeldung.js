// ======================================================================
// 32-anmeldung.js
// Anmeldung, Registrierung, 2-Faktor (Code-App), Passwort-Prüfung (pwned).
// ======================================================================

// --- Anmeldung ---
const ERR = {
  'Database error saving new user':
    'Für diese E-Mail ist keine Registrierung freigegeben. Frag den Admin der App.',
  'Invalid login credentials': 'E-Mail oder Passwort falsch.',
  'Email not confirmed': 'E-Mail ist noch nicht bestätigt. Schau in dein Postfach (auch Spam).',
  'User already registered': 'Für diese E-Mail gibt es schon ein Konto.'
};
const errTxt = e => {
  const m = (e && e.message) || String(e);
  if (ERR[m]) return ERR[m];
  if (/rate|too many|security purposes/i.test(m)) return 'Zu viele Versuche. Bitte etwas warten.';
  if (/invalid.*(totp|code)|code.*invalid|expired/i.test(m)) return 'Code falsch oder abgelaufen.';
  if (/fetch|network/i.test(m)) return 'Keine Verbindung zum Server.';
  return m;
};
const u8 = b => {
  const s = atob(b.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b.length % 4)) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function pwned(pw) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw)))]
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), {
      headers: { 'Add-Padding': 'true' }
    });
    if (!r.ok) return false;
    return (await r.text()).split('\n').some(l => {
      const [s, c] = l.trim().split(':');
      return s === h.slice(5) && +c > 0;
    });
  } catch (e) {
    return false;
  }
}
async function pwProblem(pw, pw2, mail) {
  if (pw.length < 12) return 'Passwort: mindestens 12 Zeichen.';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw))
    return 'Passwort: braucht Klein- und Großbuchstaben und eine Zahl.';
  if (pw !== pw2) return 'Die Passwörter stimmen nicht überein.';
  const lp = (mail || '').split('@')[0].toLowerCase();
  if (lp.length > 3 && pw.toLowerCase().includes(lp))
    return 'Das Passwort darf nicht deine E-Mail enthalten.';
  if (new Set(pw).size < 6) return 'Das Passwort ist zu einfach.';
  if (await pwned(pw)) return 'Dieses Passwort ist aus Datenlecks bekannt. Bitte ein anderes wählen.';
  return '';
}
const AU = $('#auth'),
  auB = $('#auB');
let afterMfa = null;
const fld = (n, l, t = 'text', ac = '', x = '') =>
  `<label>${l}<input name="${n}" type="${t}" autocomplete="${ac}" required ${x}></label>`;
const msg = (t, ok) => {
  const m = AU.querySelector('.msg');
  if (m) {
    m.textContent = t;
    m.classList.toggle('ok', !!ok);
  }
};
function authHide() {
  AU.hidden = true;
  document.body.classList.remove('authed-out');
}
async function authShow(mode, info, opt = {}) {
  AU.hidden = false;
  slkHide();
  document.body.classList.add('authed-out');
  const H = {
    login: 'Anmelden',
    register: 'Konto erstellen',
    reset: 'Passwort vergessen',
    newpw: 'Neues Passwort',
    enroll: 'Zweiten Faktor einrichten',
    mfa: 'Bestätigungscode',
    sent: 'Fast geschafft',
    confirmed: 'E-Mail bestätigt'
  };
  $('#auT').textContent = opt.firma ? 'Konto einrichten' : H[mode] || '';
  AU.dataset.mode = mode;
  let h = '';
  if (mode === 'login')
    h = `<form data-m="login">${fld('mail', 'E-Mail', 'email', 'username')}${fld('pw', 'Passwort', 'password', 'current-password')}<div class="msg" role="alert">${esc(info || '')}</div><button class="btn y">Anmelden</button>
    ${pkOK() ? '<button type="button" class="btn ghost" data-au="pk">Mit Face ID anmelden</button>' : ''}
    <div class="lnks"><button type="button" class="x" data-au="reset">Passwort vergessen?</button></div><p class="hint">Neu hier? Du bekommst vom Admin eine Einladung per E-Mail. Tippe auf den Link darin.</p></form>`;
  else if (mode === 'register')
    h = `<form data-m="register">${fld('mail', 'E-Mail', 'email', 'username')}${fld('pw', 'Passwort (mind. 12 Zeichen, Aa + Zahl)', 'password', 'new-password', 'minlength="12"')}${fld('pw2', 'Passwort wiederholen', 'password', 'new-password', 'minlength="12"')}
    <p class="hint">Deine Einträge werden auf einem Server in Frankfurt gespeichert (Supabase). Andere Nutzer sehen sie nicht. Wer die App betreibt, kann technisch auf die Datenbank zugreifen.</p>
    <label class="cb"><input type="checkbox" name="ok" required> Verstanden</label><div class="msg" role="alert"></div><button class="btn y">Konto erstellen</button>
    <div class="lnks"><button type="button" class="x" data-au="login">Ich habe schon ein Konto</button></div></form>`;
  else if (mode === 'reset')
    h = `<form data-m="reset">${fld('mail', 'E-Mail', 'email', 'username')}<div class="msg" role="alert"></div><button class="btn y">Link zum Zurücksetzen schicken</button><div class="lnks"><button type="button" class="x" data-au="login">Zurück</button></div></form>`;
  else if (mode === 'newpw')
    h = `<form data-m="newpw">${info ? `<p class="hint">${esc(info)}</p>` : ''}${opt.firma ? fld('firma', 'Wo arbeitest du? (Betrieb / Arbeitgeber)', 'text', 'organization', 'minlength="2" maxlength="80"') : ''}${fld('pw', 'Neues Passwort (mind. 12 Zeichen, Aa + Zahl)', 'password', 'new-password', 'minlength="12"')}${fld('pw2', 'Wiederholen', 'password', 'new-password', 'minlength="12"')}${opt.firma ? '<p class="hint">Deine Einträge werden auf einem Server in Frankfurt gespeichert (Supabase). Andere Nutzer sehen sie nicht. Der Admin sieht nur deinen Namen und deinen Betrieb. Wer die App betreibt, kann technisch auf die Datenbank zugreifen.</p><label class="cb"><input type="checkbox" name="ok" required> Verstanden</label>' : ''}<div class="msg" role="alert"></div><button class="btn y">${opt.firma ? 'Konto einrichten' : 'Passwort speichern'}</button></form>`;
  else if (mode === 'sent')
    h = `<form data-m="none"><p>${esc(info)}</p><p class="hint">Keine Mail da? Schau im Spam-Ordner nach.</p><div class="lnks"><button type="button" class="x" data-au="login">Zur Anmeldung</button></div></form>`;
  else if (mode === 'confirmed')
    h = `<form data-m="none"><p>Deine E-Mail ist bestätigt ✓</p><p class="hint">Hast du die App auf dem Home-Bildschirm? Dann öffne sie jetzt dort und melde dich an. Sonst geht es hier weiter.</p><button type="button" class="btn y" data-au="go">Hier weiter</button></form>`;
  else if (mode === 'mfa')
    h = `<form data-m="mfa"><p class="hint">Gib den 6-stelligen Code aus deiner Authenticator-App ein.</p><input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required><div class="msg" role="alert"></div><button class="btn y">Bestätigen</button><div class="lnks"><button type="button" class="x" data-au="out">Abmelden</button></div></form>`;
  else if (mode === 'enroll') {
    h = `<form data-m="none"><div class="hint">Einen Moment …</div></form>`;
    auB.innerHTML = h;
    try {
      const { data: fl } = await sb.auth.mfa.listFactors();
      for (const f of (fl && fl.all) || [])
        if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Handy ' + Date.now().toString(36)
      });
      if (error) throw error;
      AU.dataset.fid = data.id;
      h = `<form data-m="enroll"><p class="hint">Zum Schutz deines Kontos brauchst du bei jeder Anmeldung zusätzlich einen Code. Richte dafür eine Authenticator-App ein (z. B. die Passwörter-App vom iPhone, Google oder Microsoft Authenticator).</p>
      <a class="btn ghost" href="${esc(data.totp.uri)}">In Authenticator-App öffnen</a><img class="qr" alt="QR-Code" src="${esc(data.totp.qr_code)}"><div class="hint">Oder Schlüssel abtippen:</div><code>${esc(data.totp.secret)}</code>
      <label>Code aus der App<input name="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label><div class="msg" role="alert"></div><button class="btn y">Einrichten</button>
      <div class="lnks"><button type="button" class="x" data-au="out">Abmelden</button></div></form>`;
    } catch (e) {
      h = `<form data-m="none"><div class="msg" role="alert">${esc(errTxt(e))}</div><button type="button" class="btn y" data-au="go">Nochmal versuchen</button><div class="lnks"><button type="button" class="x" data-au="out">Abmelden</button></div></form>`;
    }
  }
  auB.innerHTML = h;
  const i = auB.querySelector('input');
  if (i && mode !== 'login') setTimeout(() => i.focus(), 50);
}
auB.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target,
    m = f.dataset.m,
    d = Object.fromEntries(new FormData(f)),
    b = f.querySelector('.btn.y');
  if (m === 'none') return;
  if (b) b.disabled = true;
  msg('');
  try {
    if (m === 'login') {
      const { data: li, error } = await sb.auth.signInWithPassword({ email: d.mail.trim(), password: d.pw });
      if (error) throw error;
      slkPass();
      if (li && li.user) pwhSave(d.pw, li.user.id);
      await gate();
    } else if (m === 'register') {
      const p = await pwProblem(d.pw, d.pw2, d.mail);
      if (p) {
        msg(p);
        return;
      }
      const { data, error } = await sb.auth.signUp({
        email: d.mail.trim(),
        password: d.pw,
        options: { emailRedirectTo: location.origin + location.pathname }
      });
      if (error) throw error;
      if (data.user && data.user.identities && !data.user.identities.length)
        throw new Error('User already registered');
      if (data.session) await gate();
      else
        authShow(
          'sent',
          `Wir haben dir eine Mail an ${d.mail.trim()} geschickt. Tippe auf den Link darin, dann meldest du dich hier an.`
        );
    } else if (m === 'reset') {
      const { error } = await sb.auth.resetPasswordForEmail(d.mail.trim(), {
        redirectTo: location.origin + location.pathname
      });
      if (error) throw error;
      authShow('sent', 'Falls es ein Konto mit dieser E-Mail gibt, ist ein Link zum Zurücksetzen unterwegs.');
    } else if (m === 'newpw') {
      const p = await pwProblem(d.pw, d.pw2, '');
      if (p) {
        msg(p);
        return;
      }
      if (f.firma && (d.firma || '').trim().length < 2) {
        msg('Bitte angeben, wo du arbeitest.');
        return;
      }
      const { data: nu, error } = await sb.auth.updateUser({ password: d.pw });
      if (error) throw error;
      if (f.firma) {
        const { error: e2 } = await sb.rpc('set_my_company', { p: d.firma.trim() });
        if (e2) toast('Betrieb nicht gespeichert – bitte später in den Einstellungen eintragen');
      }
      if (nu && nu.user) pwhSave(d.pw, nu.user.id);
      toast('Passwort geändert');
      await gate();
    } else if (m === 'enroll') {
      const { error } = await sb.auth.mfa.challengeAndVerify({
        factorId: AU.dataset.fid,
        code: d.code.trim()
      });
      if (error) throw error;
      toast('Zweiter Faktor ist eingerichtet');
      await gate();
    } else if (m === 'mfa') {
      const { data: fl } = await sb.auth.mfa.listFactors();
      const fa = fl && fl.totp && fl.totp[0];
      if (!fa) {
        authShow('enroll');
        return;
      }
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fa.id, code: d.code.trim() });
      if (error) throw error;
      const a = afterMfa;
      afterMfa = null;
      if (a) a();
      else await gate();
    }
  } catch (x) {
    msg(errTxt(x));
  } finally {
    if (b && b.isConnected) b.disabled = false;
  }
});
auB.addEventListener('click', e => {
  const t = e.target.closest('[data-au]');
  if (!t) return;
  const a = t.dataset.au;
  if (a === 'out') logout(true);
  else if (a === 'go') gate();
  else if (a === 'pk') pkLogin(t);
  else authShow(a);
});
