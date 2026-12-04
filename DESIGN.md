# Design: Pistenplan

The winter rotation is drawn as a ski area. Gym units are **lifts** that carry you up, rides are **runs** coloured by difficulty. Everything else stays a quiet, standard app shell; the world shows up only through type, palette, density and one signature move.

## Colour

Defined once as CSS variables in `src/index.css` (`:root` and a `prefers-color-scheme: dark` override) and exposed to Tailwind via `@theme inline`.

| Token | Light (Schnee) | Dark (Nachtskilauf) | Job |
|---|---|---|---|
| `ground` | `#f2f6fa` | `#0a1627` | page background |
| `surface` | `#ffffff` | `#12233a` | cards, sheets, tab bar |
| `ink` | `#0e2a47` | `#eaf1f8` | text, primary action fill |
| `ink-soft` | `#4a6178` | `#9db0c4` | secondary text |
| `hairline` | `#dbe3ec` | white 9 % | dividers, input borders |
| `lift` | `#e8a800` | `#f5c518` | gym units (Gym 1/2/3) |
| `run-blue` | `#1e6bd6` | `#5c9cf2` | Zone 2 Grundlage 60, links, focus |
| `run-red` | `#d62d3b` | `#f0565f` | Zone 2 Lang |
| `run-black` | `#15191f` | `#eaf1f8` | Sweet Spot (drawn light at night) |

The Tailwind `slate` scale is overridden with navy-tinted greys, so every grey in the app carries the piste-map ink. Recharts series use the hex values in `CHART_COLORS` (SVG attributes cannot read CSS variables).

## Type

- **Barlow** 400–700 for UI text (signage grotesk, self-hosted via @fontsource).
- **Barlow Semi Condensed** 500–700 for titles and all numbers (`.font-display`, `h1–h3`), tabular figures.
- Large titles 2.5 rem, hero unit name ~3.1 rem, fact values 1.6 rem.

## Components

- **Card:** `rounded-[1.25rem] bg-surface shadow-card`, hairline ring only in dark mode. No nested cards.
- **Primary action** (`Button variant="success"`): ink fill, ground text, soft navy shadow.
- **PisteChip:** small coloured square + piste name + detail ("Lift ohne Beine", "Schwarze Piste hart").
- **Fact row:** three-column `dl` with hairline dividers instead of stat cards.
- **Rings:** `Ring`, `SegmentRing` (week 5 segments, Sweet-Spot ladder 8 segments), `Donut` (training mix).
- **Tab bar:** floating, frosted surface pill; active tab is an ink pill. Custom stroked SVG icons (`components/icons.tsx`), no emoji.

## Signature move

`PistePlan` (`components/rings.tsx`): the 6-unit rotation as an elevation profile, lifts straight with pylons, runs curved in piste colour, finished units faded, a "Sie sind hier" marker that breathes slowly.

## Motion

- Large titles collapse into the sticky bar on scroll (CSS scroll-driven animation, `@supports` + reduced-motion guarded).
- "Danach" timeline rows rise in on scroll; ring strokes ease to their value.
- Nothing animates under `prefers-reduced-motion: reduce`.
