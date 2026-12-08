// ======================================================================
// 30-app-sperre-pin.js
// App-Sperre mit PIN (nur ohne Konto; PBKDF2-Hash, nur auf dem Gerät).
// ======================================================================

// ----- App-Sperre (PIN) -----
const PK = LS + '-pin';
let pinCfg = null;
try {
  pinCfg = JSON.parse(localStorage.getItem(PK) || 'null');
} catch (e) {}
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))),
  ub64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
async function pinHash(pin, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits'
  ]);
  return b64(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, k, 256)
  );
}
const canPin = !!(window.crypto && crypto.subtle);
const kp = document.querySelector('.pad');
kp.innerHTML =
  [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('') +
  '<button type="button" class="t" data-k="c">Löschen</button><button type="button" data-k="0">0</button><button type="button" class="t" data-k="b">←</button>';
let entry = '',
  lmode = 'unlock',
  first = '',
  fails = 0,
  waitUntil = 0,
  hiddenAt = 0;
const LEN = () => (lmode === 'unlock' ? (pinCfg && pinCfg.len) || 4 : 6);
function dots() {
  const n = lmode === 'unlock' ? LEN() : Math.max(4, entry.length);
  $('#lkD').innerHTML = Array.from(
    { length: lmode === 'unlock' ? n : Math.max(4, entry.length) },
    (_, i) => `<i class="${i < entry.length ? 'f' : ''}"></i>`
  ).join('');
}
function showLock(m) {
  lmode = m;
  entry = '';
  first = '';
  $('#lkM').textContent = '';
  $('#lkT').textContent =
    m === 'unlock' ? 'Schichtwerk gesperrt' : m === 'new' ? 'Neue PIN' : 'PIN bestätigen';
  $('#lkS').textContent = m === 'unlock' ? 'PIN eingeben' : '4 bis 6 Ziffern, dann ✓ tippen';
  $('#lkF').textContent = m === 'unlock' ? 'PIN vergessen?' : 'Abbrechen';
  kp.querySelector('[data-k=c]').textContent = m === 'unlock' ? 'Löschen' : '✓';
  $('#lock').hidden = false;
  if (m === 'unlock') document.body.classList.add('locked');
  dots();
}
function hideLock() {
  $('#lock').hidden = true;
  document.body.classList.remove('locked');
  entry = '';
}
async function tryUnlock() {
  if (Date.now() < waitUntil) {
    $('#lkM').textContent = `Zu viele Versuche. Warte ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`;
    entry = '';
    dots();
    return;
  }
  const h = await pinHash(entry, ub64(pinCfg.salt));
  if (h === pinCfg.hash) {
    fails = 0;
    hideLock();
    render();
  } else {
    fails++;
    entry = '';
    dots();
    if (fails >= 5) {
      waitUntil = Date.now() + 30000 * Math.pow(2, fails - 5);
      $('#lkM').textContent = 'Falsche PIN. Kurz warten …';
    } else $('#lkM').textContent = `Falsche PIN (${fails}/5)`;
  }
}
kp.addEventListener('click', async e => {
  const k = e.target.closest('button');
  if (!k) return;
  const v = k.dataset.k;
  if (v === 'b') {
    entry = entry.slice(0, -1);
    dots();
    return;
  }
  if (v === 'c') {
    if (lmode === 'unlock') {
      entry = '';
      dots();
      return;
    }
    if (entry.length < 4) {
      $('#lkM').textContent = 'Mindestens 4 Ziffern';
      return;
    }
    if (lmode === 'new') {
      first = entry;
      lmode = 'confirm';
      entry = '';
      $('#lkT').textContent = 'PIN bestätigen';
      $('#lkS').textContent = 'Gleiche PIN noch mal, dann ✓';
      $('#lkM').textContent = '';
      dots();
      return;
    }
    if (entry !== first) {
      $('#lkM').textContent = 'PINs stimmen nicht überein';
      lmode = 'new';
      entry = '';
      first = '';
      $('#lkT').textContent = 'Neue PIN';
      dots();
      return;
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    pinCfg = { salt: b64(salt), hash: await pinHash(entry, salt), len: entry.length };
    try {
      localStorage.setItem(PK, JSON.stringify(pinCfg));
    } catch (x) {}
    hideLock();
    pinUI();
    toast('App-Sperre ist an');
    return;
  }
  if (entry.length >= 6) return;
  entry += v;
  dots();
  if (lmode === 'unlock' && entry.length === LEN()) tryUnlock();
});
$('#lkF').addEventListener('click', () => {
  if (lmode !== 'unlock') {
    hideLock();
    return;
  }
  openSheet(
    `<h2>PIN vergessen?</h2><form class="f"><p>Die PIN lässt sich nicht wiederherstellen. Du kannst die App auf diesem Handy <b>komplett zurücksetzen</b>. Dabei werden alle Einträge gelöscht. Danach holst du sie über „Sicherung laden“ aus iCloud Drive zurück.</p>
  <label>Zum Bestätigen LÖSCHEN eintippen<input name="ok" autocomplete="off"></label>${btns('Alles löschen und zurücksetzen')}</form>`,
    d => {
      if (d.ok.trim().toUpperCase() !== 'LÖSCHEN') {
        toast('Bitte LÖSCHEN eintippen');
        return false;
      }
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(LS)) localStorage.removeItem(k);
      } catch (x) {}
      S.clear();
      pinCfg = null;
      hideLock();
      render();
      pinUI();
      toast('App zurückgesetzt');
    }
  );
  $('#ov').style.zIndex = 60;
});
function pinUI() {
  if (window.CLOUD && window.CLOUD.url) return setTimeout(slkUI);
  $('#pinInfo').textContent = !canPin
    ? 'App-Sperre geht nur über die installierte App (https).'
    : pinCfg
      ? 'Die App fragt beim Öffnen und nach 2 Minuten im Hintergrund nach deiner PIN.'
      : 'Schützt deine Einträge, wenn jemand dein entsperrtes Handy in der Hand hat.';
  $('#pinBtns').innerHTML = !canPin
    ? ''
    : pinCfg
      ? '<button class="btn ghost" id="pinChg">PIN ändern</button><button class="btn ghost" id="pinOff">Sperre ausschalten</button>'
      : '<button class="btn y" id="pinOn">PIN festlegen</button>';
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'pinOn' || t.id === 'pinChg') showLock('new');
  else if (t.id === 'pinOff') {
    if (t.dataset.arm) {
      pinCfg = null;
      try {
        localStorage.removeItem(PK);
      } catch (x) {}
      pinUI();
      toast('App-Sperre aus');
    } else {
      t.dataset.arm = 1;
      t.textContent = 'Wirklich ausschalten?';
    }
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (pinCfg && hiddenAt && Date.now() - hiddenAt > 120000 && $('#lock').hidden) showLock('unlock');
});
if (window.CLOUD && window.CLOUD.url) {
  pinCfg = null;
  try {
    localStorage.removeItem(PK);
  } catch (x) {}
}
pinUI();
if (pinCfg && canPin) showLock('unlock');
