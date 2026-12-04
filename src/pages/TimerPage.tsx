import { useEffect, useState } from 'react'
import { useSettings, useTemplates } from '../hooks/data'
import { Button, Card, NumberInput, PageHeader, Segmented, cx } from '../components/ui'
import { fmtClock, useCountdown } from '../components/RestTimer'

export default function TimerPage() {
  const [mode, setMode] = useState<'rest' | 'hold'>('rest')
  return (
    <div className="space-y-4">
      <PageHeader title="Timer" back />
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'rest', label: 'Satzpause' },
          { value: 'hold', label: 'Core halten' },
        ]}
      />
      {mode === 'rest' ? <RestTimer /> : <HoldTimer />}
    </div>
  )
}

function BigClock({ seconds, total, tone }: { seconds: number; total: number; tone: 'idle' | 'run' | 'done' | 'prep' }) {
  const pct = total ? (seconds / total) * 100 : 0
  return (
    <div
      className={cx(
        'relative flex aspect-square w-full max-w-xs items-center justify-center self-center rounded-full',
        tone === 'done' ? 'bg-emerald-600 text-white' : tone === 'prep' ? 'bg-amber-500 text-white' : 'bg-slate-200 dark:bg-slate-800',
      )}
      style={tone === 'run' ? { background: `conic-gradient(#22a4d4 ${pct}%, transparent ${pct}%)` } : undefined}
    >
      <div className={cx('absolute inset-3 rounded-full', tone === 'run' ? 'bg-slate-100 dark:bg-slate-950' : 'hidden')} />
      <span className="relative text-7xl font-bold tabular-nums">{fmtClock(seconds)}</span>
    </div>
  )
}

function RestTimer() {
  const settings = useSettings()
  const t = useCountdown()
  const [custom, setCustom] = useState<number>()
  const presets = [settings?.restTimerSec ?? 90, 120, 180]
  return (
    <Card>
      <div className="flex flex-col gap-4">
        <BigClock seconds={t.running || t.finished ? t.remaining : presets[0]} total={t.total} tone={t.finished ? 'done' : t.running ? 'run' : 'idle'} />
        {t.running || t.finished ? (
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="secondary" onClick={t.stop}>
              {t.finished ? 'Fertig' : 'Stopp'}
            </Button>
            <Button size="lg" onClick={() => t.start(t.total)}>
              Neu starten
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {[...new Set(presets)].map((s) => (
                <Button key={s} size="lg" onClick={() => t.start(s)}>
                  {fmtClock(s)}
                </Button>
              ))}
            </div>
            <div className="flex gap-2">
              <NumberInput value={custom} onChange={setCustom} suffix="s" placeholder="eigene Zeit" className="flex-1" />
              <Button variant="secondary" disabled={!custom} onClick={() => custom && t.start(custom)}>
                Start
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  )
}

function HoldTimer() {
  const templates = useTemplates()
  const holds = templates.flatMap((t) => t.core.filter((c) => c.mode === 'time').map((c) => ({ ...c, template: t.coreName })))
  const [seconds, setSeconds] = useState<number>(30)
  const [label, setLabel] = useState<string>('')
  const prep = useCountdown()
  const hold = useCountdown()
  const [phase, setPhase] = useState<'idle' | 'prep' | 'hold'>('idle')

  useEffect(() => {
    if (phase === 'prep' && prep.finished) {
      setPhase('hold')
      hold.start(seconds)
    }
  }, [phase, prep.finished, hold, seconds])

  const start = () => {
    setPhase('prep')
    prep.start(3)
  }
  const stop = () => {
    prep.stop()
    hold.stop()
    setPhase('idle')
  }

  const showing = phase === 'prep' ? prep.remaining : phase === 'hold' ? hold.remaining : seconds
  const tone = phase === 'prep' ? 'prep' : phase === 'hold' ? (hold.finished ? 'done' : 'run') : 'idle'

  return (
    <Card>
      <div className="flex flex-col gap-4">
        {label && <div className="text-center text-lg font-semibold">{label}</div>}
        <BigClock seconds={showing} total={phase === 'hold' ? seconds : 0} tone={tone} />
        {phase === 'prep' && <div className="text-center text-slate-500">Gleich geht’s los …</div>}
        {phase === 'idle' ? (
          <>
            <div className="grid grid-cols-4 gap-2">
              {[20, 30, 45, 60].map((s) => (
                <Button key={s} variant={seconds === s ? 'primary' : 'secondary'} onClick={() => setSeconds(s)}>
                  {s} s
                </Button>
              ))}
            </div>
            {holds.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {holds.map((h) => (
                  <Button
                    key={h.id}
                    size="sm"
                    variant={label === h.name ? 'primary' : 'secondary'}
                    onClick={() => {
                      setSeconds(h.target)
                      setLabel(h.name)
                    }}
                  >
                    {h.name} · {h.target} s
                  </Button>
                ))}
              </div>
            )}
            <Button size="lg" variant="success" onClick={start}>
              ▶ Start (3 s Vorlauf)
            </Button>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="secondary" onClick={stop}>
              {hold.finished ? 'Fertig' : 'Abbrechen'}
            </Button>
            <Button size="lg" onClick={start}>
              Nochmal
            </Button>
          </div>
        )}
      </div>
    </Card>
  )
}
