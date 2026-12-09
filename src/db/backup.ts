import { TABLES, type WintertrainingDB } from './db'
import type { BodyEntry, FtpEntry, MeasurementDef, Session } from '../types'

export const BACKUP_FORMAT = 'wintertraining-backup'
export const BACKUP_VERSION = 1

interface SerializedBlob {
  __blob: true
  type: string
  data: string // base64
}

const isSerializedBlob = (v: unknown): v is SerializedBlob => typeof v === 'object' && v !== null && (v as SerializedBlob).__blob === true

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data)
  const buf = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
  return new Blob([buf], { type })
}

async function serialize(value: unknown): Promise<unknown> {
  if (value instanceof Blob) return { __blob: true, type: value.type, data: await blobToBase64(value) } satisfies SerializedBlob
  if (Array.isArray(value)) return Promise.all(value.map(serialize))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = await serialize(v)
    return out
  }
  return value
}

function deserialize(value: unknown): unknown {
  if (isSerializedBlob(value)) return base64ToBlob(value.data, value.type)
  if (Array.isArray(value)) return value.map(deserialize)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = deserialize(v)
    return out
  }
  return value
}

export interface Backup {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  tables: Record<string, unknown[]>
}

export async function exportBackup(database: WintertrainingDB, { includePhotos = true } = {}): Promise<Backup> {
  const tables: Record<string, unknown[]> = {}
  for (const name of TABLES) {
    if (name === 'photos' && !includePhotos) continue
    tables[name] = (await serialize(await database.table(name).toArray())) as unknown[]
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables }
}

export function validateBackup(data: unknown): data is Backup {
  const b = data as Backup
  return !!b && b.format === BACKUP_FORMAT && typeof b.tables === 'object' && Array.isArray(b.tables.settings)
}

/** Ersetzt alle Daten durch das Backup */
export async function importBackup(database: WintertrainingDB, data: unknown): Promise<void> {
  if (!validateBackup(data)) throw new Error('Das ist keine gültige Wintertraining-Backup-Datei.')
  await database.transaction('rw', database.tables, async () => {
    for (const name of TABLES) {
      const rows = data.tables[name]
      if (!rows) continue // z. B. Backup ohne Fotos: vorhandene Fotos bleiben
      const table = database.table(name)
      await table.clear()
      await table.bulkAdd(deserialize(rows) as object[])
    }
  })
}

// ---------------------------------------------------------------- CSV

function csvCell(v: unknown): string {
  if (v === undefined || v === null) return ''
  const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v)
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV mit Semikolon und Dezimalkomma (öffnet sich in deutschem Excel/Numbers direkt richtig) */
export function toCsv(header: string[], rows: unknown[][]): string {
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n')
}

export function bikeCsv(sessions: Session[]): string {
  const rows = sessions
    .filter((s) => s.kind === 'bike' && s.bike)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) => {
      const b = s.bike!
      return [
        s.date,
        b.workoutName,
        s.context,
        s.sweetSpot ? s.sweetSpot.stage + 1 : '',
        b.durationMin,
        b.distanceKm,
        b.avgPower,
        b.avgHr,
        b.maxHr,
        b.kcal,
        b.elevationM,
        b.parts?.length ?? 1,
        s.feeling,
        s.note,
      ]
    })
  return toCsv(
    [
      'Datum',
      'Workout',
      'Kontext',
      'SST-Stufe',
      'Dauer (min)',
      'Distanz (km)',
      'Ø Watt',
      'Ø Puls',
      'Max Puls',
      'kcal',
      'Höhenmeter',
      'Teile',
      'Gefühl',
      'Notiz',
    ],
    rows,
  )
}

export function gymCsv(sessions: Session[]): string {
  const rows: unknown[][] = []
  for (const s of sessions.filter((x) => x.kind === 'gym' && x.gym).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    for (const e of s.gym!.exercises) {
      e.sets.forEach((set, i) => rows.push([s.date, s.gym!.templateName, e.name, i + 1, set.reps, set.weight, set.rir, e.note]))
    }
  }
  return toCsv(['Datum', 'Vorlage', 'Übung', 'Satz', 'Wdh', 'Gewicht (kg)', 'RIR', 'Notiz'], rows)
}

export function diaryCsv(sessions: Session[]): string {
  const rows = [...sessions]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) => [
      s.date,
      s.kind === 'bike' ? 'Rad' : s.kind === 'gym' ? 'Gym' : 'Pausetag',
      s.slotKey ?? '',
      s.context,
      s.bike?.workoutName ?? s.gym?.templateName ?? '',
      s.bike?.durationMin ?? s.gym?.durationMin,
      s.feeling,
      s.note,
    ])
  return toCsv(['Datum', 'Art', 'Rotation', 'Kontext', 'Einheit', 'Dauer (min)', 'Gefühl', 'Notiz'], rows)
}

export function bodyCsv(entries: BodyEntry[], defs: MeasurementDef[]): string {
  const rows = entries.map((e) => [e.date, e.weight, e.bodyFat, e.restingHr, e.sleepH, ...defs.map((d) => e.measurements[d.key])])
  return toCsv(['Datum', 'Gewicht (kg)', 'Körperfett (%)', 'Ruhepuls', 'Schlaf (h)', ...defs.map((d) => `${d.label} (cm)`)], rows)
}

export function ftpCsv(entries: FtpEntry[]): string {
  return toCsv(
    ['Datum', 'FTP (W)', 'Testart', 'App', 'Notiz'],
    entries.map((e) => [e.date, e.ftp, e.testType, e.app, e.note]),
  )
}
