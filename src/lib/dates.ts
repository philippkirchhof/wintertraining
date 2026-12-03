import type { ISODate } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function todayISO(): ISODate {
  return toISODate(new Date())
}

export function addDays(s: ISODate, days: number): ISODate {
  const d = parseISODate(s)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

/** Montag der Woche, in der `s` liegt */
export function startOfWeek(s: ISODate): ISODate {
  const d = parseISODate(s)
  const dow = (d.getDay() + 6) % 7 // Mo = 0
  d.setDate(d.getDate() - dow)
  return toISODate(d)
}

export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = parseISODate(b).getTime() - parseISODate(a).getTime()
  return Math.round(ms / 86_400_000)
}

export function inRange(s: ISODate, start: ISODate, end: ISODate): boolean {
  return s >= start && s <= end
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

export function formatDate(s: ISODate, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const d = parseISODate(s)
  const base = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${opts.year === false ? '' : d.getFullYear()}`
  return opts.weekday ? `${WEEKDAYS[d.getDay()]}, ${base}` : base
}

export function formatShort(s: ISODate): string {
  const d = parseISODate(s)
  return `${d.getDate()}.${d.getMonth() + 1}.`
}

export function monthName(month: number): string {
  return MONTHS[month]
}

/** Kalenderwoche nach ISO 8601 */
export function isoWeek(s: ISODate): number {
  const d = parseISODate(s)
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
  const week1 = new Date(d.getFullYear(), 0, 4)
  return 1 + Math.round(((d.getTime() - week1.getTime()) / 86_400_000 - 3 + ((week1.getDay() + 6) % 7)) / 7)
}
