import type { Session, SweetSpotOverride, SweetSpotStage } from '../types'
import { sortEvents } from './rotation'

export const SWEET_SPOT_STAGES: SweetSpotStage[] = [
  { sets: 3, minutes: 8, pct: 0.88 },
  { sets: 3, minutes: 10, pct: 0.88 },
  { sets: 3, minutes: 12, pct: 0.88 },
  { sets: 2, minutes: 15, pct: 0.88 },
  { sets: 3, minutes: 12, pct: 0.9 },
  { sets: 2, minutes: 18, pct: 0.88 },
  { sets: 2, minutes: 20, pct: 0.88 },
  { sets: 3, minutes: 15, pct: 0.88 },
]

export function stageLabel(i: number): string {
  const s = SWEET_SPOT_STAGES[i]
  if (!s) return '–'
  return `${s.sets}×${s.minutes}${s.pct !== 0.88 ? ` bei ${Math.round(s.pct * 100)} %` : ''}`
}

export interface SweetSpotState {
  /** Anzahl abgehakter Stufen (0–8) */
  completedCount: number
  /** Index der nächsten Stufe (0–7) */
  nextStage: number
  /** Alle 8 Stufen geschafft */
  finished: boolean
}

type SSItem = { date: string; createdAt: number; apply: (c: number) => number }

/**
 * Sweet-Spot-Progression: Erledigte Stufen werden abgehakt, die nächste ergibt sich automatisch.
 * Eine nicht geschaffte Stufe (completed=false) wird wiederholt. Ein manueller Override setzt den Stand.
 */
export function computeSweetSpot(initialCompleted: number, sessions: Session[], override?: SweetSpotOverride): SweetSpotState {
  const items: SSItem[] = []
  for (const s of sessions) {
    if (!s.sweetSpot) continue
    const { stage, completed } = s.sweetSpot
    items.push({ date: s.date, createdAt: s.createdAt, apply: () => (completed ? stage + 1 : stage) })
  }
  if (override) {
    items.push({ date: override.date, createdAt: override.setAt, apply: () => override.completedCount })
  }
  let c = initialCompleted
  for (const it of sortEvents(items)) c = it.apply(c)
  c = Math.max(0, Math.min(SWEET_SPOT_STAGES.length, c))
  return {
    completedCount: c,
    nextStage: Math.min(c, SWEET_SPOT_STAGES.length - 1),
    finished: c >= SWEET_SPOT_STAGES.length,
  }
}
