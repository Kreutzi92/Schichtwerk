// Wischen zwischen den Reitern: Inhalt folgt dem Finger, Reiter wandert mit, Wechsel nach dem Loslassen.
'use strict';
const { test, expect } = require('./helpers');

async function wisch(page, von, bis, { schritte = 10, loslassen = true } = {}) {
  const c = await page.context().newCDPSession(page);
  const T = (type, x) =>
    c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 420 }] });
  await T('touchStart', von);
  for (let i = 1; i <= schritte; i++) await T('touchMove', von + ((bis - von) * i) / schritte);
  if (loslassen) await T('touchEnd');
  return T;
}
const reiter = app => app.run(() => document.querySelector('.tab[aria-selected=true]').dataset.v);

test('Wischen: Start → Geräte → Zeit und zurück, mit Mitziehen', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic();
  expect(await reiter(app)).toBe('start');
  // halb gewischt: Inhalt und Reiter-Markierung folgen dem Finger
  const T = await wisch(page, 320, 200, { loslassen: false });
  const mitten = await app.run(() => ({
    x: getComputedStyle(document.getElementById('v-start')).transform,
    tp: document.querySelector('nav.tabs').style.getPropertyValue('--tp')
  }));
  expect(mitten.x).toMatch(/matrix\(1, 0, 0, 1, -\d+/);
  expect(Number(mitten.tp)).toBeGreaterThan(0);
  await T('touchEnd');
  await expect.poll(() => reiter(app)).toBe('geraete');
  expect(await app.run(() => document.querySelector('nav.tabs').style.getPropertyValue('--ti'))).toBe('1');
  expect(
    await app.run(
      () =>
        document.getElementById('v-start').style.transform + document.getElementById('greet').style.transform
    )
  ).toBe('');
  await wisch(page, 320, 120);
  await expect.poll(() => reiter(app)).toBe('zeit');
  await wisch(page, 80, 300);
  await expect.poll(() => reiter(app)).toBe('geraete');
});

test('Wischen: zu kurz federt zurück, kein Wechsel', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await wisch(page, 300, 260);
  await page.waitForTimeout(300);
  expect(await reiter(app)).toBe('start');
  expect(await app.run(() => getComputedStyle(document.getElementById('v-start')).transform)).toBe('none');
});
