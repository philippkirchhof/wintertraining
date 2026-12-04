import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { WintertrainingDB } from './db'
import { seedIfEmpty } from './seed'
import { discardDraft, finishDraft, loadDraft, saveDraft, writeDraftBackup } from './drafts'
import type { Draft, Session } from '../types'

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    map: m,
  }
}

interface GymDraftData {
  sets: { weight?: number; reps?: number }[]
  photos: Blob[]
}

const draft = (updatedAt: number, sets: GymDraftData['sets'], photos: Blob[] = []): Draft<GymDraftData> => ({
  id: 'session',
  status: 'in_progress',
  unitType: 'gym',
  title: 'Gym 3',
  route: '/eintragen?slot=gym3',
  startedAt: 1000,
  updatedAt,
  data: { sets, photos },
})

async function freshDb() {
  const database = new WintertrainingDB('drafts-' + Math.random())
  await seedIfEmpty(database)
  return database
}

describe('Entwürfe laufender Einheiten', () => {
  it('speichern und wiederherstellen (inkl. Fotos)', async () => {
    const database = await freshDb()
    const storage = memoryStorage()
    const photo = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })
    await saveDraft(database, draft(2000, [{ weight: 60, reps: 8 }, { weight: 60 }], [photo]), storage)

    const restored = await loadDraft<GymDraftData>(database, 'session', storage)
    expect(restored?.status).toBe('in_progress')
    expect(restored?.startedAt).toBe(1000)
    expect(restored?.data.sets).toEqual([{ weight: 60, reps: 8 }, { weight: 60 }])
    expect(restored?.data.photos[0].size).toBe(3)
  })

  it('neuerer Stand aus localStorage gewinnt (Sichern beim Sperren), Fotos bleiben erhalten', async () => {
    const database = await freshDb()
    const storage = memoryStorage()
    const photo = new Blob([new Uint8Array([9])], { type: 'image/jpeg' })
    await saveDraft(database, draft(2000, [{ weight: 60, reps: 8 }], [photo]), storage)
    // pagehide: nur der synchrone Teil kommt noch an
    writeDraftBackup(
      draft(
        3000,
        [
          { weight: 60, reps: 8 },
          { weight: 62.5, reps: 6 },
        ],
        [photo],
      ),
      storage,
    )

    const restored = await loadDraft<GymDraftData>(database, 'session', storage)
    expect(restored?.updatedAt).toBe(3000)
    expect(restored?.data.sets).toHaveLength(2)
    expect(restored?.data.photos).toHaveLength(1)
    expect(restored?.data.photos[0]).toBeInstanceOf(Blob)
  })

  it('funktioniert auch ganz ohne localStorage', async () => {
    const database = await freshDb()
    await saveDraft(database, draft(2000, [{ reps: 10 }]), null)
    expect((await loadDraft<GymDraftData>(database, 'session', null))?.data.sets).toEqual([{ reps: 10 }])
  })

  it('abschließen: Eintrag wird gespeichert, Entwurf gelöscht', async () => {
    const database = await freshDb()
    const storage = memoryStorage()
    await saveDraft(database, draft(2000, [{ weight: 60, reps: 8 }]), storage)

    const session: Session = { date: '2026-12-04', createdAt: 5, kind: 'gym', context: 'rotation', slotKey: 'gym3' }
    const id = await finishDraft(database, 'session', async () => (await database.sessions.add(session)) as number, storage)

    expect((await database.sessions.get(id))?.slotKey).toBe('gym3')
    expect(await loadDraft(database, 'session', storage)).toBeUndefined()
    expect(storage.map.size).toBe(0)
  })

  it('abschließen schlägt fehl → Entwurf bleibt erhalten', async () => {
    const database = await freshDb()
    const storage = memoryStorage()
    await saveDraft(database, draft(2000, [{ weight: 60, reps: 8 }]), storage)
    await expect(
      finishDraft(
        database,
        'session',
        async () => {
          throw new Error('kaputt')
        },
        storage,
      ),
    ).rejects.toThrow()
    expect(await loadDraft(database, 'session', storage)).toBeDefined()
  })

  it('verwerfen löscht IndexedDB- und localStorage-Stand', async () => {
    const database = await freshDb()
    const storage = memoryStorage()
    await saveDraft(database, draft(2000, [{ weight: 60 }]), storage)
    await discardDraft(database, 'session', storage)
    expect(await database.drafts.count()).toBe(0)
    expect(await loadDraft(database, 'session', storage)).toBeUndefined()
  })

  it('Entwürfe für Einheit und Körper-Messung sind unabhängig', async () => {
    const database = await freshDb()
    const storage = memoryStorage()
    await saveDraft(database, draft(2000, [{ weight: 60 }]), storage)
    await saveDraft(database, { ...draft(2000, []), id: 'body', unitType: 'body', title: 'Messung', route: '/koerper' }, storage)
    await discardDraft(database, 'body', storage)
    expect(await loadDraft(database, 'session', storage)).toBeDefined()
    expect(await loadDraft(database, 'body', storage)).toBeUndefined()
  })
})
