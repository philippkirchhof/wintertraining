import type { BikeWorkout, CoreItem, GymTemplate, MeasurementDef, Phase, Settings, TemplateExercise } from '../types'
import { DEFAULT_ORDER } from '../logic/rotation'
import { buildRampTestWorkout } from '../logic/workouts'

export const DEFAULT_MEASUREMENTS: MeasurementDef[] = [
  { key: 'bauch', label: 'Bauchumfang (Nabelhöhe)' },
  { key: 'brust', label: 'Brust' },
  { key: 'taille', label: 'Taille' },
  { key: 'huefte', label: 'Hüfte' },
  { key: 'oberarmL', label: 'Oberarm links' },
  { key: 'oberarmR', label: 'Oberarm rechts' },
  { key: 'oberschenkelL', label: 'Oberschenkel links' },
  { key: 'oberschenkelR', label: 'Oberschenkel rechts' },
  { key: 'wade', label: 'Wade' },
  { key: 'hals', label: 'Hals' },
]

export function seedSettings(now: number): Settings {
  return {
    id: 'app',
    rotationOrder: [...DEFAULT_ORDER],
    // Stand 03.12.2026: Zone 2 Grundlage 60 ist erledigt, heute Gym 3 (ohne Beine), danach Sweet Spot 2×15.
    rotationStart: { date: '2026-12-02', setAt: now, nextKey: 'gym3', queue: [], lastDoneKey: 'z2base' },
    // 3×8, 3×10, 3×12 sind erledigt → nächster Sweet Spot 2×15
    sweetSpotInitialCompleted: 3,
    heightCm: 198,
    measurementDefs: DEFAULT_MEASUREMENTS,
    yearGoals: { year: 2027, km: 6000, hours: 250 },
    restTimerSec: 90,
    seededAt: now,
  }
}

export const SEED_PHASES: Phase[] = [
  { name: 'Grundlage B', start: '2026-11-23', end: '2026-12-13', kind: 'base', includesTest: false },
  { name: 'Entlastung + Ramp-Test', start: '2026-12-14', end: '2026-12-20', kind: 'deload', includesTest: true },
  { name: 'Ferien', start: '2026-12-21', end: '2027-01-10', kind: 'holiday', includesTest: false },
  { name: 'Aufbau C', start: '2027-01-11', end: '2027-01-31', kind: 'build', includesTest: false },
  { name: 'Entlastung', start: '2027-02-01', end: '2027-02-07', kind: 'deload', includesTest: false },
  { name: 'Aufbau D', start: '2027-02-08', end: '2027-02-28', kind: 'build', includesTest: false },
  { name: 'Entlastung + Test', start: '2027-03-01', end: '2027-03-07', kind: 'deload', includesTest: true },
]

const z2LongBlocks = () => {
  const pattern = [
    { min: 15, p: 0.62 },
    { min: 10, p: 0.66 },
    { min: 5, p: 0.7 },
  ]
  const blocks = []
  for (let r = 0; r < 3; r++) for (const s of pattern) blocks.push({ type: 'steady' as const, durationSec: s.min * 60, power: s.p })
  return blocks
}

export const SEED_WORKOUTS: BikeWorkout[] = [
  {
    key: 'z2base',
    name: 'Zone 2 Grundlage 60',
    description: '10 min Warm-up, 4 × (9 min 65 % @ 90 rpm + 1 min 65 % @ 105 rpm), 10 min Cool-down',
    builtin: true,
    blocks: [
      { type: 'warmup', durationSec: 600, power: 0.45, powerHigh: 0.65 },
      { type: 'intervals', durationSec: 2400, repeat: 4, onSec: 540, offSec: 60, onPower: 0.65, offPower: 0.65, cadence: 90, cadenceRest: 105 },
      { type: 'cooldown', durationSec: 600, power: 0.6, powerHigh: 0.45 },
    ],
  },
  {
    key: 'z2long',
    name: 'Zone 2 Lang 105',
    description: '10 min Warm-up, 90 min zwischen 62 und 70 % (15/10/5 min im Wechsel), 5 min Cool-down',
    builtin: true,
    blocks: [
      { type: 'warmup', durationSec: 600, power: 0.45, powerHigh: 0.65 },
      ...z2LongBlocks(),
      { type: 'cooldown', durationSec: 300, power: 0.6, powerHigh: 0.45 },
    ],
  },
  {
    key: 'deload45',
    name: 'Entlastung 45',
    description: '8 min Warm-up, locker 58–60 % mit 4 × 10 s bei 130 %, 5 min Cool-down',
    builtin: true,
    blocks: [
      { type: 'warmup', durationSec: 480, power: 0.45, powerHigh: 0.58 },
      { type: 'steady', durationSec: 360, power: 0.58 },
      { type: 'intervals', durationSec: 1200, repeat: 4, onSec: 10, offSec: 290, onPower: 1.3, offPower: 0.58 },
      { type: 'steady', durationSec: 360, power: 0.6 },
      { type: 'cooldown', durationSec: 300, power: 0.55, powerHigh: 0.45 },
    ],
  },
  buildRampTestWorkout(),
]

const ex = (
  id: string,
  name: string,
  sets: number,
  repMin: number,
  repMax: number,
  muscles: TemplateExercise['muscles'],
  alternatives: string[],
  extra: Partial<TemplateExercise> = {},
): TemplateExercise => ({ id, name, sets, repMin, repMax, muscles, alternatives, ...extra })

const core = (id: string, name: string, mode: CoreItem['mode'], target: number, sets = 2): CoreItem => ({ id, name, mode, target, sets })

export const SEED_TEMPLATES: GymTemplate[] = [
  {
    key: 'gym1',
    name: 'Gym 1 – Ganzkörper A',
    coreName: 'Core A',
    exercises: [
      ex('g1-beinpresse', 'Beinpresse', 3, 6, 8, ['beine', 'po'], ['Kniebeuge', 'Hackenschmidt-Kniebeuge']),
      ex('g1-rdl', 'Rumänisches Kreuzheben', 3, 8, 10, ['beinbeuger', 'po', 'ruecken'], ['Kurzhantel-RDL', 'Good Mornings']),
      ex('g1-bank', 'Bankdrücken', 3, 6, 8, ['brust', 'trizeps', 'schultern'], ['Kurzhantel-Bankdrücken', 'Brustpresse Maschine']),
      ex('g1-rudern', 'Rudern mit Brustauflage (weiter Griff)', 3, 8, 10, ['ruecken', 'bizeps'], ['Kabelrudern weit', 'Rudermaschine']),
      ex('g1-waden', 'Wadenheben', 2, 12, 15, ['waden'], ['Wadenheben sitzend', 'Wadenheben an der Beinpresse']),
      ex('g1-shrugs', 'Kurzhantel-Shrugs', 2, 12, 15, ['nacken'], ['Langhantel-Shrugs'], { optional: true }),
    ],
    core: [
      core('ca-deadbug', 'Dead Bug', 'reps', 10),
      core('ca-seit', 'Seitstütz (je Seite)', 'time', 30),
      core('ca-pallof', 'Pallof Press (je Seite)', 'reps', 10),
    ],
  },
  {
    key: 'gym2',
    name: 'Gym 2 – Ganzkörper B',
    coreName: 'Core B',
    exercises: [
      ex('g2-bss', 'Bulgarian Split Squat', 3, 8, 8, ['beine', 'po'], ['Ausfallschritte', 'Step-ups'], { perSide: true }),
      ex('g2-hipthrust', 'Hip Thrust', 3, 8, 10, ['po', 'beinbeuger'], ['Glute Bridge', 'Hip-Thrust-Maschine']),
      ex('g2-beinbeuger', 'Beinbeuger', 2, 10, 12, ['beinbeuger'], ['Beinbeuger sitzend', 'Nordic Curls']),
      ex('g2-schulter', 'Schulterdrücken KH', 3, 8, 10, ['schultern', 'trizeps'], ['Schulterpresse Maschine', 'Arnold Press']),
      ex('g2-latzug', 'Latzug breit', 3, 8, 10, ['ruecken', 'bizeps'], ['Klimmzüge (assistiert)', 'Latzug neutral']),
      ex('g2-waden', 'Wadenheben', 2, 12, 15, ['waden'], ['Wadenheben sitzend', 'Wadenheben an der Beinpresse']),
    ],
    core: [
      core('cb-plank', 'Unterarmstütz', 'time', 45),
      core('cb-birddog', 'Bird Dog (je Seite)', 'reps', 10),
      core('cb-carry', 'Suitcase Carry (je Seite)', 'time', 40),
    ],
  },
  {
    key: 'gym3',
    name: 'Gym 3 – Oberkörper',
    coreName: 'Core-Schwerpunkt (20 min)',
    exercises: [
      ex('g3-schraeg', 'Schrägbankdrücken KH', 3, 8, 10, ['brust', 'schultern', 'trizeps'], ['Schrägbankdrücken LH', 'Brustpresse schräg']),
      ex('g3-kabelrudern', 'Kabelrudern weit', 3, 10, 12, ['ruecken', 'bizeps'], ['Rudern mit Brustauflage', 'Einarmiges KH-Rudern']),
      ex('g3-latzug', 'Latzug eng/Untergriff', 3, 10, 12, ['ruecken', 'bizeps'], ['Klimmzüge Untergriff (assistiert)', 'Latzug neutral']),
      ex('g3-seitheben', 'Seitheben', 2, 12, 15, ['schultern'], ['Seitheben am Kabel', 'Seitheben Maschine']),
      ex('g3-facepulls', 'Face Pulls', 2, 15, 15, ['schultern', 'ruecken'], ['Reverse Flys', 'Band Pull-Aparts']),
      ex('g3-curls', 'Curls', 2, 10, 12, ['bizeps'], ['Hammercurls', 'Kabelcurls'], { superset: 'A' }),
      ex('g3-trizeps', 'Trizepsdrücken', 2, 10, 12, ['trizeps'], ['French Press', 'Dips (assistiert)'], { superset: 'A' }),
    ],
    core: [
      core('cs-rollout', 'Rollout', 'reps', 10, 3),
      core('cs-seithueft', 'Seitstütz mit Hüftheben (je Seite)', 'reps', 10, 2),
      core('cs-pallof', 'Pallof Press (je Seite)', 'reps', 12, 2),
      core('cs-rueckenstr', 'Rückenstrecker', 'reps', 15, 2),
      core('cs-hollow', 'Hollow Hold', 'time', 30, 3),
    ],
  },
]
