// ======================================================================
// 38-offline.js
// Offline-Betrieb: Service Worker registrieren, Versionsanzeige.
// ======================================================================

// ----- Offline & Speicher -----
if (!cloudOn) $('#sync').textContent = 'Gespeichert auf diesem Handy · funktioniert auch ohne Netz';
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadCtl = !!navigator.serviceWorker.controller;
  let pend = false;
  const reload = () => {
    if (!ov.hidden || !$('#drawer').hidden) {
      pend = true;
      return;
    }
    location.reload();
  };
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then(reg => {
      const chk = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') chk();
      });
      setInterval(chk, 30 * 60000);
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadCtl) reload();
  });
  setInterval(() => {
    if (pend && ov.hidden && $('#drawer').hidden) location.reload();
  }, 2000);
  caches
    .keys()
    .then(k => {
      const v = k.find(x => x.startsWith('bagger-logbuch-'));
      if (v) $('#drVer').textContent = 'Version ' + v.slice(15);
    })
    .catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
