import type { WintertrainingDB } from './db'
import { clearDraftBackups } from './drafts'
import { SEED_PHASES, SEED_TEMPLATES, SEED_WORKOUTS, seedSettings } from './seedData'

/** Legt beim ersten Start die Startdaten an. Gibt true zurück, wenn geseedet wurde. */
export async function seedIfEmpty(database: WintertrainingDB, now = Date.now()): Promise<boolean> {
  return database.transaction(
    'rw',
    [database.settings, database.ftpEntries, database.bodyEntries, database.phases, database.bikeWorkouts, database.gymTemplates],
    async () => {
      if (await database.settings.get('app')) return false
      await database.settings.put(seedSettings(now))
      await database.ftpEntries.add({ date: '2026-10-24', ftp: 218, testType: 'ramp', app: 'zwift', note: 'Startwert' })
      await database.bodyEntries.add({ date: '2026-11-30', weight: 98, measurements: {} })
      await database.phases.bulkAdd(SEED_PHASES.map((p) => ({ ...p })))
      await database.bikeWorkouts.bulkAdd(SEED_WORKOUTS.map((w) => structuredClone(w)))
      await database.gymTemplates.bulkAdd(SEED_TEMPLATES.map((t) => structuredClone(t)))
      return true
    },
  )
}

export async function resetAll(database: WintertrainingDB): Promise<void> {
  await database.transaction('rw', database.tables, async () => {
    await Promise.all(database.tables.map((t) => t.clear()))
  })
  clearDraftBackups()
  await seedIfEmpty(database)
}
