// ======================================================================
// 02-pruefpunkte.js
// Feste Listen: tägliche Prüfpunkte (DAILY) und wöchentliche Reinigung (WEEKLY) wie auf dem
// Wochenbericht-Bogen, Standard-Wartungsaufgaben (DEFAULT_TASKS).
// ======================================================================

// Punkte exakt wie auf dem Wochenbericht
const DAILY = [
  ['motoroel', 'Motorölstand'],
  ['hydoel', 'Hydraulikölstand'],
  ['kuehlfl', 'Kühlflüssigkeit'],
  ['licht', 'Beleuchtung'],
  ['luftfilter', 'Luftfilterkontrolle'],
  ['wisch', 'Wischwasserbehälter'],
  ['kabine', 'Kabine innen gereinigt'],
  ['zsk', 'Kontrolle Zentralschmierung'],
  ['spm', 'Kontrolle Schmierpunkte Maschine'],
  ['spa', 'Kontrolle Schmierpunkte Anbaugerät'],
  ['zsf', 'Auffüllen Zentralschmierung']
];
const WEEKLY = [
  ['aussen', 'Außenreinigung'],
  ['kuehler', 'Kühlerreinigung'],
  ['drehkranz', 'Drehkranz von Bändern gereinigt'],
  ['antrieb', 'Antriebsstrang von Bändern gereinigt']
];
const DEFAULT_TASKS = [{ id: 'greif', name: 'Greifer & Bolzen abschmieren', h: 0, d: 0, wd: null }];
const OLD_IDS = ['rund', 'oel', 'hyd', 'dk', 'kuehl', 'ausl'];
