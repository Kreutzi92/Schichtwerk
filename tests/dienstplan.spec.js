// Dienstplan: Einsatzorte (MVA, RL, BR, WA, LKW), Vorschau "Nächste 7 Tage", Vorschläge beim Einlesen.
'use strict';
const { test, expect } = require('./helpers');

const CFG6 = { days: [1, 2, 3, 4, 5, 6], mod6: true };

async function planVorschau(app) {
  await app.run(() => nav('tab:zeit'));
  const t = (await app.text('main section:not([hidden])')).replace(/ \| /g, ' ');
  return (t.match(/DIENSTPLAN[^]*?Foto/) || [''])[0];
}

async function grundPlan(app, extra) {
  await app.open('2026-12-08T06:00');
  await app.basic(CFG6);
  await app.seed(extra => {
    put(
      {
        id: 'rcfg',
        kind: 'rcfg',
        name: 'Mustermann M.',
        codes: [{ code: 'B', typ: 'Arbeit', m: 'm1' }],
        ts: 1
      },
      true
    );
    put(
      { id: 'pl-2026-12-09', kind: 'plan', date: '2026-12-09', m: null, ein: extra.mi || 'MVA', ts: 1 },
      true
    );
    put({ id: 'pl-2026-12-10', kind: 'plan', date: '2026-12-10', m: 'm1', ts: 1 }, true);
    if (extra.rl) {
      put({ id: 'pl-2026-12-11', kind: 'plan', date: '2026-12-11', m: null, ein: 'RL', ts: 1 }, true);
      put({ id: 'm2', kind: 'mach', name: 'Radlader L566', typ: 'Radlader', ts: 1 }, true);
      put({ id: 'pl-2026-12-12', kind: 'plan', date: '2026-12-12', m: 'm2', ein: 'RL', ts: 1 }, true);
    }
    if (extra.br) {
      put({ id: 'm3', kind: 'mach', name: 'Brecher', typ: 'Brecher', ts: 1 }, true);
      put({ id: 'pl-2026-12-14', kind: 'plan', date: '2026-12-14', m: 'm3', ein: 'BR', ts: 1 }, true);
    }
  }, extra);
}

test('Vorschlag beim Einlesen: unbekanntes Kürzel MVA = Arbeit ohne Gerät', async ({ app }) => {
  await grundPlan(app, {});
  const r = await app.run(() =>
    rosterSuggest(
      { date: '2026-12-11', code: 'MVA', color: 'blau' },
      {
        codes: [
          { code: 'B', typ: 'Arbeit', m: 'm1' },
          { code: 'MVA', typ: 'Arbeit', m: null }
        ]
      },
      '2026-12-08'
    )
  );
  expect(r).toMatchObject({ t: 'Arbeit', m: null });
});

test('Vorschau: MVA (Müllverbrennung) und Gerät', async ({ app }) => {
  await grundPlan(app, {});
  expect(await planVorschau(app)).toContain(
    'Di Arbeit Mi MVA Do Bagger Fr Arbeit Sa Arbeit So frei Mo Arbeit'
  );
});

test('Vorschau: Radlader (RL) mit und ohne festes Gerät', async ({ app }) => {
  await grundPlan(app, { rl: true });
  expect(await planVorschau(app)).toContain('Mi MVA Do Bagger Fr RL Sa Radlader L566 So frei Mo Arbeit');
});

test('Vorschau: Brecher (BR)', async ({ app }) => {
  await grundPlan(app, { rl: true, br: true });
  expect(await planVorschau(app)).toContain('Fr RL Sa Radlader L566 So frei Mo Brecher');
});

test('Vorschau: Waage (WA)', async ({ app }) => {
  await grundPlan(app, { rl: true, br: true, mi: 'WA' });
  expect(await planVorschau(app)).toContain('Di Arbeit Mi WA Do Bagger');
});

test('Farben beim Einlesen: orange = Sonntag, blau = Arbeit, grün = Frei; "Sonstiges" am Sonntag wird "Sonntag"', async ({
  app
}) => {
  await app.open('2026-12-08T10:00');
  const r = await app.run(() => {
    put({ id: 'a-2026-12-06', kind: 'abs', date: '2026-12-06', typ: 'Sonstiges', half: false, ts: 1 }, true);
    put({ id: 'a-2026-12-08', kind: 'abs', date: '2026-12-08', typ: 'Sonstiges', half: false, ts: 1 }, true);
    maybeSetup();
    const R = { codes: [], cmap: {} };
    dayEdit('2026-12-06');
    const t1 = document.querySelector('#sheet .card b').innerText;
    dayEdit('2026-12-08');
    const t2 = document.querySelector('#sheet .card b').innerText;
    closeSheet();
    return [
      t1,
      t2,
      rosterSuggest({ date: '2026-12-13', color: 'orange', local: 1 }, R).t,
      rosterSuggest({ date: '2026-12-13', color: 'blau', local: 1 }, R).t,
      rosterSuggest({ date: '2026-12-09', color: 'grün', local: 1 }, R).t
    ];
  });
  expect(r).toEqual(['Sonntag', 'Sonstiges', 'Sonntag', 'Arbeit', 'Frei']);
});
