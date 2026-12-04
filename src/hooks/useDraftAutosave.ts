import { useCallback, useEffect, useRef } from 'react'
import { db } from '../db/db'
import { saveDraft, writeDraftBackup } from '../db/drafts'
import type { Draft, DraftId } from '../types'

interface Options<T> {
  id: DraftId
  /** Erst speichern, wenn etwas geändert wurde (oder ein Entwurf wiederhergestellt ist) */
  enabled: boolean
  data: T
  unitType: Draft['unitType']
  title: string
  route: string
  /** Startzeit eines wiederhergestellten Entwurfs */
  startedAt?: number
  debounceMs?: number
}

/**
 * Speichert einen Formularzustand laufend als Entwurf:
 * - nach jeder Änderung mit ~300 ms Verzögerung
 * - sofort nach `markImmediate()` (Klicks: Satz hinzufügen/löschen, Abhaken …) und bei `flush()` (blur)
 * - synchron bei `visibilitychange` (hidden) und `pagehide`
 */
export function useDraftAutosave<T>({ id, enabled, data, unitType, title, route, startedAt, debounceMs = 300 }: Options<T>) {
  const startedAtRef = useRef<number | undefined>(startedAt)
  const latest = useRef<Draft<T> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const immediate = useRef(false)
  const stopped = useRef(false)

  const build = useCallback((): Draft<T> => {
    startedAtRef.current ??= Date.now()
    return { id, status: 'in_progress', unitType, title, route, startedAt: startedAtRef.current, updatedAt: Date.now(), data }
  }, [id, unitType, title, route, data])

  const write = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (stopped.current || !latest.current) return
    const draft = { ...latest.current, updatedAt: Date.now() }
    saveDraft(db, draft as Draft).catch(() => {})
  }, [])

  // Bei jeder Änderung: verzögert (oder sofort nach einem Klick) speichern
  useEffect(() => {
    if (!enabled || stopped.current) return
    latest.current = build()
    if (immediate.current) {
      immediate.current = false
      write()
      return
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(write, debounceMs)
  }, [enabled, build, write, debounceMs])

  // App geht in den Hintergrund / wird beendet → synchron sichern
  useEffect(() => {
    const onHide = () => {
      if (!latest.current || stopped.current) return
      const draft = { ...latest.current, updatedAt: Date.now() } as Draft
      writeDraftBackup(draft) // synchron
      saveDraft(db, draft).catch(() => {})
    }
    const onVisibility = () => document.visibilityState === 'hidden' && onHide()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
      // Beim Verlassen der Maske ausstehende Änderungen nicht verlieren
      if (timer.current) write()
    }
  }, [write])

  return {
    /** Nächste Änderung sofort statt verzögert speichern */
    markImmediate: () => {
      immediate.current = true
    },
    /** Aktuellen Stand sofort speichern (z. B. bei blur) */
    flush: () => {
      if (timer.current) write()
    },
    /** Vor Speichern/Verwerfen: keine weiteren Entwurfs-Schreibvorgänge */
    stop: () => {
      stopped.current = true
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
    },
    startedAt: startedAtRef.current,
  }
}
