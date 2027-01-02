// Gemeinsame Helfer für alle Tests.
//
// Jeder Test bekommt "app":
//   await app.open('2026-12-08T10:00')   App öffnen, Uhr auf diese Zeit stellen (Berliner Zeit)
//   await app.seed(() => { put(...) })   Testdaten direkt in der App anlegen (läuft im Browser)
//   await app.text('#sheet')             sichtbarer Text eines Elements
//   await app.entries()                  alle gespeicherten Einträge (localStorage)
//
// Nach jedem Test wird automatisch geprüft, dass im Browser KEIN JavaScript-Fehler aufgetreten ist.
// Supabase (Server) und (zur Sicherheit) Google Fonts werden in allen Tests blockiert – die Tests laufen komplett offline.
'use strict';
const base = require('@playwright/test');
const { execFileSync } = require('child_process');
const fs = require('fs');

const LS = 'bagger-logbuch-v1';

// Einige Funktionen sind in app.js nicht global (async function / const im Block).
// Für Tests machen wir sie über window.__t erreichbar.
const EXPOSE =
  'window.__t={monthPdf,mnView,alCard,authShow,pushCfg:()=>pushCfg(),slkShow,showLock,sendReport,flCard,flush,pull,shareMachine,mergeDay,drvOf:x=>drvOf(x),getOutbox:()=>outbox,getE:id=>S.get(id),setDrv:x=>{drv=x},setCloud:(a,b)=>{sb=a;me=b}};';
const MARK = '// 01-grundlagen.js';

const test = base.test.extend({
  // Steuert, ob die App schon "angemeldet" startet (Anmeldebildschirm aus). Standard: ja.
  app: async ({ page }, use, testInfo) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/supabase\.co/, r => r.abort());
    // Google Fonts sperren: so sehen die Tests überall gleich aus (mit und ohne Internet).
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.route(/\/app\.js(\?|$)/, async r => {
      const res = await r.fetch();
      const body = (await res.text()).replace(MARK, EXPOSE + '\n' + MARK);
      await r.fulfill({ response: res, body });
    });

    const app = {
      page,
      errors,
      LS,
      /** App öffnen. time z. B. '2026-12-08T10:00' (Berliner Zeit). install=true lässt die Uhr weiterlaufen. */
      async open(time, { install = false, login = false, path = '/' } = {}) {
        if (time) {
          const t = new Date(/[Z+]/.test(time.slice(10)) ? time : time + '+01:00');
          if (install) await page.clock.install({ time: t });
          else await page.clock.setFixedTime(t);
        }
        await page.goto(path);
        await page.waitForFunction(() => typeof put === 'function');
        if (!login)
          await page.evaluate(ls => {
            document.getElementById('auth').hidden = true;
            document.body.classList.remove('authed-out');
            localStorage.setItem(ls + '-help', '1');
          }, LS);
      },
      /** Code im Browser ausführen (mit Zugriff auf put, render, …), danach neu zeichnen. */
      async seed(fn, arg) {
        const r = await page.evaluate(fn, arg);
        await page.evaluate(() => {
          render();
          if (window.closeSheet && !document.getElementById('ov').hidden) closeSheet();
        });
        return r;
      },
      run: (fn, arg) => page.evaluate(fn, arg),
      /** Sichtbarer Text; Zeilenumbrüche werden zu " | ". */
      async text(sel) {
        const t = await page.evaluate(s => (document.querySelector(s) || {}).innerText || '', sel);
        return t.replace(/[\u00a0\u202f]/g, ' ').replace(/\n+/g, ' | ');
      },
      sheet: () => app.text('#sheet'),
      visibleSection: () =>
        page.evaluate(() =>
          [...document.querySelectorAll('main section')].filter(s => !s.hidden).map(s => s.id)
        ),
      entries: () => page.evaluate(ls => JSON.parse(localStorage.getItem(ls) || '[]'), LS),
      async entry(id) {
        return (await app.entries()).find(e => e.id === id);
      },
      /** Standard-Einrichtung: Arbeitszeit 07:45–17:15, 30 min Pause, Mo–Fr (oder days), ein Bagger. */
      async basic(extra = {}, mach = { id: 'm1', kind: 'mach', name: 'Bagger', typ: 'Bagger', ts: 1 }) {
        await app.seed(
          ([extra, mach]) => {
            put(
              {
                id: 'zeit',
                kind: 'zcfg',
                wh: 39,
                days: [1, 2, 3, 4, 5],
                sb: '07:45',
                se: '17:15',
                ps: '12:30',
                sp: 30,
                setup: 1,
                auto: false,
                ts: 1,
                ...extra
              },
              true
            );
            if (mach) put(mach, true);
          },
          [extra, mach]
        );
      },
      /** Download abfangen, als Datei speichern, Pfad zurückgeben. */
      async download(action, name) {
        const [dl] = await Promise.all([page.waitForEvent('download'), action()]);
        const p = testInfo.outputPath(name || dl.suggestedFilename());
        await dl.saveAs(p);
        return { path: p, name: dl.suggestedFilename() };
      }
    };
    await use(app);
    base.expect(errors, 'JavaScript-Fehler im Browser').toEqual([]);
  }
});

/** Text aus einer PDF-Datei (braucht pdftotext aus poppler-utils). */
function pdfText(file) {
  return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
}
function pdfPages(file) {
  const m = fs.readFileSync(file, 'latin1').match(/\/Type\s*\/Pages[^>]*\/Count\s+(\d+)/);
  return m ? Number(m[1]) : 0;
}

module.exports = { test, expect: base.expect, pdfText, pdfPages, LS };
