import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ExerciseStack, type StackHandle, type StackItem } from './ExerciseStack'
import type { GymData, GymTemplate, LoggedCore, MuscleGroup, Session } from '../types'
import { NumberInput, TextInput, cx } from './ui'
import { Icon } from './icons'
import { lastPerformance, summarizeSets, fmtKg } from '../logic/gym'
import { formatShort } from '../lib/dates'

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
          <button
            key={i}
            type="button"
            aria-label={`Zu Übung ${i + 1}`}
            className="-my-2 flex flex-1 py-2"
            onClick={() => onJump(i)}
          >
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
  const sameReps = sets.every((s) => s.reps === sets[0].reps)
  const sameWeight = sets.every((s) => s.weight === sets[0].weight)
  if (sameReps && sameWeight) return `${sets.length}×${sets[0].reps}${sets[0].weight ? ` · ${fmtKg(sets[0].weight)} kg` : ''}`
  return summarizeSets(sets).replace(' à ', ' · ')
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
  const done = isDone(ex)

  const setSet = (i: number, patch: Partial<EditSet>) => onChange({ ...ex, sets: ex.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const cols = showRir ? 'grid-cols-[1.75rem_1fr_1fr_1fr_2rem]' : 'grid-cols-[1.75rem_1fr_1fr_2rem]'

  return (
    <div className="flex min-h-full flex-col p-4 pb-0">
      <Progress steps={steps} index={index} onJump={onJump} />
      <div className="flex items-start gap-3">
        <span className="log-num log-num-solid mt-0.5">{nn(index)}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-semibold tracking-[-0.01em] text-ink">{ex.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {done ? (
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-(--sel)">
                <Icon name="check" size={16} />
                {doneSummary(ex)}
              </span>
            ) : (
              ex.target && <span className="log-chip log-chip-sm">Ziel {ex.target}</span>
            )}
            {ex.optional && <span className="log-chip log-chip-sm log-chip-quiet">optional</span>}
            {ex.superset && <span className="log-chip log-chip-sm log-chip-quiet">Supersatz {ex.superset}</span>}
            {ex.replacedFrom && <span className="log-chip log-chip-sm log-chip-quiet">statt {ex.replacedFrom}</span>}
            <span className="text-[13px] text-ink-soft">
              {last ? (
                <>
                  zuletzt {formatShort(last.date)}: <strong className="font-semibold text-ink">{summarizeSets(lastSets)}</strong>
                </>
              ) : (
                'erstes Mal'
              )}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-1">
        {showRir && (
          <div className={cx('grid gap-2 px-1 text-[11px] font-semibold tracking-wide text-ink-soft uppercase', cols)}>
            <span className="text-center">Satz</span>
            <span className="text-center">kg</span>
            <span className="text-center">Wdh</span>
            <span className="text-center">RIR</span>
            <span />
          </div>
        )}
        {ex.sets.map((s, i) => (
          <div key={i} className={cx('log-set grid items-center gap-2 rounded-lg px-1 py-0.5', cols, s.reps ? 'log-set-done' : '')}>
            <span className="log-num justify-self-center">{i + 1}</span>
            <NumberInput
              value={s.weight}
              step={0.5}
              placeholder={lastSets[i] ? `${fmtKg(lastSets[i].weight)} kg` : lastSets[0] ? `${fmtKg(lastSets[0].weight)} kg` : 'kg'}
              onChange={(v) => setSet(i, { weight: v })}
            />
            <NumberInput value={s.reps} placeholder={lastSets[i] ? `${lastSets[i].reps} Wdh` : 'Wdh'} onChange={(v) => setSet(i, { reps: v })} />
            {showRir && <NumberInput value={s.rir} placeholder="RIR" onChange={(v) => setSet(i, { rir: v })} />}
            <button
              type="button"
              aria-label="Satz entfernen"
              className="grid h-11 w-8 place-items-center text-ink-soft/60 hover:text-ink"
              onClick={() => onChange({ ...ex, sets: ex.sets.filter((_, j) => j !== i) })}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-4">
        <button
          type="button"
          className="min-h-10 text-sm font-semibold text-(--sel)"
          onClick={() => {
            const prev = ex.sets[ex.sets.length - 1]
            onChange({ ...ex, sets: [...ex.sets, prev ? { weight: prev.weight } : {}] })
          }}
        >
          + Satz
        </button>
        <button
          type="button"
          className="min-h-10 text-sm font-semibold text-ink-soft disabled:opacity-40"
          onClick={() => {
            // Werte vom letzten Mal übernehmen
            if (!lastSets.length) return
            onChange({
              ...ex,
              sets: ex.sets.map((s, i) => ({
                ...s,
                weight: s.weight ?? (lastSets[i] ?? lastSets[0]).weight,
                reps: s.reps ?? (lastSets[i] ?? lastSets[0]).reps,
              })),
            })
          }}
          disabled={!lastSets.length}
        >
          Wie letztes Mal
        </button>
        <button type="button" aria-pressed={showRir} className={cx('min-h-10 text-sm font-semibold', showRir ? 'text-ink' : 'text-ink-soft')} onClick={() => setShowRir(!showRir)}>
          RIR
        </button>
        <button type="button" aria-pressed={showNote} className={cx('min-h-10 text-sm font-semibold', showNote ? 'text-ink' : 'text-ink-soft')} onClick={() => setShowNote(!showNote)}>
          Notiz
        </button>
        {ex.alternatives.length > 0 && (
          <label className="relative min-h-10 content-center text-sm font-semibold text-ink-soft">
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
        )}
      </div>
      {showNote && (
        <div className="mt-2">
          <TextInput value={ex.note ?? ''} placeholder="Notiz zur Übung" onChange={(e) => onChange({ ...ex, note: e.target.value })} />
        </div>
      )}
      {/* Fuß: vorne „Weiter“, als Nachbar oben schaut genau diese Zeile hervor (Name + Ergebnis) */}
      <div className="mt-auto pt-1">
        {front ? (
          <button type="button" className="log-next flex min-h-11 w-full items-center justify-between gap-2 text-left text-[15px] font-semibold text-(--sel)" onClick={onNext}>
            <span className="truncate">{nextLabel}</span>
            <Icon name="chevron" size={18} className="shrink-0" />
          </button>
        ) : (
          <div className="log-next flex min-h-11 items-center gap-2 text-[14px] font-semibold">
            <span className="font-display font-extrabold text-(--sel) tabular-nums [font-stretch:72%]">{nn(index)}</span>
            <span className="min-w-0 flex-1 truncate text-ink">{ex.name}</span>
            {done ? (
              <>
                <span className="shrink-0 text-[13px] text-ink-soft tabular-nums">{doneSummary(ex)}</span>
                <Icon name="check" size={16} className="shrink-0 text-(--sel)" />
              </>
            ) : (
              ex.target && <span className="shrink-0 text-[13px] text-ink-soft">Ziel {ex.target}</span>
            )}
          </div>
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

  // Alle Sätze ausgefüllt und Fokus verlässt die Karte → nach 450 ms automatisch weiter
  const blurTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(blurTimer.current), [])
  const frontRef = useRef<HTMLDivElement>(null)
  const hold = () => window.clearTimeout(blurTimer.current)
  const release = () => {
    window.clearTimeout(blurTimer.current)
    blurTimer.current = window.setTimeout(() => {
      const { value: v, active: a } = latest.current
      if (a < v.exercises.length && isDone(v.exercises[a]) && !frontRef.current?.contains(document.activeElement)) advance()
    }, 450)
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
          <div ref={front ? frontRef : undefined} className="h-full" onFocusCapture={hold} onPointerDownCapture={hold} onBlurCapture={release}>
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
          </div>
        ),
      }
    }),
    {
      key: 'core',
      render: (front: boolean) => (
        <div className="flex min-h-full flex-col p-4 pb-0">
          <h2 className="mb-3 font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]">{value.coreName}</h2>
          <ul className="space-y-2">
            {value.core.map((c, i) => (
              <li key={c.itemId} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onChange({ ...value, core: value.core.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
                  className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', c.done ? 'log-cta' : 'key text-ink-soft')}
                  aria-label={c.done ? 'Erledigt' : 'Offen'}
                >
                  <Icon name="check" size={22} />
                </button>
                <span className={cx('flex-1 text-sm', c.done && 'text-ink-soft line-through')}>{c.name}</span>
                <NumberInput
                  className="log-set w-24"
                  value={c.value}
                  suffix={c.mode === 'time' ? 's' : 'Wdh'}
                  onChange={(v) => onChange({ ...value, core: value.core.map((x, j) => (j === i ? { ...x, value: v } : x)) })}
                />
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-1">
            {front ? (
              <button type="button" className="log-next flex min-h-11 w-full items-center justify-between gap-2 text-left text-[15px] font-semibold text-(--sel)" onClick={() => go(coreIdx + 1)}>
                <span>
                  Weiter zu <span className="font-medium text-ink-soft">Wie war’s?</span>
                </span>
                <Icon name="chevron" size={18} />
              </button>
            ) : (
              <div className="log-next flex min-h-11 items-center gap-2 text-[14px] font-semibold">
                <span className="min-w-0 flex-1 truncate text-ink">{value.coreName}</span>
                <span className="text-[13px] text-ink-soft tabular-nums">
                  {value.core.filter((c) => c.done).length}/{value.core.length} erledigt
                </span>
              </div>
            )}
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
