import { db } from './db'
import type { ISODate, RecoveryCheck, Session, Settings, SlotKey } from '../types'

export async function saveSession(session: Session): Promise<number> {
  if (session.id) {
    await db.sessions.put(session)
    return session.id
  }
  return (await db.sessions.add({ ...session, createdAt: session.createdAt || Date.now() })) as number
}

export async function deleteSession(id: number) {
  await db.transaction('rw', db.sessions, db.photos, async () => {
    await db.photos.where('sessionId').equals(id).delete()
    await db.sessions.delete(id)
  })
}

export async function logRestDay(date: ISODate, note?: string) {
  await db.sessions.add({ date, createdAt: Date.now(), kind: 'rest', context: 'extra', note })
}

export async function skipSlot(date: ISODate, slotKey: SlotKey) {
  await db.rotationActions.add({ date, createdAt: Date.now(), type: 'skip', slotKey })
}

export async function swapNext(date: ISODate) {
  await db.rotationActions.add({ date, createdAt: Date.now(), type: 'swap' })
}

/** Kachel verschoben: Einheit an Position `from` der Vorschau kommt an Position `to` */
export async function moveSlot(date: ISODate, from: number, to: number) {
  await db.rotationActions.add({ date, createdAt: Date.now(), type: 'move', from, to })
}

/** Letzte Rotations-Aktion (Überspringen/Tauschen) rückgängig machen */
export async function undoLastAction() {
  const last = await db.rotationActions.orderBy('createdAt').last()
  if (last?.id) await db.rotationActions.delete(last.id)
  return last
}

export async function updateSettings(patch: Partial<Settings>) {
  await db.settings.update('app', patch)
}

export async function addRecoveryCheck(check: Omit<RecoveryCheck, 'id' | 'createdAt'>) {
  await db.recoveryChecks.add({ ...check, createdAt: Date.now() })
}

export async function addPhoto(blob: Blob, date: ISODate, kind: 'progress' | 'session', sessionId?: number) {
  return (await db.photos.add({ blob, date, kind, sessionId })) as number
}
