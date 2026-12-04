import type { WintertrainingDB } from './db'
import type { Draft, DraftId } from '../types'

/**
 * Entwürfe laufender Einheiten.
 *
 * iOS beendet eine PWA im Hintergrund gern und lädt sie beim Entsperren neu. Damit dabei keine Eingaben
 * verloren gehen, wird der Formularzustand laufend als Entwurf gespeichert:
 * - in IndexedDB (Tabelle `drafts`, inkl. Fotos) – asynchron
 * - zusätzlich synchron in localStorage (ohne Fotos), damit auch ein Sichern beim Wegwischen/Sperren
 *   (`pagehide`, `visibilitychange`) garantiert durchkommt.
 * Beim Laden gewinnt der neuere der beiden Stände.
 */

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const backupKey = (id: DraftId) => `wt-draft-${id}`

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/** Synchrones Sichern in localStorage (Blobs/Fotos werden weggelassen) */
export function writeDraftBackup(draft: Draft, storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return
  try {
    storage.setItem(
      backupKey(draft.id),
      JSON.stringify(draft, (_k, v) => (v instanceof Blob ? undefined : v)),
    )
  } catch {
    /* Speicher voll o. Ä. – IndexedDB ist die Hauptablage */
  }
}

function readDraftBackup<T>(id: DraftId, storage: StorageLike | null): Draft<T> | undefined {
  if (!storage) return undefined
  try {
    const raw = storage.getItem(backupKey(id))
    return raw ? (JSON.parse(raw) as Draft<T>) : undefined
  } catch {
    return undefined
  }
}

export async function saveDraft(database: WintertrainingDB, draft: Draft, storage: StorageLike | null = defaultStorage()): Promise<void> {
  writeDraftBackup(draft, storage)
  await database.drafts.put(draft)
}

export async function loadDraft<T = unknown>(
  database: WintertrainingDB,
  id: DraftId,
  storage: StorageLike | null = defaultStorage(),
): Promise<Draft<T> | undefined> {
  const stored = (await database.drafts.get(id)) as Draft<T> | undefined
  const backup = readDraftBackup<T>(id, storage)
  if (backup && (!stored || backup.updatedAt > stored.updatedAt)) {
    // localStorage ist neuer (z. B. beim Sperren nur dort angekommen) → Fotos aus IndexedDB übernehmen
    const photos = (stored?.data as { photos?: unknown } | undefined)?.photos
    return photos !== undefined ? { ...backup, data: { ...backup.data, photos } } : backup
  }
  return stored
}

export async function discardDraft(database: WintertrainingDB, id: DraftId, storage: StorageLike | null = defaultStorage()): Promise<void> {
  storage?.removeItem(backupKey(id))
  await database.drafts.delete(id)
}

/** Entwurf abschließen: Eintrag schreiben und Entwurf löschen, beides in einer Transaktion */
export async function finishDraft<R>(
  database: WintertrainingDB,
  id: DraftId,
  write: () => Promise<R>,
  storage: StorageLike | null = defaultStorage(),
): Promise<R> {
  const result = await database.transaction('rw', database.tables, async () => {
    const r = await write()
    await database.drafts.delete(id)
    return r
  })
  storage?.removeItem(backupKey(id))
  return result
}

export function clearDraftBackups(storage: StorageLike | null = defaultStorage()) {
  storage?.removeItem(backupKey('session'))
  storage?.removeItem(backupKey('body'))
}

export function formatTime(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
