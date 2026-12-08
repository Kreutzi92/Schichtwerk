// Kollegen einladen, Betrieb, Sperren (Admin-Bereich in den Einstellungen).
// Der Server wird hier nachgebaut (Fake-"sb"), damit der Test offline läuft.
'use strict';
const { test, expect } = require('./helpers');

async function mitServer(app, { admin, liste, profil }) {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await app.run(
    ([admin, liste, profil]) => {
      window.__calls = [];
      const ok = data => Promise.resolve({ data, error: null });
      const fake = {
        rpc: (n, a) => {
          __calls.push(['rpc', n, a]);
          if (n === 'am_admin') return ok(admin);
          if (n === 'my_profile') return ok(profil);
          if (n === 'admin_users') return ok(liste);
          return ok(null);
        },
        from: t => ({
          delete: () => ({ eq: (k, v) => (__calls.push(['delete', t, v]), ok(null)) }),
          update: x => ({ eq: (k, v) => (__calls.push(['update', t, v, x]), ok(null)) })
        }),
        functions: { invoke: (n, o) => (__calls.push(['invoke', n, o.body]), ok({ ok: true })) }
      };
      __t.setCloud(fake, { id: 'u1', email: 'chef@example.org' });
      nav('tab:einst');
      __t.alCard();
    },
    [admin, liste, profil]
  );
  await app.page.waitForFunction(() => document.querySelector('#alBox .list'));
}

const LISTE = [
  { email: 'chef@example.org', full_name: 'Mustermann, Max', company: 'Musterbetrieb GmbH', status: 'aktiv' },
  { email: 'erika@example.org', full_name: 'Musterfrau, Erika', company: 'Beispiel AG', status: 'aktiv' },
  { email: 'neu@example.org', full_name: 'Neu, Nina', company: null, status: 'eingeladen' }
];

test('Admin sieht Name, Betrieb und Status der Kollegen und lädt per Mail ein', async ({ app }) => {
  await mitServer(app, {
    admin: true,
    liste: LISTE,
    profil: { name: 'Mustermann, Max', company: 'Musterbetrieb GmbH' }
  });
  const t = await app.text('#alBox');
  expect(t).toContain('Rolle | Admin ✓');
  expect(t).toContain('Musterfrau, Erika | erika@example.org | Beispiel AG | aktiv ✓');
  expect(t).toContain('Neu, Nina | neu@example.org | Betrieb: noch nicht angegeben | eingeladen – wartet');
  // sich selbst kann der Admin nicht sperren
  expect(await app.run(() => !!document.querySelector('#alBox [data-alrm="chef@example.org"]'))).toBe(false);

  await app.run(() => {
    document.getElementById('alIn').value = 'Kollege@Example.org';
    document.getElementById('alNm').value = 'Beispiel, Bernd';
    document.getElementById('alAdd').click();
  });
  await app.page.waitForFunction(() => __calls.some(c => c[0] === 'invoke'));
  expect(await app.run(() => __calls.find(c => c[0] === 'invoke'))).toEqual([
    'invoke',
    'invite',
    { email: 'kollege@example.org', name: 'Beispiel, Bernd' }
  ]);
});

test('Sperren braucht zwei Tipps', async ({ app }) => {
  await mitServer(app, { admin: true, liste: LISTE, profil: { name: 'Mustermann, Max' } });
  const klick = () => app.run(() => document.querySelector('#alBox [data-alrm="erika@example.org"]').click());
  await klick();
  expect(await app.run(() => __calls.filter(c => c[0] === 'delete').length)).toBe(0);
  expect(await app.text('#alBox')).toContain('wirklich sperren?');
  await klick();
  await app.page.waitForFunction(() => __calls.some(c => c[0] === 'delete'));
  expect(await app.run(() => __calls.find(c => c[0] === 'delete'))).toEqual([
    'delete',
    'signup_allow',
    'erika@example.org'
  ]);
});

test('Kein Admin: sieht eigenen Namen und Betrieb, kann Betrieb ändern, keine Liste', async ({ app }) => {
  await mitServer(app, { admin: false, liste: [], profil: { name: 'Musterfrau, Erika', company: null } });
  const t = await app.text('#alBox');
  expect(t).toContain('Dein Name im Monatsbericht');
  expect(t).toContain('Musterfrau, Erika');
  expect(t).toContain('Dein Betrieb');
  expect(t).toContain('Rolle | Nutzer');
  expect(await app.run(() => !!document.getElementById('alAdd'))).toBe(false);
  await app.run(() => document.getElementById('alFirma').click());
  await app.run(() => {
    const f = document.querySelector('#sheet form');
    f.c.value = 'Beispiel AG';
    f.requestSubmit();
  });
  await app.page.waitForFunction(() => __calls.some(c => c[1] === 'set_my_company'));
  expect(await app.run(() => __calls.find(c => c[1] === 'set_my_company')[2])).toEqual({ p: 'Beispiel AG' });
});

test('Anmeldung: keine Selbst-Registrierung mehr, Einladungslink fragt nach dem Betrieb', async ({ app }) => {
  await app.open('2026-12-08T10:00', { login: true });
  await app.run(() => __t.authShow('login'));
  const t = await app.text('#auth');
  expect(t).not.toContain('Konto erstellen');
  expect(t).toContain('Einladung per E-Mail');
  await app.run(() =>
    __t.authShow('newpw', 'Willkommen bei Schichtwerk! Richte jetzt dein Konto ein.', { firma: true })
  );
  const n = await app.text('#auth');
  expect(n).toContain('Wo arbeitest du?');
  expect(n).toContain('Konto einrichten');
});

const LISTE2 = [
  { email: 'chef@example.org', full_name: 'Mustermann, Max', status: 'aktiv', blocked: false },
  { email: 'erika@example.org', full_name: 'Musterfrau, Erika', status: 'aktiv', blocked: false },
  { email: 'weg@example.org', full_name: 'Weg, Willi', status: 'gesperrt', blocked: true }
];

test('Sperren ist umkehrbar (mit kollegen.sql), gesperrte bleiben in der Liste', async ({ app }) => {
  await mitServer(app, { admin: true, liste: LISTE2, profil: { name: 'Mustermann, Max' } });
  expect(await app.text('#alBox')).toContain(
    'Weg, Willi | weg@example.org | Betrieb: noch nicht angegeben | ⛔ gesperrt – kein Zugang | Name | entsperren'
  );
  const sperr = () => app.run(() => document.querySelector('#alBox [data-alrm="erika@example.org"]').click());
  await sperr();
  await sperr();
  await app.page.waitForFunction(() => __calls.some(c => c[0] === 'update'));
  expect(await app.run(() => __calls.find(c => c[0] === 'update'))).toEqual([
    'update',
    'signup_allow',
    'erika@example.org',
    { blocked: true }
  ]);
  expect(await app.run(() => __calls.some(c => c[0] === 'delete'))).toBe(false);
  await app.run(() => document.querySelector('#alBox [data-alun="weg@example.org"]').click());
  await app.page.waitForFunction(() => __calls.filter(c => c[0] === 'update').length === 2);
  expect(await app.run(() => __calls.filter(c => c[0] === 'update')[1][3])).toEqual({ blocked: false });
});

test('Löschen fragt im Fenster nach und ruft dann den Server', async ({ app }) => {
  await mitServer(app, { admin: true, liste: LISTE2, profil: { name: 'Mustermann, Max' } });
  expect(await app.run(() => !!document.querySelector('#alBox [data-aldel="chef@example.org"]'))).toBe(false);
  await app.run(() => document.querySelector('#alBox [data-aldel="erika@example.org"]').click());
  const t = await app.sheet();
  expect(t).toContain('Endgültig löschen?');
  expect(t).toContain('lässt sich nicht rückgängig machen');
  expect(await app.run(() => __calls.some(c => c[0] === 'invoke'))).toBe(false);
  await app.run(() => document.getElementById('alDelGo').click());
  await app.page.waitForFunction(() => __calls.some(c => c[0] === 'invoke'));
  expect(await app.run(() => __calls.find(c => c[0] === 'invoke'))).toEqual([
    'invoke',
    'invite',
    { action: 'delete', email: 'erika@example.org' }
  ]);
});
