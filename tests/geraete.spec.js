// Geräte: Bagger, LKW (km), Elektro-LKW (kWh), Betriebsstunden-Prognose, Verbrauch, Wartung,
// Maschinenübergabe, Schäden mit Fotos, Betriebsstunden per Foto (Texterkennung).
'use strict';
const path = require('path');
const { test, expect } = require('./helpers');

const CFG6 = { days: [1, 2, 3, 4, 5, 6], mod6: true };

test('LKW: Kilometer statt Betriebsstunden, LKW-Prüfpunkte, LKW im Dienstplan', async ({ app }) => {
  await app.open('2026-12-08T09:00');
  await app.basic(CFG6, { id: 'm1', kind: 'mach', name: 'LKW MAN', typ: 'LKW', tasks: [], ts: 1 });
  await app.seed(() => {
    put({ id: 'pl-2026-12-09', kind: 'plan', date: '2026-12-09', m: 'm1', ein: 'LKW/MVA', ts: 1 }, true);
    put({ id: 'pl-2026-12-10', kind: 'plan', date: '2026-12-10', m: null, ein: 'LKW', ts: 1 }, true);
    showView('heute', 1);
  });
  const t = await app.text('#dayView');
  expect(t).toContain('km bei Arbeitsbeginn');
  expect(t).toContain('0 von 8');
  for (const p of [
    'Reifen & Luftdruck',
    'Bremsen / Druckluft',
    'Ladungssicherung / Plane',
    'Fahrerkarte gesteckt'
  ])
    expect(t).toContain(p);
  expect(t).toContain('Feierabend-Check | 0 von 4');
  await app.run(() => nav('tab:zeit'));
  expect((await app.text('main section:not([hidden])')).replace(/ \| /g, ' ')).toContain('Mi LKW MAN Do LKW');
});

test('Elektro-LKW: Laden in kWh, Verbrauch je 100 km, Wartung nach km, Antrieb nur bei LKW', async ({
  app,
  page
}) => {
  await app.open('2026-12-08T09:00');
  await app.basic(CFG6, {
    id: 'm1',
    kind: 'mach',
    name: 'E-LKW',
    model: 'Volvo FM Electric',
    typ: 'LKW',
    antrieb: 'elektro',
    tasks: [{ id: 'insp', name: 'Inspektion', h: 60000, d: 0, wd: null }],
    ts: 1
  });
  await app.seed(() => {
    put(
      {
        id: 'mt',
        kind: 'maint',
        m: 'm1',
        task: 'insp',
        date: '2026-06-01',
        time: '08:00',
        bst: 40000,
        ts: 1
      },
      true
    );
    [
      ['2026-11-10', 80000, 120],
      ['2026-11-16', 80600, 250],
      ['2026-11-23', 81200, 245],
      ['2026-11-30', 81800, 250],
      ['2026-12-07', 82400, 330]
    ].forEach(([d, k, kw], i) =>
      put(
        { id: 'f' + i, kind: 'fuel', m: 'm1', date: d, time: '16:00', bst: k, kwh: kw, liter: null, ts: 1 },
        true
      )
    );
    showView('gdetail', 1);
  });
  const g = await app.text('#gDetail');
  expect(g).toContain('KILOMETERSTAND | 🛣 | 82.400');
  expect(g).toContain('LADEN | ⚡ | 330kWh');
  expect(g).toContain('Verbrauch +32 % (55 kWh/100 km statt ~41,7 kWh/100 km)');

  await page.click('#gDetail [data-hub=fuelv]');
  expect(await app.sheet()).toContain('Ø Verbrauch | 44,8 kWh/100 km');
  await page.click('#fvAdd');
  await page.fill('[name=kwh]', '210');
  await page.fill('[name=soc]', '95');
  await page.click('#sheet button[type=submit]');
  const f = (await app.entries()).filter(e => e.kind === 'fuel').pop();
  expect(f).toMatchObject({ kwh: 210, soc: 95, liter: null, bst: 82400, date: '2026-12-08' });

  await app.run(() => tasksView());
  expect(await app.sheet()).toContain('42.400 von 60.000 km');

  await app.run(() => {
    closeSheet();
    handForm('m1', 'ueber');
  });
  const h = await app.sheet();
  expect(h).toContain('Kilometerstand');
  expect(h).toContain('Akku');

  await app.run(() => {
    closeSheet();
    machForm('m1');
  });
  await expect(page.locator('#mAntr')).toBeVisible();
  await page.selectOption('[name=typ]', 'Bagger');
  await expect(page.locator('#mAntr')).toBeHidden();
});

test('Bagger: Betriebsstunden-Prognose, Verbrauchswarnung, fällige Wartung', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(
    { ...CFG6, model: 'monat' },
    {
      id: 'm1',
      kind: 'mach',
      name: 'Bagger',
      typ: 'Bagger',
      tasks: [
        { id: 'oel', name: 'Motoröl wechseln', h: 500, d: 0, wd: null },
        { id: 'greif', name: 'Greifer abschmieren', h: 0, d: 0, wd: 1 }
      ],
      ts: 1
    }
  );
  await app.seed(() => {
    put(
      { id: 'mt1', kind: 'maint', m: 'm1', task: 'oel', date: '2026-10-01', time: '08:00', bst: 3900, ts: 1 },
      true
    );
    let bst = 4250;
    [
      '11-24',
      '11-25',
      '11-26',
      '11-27',
      '11-28',
      '12-01',
      '12-02',
      '12-03',
      '12-04',
      '12-05',
      '12-07',
      '12-08'
    ].forEach((d, i) => {
      bst += 7.5;
      put({ id: 'bs' + i, kind: 'bst', m: 'm1', date: '2026-' + d, time: '16:00', bst, ts: 1 }, true);
    });
    [
      [4100, 0],
      [4140, 280],
      [4180, 285],
      [4220, 275],
      [4260, 282],
      [4300, 380]
    ].forEach(([b, l], i) =>
      put(
        {
          id: 'f' + i,
          kind: 'fuel',
          m: 'm1',
          date: '2026-11-' + (10 + i * 3),
          time: '07:00',
          bst: b,
          liter: l,
          ts: 1
        },
        true
      )
    );
    showView('gdetail', 1);
  });
  const g = await app.text('#gDetail');
  expect(g).toContain('BETRIEBSSTUNDEN | ⏱ | 4.340');
  expect(g).toContain('Verbrauch +35 % (9,5 l/Bst. statt ~7,1 l/Bst.)');
  expect(g).toContain('WARTUNG | 🔧 | 1 fällig | Greifer abschmieren');
  await app.run(() => tasksView());
  const w = await app.sheet();
  expect(w).toContain('Ø 10 Bst. pro Arbeitstag');
  expect(w).toContain('440 von 500 Bst. · fällig ca. Di., 15.12. (in 6 Arbeitstagen)');
});

test('Maschinenübergabe: Formular ausfüllen und als Text teilen', async ({ app, page }) => {
  await page.addInitScript(() => {
    navigator.share = async d => {
      window.__sh = d;
    };
    navigator.canShare = () => true;
  });
  await app.open('2026-12-08T15:24');
  await app.basic(
    { ...CFG6, name: 'Max M.' },
    {
      id: 'm1',
      kind: 'mach',
      name: 'Bagger 3',
      model: 'Liebherr LH 18',
      typ: 'Bagger',
      ts: 1
    }
  );
  await app.seed(() => {
    put({ id: 'b1', kind: 'bst', m: 'm1', date: '2026-12-08', time: '07:00', bst: 4321.5, ts: 1 }, true);
    put(
      {
        id: 'dm-1',
        kind: 'dmg',
        m: 'm1',
        date: '2026-12-07',
        part: 'Hydraulikschlauch Stiel',
        sev: 'weiter',
        note: 'tropft leicht',
        photos: [],
        st: 'offen',
        ts: 1
      },
      true
    );
    showView('gdetail', 1);
  });
  await page.click('[data-hand]');
  await page.click('[data-hnew=ueber]');
  await page.fill('[name=who]', 'Erika');
  await page.selectOption('[name=tank]', '½');
  await page.fill('[name=ort]', 'Halle 2');
  await page.fill('[name=anb]', 'Sortiergreifer');
  await page.check('[name=z_sauber]');
  await page.fill('[name=note]', 'Greifer quietscht beim Schließen');
  await page.click('#sheet button[type=submit]');
  await expect.poll(() => app.run(() => window.__sh && window.__sh.text)).toBeTruthy();
  const sh = await app.run(() => window.__sh);
  expect(sh.title).toBe('Übergabe Bagger 3');
  for (const z of [
    'Maschinenübergabe: Bagger 3 (Liebherr LH 18)',
    'Di., 08.12.2026, 15:24 Uhr',
    'Von: Max M. → An: Erika',
    'Betriebsstunden: 4.321,5',
    'Tank: ½',
    'Standort: Halle 2',
    'Kabine sauber: ja',
    '• Hydraulikschlauch Stiel – tropft leicht',
    'Hinweise: Greifer quietscht beim Schließen'
  ])
    expect(sh.text).toContain(z);
  await page.click('[data-hand]');
  expect(await app.text('[data-hand]')).toContain('an Erika · 15:24');
});

test('Schäden: mit 2 Fotos erfassen, ansehen, als erledigt markieren', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(CFG6, {
    id: 'm1',
    kind: 'mach',
    name: 'Bagger LH 18',
    model: 'Liebherr LH 18',
    typ: 'Bagger',
    ts: 1
  });
  await app.run(() => nav('dmg'));
  expect(await app.sheet()).toContain('Keine offenen Schäden.');
  await page.click('#dlA');
  const foto = path.join(__dirname, 'fixtures', 'schaden.jpg');
  await page.setInputFiles('#dPhIn', [foto, foto]);
  await expect.poll(() => page.locator('#dPh img').count()).toBe(2);
  await page.selectOption('#sheet select[name=part]', 'Hydraulik / Schläuche');
  await page.selectOption('#sheet select[name=sev]', 'steht');
  await page.fill('#sheet textarea[name=note]', 'Schlauch am Stiel undicht');
  await page.click('#sheet button[type=submit]');
  await expect.poll(() => app.sheet()).toContain('Hydraulik / Schläuche · Bagger LH 18');
  const d = await app.sheet();
  expect(d).toContain('Schwere | Stillstand');
  expect(d).toContain('Schlauch am Stiel undicht');
  await app.run(() => document.querySelector('[data-big]').click());
  await expect(page.locator('.phv img')).toHaveCount(1);
  await app.run(() => document.querySelector('.phv').click());
  await app.run(() => closeSheet());
  expect(await app.text('#alerts')).toContain('Hydraulik');
  await app.run(() => document.querySelector('#alerts [data-dmg]').click());
  await app.run(() => document.querySelector('[data-st=erledigt]').click());
  await app.run(() => nav('dmg'));
  expect(await app.sheet()).toContain('Keine offenen Schäden.');
  const dm = (await app.entries()).find(e => e.kind === 'dmg');
  expect(dm.st).toBe('erledigt');
  expect(dm.photos).toHaveLength(2);
});

test('Betriebsstunden aus Text lesen (bstParse)', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  const r = await app.run(() =>
    [
      bstParse('04321.5 h', 4312),
      bstParse('12:41 18 C 43226', 4312),
      bstParse('4.321,5', null),
      bstParse('0432l5', 4312)
    ].map(a => a.join('|'))
  );
  expect(r).toEqual(['4321.5', '4322.6', '4321.5', '4321.5']);
});

test('Betriebsstunden per Foto: Texterkennung liest das Display', async ({ app, page, browser }) => {
  test.slow();
  const q = await browser.newPage({ viewport: { width: 900, height: 500 } });
  await q.setContent(
    '<body style="margin:0;background:#2b3a2b;display:grid;place-items:center;height:100vh"><div style="background:#9fb89a;padding:30px 50px;border-radius:12px;font:bold 110px monospace;color:#1b261b;transform:rotate(-3deg)">04321.5<span style="font-size:50px"> h</span></div></body>'
  );
  const bild = test.info().outputPath('lcd.png');
  await q.screenshot({ path: bild });
  await q.close();
  await app.open('2026-12-08T10:00');
  await app.basic(CFG6);
  await app.seed(() =>
    put({ id: 'b1', kind: 'bst', m: 'm1', date: '2026-12-07', time: '07:00', bst: 4312.0, ts: 1 }, true)
  );
  await app.run(() => bstForm());
  await page.setInputFiles('#bstCam', bild);
  await expect(page.locator('#bstMsg')).toContainText('Erkannt: 4.321,5', { timeout: 60_000 });
  await expect(page.locator('[name=b]')).toHaveValue('4321,5');
});

test('Arbeitsanweisungen als Foto speichern und ansehen', async ({ app, page }) => {
  await app.open('2026-12-08T16:55');
  await app.basic(
    { days: [1, 2, 3, 4, 5, 6], mod6: true },
    { id: 'm1', kind: 'mach', name: 'Bagger 3', typ: 'Bagger', ts: 1 }
  );
  await app.run(() => showView('gdetail', 1));
  await page.click('[data-docs]');
  await page.click('#docNew');
  await page.setInputFiles('#docIn', require('path').join(__dirname, 'fixtures', 'schaden.jpg'));
  await page.waitForFunction(
    () => document.querySelectorAll('#docPh img').length === 1 && document.querySelector('#docPh img').src
  );
  await page.fill('[name=nr]', '7');
  await page.fill('[name=title]', 'Testanweisung Umschlag');
  await page.fill('[name=stand]', '2026-01-19');
  await page.click('#sheet button[type=submit]');
  await expect(page.locator('#sheet')).toContainText('Testanweisung Umschlag');
  await page.click('[data-dov]');
  await expect(page.locator('.docz img')).toHaveCount(1);
  const d = (await app.entries()).find(e => e.kind === 'doc');
  expect(d).toMatchObject({ nr: '7', title: 'Testanweisung Umschlag', m: 'm1' });
  expect(d.photos).toHaveLength(1);
});
