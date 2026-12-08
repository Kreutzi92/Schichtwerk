// Monatsbericht für den Vorgesetzten: Sperre nach Abschluss, PDF-Inhalt, Kennzeichnung
// "laut Dienstplan" / "von Hand" / "nachgetragen" / "bestätigt".
'use strict';
const { test, expect, pdfText, pdfPages } = require('./helpers');

async function dezember(app) {
  await app.open('2027-01-04T18:00', { install: true });
  await app.basic(
    { name: 'Max', start: '2026-12-01', fs: 'NRW', tvf: true, ul: 30 },
    { id: 'm1', kind: 'mach', name: 'Bagger 1', typ: 'Bagger', ts: 1 }
  );
  await app.seed(() => {
    for (let i = 1; i <= 31; i++) {
      const d = '2026-12-' + String(i).padStart(2, '0'),
        wd = new Date(d + 'T12:00').getDay();
      if (wd === 0 || wd === 6 || [24, 25, 26, 31].includes(i)) continue;
      if (i === 15 || i === 16) {
        put({ id: 'a-' + d, kind: 'abs', date: d, typ: 'Urlaub', ts: 1 }, true);
        continue;
      }
      // 10.12.: angeordnete Mehrarbeit, von Hand. 11.12.: von Hand. Sonst automatisch laut Dienstplan.
      put(
        {
          id: 's' + i,
          kind: 'shift',
          m: 'm1',
          date: d,
          start: '07:45',
          end: i === 10 ? '19:15' : '17:15',
          pause: 30,
          ang: i === 10,
          auto: i !== 10 && i !== 11,
          ts: 1
        },
        true
      );
    }
  });
}

test('Abgeschlossener Monat: Schichten lassen sich nicht mehr ändern, löschen oder anlegen', async ({
  app
}) => {
  await dezember(app);
  const r = await app.run(ls => {
    const G = id => JSON.parse(localStorage.getItem(ls)).find(e => e.id === id);
    localStorage.setItem(ls + '-locks', JSON.stringify({ '2026-12': { at: 'x', h: 'y' } }));
    put({ ...G('s2'), end: '20:00' });
    const nachAendern = G('s2').end;
    del('s3');
    const s3da = !!G('s3');
    put({ id: 's99', kind: 'shift', date: '2026-12-27', start: '07:45', end: '10:00', pause: 0 });
    const neuImDez = !!G('s99');
    put({ id: 's100', kind: 'shift', date: '2027-01-04', start: '07:45', end: '10:00', pause: 0 }, true);
    return {
      nachAendern,
      s3da,
      neuImDez,
      januarOk: !!G('s100'),
      toast: document.getElementById('toast').textContent
    };
  }, app.LS);
  expect(r).toEqual({
    nachAendern: '17:15',
    s3da: true,
    neuImDez: false,
    januarOk: true,
    toast: 'Dezember 2026 ist abgeschlossen – nicht mehr änderbar'
  });
});

test('PDF des abgeschlossenen Monats: Inhalt, Kennzeichnungen, eine Seite', async ({ app }) => {
  await dezember(app);
  const f = await app.download(() =>
    app.run(() =>
      __t.monthPdf({
        ym: '2026-12',
        full_name: 'Mustermann, Max',
        pnr: '4711',
        closed_at: '2027-01-04T13:02:00Z',
        hash: 'ab12cd34ef567890aa',
        data: { ...mnData('2026-12'), opts: { gz: true } },
        raw: [
          { data: { kind: 'shift', date: '2026-12-10' }, updated_at: '2026-12-14T08:00:00Z' },
          // automatische Schicht, spät hochgeladen (App war offline) -> darf NICHT als "nachgetragen" gelten
          { data: { kind: 'shift', date: '2026-12-09', auto: true }, updated_at: '2026-12-20T08:00:00Z' }
        ]
      })
    )
  );
  expect(f.name).toBe('Monatsbericht_2026-12_Mustermann_Max.pdf');
  expect(pdfPages(f.path)).toBe(1);
  const t = pdfText(f.path);
  expect(t).toContain('Monatsbericht Dezember 2026');
  expect(t).toContain('Mustermann, Max');
  expect(t).toContain('Personal-Nr. 4711');
  expect(t).toContain('Prüfnummer AB12-CD34-EF56');
  expect(t).toMatch(/Do\., 10\.12\..*19:15.*11:00.*\+3:12.*nachgetragen 14\.12\. · angeordnet \+2:00/);
  expect(t).toMatch(/Fr\., 11\.12\..*von Hand/);
  expect(t).not.toMatch(/Mi\., 09\.12\..*(nachgetragen|von Hand)/);
  expect(t).toMatch(/Schichten\s+16 Tage laut Dienstplan · 2 Tage von Hand/);
  expect(t).toMatch(/Gleitzeitkonto zum Monatsende\s+\+23:36 h/);
  expect(t).toContain('Maßgeblich ist die betriebliche Zeiterfassung');
  expect(t).not.toContain('VORSCHAU');
});

test('Vorschau-PDF des laufenden Monats ist als VORSCHAU gekennzeichnet', async ({ app }) => {
  await dezember(app);
  const f = await app.download(() =>
    app.run(() =>
      __t.monthPdf({
        ym: '2027-01',
        preview: true,
        full_name: 'Mustermann, Max',
        data: { ...mnData('2027-01'), opts: {} },
        raw: []
      })
    )
  );
  expect(f.name).toBe('Monatsbericht_2027-01_Mustermann_Max_VORSCHAU.pdf');
  expect(pdfText(f.path)).toContain('VORSCHAU');
});

test('Monatsbericht ohne Konto: Hinweis, dass ein Konto nötig ist', async ({ app }) => {
  await dezember(app);
  await app.run(() => __t.mnView('2026-12'));
  expect(await app.sheet()).toContain('Der Monatsbericht braucht ein Konto');
});

test('Zeit-Seite zeigt den Monatsbericht als Kachel', async ({ app }) => {
  await dezember(app);
  await app.run(() => nav('tab:zeit'));
  expect(await app.text('#zDash [data-nav=mn]')).toContain('Dezember');
});
