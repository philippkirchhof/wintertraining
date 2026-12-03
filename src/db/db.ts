import Dexie, { type EntityTable } from 'dexie'
import type { BikeWorkout, BodyEntry, FtpEntry, GymTemplate, Phase, Photo, RecoveryCheck, RotationActionRecord, Session, Settings } from '../types'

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
