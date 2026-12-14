import { useEffect, useState } from 'react'
import { useSettings, useTemplates } from '../hooks/data'
import { Button, Card, NumberInput, PageHeader, Segmented, cx } from '../components/ui'
import { RestBar, RestFill, fmtClock, useCountdown } from '../components/RestTimer'

export default function TimerPage() {
  const [mode, setMode] = useState<'rest' | 'hold'>('rest')
  return (
    <div className="space-y-4">
      <PageHeader title="Timer" back tone="gym" />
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

/** Große Ziffern; bei laufender Pause füllt sich darunter der Balken */
function BigClock({ seconds, total, tone }: { seconds: number; total: number; tone: 'idle' | 'run' | 'done' | 'prep' }) {
  return (
    <div className={cx('rounded-xl p-5', tone === 'done' ? 'key-mint' : tone === 'prep' ? 'bg-warn text-[#1d1405]' : 'well')}>
      <div className="font-display text-center text-[clamp(5rem,30vw,8rem)] leading-[0.85] font-extrabold tabular-nums [font-stretch:66%]" aria-live="polite">
        {fmtClock(seconds)}
      </div>
      {tone === 'run' && total > 0 && (
        <div className="mt-4">
          <RestBar elapsed={total - seconds} total={total} />
        </div>
      )}
    </div>
  )
}

function RestTimer() {
  const settings = useSettings()
  const t = useCountdown()
  const [custom, setCustom] = useState<number>()
  // Standardpause zuerst, dann 2:00 und 3:00 (doppelte fallen weg, 1:30 rückt nach)
  const presets = [...new Set([settings?.restTimerSec ?? 180, 120, 180, 90])].slice(0, 3)
  return (
    <>
      <RestFill t={t} />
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
    </>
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
