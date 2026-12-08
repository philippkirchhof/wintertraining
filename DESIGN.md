# Design: Tiefe

Dunkel, kantig, drei Ebenen. Jeder Screen hat genau eine riesige Überschrift oder Ziffer; Tiefe entsteht durch Licht, Glas und Schatten, nicht durch Dekoration. Entstanden im Dezember 2026 aus mehreren Vorschau-Runden mit Philipp (Referenz: dunkle Banking-App mit Petrol-Mint-Verlauf; Wunsch: Reduktion, „sharp und modern“, große Ziffern, Tiefe, Grafiken ohne Ablenkung).

## Ebenen

| Ebene | Was | Umsetzung |
|---|---|---|
| 0 Licht | Polarlicht oben in der Farbe des Einheitstyps | `<Aurora tone>` / `.aurora.tone-*` in `src/index.css`, statisch, Text liegt links auf abgedunkelter Zone |
| 1 Glas | Karten, Kartenstapel, Glasscheibe vor der Überschrift | `.glass`, `.glass-clear`, Karten `bg-surface shadow-card` |
| 2 Blatt | Werkzeuge und Werte, Modals, Tab-Leiste | `.sheet` (Griff oben), Modal als Portal, Tab-Leiste fest unten |

Schatten: `--e1`, `--e2`, `--e3` plus Lichtkante `--rim` (helle Oberkante, Licht kommt von oben). Eingaben sind eingelassen (`.well`), Tasten stehen hervor (`.key`, `.key-mint`).

## Farbe

Die App ist immer dunkel. Die Tailwind-Slate-Skala ist umgedreht (50 = dunkelste Fläche, 950 = hellste Schrift), die `dark:`-Variante ist abgeschaltet.

| Token | Wert | Job |
|---|---|---|
| `ground` | `#060909` | Hintergrund |
| `surface` / `surface-2` / `sheet` | `#131b1a` / `#1a2423` / `#0d1312` | Karten, Blatt |
| `ink` / `ink-soft` | `#f3f7f6` / `#b4c0bd` | Text (Kontrast ≥ 4,5 : 1) |
| `mint` | `#9be8cf` | einzige Aktionsfarbe |
| `gym` | `#b7a2ff` | Gym |
| `z2` | `#74b8ff` | Zone 2 |
| `long` | `#55dcc8` | Zone 2 Lang |
| `effort` | `#ff9a6b` | Sweet Spot |

Lichttöne: `tone-gym` (violett/türkis), `tone-easy` (blau), `tone-long` (türkis), `tone-hard` (glut), `tone-calm` (mint/eis). Einheitstypen tragen immer auch ein Kürzel (G1, L, G2, Z2, G3, SS), nie nur Farbe.

## Schrift

- **Geist** (variabel) für Text, 13 px Minimum, Tabs 11 px.
- **Archivo** (variabel, Breite 62–125 %) für Überschriften und Zahlen, schmal (66–72 %) und kräftig, tabellarische Ziffern.
- `.mega`: Größe aus der Zeichenzahl (`--chars`), damit „Gym 3“ und „Sweet Spot“ die Breite füllen.

## Signatur

- **Tiefeneffekt:** Die riesige Überschrift der nächsten Einheit liegt hinter einer Glasscheibe (`DepthTitle` in `TodayPage.tsx`), wie die Uhr hinter dem Motiv auf dem iPhone-Sperrbildschirm.
- **Rotationsband:** sechs Segmente mit Kürzeln, erledigte farbig, aktuelle weiß umrandet.
- **Kartenstapel:** die nächsten zwei Einheiten als gestapelte Glaskarten.
- **Pausenbalken:** füllt sich farbig (Türkis → Mint), Marken bei jeder Minute, kein Knopf (`RestBar` in `RestTimer.tsx`).

## Form

Radien klein: 4 px (Kürzel), 6 px (Badges), 10 px (Karten, Tasten), 18 px (Blatt oben). Keine Pillen. Tippflächen mindestens 44 px, im Gym 48–58 px.

## Bewegung

Licht steht still. Bewegung nur mit Bedeutung: Balken füllt sich, große Überschrift schrumpft beim Scrollen in die Kopfzeile (`collapse-*`). Alles aus bei `prefers-reduced-motion`.
