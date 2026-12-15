// Krankmeldung: eintragen, Übersicht, ändern, entfernen. Bleibt privat (kein Betrieb).
'use strict';
const { test, expect } = require('./helpers');

const tage = app =>
  app.run(() =>
    ['07', '08', '09', '10', '11', '14', '15'].map(d => {
      const a = __t.getE('a-2026-12-' + d);
      return a ? [d, a.typ, a.au, a.note, a.fl || null] : [d];
    })
  );

test('Krankmeldung eintragen, ansehen, ändern und entfernen', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await app.run(() => nav('krank'));
  await expect(page.locator('#sheet h2')).toHaveText('Krankmeldung');
  await expect(page.locator('#sheet .empty')).toContainText('keine Krankheitstage');
  await page.click('#krAdd');
  await page.fill('#sheet [name=von]', '2026-12-07');
  await page.fill('#sheet [name=bis]', '2026-12-14');
  await page.check('#sheet [name=au]');
  await page.fill('#sheet [name=note]', 'Grippe');
  await page.click('#sheet button[type=submit]');
  await expect(page.locator('#sheet h2')).toHaveText('Krankmeldung');
  expect(await tage(app)).toEqual([
    ['07', 'Krank', true, 'Grippe', null],
    ['08', 'Krank', true, 'Grippe', null],
    ['09', 'Krank', true, 'Grippe', null],
    ['10', 'Krank', true, 'Grippe', null],
    ['11', 'Krank', true, 'Grippe', null],
    ['14', 'Krank', true, 'Grippe', null],
    ['15']
  ]);
  // über das Wochenende eine Krankmeldung, 6 Arbeitstage, 8 Kalendertage
  await expect(page.locator('#sheet .it')).toHaveCount(1);
  await expect(page.locator('#sheet .it')).toContainText(
    '6 Arbeitstage · 8 Kalendertage · AU vom Arzt ✓ · Grippe'
  );
  await expect(page.locator('#sheet .it')).toContainText('läuft');
  await expect(page.locator('#sheet .zs')).toContainText('Krankheitstage 2026');

  // ändern: früher gesund
  await page.click('[data-kred="0"]');
  await expect(page.locator('#sheet [name=au]')).toBeChecked();
  await page.fill('#sheet [name=bis]', '2026-12-09');
  await page.click('#sheet button[type=submit]');
  expect((await tage(app)).map(x => x.length > 1)).toEqual([true, true, true, false, false, false, false]);
  await expect(page.locator('#sheet .it')).toContainText('3 Arbeitstage');

  // Tagesfenster zeigt die AU
  await app.run(() => (closeSheet(), dayEdit('2026-12-08')));
  await expect(page.locator('#sheet')).toContainText('Krank · AU ✓ · Grippe');

  // entfernen mit Rückgängig
  await app.run(() => (closeSheet(), nav('krank')));
  await page.click('[data-krdel="0"]');
  expect((await tage(app)).every(x => x.length === 1)).toBe(true);
  await expect(page.locator('#sheet .empty')).toBeVisible();
});

test('Krankmeldung über Urlaub & Abwesenheit erreichbar, Jahr wechselbar', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await app.run(() => nav('abs'));
  await page.click('#avKr');
  await expect(page.locator('#sheet h2')).toHaveText('Krankmeldung');
  await page.click('#krPrev');
  await expect(page.locator('#sheet .empty')).toContainText('2025 keine Krankheitstage');
});
