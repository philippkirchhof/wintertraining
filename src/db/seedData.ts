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
    name: 'Limbs – Arme und Beine',
    coreName: 'Core kurz',
    exercises: [
      // Arme zuerst (Armfokus), als Supersatz
      ex('l-curls', 'Bizeps Curls', 3, 10, 12, ['bizeps'], ['Kabelcurls', 'Hammercurls', 'SZ-Curls'], { superset: 'A' }),
      ex('l-trizeps', 'Trizeps am Kabel', 3, 10, 12, ['trizeps'], ['Trizepsdrücken Seil', 'Überkopf-Trizeps am Kabel', 'French Press'], { superset: 'A' }),
      ex('l-hacken', 'Hackenschmidt', 3, 8, 10, ['beine', 'po'], ['Beinpresse', 'Kniebeuge']),
      ex('l-hipthrust', 'Hip Thrust', 3, 8, 10, ['po', 'beinbeuger'], ['Rumänisches Kreuzheben', 'Hip-Thrust-Maschine', 'Glute Bridge']),
      ex('l-beinbeuger', 'Beinbeuger', 3, 10, 12, ['beinbeuger'], ['Beinbeuger sitzend', 'Beinbeuger liegend', 'Nordic Curls']),
      ex('l-beinstrecker', 'Beinstrecker', 2, 12, 15, ['beine'], ['Sissy Squat', 'Beinstrecker einbeinig']),
      ex('l-waden', 'Wadenheben', 3, 12, 15, ['waden'], ['Wadenheben sitzend', 'Wadenheben an der Beinpresse']),
    ],
    core: [
      core('lc-deadbug', 'Dead Bug', 'reps', 10),
      core('lc-rueckenstr', 'Rückenstrecker', 'reps', 15),
    ],
  },
  {
    key: 'gym2',
    name: 'Ganzkörper',
    coreName: 'Core Stabilität',
    exercises: [
      ex('gk-bss', 'Bulgarian Split Squat', 3, 6, 8, ['beine', 'po'], ['Ausfallschritte', 'Step-ups'], { perSide: true }),
      ex('gk-rdl', 'Rumänisches Kreuzheben', 3, 6, 8, ['beinbeuger', 'po', 'ruecken'], ['Kurzhantel-RDL', 'Good Mornings']),
      ex('gk-bank', 'Bankdrücken', 3, 6, 8, ['brust', 'trizeps', 'schultern'], ['Kurzhantel-Bankdrücken', 'Brustpresse Maschine']),
      ex('gk-klimmzug', 'Klimmzüge (assistiert möglich)', 3, 6, 10, ['ruecken', 'bizeps'], ['Latzug breit', 'Latzug neutral']),
      ex('gk-schulter', 'Schulterdrücken KH', 3, 8, 10, ['schultern', 'trizeps'], ['Schulterpresse Maschine', 'Arnold Press']),
    ],
    core: [
      core('gc-carry', 'Suitcase Carry (je Seite)', 'time', 40),
      core('gc-birddog', 'Bird Dog (je Seite)', 'reps', 10),
      core('gc-plank', 'Unterarmstütz', 'time', 45),
    ],
  },
  {
    key: 'gym3',
    name: 'Torso – Oberkörper',
    coreName: 'Core-Schwerpunkt',
    exercises: [
      ex('t-brustschraeg', 'Brustpresse schräg', 3, 8, 10, ['brust', 'schultern', 'trizeps'], ['Schrägbankdrücken KH', 'Schrägbankdrücken LH']),
      ex('t-tbar', 'T-Bar Rudern', 3, 8, 10, ['ruecken', 'bizeps'], ['Rudern mit Brustauflage', 'Kabelrudern weit']),
      ex('t-latzug', 'Latzug', 3, 8, 10, ['ruecken', 'bizeps'], ['Latzug neutral', 'Klimmzüge (assistiert)']),
      ex('t-seitheben', 'Seitheben Maschine', 3, 12, 15, ['schultern'], ['Seitheben', 'Seitheben am Kabel']),
      ex('t-butterfly', 'Butterfly', 2, 12, 15, ['brust'], ['Kabelzug-Flys', 'KH-Flys'], { superset: 'A' }),
      ex('t-reverse', 'Butterfly reverse', 3, 12, 15, ['schultern', 'ruecken'], ['Face Pulls', 'Reverse Flys KH'], { superset: 'A' }),
    ],
    core: [
      core('tc-rollout', 'Rollout', 'reps', 10, 3),
      core('tc-pallof', 'Pallof Press (je Seite)', 'reps', 12, 2),
      core('tc-seithueft', 'Seitstütz mit Hüftheben (je Seite)', 'reps', 10, 2),
      core('tc-hollow', 'Hollow Hold', 'time', 30, 2),
    ],
  },
]
