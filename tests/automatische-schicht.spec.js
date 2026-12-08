// Automatische Schicht laut Dienstplan und Bestätigung nachgeholter Tage.
'use strict';
const { test, expect, pdfText } = require('./helpers');

const kurz = list =>
  list
    .filter(e => e.kind === 'shift')
    .map(e => e.date + (e.unb ? ' UNB' : '') + (e.okAt ? ' ok' : ''))
    .join(', ');

async function wocheVerpasst(app) {
  await app.open('2026-12-08T10:00', { install: true });
  await app.basic({ auto: true, start: '2026-11-30' });
  await app.run(() => {
    put({ id: 'auto', kind: 'autost', v: 2, until: '2026-11-30', runDay: '', ts: 1 }, true);
    autoRun();
    render();
  });
}

test('App war eine Woche zu: Tage werden nachgetragen, aber als "unbestätigt"', async ({ app }) => {
  await wocheVerpasst(app);
  expect(kurz(await app.entries())).toBe(
    '2026-12-01 UNB, 2026-12-02 UNB, 2026-12-03 UNB, 2026-12-04 UNB, 2026-12-07 UNB'
  );
  const todo = await app.text('#todo .td');
  expect(todo).toContain('5 Tage bestätigen');
  expect(todo).toContain('Warst du da arbeiten?');
});

test('Bestätigen: einzeln, Krank entfernt die Schicht, "Alle" nur mit Rückfrage', async ({ app }) => {
  await wocheVerpasst(app);
  await app.run(() => document.querySelector('#todo [data-unb]').click());
  expect(await app.sheet()).toContain('Warst du da arbeiten?');
  await app.run(() => document.querySelector('#sheet [data-uok]').click());
  expect(kurz(await app.entries())).toBe(
    '2026-12-01 ok, 2026-12-02 UNB, 2026-12-03 UNB, 2026-12-04 UNB, 2026-12-07 UNB'
  );

  // 03.12. krank -> automatische Schicht verschwindet
  await app.run(() => {
    closeSheet();
    absForm('2026-12-03');
    const f = document.querySelector('#sheet form');
    f.typ.value = 'Krank';
    f.requestSubmit();
  });
  expect(kurz(await app.entries())).toBe('2026-12-01 ok, 2026-12-02 UNB, 2026-12-04 UNB, 2026-12-07 UNB');

  // Vorschau zeigt NICHT BESTÄTIGT
  const f = await app.download(() =>
    app.run(() =>
      __t.monthPdf({
        ym: '2026-12',
        preview: true,
        full_name: 'Mustermann, Max',
        data: { ...mnData('2026-12'), opts: {} },
        raw: []
      })
    )
  );
  const t = pdfText(f.path);
  expect(t).toMatch(/Di\., 01\.12\..*bestätigt 08\.12\./);
  expect(t).toMatch(/Mi\., 02\.12\..*NICHT BESTÄTIGT/);
  expect(t).toMatch(/Do\., 03\.12\..*Krank/);
  expect(t).toMatch(/NICHT BESTÄTIGT\s+3 Tage/);

  // "Alle bestätigen": erster Tipp fragt nur nach
  await app.run(() => unbView());
  await app.run(() => document.getElementById('uAll').click());
  expect(kurz(await app.entries())).toContain('UNB');
  await app.run(() => document.getElementById('uAll').click());
  expect(kurz(await app.entries())).toBe('2026-12-01 ok, 2026-12-02 ok, 2026-12-04 ok, 2026-12-07 ok');
  expect(await app.run(() => JSON.stringify(mnData('2026-12').src))).toBe(
    '{"plan":4,"hand":0,"unb":0,"ok":3}'
  );
  expect(await app.text('#todo')).not.toContain('bestätigen');
});

test('Tag bearbeiten zeigt "nicht bestätigt" und lässt bestätigen', async ({ app }) => {
  await wocheVerpasst(app);
  await app.run(() => dayEdit('2026-12-02'));
  expect(await app.sheet()).toContain('nicht bestätigt');
  await app.run(() => document.querySelector('#sheet [data-uok]').click());
  expect((await app.entry('sa-2026-12-02')).unb).toBe(false);
});

test('Freier Tag beendet die automatische Schicht von heute', async ({ app }) => {
  await app.open('2026-12-08T10:00');
  await app.basic(
    { days: [0, 1, 2, 3, 4, 5, 6], sb: '00:01', se: '23:59', auto: true, ul: 30, fs: 'NRW' },
    {
      id: 'm1',
      kind: 'mach',
      name: 'Bagger 1',
      typ: 'Bagger',
      ts: 1
    }
  );
  const r = await app.run(() => {
    autoRun();
    render();
    const lief = document.querySelector('#todo').innerText.includes('Abfahrtskontrolle');
    put({ id: 'a-2026-12-08', kind: 'abs', date: '2026-12-08', typ: 'Frei', ts: 1 }, true);
    autoRun();
    render();
    return { lief, todo: document.querySelector('#todo').innerText.replace(/\s+/g, ' '), off: offDay() };
  });
  expect(r.lief).toBe(true);
  expect(r.todo).toContain('Heute frei');
  expect(r.off).toBe('frei');
  await app.run(() => showView('gdetail'));
  expect(await app.text('#gDetail')).toContain('KONTROLLE HEUTE | ☀ | frei | heute keine täglichen Arbeiten');
});

test('Schicht von Hand starten: Start-Ring zeigt die laufende Schicht', async ({ app, page }) => {
  await app.open('2026-12-08T07:30', { install: true });
  await app.basic(
    { sp: 45, auto: false },
    { id: 'm1', kind: 'mach', name: 'Bagger 1', typ: 'Bagger', ts: 1 }
  );
  expect(await app.text('#greet')).toContain('Bereit für | heute?');
  await page.clock.setFixedTime(new Date('2026-12-08T07:45:00+01:00'));
  await app.run(() => document.getElementById('startRun').click());
  await page.clock.setFixedTime(new Date('2026-12-08T11:05:00+01:00'));
  await app.run(() => {
    if (!document.getElementById('ov').hidden) closeSheet();
    render();
  });
  const g = await app.text('#greet');
  expect(g).toContain('Seit 07:45 Uhr dabei. Feierabend um 17:15.');
  expect((await app.entry('run')).start).toBe(new Date('2026-12-08T07:45:00+01:00').getTime());
});
