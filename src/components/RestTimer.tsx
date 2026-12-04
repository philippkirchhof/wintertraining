import { useEffect, useRef, useState } from 'react'
import { Button, cx } from './ui'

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
    start: (sec: number) => {
      fired.current = false
      setTotal(sec)
      setNow(Date.now())
      setEndAt(Date.now() + sec * 1000)
    },
    stop: () => setEndAt(null),
  }
}

/** Kompakter Satzpausen-Timer für die Gym-Eingabe */
export function RestTimerBar({ defaultSec = 90 }: { defaultSec?: number }) {
  const t = useCountdown()
  return (
    <div data-no-draft className="fixed inset-x-0 z-20 px-4" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 84px)' }}>
      <div
        className={cx(
          'mx-auto flex max-w-2xl items-center gap-2 rounded-2xl p-2 shadow-lg ring-1',
          t.finished ? 'bg-emerald-600 text-white ring-emerald-700' : 'bg-white ring-slate-200 dark:bg-slate-800 dark:ring-slate-700',
        )}
      >
        <span className="w-20 pl-2 text-2xl font-bold tabular-nums">{t.running || t.finished ? fmtClock(t.remaining) : '⏱'}</span>
        {t.running || t.finished ? (
          <Button size="sm" variant="secondary" className="flex-1" onClick={t.stop}>
            {t.finished ? 'Weiter geht’s' : 'Stopp'}
          </Button>
        ) : (
          <>
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => t.start(defaultSec)}>
              Pause {fmtClock(defaultSec)}
            </Button>
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => t.start(120)}>
              2:00
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
