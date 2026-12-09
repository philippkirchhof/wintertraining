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

function ExerciseCard({
  ex,
  index,
  onChange,
  sessions,
  excludeId,
  enter,
  onCollapse,
}: {
  ex: EditExercise
  index: number
  onChange: (e: EditExercise) => void
  sessions: Session[]
  excludeId?: number
  enter: number
  /** von Hand aufgeklappt: wieder zuklappen */
  onCollapse?: () => void
}) {
  const [showRir, setShowRir] = useState(ex.sets.some((s) => s.rir !== undefined))
  const [showNote, setShowNote] = useState(!!ex.note)
  const last = lastPerformance(sessions, ex.name, excludeId)
  const lastSets = last?.exercise.sets ?? []

  const setSet = (i: number, patch: Partial<EditSet>) => onChange({ ...ex, sets: ex.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const cols = showRir ? 'grid-cols-[1.75rem_1fr_1fr_1fr_2rem]' : 'grid-cols-[1.75rem_1fr_1fr_2rem]'

  return (
    <section className="log-card log-card-lead log-in p-4" style={{ '--i': Math.min(enter, 9) } as CSSProperties}>
      <div className="flex items-start gap-3">
        <span className="log-num log-num-solid mt-0.5">{String(index + 1).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-semibold tracking-[-0.01em] text-ink">{ex.name}</h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ex.target && <span className="log-chip log-chip-sm">Ziel {ex.target}</span>}
            {ex.optional && <span className="log-chip log-chip-sm log-chip-quiet">optional</span>}
            {ex.superset && <span className="log-chip log-chip-sm log-chip-quiet">Supersatz {ex.superset}</span>}
            {ex.replacedFrom && <span className="log-chip log-chip-sm log-chip-quiet">statt {ex.replacedFrom}</span>}
          </div>
        </div>
        {onCollapse && (
          <button type="button" aria-label="Zuklappen" className="press -mt-1 -mr-2 grid h-10 w-10 shrink-0 place-items-center text-ink-soft" onClick={onCollapse}>
            <Icon name="chevronUp" size={20} />
          </button>
        )}
      </div>
      <div className="mt-2.5 mb-3 text-sm text-ink-soft">
        {last ? (
          <>
            letztes Mal ({formatShort(last.date)}): <strong className="text-ink">{summarizeSets(lastSets)}</strong>
          </>
        ) : (
          'Erstes Mal – trag ein, was du schaffst'
        )}
      </div>

      <div className="space-y-1.5">
        <div className={cx('grid gap-2 px-1 text-[11px] font-semibold tracking-wide text-ink-soft uppercase', cols)}>
          <span className="text-center">Satz</span>
          <span className="text-center">kg</span>
          <span className="text-center">Wdh</span>
          {showRir && <span className="text-center">RIR</span>}
          <span />
        </div>
        {ex.sets.map((s, i) => (
          <div key={i} className={cx('log-set grid items-center gap-2 rounded-lg px-1 py-1', cols, s.reps ? 'log-set-done' : '')}>
            <span className="log-num justify-self-center">{i + 1}</span>
            <NumberInput
              value={s.weight}
              step={0.5}
              placeholder={lastSets[i] ? fmtKg(lastSets[i].weight) : lastSets[0] ? fmtKg(lastSets[0].weight) : 'kg'}
              onChange={(v) => setSet(i, { weight: v })}
            />
            <NumberInput value={s.reps} placeholder={lastSets[i] ? String(lastSets[i].reps) : 'Wdh'} onChange={(v) => setSet(i, { reps: v })} />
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

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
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
      </div>

      {ex.alternatives.length > 0 && (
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
          className="mt-1 min-h-10 w-full appearance-none border-t border-white/[0.06] bg-transparent pt-1 text-sm text-ink-soft outline-none"
        >
          <option value="">↔ Durch Alternative ersetzen …</option>
          {ex.alternatives.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      )}
      {showNote && (
        <div className="mt-3">
          <TextInput value={ex.note ?? ''} placeholder="Notiz zur Übung" onChange={(e) => onChange({ ...ex, note: e.target.value })} />
        </div>
      )}
    </section>
  )
}

/** Übung erledigt: mindestens ein Satz, alle mit Wiederholungen */
const isDone = (ex: EditExercise) => ex.sets.length > 0 && ex.sets.every((s) => s.reps !== undefined && s.reps > 0)

function doneSummary(ex: EditExercise) {
  const sets = ex.sets.filter((s) => s.reps).map((s) => ({ reps: s.reps ?? 0, weight: s.weight ?? 0 }))
  const sameReps = sets.every((s) => s.reps === sets[0].reps)
  const sameWeight = sets.every((s) => s.weight === sets[0].weight)
  if (sameReps && sameWeight) return `${sets.length}×${sets[0].reps}${sets[0].weight ? ` · ${fmtKg(sets[0].weight)} kg` : ''}`
  return summarizeSets(sets).replace(' à ', ' · ')
}

/** Schmale Glasleiste für erledigte und kommende Übungen, antippbar zum Aufklappen */
function ExerciseBar({ ex, index, done, enter, onOpen }: { ex: EditExercise; index: number; done: boolean; enter: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx('log-card log-bar log-in press flex w-full items-center gap-3 px-4 py-3 text-left', done && 'log-bar-done')}
      style={{ '--i': Math.min(enter, 9) } as CSSProperties}
      aria-label={`${ex.name} ${done ? 'erledigt' : ''} – aufklappen`}
    >
      <span className={cx('log-num', done && 'log-num-solid')}>{String(index + 1).padStart(2, '0')}</span>
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-[15px] leading-tight font-semibold', done ? 'text-ink' : 'text-ink/85')}>{ex.name}</span>
        <span className="mt-0.5 block truncate text-[13px] text-ink-soft tabular-nums">{done ? doneSummary(ex) : ex.target ? `Ziel ${ex.target}` : `${ex.sets.length} Sätze`}</span>
      </span>
      {done ? <Icon name="check" size={20} className="shrink-0 text-(--sel)" /> : <Icon name="chevronDown" size={18} className="shrink-0 text-ink-soft" />}
    </button>
  )
}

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
  // Stapel: die aktuelle Übung ist offen, erledigte und kommende liegen als schmale Leisten darum.
  // Eine Karte, in der gerade getippt wird, klappt nie unter dem Finger zu.
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set())
  const [focused, setFocused] = useState<number | null>(null)
  const blurTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(blurTimer.current), [])
  const hold = (i: number) => {
    window.clearTimeout(blurTimer.current)
    setFocused(i)
  }
  const release = () => {
    window.clearTimeout(blurTimer.current)
    blurTimer.current = window.setTimeout(() => setFocused(null), 450)
  }
  const done = value.exercises.map(isDone)
  const current = done.findIndex((d, i) => !d && !value.exercises[i].optional) === -1 ? done.indexOf(false) : done.findIndex((d, i) => !d && !value.exercises[i].optional)
  const toggle = (i: number, open: boolean) =>
    setOpened((prev) => {
      const next = new Set(prev)
      if (open) next.add(i)
      else next.delete(i)
      return next
    })

  return (
    <div className="space-y-2.5">
      {value.deload && (
        <div className="flex gap-2.5 rounded-lg bg-(--sel)/12 p-3 text-sm leading-snug text-ink">
          <Icon name="info" size={18} className="mt-px shrink-0 text-(--sel)" />
          <div className="min-w-0">
            Entlastungswoche: <strong>nur 2 Sätze</strong> pro Übung, Gewicht halten, 2–3 Wdh im Tank lassen.
          </div>
        </div>
      )}
      {value.exercises.map((ex, i) => {
        const full = i === current || opened.has(i) || focused === i
        const enter = enterFrom + i
        if (!full) return <ExerciseBar key={`b${i}`} ex={ex} index={i} done={done[i]} enter={enter} onOpen={() => toggle(i, true)} />
        const peek = i === current && i + 1 < value.exercises.length && !opened.has(i + 1) && focused !== i + 1 && i + 1 !== current
        return (
          <div
            key={`c${i}`}
            className={cx('log-stack', peek && 'log-stack-peek')}
            onFocusCapture={() => hold(i)}
            onPointerDownCapture={() => hold(i)}
            onBlurCapture={release}
          >
            <ExerciseCard
              ex={ex}
              index={i}
              enter={enter}
              sessions={sessions}
              excludeId={excludeId}
              onCollapse={i !== current ? () => (toggle(i, false), setFocused(null)) : undefined}
              onChange={(ne) => onChange({ ...value, exercises: value.exercises.map((x, j) => (j === i ? ne : x)) })}
            />
          </div>
        )
      })}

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
