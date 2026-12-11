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
    old.close()

    const db = new WintertrainingDB(name)
    await db.open()
    const t = await db.gymTemplates.toArray()
    expect(t).toHaveLength(3)
    expect(t.find((x) => x.key === 'gym1')?.name).toMatch(/Limbs/)
    expect(t.find((x) => x.key === 'gym1')?.exercises[0].name).toBe('Bizeps Curls')
    expect(t.find((x) => x.key === 'gym2')?.exercises.map((e) => e.name)).toContain('Bankdrücken')
    expect(t.find((x) => x.key === 'gym3')?.name).toMatch(/Torso/)
    expect(await db.sessions.count()).toBe(1)
    expect((await db.drafts.get('session'))?.startedAt).toBe(5)
    db.close()
  })
})
