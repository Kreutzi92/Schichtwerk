// Wochen-/Monatsbericht an Vorgesetzte/n senden. Server wird nachgebaut (Fake-"sb").
'use strict';
const { test, expect } = require('./helpers');

async function mitServer(app, { boss, gesendet }) {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await app.run(
    ([boss, gesendet]) => {
      window.__calls = [];
      const res = data => ({ data, error: null });
      const kette = (t, data) => {
        const k = {
          select: () => k,
          eq: () => k,
          order: () => k,
          limit: () => k,
          maybeSingle: () => Promise.resolve(res(data)),
          then: (a, b) => Promise.resolve(res(data)).then(a, b)
        };
        return k;
      };
      const fake = {
        rpc: n =>
          Promise.resolve(
            res(n === 'my_profile' ? { name: 'Mustermann, Max' } : n === 'am_admin' ? false : null)
          ),
        from: t => {
          if (t === 'report_boss')
            return {
              ...kette(t, window.__boss),
              upsert: x => (__calls.push(['upsert', t, x]), (window.__boss = x), Promise.resolve(res(null)))
            };
          if (t === 'report_sends') return kette(t, gesendet);
          return kette(t, null);
        },
        functions: {
          invoke: (n, o) => (
            __calls.push(['invoke', n, o.body]),
            Promise.resolve(res({ ok: true, to: 'Frau Muster' }))
          )
        }
      };
      window.__boss = boss;
      __t.setCloud(fake, { id: 'u1', email: 'max@example.org' });
    },
    [boss, gesendet]
  );
}
const pdf = () =>
  __t.sendReport({
    kind: 'month',
    period: '2026-11',
    label: 'Monatsbericht November 2026',
    name: 'Monatsbericht_2026-11.pdf',
    blob: new Blob(['%PDF-1.4 Test'], { type: 'application/pdf' })
  });

test('Bericht geht an die eingetragene Vorgesetzte – PDF als Base64, Empfänger nicht im Body', async ({
  app
}) => {
  await mitServer(app, {
    boss: { boss_email: 'chefin@example.org', boss_name: 'Frau Muster' },
    gesendet: []
  });
  await app.run(pdf);
  await app.page.waitForSelector('#rsGo');
  const t = await app.text('#sheet');
  expect(t).toContain('Monatsbericht November 2026');
  expect(t).toContain('Frau Muster');
  expect(t).not.toContain('Schon gesendet');
  await app.run(() => document.getElementById('rsGo').click());
  await app.page.waitForFunction(() => __calls.some(c => c[0] === 'invoke'));
  const [, fn, body] = await app.run(() => __calls.find(c => c[0] === 'invoke'));
  expect(fn).toBe('report');
  expect(body.kind).toBe('month');
  expect(body.period).toBe('2026-11');
  expect(body.pdf.startsWith('JVBERi')).toBe(true); // "%PDF"
  expect(JSON.stringify(body)).not.toContain('chefin@example.org');
});

test('Ohne Vorgesetzte/n: erst eintragen, dann senden', async ({ app }) => {
  await mitServer(app, { boss: null, gesendet: [] });
  await app.run(pdf);
  await app.page.waitForSelector('#sheet input[name="e"]');
  await app.run(() => {
    const f = document.querySelector('#sheet form');
    f.n.value = 'Frau Muster';
    f.e.value = 'Chefin@Example.org';
    f.requestSubmit();
  });
  await app.page.waitForSelector('#rsGo');
  expect(await app.run(() => __calls.find(c => c[0] === 'upsert')[2].boss_email)).toBe('chefin@example.org');
  expect(await app.text('#sheet')).toContain('Frau Muster');
});

test('Schon gesendet: Hinweis mit Datum und Empfänger', async ({ app }) => {
  await mitServer(app, {
    boss: { boss_email: 'chefin@example.org', boss_name: null },
    gesendet: [{ sent_at: '2026-12-01T15:05:00Z', to_email: 'chefin@example.org' }]
  });
  await app.run(pdf);
  await app.page.waitForSelector('#rsGo');
  const t = await app.text('#sheet');
  expect(t).toContain('Schon gesendet am 01.12.2026');
  expect(await app.run(() => document.getElementById('rsGo').textContent)).toBe('Nochmal senden');
});

test('Abgeschlossener Monatsbericht: echtes PDF wird gesendet statt gespeichert', async ({ app }) => {
  await mitServer(app, {
    boss: { boss_email: 'chefin@example.org', boss_name: 'Frau Muster' },
    gesendet: []
  });
  await app.run(() =>
    __t.monthPdf(
      {
        ym: '2026-11',
        full_name: 'Mustermann, Max',
        closed_at: '2026-12-01T08:00:00Z',
        hash: 'ab12cd34ef567890aa',
        data: { ...mnData('2026-11'), opts: {} },
        raw: []
      },
      true
    )
  );
  await app.page.waitForSelector('#rsGo');
  expect(await app.text('#sheet')).toContain('Monatsbericht November 2026');
  await app.run(() => document.getElementById('rsGo').click());
  await app.page.waitForFunction(() => __calls.some(c => c[0] === 'invoke'));
  const body = await app.run(() => __calls.find(c => c[0] === 'invoke')[2]);
  expect(body.filename).toBe('Monatsbericht_2026-11_Mustermann_Max.pdf');
  expect(Buffer.from(body.pdf, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
});

test('Einstellungen: Zeile „Vorgesetzte/r“ in der Konto-Karte', async ({ app }) => {
  await mitServer(app, {
    boss: { boss_email: 'chefin@example.org', boss_name: 'Frau Muster' },
    gesendet: []
  });
  await app.run(() => {
    nav('tab:einst');
    __t.alCard();
  });
  await app.page.waitForSelector('#alBoss');
  expect(await app.text('#alBox')).toContain('Vorgesetzte/r');
  expect(await app.text('#alBox')).toContain('Frau Muster');
});

test('Wochenbericht: Knopf „An Vorgesetzte/n senden“ erstellt das PDF und fragt nach', async ({ app }) => {
  await mitServer(app, {
    boss: { boss_email: 'chefin@example.org', boss_name: 'Frau Muster' },
    gesendet: []
  });
  await app.run(() => {
    const b = document.createElement('button');
    b.dataset.go = 'woche';
    document.body.append(b);
    b.click();
  });
  expect(await app.run(() => document.getElementById('wSendRow').hidden)).toBe(false);
  await app.run(() => document.getElementById('wSend').click());
  await app.page.waitForSelector('#rsGo');
  expect(await app.text('#sheet')).toMatch(/Wochenbericht .* · KW 50 \/ 2026/);
});
