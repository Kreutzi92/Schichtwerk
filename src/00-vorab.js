// ======================================================================
// 00-vorab.js
// Läuft ganz am Anfang, noch vor allem anderen: zeigt sofort den Sperrbildschirm,
// wenn die Start-Sperre an ist (damit kurz nichts Privates aufblitzt).
// ======================================================================

try {
  if (
    localStorage.getItem('bagger-logbuch-v1-owner') &&
    localStorage.getItem('bagger-logbuch-v1-slkoff') !== '1'
  ) {
    document.getElementById('slk').hidden = false;
    document.body.classList.add('locked');
  }
} catch (e) {}
