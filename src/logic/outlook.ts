import type { ISODate, Phase, PhaseKind, SlotKey } from '../types'
import { addDays } from '../lib/dates'
import { phaseForDate } from './phases'

/** Was an einem Tag der Vorschau ansteht (voraussichtlich, die Rotation ist nicht an Tage gebunden) */
export type OutlookDay =
  | { date: ISODate; phase?: Phase; kind: 'unit'; slot: SlotKey }
  | { date: ISODate; phase?: Phase; kind: 'deload' | 'deloadGym' | 'ftp' }
  | { date: ISODate; phase?: Phase; kind: 'rest' | 'holiday' }

/** Trainingstag, wenn bei `perWeek` Einheiten pro 7 Tagen an Tag i eine neue Einheit beginnt (Tag 0 ist immer Training) */
const isTrainingDay = (i: number, perWeek: number) => Math.floor(((i + 1) * perWeek) / 7) > Math.floor((i * perWeek) / 7) || i === 0

/**
 * Vorschau der nächsten `days` Tage: die Rotation läuft mit etwa 5 Einheiten pro Woche weiter,
 * Entlastungswochen bekommen Entlastung 45 / Gym / Ramp-Test / Entlastung 45, Ferien bleiben frei.
 */
export function buildOutlook(opts: { today: ISODate; days: number; phases: Phase[]; next: SlotKey[]; order: SlotKey[]; perWeek?: number }): OutlookDay[] {
  const { today, days, phases, next, order, perWeek = 5 } = opts
  // Rotation über die bekannte Vorschau hinaus zyklisch fortsetzen
  const last = next[next.length - 1]
  const queue = [...next]
  let j = order.indexOf(last)
  while (queue.length < days) queue.push(order[(j = (j + 1) % order.length)])

  const out: OutlookDay[] = []
  let unitIdx = 0
  let runKind: PhaseKind | undefined
  let runDay = 0
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i)
    const phase = phaseForDate(phases, date)
    const kind = phase?.kind
    if (kind !== runKind) {
      runKind = kind
      runDay = 0
    }
    if (kind === 'holiday') out.push({ date, phase, kind: 'holiday' })
    else if (kind === 'deload') {
      // 4 Einheiten über die Woche verteilt, am 3. Termin der Test (falls geplant)
      const steps: OutlookDay['kind'][] = phase?.includesTest ? ['deload', 'deloadGym', 'ftp', 'deload'] : ['deload', 'deloadGym', 'deload']
      const n = steps.length
      const slot = Math.floor(((runDay + 1) * n) / 7) > Math.floor((runDay * n) / 7) ? Math.floor((runDay * n) / 7) : -1
      out.push(slot >= 0 ? ({ date, phase, kind: steps[slot] } as OutlookDay) : { date, phase, kind: 'rest' })
    } else if (isTrainingDay(runDay, perWeek)) out.push({ date, phase, kind: 'unit', slot: queue[unitIdx++] })
    else out.push({ date, phase, kind: 'rest' })
    runDay++
  }
  return out
}
