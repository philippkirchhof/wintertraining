import type { BikeData, BikePart, BikeWorkout, SessionSweetSpot } from '../types'
import { Alert, Button, Field, NumberInput, Select, Segmented } from './ui'
import { combineParts } from '../logic/stats'
import { SWEET_SPOT_STAGES, stageLabel } from '../logic/sweetspot'
import { ftpFromRamp, workoutDurationMin } from '../logic/workouts'

export interface BikeFormState extends BikeData {
  split: boolean
  parts: BikePart[]
}

export function emptyBike(workout?: BikeWorkout): BikeFormState {
  return {
    workoutKey: workout?.key,
    workoutName: workout?.name ?? 'Freie Fahrt',
    durationMin: workout ? workoutDurationMin(workout) : 60,
    split: false,
    parts: [{ durationMin: 0 }, { durationMin: 0 }],
  }
}

export function bikeFromState(s: BikeFormState): BikeData {
  const { split, parts, ...rest } = s
  if (!split) return { ...rest, parts: undefined }
  const c = combineParts(parts)
  return { ...rest, ...c, parts }
}

function MetricFields({ value, onChange }: { value: BikePart; onChange: (v: BikePart) => void }) {
  const set = <K extends keyof BikePart>(k: K, v: BikePart[K]) => onChange({ ...value, [k]: v })
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Dauer">
        <NumberInput value={value.durationMin} onChange={(v) => set('durationMin', v ?? 0)} suffix="min" />
      </Field>
      <Field label="Distanz">
        <NumberInput value={value.distanceKm} onChange={(v) => set('distanceKm', v)} suffix="km" step={0.1} />
      </Field>
      <Field label="Ø Watt">
        <NumberInput value={value.avgPower} onChange={(v) => set('avgPower', v)} suffix="W" />
      </Field>
      <Field label="kcal">
        <NumberInput value={value.kcal} onChange={(v) => set('kcal', v)} suffix="kcal" />
      </Field>
      <Field label="Puls Ø (optional)">
        <NumberInput value={value.avgHr} onChange={(v) => set('avgHr', v)} suffix="bpm" />
      </Field>
      <Field label="Puls max (optional)">
        <NumberInput value={value.maxHr} onChange={(v) => set('maxHr', v)} suffix="bpm" />
      </Field>
      <Field label="Höhenmeter">
        <NumberInput value={value.elevationM} onChange={(v) => set('elevationM', v)} suffix="hm" />
      </Field>
    </div>
  )
}

export function BikeForm({
  value,
  onChange,
  workouts,
  sweetSpot,
  onSweetSpotChange,
  saveRampFtp,
  onSaveRampFtpChange,
}: {
  value: BikeFormState
  onChange: (v: BikeFormState) => void
  workouts: BikeWorkout[]
  sweetSpot?: SessionSweetSpot
  onSweetSpotChange?: (v: SessionSweetSpot) => void
  saveRampFtp?: boolean
  onSaveRampFtpChange?: (v: boolean) => void
}) {
  const options = [...workouts.map((w) => ({ value: w.key ?? `id:${w.id}`, label: w.name })), { value: '__free', label: 'Freie Fahrt / anderes' }]
  const selected = value.workoutKey ?? '__free'
  const combined = value.split ? combineParts(value.parts) : null

  return (
    <div className="space-y-4">
      <Field label="Workout">
        <Select
          value={selected}
          options={options}
          onChange={(k) => {
            const w = workouts.find((x) => (x.key ?? `id:${x.id}`) === k)
            onChange({
              ...value,
              workoutKey: w ? k : undefined,
              workoutName: w?.name ?? 'Freie Fahrt',
              durationMin: w ? workoutDurationMin(w) : value.durationMin,
            })
          }}
        />
      </Field>

      {sweetSpot && onSweetSpotChange && (
        <div className="space-y-3 rounded-xl bg-warn/[0.08] p-3 shadow-[var(--rim)]">
          <Field label="Sweet-Spot-Stufe">
            <Select
              value={String(sweetSpot.stage)}
              options={SWEET_SPOT_STAGES.map((_, i) => ({ value: String(i), label: `Stufe ${i + 1}: ${stageLabel(i)}` }))}
              onChange={(v) => onSweetSpotChange({ ...sweetSpot, stage: Number(v) })}
            />
          </Field>
          <Segmented
            value={sweetSpot.completed ? 'yes' : 'no'}
            onChange={(v) => onSweetSpotChange({ ...sweetSpot, completed: v === 'yes' })}
            options={[
              { value: 'yes', label: '✓ Geschafft' },
              { value: 'no', label: '↻ Wiederholen' },
            ]}
          />
        </div>
      )}

      <Segmented
        value={value.split ? 'split' : 'one'}
        onChange={(v) => onChange({ ...value, split: v === 'split' })}
        options={[
          { value: 'one', label: 'Am Stück' },
          { value: 'split', label: 'In 2 Teilen gefahren' },
        ]}
      />

      {value.split ? (
        <>
          {value.parts.map((p, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <div className="mb-2 font-semibold">Teil {i + 1}</div>
              <MetricFields value={p} onChange={(np) => onChange({ ...value, parts: value.parts.map((x, j) => (j === i ? np : x)) })} />
            </div>
          ))}
          {combined && (
            <Alert>
              <strong>Zusammen:</strong> {combined.durationMin} min
              {combined.distanceKm ? ` · ${combined.distanceKm} km` : ''}
              {combined.avgPower ? ` · Ø ${combined.avgPower} W` : ''}
              {combined.avgHr ? ` · Ø ${combined.avgHr} bpm` : ''}
              {combined.kcal ? ` · ${combined.kcal} kcal` : ''}
            </Alert>
          )}
        </>
      ) : (
        <MetricFields value={value} onChange={(p) => onChange({ ...value, ...p })} />
      )}

      {value.workoutKey === 'ramp' && (
        <div className="space-y-2 rounded-xl bg-z2/[0.08] p-3 shadow-[var(--rim)]">
          <Field label="Beste Minute im Ramp-Test" hint="FTP = 75 % der besten Minute">
            <NumberInput value={value.rampBestMinute} onChange={(v) => onChange({ ...value, rampBestMinute: v })} suffix="W" />
          </Field>
          {value.rampBestMinute ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-bold">FTP: {ftpFromRamp(value.rampBestMinute)} W</span>
              {onSaveRampFtpChange && (
                <Button size="sm" variant={saveRampFtp ? 'success' : 'secondary'} onClick={() => onSaveRampFtpChange(!saveRampFtp)}>
                  {saveRampFtp ? '✓ Wird als FTP gespeichert' : 'Als neue FTP speichern'}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
