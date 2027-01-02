# Herkunft der Tests

Bis Dezember 2026 wurde die App mit rund 120 einzelnen Prüfskripten getestet. Diese lagen nur
im Arbeitsordner und gaben ihre Ergebnisse nur auf dem Bildschirm aus. Am 08.12.2026 wurden alle
Skripte gesichtet und in die Testsammlung unter `tests/` übernommen. Statt Ausgaben zum Anschauen
gibt es dort jetzt **echte Prüfungen** (`expect`) und **feste Uhrzeiten**, damit die Ergebnisse
nicht vom heutigen Datum abhängen.

## Übernommen

| Alte Skripte | Jetzt in | Was geprüft wird |
|---|---|---|
| net, soll, gleit, ang, t42 | `zeitkonto.spec.js` | 9:00 h pro Tag (Pause innerhalb), Soll/Ist, Gleitzeit, Grenzen, angeordnete Mehrarbeit, Kontostart |
| mva, rl, br, wa, t45 | `dienstplan.spec.js` | Einsatzorte MVA/RL/BR/WA, Vorschau 7 Tage, Farben beim Einlesen |
| lkw, lkwe, elkw, prog, hand, t53, bocr, aw | `geraete.spec.js` | LKW (km), E-LKW (kWh), Prognose, Verbrauch, Wartung, Übergabe, Schäden mit Fotos, Betriebsstunden per Foto, Arbeitsanweisungen |
| lock, (Monatsbericht-PDF) | `monatsbericht.spec.js` | Sperre nach Abschluss, PDF-Inhalt, Kennzeichnungen, Vorschau |
| unb, t48, hipd | `automatische-schicht.spec.js` | Nachgeholte Tage „unbestätigt“, Bestätigen, Krank löscht Auto-Schicht, freier Tag, Schicht von Hand starten |
| survey, vis, menu, t41, t43, t44, t46, t47, t52, t54, t55, priv, easy, zt, col | `bedienung.spec.js` | Rundgang, Menü, Fenster, Mitteilungen, Ziehen zum Aktualisieren, Gehalt ausblenden, Hilfe, große Schrift |
| sec, slk, slk2, csp, csp2, push, wg, t21 | `sicherheit.spec.js` | App-Start mit Daten (Regression vom 08.12.), Abmeldung nach 7 Tagen, Sicherung/Wiederherstellung, Start-Sperre mit Biometrie, CSP, Push-Zeiten, Widget |

Neu seit v86: `kollegen.spec.js` – Admin-Liste (Name, Betrieb, Status), Einladen, Sperren mit Rückfrage,
Betrieb ändern, Einladungsseite. Der Server wird dort durch ein nachgebautes `sb` ersetzt.

Neu seit v91: `bericht.spec.js` – Bericht an Vorgesetzte/n senden (Woche und abgeschlossener Monat),
erst Empfänger eintragen, Hinweis „schon gesendet“, Zeile in den Einstellungen. Empfänger steht nie im Request.

## Nicht übernommen, mit Grund

| Alte Skripte | Grund |
|---|---|
| t, t2–t19, t22–t26, t34, t39, t40 | Stammen aus den ersten Versionen (vor Anmeldebildschirm und neuer Navigation). Ihre Inhalte sind durch die neuen Tests abgedeckt. |
| t27, t28, t29, t30, t31, t32, t33 | Melden sich am **echten** Server an (Live-Konto, Passkey-Domain). Das darf eine automatische Prüfung nicht. Dafür bräuchte es ein eigenes Supabase-Testprojekt. |
| t35, t36, t37, t38, t49, t50, t51 | Benutzen **echte Fotos** (Dienstplan mit Namen von Kollegen, private Bilder). Die dürfen nicht ins öffentliche Repository. |
| bocr2 | Versuchsreihe zur Bildaufbereitung für die Texterkennung, kein Test. |
| t20, icon, icon2, hip | Erzeugen App-Symbole und Bildschirmfotos, keine Tests. |
| a, c, cloud, dmg, hub, ov, ocr, roster | Keine Tests, sondern alte Code-Ausschnitte. |

## Noch nicht automatisch getestet

- Dienstplan per Foto einlesen (komplett): Dafür fehlt ein **erfundenes** Dienstplan-Foto ohne echte Namen.
- Anmeldung, 2-Faktor, Abgleich mit dem Server, Push-Versand und Monatsabschluss auf dem Server:
  Dafür bräuchte es ein Supabase-Testprojekt.

Neu seit v102: `samstag.spec.js` – automatische Schicht Fr bis 17:15, Sa bis 15:15; Startseite zeigt Samstag nicht als frei; Einstellung sichtbar; Push samstags eigene Mitteilung.

Neu seit v100: `wischen.spec.js` – echtes Wischen per Touch: Inhalt und Reiter folgen dem Finger, Wechsel Start → Geräte → Zeit und zurück, zu kurzes Wischen federt zurück.

Neu seit v96: `krank.spec.js` – Krankmeldung eintragen (über Wochenende = eine Meldung), ändern (kürzer löscht überzählige Tage), AU im Tagesfenster, entfernen; erreichbar aus Urlaub & Abwesenheit, Jahr wechseln.

Neu seit v94: `betrieb.spec.js` – Gerät freigeben (Gerät + Tagesbögen in den Betrieb, Schicht bleibt privat),
zwei Fahrer am selben Tag (Zusammenführen), Entfernen aus dem Betrieb, Einstellungen für Admin.
