import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Button, Card, Field, NumberInput, PageHeader, Segmented, TextInput, cx } from '../components/ui'
import { ALL_MUSCLES, MUSCLE_LABELS } from '../logic/gym'
import type { CoreItem, GymTemplate, TemplateExercise } from '../types'

export default function GymTemplateEditPage() {
  const { id } = useParams()
  const template = useLiveQuery(() => db.gymTemplates.get(Number(id)), [id])
  if (!template) return <div className="p-8 text-center text-slate-500">Lade …</div>
  return <Editor initial={template} />
}

const uid = () => Math.random().toString(36).slice(2, 10)

function Editor({ initial }: { initial: GymTemplate }) {
  const [t, setT] = useState<GymTemplate>(structuredClone(initial))
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial))
  const saved = JSON.stringify(t) === savedJson

  const setEx = (i: number, patch: Partial<TemplateExercise>) => setT({ ...t, exercises: t.exercises.map((e, j) => (j === i ? { ...e, ...patch } : e)) })
  const setCore = (i: number, patch: Partial<CoreItem>) => setT({ ...t, core: t.core.map((c, j) => (j === i ? { ...c, ...patch } : c)) })
  const moveEx = (i: number, d: number) => {
    const list = [...t.exercises]
    const j = i + d
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    setT({ ...t, exercises: list })
  }

  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="Gym-Vorlage" back="/vorlagen" />
      <Card>
        <Field label="Name">
          <TextInput value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
        </Field>
      </Card>

      {t.exercises.map((e, i) => (
        <Card key={e.id}>
          <div className="space-y-3">
            <Field label={`Übung ${i + 1}`}>
              <TextInput value={e.name} onChange={(x) => setEx(i, { name: x.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Sätze">
                <NumberInput value={e.sets} onChange={(v) => setEx(i, { sets: v ?? 1 })} />
              </Field>
              <Field label="Wdh von">
                <NumberInput value={e.repMin} onChange={(v) => setEx(i, { repMin: v ?? 1 })} />
              </Field>
              <Field label="Wdh bis">
                <NumberInput value={e.repMax} onChange={(v) => setEx(i, { repMax: v ?? 1 })} />
              </Field>
            </div>
            <Field label="Alternativübungen (mit Komma getrennt)">
              <TextInput
                value={e.alternatives.join(', ')}
                onChange={(x) =>
                  setEx(i, {
                    alternatives: x.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </Field>
            <div>
              <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-400">Muskelgruppen</div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_MUSCLES.map((m) => {
                  const on = e.muscles.includes(m)
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEx(i, { muscles: on ? e.muscles.filter((x) => x !== m) : [...e.muscles, m] })}
                      className={cx('min-h-9 rounded-full px-3 text-sm', on ? 'bg-accent-600 text-white' : 'bg-slate-200 dark:bg-slate-800')}
                    >
                      {MUSCLE_LABELS[m]}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={e.optional ? 'primary' : 'secondary'} onClick={() => setEx(i, { optional: !e.optional })}>
                optional
              </Button>
              <Button size="sm" variant={e.perSide ? 'primary' : 'secondary'} onClick={() => setEx(i, { perSide: !e.perSide })}>
                pro Seite
              </Button>
              <Button size="sm" variant="secondary" onClick={() => moveEx(i, -1)} disabled={i === 0}>
                ↑
              </Button>
              <Button size="sm" variant="secondary" onClick={() => moveEx(i, 1)} disabled={i === t.exercises.length - 1}>
                ↓
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-red-600"
                onClick={() => setT({ ...t, exercises: t.exercises.filter((_, j) => j !== i) })}
              >
                Entfernen
              </Button>
            </div>
          </div>
        </Card>
      ))}
      <Button
        variant="secondary"
        className="w-full"
        onClick={() =>
          setT({ ...t, exercises: [...t.exercises, { id: uid(), name: 'Neue Übung', sets: 3, repMin: 8, repMax: 10, muscles: [], alternatives: [] }] })
        }
      >
        + Übung hinzufügen
      </Button>

      <Card title="Core-Block">
        <Field label="Name des Blocks">
          <TextInput value={t.coreName} onChange={(e) => setT({ ...t, coreName: e.target.value })} />
        </Field>
        <ul className="mt-3 space-y-3">
          {t.core.map((c, i) => (
            <li key={c.id} className="space-y-2 rounded-xl bg-slate-100 p-3 dark:bg-slate-800/60">
              <TextInput value={c.name} onChange={(e) => setCore(i, { name: e.target.value })} />
              <div className="grid grid-cols-[1fr_5rem_5rem] items-end gap-2">
                <Segmented
                  value={c.mode}
                  onChange={(mode) => setCore(i, { mode })}
                  options={[
                    { value: 'reps', label: 'Wdh' },
                    { value: 'time', label: 'Zeit' },
                  ]}
                />
                <NumberInput value={c.sets} suffix="×" onChange={(v) => setCore(i, { sets: v ?? 1 })} />
                <NumberInput value={c.target} suffix={c.mode === 'time' ? 's' : ''} onChange={(v) => setCore(i, { target: v ?? 0 })} />
              </div>
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setT({ ...t, core: t.core.filter((_, j) => j !== i) })}>
                Entfernen
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => setT({ ...t, core: [...t.core, { id: uid(), name: 'Neue Core-Übung', mode: 'reps', target: 10, sets: 2 }] })}
        >
          + Core-Übung
        </Button>
      </Card>

      <Button
        variant="success"
        size="lg"
        className="w-full"
        onClick={async () => {
          await db.gymTemplates.put(t)
          setSavedJson(JSON.stringify(t))
        }}
      >
        {saved ? '✓ Gespeichert' : 'Speichern'}
      </Button>
    </div>
  )
}
