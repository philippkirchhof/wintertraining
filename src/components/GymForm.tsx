import { useState } from 'react'
import type { GymData, GymTemplate, LoggedCore, MuscleGroup, Session } from '../types'
import { Alert, Badge, Button, Card, NumberInput, Select, TextInput, cx } from './ui'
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
  onChange,
  sessions,
  excludeId,
}: {
  ex: EditExercise
  onChange: (e: EditExercise) => void
  sessions: Session[]
  excludeId?: number
}) {
  const [showRir, setShowRir] = useState(ex.sets.some((s) => s.rir !== undefined))
  const [showNote, setShowNote] = useState(!!ex.note)
  const last = lastPerformance(sessions, ex.name, excludeId)
  const lastSets = last?.exercise.sets ?? []

  const setSet = (i: number, patch: Partial<EditSet>) => onChange({ ...ex, sets: ex.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) })

  return (
    <Card className={cx(ex.optional && 'opacity-90')}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg leading-tight font-bold">{ex.name}</h3>
          <div className="mt-1 flex flex-wrap gap-1">
            {ex.target && <Badge color="blue">Ziel {ex.target}</Badge>}
            {ex.optional && <Badge>optional</Badge>}
            {ex.superset && <Badge color="purple">Supersatz {ex.superset}</Badge>}
            {ex.replacedFrom && <Badge color="yellow">statt {ex.replacedFrom}</Badge>}
          </div>
        </div>
      </div>
      <div className="mb-3 text-sm text-slate-500">
        {last ? (
          <>
            letztes Mal ({formatShort(last.date)}): <strong className="text-slate-700 dark:text-slate-300">{summarizeSets(lastSets)}</strong>
          </>
        ) : (
          'Noch keine Werte für diese Übung'
        )}
      </div>

      <div className="space-y-2">
        <div
          className={cx('grid gap-2 text-xs font-medium text-slate-500', showRir ? 'grid-cols-[2rem_1fr_1fr_1fr_2.5rem]' : 'grid-cols-[2rem_1fr_1fr_2.5rem]')}
        >
          <span>Satz</span>
          <span>kg</span>
          <span>Wdh</span>
          {showRir && <span>RIR</span>}
          <span />
        </div>
        {ex.sets.map((s, i) => (
          <div key={i} className={cx('grid items-center gap-2', showRir ? 'grid-cols-[2rem_1fr_1fr_1fr_2.5rem]' : 'grid-cols-[2rem_1fr_1fr_2.5rem]')}>
            <span className="text-center font-bold text-slate-400">{i + 1}</span>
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
              className="h-12 rounded-xl text-xl text-slate-400 active:bg-slate-200 dark:active:bg-slate-800"
              onClick={() => onChange({ ...ex, sets: ex.sets.filter((_, j) => j !== i) })}
            >
              −
            </button>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const prev = ex.sets[ex.sets.length - 1]
            onChange({ ...ex, sets: [...ex.sets, prev ? { weight: prev.weight } : {}] })
          }}
        >
          + Satz
        </Button>
        <Button
          size="sm"
          variant="secondary"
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
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShowRir(!showRir)}>
          RIR
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShowNote(!showNote)}>
          Notiz
        </Button>
      </div>

      {ex.alternatives.length > 0 && (
        <div className="mt-3">
          <Select
            value=""
            onChange={(name) => {
              if (!name) return
              const original = ex.replacedFrom ?? ex.name
              const alternatives = [ex.name, ...ex.alternatives.filter((a) => a !== name)]
              onChange({ ...ex, name, replacedFrom: name === original ? undefined : original, alternatives })
            }}
            options={[{ value: '', label: '↔ Durch Alternative ersetzen …' }, ...ex.alternatives.map((a) => ({ value: a, label: a }))]}
          />
        </div>
      )}
      {showNote && (
        <div className="mt-3">
          <TextInput value={ex.note ?? ''} placeholder="Notiz zur Übung" onChange={(e) => onChange({ ...ex, note: e.target.value })} />
        </div>
      )}
    </Card>
  )
}

export function GymForm({
  value,
  onChange,
  sessions,
  excludeId,
}: {
  value: GymFormState
  onChange: (v: GymFormState) => void
  sessions: Session[]
  excludeId?: number
}) {
  return (
    <div className="space-y-3">
      {value.deload && (
        <Alert tone="success">
          Entlastungswoche: <strong>nur 2 Sätze</strong> pro Übung, Gewicht halten, 2–3 Wdh im Tank lassen.
        </Alert>
      )}
      {value.exercises.map((ex, i) => (
        <ExerciseCard
          key={i}
          ex={ex}
          sessions={sessions}
          excludeId={excludeId}
          onChange={(ne) => onChange({ ...value, exercises: value.exercises.map((x, j) => (j === i ? ne : x)) })}
        />
      ))}

      <Card title={value.coreName}>
        <ul className="space-y-2">
          {value.core.map((c, i) => (
            <li key={c.itemId} className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onChange({ ...value, core: value.core.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
                className={cx(
                  'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-bold',
                  c.done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-400 dark:bg-slate-800',
                )}
                aria-label={c.done ? 'Erledigt' : 'Offen'}
              >
                ✓
              </button>
              <span className={cx('flex-1 text-sm', c.done && 'text-slate-500 line-through')}>{c.name}</span>
              <NumberInput
                className="w-24"
                value={c.value}
                suffix={c.mode === 'time' ? 's' : 'Wdh'}
                onChange={(v) => onChange({ ...value, core: value.core.map((x, j) => (j === i ? { ...x, value: v } : x)) })}
              />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
