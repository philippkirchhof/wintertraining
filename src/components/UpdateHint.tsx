import { applyUpdate, useUpdateWaiting } from '../lib/pwa'

/** Kleiner Hinweis oben, wenn eine neue Version wartet und gerade nicht automatisch neu geladen werden kann */
export function UpdateHint() {
  const waiting = useUpdateWaiting()
  if (!waiting) return null
  return (
    <button
      type="button"
      onClick={applyUpdate}
      className="update-hint press fixed inset-x-0 top-[calc(var(--safe-t)+8px)] z-50 mx-auto flex w-max max-w-[calc(100%-32px)] items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-ink"
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-mint" aria-hidden />
      Neue Version – tippen zum Laden
    </button>
  )
}
