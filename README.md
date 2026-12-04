# Wintertraining

Persönliche Trainings-App für den Winter: Rad + Gym + Körperdaten. Mobile-first Web-App (PWA), läuft komplett im Browser, ohne Backend und ohne Login. Alle Daten liegen lokal in IndexedDB.

## Funktionen

- **6er-Rotation statt fester Wochentage:** Gym 1 → Z2 Lang → Gym 2 → Z2 60 → Gym 3 → Sweet Spot. Die nächste Einheit ergibt sich immer aus der zuletzt erledigten. Überspringen, Tauschen (mit Warnung „Beine vor Sweet Spot"), Pausetag, Rückgängig.
- **Sweet-Spot-Progression** über 8 Stufen (3×8 → … → 3×15), automatisch weiter, Stufe wiederholen möglich.
- **Phasen & Entlastungswochen:** In einer Entlastungswoche zeigt „Heute" statt der Rotation 2× Entlastung 45 + Gym mit „nur 2 Sätze" (+ Ramp-Test, falls geplant).
- **Eintragen:** Rad (inkl. „in 2 Teilen gefahren", Foto) und Gym (Vorlage, „letztes Mal"-Werte, Sätze, RIR, Alternativübungen, Core-Checkliste, Satzpausen-Timer).
- **Verlauf** als Liste und Kalender, **Fortschritt** (FTP, Z2-Watt, Wochenstunden, Effizienz, e1RM, Volumen, Bestleistungen, Muskelgruppen-Bilanz), **Körper** (Gewicht mit 7-Tage-Ø, Maße, Start vs. heute, Fortschrittsfotos), **FTP & Zonen** (W und W/kg, Ramp-/20-min-Rechner).
- **Workouts & Vorlagen:** Rad-Workouts mit Blöcken, Export/Import als `.zwo` (Zwift/MyWhoosh), Gym-Vorlagen editierbar.
- **Extras:** Verpflegungshinweis bei Fahrten > 75 min, Streak (Wochen mit ≥ 5 Einheiten), Erholungs-Check vor harten Einheiten, Timer (Satzpause, Core-Halten), Jahresziel.
- **Backup:** JSON-Export/-Import aller Daten inkl. Fotos, CSV-Export pro Bereich.

## Starten (am Mac)

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.

```bash
npm install
```

```bash
npm run dev
```

Dann <http://localhost:5173> öffnen.

Weitere Befehle:

| Befehl            | Zweck                                                       |
| ----------------- | ----------------------------------------------------------- |
| `npm test`        | Unit-Tests (Vitest): Rotation, Sweet Spot, Phasen, Backup … |
| `npm run build`   | Produktions-Build nach `dist/` (inkl. Service Worker)       |
| `npm run preview` | Build lokal ansehen                                         |
| `npm run format`  | Code formatieren (Prettier)                                 |

### Kurz am iPhone im WLAN testen

```bash
npm run dev -- --host
```

Vite zeigt eine „Network"-Adresse (z. B. `http://192.168.178.20:5173`), die du in Safari am iPhone öffnest. Das ist nur zum Ausprobieren: Ohne HTTPS gibt es keinen Offline-Modus, und die Daten liegen dann an dieser Adresse.

## Aufs iPhone bringen (kostenlos)

Damit die App offline läuft und auf den Homescreen kann, braucht sie eine HTTPS-Adresse. Zwei kostenlose Wege:

### Variante A: GitHub Pages

1. Auf GitHub ein neues Repository anlegen (darf privat sein, wenn du GitHub Pro hast, sonst öffentlich; es enthält keine Trainingsdaten, die liegen nur auf deinem Gerät).
2. Projekt hochladen:
   ```bash
   git init
   git add .
   git commit -m "Wintertraining"
   git branch -M main
   git remote add origin https://github.com/philippkirchhof/wintertraining.git
   git push -u origin main
   ```
3. Im Repository: **Settings → Pages → Source: „GitHub Actions"** wählen.
4. Der mitgelieferte Workflow (`.github/workflows/deploy.yml`) testet, baut und veröffentlicht die App bei jedem Push. Nach 1–2 Minuten ist sie unter `https://philippkirchhof.github.io/wintertraining/` erreichbar.

### Variante B: Netlify

- **Ohne Git:** `npm run build` ausführen und den Ordner `dist` auf <https://app.netlify.com/drop> ziehen. Fertig.
- **Mit Git:** Repository in Netlify verbinden; `netlify.toml` ist schon da (Build `npm run build`, Ordner `dist`).

### Zum Homescreen hinzufügen

1. Die Adresse in **Safari** am iPhone öffnen.
2. **Teilen** (Quadrat mit Pfeil) → **„Zum Home-Bildschirm"** → Hinzufügen.
3. Ab jetzt die App immer über das Icon starten. Sie läuft im Vollbild und funktioniert offline.

## Wichtig: Wo liegen meine Daten?

- Die Daten liegen **nur im Browser des jeweiligen Geräts** (IndexedDB). iPhone und MacBook haben **getrennte Datenstände**, es gibt keine automatische Synchronisierung.
- Auf dem iPhone hat die Homescreen-App einen eigenen Speicher, getrennt von Safari. Also nach dem Hinzufügen nur noch die Homescreen-App benutzen.
- **Regelmäßig ein Backup machen:** Mehr → Einstellungen → „Backup exportieren". Am iPhone landet die Datei über „Sichern in Dateien" z. B. in iCloud Drive.
- Daten vom iPhone auf den Mac (oder umgekehrt) bringen: Backup exportieren und auf dem anderen Gerät „Backup importieren". Achtung: Der Import **ersetzt** alle Daten auf dem Zielgerät.
- „Daten zurücksetzen" in den Einstellungen löscht alles und spielt die Startdaten wieder ein.

### Laufende Einheiten gehen nicht verloren

iOS beendet Homescreen-Apps im Hintergrund gern (z. B. beim Sperren) und lädt sie beim Entsperren neu. Deshalb wird eine angefangene Einheit laufend als **Entwurf** gespeichert (Tabelle `drafts` in IndexedDB, zusätzlich synchron in localStorage): nach jeder Eingabe, beim Verlassen eines Feldes, bei Klicks und beim Wechsel in den Hintergrund. Beim nächsten Start landet die App wieder in der Eintragsmaske („Laufende Einheit fortgesetzt“), auf „Heute“ steht dann „Einheit läuft – fortsetzen“. „Einheit speichern“ macht aus dem Entwurf einen fertigen Eintrag, „Verwerfen“ löscht ihn (mit Rückfrage). Das gilt für Gym, Rad und Körper-Messungen.

## Projektstruktur

```
src/
  types.ts             Datenmodelle (TypeScript-Typen)
  db/                  Dexie-Schema, Seed-Daten, Backup/CSV, Schreib-Aktionen
  logic/               Reine Logik ohne UI (mit Tests):
    rotation.ts          6er-Rotation, Überspringen/Tauschen/Pausetag, Beine-Warnung
    sweetspot.ts         Sweet-Spot-Stufen und Progression
    phases.ts            Phasen, Entlastungswochen, Test-Hinweis
    workouts.ts          Dauer, Ziel-Watt, Generatoren, .zwo-Export/-Import
    gym.ts               Epley-1RM, Volumen, Bestleistungen, Muskelgruppen
    stats.ts             Wochenbilanz, Streak, Teilfahrten, Gewichts-Ø
    zones.ts             Trainingszonen
  hooks/data.ts        Live-Abfragen aus der Datenbank (dexie-react-hooks)
  components/          UI-Bausteine, Formulare, Diagramme, Timer
  pages/               Die Screens (Heute, Eintragen, Verlauf, …)
```

Startdaten (FTP 218 W, 98 kg, Phasenplan, Workouts, Gym-Vorlagen, Stand der Rotation) stehen in `src/db/seedData.ts` und werden beim allerersten Start angelegt.

### Startstand der Rotation

Stand 03.12.2026: Zone 2 Grundlage 60 ist erledigt, als Nächstes ist Gym 3 (ohne Beine) dran, danach Sweet Spot 2×15, dann weiter mit Gym 1. Ändern lässt sich das unter Einstellungen → Rotation → Startpunkt.

## Icons neu erzeugen

Quelle ist `public/icon.svg`:

```bash
npx pwa-assets-generator
```
