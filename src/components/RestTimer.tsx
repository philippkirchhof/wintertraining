import { useEffect, useRef, useState } from 'react'
import { Button, cx } from './ui'
import './restFill.css'

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    osc.connect(gain)
    gain.connect(ctx.destination)
    gain.gain.setValueAtTime(0.3, ctx.currentTime)
    osc.start()
    osc.stop(ctx.currentTime + 0.4)
  } catch {
    /* kein Audio verfügbar */
  }
  navigator.vibrate?.([200, 100, 200])
}

export const fmtClock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`

/** Countdown, robust gegen Hintergrund-Tabs (rechnet mit Endzeitpunkt) */
export function useCountdown() {
  const [endAt, setEndAt] = useState<number | null>(null)
  const [total, setTotal] = useState(0)
  const [now, setNow] = useState(Date.now())
  const fired = useRef(false)

  useEffect(() => {
    if (!endAt) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [endAt])

  const remaining = endAt ? Math.max(0, Math.ceil((endAt - now) / 1000)) : 0
  useEffect(() => {
    if (endAt && remaining === 0 && !fired.current) {
      fired.current = true
      beep()
    }
  }, [endAt, remaining])

  return {
    running: endAt !== null && remaining > 0,
    finished: endAt !== null && remaining === 0,
    remaining,
    total,
    /** 0…1, fein aufgelöst (alle 250 ms) für die Bildschirmfüllung */
    progress: endAt && total > 0 ? Math.min(1, Math.max(0, 1 - (endAt - now) / (total * 1000))) : 0,
    /** Startzeitpunkt der laufenden Pause, ändert sich bei jedem Neustart */
    runId: endAt,
    start: (sec: number) => {
      fired.current = false
      setTotal(sec)
      setNow(Date.now())
      setEndAt(Date.now() + sec * 1000)
    },
    stop: () => setEndAt(null),
  }
}

/**
 * Ganzer Bildschirm füllt sich während der Pause linear von unten in der Farbe der Einheit (--sel).
 * Am Ende blinkt die Fläche ein paar Mal und bleibt dann gefüllt, bis die Pause beendet wird.
 * Liegt als Tönung über dem Inhalt (durchlässig für Finger), unter Timer-Leiste und Tab-Leiste.
 */
export function RestFill({ t }: { t: ReturnType<typeof useCountdown> }) {
  if (!t.running && !t.finished) return null
  return (
    <div aria-hidden className="rest-fill" key={t.runId ?? 0}>
      <div className={cx('rest-fill-level', t.finished && 'is-done')} style={{ transform: `scaleY(${t.finished ? 1 : t.progress})` }} />
    </div>
  )
}

/** Balken, der sich mit der Pause farbig füllt, Marken bei jeder vollen Minute */
export function RestBar({ elapsed, total }: { elapsed: number; total: number }) {
  const pct = total > 0 ? Math.min(100, (elapsed / total) * 100) : 0
  const ticks = Array.from({ length: Math.max(0, Math.floor((total - 1) / 60)) }, (_, i) => ((i + 1) * 60 * 100) / total)
  return (
    <div
      className="well relative h-3 overflow-hidden rounded-[3px]"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={elapsed}
      aria-label="Satzpause"
    >
      <div
        className="absolute inset-y-0 left-0 bg-[linear-gradient(90deg,color-mix(in_srgb,var(--sel,var(--z2))_55%,transparent),var(--sel,var(--mint)))] transition-[width] duration-300 ease-linear"
        style={{ width: `${pct}%` }}
      />
      {ticks.map((t) => (
        <span key={t} className="absolute inset-y-0 z-[1] w-0.5 bg-[rgba(4,6,5,0.6)]" style={{ left: `${t}%` }} />
      ))}
    </div>
  )
}

/** Satzpausen-Timer für die Gym-Eingabe: große Ziffern, Balken füllt sich */
export function RestTimerBar({ defaultSec = 180 }: { defaultSec?: number }) {
  const t = useCountdown()
  // daneben eine kürzere Pause (2:00); ist die Standardpause selbst 2:00, dann 3:00
  const alt = defaultSec === 120 ? 180 : 120
  const active = t.running || t.finished
  return (
    <>
      <RestFill t={t} />
      <div data-no-draft className="fixed inset-x-0 z-20 px-3" style={{ bottom: 'calc(var(--nav-space) + 8px)' }}>
        <div className={cx('rest-bar mx-auto max-w-2xl rounded-xl p-2.5', t.finished ? 'key-mint' : 'glass')}>
          {active ? (
            <>
              <div className="flex items-end gap-3">
                <span className="font-display text-[3.4rem] leading-[0.85] font-extrabold [font-stretch:66%]" aria-live="polite">
                  {fmtClock(t.finished ? t.total : t.total - t.remaining)}
                </span>
                <div className={cx('mb-0.5 flex-1 text-[13px] leading-tight font-medium', t.finished ? 'text-[#0a1d19]' : 'text-ink-soft')}>
                  {t.finished ? 'Pause vorbei' : `Satzpause · noch ${fmtClock(t.remaining)}`}
                  <br />
                  Ziel {fmtClock(t.total)}
                </div>
                <Button
                  size="sm"
                  variant={t.finished ? 'secondary' : 'secondary'}
                  className={cx(t.finished && 'bg-[#0a1d19] text-[var(--sel,var(--mint))]')}
                  onClick={t.stop}
                >
                  {t.finished ? 'Weiter geht’s' : 'Stopp'}
                </Button>
              </div>
              {!t.finished && (
                <div className="mt-3">
                  <RestBar elapsed={t.total - t.remaining} total={t.total} />
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--sel,var(--mint))]" aria-hidden>
                <svg
                  viewBox="0 0 24 24"
                  width="24"
                  height="24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 8v5l3 2M9.5 3h5M12 21a8 8 0 1 0 0-16a8 8 0 0 0 0 16" />
                </svg>
              </span>
              <Button size="sm" variant="secondary" className="flex-1" onClick={() => t.start(defaultSec)}>
                Pause {fmtClock(defaultSec)}
              </Button>
              <Button size="sm" variant="secondary" className="flex-1" onClick={() => t.start(alt)}>
                {fmtClock(alt)}
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
