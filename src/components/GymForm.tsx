import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ExerciseStack, type StackHandle, type StackItem } from './ExerciseStack'
import type { GymData, GymTemplate, LoggedCore, MuscleGroup, Session } from '../types'
import { NumberInput, TextInput, cx } from './ui'
import { Icon } from './icons'
import { lastPerformance, summarizeSets, fmtKg } from '../logic/gym'

/** Bearbeitungszustand: Felder dürfen leer sein */
export interface EditSet {
  weight?: number
  reps?: number
  rir?: number
}
export interface EditExercise {
  name: string
  templateExerciseId?: string
  replacedFrom?: string
  muscles: MuscleGroup[]
  sets: EditSet[]
  note?: string
  target?: string
  alternatives: string[]
  optional?: boolean
  superset?: string
}
export interface GymFormState {
  templateKey: string
  templateName: string
  exercises: EditExercise[]
  coreName: string
  core: LoggedCore[]
  durationMin?: number
  deload?: boolean
}

export function gymFromTemplate(t: GymTemplate, deload = false): GymFormState {
  return {
    templateKey: t.key,
    templateName: t.name,
    deload,
    coreName: t.coreName,
    exercises: t.exercises.map((e) => ({
      name: e.name,
      templateExerciseId: e.id,
      muscles: e.muscles,
      alternatives: e.alternatives,
      optional: e.optional,
      superset: e.superset,
      target: `${deload ? 2 : e.sets}×${e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}${e.perSide ? '/Bein' : ''}`,
      sets: Array.from({ length: deload ? Math.min(2, e.sets) : e.sets }, () => ({})),
    })),
    core: t.core.map((c) => ({
      itemId: c.id,
      name: `${c.name} – ${c.sets}× ${c.target}${c.mode === 'time' ? ' s' : ' Wdh'}`,
      mode: c.mode,
      done: false,
      value: c.target,
    })),
  }
}

export function gymFromSession(g: GymData, template?: GymTemplate): GymFormState {
  return {
    templateKey: g.templateKey,
    templateName: g.templateName,
    deload: g.deload,
    durationMin: g.durationMin,
    coreName: template?.coreName ?? 'Core',
    exercises: g.exercises.map((e) => {
      const te = template?.exercises.find((x) => x.id === e.templateExerciseId)
      return {
        ...e,
        alternatives: te ? [te.name, ...te.alternatives].filter((n) => n !== e.name) : [],
        target: te ? `${te.sets}×${te.repMin === te.repMax ? te.repMin : `${te.repMin}–${te.repMax}`}` : undefined,
        superset: te?.superset,
      }
    }),
    core: g.core,
  }
}

export function gymDataFromState(s: GymFormState): GymData {
  return {
    templateKey: s.templateKey,
    templateName: s.templateName,
    deload: s.deload,
    durationMin: s.durationMin,
    core: s.core,
    exercises: s.exercises
      .map((e) => ({
        name: e.name,
        templateExerciseId: e.templateExerciseId,
        replacedFrom: e.replacedFrom,
        muscles: e.muscles,
        note: e.note || undefined,
        sets: e.sets.filter((x) => x.reps && x.reps > 0).map((x) => ({ weight: x.weight ?? 0, reps: x.reps!, ...(x.rir !== undefined ? { rir: x.rir } : {}) })),
      }))
      .filter((e) => e.sets.length > 0 || e.note),
  }
}

type Step = 'done' | 'current' | 'open'

const nn = (i: number) => String(i + 1).padStart(2, '0')

/** Fortschritt im Kartenkopf: „01 / 07“ und schmale schräge Segmente (antippbar zum Springen) */
function Progress({ steps, index, onJump }: { steps: Step[]; index: number; onJump: (i: number) => void }) {
  return (
    <div className="mb-2.5 flex items-center gap-3">
      <div className="flex flex-1 gap-1">
        {steps.map((st, i) => (
          <button key={i} type="button" aria-label={`Zu Übung ${i + 1}`} className="-my-5 flex flex-1 py-5" onClick={() => onJump(i)}>
            <span className={cx('log-seg', st === 'done' && 'log-seg-done', st === 'current' && 'log-seg-current')} />
          </button>
        ))}
      </div>
      <span className="shrink-0 font-display text-[15px] font-bold text-ink-soft tabular-nums [font-stretch:72%]">
        <span className="text-(--sel)">{nn(index)}</span> / {String(steps.length).padStart(2, '0')}
      </span>
    </div>
  )
}

/** Übung erledigt: mindestens ein Satz, alle mit Wiederholungen */
const isDone = (ex: EditExercise) => ex.sets.length > 0 && ex.sets.every((s) => s.reps !== undefined && s.reps > 0)

function doneSummary(ex: EditExercise) {
  const sets = ex.sets.filter((s) => s.reps).map((s) => ({ reps: s.reps ?? 0, weight: s.weight ?? 0 }))
  if (!sets.length) return '–'
  return summarizeSets(sets)
}

/** nächste offene Übung nach `from`, sonst einfach die nächste Karte */
function nextOpen(done: boolean[], from: number): number {
  for (let i = from + 1; i < done.length; i++) if (!done[i]) return i
  return from + 1
}

/** Nur neu zeichnen, wenn sich diese Karte wirklich ändert (Rückrufe laufen über Refs im Elternteil) */
const ExerciseCard = memo(
  ExerciseCardImpl,
  (a, b) => a.ex === b.ex && a.front === b.front && a.stepsKey === b.stepsKey && a.nx === b.nx && a.sessions === b.sessions && a.index === b.index,
)

const KG_STEP = 2.5
const round = (v: number, step: number) => Math.round(v / step) * step
/** kleinste Wiederholungszahl aus dem Ziel („3×8–10“ → 8) */
const targetReps = (t?: string) => {
  const m = t?.match(/×(\d+)/)
  return m ? Number(m[1]) : undefined
}
const setDone = (s: EditSet) => s.reps !== undefined && s.reps > 0
/** erster offener Satz, sonst = Anzahl (alles erledigt) */
const firstOpen = (sets: EditSet[]) => {
  const i = sets.findIndex((s) => !setDone(s))
  return i === -1 ? sets.length : i
}

/** Große Zahl mit −/+ daneben; die Zahl selbst ist auch zum Tippen da */
function Stepper({
  label,
  value,
  step,
  onChange,
  small,
}: {
  label: string
  value: number | undefined
  step: number
  onChange: (v: number | undefined) => void
  small?: boolean
}) {
  const bump = (d: number) => onChange(Math.max(0, round((value ?? 0) + d, step)))
  return (
    // lange Werte („122,5“) etwas kleiner, damit die Zahl nie abgeschnitten wird
    <div className={cx('set-stepper', small && 'set-stepper-sm', String(value ?? '').length >= 4 && 'is-long')}>
      <button type="button" className="set-step press" aria-label={`${label} weniger`} onClick={() => bump(-step)}>
        −
      </button>
      <div className="min-w-0 flex-1">
        <NumberInput className="set-value" value={value} step={step < 1 || step % 1 ? 0.5 : 1} placeholder="–" onChange={onChange} />
        <div className="set-unit">{label}</div>
      </div>
      <button type="button" className="set-step press" aria-label={`${label} mehr`} onClick={() => bump(step)}>
        +
      </button>
    </div>
  )
}

function ExerciseCardImpl({
  ex,
  index,
  front,
  onChange,
  sessions,
  excludeId,
  steps,
  nextLabel,
  onNext,
  onJump,
}: {
  ex: EditExercise
  index: number
  front: boolean
  stepsKey: string
  nx: number
  onChange: (e: EditExercise) => void
  sessions: Session[]
  excludeId?: number
  steps: Step[]
  nextLabel: ReactNode
  onNext: () => void
  onJump: (i: number) => void
}) {
  const [showRir, setShowRir] = useState(ex.sets.some((s) => s.rir !== undefined))
  const [showNote, setShowNote] = useState(!!ex.note)
  const last = lastPerformance(sessions, ex.name, excludeId)
  const lastSets = last?.exercise.sets ?? []
  const n = ex.sets.length

  // Satz für Satz: der aktuelle Satz steht groß in der Mitte, erledigte Sätze als Chips darüber
  const [cur, setCur] = useState(() => firstOpen(ex.sets))
  const editing = cur < n
  /** Vorschlag: gespeicherter Wert, sonst voriger Satz heute, sonst letztes Mal, sonst Ziel */
  const suggest = (i: number): EditSet => {
    const s = ex.sets[i] ?? {}
    const prev = ex.sets[i - 1]
    const lt = lastSets[i] ?? lastSets[0]
    return {
      weight: s.weight ?? prev?.weight ?? lt?.weight,
      reps: s.reps ?? prev?.reps ?? lt?.reps ?? targetReps(ex.target),
      rir: s.rir ?? prev?.rir,
    }
  }
  const [draft, setDraft] = useState<EditSet>(() => suggest(cur))
  const pick = (i: number) => {
    setCur(i)
    setDraft(suggest(i))
    setExpanded(false)
  }
  // ab 5 Sätzen: ältere erledigte Sätze als ein Chip („3 Sätze ✓“), Antippen zeigt alle
  const [expanded, setExpanded] = useState(false)
  const doneIdx = ex.sets.flatMap((s, i) => (setDone(s) && i !== cur ? [i] : []))
  const bundled = new Set(n >= 5 && !expanded && doneIdx.length > 1 ? doneIdx.slice(0, -1) : [])
  const advanceTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(advanceTimer.current), [])

  const confirm = () => {
    if (!editing || !draft.reps) return
    const wasDone = setDone(ex.sets[cur])
    const sets = ex.sets.map((s, j) =>
      j === cur ? { ...s, weight: draft.weight, reps: draft.reps, ...(showRir && draft.rir !== undefined ? { rir: draft.rir } : {}) } : s,
    )
    onChange({ ...ex, sets })
    navigator.vibrate?.(10)
    setExpanded(false)
    const nextI = firstOpen(sets)
    setCur(nextI)
    if (nextI < sets.length) {
      // nächster Satz: Vorschlag aus dem eben bestätigten
      const lt = lastSets[nextI] ?? lastSets[0]
      setDraft({ weight: sets[nextI].weight ?? draft.weight ?? lt?.weight, reps: sets[nextI].reps ?? draft.reps, rir: sets[nextI].rir ?? draft.rir })
    } else if (!wasDone) {
      // letzter offener Satz bestätigt: kurz zeigen, dann zur nächsten Übung (nicht nach dem Bearbeiten eines Chips)
      advanceTimer.current = window.setTimeout(onNext, 420)
    }
  }

  return (
    <div className="set-card flex h-full flex-col">
      <Progress steps={steps} index={index} onJump={onJump} />
      <div className="flex items-start gap-3">
        <span className="log-num log-num-solid mt-0.5">{nn(index)}</span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg leading-tight font-semibold tracking-[-0.01em] text-ink">{ex.name}</h3>
          <div className="mt-1.5 flex items-center gap-x-2 overflow-hidden whitespace-nowrap">
            {ex.target && <span className="log-chip log-chip-sm shrink-0">Ziel {ex.target}</span>}
            {ex.superset && <span className="log-chip log-chip-sm log-chip-quiet shrink-0">Supersatz {ex.superset}</span>}
            {ex.optional && <span className="log-chip log-chip-sm log-chip-quiet shrink-0">optional</span>}
            <span className="truncate text-[13px] text-ink-soft">
              {last ? (
                <>
                  zuletzt <strong className="font-semibold text-ink">{summarizeSets(lastSets)}</strong>
                </>
              ) : ex.replacedFrom ? (
                `statt ${ex.replacedFrom}`
              ) : (
                'erstes Mal'
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Mitte: Satz-Label und erledigte Sätze als Chips (antippen = bearbeiten), darunter der aktuelle Satz groß */}
      <div className="set-mid flex min-h-0 flex-1 flex-col [justify-content:safe_center]">
        {showNote ? (
          <TextInput
            className="mb-2 !min-h-9 !text-sm"
            value={ex.note ?? ''}
            placeholder="Notiz zur Übung"
            onChange={(e) => onChange({ ...ex, note: e.target.value })}
          />
        ) : null}
        <div className="set-chips mb-2">
          {editing && <span className="log-chip log-chip-sm log-chip-quiet">{n >= 5 ? `Satz ${cur + 1}/${n}` : `Satz ${cur + 1} von ${n}`}</span>}
          {bundled.size > 0 && (
            <button
              type="button"
              className="log-chip log-chip-sm set-chip"
              aria-label={`${bundled.size} erledigte Sätze zeigen`}
              onClick={() => setExpanded(true)}
            >
              {bundled.size} Sätze
              <Icon name="check" size={13} />
            </button>
          )}
          {ex.sets.map((s, i) =>
            setDone(s) && !bundled.has(i) ? (
              <button
                key={i}
                type="button"
                aria-pressed={i === cur}
                className={cx('log-chip log-chip-sm set-chip', i === cur && 'set-chip-on')}
                onClick={() => pick(i)}
              >
                {/* Wdh × kg; die Einheit steht schon unter dem Feld, so passen mehr Sätze in eine Zeile */}
                {s.weight ? `${s.reps}×${fmtKg(s.weight)}` : `${s.reps} Wdh`}
                <Icon name="check" size={13} />
              </button>
            ) : null,
          )}
        </div>
        {editing ? (
          <div key={cur} className={cx('set-in grid gap-2', showRir ? 'grid-cols-[1fr_1fr_0.72fr]' : 'grid-cols-2')}>
            <Stepper label="Wdh" value={draft.reps} step={1} onChange={(v) => setDraft((d) => ({ ...d, reps: v }))} />
            <Stepper label="kg" value={draft.weight} step={KG_STEP} onChange={(v) => setDraft((d) => ({ ...d, weight: v }))} />
            {showRir && <Stepper small label="RIR" value={draft.rir} step={1} onChange={(v) => setDraft((d) => ({ ...d, rir: v }))} />}
          </div>
        ) : (
          <div key="done" className="set-in flex items-center gap-2 font-display text-[26px] font-extrabold text-(--sel) [font-stretch:72%]">
            <Icon name="check" size={24} />
            {doneSummary(ex)}
          </div>
        )}
      </div>

      <div className="set-cta">
        {editing ? (
          <button
            type="button"
            className="log-cta press flex min-h-12 w-full items-center justify-center gap-2 text-[16px] font-bold"
            disabled={!draft.reps}
            onClick={confirm}
          >
            Satz
            <Icon name="check" size={20} />
          </button>
        ) : (
          <button
            type="button"
            className="log-cta press flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left text-[15px] font-bold"
            onClick={onNext}
            tabIndex={front ? 0 : -1}
          >
            <span className="truncate">{nextLabel}</span>
            <Icon name="chevron" size={18} className="shrink-0" />
          </button>
        )}
      </div>

      {/* leise Textknöpfe in einer Zeile */}
      <div className="set-quiet flex items-center justify-between gap-3">
        <button
          type="button"
          className="min-h-9 text-sm font-semibold text-(--sel)"
          onClick={() => {
            const prev = ex.sets[n - 1]
            const sets = [...ex.sets, prev ? { weight: prev.weight } : {}]
            onChange({ ...ex, sets })
            // offene Sätze zuerst: nur wenn alle erledigt sind, springt die Eingabe auf den neuen Satz
            if (editing) return
            setCur(n)
            setDraft({ weight: prev?.weight ?? draft.weight, reps: prev?.reps ?? draft.reps })
          }}
        >
          + Satz
        </button>
        <button
          type="button"
          className="min-h-9 text-sm font-semibold text-ink-soft disabled:opacity-40"
          disabled={n <= 1}
          onClick={() => {
            // den gerade gezeigten (bzw. letzten) Satz entfernen
            const k = editing ? cur : n - 1
            const sets = ex.sets.filter((_, j) => j !== k)
            onChange({ ...ex, sets })
            const f = firstOpen(sets)
            setCur(f)
            setDraft(suggest(Math.min(f, sets.length - 1)))
          }}
        >
          − Satz
        </button>
        <button
          type="button"
          aria-pressed={showRir}
          className={cx('min-h-9 text-sm font-semibold', showRir ? 'text-ink' : 'text-ink-soft')}
          onClick={() => setShowRir(!showRir)}
        >
          RIR
        </button>
        <button
          type="button"
          aria-pressed={showNote}
          className={cx('min-h-9 text-sm font-semibold', showNote ? 'text-ink' : 'text-ink-soft')}
          onClick={() => setShowNote(!showNote)}
        >
          Notiz
        </button>
        {ex.alternatives.length > 0 ? (
          <label className="relative min-h-9 content-center text-sm font-semibold text-ink-soft">
            Tauschen
            <select
              value=""
              aria-label="Durch Alternative ersetzen"
              onChange={(e) => {
                const name = e.target.value
                if (!name) return
                const original = ex.replacedFrom ?? ex.name
                const alternatives = [ex.name, ...ex.alternatives.filter((a) => a !== name)]
                onChange({ ...ex, name, replacedFrom: name === original ? undefined : original, alternatives })
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              <option value="">Durch Alternative ersetzen …</option>
              {ex.alternatives.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span />
        )}
      </div>
    </div>
  )
}

export function GymForm({
  value,
  onChange,
  sessions,
  excludeId,
  finale,
}: {
  value: GymFormState
  onChange: (v: GymFormState) => void
  sessions: Session[]
  excludeId?: number
  /** letzte Karte im Rad: „Wie war’s?“ und Speichern */
  finale: ReactNode
}) {
  const done = value.exercises.map(isDone)
  const n = value.exercises.length
  const coreIdx = n
  const [active, setActive] = useState(() => {
    const first = done.findIndex((d) => !d)
    return first === -1 ? coreIdx : first
  })
  const stack = useRef<StackHandle>(null)
  const latest = useRef({ value, active })
  latest.current = { value, active }

  const go = useCallback((i: number) => stack.current?.slideTo(i), [])
  const advance = () => {
    const { value: v, active: a } = latest.current
    go(a < v.exercises.length ? nextOpen(v.exercises.map(isDone), a) : a + 1)
  }

  const steps: Step[] = value.exercises.map((_, i) => (i === active ? 'current' : done[i] ? 'done' : 'open'))
  const setEx = (i: number, ne: EditExercise) => {
    const v = latest.current.value
    onChange({ ...v, exercises: v.exercises.map((x, j) => (j === i ? ne : x)) })
  }
  const stepsKey = steps.join()

  const items: StackItem[] = [
    ...value.exercises.map((ex, i) => {
      const nx = nextOpen(done, i)
      const nextLabel =
        nx < n ? (
          <>
            Weiter zu {nn(nx)} <span className="font-medium text-ink-soft">{value.exercises[nx].name}</span>
          </>
        ) : (
          <>
            Weiter zu <span className="font-medium text-ink-soft">{value.coreName}</span>
          </>
        )
      return {
        key: `ex${i}`,
        className: 'log-card-lead',
        render: (front: boolean) => (
          <ExerciseCard
            ex={ex}
            index={i}
            front={front}
            steps={steps}
            stepsKey={stepsKey}
            nx={nx}
            sessions={sessions}
            excludeId={excludeId}
            nextLabel={nextLabel}
            onNext={advance}
            onJump={go}
            onChange={(ne) => setEx(i, ne)}
          />
        ),
      }
    }),
    {
      key: 'core',
      render: (front: boolean) => (
        <div className="flex h-full flex-col p-4 pb-3">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]">{value.coreName}</h2>
            <span className="text-[13px] text-ink-soft tabular-nums">
              {value.core.filter((c) => c.done).length}/{value.core.length} erledigt
            </span>
          </div>
          {/* zwei Spalten zum Abhaken, passt ohne Scrollen */}
          <ul className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-2">
            {value.core.map((c, i) => {
              const [name, target] = c.name.split(' – ')
              return (
                <li key={c.itemId} className="min-h-0">
                  <button
                    type="button"
                    aria-pressed={c.done}
                    onClick={() => onChange({ ...value, core: value.core.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
                    className={cx('core-tile press', c.done && 'core-tile-done')}
                  >
                    <span className="core-check">
                      <Icon name="check" size={14} />
                    </span>
                    <span className="flex min-w-0 flex-col text-left">
                      <span className="truncate text-[14px] leading-tight font-semibold">{name}</span>
                      {target && <span className="mt-0.5 truncate text-[12px] leading-tight text-ink-soft tabular-nums">{target}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-3">
            <button
              type="button"
              className="log-cta press flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left text-[15px] font-bold"
              tabIndex={front ? 0 : -1}
              onClick={() => go(coreIdx + 1)}
            >
              <span>Weiter zu Wie war’s?</span>
              <Icon name="chevron" size={18} />
            </button>
          </div>
        </div>
      ),
    },
    { key: 'finale', render: () => finale },
  ]

  return (
    <div className="space-y-3">
      {value.deload && (
        <div className="flex gap-2.5 rounded-lg bg-(--sel)/12 p-3 text-sm leading-snug text-ink">
          <Icon name="info" size={18} className="mt-px shrink-0 text-(--sel)" />
          <div className="min-w-0">
            Entlastungswoche: <strong>nur 2 Sätze</strong> pro Übung, Gewicht halten, 2–3 Wdh im Tank lassen.
          </div>
        </div>
      )}
      <ExerciseStack ref={stack} items={items} initial={active} onActive={setActive} />
    </div>
  )
}
