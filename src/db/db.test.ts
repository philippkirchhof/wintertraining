import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { WintertrainingDB } from './db'
import { seedIfEmpty } from './seed'
import { computeRotation, buildEvents, upcoming } from '../logic/rotation'

describe('Dexie-Schema und Seed', () => {
  it('seedet genau einmal und liefert den Startzustand', async () => {
    const database = new WintertrainingDB('test-' + Math.random())
    expect(await seedIfEmpty(database)).toBe(true)
    expect(await seedIfEmpty(database)).toBe(false)

    const settings = (await database.settings.get('app'))!
    expect(settings.heightCm).toBe(198)
    expect(await database.ftpEntries.count()).toBe(1)
    expect(await database.phases.count()).toBe(7)
    expect(await database.gymTemplates.count()).toBe(3)
    expect((await database.bikeWorkouts.where('key').equals('z2base').first())?.name).toBe('Zone 2 Grundlage 60')

    const events = buildEvents(await database.sessions.toArray(), await database.rotationActions.toArray())
    const state = computeRotation(settings.rotationOrder, settings.rotationStart, events)
    expect(upcoming(settings.rotationOrder, state, 2)).toEqual(['gym3', 'sweetspot'])
  })
})
