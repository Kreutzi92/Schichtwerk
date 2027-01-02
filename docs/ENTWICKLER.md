# Schichtwerk – Anleitung für Entwickler

Diese Anleitung erklärt in einfachen Worten, wie die App aufgebaut ist, wie man sie ändert,
testet und veröffentlicht. Vorwissen: etwas JavaScript und HTML.

## 1. In fünf Minuten startklar

```bash
npm ci                       # Werkzeuge installieren (Prettier, Playwright)
npx playwright install chromium   # einmalig: Test-Browser herunterladen
npm start                    # App lokal starten -> http://localhost:8766/
npm test                     # alle Tests laufen lassen
```

Für die PDF-Tests braucht man außerdem `pdftotext` (Linux: `sudo apt install poppler-utils`,
Mac: `brew install poppler`).

## 2. Wie die App aufgebaut ist

Schichtwerk ist eine **Web-App (PWA)** ohne Framework: reines HTML, CSS und JavaScript.
Sie läuft offline auf dem Handy und gleicht sich mit **Supabase** (Datenbank, Anmeldung) ab.

| Teil | Wo | Was |
|---|---|---|
| Oberfläche & Aussehen | `index.html` | Alle Seiten, Fenster und das komplette CSS |
| Logik | `src/*.js` → `app.js` | Der Code, aufgeteilt in Module (siehe unten) |
| Offline | `sw.js` | Service Worker: speichert die App im Handy |
| Server-Verbindung | `config.js` | Öffentliche Supabase-Adresse und Schlüssel (**nie** den Secret Key!) |
| Datenbank | `supabase/*.sql` | Tabellen, Rechte (Row Level Security), Monatsbericht-Sperre |
| Push | `supabase/functions/push` | Verschickt die Erinnerungen |
| Bibliotheken | `supabase.js`, `jspdf.umd.min.js`, `ocr/` | Supabase-Client, PDF, Texterkennung (fertig eingebunden, nicht ändern) |

### Die Module in `src/`

**Wichtigste Regel: Nie `app.js` direkt ändern.** Immer die Datei in `src/` ändern und dann
`npm run build` ausführen. `tools/build.js` setzt die Module in Nummern-Reihenfolge zu `app.js`
zusammen. Die App lädt nur diese eine Datei.

Alle Module stehen in einem gemeinsamen Block `{ … }`. Deshalb sieht jedes Modul alles, was in
den Modulen **davor** angelegt wurde. Funktionen (`function name() {}`) sind überall sichtbar.
Konstanten (`const`) gibt es erst, wenn ihr Modul gelaufen ist. Wer eine Konstante aus einem
späteren Modul beim **Start** braucht, löst einen Fehler aus. Genau das ist am 08.12.2026 mit
`cloudOn` passiert (siehe `cloudReady()` in `22-mitteilungen-todo.js`).

| Datei | Zeilen | Inhalt |
|---|---:|---|
| `src/00-vorab.js` | 16 | Läuft ganz am Anfang, noch vor allem anderen: zeigt sofort den Sperrbildschirm, wenn die Start-Sperre an ist (damit kurz nichts Privates aufblitzt). |
| `src/01-grundlagen.js` | 70 | Kleine Helfer, die überall gebraucht werden: $ (Element suchen), esc (HTML sicher machen), Datum/Uhrzeit (dstr, pdate, addD, monday, kw), Zahlen (num, f1), toast (kurze Meldung unten). |
| `src/02-pruefpunkte.js` | 29 | Feste Listen: tägliche Prüfpunkte (DAILY) und wöchentliche Reinigung (WEEKLY) wie auf dem Wochenbericht-Bogen, Standard-Wartungsaufgaben (DEFAULT_TASKS). |
| `src/03-speicher-geraete.js` | 118 | Datenspeicher: Alle Einträge liegen in der Map S (id -> Eintrag) und in localStorage. put() speichert, del() löscht – beide beachten gesperrte Monate (Monatsbericht). Außerdem: Geräteliste (machines), aktuelles Gerät (curM/setCur). |
| `src/04-geraetetypen-lkw.js` | 98 | Unterschiede je Gerätetyp: Zusatz-Prüfpunkte, LKW (km statt Betriebsstunden), Elektro-LKW (kWh), Feierabend-Check (ENDCHK), Geräte-Symbole, Tagesbericht-Eintrag (day/saveDay). |
| `src/05-betriebsstunden-wartung.js` | 162 | Betriebsstunden: aktueller Stand, Verlauf, Stunden pro Tag, Prognose. Tank-Auffälligkeiten (fuelAlert), Wartungsfälligkeit (taskState) und Wartungszeilen. |
| `src/06-tagesbericht-woche.js` | 220 | Tagesbericht (renderDay), Wochenansicht (renderWeek, weekText) und render(): zeichnet die ganze Oberfläche neu, nachdem sich etwas geändert hat. |
| `src/07-zeitkonto.js` | 318 | Zeitkonto-Rechnung: Einstellungen (zc), Feiertage NRW, Soll pro Tag (sollD), Ist (istMap), Gleitzeit-Saldo (saldo), Urlaub, angeordnete Mehrarbeit. Wichtig: Arbeitszeit = Gehen − Kommen − Pause. |
| `src/08-tage-bestaetigen-abwesenheit.js` | 130 | Tage bestätigen: Schichten, die die App ohne laufende App aus dem Dienstplan nachgetragen hat (unb = unbestätigt), müssen bestätigt werden. Außerdem Tag bearbeiten (dayEdit) und Abwesenheit eintragen (absForm – ganztägig Krank/Urlaub entfernt die automatische Schicht). |
| `src/09-zeitkonto-ansichten.js` | 216 | Ansichten zum Zeitkonto: Monatskonto (kontoView) und Einrichtung der Arbeitszeit (zeitSet). |
| `src/10-freier-tag.js` | 33 | Freier Tag pro Woche (Mo–Sa-Woche). |
| `src/11-dienstplan.js` | 168 | Dienstplan per Foto, Teil 1: Typen, Einsatzorte (EINS), Plan je Tag (planOn), Bild laden und Farben der Zellen auswerten (läuft nur auf dem Handy). |
| `src/12-dienstplan-texterkennung.js` | 657 | Dienstplan per Foto, Teil 2: Texterkennung (Tesseract) findet Datumszeile, deinen Namen und die Kürzel; Formular zum Einlesen, Prüfen und Übernehmen (rosterForm/rosterReview/rosterApply). |
| `src/13-navigation-menue.js` | 480 | Navigation: Menü (nav), Wischgesten, Hintergrund sperren bei offenen Fenstern, Ziehen zum Aktualisieren, Einmal-Umstellungen alter Daten (migSun, pushMig, maybeSetup). |
| `src/14-automatische-schicht.js` | 132 | Automatische Schicht (autoRun): startet/beendet die Schicht laut Dienstplan und trägt verpasste Tage nach (höchstens 14 Tage, dann als „unbestätigt“). |
| `src/15-gehalt.js` | 191 | Gehalt & Einstufung (nur Schätzung, TVöD-VKA E 6). Lässt sich in den Einstellungen ausblenden. |
| `src/16-startseite.js` | 305 | Startseite: Daten fürs Sperrbildschirm-Widget (wsumPut), Begrüßung mit Ring (renderGreet), Pausenfrage, Übersicht (renderDash). |
| `src/17-krankmeldung.js` | 100 | Krankmeldung (seit v96): Übersicht der Krankheitstage pro Jahr (krankView, Zeiträume über freie Tage zusammengefasst, Arbeits-/Kalendertage, AU ja/nein) und Formular (krankForm). Speichert normale Abwesenheiten `typ:'Krank'` mit `au` und `note` – privat, nie im Betrieb. |
| `src/17-uebersichten.js` | 472 | Reiter und Kacheln: Ansichten wechseln (showView), Kacheln (dtile), Geräte-Karten, Hilfe, große Schrift, Übersicht der Reiter (renderHub), Tanken, Abwesenheiten. |
| `src/18-menue-ansichten.js` | 237 | Unterseiten aus dem Menü: Schichten, Dienstplan-Wochen, Arbeitszeit, Eintritt, Gehalt, Geräte, Wartungsaufgaben. |
| `src/19-schaeden.js` | 256 | Schäden mit Fotos: Fotos werden im Handy verkleinert (IndexedDB) und hochgeladen, sobald online. Schaden erfassen, teilen. |
| `src/20-uebergabe.js` | 235 | Maschinenübergabe: Übergabe/Übernahme mit Tank, Betriebsstunden, Fotos; als Text teilen. |
| `src/21-anleitungen.js` | 221 | Arbeitsanleitungen/Betriebsanweisungen als Fotos (nur im eigenen Konto) und Schadensliste je Gerät. |
| `src/22-mitteilungen-todo.js` | 294 | Laufende Schicht (Uhr, Pause), freier Tag (offDay), Glocke/Mitteilungen und die Liste „Zu tun heute“ (renderTodo). |
| `src/23-monatsbericht.js` | 457 | Monatsbericht für den Vorgesetzten: Daten (mnData), PDF (monthPdf), Abschluss (mnView). Nach dem Abschluss ist der Monat gesperrt (Server: supabase/monthly.sql). |
| `src/24-bst-foto.js` | 203 | Betriebsstunden per Foto (Texterkennung auf dem Handy) und erste Klick-Verknüpfungen. |
| `src/25-tagesbericht-eingaben.js` | 67 | Eingaben im Tagesbericht und Blättern zwischen Tagen/Wochen. |
| `src/26-formulare.js` | 568 | Fenster (openSheet/closeSheet) und Formulare: Tanken, Schicht, Start, Wartung erledigt, Aufgaben, Geräte anlegen/bearbeiten. Am Ende: Umstellung alter Daten (migrate). |
| `src/27-pdf-wochenbericht.js` | 245 | Wochenbericht als PDF im Layout des Bogens; Datei teilen/speichern (offerFile); Zahl am App-Symbol (setBadge). |
| `src/28-export-sicherung.js` | 292 | Export als CSV und Sicherung (JSON) speichern/laden. |
| `src/29-klicks.js` | 234 | Zentrale Klick-Verteilung: data-…-Attribute an Knöpfen entscheiden, was passiert. Am Ende: erster Aufbau (migrate(); render();). |
| `src/30-app-sperre-pin.js` | 204 | App-Sperre mit PIN (nur ohne Konto; PBKDF2-Hash, nur auf dem Gerät). |
| `src/31-cloud-sync.js` | 127 | Konto & Cloud (Supabase): Warteschlange (outbox), hochladen (flush), herunterladen (pull), Monats-Sperren laden (locksPull), Abgleich (sync). |
| `src/32-anmeldung.js` | 223 | Anmeldung, Registrierung, 2-Faktor (Code-App), Passwort-Prüfung (pwned). |
| `src/33-passkey.js` | 309 | Face ID / Passkey als Anmeldung (zählt erst nach Bestätigung mit Code). |
| `src/34-start-sperre.js` | 439 | Start-Sperre: bei jedem Start Face ID/Fingerabdruck oder Passwort. |
| `src/35-konto.js` | 152 | Konto-Bereich in der App (Einstellungen, Admin-Freigaben inkl. Name/Personal-Nr.). |
| `src/36-push.js` | 209 | Push-Mitteilungen vor Beginn, Pause und Feierabend. |
| `src/37-start.js` | 69 | Start der App: Anmeldung prüfen, Daten laden, automatische Schicht. |
| `src/38-offline.js` | 46 | Offline-Betrieb: Service Worker registrieren, Versionsanzeige. |
| `src/99-nachlauf.js` | 18 | Kleine Formular-Helfer, die außerhalb des Blocks laufen. |

### Wie Daten gespeichert werden

- Alle Einträge liegen in der Map `S` (Schlüssel = `id`) und zusätzlich in `localStorage`
  (`bagger-logbuch-v1`).
- Jeder Eintrag hat ein `kind`, zum Beispiel `shift` (Schicht), `abs` (Abwesenheit), `mach` (Gerät),
  `fuel` (Tanken), `bst` (Betriebsstunden), `dmg` (Schaden), `plan` (Dienstplan-Tag) oder `zcfg`
  (Arbeitszeit-Einstellungen).
- **Speichern nur mit `put(eintrag)`, löschen nur mit `del(id)`.** Beide beachten gesperrte Monate
  und merken die Änderung für den Abgleich mit dem Server vor (`outbox` in `31-cloud-sync.js`).
- Nach einer Änderung zeichnet `render()` die Oberfläche neu.

### Wichtige Fachregeln (nicht „vereinfachen“!)

- **Arbeitszeit = Gehen − Kommen − Pause.** Die Pause liegt *innerhalb* von 07:45–17:15, das ergibt
  9:00 h an einem normalen Tag.
- **Automatische Schicht:** Die App trägt Schichten laut Dienstplan selbst ein (`auto: true`).
  War die App an einem Tag zu, gilt die nachgetragene Schicht als **unbestätigt** (`unb: true`) und
  muss bestätigt werden. Ganztägig Krank oder Urlaub löscht die automatische Schicht.
- **Monatsbericht:** Nach dem Abschluss ist der Monat gesperrt, in der App (`put`/`del`) und auf dem
  Server (Trigger in `supabase/monthly.sql`). Der Name kommt vom Admin, nicht vom Nutzer.

## 3. Eine Änderung machen – Schritt für Schritt

1. Neuen Branch anlegen: `git switch -c meine-aenderung`
2. Datei in `src/` ändern (oder `index.html` für Aussehen und Texte).
3. `npm run build` baut `app.js` neu.
4. `npm run format` formatiert den Code einheitlich.
5. `npm start` öffnen und im Browser ausprobieren (Entwicklertools → Handy-Ansicht).
6. `npm test` muss grün sein. Für neue Funktionen einen Test in `tests/` dazuschreiben.
7. `npm run version:bump` zählt die Version hoch. **Ohne das laden die Handys die neue Version nicht!**
8. `npm run check` macht die Schlussprüfung (Build aktuell, Version einheitlich, Formatierung, Syntax).
9. Commit, Push und Pull Request auf `main`.

## 4. Tests

- Die Tests stehen in `tests/*.spec.js`, je eine Datei pro Bereich. Sie laufen mit **Playwright**
  in einem echten Chromium-Browser, eingestellt wie ein iPhone 13 (deutsch, Zeitzone Berlin).
- Jeder Test stellt die Uhr auf ein festes Datum. Dadurch hängen die Ergebnisse nicht vom
  heutigen Tag ab.
- Supabase ist in allen Tests gesperrt. Die Tests laufen komplett offline und berühren nie echte Daten.
- Nach jedem Test wird automatisch geprüft, dass im Browser **kein JavaScript-Fehler** aufgetreten ist.
- Hilfsfunktionen stehen in `tests/helpers.js` (`app.open`, `app.basic`, `app.seed`, `app.text`, …).

```bash
npm test                                  # alle
npx playwright test tests/zeitkonto.spec.js   # nur eine Datei
npx playwright test -g "Gleitzeit"        # nur Tests mit diesem Namen
npm run test:ui                           # mit Oberfläche zum Zuschauen
```

## 5. Veröffentlichen

Die Seite liegt auf GitHub Pages: https://kreutzi92.github.io/Schichtwerk/

Bei jedem Push prüft GitHub Actions alles (`.github/workflows/pruefen-und-veroeffentlichen.yml`):
**erst Build-Check und alle Tests, dann, und nur wenn alles grün ist und es `main` ist,
die Veröffentlichung.** Schlägt etwas fehl, bleibt die alte Version online. Den Testbericht findet
man dann unter Actions → Lauf → „testbericht“.

Einmalige Einstellung dafür: GitHub → Settings → Pages → Source: **GitHub Actions**.

## 6. Datenbank (Supabase)

- `supabase/schema.sql`: Tabellen und Rechte. Jeder sieht nur seine eigenen Daten, und nur mit 2-Faktor.
- `supabase/monthly.sql`: Monatsbericht (Name/Personal-Nr. vom Admin, Abschluss, Sperre).
- `supabase/admin.sql`: Admin festlegen (einmalig, nur auf dem Server – bewusst nicht in der App).
- `supabase/invite.sql` + `supabase/functions/invite`: Kollegen per Mail einladen (nur Admin), Betrieb, Status-Liste
  für den Admin (`admin_users`). Zugang nur, solange die E-Mail in `signup_allow` steht: Entfernen = sofort gesperrt.
  Selbst-Registrierung gibt es in der App nicht mehr, nur noch per Einladung.
- `supabase/kollegen.sql`: Sperren/Entsperren (`signup_allow.blocked`). Endgültig löschen macht die Funktion `invite`
  mit `{ action: "delete", email }` (Fotos, Konto samt Einträgen und Monatsberichten, Freigabe).
- `supabase/betrieb.sql`: Betrieb & gemeinsame Geräte. `fleets`, `fleet_members` (E-Mail + Rolle admin/fahrer),
  `fleet_entries` (wie `entries`, aber pro Betrieb). Alles, was am Gerät hängt (`FK` in 03: day, bst, fuel, maint,
  dmg, hand, doc) und das Gerät selbst (`mach` mit `fl`) liegt dort; Schichten, Abwesenheit, Gehalt bleiben in `entries`.
  `put()` setzt `fl` automatisch, `flush()` verteilt nach `entries`/`fleet_entries`, `fleetPull()` holt pro Betrieb.
  Freigeben (`shareMachine`) verschiebt ein Gerät samt Historie; die private Kopie wird über den Outbox-Schlüssel
  `~p~<id>` gelöscht. Tagesbögen zweier Fahrer werden beim Abgleich zusammengeführt (`mergeDay`: Haken ODER, Namen).
  Offen: Schadensfotos liegen im Speicher des Fotografen und sind für andere noch nicht sichtbar.
- `supabase/hauptadmin.sql` (nach betrieb.sql): Der App-Admin (`am_admin`) gilt in jedem Betrieb als Admin
  (`fleet_role` = 'admin', `my_fleets` liefert alle Betriebe, Rolle 'haupt' ohne Mitgliedschaft), dazu `fleet_rename`
  und `fleet_delete` (nur leere Betriebe).
- `supabase/bericht.sql` + `supabase/functions/report`: Wochen-/Monatsbericht per Mail (PDF-Anhang) an die eigene
  Vorgesetzte / den eigenen Vorgesetzten. Empfänger steht in `report_boss` (nur der Nutzer selbst sieht/ändert ihn),
  die Funktion liest ihn von dort – nie aus dem Request. Protokoll in `report_sends`, max. 15 Mails je Person und Tag.
  Versand über die Brevo-API; Secrets in Supabase (Edge Functions → Secrets): `BREVO_API_KEY`, `REPORT_FROM`.
  „Verify JWT“ aus (wie bei `invite`), die Funktion prüft den Nutzer selbst über `my_profile`.
- `supabase/email/einladung.html`: Vorlage für Authentication → Emails → „Invite user“ (helle Farben, damit
  Gmail im Dunkelmodus sauber umfärbt; keine Hintergrundbilder/Verläufe außer am Knopf).
- `supabase/cron.sql` + `supabase/functions/push`: Push-Erinnerungen.
- SQL wird im Supabase-Dashboard ausgeführt: SQL Editor → einfügen → Run.
- **Geheimnisse** (Secret Key, Service-Role-Key, Passwörter) gehören **nie** ins Repository.
  Das Repository ist öffentlich.

## 7. Bekannte offene Punkte

- `index.html` enthält das gesamte CSS (rund 450 Regeln). Ein nächster Schritt wäre, es in
  eine eigene Datei auszulagern.
- Anmeldung, 2-Faktor und Push lassen sich ohne Testserver nicht automatisch testen. Dafür
  bräuchte es ein eigenes Supabase-Testprojekt.

## Anmelde-Look (seit v97)

Nur CSS in `index.html` (Block „Anmeldung: Glas-Look“): Hintergrund mit Lichtbahnen als SVG-data-URI (`#auth`, `#slk`, `#lock` über `::before`, langsam bewegt), Glaskarte `.au form` mit abgeschnittener Ecke oben links (`--cut`) und umgeklappter Ecke unten rechts (`--fold`, `::after`), Glanz-Streifen und Einblenden bei jedem Wechsel (Anmelden ↔ Registrieren usw.). Logik in `src/32-anmeldung.js` unverändert. Bei „weniger Bewegung“ sind die Animationen aus.

## Glas-Look für die ganze App (seit v98)

Block „Glas-Look für die ganze App“ am Ende des CSS in `index.html`. Im dunklen Modus (folgt dem iPhone): Grafit statt Waldgrün, die Lichtbahnen vom Login als fester Hintergrund (`body::before`), Karten mit Glaskante (`::before` mit Maske, hell oben links, orange unten rechts). In beiden Modi: Buttons und aktiver Reiter mit orangem Verlauf, leuchtender Fokus bei Eingaben, Startkarte mit abgeschnittener und umgeklappter Ecke. Das Scriptable-Widget ist ebenfalls auf Grafit umgestellt.

## Icon und Farben überall (seit v99)

App-Icons (`icon-192/512`, `icon-maskable-512`, `apple-touch-icon`) neu in Grafit mit orangem Bagger und Lichtbahn – der Bagger ist exakt die alte Form. Manifest-Farben `#07080a`. Monatsbericht-PDF: Kopf- und Balkenfarbe Grafit statt Grün. Mail-Vorlagen (`supabase/email/*.html`) und die Bericht-Mail (`functions/report`) ohne Grüntöne; sie werden erst nach dem Einfügen in Supabase bzw. dem Neu-Deployen der Funktion wirksam.

## Wisch-Animation zwischen den Reitern (seit v100)

`src/13-navigation-menue.js`: Beim seitlichen Wischen folgt der Inhalt (und auf Start die Startkarte `#greet`) dem Finger, die orange Reiter-Markierung (`nav.tabs::before`, `--ti` + `--tp`) wandert mit. Zu kurz → federt zurück; am Rand nur gedämpftes Ziehen. Nach dem Loslassen fliegt die Seite raus, `showView` blendet die neue ein, die Karten kommen nacheinander (`vinc`), die Lichtbahnen im Hintergrund verschieben sich leicht (`--bgx`). „Weniger Bewegung“ am iPhone schaltet alles ab. Test: `tests/wischen.spec.js`.

## Samstag: eigenes Arbeitsende (seit v102)

Einstellung `sse` in der Arbeitszeit (Standard 15:15). `seD(c, d)` liefert das Arbeitsende für einen Tag, `cD(c, d)` die Einstellungen mit diesem Ende. Genutzt von: automatischer Schicht (`src/14`), Startseite (`src/16`), Tagesdienst in der Prognose (`dayNet`), „Schicht eintragen“ und „Regelzeit“ im Schichtformular, Widget (`sse` im Widget-Datensatz). Push: `pushSa()` teilt den Feierabend-Push in „end“ (Mo–Fr) und das unsichtbare „end-sa“ (Sa, 5 min vor `sse`); bestehende Einstellungen werden einmalig umgestellt (Push-Version 5). Außerdem zeigt die Startseite samstags nicht mehr „Heute frei“, wenn der Samstag ein Arbeitstag ist (Soll ist samstags 0). Test: `tests/samstag.spec.js`.
