# Product

<!-- impeccable:product-schema 1 -->

<!-- Inferred from Philipp's written specification (project thread, 2026-12-03) and follow-up messages; not yet confirmed in an interview. -->

## Platform

web

## Users

One person: Philipp, an amateur cyclist (FTP 218 W, 198 cm, ~98 kg) training through the winter. He rides indoors on Zwift/MyWhoosh and lifts in a gym. He uses the app mostly on his iPhone as a home-screen app — before a session to see what is next, in the gym between sets with sweaty hands, right after a ride to log numbers — and on his MacBook to look back at progress.

## Product Purpose

Plan and track a winter training block built on a fixed 6-unit rotation (Gym 1 → Zone 2 long → Gym 2 → Zone 2 60 → Gym 3 → Sweet Spot) instead of fixed weekdays. The next unit always follows from the last one done. Success: he always knows what is next, logging takes seconds, and he can see that the winter is working (FTP, Zone-2 watts, strength, body measurements).

## Positioning

A personal coach-notebook for exactly one training logic: the rotation, the Sweet-Spot ladder (3×8 → … → 3×15), deload weeks inside phases, and the rule that no leg day may precede a Sweet Spot. Generic fitness apps cannot express this rotation.

## Operating Context

- Phases: Grundlage B, Entlastung + Ramp-Test, Ferien, Aufbau C/D, Entlastung + Test (Nov 2026 – Mar 2027).
- Bike data comes from Zwift/MyWhoosh screens (duration, distance, avg watts, HR, kcal, elevation); workouts export as .zwo.
- Gym sessions follow templates Gym 1/2/3 with a core block; previous weights shown as reference.
- iOS kills the PWA in the background; running units are saved as drafts.

## Capabilities and Constraints

- React + TypeScript + Vite PWA, Tailwind, Dexie (IndexedDB), Recharts; offline, no backend, no login. Deployed on GitHub Pages.
- German UI. Units: kg, cm, W, km, bpm.
- Light and dark mode follow the system. Large touch targets.
- Data lives per device; JSON backup/CSV export.

## Brand Commitments

- Philipp rejected a first visual pass as "lowbudget"; asked for "super clean und modern, kein KI-Slop", with some immersive scroll moments and ring/pie charts where they make sense, and inspiration from apps with outstanding design.

## Evidence on Hand

Real seed data only (FTP entry, weight, phases, workouts, templates). No real training history beyond what he logs; do not invent records, PRs or streaks in the shipped app.

## Product Principles

1. What's next is answered in one glance.
2. Logging is faster than thinking about it, even mid-set.
3. Progress is shown as evidence, not decoration.
4. The rotation's rules (legs before Sweet Spot, deload weeks) are visible, never hidden in settings.

## Accessibility & Inclusion

Large touch targets for sweaty fingers, readable in a dim gym or bright daylight, reduced motion respected.
