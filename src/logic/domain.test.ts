import { describe, expect, it } from 'vitest'
import type { Phase, Session } from '../types'
import { computeSweetSpot, stageLabel } from './sweetspot'
import { deloadPlan, dueTestPhase, phaseForDate, nextTestPhase } from './phases'
import { SEED_PHASES, SEED_WORKOUTS } from '../db/seedData'
import { buildSweetSpotWorkout, ftpFromRamp, targetWatts, workoutDurationMin, workoutToZwo, zwoToWorkout } from './workouts'
import { epley1RM, muscleFrequency, personalRecords, summarizeSets, lastPerformance } from './gym'
import { combineParts, trainingMix, weekStreak, weightWithAverage } from './stats'

let t = 1
const ss = (date: string, stage: number, completed: boolean): Session => ({
  date,
  createdAt: t++,
  kind: 'bike',
  context: 'rotation',
  slotKey: 'sweetspot',
  sweetSpot: { stage, completed },
})

describe('Sweet-Spot-Progression', () => {
  it('Startstand: 3 Stufen abgehakt → nächste 2×15', () => {
    const s = computeSweetSpot(3, [])
    expect(s.nextStage).toBe(3)
    expect(stageLabel(s.nextStage)).toBe('2×15')
  })

  it('geschaffte Stufe wird abgehakt, nächste automatisch', () => {
    expect(computeSweetSpot(3, [ss('2026-12-02', 3, true)]).nextStage).toBe(4)
    expect(stageLabel(4)).toBe('3×12 bei 90 %')
  })

  it('nicht geschaffte Stufe wird wiederholt', () => {
    expect(computeSweetSpot(3, [ss('2026-12-02', 3, false)]).nextStage).toBe(3)
  })

  it('Folge mehrerer Durchläufe', () => {
    const sessions = [ss('2026-12-02', 3, true), ss('2026-12-08', 4, false), ss('2026-12-14', 4, true)]
    expect(computeSweetSpot(3, sessions).nextStage).toBe(5)
  })

  it('manuelles Wiederholen per Override', () => {
    const sessions = [ss('2026-12-02', 3, true)]
    const s = computeSweetSpot(3, sessions, { completedCount: 3, date: '2026-12-03', setAt: t++ })
    expect(s.nextStage).toBe(3)
    // spätere Einheit zählt wieder normal weiter
    expect(computeSweetSpot(3, [...sessions, ss('2026-12-09', 3, true)], { completedCount: 3, date: '2026-12-03', setAt: 50 }).nextStage).toBe(4)
  })

  it('nach Stufe 8 ist die Progression abgeschlossen', () => {
    const s = computeSweetSpot(7, [ss('2026-12-02', 7, true)])
    expect(s.finished).toBe(true)
    expect(s.completedCount).toBe(8)
  })

  it('Workout-Dauer passt zur Stufe', () => {
    expect(workoutDurationMin(buildSweetSpotWorkout(0))).toBe(10 + 3 + 24 + 8 + 7)
    const w = buildSweetSpotWorkout(4)
    expect(targetWatts(w, 218)).toEqual({ min: 196, max: 196 })
  })
})

describe('Phasen und Entlastungswochen', () => {
  const phases = SEED_PHASES.map((p, i) => ({ ...p, id: i + 1 }))

  it('findet die aktuelle Phase', () => {
    expect(phaseForDate(phases, '2026-12-03')?.name).toBe('Grundlage B')
    expect(phaseForDate(phases, '2026-12-16')?.kind).toBe('deload')
    expect(phaseForDate(phases, '2027-01-01')?.name).toBe('Ferien')
    expect(phaseForDate(phases, '2027-06-01')).toBeUndefined()
  })

  it('kürzere Phase gewinnt bei Überschneidung', () => {
    const overlap: Phase[] = [
      { name: 'Block', start: '2027-01-01', end: '2027-03-31', kind: 'build', includesTest: false },
      { name: 'Entlastung', start: '2027-02-01', end: '2027-02-07', kind: 'deload', includesTest: false },
    ]
    expect(phaseForDate(overlap, '2027-02-03')?.name).toBe('Entlastung')
  })

  it('Entlastungswoche: 2× Entlastung 45 + Gym (2 Sätze) + Ramp-Test, wenn geplant', () => {
    const deload = phases[1]
    const plan = deloadPlan(deload, [], 'gym1')
    expect(plan.map((p) => p.type)).toEqual(['deload45', 'gym', 'ramp', 'deload45'])
    expect(plan.every((p) => !p.done)).toBe(true)
    expect(plan.some((p) => p.name.includes('Sweet'))).toBe(false)
  })

  it('Entlastungswoche ohne Test und Abhaken erledigter Einheiten', () => {
    const deload = phases[4]
    const sessions: Session[] = [
      { date: '2027-02-02', createdAt: 1, kind: 'bike', context: 'deload', bike: { workoutKey: 'deload45', workoutName: 'Entlastung 45', durationMin: 45 } },
      { date: '2027-02-03', createdAt: 2, kind: 'gym', context: 'deload' },
      // außerhalb der Phase → zählt nicht
      { date: '2027-01-30', createdAt: 3, kind: 'bike', context: 'deload', bike: { workoutKey: 'deload45', workoutName: 'Entlastung 45', durationMin: 45 } },
    ]
    const plan = deloadPlan(deload, sessions, 'gym2')
    expect(plan.map((p) => [p.type, p.done])).toEqual([
      ['deload45', true],
      ['gym', true],
      ['deload45', false],
    ])
  })

  it('Hinweis auf anstehenden Test', () => {
    expect(nextTestPhase(phases, '2026-12-03')?.start).toBe('2026-12-14')
    expect(nextTestPhase(phases, '2026-12-21')?.start).toBe('2027-03-01')
  })

  it('Ramp-Test-Kachel nur in der Testphase, bis der Test gefahren ist', () => {
    expect(dueTestPhase(phases, [], '2026-12-13')).toBeUndefined()
    expect(dueTestPhase(phases, [], '2026-12-14')?.start).toBe('2026-12-14')
    expect(dueTestPhase(phases, [], '2026-12-20')?.start).toBe('2026-12-14')
    const ramp: Session = {
      date: '2026-12-15',
      createdAt: 1,
      kind: 'bike',
      context: 'deload',
      bike: { workoutKey: 'ramp', workoutName: 'Ramp-Test', durationMin: 20 },
    }
    expect(dueTestPhase(phases, [ramp], '2026-12-16')).toBeUndefined()
    // Ramp vor der Phase zählt nicht
    expect(dueTestPhase(phases, [{ ...ramp, date: '2026-12-10' }], '2026-12-16')?.start).toBe('2026-12-14')
  })
})

describe('Rad-Workouts', () => {
  const byKey = (k: string) => SEED_WORKOUTS.find((w) => w.key === k)!

  it('Seed-Workouts haben die geplante Dauer', () => {
    expect(workoutDurationMin(byKey('z2base'))).toBe(60)
    expect(workoutDurationMin(byKey('z2long'))).toBe(105)
    expect(workoutDurationMin(byKey('deload45'))).toBe(45)
  })

  it('Ziel-Watt aus der FTP', () => {
    expect(targetWatts(byKey('z2base'), 218)).toEqual({ min: 142, max: 142 })
    expect(targetWatts(byKey('z2long'), 218)).toEqual({ min: 135, max: 153 })
  })

  it('.zwo-Export und -Import ergeben dasselbe Workout', () => {
    const w = byKey('z2base')
    const xml = workoutToZwo(w, 218)
    expect(xml).toContain('<IntervalsT Repeat="4" OnDuration="540" OffDuration="60" OnPower="0.65" OffPower="0.65" Cadence="90" CadenceResting="105"/>')
    const back = zwoToWorkout(xml)
    expect(back.name).toBe(w.name)
    expect(back.blocks).toEqual(w.blocks.map((b) => ({ ...b })))
  })

  it('Ramp-Test: absolute Watt werden in % FTP exportiert, FTP = 75 % der besten Minute', () => {
    const xml = workoutToZwo(byKey('ramp'), 200)
    expect(xml).toContain('<SteadyState Duration="60" Power="0.5"/>')
    expect(ftpFromRamp(300)).toBe(225)
  })
})

describe('Gym-Auswertung', () => {
  it('Epley-1RM', () => {
    expect(epley1RM(100, 5)).toBeCloseTo(116.67, 1)
    expect(epley1RM(80, 1)).toBe(80)
  })

  it('Zusammenfassung „letztes Mal"', () => {
    expect(
      summarizeSets([
        { weight: 60, reps: 8 },
        { weight: 60, reps: 8 },
        { weight: 60, reps: 8 },
      ]),
    ).toBe('3 Sätze · 8×60 kg')
    expect(
      summarizeSets([
        { weight: 60, reps: 8 },
        { weight: 60, reps: 7 },
      ]),
    ).toBe('8/7×60 kg')
  })

  const gym = (date: string, weight: number, reps: number): Session => ({
    date,
    createdAt: t++,
    kind: 'gym',
    context: 'rotation',
    slotKey: 'gym1',
    gym: {
      templateKey: 'gym1',
      templateName: 'Gym 1',
      exercises: [{ name: 'Bankdrücken', muscles: ['brust', 'trizeps'], sets: [{ weight, reps }] }],
      core: [{ itemId: 'x', name: 'Dead Bug', mode: 'reps', done: true }],
    },
  })

  it('letzte Leistung, Bestleistung und Muskelgruppen', () => {
    const sessions = [gym('2026-12-01', 60, 8), gym('2026-12-05', 65, 8)]
    expect(lastPerformance(sessions, 'Bankdrücken')?.exercise.sets[0].weight).toBe(65)
    const pr = personalRecords(sessions)[0]
    expect(pr.isNew).toBe(true)
    expect(pr.date).toBe('2026-12-05')
    const freq = muscleFrequency(sessions)
    expect(freq.brust).toBe(2)
    expect(freq.core).toBe(2)
    expect(freq.beine).toBe(0)
  })
})

describe('Statistik', () => {
  it('zwei Teilfahrten werden addiert bzw. zeitgewichtet gemittelt', () => {
    const c = combineParts([
      { durationMin: 60, distanceKm: 30, avgPower: 150, avgHr: 120, maxHr: 140, kcal: 500 },
      { durationMin: 30, distanceKm: 14, avgPower: 120, avgHr: 110, maxHr: 150, kcal: 200 },
    ])
    expect(c).toMatchObject({ durationMin: 90, distanceKm: 44, avgPower: 140, avgHr: 117, maxHr: 150, kcal: 700 })
  })

  it('Streak: Wochen mit ≥ 5 Einheiten', () => {
    const mk = (date: string): Session => ({ date, createdAt: t++, kind: 'gym', context: 'rotation' })
    const days = (start: number, n: number, month = '11') => Array.from({ length: n }, (_, i) => mk(`2026-${month}-${String(start + i).padStart(2, '0')}`))
    // KW 23.–29.11.: 5 Einheiten, KW 16.–22.11.: 5, KW 9.–15.11.: 3
    const sessions = [...days(23, 5), ...days(16, 5), ...days(9, 3)]
    expect(weekStreak(sessions, '2026-12-02')).toBe(2)
  })

  it('7-Tage-Durchschnitt Gewicht', () => {
    const e = (date: string, weight: number) => ({ date, weight, measurements: {} })
    const r = weightWithAverage([e('2026-12-01', 98), e('2026-12-03', 97), e('2026-12-10', 96)])
    expect(r.map((x) => x.avg7)).toEqual([98, 97.5, 96])
  })

  it('Trainingsmix der letzten 4 Wochen', () => {
    const mk = (date: string, p: Partial<Session>): Session => ({ date, createdAt: t++, kind: 'bike', context: 'rotation', ...p })
    const sessions = [
      mk('2026-12-01', { slotKey: 'z2base' }),
      mk('2026-12-02', { slotKey: 'sweetspot', sweetSpot: { stage: 3, completed: true } }),
      mk('2026-12-03', { kind: 'gym', slotKey: 'gym3' }),
      mk('2026-12-04', { kind: 'rest', context: 'extra' }),
      mk('2026-10-01', { kind: 'gym' }), // zu alt
    ]
    expect(trainingMix(sessions, '2026-12-04')).toEqual({ easy: 1, hard: 1, gym: 1, rest: 1 })
  })
})
