import type { LoggedExercise, LoggedSet, MuscleGroup, Session } from '../types'
import { sortEvents } from './rotation'

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  beine: 'Beine (Quadrizeps)',
  po: 'Po',
  beinbeuger: 'Beinbeuger',
  waden: 'Waden',
  brust: 'Brust',
  ruecken: 'Rücken',
  schultern: 'Schultern',
  bizeps: 'Bizeps',
  trizeps: 'Trizeps',
  nacken: 'Nacken',
  core: 'Core',
}

export const ALL_MUSCLES = Object.keys(MUSCLE_LABELS) as MuscleGroup[]

/** Geschätztes 1RM nach Epley: Gewicht × (1 + Wdh / 30) */
export function epley1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  if (reps === 1) return weight
  return weight * (1 + reps / 30)
}

export function best1RM(sets: LoggedSet[]): number {
  return Math.max(0, ...sets.map((s) => epley1RM(s.weight, s.reps)))
}

/** Trainingsvolumen: Summe aus Wdh × kg über alle Sätze */
export function volume(sets: LoggedSet[]): number {
  return sets.reduce((sum, s) => sum + s.weight * s.reps, 0)
}

/** Ein Satz in der App-Schreibweise: Wdh × kg, z. B. „8×45 kg“ (ohne Gewicht: „8 Wdh“) */
export function fmtSet(s: { reps: number; weight?: number }): string {
  return s.weight ? `${s.reps}×${fmtKg(s.weight)} kg` : `${s.reps} Wdh`
}

/** Kurzform für „letztes Mal“, immer Wdh × kg: „3 Sätze · 8×60 kg“, „8/8/7×60 kg“, „8×60 kg, 10×55 kg“ */
export function summarizeSets(sets: LoggedSet[]): string {
  const valid = sets.filter((s) => s.reps > 0)
  if (!valid.length) return '–'
  const sameReps = valid.every((s) => s.reps === valid[0].reps)
  const sameWeight = valid.every((s) => s.weight === valid[0].weight)
  const w = valid[0].weight
  if (sameReps && sameWeight) return `${valid.length} ${valid.length === 1 ? 'Satz' : 'Sätze'} · ${fmtSet(valid[0])}`
  if (sameWeight) return w ? `${valid.map((s) => s.reps).join('/')}×${fmtKg(w)} kg` : `${valid.map((s) => s.reps).join('/')} Wdh`
  return valid.map(fmtSet).join(', ')
}

export const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

/** Letzte Ausführung einer Übung (nach Name) vor einer bestimmten Einheit */
export function lastPerformance(sessions: Session[], exerciseName: string, excludeSessionId?: number): { date: string; exercise: LoggedExercise } | null {
  const sorted = sortEvents(sessions.filter((s) => s.kind === 'gym' && (excludeSessionId === undefined || s.id !== excludeSessionId))).reverse()
  for (const s of sorted) {
    const ex = s.gym?.exercises.find((e) => e.name === exerciseName && e.sets.some((x) => x.reps > 0))
    if (ex) return { date: s.date, exercise: ex }
  }
  return null
}

export interface ExercisePoint {
  date: string
  e1rm: number
  volume: number
  sessionId?: number
}

export function exerciseHistory(sessions: Session[], name: string): ExercisePoint[] {
  return sortEvents(sessions.filter((s) => s.kind === 'gym')).flatMap((s) => {
    const ex = s.gym?.exercises.find((e) => e.name === name)
    if (!ex || !ex.sets.some((x) => x.reps > 0 && x.weight > 0)) return []
    return [{ date: s.date, e1rm: Math.round(best1RM(ex.sets) * 10) / 10, volume: volume(ex.sets), sessionId: s.id }]
  })
}

export interface PersonalRecord {
  name: string
  e1rm: number
  date: string
  /** Bestwert wurde in der letzten Einheit dieser Übung aufgestellt */
  isNew: boolean
}

export function personalRecords(sessions: Session[]): PersonalRecord[] {
  const names = new Set<string>()
  for (const s of sessions) s.gym?.exercises.forEach((e) => names.add(e.name))
  const out: PersonalRecord[] = []
  for (const name of names) {
    const hist = exerciseHistory(sessions, name)
    if (!hist.length) continue
    let best = hist[0]
    for (const p of hist) if (p.e1rm > best.e1rm) best = p
    const last = hist[hist.length - 1]
    out.push({ name, e1rm: best.e1rm, date: best.date, isNew: hist.length > 1 && last === best })
  }
  return out.sort((a, b) => b.e1rm - a.e1rm)
}

/** Wie oft wurde jede Muskelgruppe in den gegebenen Einheiten trainiert (Gym + Core-Block) */
export function muscleFrequency(sessions: Session[]): Record<MuscleGroup, number> {
  const out = Object.fromEntries(ALL_MUSCLES.map((m) => [m, 0])) as Record<MuscleGroup, number>
  for (const s of sessions) {
    if (s.kind !== 'gym' || !s.gym) continue
    const hit = new Set<MuscleGroup>()
    for (const ex of s.gym.exercises) if (ex.sets.some((x) => x.reps > 0)) ex.muscles.forEach((m) => hit.add(m))
    if (s.gym.core.some((c) => c.done)) hit.add('core')
    hit.forEach((m) => out[m]++)
  }
  return out
}
