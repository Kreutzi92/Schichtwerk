// Zeitkonto: Soll/Ist, Gleitzeit, angeordnete Mehrarbeit, Pause innerhalb der Arbeitszeit.
'use strict';
const { test, expect } = require('./helpers');

const CFG6 = {
  days: [1, 2, 3, 4, 5, 6],
  mod6: true,
  eintritt: '2026-12-01',
  start: '2026-12-01',
  fs: 'NRW',
  model: 'monat'
};

test('Arbeitszeit 07:45–17:15 mit 30 min Pause ergibt 9:00 h (Pause liegt innerhalb)', async ({ app }) => {
  await app.open('2026-12-08T20:00', { install: true });
  await app.basic();
  await app.seed(() =>
    put({ id: 's1', kind: 'shift', date: '2026-12-08', start: '07:45', end: '17:15', pause: 30, ts: 1 }, true)
  );
  expect(await app.text('.hero .ring .rc')).toContain('9:00');
});

test('Soll ohne Schichten: Minus wird angezeigt, Feiertage zählen nicht', async ({ app }) => {
  await app.open('2026-12-30T20:00');
  await app.basic({ ...CFG6, auto: false });
  await app.seed(() => {
    put({ id: 'a-2026-12-07', kind: 'abs', date: '2026-12-07', typ: 'Frei', ts: 1 }, true);
    put({ id: 'a-2026-12-14', kind: 'abs', date: '2026-12-14', typ: 'Urlaub', ts: 1 }, true);
  });
  await app.run(() => kontoView());
  const t = await app.sheet();
  expect(t).toContain('Soll bis heute | 148:12');
  expect(t).toContain('Monat: 156:00 h');
  expect(t).toContain('Ist inkl. Urlaub/Krank | 7:48');
  expect(t).toContain('−140:24');
  expect(t).toContain('unter der Grenze von -10 h');

  await app.run(() => {
    closeSheet();
    nav('tab:zeit');
  });
  const z = await app.text('main section:not([hidden])');
  expect(z).toContain('Do | 31. | Feiert.');
  expect(z).toContain('Fr | 1. | Feiert.');
  expect(z).toContain('MONATSBERICHT');
});

test('Gleitzeit: 10 Tage à 9:00 h ergeben +19:48 und eine Warnung nahe +45', async ({ app }) => {
  await app.open('2026-12-12T18:00');
  await app.basic({ ...CFG6, ul: 30, s0: 0 });
  await app.seed(() => {
    for (const d of ['01', '02', '03', '04', '05', '08', '09', '10', '11', '12'])
      put(
        { id: 's' + d, kind: 'shift', date: '2026-12-' + d, start: '07:45', end: '17:15', pause: 30, ts: 1 },
        true
      );
    put({ id: 'a-2026-12-07', kind: 'abs', date: '2026-12-07', typ: 'Frei', ts: 1 }, true);
    put(
      {
        id: 'pay',
        kind: 'pay',
        tarif: 'TVöD-VKA',
        eg: '6',
        stufe: 2,
        seit: '2026-12',
        brutto: 3440.25,
        zul: 0,
        show: true,
        ts: 1
      },
      true
    );
  });
  await app.run(() => kontoView());
  const t = await app.sheet();
  expect(t).toContain('Soll bis heute | 70:12');
  expect(t).toContain('Ist inkl. Urlaub/Krank | 90:00');
  expect(t).toContain('+19:48');
  expect(t).toContain('Prognose 31.12.: +42:00 h – nah an der Grenze von +45 h.');
  expect(t).toMatch(/Di\., 01\.12\.\s+7:48\s+9:00\s+\+1:12/);

  await app.run(() => {
    payView();
    document.getElementById('pvShow').click();
  });
  expect(await app.text('#pvAmt')).toContain('3.440 € brutto/Monat');

  await app.run(() => {
    closeSheet();
    nav('tab:zeit');
  });
  expect(await app.text('[data-hub=konto]')).toContain('+19:48');
});

test('Angeordnete Mehrarbeit: Haken, Vorgesetzter, 2 h extra im Konto', async ({ app, page }) => {
  await app.open('2026-12-12T19:00');
  await app.basic({ ...CFG6 });
  await app.seed(() =>
    put({ id: 's1', kind: 'shift', date: '2026-12-10', start: '07:45', end: '17:15', pause: 30, ts: 1 }, true)
  );
  await app.run(() =>
    shiftForm({ id: 's1', kind: 'shift', date: '2026-12-10', start: '07:45', end: '17:15', pause: 30 })
  );
  await page.check('[name=ang]');
  await expect(page.locator('#angVb')).toBeVisible();
  await page.fill('[name=end]', '19:15');
  await page.fill('[name=vb]', 'Vorarbeiter');
  await page.click('#sheet button[type=submit]');
  const s = await app.entry('s1');
  expect(s).toMatchObject({ end: '19:15', ang: true, vb: 'Vorarbeiter' });
  expect(s.auto).toBeFalsy();

  await app.run(() => kontoView());
  const t = await app.sheet();
  expect(t).toContain('Angeordnete Mehrarbeit im Monat: 2:00 h an 1 Tag');
  expect(t).toMatch(/Do\., 10\.12\.\s+angeordnet \+2:00\s+7:48\s+11:00\s+\+3:12/);
});

test('Monatskonto: Tage vor Kontostart zählen nur mit eigenem Eintrag', async ({ app }) => {
  await app.open('2026-12-08T12:00');
  await app.basic({ sb: '07:00', se: '16:00', ul: 30, fs: 'NRW', start: '2026-12-08', s0: 0 });
  await app.seed(() => {
    for (const d of ['05', '06', '07'])
      put(
        { id: 's-' + d, kind: 'shift', date: '2026-12-' + d, start: '07:00', end: '16:30', pause: 30, ts: 1 },
        true
      );
  });
  await app.run(() => kontoView());
  const rows = (await app.text('.kt tbody')).replace(/\s+/g, ' ');
  expect(rows).toContain('Sa., 05.12. 0:00 9:00 +9:00');
  expect(rows).toContain('Mo., 07.12. 7:48 9:00 +1:12');
  expect(await app.text('#ov .note')).toContain('Grenzen +45 / -10 h');
});
