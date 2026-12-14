import Dexie, { type EntityTable } from 'dexie'
import { SEED_TEMPLATES } from './seedData'
import type { BikeWorkout, BodyEntry, FtpEntry, GymTemplate, Phase, Photo, RecoveryCheck, RotationActionRecord, Session, Settings, Draft } from '../types'

export class WintertrainingDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>
  sessions!: EntityTable<Session, 'id'>
  rotationActions!: EntityTable<RotationActionRecord, 'id'>
  ftpEntries!: EntityTable<FtpEntry, 'id'>
  bodyEntries!: EntityTable<BodyEntry, 'id'>
  phases!: EntityTable<Phase, 'id'>
  bikeWorkouts!: EntityTable<BikeWorkout, 'id'>
  gymTemplates!: EntityTable<GymTemplate, 'id'>
  photos!: EntityTable<Photo, 'id'>
  recoveryChecks!: EntityTable<RecoveryCheck, 'id'>
  drafts!: EntityTable<Draft, 'id'>

  constructor(name = 'wintertraining') {
    super(name)
    this.version(1).stores({
      settings: 'id',
      sessions: '++id, date, kind, slotKey, context, createdAt',
      rotationActions: '++id, date, createdAt',
      ftpEntries: '++id, date',
      bodyEntries: '++id, date',
      phases: '++id, start, end',
      bikeWorkouts: '++id, &key, name',
      gymTemplates: '++id, &key',
      photos: '++id, date, kind, sessionId',
      recoveryChecks: '++id, date',
    })
    // v2: Entwürfe laufender Einheiten (überleben das Beenden der App durch iOS)
    this.version(2).stores({ drafts: 'id' })
    // Dezember 2026: Gym-Tage neu aufgeteilt (gym1 Limbs, gym2 Ganzkörper, gym3 Torso). Die drei Vorlagen werden ersetzt;
    // Einheiten, Verlauf und ein laufender Entwurf bleiben unberührt (Historie hängt am Übungsnamen).
    this.version(3).stores({}).upgrade(async (tx) => {
      const table = tx.table<GymTemplate, number>('gymTemplates')
      for (const t of SEED_TEMPLATES) {
        const old = await table.where('key').equals(t.key).first()
        if (old?.id != null) await table.put({ ...structuredClone(t), id: old.id })
        else await table.add(structuredClone(t))
      }
    })
    // 14.12.2026: Limbs ohne Supersatz, Curls und Trizeps nacheinander. Nur dieses Feld ändern, eigene Anpassungen bleiben.
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table<GymTemplate, number>('gymTemplates')
          .where('key')
          .equals('gym1')
          .modify((t) => {
            t.exercises = t.exercises.map((e) => {
              if (e.id !== 'l-curls' && e.id !== 'l-trizeps') return e
              const { superset: _drop, ...rest } = e
              return rest
            })
          })
      })
    // 14.12.2026: zwei schwere Arbeitssätze pro Übung. Nur Sätze und Wdh-Spanne der Hauptübungen, Core bleibt.
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        const byId = new Map(SEED_TEMPLATES.flatMap((t) => t.exercises.map((e) => [e.id, e] as const)))
        await tx
          .table<GymTemplate, number>('gymTemplates')
          .toCollection()
          .modify((t) => {
            t.exercises = t.exercises.map((e) => {
              const s = byId.get(e.id)
              return s ? { ...e, sets: s.sets, repMin: s.repMin, repMax: s.repMax } : e
            })
          })
      })
    // 14.12.2026: drei Minuten Pause zwischen schweren Sätzen. Nur den alten Standard (90 s) ändern, eigene Werte bleiben.
    this.version(6)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table<Settings, string>('settings')
          .toCollection()
          .modify((st) => {
            if (st.restTimerSec === 90) st.restTimerSec = 180
          })
      })
  }
}

export const db = new WintertrainingDB()

export const TABLES = [
  'settings',
  'sessions',
  'rotationActions',
  'ftpEntries',
  'bodyEntries',
  'phases',
  'bikeWorkouts',
  'gymTemplates',
  'photos',
  'recoveryChecks',
] as const

export type TableName = (typeof TABLES)[number]
