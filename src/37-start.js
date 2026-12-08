// ======================================================================
// 37-start.js
// Start der App: Anmeldung prüfen, Daten laden, automatische Schicht.
// ======================================================================

// --- Start ---
async function cloudInit() {
  if (!cloudOn) {
    acctUI();
    autoRun();
    maybeSetup();
    return;
  }
  const hash = location.hash,
    recovery = /type=(recovery|invite)/.test(hash),
    invite = /type=invite/.test(hash),
    confirmed = /type=(signup|email)/.test(hash),
    bad = /error_description=([^&]+)/.exec(hash);
  sb = supabase.createClient(CL.url, CL.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: LS + '-auth' }
  });
  if (bad) {
    history.replaceState(null, '', location.pathname);
    authShow(
      'login',
      decodeURIComponent(bad[1].replace(/\+/g, ' ')).includes('expired')
        ? 'Der Link ist abgelaufen. Bitte neu anfordern.'
        : 'Der Link war ungültig.'
    );
    return;
  }
  if (recovery || confirmed) {
    await new Promise(r => setTimeout(r, 300));
    history.replaceState(null, '', location.pathname);
  }
  if (recovery) {
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      afterMfa = () => authShow('newpw');
      authShow('mfa');
    } else
      authShow(
        'newpw',
        invite ? 'Willkommen bei Schichtwerk! Richte jetzt dein Konto ein.' : '',
        invite ? { firma: true } : {}
      );
    return;
  }
  if (confirmed) {
    authShow('confirmed');
    return;
  }
  await gate();
}
window.addEventListener('online', () => {
  if (cloudOn && me && me.offline) gate();
  else if (online()) sync();
});
window.addEventListener('offline', syncInfo);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && online()) sync();
});
setInterval(() => {
  if (!document.hidden && online()) sync();
  if (!cloudOn || me) autoRun();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!cloudOn || me)) {
    autoRun();
    maybeFree();
  }
});
cloudInit();
