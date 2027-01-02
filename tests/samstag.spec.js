// Samstags gilt ein eigenes Arbeitsende (Standard 15:15): automatische Schicht, Startseite, Push.
'use strict';
const { test, expect } = require('./helpers');
const SA = { days: [1, 2, 3, 4, 5, 6], auto: true, start: '2026-12-10' };

test('Automatische Schicht: Freitag bis 17:15, Samstag bis 15:15', async ({ app }) => {
  await app.open('2026-12-12T16:00', { install: true });
  await app.basic(SA);
  await app.run(() => {
    put({ id: 'auto', kind: 'autost', v: 2, until: '2026-12-10', runDay: '', ts: 1 }, true);
    autoRun();
  });
  expect((await app.entry('sa-2026-12-11')).end).toBe('17:15');
  expect((await app.entry('sa-2026-12-12')).end).toBe('15:15');
});

test('Samstag: Startseite zeigt Feierabend 15:15, Einstellung änderbar', async ({ app }) => {
  await app.open('2026-12-12T06:30');
  await app.basic({ days: [1, 2, 3, 4, 5, 6] });
  await app.run(() => render());
  const g = await app.text('#greet');
  expect(g).not.toContain('Heute frei');
  expect(g).toContain('07:45');
  await app.run(() => nav('set'));
  expect(await app.sheet()).toContain('07:45 – 15:15');
  await app.run(() => document.getElementById('zvEd').click());
  expect(await app.run(() => document.querySelector('#sheet [name=sse]').value)).toBe('15:15');
});

test('Push: Feierabend Mo–Fr um 17:10, samstags eigene Mitteilung um 15:10', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.basic({ days: [1, 2, 3, 4, 5, 6] });
  const it = await app.run(() =>
    pushSa(__t.pushCfg())
      .filter(x => x.id.startsWith('end'))
      .map(x => [x.id, x.t, x.days.join('')])
  );
  expect(it).toEqual([
    ['end', '17:10', '12345'],
    ['end-sa', '15:10', '6']
  ]);
  // ohne Samstag keine Extra-Mitteilung
  const ohne = await app.run(() => {
    put({ ...__t.getE('zeit'), days: [1, 2, 3, 4, 5], ts: 2 }, true);
    return pushSa(__t.pushCfg()).map(x => x.id);
  });
  expect(ohne).not.toContain('end-sa');
});
