// Betrieb & gemeinsame Geräte: Freigeben, Abgleich mit fleet_entries, zwei Fahrer am selben Tag.
// Der Server wird nachgebaut (Fake-"sb"), der Test läuft offline.
'use strict';
const { test, expect } = require('./helpers');

const F1 = 'f0000000-0000-0000-0000-000000000001';

async function mitServer(
  app,
  { fleets = [{ id: F1, name: 'Musterbetrieb', role: 'admin' }], remote = [], adm = false } = {}
) {
  await app.open('2026-12-08T10:00');
  await app.basic();
  await app.run(
    ([fleets, remote, adm]) => {
      window.__up = { entries: [], fleet_entries: [] };
      window.__rpc = [];
      window.__fleets = fleets;
      window.__remote = remote;
      const res = data => ({ data, error: null });
      const sel = rows => {
        let r = rows;
        const k = {
          select: () => k,
          eq: (c, v) => ((r = r.filter(x => x[c] === v)), k),
          gt: (c, v) => ((r = r.filter(x => x[c] > v)), k),
          order: () => k,
          limit: () => k,
          then: (a, b) => Promise.resolve(res(r)).then(a, b)
        };
        return k;
      };
      const fake = {
        rpc: (n, a) => {
          __rpc.push([n, a]);
          if (n === 'my_fleets') return Promise.resolve(res(__fleets));
          if (n === 'am_admin') return Promise.resolve(res(adm));
          if (n === 'my_profile')
            return Promise.resolve(res({ name: 'Mustermann, Max', company: 'Musterbetrieb' }));
          if (n === 'fleet_people')
            return Promise.resolve(
              res([
                { email: 'max@example.org', full_name: 'Mustermann, Max', role: 'admin' },
                { email: 'erika@example.org', full_name: 'Musterfrau, Erika', role: 'fahrer' }
              ])
            );
          if (n === 'admin_users')
            return Promise.resolve(
              res([
                { email: 'max@example.org', full_name: 'Mustermann, Max', status: 'aktiv' },
                { email: 'erika@example.org', full_name: 'Musterfrau, Erika', status: 'aktiv' },
                { email: 'bernd@example.org', full_name: 'Beispiel, Bernd', status: 'aktiv' }
              ])
            );
          return Promise.resolve(res(null));
        },
        from: t => ({
          upsert: rows => (__up[t].push(...rows), Promise.resolve(res(null))),
          ...(t === 'fleet_entries' ? sel(__remote) : sel([]))
        })
      };
      __t.setCloud(fake, { id: 'u1', email: 'max@example.org' });
      __t.setDrv('Max');
    },
    [fleets, remote, adm]
  );
}

test('Gerät freigeben: Gerät und Tagesbögen gehen in den Betrieb, Schicht bleibt privat', async ({ app }) => {
  await mitServer(app);
  await app.run(() => {
    put(
      {
        id: 'd-m1-2026-12-07',
        kind: 'day',
        m: 'm1',
        date: '2026-12-07',
        chk: { oel: true },
        wk: {},
        drv: 'Max'
      },
      true
    );
    put(
      { id: 's1', kind: 'shift', m: 'm1', date: '2026-12-07', start: '07:45', end: '17:15', pause: 30 },
      true
    );
  });
  await app.run(() => __t.flush());
  await app.run(() => (__up.entries.length = 0));
  const n = await app.run(F => __t.shareMachine('m1', F), F1);
  expect(n).toBe(2); // Gerät + Tagesbogen, nicht die Schicht
  await app.run(() => __t.flush());
  const up = await app.run(() => __up);
  expect(up.fleet_entries.map(r => r.id).sort()).toEqual(['d-m1-2026-12-07', 'm1']);
  expect(up.fleet_entries.every(r => r.fleet_id === 'f0000000-0000-0000-0000-000000000001')).toBe(true);
  // private Kopien werden im eigenen Konto gelöscht
  expect(
    up.entries
      .filter(r => r.deleted)
      .map(r => r.id)
      .sort()
  ).toEqual(['d-m1-2026-12-07', 'm1']);
  expect(up.entries.some(r => r.id === 's1')).toBe(false);
  // Neue Einträge am gemeinsamen Gerät gehören automatisch dem Betrieb
  await app.run(() => __up.fleet_entries.splice(0));
  await app.run(() => put({ id: 'fu1', kind: 'fuel', m: 'm1', date: '2026-12-08', liter: 120 }, true));
  await app.run(() => __t.flush());
  expect(await app.run(() => __up.fleet_entries.map(r => r.id))).toEqual(['fu1']);
});

test('Zwei Fahrer am selben Tag: Haken und Namen werden zusammengeführt', async ({ app }) => {
  const remote = [
    {
      fleet_id: F1,
      id: 'm1',
      data: { id: 'm1', kind: 'mach', name: 'Bagger', typ: 'Bagger' },
      deleted: false,
      updated_at: '2026-12-08T06:00:00Z'
    },
    {
      fleet_id: F1,
      id: 'd-m1-2026-12-08',
      data: {
        id: 'd-m1-2026-12-08',
        kind: 'day',
        m: 'm1',
        date: '2026-12-08',
        chk: { oel: true },
        wk: {},
        drv: 'Erika',
        bst: 968
      },
      deleted: false,
      updated_at: '2026-12-08T07:00:00Z'
    }
  ];
  await mitServer(app, { remote });
  await app.run(() => __t.pull());
  // Erika hat morgens gefahren – Max übernimmt nachmittags und hakt etwas ab
  const D = await app.run(() => __t.getE('d-m1-2026-12-08'));
  expect(D.fl).toBe('f0000000-0000-0000-0000-000000000001');
  expect(await app.run(() => __t.drvOf(__t.getE('d-m1-2026-12-08')))).toBe('Erika, Max');
  // Gleichzeitig offline bearbeitet: eigener Stand + Erikas Haken
  await app.run(() => {
    put({ ...__t.getE('d-m1-2026-12-08'), chk: { kuehl: true }, drv: 'Max' }, true);
    __remote[1] = {
      ...__remote[1],
      data: { ...__remote[1].data, chk: { oel: true, licht: true } },
      updated_at: '2026-12-08T08:00:00Z'
    };
  });
  await app.run(() => __t.pull());
  const M = await app.run(() => __t.getE('d-m1-2026-12-08'));
  expect(M.chk).toEqual({ oel: true, licht: true, kuehl: true });
  expect(M.drv).toBe('Max, Erika');
  expect(M.bst).toBe(968);
});

test('Aus dem Betrieb entfernt: gemeinsame Geräte verschwinden vom Handy', async ({ app }) => {
  const remote = [
    {
      fleet_id: F1,
      id: 'm9',
      data: { id: 'm9', kind: 'mach', name: 'Radlader', typ: 'Radlader' },
      deleted: false,
      updated_at: '2026-12-08T06:00:00Z'
    }
  ];
  await mitServer(app, { remote });
  await app.run(() => __t.pull());
  expect(await app.run(() => !!__t.getE('m9'))).toBe(true);
  await app.run(() => (__fleets = []));
  await app.run(() => __t.pull());
  expect(await app.run(() => !!__t.getE('m9'))).toBe(false);
  expect(await app.run(() => !!__t.getE('m1'))).toBe(true); // eigenes Gerät bleibt
});

test('Einstellungen: Admin sieht Betrieb, Mitglieder, freigebbare Geräte und kann Kollegen hinzufügen', async ({
  app
}) => {
  await mitServer(app);
  await app.run(() => {
    nav('tab:einst');
    __t.flCard();
  });
  await app.page.waitForSelector('#flBox [data-flshare]');
  const t = await app.text('#flBox');
  expect(t).toContain('Musterbetrieb');
  expect(t).toContain('Deine Rolle: Betriebs-Admin');
  expect(t).toContain('Musterfrau, Erika');
  expect(t).toContain('bleiben privat');
  // nur Bernd ist noch nicht im Betrieb
  expect(
    await app.run(() => [...document.querySelectorAll('#flBox select option')].map(o => o.value))
  ).toEqual(['bernd@example.org']);
  await app.run(() => document.querySelector('#flBox [data-fladd]').click());
  await app.page.waitForFunction(() => __rpc.some(r => r[0] === 'fleet_set_member'));
  expect(await app.run(() => __rpc.find(r => r[0] === 'fleet_set_member')[1])).toEqual({
    f: 'f0000000-0000-0000-0000-000000000001',
    p_email: 'bernd@example.org',
    p_role: 'fahrer'
  });
  // Freigeben braucht zwei Tipps
  await app.run(() => document.querySelector('#flBox [data-flshare]').click());
  expect(await app.run(() => !!__t.getE('m1').fl)).toBe(false);
  await app.run(() => document.querySelector('#flBox [data-flshare]').click());
  expect(await app.run(() => __t.getE('m1').fl)).toBe('f0000000-0000-0000-0000-000000000001');
});

test('Ohne Betrieb: Admin kann einen anlegen, Name vorbelegt mit dem eigenen Betrieb', async ({ app }) => {
  await mitServer(app, { fleets: [], adm: true });
  await app.run(() => {
    nav('tab:einst');
    __t.flCard();
  });
  await app.page.waitForSelector('#flNew');
  expect(await app.run(() => document.querySelector('#flNew input').value)).toBe('Musterbetrieb');
  await app.run(() => document.querySelector('#flNew button').click());
  await app.page.waitForFunction(() => __rpc.some(r => r[0] === 'fleet_create'));
  expect(await app.run(() => __rpc.find(r => r[0] === 'fleet_create')[1])).toEqual({
    p_name: 'Musterbetrieb'
  });
});

test('Hauptadmin: alle Rechte in jedem Betrieb, auch ohne Mitglied zu sein', async ({ app }) => {
  await mitServer(app, { fleets: [{ id: F1, name: 'Fremdbetrieb', role: 'haupt' }], adm: true });
  await app.run(() => {
    nav('tab:einst');
    __t.flCard();
  });
  await app.page.waitForSelector('#flBox [data-flren]');
  const t = await app.text('#flBox');
  expect(t).toContain('Hauptadmin');
  expect(t).toContain('Hauptadmin – alle Rechte');
  expect(t.toLowerCase()).toContain('weiteren betrieb anlegen');
  // volle Rechte: Geräte freigeben, Kollegen hinzufügen, Betrieb löschen (noch ohne Geräte)
  expect(await app.run(() => !!document.querySelector('#flBox [data-flshare]'))).toBe(true);
  expect(await app.run(() => !!document.querySelector('#flBox [data-fladd]'))).toBe(true);
  expect(await app.run(() => !!document.querySelector('#flBox [data-fldel]'))).toBe(true);
});
