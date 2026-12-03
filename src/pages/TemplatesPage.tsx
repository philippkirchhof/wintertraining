import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import { usePlan } from '../hooks/data'
import { Alert, Badge, Button, Card, PageHeader, Segmented } from '../components/ui'
import { WorkoutProfile } from '../components/WorkoutProfile'
import { buildSweetSpotWorkout, workoutDurationMin, workoutToZwo, zwoToWorkout } from '../logic/workouts'
import { SWEET_SPOT_STAGES, stageLabel } from '../logic/sweetspot'
import { downloadFile, safeFilename } from '../lib/download'
import type { BikeWorkout } from '../types'

export default function TemplatesPage() {
  const [tab, setTab] = useState<'rad' | 'gym'>('rad')
  return (
    <div className="space-y-4">
      <PageHeader title="Workouts & Vorlagen" back="/mehr" />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'rad', label: '🚴 Rad-Workouts' },
          { value: 'gym', label: '🏋️ Gym-Vorlagen' },
        ]}
      />
      {tab === 'rad' ? <BikeList /> : <GymList />}
    </div>
  )
}

function BikeList() {
  const plan = usePlan()
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  if (!plan) return null
  const exportZwo = (w: BikeWorkout) => downloadFile(`${safeFilename(w.name)}.zwo`, workoutToZwo(w, plan.ftp), 'application/xml')

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          onClick={async () => {
            const id = await db.bikeWorkouts.add({
              name: 'Neues Workout',
              description: '',
              blocks: [{ type: 'warmup', durationSec: 600, power: 0.45, powerHigh: 0.65 }],
            })
            navigate(`/vorlagen/rad/${id}`)
          }}
        >
          + Neues Workout
        </Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          .zwo importieren
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".zwo,.xml,application/xml,text/xml"
          multiple
          hidden
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? [])
            let n = 0
            for (const f of files) {
              try {
                const w = zwoToWorkout(await f.text())
                if (w.blocks.length) {
                  await db.bikeWorkouts.add(w)
                  n++
                }
              } catch {
                /* ungültige Datei überspringen */
              }
            }
            setMsg(n ? `${n} Workout(s) importiert.` : 'Keine gültige .zwo-Datei gefunden.')
            e.target.value = ''
          }}
        />
      </div>
      {msg && <Alert tone="success">{msg}</Alert>}
      {plan.workouts.map((w) => (
        <Card key={w.id}>
          <Link to={`/vorlagen/rad/${w.id}`} className="block">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-bold">{w.name}</h3>
              <Badge>{workoutDurationMin(w)} min</Badge>
            </div>
            <WorkoutProfile workout={w} ftp={plan.ftp} />
            {w.description && <p className="mt-2 text-sm text-slate-500">{w.description}</p>}
          </Link>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => exportZwo(w)}>
            ⬇ .zwo exportieren
          </Button>
        </Card>
      ))}
      <Card title="Sweet-Spot-Stufen">
        <p className="mb-3 text-sm text-slate-500">Werden automatisch aus der Progression erzeugt. Aktuell: Stufe {plan.sweetSpot.nextStage + 1}.</p>
        <ul className="space-y-3">
          {SWEET_SPOT_STAGES.map((_, i) => {
            const w = buildSweetSpotWorkout(i)
            return (
              <li key={i}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className={i < plan.sweetSpot.completedCount ? 'text-slate-400 line-through' : i === plan.sweetSpot.nextStage ? 'font-bold' : ''}>
                    {i < plan.sweetSpot.completedCount ? '✓ ' : ''}Stufe {i + 1}: {stageLabel(i)} · {workoutDurationMin(w)} min
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => exportZwo(w)}>
                    ⬇ .zwo
                  </Button>
                </div>
                <WorkoutProfile workout={w} ftp={plan.ftp} height={36} />
              </li>
            )
          })}
        </ul>
      </Card>
    </>
  )
}

function GymList() {
  const plan = usePlan()
  if (!plan) return null
  return (
    <>
      {plan.templates.map((t) => (
        <Link key={t.id} to={`/vorlagen/gym/${t.id}`} className="block">
          <Card>
            <h3 className="font-bold">{t.name}</h3>
            <ul className="mt-2 space-y-0.5 text-sm text-slate-600 dark:text-slate-400">
              {t.exercises.map((e) => (
                <li key={e.id}>
                  {e.name} {e.sets}×{e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}
                  {e.perSide ? '/Bein' : ''}
                  {e.optional ? ' (optional)' : ''}
                </li>
              ))}
              <li className="text-slate-500">
                {t.coreName}: {t.core.map((c) => c.name.replace(/ \(je Seite\)/, '')).join(', ')}
              </li>
            </ul>
          </Card>
        </Link>
      ))}
    </>
  )
}
