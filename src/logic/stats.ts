import type { BikePart, BodyEntry, FtpEntry, ISODate, Session } from '../types'
import { addDays, startOfWeek } from '../lib/dates'
import { sortEvents } from './rotation'

export const isTraining = (s: Session) => s.kind === 'bike' || s.kind === 'gym'

export function sessionsInWeek(sessions: Session[], date: ISODate): Session[] {
  const start = startOfWeek(date)
  const end = addDays(start, 6)
  return sessions.filter((s) => s.date >= start && s.date <= end)
}

export function weekSummary(sessions: Session[], date: ISODate) {
  const week = sessionsInWeek(sessions, date)
  const trainings = week.filter(isTraining)
  const bikeMin = week.reduce((sum, s) => sum + (s.kind === 'bike' ? (s.bike?.durationMin ?? 0) : 0), 0)
  return { units: trainings.length, bikeHours: bikeMin / 60, bikeKm: week.reduce((s, x) => s + (x.bike?.distanceKm ?? 0), 0) }
}

/** Wochenstunden Rad für die letzten `weeks` Wochen (älteste zuerst) */
export function weeklyBikeHours(sessions: Session[], today: ISODate, weeks = 12) {
  const out: { week: ISODate; hours: number; units: number }[] = []
  const current = startOfWeek(today)
  for (let i = weeks - 1; i >= 0; i--) {
    const wk = addDays(current, -7 * i)
    const s = weekSummary(sessions, wk)
    out.push({ week: wk, hours: Math.round(s.bikeHours * 10) / 10, units: s.units })
  }
  return out
}

/**
 * Streak: aufeinanderfolgende Wochen mit ≥ `min` Einheiten.
 * Die laufende Woche zählt mit, sobald sie das Ziel erreicht; sonst bricht sie die Serie nicht.
 */
export function weekStreak(sessions: Session[], today: ISODate, min = 5): number {
  let streak = 0
  let wk = startOfWeek(today)
  if (weekSummary(sessions, wk).units >= min) streak++
  wk = addDays(wk, -7)
  for (let i = 0; i < 520; i++) {
    if (weekSummary(sessions, wk).units >= min) streak++
    else break
    wk = addDays(wk, -7)
  }
  return streak
}

export function currentFtp(entries: FtpEntry[], date?: ISODate): FtpEntry | undefined {
  const list = [...entries].filter((e) => !date || e.date <= date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)))
  return list[list.length - 1]
}

export function latestWeight(entries: BodyEntry[], date?: ISODate): BodyEntry | undefined {
  return [...entries]
    .filter((e) => e.weight && (!date || e.date <= date))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .pop()
}

/** Gleitender 7-Tage-Durchschnitt des Gewichts (über die Messungen der letzten 7 Kalendertage) */
export function weightWithAverage(entries: BodyEntry[]) {
  const list = entries.filter((e) => e.weight).sort((a, b) => (a.date < b.date ? -1 : 1))
  return list.map((e) => {
    const from = addDays(e.date, -6)
    const window = list.filter((x) => x.date >= from && x.date <= e.date)
    const avg = window.reduce((s, x) => s + (x.weight ?? 0), 0) / window.length
    return { date: e.date, weight: e.weight!, avg7: Math.round(avg * 10) / 10 }
  })
}

/** Zwei Teilfahrten zu einer Einheit zusammenfassen: Summen bzw. zeitgewichtete Mittel */
export function combineParts(parts: BikePart[]): Omit<BikePart, never> {
  const total = parts.reduce((s, p) => s + (p.durationMin || 0), 0)
  const sum = (k: keyof BikePart) => {
    const vals = parts.map((p) => p[k]).filter((v): v is number => typeof v === 'number')
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10 : undefined
  }
  const wavg = (k: keyof BikePart) => {
    const rel = parts.filter((p) => typeof p[k] === 'number' && p.durationMin > 0)
    const t = rel.reduce((s, p) => s + p.durationMin, 0)
    return t ? Math.round(rel.reduce((s, p) => s + (p[k] as number) * p.durationMin, 0) / t) : undefined
  }
  const max = (k: keyof BikePart) => {
    const vals = parts.map((p) => p[k]).filter((v): v is number => typeof v === 'number')
    return vals.length ? Math.max(...vals) : undefined
  }
  return {
    durationMin: total,
    distanceKm: sum('distanceKm'),
    avgPower: wavg('avgPower'),
    avgHr: wavg('avgHr'),
    maxHr: max('maxHr'),
    kcal: sum('kcal'),
    elevationM: sum('elevationM'),
  }
}

/** Zone-2-Fahrten: Ø Watt und Effizienz (Watt pro Herzschlag) über die Zeit */
export function zone2Trend(sessions: Session[]) {
  return sortEvents(sessions.filter((s) => s.kind === 'bike' && (s.slotKey === 'z2base' || s.slotKey === 'z2long') && s.bike?.avgPower)).map((s) => ({
    date: s.date,
    avgPower: s.bike!.avgPower!,
    efficiency: s.bike!.avgHr ? Math.round((s.bike!.avgPower! / s.bike!.avgHr) * 100) / 100 : undefined,
    avgHr: s.bike!.avgHr,
  }))
}

export function yearTotals(sessions: Session[], year: number) {
  const ys = sessions.filter((s) => s.kind === 'bike' && s.date.startsWith(String(year)))
  return {
    km: Math.round(ys.reduce((s, x) => s + (x.bike?.distanceKm ?? 0), 0)),
    hours: Math.round((ys.reduce((s, x) => s + (x.bike?.durationMin ?? 0), 0) / 60) * 10) / 10,
  }
}

/** Trainingsmix der letzten `days` Tage: Anzahl Einheiten je Typ (für das Kreisdiagramm) */
export function trainingMix(sessions: Session[], today: ISODate, days = 28) {
  const from = addDays(today, -(days - 1))
  const recent = sessions.filter((s) => s.date >= from && s.date <= today)
  const isHard = (s: Session) => s.kind === 'bike' && (s.slotKey === 'sweetspot' || !!s.sweetSpot || s.bike?.workoutKey === 'ramp')
  return {
    easy: recent.filter((s) => s.kind === 'bike' && !isHard(s)).length,
    hard: recent.filter(isHard).length,
    gym: recent.filter((s) => s.kind === 'gym').length,
    rest: recent.filter((s) => s.kind === 'rest').length,
  }
}
