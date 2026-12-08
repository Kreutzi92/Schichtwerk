// Sicherheit und Start: App-Start mit vorhandenen Daten, Abmeldung nach Inaktivität, Sicherung/Wiederherstellung,
// Start-Sperre (Passwort/Biometrie), Content-Security-Policy, Push-Zeiten, Widget-Daten.
'use strict';
const fs = require('fs');
const { test, expect, LS } = require('./helpers');

test.describe('App-Start mit vorhandenen Daten', () => {
  // Regression: An Tagen 1–10 brach der Start ab ("cloudOn before initialization").
  for (const tag of ['2026-12-01T09:00', '2026-12-08T09:00', '2026-12-15T09:00']) {
    test(`startet ohne Fehler am ${tag.slice(0, 10)}`, async ({ app, page }) => {
      await page.addInitScript(ls => {
        if (localStorage.getItem('seeded')) return;
        localStorage.setItem(
          ls,
          JSON.stringify([
            { id: 'm1', kind: 'mach', name: 'Bagger', typ: 'Bagger', ts: 1 },
            {
              id: 'zeit',
              kind: 'zcfg',
              wh: 39,
              days: [1, 2, 3, 4, 5],
              sb: '07:45',
              se: '17:15',
              sp: 30,
              setup: 1,
              auto: true,
              ts: 1
            },
            { id: 's1', kind: 'shift', date: '2026-11-20', start: '07:45', end: '17:15', pause: 30, ts: 1 }
          ])
        );
        localStorage.setItem(ls + '-help', '1');
        localStorage.setItem('seeded', '1');
      }, LS);
      await app.open(tag, { install: true, login: true });
      await page.waitForTimeout(500);
      // Der App-Start ist bis zum Ende gelaufen: der Anmeldebildschirm wurde aufgebaut.
      await expect(page.locator('#auth')).toBeVisible();
    });
  }
});

test('Ohne Anmeldung erscheint die Anmeldeseite', async ({ app, page }) => {
  await app.open('2026-12-08T10:00', { login: true });
  await expect(page.locator('#auth')).toBeVisible();
  const t = await app.text('#auth');
  expect(t).toContain('Dein Arbeitstag.');
  expect(t).toContain('Erledigt.');
});

test('Nach 7 Tagen ohne Nutzung wird abgemeldet, nach 2 Tagen nicht', async ({ app, page }) => {
  await app.open(null, { login: true });
  await app.run(ls => {
    localStorage.setItem(ls + '-owner', 'u1');
    localStorage.setItem(ls + '-act', String(Date.now() - 8 * 864e5));
  }, LS);
  await page.reload();
  await expect(page.locator('#auth')).toBeVisible();
  await expect(page.locator('#auth')).toContainText(
    'Sicherheitsgründen abgemeldet: Die App war 7 Tage nicht in Benutzung.'
  );
  await app.run(ls => localStorage.setItem(ls + '-act', String(Date.now() - 2 * 864e5)), LS);
  await page.reload();
  await page.waitForTimeout(800);
  expect(await app.text('#auth')).not.toContain('Sicherheitsgründen');
});

test('Sicherung mit Foto speichern und wiederherstellen; manipulierte Einträge werden verworfen', async ({
  app,
  page
}) => {
  await app.open('2026-12-08T10:00');
  const idb = `(st,m,f)=>new Promise(res=>{const r=indexedDB.open('schichtwerk-fotos',1);r.onupgradeneeded=()=>{r.result.createObjectStore('f');r.result.createObjectStore('q')};r.onsuccess=()=>{const t=r.result.transaction(st,m),q=f(t.objectStore(st));t.oncomplete=()=>res(q&&q.result)}})`;
  await app.basic({ sb: '07:00', se: '16:00', days: [1, 2, 3, 4, 5] }, null);
  await app.run(async idb => {
    const I = eval(idb);
    await I('f', 'readwrite', s =>
      s.put(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' }), 'ptest1.jpg')
    );
    put({ id: 'd1', kind: 'dmg', date: '2026-12-01', part: 'x', photos: ['ptest1.jpg'], ts: 5 }, true);
    render();
  }, idb);
  const f = await app.download(() => app.run(() => document.getElementById('bkSave').click()));
  expect(f.name).toBe('schichtwerk-sicherung-2026-12-08.json');
  const j = JSON.parse(fs.readFileSync(f.path, 'utf8'));
  expect(j.v).toBe(2);
  expect(j.data).toHaveLength(2);
  expect(Object.keys(j.photos)).toEqual(['ptest1.jpg']);

  // Manipulierte Sicherung: überlange ID und Foto-Pfad mit "../"
  j.data.push({ id: 'x'.repeat(200), kind: 'run' });
  j.photos['../evil'] = 'AAAA';
  await app.run(async idb => {
    const I = eval(idb);
    await I('f', 'readwrite', s => s.delete('ptest1.jpg'));
    await I('q', 'readwrite', s => s.clear());
    del('d1');
  }, idb);
  await page.setInputFiles('#bkLoad', {
    name: f.name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(j))
  });
  await page.waitForSelector('#sheet form');
  await app.run(() => document.querySelector('#sheet form').requestSubmit());
  await page.waitForTimeout(600);
  const r = await app.run(
    async ([idb, ls]) => {
      const I = eval(idb);
      const L = localStorage.getItem(ls) || '[]';
      return [
        JSON.parse(L).length,
        L.includes('"d1"'),
        L.includes('x'.repeat(150)),
        !!(await I('f', 'readonly', s => s.get('ptest1.jpg'))),
        await I('f', 'readonly', s => s.getAllKeys())
      ];
    },
    [idb, LS]
  );
  expect(r).toEqual([2, true, false, true, ['ptest1.jpg']]);
});

test.describe('Start-Sperre', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('Passwort, Biometrie einrichten, Abbruch, ausschalten und wieder einschalten', async ({
    app,
    page,
    context
  }) => {
    test.slow();
    await page.addInitScript(() => {
      if (sessionStorage.getItem('off'))
        Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true
      }
    });
    await app.open(null, { login: true });
    await app.run(async K => {
      localStorage.setItem(K + '-owner', 'u1');
      localStorage.setItem(K + '-mail', 'a@b.de');
      localStorage.setItem(K + '-act', String(Date.now()));
      const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const k = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode('Richtig123456'),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const hash = b64(
        await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, k, 256)
      );
      localStorage.setItem(K + '-pwh', JSON.stringify({ uid: 'u1', salt: b64(salt), hash }));
      sessionStorage.setItem('off', '1');
    }, LS);
    const gesperrt = () => app.run(() => !document.getElementById('slk').hidden);
    await page.reload();
    await expect.poll(gesperrt).toBe(true);
    expect(await app.text('#slk')).toContain('Gesperrt – bitte bestätigen, dass du es bist');

    await page.fill('#slk input[name=pw]', 'falsch');
    await page.click('#slkF .btn');
    await expect(page.locator('#slk')).toContainText('Falsches Passwort (1/5)');

    await page.fill('#slk input[name=pw]', 'Richtig123456');
    await page.click('#slkF .btn');
    await expect.poll(gesperrt, { timeout: 10_000 }).toBe(false);

    // Angebot: Biometrie einrichten
    await expect(page.locator('#sheet')).toContainText(/(Face ID|Biometrie) zum Entsperren\?/);
    await page.click('#sheet .btn.y');
    await expect.poll(() => app.run(ls => !!localStorage.getItem(ls + '-bio'), LS)).toBe(true);

    // Neustart: Biometrie entsperrt automatisch
    await page.reload();
    await page.waitForTimeout(1500);
    if (await gesperrt()) await page.click('#slkBio');
    await expect.poll(gesperrt).toBe(false);

    // Biometrie schlägt fehl -> bleibt gesperrt
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
    await page.reload();
    await page.waitForTimeout(1500);
    if (await gesperrt()) await page.click('#slkBio').catch(() => {});
    await page.waitForTimeout(1000);
    expect(await gesperrt()).toBe(true);
    await expect(page.locator('#slk')).toContainText('Abgebrochen. Nochmal tippen oder Passwort benutzen.');

    // Wieder erlaubt -> entsperren, Einstellungen prüfen
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
    await page.click('#slkBio');
    await expect.poll(gesperrt).toBe(false);
    expect(await app.text('#pinInfo')).toMatch(/(Face ID|Biometrie) ist eingerichtet ✓/);

    // Ausschalten (zweimal tippen = bestätigen)
    await app.run(() => document.getElementById('slkOffB').click());
    await app.run(() => document.getElementById('slkOffB').click());
    await expect(page.locator('#pinInfo')).toContainText('Start-Sperre ist aus');
    await page.reload();
    await page.waitForTimeout(1200);
    expect(await gesperrt()).toBe(false);

    // Wieder einschalten -> nach Neustart gesperrt
    await app.run(() => document.getElementById('slkOn').click());
    await page.waitForTimeout(300);
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
    await page.reload();
    await expect.poll(gesperrt).toBe(true);
  });
});

test('Sicherheitsrichtlinie (CSP): Texterkennung, PDF und Bilder funktionieren, keine Verstöße, keine Fremd-Server', async ({
  app,
  page
}) => {
  test.slow();
  const verstoesse = [];
  const fremd = [];
  page.on('console', m => {
    if (/Content Security|CSP|Refused/i.test(m.text())) verstoesse.push(m.text().slice(0, 200));
  });
  page.on('request', r => {
    const u = new URL(r.url());
    if (
      !['localhost', '127.0.0.1'].includes(u.hostname) &&
      !/^(blob|data):/.test(r.url()) &&
      !/supabase\.co$/.test(u.hostname)
    )
      fremd.push(r.url());
  });
  await app.open('2026-12-08T10:00', { install: true });
  await app.basic({ sb: '07:00', se: '16:00', days: [1, 2, 3, 4, 5, 6] });
  const o = await app.run(async () => {
    await new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'ocr/tesseract.min.js';
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
    const base = new URL('ocr/', location.href).href;
    const w = await Tesseract.createWorker('deu', 1, {
      workerPath: base + 'worker.min.js',
      corePath: base,
      langPath: base,
      gzip: true
    });
    const c = document.createElement('canvas');
    c.width = 500;
    c.height = 100;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 500, 100);
    g.fillStyle = '#000';
    g.font = '40px sans-serif';
    g.fillText('Mustermann M.', 20, 65);
    const r = await w.recognize(c);
    await w.terminate();
    return r.data.text;
  });
  expect(o.trim()).toBe('Mustermann M.');
  const pdf = await app.run(async () => {
    const J = await loadPdf();
    const d = new J();
    d.text('x', 10, 10);
    return URL.createObjectURL(d.output('blob')).slice(0, 5);
  });
  expect(pdf).toBe('blob:');
  const img = await app.run(
    () =>
      new Promise(res => {
        const c = document.createElement('canvas');
        c.width = c.height = 10;
        c.toBlob(bl => {
          const i = new Image();
          i.onload = () => res('ok');
          i.onerror = () => res('fail');
          i.src = URL.createObjectURL(bl);
        });
      })
  );
  expect(img).toBe('ok');
  expect(verstoesse).toEqual([]);
  // Einzige fremde Server: Google Fonts (fonts.googleapis.com + fonts.gstatic.com). Hinweis: aus Datenschutzgründen (IP-Adresse an Google)
  // sollte die Schrift künftig selbst ausgeliefert werden. Kommt ein weiterer fremder Server dazu, schlägt der Test fehl.
  expect(fremd.filter(u => !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u))).toEqual([]);
});

test('Push-Zeiten: alte Einstellungen werden auf 5 Minuten vorher umgestellt', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.run(() => {
    put(
      {
        id: 'zeit',
        kind: 'zcfg',
        wh: 39,
        days: [1, 2, 3, 4, 5, 6],
        sb: '07:45',
        se: '17:15',
        ps: '12:30',
        sp: 30,
        setup: 1,
        auto: true,
        ts: 1
      },
      true
    );
    put(
      {
        id: 'push',
        kind: 'pcfg',
        ts: 1,
        items: [
          {
            t: '07:45',
            id: 'start',
            on: true,
            body: 'Abfahrtskontrolle machen und Betriebsstunden eintragen.',
            days: [1, 2, 3, 4, 5, 6],
            title: 'Arbeitsbeginn'
          },
          {
            t: '12:30',
            id: 'pause',
            on: true,
            body: 'Zeit für deine Pause.',
            days: [1, 2, 3, 4, 5, 6],
            title: 'Pause'
          },
          {
            t: '17:00',
            id: 'end',
            on: true,
            body: 'Eigener Text',
            days: [1, 2, 3, 4, 5, 6],
            title: 'Feierabend'
          }
        ]
      },
      true
    );
    maybeSetup();
  });
  const pu = await app.entry('push');
  expect(pu.v).toBe(4);
  expect(pu.items.map(i => i.t)).toEqual(['07:40', '12:25', '17:10', '20:00', '17:00']);
  expect(pu.items[0].body).toBe(
    'In 5 Minuten geht’s los: Abfahrtskontrolle machen und Betriebsstunden eintragen.'
  );
  expect(pu.items[2].body).toBe('Eigener Text');
});

test('Widget-Daten (Sperrbildschirm) werden geschrieben, solange eine Schicht läuft', async ({
  app,
  page
}) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('off'))
      Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false });
  });
  await app.open('2026-12-08T10:45', { login: true });
  await app.run(K => {
    localStorage.setItem(K + '-owner', 'u1');
    localStorage.setItem(K + '-act', String(Date.now()));
    localStorage.setItem(K + '-wtok', 'abc');
    sessionStorage.setItem('off', '1');
  }, LS);
  await page.reload();
  await page.waitForFunction(() => typeof put === 'function');
  await page.waitForTimeout(800);
  await app.run(() => {
    document.getElementById('slk').hidden = true;
    document.body.classList.remove('locked');
    put(
      {
        id: 'zeit',
        kind: 'zcfg',
        wh: 39,
        days: [1, 2, 3, 4, 5, 6],
        sb: '07:45',
        se: '17:15',
        ps: '12:30',
        sp: 30,
        setup: 1,
        auto: true,
        ts: 1
      },
      true
    );
    put({ id: 'run', kind: 'run', start: Date.now() - 3 * 36e5, pm: 0, ps: null, auto: true }, true);
    render();
    renderGreet();
  });
  await expect.poll(() => app.entry('wsum')).toBeTruthy();
  const w = await app.entry('wsum');
  expect(w).toMatchObject({ sb: '07:45', se: '17:15', soll: 468, wks: 2340 });
  expect(w.run.auto).toBe(true);
  expect(w.nx[0]).toMatchObject({ d: '2026-12-08', w: true });
});
