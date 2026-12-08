# Schichtwerk

**Dein Arbeitstag. Erledigt.** Web-App (PWA) fürs Handy für Geräteführer: Abfahrtskontrolle,
Betriebsstunden, Tanken, Wartung, Schäden, Maschinenübergabe, Dienstplan, Zeitkonto mit Gleitzeit
und ein Monatsbericht für den Vorgesetzten.

- Läuft offline und lässt sich über „Zum Home-Bildschirm“ installieren.
- Mit Konto (Supabase, 2-Faktor-Pflicht) werden die Daten verschlüsselt übertragen und zwischen
  Geräten abgeglichen. Jeder sieht nur seine eigenen Daten.
- Ohne Konto bleiben alle Daten nur auf dem Handy (Sicherung als Datei möglich).

App: https://kreutzi92.github.io/Schichtwerk/

## Für Entwickler

```bash
npm ci && npx playwright install chromium
npm start        # http://localhost:8766/
npm test         # alle Tests
```

- Code: `src/` (Module, nummeriert) → `npm run build` → `app.js`. **`app.js` nie direkt ändern.**
- Tests: `tests/` (Playwright). Jede Änderung wird vor dem Veröffentlichen automatisch geprüft.
- Nach jeder Änderung: `npm run version:bump`, sonst laden die Handys die neue Version nicht.

Ausführlich: [docs/ENTWICKLER.md](docs/ENTWICKLER.md) · Herkunft der Tests: [docs/TESTS.md](docs/TESTS.md)
