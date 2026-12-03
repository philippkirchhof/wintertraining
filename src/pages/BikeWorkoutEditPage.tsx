import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { usePlan } from '../hooks/data'
import { Alert, Button, Card, Field, NumberInput, PageHeader, Select, TextInput } from '../components/ui'
import { WorkoutProfile } from '../components/WorkoutProfile'
import { describeBlock, workoutDurationMin, workoutToZwo } from '../logic/workouts'
import { downloadFile, safeFilename } from '../lib/download'
import type { BikeWorkout, BlockType, WorkoutBlock } from '../types'

const BLOCK_LABEL: Record<BlockType, string> = {
  warmup: 'Warm-up (Rampe)',
  cooldown: 'Cool-down (Rampe)',
  ramp: 'Rampe',
  steady: 'Gleichmäßig',
  intervals: 'Intervalle',
  free: 'Frei fahren',
}

const pct = (p?: number) => (p === undefined ? undefined : Math.round(p * 100))
const frac = (v?: number) => (v === undefined ? undefined : v / 100)

export default function BikeWorkoutEditPage() {
  const { id } = useParams()
  const workout = useLiveQuery(() => db.bikeWorkouts.get(Number(id)), [id])
  if (!workout) return <div className="p-8 text-center text-slate-500">Lade …</div>
  return <Editor initial={workout} />
}

function Editor({ initial }: { initial: BikeWorkout }) {
  const navigate = useNavigate()
  const plan = usePlan()
  const ftp = plan?.ftp ?? 200
  const [w, setW] = useState<BikeWorkout>(structuredClone(initial))
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial))
  const saved = JSON.stringify(w) === savedJson

  const setBlock = (i: number, b: WorkoutBlock) => setW({ ...w, blocks: w.blocks.map((x, j) => (j === i ? b : x)) })
  const move = (i: number, d: number) => {
    const blocks = [...w.blocks]
    const j = i + d
    if (j < 0 || j >= blocks.length) return
    ;[blocks[i], blocks[j]] = [blocks[j], blocks[i]]
    setW({ ...w, blocks })
  }

  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="Rad-Workout" back="/vorlagen" />
      <Card>
        <div className="space-y-3">
          <Field label="Name">
            <TextInput value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} />
          </Field>
          <Field label="Beschreibung">
            <TextInput value={w.description} onChange={(e) => setW({ ...w, description: e.target.value })} />
          </Field>
          <WorkoutProfile workout={w} ftp={ftp} height={80} />
          <div className="text-sm text-slate-500">Dauer: {workoutDurationMin(w)} min</div>
          {w.key && <Alert>Eingebautes Workout ({w.key}) – ist mit der Rotation verknüpft. Änderungen wirken sich auf „Heute" aus.</Alert>}
        </div>
      </Card>

      {w.blocks.map((b, i) => (
        <Card key={i} title={`${i + 1}. ${BLOCK_LABEL[b.type]}`} action={<span className="text-xs text-slate-500">{describeBlock(b, ftp)}</span>}>
          <BlockEditor block={b} onChange={(nb) => setBlock(i, nb)} />
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => move(i, -1)} disabled={i === 0}>
              ↑
            </Button>
            <Button size="sm" variant="secondary" onClick={() => move(i, 1)} disabled={i === w.blocks.length - 1}>
              ↓
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setW({ ...w, blocks: [...w.blocks.slice(0, i + 1), structuredClone(b), ...w.blocks.slice(i + 1)] })}
            >
              Duplizieren
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto text-red-600" onClick={() => setW({ ...w, blocks: w.blocks.filter((_, j) => j !== i) })}>
              Entfernen
            </Button>
          </div>
        </Card>
      ))}

      <Button variant="secondary" className="w-full" onClick={() => setW({ ...w, blocks: [...w.blocks, { type: 'steady', durationSec: 600, power: 0.65 }] })}>
        + Block hinzufügen
      </Button>

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="success"
          onClick={async () => {
            await db.bikeWorkouts.put(w)
            setSavedJson(JSON.stringify(w))
          }}
        >
          {saved ? '✓ Gespeichert' : 'Speichern'}
        </Button>
        <Button variant="secondary" onClick={() => downloadFile(`${safeFilename(w.name)}.zwo`, workoutToZwo(w, ftp), 'application/xml')}>
          ⬇ .zwo
        </Button>
      </div>
      {!w.key && (
        <Button
          variant="ghost"
          className="w-full text-red-600"
          onClick={async () => {
            if (!confirm(`„${w.name}" löschen?`)) return
            await db.bikeWorkouts.delete(w.id!)
            navigate('/vorlagen', { replace: true })
          }}
        >
          Workout löschen
        </Button>
      )}
    </div>
  )
}

function BlockEditor({ block: b, onChange }: { block: WorkoutBlock; onChange: (b: WorkoutBlock) => void }) {
  const set = (patch: Partial<WorkoutBlock>) => onChange({ ...b, ...patch })
  const minutes = (
    <Field label="Dauer">
      <NumberInput
        value={Math.round((b.durationSec / 60) * 100) / 100}
        step={0.5}
        suffix="min"
        onChange={(v) => set({ durationSec: Math.round((v ?? 0) * 60) })}
      />
    </Field>
  )
  return (
    <div className="space-y-3">
      <Select
        value={b.type}
        onChange={(type) =>
          set({
            type,
            ...(type === 'intervals'
              ? { repeat: b.repeat ?? 4, onSec: b.onSec ?? 60, offSec: b.offSec ?? 60, onPower: b.onPower ?? 1, offPower: b.offPower ?? 0.5 }
              : {}),
          })
        }
        options={(Object.keys(BLOCK_LABEL) as BlockType[]).map((k) => ({ value: k, label: BLOCK_LABEL[k] }))}
      />
      {b.type === 'intervals' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Wiederholungen">
            <NumberInput value={b.repeat} onChange={(v) => set({ repeat: v ?? 1 })} suffix="×" />
          </Field>
          <div />
          <Field label="Belastung">
            <NumberInput value={b.onSec} onChange={(v) => set({ onSec: v ?? 0 })} suffix="s" />
          </Field>
          <Field label="Leistung">
            <NumberInput value={pct(b.onPower)} onChange={(v) => set({ onPower: frac(v) })} suffix="%" />
          </Field>
          <Field label="Erholung">
            <NumberInput value={b.offSec} onChange={(v) => set({ offSec: v ?? 0 })} suffix="s" />
          </Field>
          <Field label="Leistung">
            <NumberInput value={pct(b.offPower)} onChange={(v) => set({ offPower: frac(v) })} suffix="%" />
          </Field>
          <Field label="Kadenz Belastung">
            <NumberInput value={b.cadence} onChange={(v) => set({ cadence: v })} suffix="rpm" />
          </Field>
          <Field label="Kadenz Erholung">
            <NumberInput value={b.cadenceRest} onChange={(v) => set({ cadenceRest: v })} suffix="rpm" />
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {minutes}
          {b.type === 'steady' && (
            <Field label={b.watts ? 'Leistung (absolut)' : 'Leistung'}>
              {b.watts ? (
                <NumberInput value={b.watts} onChange={(v) => set({ watts: v })} suffix="W" />
              ) : (
                <NumberInput value={pct(b.power)} onChange={(v) => set({ power: frac(v) })} suffix="%" />
              )}
            </Field>
          )}
          {(b.type === 'warmup' || b.type === 'cooldown' || b.type === 'ramp') && (
            <>
              <Field label="Von">
                <NumberInput value={pct(b.power)} onChange={(v) => set({ power: frac(v) })} suffix="%" />
              </Field>
              <Field label="Bis">
                <NumberInput value={pct(b.powerHigh)} onChange={(v) => set({ powerHigh: frac(v) })} suffix="%" />
              </Field>
            </>
          )}
          <Field label="Kadenz (optional)">
            <NumberInput value={b.cadence} onChange={(v) => set({ cadence: v })} suffix="rpm" />
          </Field>
        </div>
      )}
    </div>
  )
}
