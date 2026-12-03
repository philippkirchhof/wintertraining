import type { ISODate, Phase, PhaseKind, Session, SlotKey } from '../types'
import { inRange, daysBetween } from '../lib/dates'

export const PHASE_LABELS: Record<PhaseKind, string> = {
  base: 'Grundlage',
  build: 'Aufbau',
  deload: 'Entlastung',
  holiday: 'Ferien',
}

export const PHASE_COLORS: Record<PhaseKind, string> = {
  base: '#0ea5e9',
  build: '#f97316',
  deload: '#22c55e',
  holiday: '#a855f7',
}

export function phaseForDate(phases: Phase[], date: ISODate): Phase | undefined {
  // Bei Überschneidung gewinnt die kürzere (spezifischere) Phase
  return phases.filter((p) => inRange(date, p.start, p.end)).sort((a, b) => daysBetween(a.start, a.end) - daysBetween(b.start, b.end))[0]
}

export function isDeload(phase?: Phase): boolean {
  return phase?.kind === 'deload'
}

/** Nächster geplanter Test ab `date` (laufende Phase eingeschlossen) */
export function nextTestPhase(phases: Phase[], date: ISODate): Phase | undefined {
  return phases.filter((p) => p.includesTest && p.end >= date).sort((a, b) => (a.start < b.start ? -1 : 1))[0]
}

export type DeloadItemType = 'deload45' | 'gym' | 'ramp'

export interface DeloadItem {
  type: DeloadItemType
  name: string
  hint: string
  done: boolean
  gymKey?: SlotKey
}

/**
 * Plan für eine Entlastungswoche statt der Rotation:
 * 2× „Entlastung 45" + 1× Gym mit „nur 2 Sätze" (+ Ramp-Test, falls geplant). Keine harten Einheiten.
 */
export function deloadPlan(phase: Phase, sessions: Session[], gymKey: SlotKey): DeloadItem[] {
  const inPhase = sessions.filter((s) => s.context === 'deload' && inRange(s.date, phase.start, phase.end))
  let deloadRides = inPhase.filter((s) => s.kind === 'bike' && s.bike?.workoutKey === 'deload45').length
  const gymDone = inPhase.some((s) => s.kind === 'gym')
  const rampDone = inPhase.some((s) => s.kind === 'bike' && s.bike?.workoutKey === 'ramp')

  const items: DeloadItem[] = []
  const ride = (): DeloadItem => {
    const done = deloadRides > 0
    if (done) deloadRides--
    return { type: 'deload45', name: 'Entlastung 45', hint: 'Locker 58–60 % FTP mit 4 × 10 s Spritzigkeit', done }
  }
  items.push(ride())
  items.push({
    type: 'gym',
    name: 'Gym (Entlastung)',
    hint: 'Nur 2 Sätze pro Übung, Gewicht halten, nicht bis zum Versagen',
    done: gymDone,
    gymKey,
  })
  if (phase.includesTest) {
    items.push({ type: 'ramp', name: 'Ramp-Test', hint: 'Ausgeruht fahren: Start 100 W, +20 W pro Minute', done: rampDone })
  }
  items.push(ride())
  return items
}
