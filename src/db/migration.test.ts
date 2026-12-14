import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { WintertrainingDB } from './db'

describe('Migration auf Version 3', () => {
  it('ersetzt die drei Gym-Vorlagen und lässt Einheiten und Entwurf stehen', async () => {
    const name = 'mig-' + Math.random()
    // alte Datenbank (Version 2) mit alten Vorlagen, einer Einheit und einem Entwurf anlegen
    const old = new Dexie(name)
    old.version(1).stores({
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
    old.version(2).stores({ drafts: 'id' })
    await old.open()
    await old.table('gymTemplates').bulkAdd([
      { key: 'gym1', name: 'Gym 1 – Ganzkörper A', coreName: 'Core A', exercises: [{ id: 'x', name: 'Beinpresse' }], core: [] },
      { key: 'gym2', name: 'Gym 2 – Ganzkörper B', coreName: 'Core B', exercises: [], core: [] },
      { key: 'gym3', name: 'Gym 3 – Oberkörper', coreName: 'Core', exercises: [], core: [] },
    ])
    await old.table('sessions').add({ date: '2026-12-01', kind: 'gym', slotKey: 'gym1', createdAt: 1, gym: { templateKey: 'gym1', exercises: [] } })
    await old.table('drafts').put({ id: 'session', startedAt: 5, form: { kind: 'gym' } })
    await old.table('settings').put({ id: 'app', restTimerSec: 90 })
    old.close()

    const db = new WintertrainingDB(name)
    await db.open()
    const t = await db.gymTemplates.toArray()
    expect(t).toHaveLength(3)
    expect(t.find((x) => x.key === 'gym1')?.name).toMatch(/Limbs/)
    expect(t.find((x) => x.key === 'gym1')?.exercises[0].name).toBe('Bizeps Curls')
    // Version 4: Limbs ohne Supersatz
    expect(t.find((x) => x.key === 'gym1')?.exercises.some((e) => e.superset)).toBe(false)
    expect(t.find((x) => x.key === 'gym3')?.exercises.filter((e) => e.superset)).toHaveLength(2)
    expect(t.flatMap((x) => x.exercises).every((e) => e.sets === 2)).toBe(true)
    expect(t.find((x) => x.key === 'gym3')?.core[0].sets).toBe(3)
    expect(t.find((x) => x.key === 'gym2')?.exercises.map((e) => e.name)).toContain('Bankdrücken')
    expect(t.find((x) => x.key === 'gym3')?.name).toMatch(/Torso/)
    expect(await db.sessions.count()).toBe(1)
    expect((await db.drafts.get('session'))?.startedAt).toBe(5)
    // Version 6: alter Standard 90 s wird 3 min
    expect((await db.settings.get('app'))?.restTimerSec).toBe(180)
    db.close()
  })
})

describe('Migration auf Version 4', () => {
  it('nimmt nur den Supersatz bei Limbs heraus und lässt eigene Änderungen stehen', async () => {
    const name = 'mig4-' + Math.random()
    const old = new Dexie(name)
    old.version(1).stores({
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
    old.version(2).stores({ drafts: 'id' })
    old.version(3).stores({})
    await old.open()
    // eigener Wert bleibt
    await old.table('settings').put({ id: 'app', restTimerSec: 150 })
    // Stand nach Version 3, mit einer eigenen Änderung (Curls 4 Sätze) und Supersatz bei Torso
    await old.table('gymTemplates').bulkAdd([
      {
        key: 'gym1',
        name: 'Limbs – Arme und Beine',
        coreName: 'Core kurz',
        exercises: [
          { id: 'l-curls', name: 'Bizeps Curls', sets: 4, repMin: 10, repMax: 12, muscles: ['bizeps'], alternatives: [], superset: 'A' },
          { id: 'l-trizeps', name: 'Trizeps am Kabel', sets: 3, repMin: 10, repMax: 12, muscles: ['trizeps'], alternatives: [], superset: 'A' },
        ],
        core: [],
      },
      {
        key: 'gym3',
        name: 'Torso',
        coreName: 'Core',
        exercises: [{ id: 't-butterfly', name: 'Butterfly', sets: 2, repMin: 12, repMax: 15, muscles: ['brust'], alternatives: [], superset: 'A' }],
        core: [],
      },
    ])
    old.close()

    const db = new WintertrainingDB(name)
    await db.open()
    const limbs = await db.gymTemplates.where('key').equals('gym1').first()
    expect(limbs?.exercises.map((e) => e.superset)).toEqual([undefined, undefined])
    // Version 5 setzt danach die zwei Arbeitssätze (8–12 bei Curls)
    expect(limbs?.exercises[0].sets).toBe(2)
    expect([limbs?.exercises[0].repMin, limbs?.exercises[0].repMax]).toEqual([8, 12])
    const torso = await db.gymTemplates.where('key').equals('gym3').first()
    expect(torso?.exercises[0].superset).toBe('A')
    expect(torso?.exercises[0].sets).toBe(2)
    expect(torso?.exercises[0].repMin).toBe(10)
    expect((await db.settings.get('app'))?.restTimerSec).toBe(150)
    db.close()
  })
})
