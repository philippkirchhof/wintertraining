import type { WintertrainingDB } from '../db/db'
import { loadDraft } from '../db/drafts'

const KEY = 'wt-last-route'
/** Nur „frische" Screens wiederherstellen; wer die App Tage später öffnet, landet auf „Heute" */
const MAX_AGE_MS = 3 * 60 * 60 * 1000

export function rememberRoute(route: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ route, at: Date.now() }))
  } catch {
    /* privates Surfen o. Ä. */
  }
}

function lastRoute(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { route: string; at: number } | null
    return v && Date.now() - v.at < MAX_AGE_MS ? v.route : null
  } catch {
    return null
  }
}

/**
 * Beim App-Start (iOS lädt die PWA nach dem Entsperren oft komplett neu):
 * 1. laufende Einheit → zurück in die Eintragsmaske
 * 2. angefangene Körper-Messung → Körper-Screen
 * 3. sonst der zuletzt offene Screen
 * Greift nur, wenn die App auf der Startseite startet (kein anderer Pfad in der URL).
 */
export async function restoreStartRoute(database: WintertrainingDB) {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash && hash !== '/') return
  const session = await loadDraft(database, 'session')
  const body = session ? undefined : await loadDraft(database, 'body')
  const target = session?.route ?? (body ? '/koerper' : lastRoute())
  if (target && target !== '/') history.replaceState(null, '', `#${target}`)
}
