---
version: 1
slug: "src-pages-todaypage-tsx"
primary_target: "src/pages/TodayPage.tsx"
related_targets: ["src/components/Layout.tsx","src/components/ui.tsx"]
---

# Heute (Startseite) und App-Shell

Mode: operate. Audience: Philipp, one rider, on his iPhone before a session, in the gym between sets, on the couch after a ride. Job: know what is next in one glance, act on it (log, skip, swap, rest), see the week at a glance. Constraints: German UI, light and dark follow the system, large touch targets, offline PWA, functions and data unchanged.

## Direction contract

THESIS: The winter rotation is a ski area. Gym units are lifts that carry you up, rides are runs coloured by difficulty. Refuses the category default of a grey dashboard with an accent colour and stat cards.

OWN-WORLD: Piste-map paper: cool snow white ground (night skiing navy in dark), piste-map navy ink, piste blue for Zone 2 60, piste red for Zone 2 long, piste black for Sweet Spot, lift-ticket yellow for gym. Barlow (signage grotesk) for text, Barlow Semi Condensed for numbers and titles. Hairline-ruled info rows instead of stat cards, piste markers as colour chips.

STORY: He opens the app, reads the next unit and its piste colour, sees where he stands on the circuit, taps "Erledigt eintragen". Further down: the week, the Sweet-Spot ladder, the year goal.

FIRST VIEWPORT: Collapsing large title "Heute" with the date; hero panel with the unit name at display size, its piste chip, the Pistenplan strip (three lifts and three runs, "Sie sind hier" marker), a ruled row Dauer / Ziel-Watt / FTP, primary action "Erledigt eintragen" full width, Überspringen / Tauschen / Pausetag below. Floating tab bar.

FORM: Ski-area piste map, candidate 4 of 7 on the ordered list; seed:fe6f7def8b0a7892. Signature move: the rotation drawn as a lift-and-run circuit with a you-are-here marker. Raise from the star atlas (declined): importance carried by line weight and dot size, not by more boxes.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
