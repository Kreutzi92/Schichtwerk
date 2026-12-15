// Bedienung: Menü, Reiter, Fenster, Mitteilungen, Hilfe, große Schrift, Gehalt ausblenden, Ziehen zum Aktualisieren.
'use strict';
const { test, expect } = require('./helpers');

const CFG6 = { days: [1, 2, 3, 4, 5, 6], mod6: true, sb: '07:00', se: '16:00', ul: 30, fs: 'NRW' };

test('Rundgang durch alle Reiter, Gerät und Menü ohne Fehler', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic({ sp: 45 });
  await app.seed(() => {
    put({ id: 'm2', kind: 'mach', name: 'Radlader L90', typ: 'Radlader', ts: 1 }, true);
    put({ id: 'm3', kind: 'mach', name: 'E-LKW 12', typ: 'LKW', antrieb: 'elektro', ts: 1 }, true);
  });
  for (const v of ['geraete', 'zeit', 'verlauf', 'start']) {
    await page.click(`.tab[data-v="${v}"]`);
    await expect(page.locator(`.tab[data-v="${v}"]`)).toHaveAttribute('aria-selected', 'true');
  }
  await page.click('.tab[data-v="geraete"]');
  await page.locator('#gList [data-gm]').first().click();
  await expect(page.locator('#gDetail .dt').first()).toBeVisible();
  await page.click('#menuBtn');
  await expect(page.locator('#drawer .dr')).toBeVisible();
});

test('Menü: Gruppen auf- und zuklappen, Einstellungen öffnen, aktueller Punkt markiert', async ({
  app,
  page
}) => {
  await app.open('2026-12-08T10:00');
  await app.basic(CFG6);
  await app.run(() => nav('menu'));
  await page.waitForTimeout(400);
  await page.click('details[data-g=zeit] summary');
  await page.waitForTimeout(300);
  await page.click('details[data-g=wartung] summary');
  await page.waitForTimeout(300);
  expect(
    await app.run(() =>
      [...document.querySelectorAll('details.grp')].filter(d => d.open).map(d => d.dataset.g)
    )
  ).toEqual(['wartung']);
  await page.click('details[data-g=einst] summary');
  await page.waitForTimeout(300);
  await page.click('#drawer [data-nav="tab:einst"]');
  await expect.poll(() => app.visibleSection()).toEqual(['v-einst']);
  const e = await app.text('#v-einst');
  expect(e).toContain('Konto & Anmeldung');
  expect(e).toContain('Start-Sperre');
  await app.run(() => nav('menu'));
  expect(await app.run(() => [...document.querySelectorAll('.dr .cur')].map(b => b.textContent))).toEqual([
    '☰Alle Einstellungen'
  ]);
  await app.run(() => {
    nav('close');
    nav('tab:wartung');
    nav('menu');
  });
  expect(
    await app.run(() =>
      [...document.querySelectorAll('details.grp')].filter(d => d.open).map(d => d.dataset.g)
    )
  ).toEqual(['wartung']);
  await app.run(() => nav('sec:pushCard'));
  await expect.poll(() => app.visibleSection()).toEqual(['v-einst']);
});

test('Menü öffnet sich auch ohne Konto und zeigt die Hauptpunkte', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.run(() => {
    window.scrollTo(0, 300);
    nav('menu');
  });
  const r = await app.run(() => {
    const n = document.querySelector('.dr');
    return [getComputedStyle(n).visibility, n.innerText];
  });
  expect(r[0]).toBe('visible');
  expect(r[1]).toContain('Dein Arbeitstag. Erledigt.');
  expect(r[1]).toContain('So funktioniert die App');
});

test('Hintergrund bleibt stehen, wenn Menü oder Fenster offen sind', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.run(() => window.scrollTo(0, 300));
  expect(await app.run(() => scrollY)).toBe(300);
  await app.run(() => nav('menu'));
  const a = await app.run(() => [scrollY, getComputedStyle(document.documentElement).overflow]);
  expect(a).toEqual([300, 'hidden']);
  await app.run(() => nav('close'));
  await app.run(() => kontoView());
  // Fenster fährt von unten herein: warten, bis es unten bündig steht
  await expect
    .poll(() =>
      app.run(() => Math.round(document.querySelector('#sheet').getBoundingClientRect().bottom - innerHeight))
    )
    .toBe(0);
  expect(await app.run(() => scrollY)).toBe(300);
  await app.run(() => closeSheet());
  expect(await app.run(() => [scrollY, document.documentElement.className])).toEqual([300, '']);
});

test('Menü-Unterseiten öffnen jeweils ihr Fenster', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(
    { ...CFG6, name: 'Max', start: '2026-12-08', s0: 0, eintritt: '2026-03-01' },
    {
      id: 'm1',
      kind: 'mach',
      name: 'Bagger 1',
      typ: 'Bagger',
      model: 'LH 18',
      ts: 1
    }
  );
  await app.seed(() => {
    put(
      {
        id: 'pay',
        kind: 'pay',
        tarif: 'TVöD-VKA',
        eg: '6',
        stufe: 2,
        seit: '2026-03',
        brutto: 3200,
        zul: 0,
        netto: 2200,
        show: true,
        ts: 1
      },
      true
    );
  });
  const erwartet = {
    shift: 'Schichten',
    konto: 'Dezember 2026',
    abs: 'Urlaub & Abwesenheit',
    krank: 'Krankmeldung',
    plan: 'Dienstplan',
    set: 'Arbeitszeit',
    eintritt: 'Im Betrieb seit',
    pay: 'Gehalt & Einstufung',
    fuel: 'Tanken · Bagger 1',
    mach: 'Meine Geräte',
    tasks: 'Wartung · Bagger 1'
  };
  for (const [k, h] of Object.entries(erwartet)) {
    const t = await app.run(k => {
      closeSheet();
      nav(k);
      return document.querySelector('#sheet h2').innerText;
    }, k);
    expect(t, k).toBe(h);
  }
});

test('Knöpfe in den Unterseiten führen zum richtigen Formular', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(
    { sb: '07:00', se: '16:00', ul: 30, fs: 'NRW', eintritt: '2026-03-01' },
    {
      id: 'm1',
      kind: 'mach',
      name: 'Bagger 1',
      typ: 'Bagger',
      ts: 1
    }
  );
  const out = [];
  for (const [k, sel] of [
    ['set', '#zvEd'],
    ['eintritt', '#evEd'],
    ['shift', '#svAdd'],
    ['plan', '#pvFoto'],
    ['plan', '.pc[data-dedit]'],
    ['tasks', '#tvEd'],
    ['abs', '#avAdd']
  ]) {
    out.push(
      await app.run(
        ([k, sel]) => {
          closeSheet();
          nav(k);
          document.querySelector('#sheet ' + sel).click();
          return k + ' → ' + document.querySelector('#sheet h2').innerText;
        },
        [k, sel]
      )
    );
  }
  expect(out).toEqual([
    'set → Arbeitszeit',
    'eintritt → Im Betrieb seit',
    'shift → Schicht nachtragen',
    'plan → Dienstplan einlesen',
    'plan → Montag, 07.12.2026',
    'tasks → Erinnerungen · Bagger 1',
    'abs → Abwesenheit eintragen'
  ]);
});

test('Mitteilungen: Glocke zeigt offene Punkte, "Alles OK" erledigt die Kontrolle', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(CFG6, { id: 'm1', kind: 'mach', name: 'Bagger LH 18', typ: 'Bagger', ts: 1 });
  const n = () =>
    app.run(() =>
      document.getElementById('bellN').hidden ? '0' : document.getElementById('bellN').textContent
    );
  expect(await n()).toBe('3');
  await page.click('#bellBtn');
  const t = await app.sheet();
  expect(t).toContain('Betriebsstunden bei Arbeitsbeginn eintragen');
  expect(t).toContain('Abfahrtskontrolle: 0 von 12 geprüft');
  expect(t).toContain('Greifer & Bolzen abschmieren');
  await app.run(() => document.querySelector('#notifList [data-todo=allok]').click());
  await expect.poll(n).toBe('2');
  expect(await app.sheet()).not.toContain('Abfahrtskontrolle: 0 von 12');
});

test('Mitteilungen: einzeln oder alle für heute ausblenden und wieder anzeigen', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(CFG6);
  const n = () =>
    app.run(() =>
      document.getElementById('bellN').hidden ? '0' : document.getElementById('bellN').textContent
    );
  expect(await n()).toBe('3');
  await page.click('#bellBtn');
  await app.run(() => document.querySelector('#notifList [data-seen]').click());
  await expect.poll(n).toBe('2');
  await page.click('#seenAll');
  await expect.poll(n).toBe('0');
  expect(await app.sheet()).toContain('Keine offenen Mitteilungen');
  await app.run(() => closeSheet());
  const todo = await app.text('#todo');
  expect(todo).toContain('Alles erledigt.');
  expect(todo).toContain('3 für heute ausgeblendet');
  await app.run(() => document.getElementById('seenShow').click());
  await expect.poll(n).toBe('3');
});

test('Ziehen zum Aktualisieren', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(CFG6);
  await app.run(() => window.scrollTo(0, 0));
  const c = await page.context().newCDPSession(page);
  const T = (type, y) =>
    c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] });
  await T('touchStart', 150);
  for (let y = 160; y <= 400; y += 20) await T('touchMove', y);
  expect(await app.run(() => getComputedStyle(document.getElementById('ptr')).opacity)).toBe('1');
  await T('touchEnd');
  await expect.poll(() => app.run(() => document.body.innerText.includes('Aktualisiert'))).toBe(true);
});

test('Gehalt ausblenden versteckt Gehalt überall; Gerät zeigt seine Kacheln', async ({ app, page }) => {
  await app.open('2026-12-08T10:00');
  await app.basic({ sp: 45 }, { id: 'm1', kind: 'mach', name: 'B', typ: 'Bagger', ts: 1 });
  await page.click('.tab[data-v="zeit"]');
  await expect(page.locator('#zDash [data-nav="pay"]')).toHaveCount(1);
  await app.run(() => {
    const c = document.getElementById('privPay');
    c.checked = true;
    c.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#zDash [data-nav="pay"]')).toHaveCount(0);
  await expect(page.locator('#drawer [data-nav="pay"]')).toBeHidden();
  await page.click('.tab[data-v="geraete"]');
  await page.locator('#gList [data-gm]').first().click();
  await expect(page.locator('#gDetail .dt')).toHaveCount(8);
  await expect(page.locator('#gDetail [data-hand]')).toHaveCount(1);
  await expect(page.locator('#gDetail [data-medit]')).toHaveCount(1);
});

test('Hilfe und große Schrift; Reiter bleiben bei großer Schrift richtig antippbar', async ({
  app,
  page
}) => {
  await app.open('2026-12-08T10:00');
  await app.run(ls => localStorage.removeItem(ls + '-help'), app.LS);
  await app.basic(
    { name: 'Max', sp: 45 },
    { id: 'm1', kind: 'mach', name: 'Bagger 1', typ: 'Bagger', ts: 1 }
  );
  await page.click('#hint [data-nav="help"]');
  expect(await app.sheet()).toContain('So funktioniert');
  await page.click('#hBig');
  await page.click('#sheet [data-close]');
  await expect(page.locator('#hint .hintc')).toHaveCount(0);
  expect(await app.run(() => document.body.classList.contains('bigfont'))).toBe(true);
  // Echter Tipp auf die Position des 2. Reiters (von 4) muss "Geräte" treffen
  const vp = page.viewportSize();
  await page.mouse.click(vp.width * 0.375, vp.height - 40);
  await expect(page.locator('.tab[aria-selected=true]')).toHaveAttribute('data-v', 'geraete');
});

test('Gerätename bleibt mit und ohne große Schrift gut lesbar (dunkel)', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  for (const big of [false, true]) {
    const c = await app.run(
      async ([big, ls]) => {
        big ? localStorage.setItem(ls + '-big', '1') : localStorage.removeItem(ls + '-big');
        put({ id: 'm1', kind: 'mach', name: 'B', typ: 'Bagger', ts: 1 }, true);
        render();
        document.querySelector('.tab[data-v=geraete]').click();
        document.querySelector('#gList [data-gm]').click();
        await new Promise(r => setTimeout(r, 300));
        return getComputedStyle(document.querySelector('.gtitle .gn')).color;
      },
      [big, app.LS]
    );
    expect(c).toBe('rgb(11, 21, 16)');
  }
});

test('Einstellungen: alles auf einen Blick, auch im Menü einzeln erreichbar', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await app.run(() => nav('tab:einst'));
  const idx = await app.text('#esIdx');
  for (const t of [
    'Konto & Anmeldung',
    'Kollegen, Namen & Admin',
    'Betrieb & gemeinsame Geräte',
    'Start-Sperre',
    'Push-Mitteilungen',
    'Widgets',
    'Sicherung',
    'Ansicht & Privatsphäre',
    'Arbeit, Geräte & Gehalt'
  ])
    expect(idx).toContain(t);
  // jeder Eintrag springt zu einer vorhandenen Überschrift
  const ziele = await app.run(() =>
    [...document.querySelectorAll('#esIdx [data-nav]')].map(
      b => !!document.getElementById(b.dataset.nav.slice(4))
    )
  );
  expect(ziele.every(Boolean)).toBe(true);
  // Admin-Bereich ist immer sichtbar, auch ohne Anmeldung (mit Erklärung)
  expect(await app.text('#alBox')).not.toBe('');
  expect(await app.text('#esArbeit')).toContain('Arbeitszeit, Pause & Arbeitstage');
  // Menü: Einstellungen als eigene Gruppe mit allen Bereichen
  await app.run(() => nav('menu'));
  const menu = await app.run(() =>
    [...document.querySelectorAll('details[data-g=einst] button')].map(b => b.textContent.trim())
  );
  expect(menu.length).toBe(10);
  await app.run(() => nav('sec:es-push'));
  expect(await app.visibleSection()).toEqual(['v-einst']);
});
