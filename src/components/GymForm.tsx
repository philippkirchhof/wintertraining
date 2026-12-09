import { useEffect, useRef, useState, type CSSProperties } from 'react'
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

/** Fortschritt im Kartenkopf: „01 / 07“ und schmale schräge Segmente */
function Progress({ steps, index }: { steps: Step[]; index: number }) {
  return (
    <div className="mb-2.5 flex items-center gap-3" aria-label={`Übung ${index + 1} von ${steps.length}`}>
      <div className="flex flex-1 gap-1" aria-hidden>
        {steps.map((st, i) => (
          <span key={i} className={cx('log-seg', st === 'done' && 'log-seg-done', st === 'current' && 'log-seg-current')} />
        ))}
      </div>
      <span className="shrink-0 font-display text-[15px] font-bold text-ink-soft tabular-nums [font-stretch:72%]">
        <span className="text-(--sel)">{String(index + 1).padStart(2, '0')}</span> / {String(steps.length).padStart(2, '0')}
      </span>
    </div>
  )
}

function ExerciseCard({
  ex,
  index,
  onChange,
  sessions,
  excludeId,
  steps,
  next,
  onNext,
}: {
  ex: EditExercise
  index: number
  onChange: (e: EditExercise) => void
  sessions: Session[]
  excludeId?: number
  steps: Step[]
  /** nächste offene Übung, falls es eine gibt */
  next?: { index: number; name: string }
  onNext: () => void
}) {
  const [showRir, setShowRir] = useState(ex.sets.some((s) => s.rir !== undefined))
  const [showNote, setShowNote] = useState(!!ex.note)
  const last = lastPerformance(sessions, ex.name, excludeId)
  const lastSets = last?.exercise.sets ?? []

  const setSet = (i: number, patch: Partial<EditSet>) => onChange({ ...ex, sets: ex.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const cols = showRir ? 'grid-cols-[1.75rem_1fr_1fr_1fr_2rem]' : 'grid-cols-[1.75rem_1fr_1fr_2rem]'

  return (
    <section className="log-card log-card-lead p-4">
      <Progress steps={steps} index={index} />
      <div className="flex items-start gap-3">
        <span className="log-num log-num-solid mt-0.5">{String(index + 1).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-semibold tracking-[-0.01em] text-ink">{ex.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {ex.target && <span className="log-chip log-chip-sm">Ziel {ex.target}</span>}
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
      {next && (
        <button type="button" className="log-next mt-1 flex min-h-11 w-full items-center justify-between gap-2 pt-1 text-left text-[15px] font-semibold text-(--sel)" onClick={onNext}>
          <span className="truncate">
            Weiter zu {String(next.index + 1).padStart(2, '0')} <span className="font-medium text-ink-soft">{next.name}</span>
          </span>
          <Icon name="chevron" size={18} className="shrink-0" />
        </button>
      )}
    </section>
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

/** nächste offene Übung nach `from` (rundherum), ohne `from` selbst */
function nextOpen(done: boolean[], from: number): number | null {
  const n = done.length
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n
    if (i !== from && !done[i]) return i
  }
  return null
}

const DECK_STEP = 28
const DECK_MAX = 3

export function GymForm({
  value,
  onChange,
  sessions,
  excludeId,
  enterFrom = 0,
}: {
  value: GymFormState
  onChange: (v: GymFormState) => void
  sessions: Session[]
  excludeId?: number
  /** Startindex für den gestaffelten Einstieg der Karten */
  enterFrom?: number
}) {
  const done = value.exercises.map(isDone)
  // Kartenstapel: eine Übung liegt vorne, die offenen als Deck dahinter, erledigte als Leisten darüber
  const [active, setActive] = useState<number | null>(() => {
    const first = done.findIndex((d) => !d)
    return first === -1 ? null : first
  })
  const [moved, setMoved] = useState(0)
  const front = useRef<HTMLDivElement>(null)
  const latest = useRef({ value, active })
  latest.current = { value, active }

  const bringToFront = (i: number | null) => {
    setActive(i)
    setMoved((m) => m + 1)
  }
  const advance = () => {
    const { value: v, active: a } = latest.current
    if (a === null) return
    bringToFront(nextOpen(v.exercises.map(isDone), a))
  }

  // Nach dem Wechsel: die neue Karte oben ins Bild holen, falls sie außerhalb liegt
  useEffect(() => {
    if (!moved || !front.current) return
    const top = front.current.getBoundingClientRect().top
    if (top < 90 || top > window.innerHeight * 0.45) window.scrollBy({ top: top - 150, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [moved])

  // Alle Sätze ausgefüllt und Fokus verlässt die Karte → nach 450 ms automatisch weiter
  const blurTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(blurTimer.current), [])
  const hold = () => window.clearTimeout(blurTimer.current)
  const release = () => {
    window.clearTimeout(blurTimer.current)
    blurTimer.current = window.setTimeout(() => {
      const { value: v, active: a } = latest.current
      if (a !== null && isDone(v.exercises[a]) && !front.current?.contains(document.activeElement)) advance()
    }, 450)
  }

  const steps: Step[] = value.exercises.map((_, i) => (i === active ? 'current' : done[i] ? 'done' : 'open'))
  const doneList = value.exercises.map((_, i) => i).filter((i) => i !== active && done[i])
  const deck: number[] = []
  if (active !== null) {
    for (let k = 1; k < value.exercises.length; k++) {
      const i = (active + k) % value.exercises.length
      if (!done[i]) deck.push(i)
    }
  } else {
    value.exercises.forEach((_, i) => !done[i] && deck.push(i))
  }
  const shown = deck.slice(0, DECK_MAX)
  const nextIdx = active !== null ? nextOpen(done, active) : null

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

      {doneList.length > 0 && (
        <div className="log-done-stack log-rise" style={{ '--i': Math.min(enterFrom, 9) } as CSSProperties}>
          {doneList.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => bringToFront(i)}
              className="log-card log-done press flex w-full items-center gap-3 px-3 text-left"
              aria-label={`${value.exercises[i].name}, erledigt: ${doneSummary(value.exercises[i])}. Aufklappen`}
            >
              <span className="log-num log-num-solid log-num-xs">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{value.exercises[i].name}</span>
              <span className="shrink-0 text-[13px] text-ink-soft tabular-nums">{doneSummary(value.exercises[i])}</span>
              <Icon name="check" size={18} className="shrink-0 text-(--sel)" />
            </button>
          ))}
        </div>
      )}

      {active !== null ? (
        <div className="log-deck log-rise" style={{ paddingBottom: shown.length * DECK_STEP, '--i': Math.min(enterFrom + 1, 9) } as CSSProperties}>
          {shown.map((i, k) => (
            <button
              key={i}
              type="button"
              className={`log-card log-edge log-edge-${k + 1}`}
              style={{ bottom: (shown.length - (k + 1)) * DECK_STEP, height: (k + 1) * DECK_STEP + 40, zIndex: 5 - k } as CSSProperties}
              onClick={() => bringToFront(i)}
              aria-label={`Übung ${i + 1}: ${value.exercises[i].name} nach vorne holen`}
            >
              <span className="log-edge-label">
                <span className="font-display font-extrabold text-(--sel) tabular-nums [font-stretch:72%]">{String(i + 1).padStart(2, '0')}</span>
                <span className="truncate">{value.exercises[i].name}</span>
                {k === shown.length - 1 && deck.length > DECK_MAX && <span className="ml-auto shrink-0 font-medium text-ink-soft">+{deck.length - DECK_MAX} weitere</span>}
              </span>
            </button>
          ))}
          <div
            ref={front}
            key={`f${active}-${moved}`}
            className={cx('log-front relative z-10', moved > 0 && 'log-front-in')}
            onFocusCapture={hold}
            onPointerDownCapture={hold}
            onBlurCapture={release}
          >
            <ExerciseCard
              ex={value.exercises[active]}
              index={active}
              steps={steps}
              sessions={sessions}
              excludeId={excludeId}
              next={nextIdx !== null ? { index: nextIdx, name: value.exercises[nextIdx].name } : undefined}
              onNext={advance}
              onChange={(ne) => onChange({ ...value, exercises: value.exercises.map((x, j) => (j === active ? ne : x)) })}
            />
            <span className="log-front-shade" aria-hidden />
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 px-1 text-sm text-ink-soft">
          <Icon name="check" size={18} className="text-(--sel)" />
          Alle Übungen erledigt – unten noch Core und „Wie war’s?“.
        </div>
      )}

      <section className="log-card log-in p-4" style={{ '--i': Math.min(enterFrom + value.exercises.length, 9) } as CSSProperties}>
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
      </section>
    </div>
  )
}
