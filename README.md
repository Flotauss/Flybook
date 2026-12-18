# Flybook – digitales Pilotenflugbuch (Web-App)

Reine HTML/CSS/JavaScript-App ohne Build-Schritt. Läuft in Safari auf dem iPhone und lässt sich über „Teilen → Zum Home-Bildschirm“ wie eine App installieren. Offline-fähig (Service Worker), Daten bleiben lokal im Gerät (IndexedDB).

## Dateien
| Datei | Inhalt |
|---|---|
| `index.html`, `app.css` | Grundgerüst, Design, Druck-Layout |
| `js/app.js` | Ansichten: Übersicht, Kalender, Flüge (Liste + EASA-Tabelle), Crew, Editor, Einstellungen, Druck |
| `js/logic.js` | Formatierung, Summen, Touren, Recency FCL.060 |
| `js/night.js`, `js/airports.js` | Nachtzeit (Sonne < −6°, entlang Großkreis) |
| `js/store.js` | Speicherung (IndexedDB, Einstellungen in localStorage) |
| `js/sample.js` | Beispieldaten mit erfundenen Namen |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline-Cache und Homescreen-Symbol |

## Datenformat Flug (für den Dienstplan-Import)
`{ id, source, flightNumber, dep, arr, off, on, to, ldg, type, reg, mp, me, picName, fn, ifr, night, nightManual, pf, toD, toN, ldD, ldN, crewCode, hotel, remarks, crew: [{ pk, rank, ar, name, sen, base }], planned }`
Zeiten in Millisekunden UTC, Dauern in Minuten. Diensttage: `{ id, source, date, code, loc }`.

## Annahmen
- Alle Zeiten UTC, auch die Kalendertage.
- Als Kapitän zählt die gesamte Blockzeit als PIC, auch bei verstärkter Crew (noch zu bestätigen).
- IFR = Blockzeit, Multi-Pilot, Muster A339 als Standard.
- Flüge aus dem Dienstplan sind „Plan“ und zählen erst nach Bestätigung.
- Codes: U = Urlaub, V = Teilzeit, ORT = Ortstag, OFF = frei.
