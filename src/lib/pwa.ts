import { registerSW } from 'virtual:pwa-register'
import { useSyncExternalStore } from 'react'
import { db } from '../db/db'

/**
 * Neue Versionen sicher ankommen lassen (iOS hält Home-Screen-Apps lange im Speicher):
 * - beim Wechsel in den Vordergrund und stündlich nach einem Update suchen
 * - wartet eine neue Version: beim nächsten Wechsel in den Vordergrund sofort aktivieren und neu laden,
 *   außer es läuft gerade eine Eingabe (Entwurf oder fokussiertes Feld) – dann ein kleiner Hinweis
 */
let waiting = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

let update: ((reload?: boolean) => Promise<void>) | undefined

async function busy(): Promise<boolean> {
  const el = document.activeElement
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return true
  try {
    return (await db.drafts.count()) > 0
  } catch {
    return true
  }
}

export function applyUpdate() {
  void update?.(true)
}

export function startPwa() {
  if (!('serviceWorker' in navigator)) return
  update = registerSW({
    immediate: true,
    onNeedRefresh() {
      waiting = true
      emit()
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => reg.update().catch(() => {})
      setInterval(check, 60 * 60 * 1000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return
        if (waiting) {
          busy().then((b) => {
            if (!b) applyUpdate()
          })
        } else check()
      })
    },
  })
}

export function useUpdateWaiting() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => waiting,
  )
}
