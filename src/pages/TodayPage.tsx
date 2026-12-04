import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { discardDraft, formatTime } from '../db/drafts'
import { useNavigate } from 'react-router-dom'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Alert, Badge, Button, Card, Field, LinkButton, Modal, Rating, Stat, TextInput, fmtHours, fmtNum } from '../components/ui'
import { ROTATION_SLOTS, findLegsBeforeSweetSpot, previewAction } from '../logic/rotation'
import { stageLabel, SWEET_SPOT_STAGES } from '../logic/sweetspot'
import { targetWatts, workoutDurationMin } from '../logic/workouts'
import { PHASE_LABELS, nextTestPhase } from '../logic/phases'
import { weekStreak, weekSummary, yearTotals } from '../logic/stats'
import { daysBetween, formatDate, todayISO } from '../lib/dates'
import { addRecoveryCheck, logRestDay, skipSlot, swapNext, undoLastAction } from '../db/actions'
import { slotColor, slotTypeLabel } from '../components/slotStyle'
import type { Draft, SlotKey } from '../types'

export default function TodayPage() {
  const today = todayISO()
  const plan = usePlan(today)
  const drafts = useLiveQuery(() => db.drafts.toArray(), [])
  if (!plan) return <div className="p-8 text-center text-slate-500">Lade …</div>

  return (
    <div className="space-y-4">
      <header className="pt-safe flex items-end justify-between pt-4">
        <div>
          <div className="text-sm text-slate-500">{formatDate(today, { weekday: true })}</div>
          <h1 className="text-3xl font-bold">Heute</h1>
        </div>
        {plan.phase && (
          <Badge color={plan.phase.kind === 'deload' ? 'green' : plan.phase.kind === 'holiday' ? 'purple' : plan.phase.kind === 'build' ? 'orange' : 'blue'}>
            {plan.phase.name}
          </Badge>
        )}
      </header>

      <TestHint plan={plan} today={today} />
      {drafts
        ?.filter((d) => d.id === 'body')
        .map((d) => (
          <RunningDraftCard key={d.id} draft={d} />
        ))}
      {drafts?.find((d) => d.id === 'session') ? (
        <RunningDraftCard draft={drafts.find((d) => d.id === 'session')!} />
      ) : plan.deload ? (
        <DeloadCard plan={plan} />
      ) : (
        <NextUpCard plan={plan} today={today} />
      )}
      {!plan.deload && <UpcomingList plan={plan} />}
      <KeyFigures plan={plan} today={today} />
    </div>
  )
}

/** Statt „Als Nächstes dran": eine angefangene Einheit fortsetzen */
function RunningDraftCard({ draft }: { draft: Draft }) {
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  const isBody = draft.id === 'body'
  return (
    <Card className="ring-2 ring-emerald-500/50">
      <div className="text-xs font-semibold tracking-wide text-emerald-600 uppercase">{isBody ? 'Messung angefangen' : 'Einheit läuft'}</div>
      <h2 className="mt-1 text-2xl leading-tight font-bold">{draft.title}</h2>
      <p className="mt-1 text-sm text-slate-500">
        Gestartet um {formatTime(draft.startedAt)} Uhr · zuletzt gespeichert {formatTime(draft.updatedAt)} Uhr
      </p>
      <div className="mt-4 grid gap-2">
        <Button size="lg" variant="success" onClick={() => navigate(draft.route)}>
          ▶ {isBody ? 'Messung fortsetzen' : 'Einheit fortsetzen'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}>
          Verwerfen
        </Button>
      </div>
      <Modal open={confirm} title={isBody ? 'Messung verwerfen?' : 'Laufende Einheit verwerfen?'} onClose={() => setConfirm(false)}>
        <p className="mb-4 text-slate-600 dark:text-slate-300">Alle bisher eingegebenen Werte werden gelöscht.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              await discardDraft(db, draft.id)
              setConfirm(false)
            }}
          >
            Verwerfen
          </Button>
        </div>
      </Modal>
    </Card>
  )
}

function TestHint({ plan, today }: { plan: PlanInfo; today: string }) {
  const test = nextTestPhase(plan.phases, today)
  if (!test) return null
  const days = daysBetween(today, test.start)
  if (days > 14) return null
  return (
    <Alert tone="info">
      <strong>FTP-Test {days <= 0 ? 'steht diese Woche an' : `in ${days} Tagen`}:</strong> {test.name} ({formatDate(test.start, { year: false })}–
      {formatDate(test.end, { year: false })}). Ausgeruht fahren, danach FTP unter „FTP &amp; Zonen" eintragen.
    </Alert>
  )
}

function useSlotDetails(plan: PlanInfo, key: SlotKey) {
  const slot = ROTATION_SLOTS[key]
  const workout = slot.kind === 'bike' ? plan.workoutForSlot(key) : undefined
  const duration = workout ? workoutDurationMin(workout) : (slot.defaultDurationMin ?? 60)
  const target = workout ? targetWatts(workout, plan.ftp) : null
  return { slot, workout, duration, target }
}

function NextUpCard({ plan, today }: { plan: PlanInfo; today: string }) {
  const navigate = useNavigate()
  const key = plan.next[0]
  const { slot, workout, duration, target } = useSlotDetails(plan, key)
  const [confirm, setConfirm] = useState<null | 'skip' | 'swap'>(null)
  const [restOpen, setRestOpen] = useState(false)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const [undoMsg, setUndoMsg] = useState<string | null>(null)
  const currentWarnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)

  const ss = key === 'sweetspot' ? SWEET_SPOT_STAGES[plan.sweetSpot.nextStage] : undefined

  return (
    <>
      <Card className="ring-2 ring-accent-500/40">
        <div className="text-xs font-semibold tracking-wide text-accent-600 uppercase dark:text-accent-400">Als Nächstes dran</div>
        <h2 className="mt-1 text-2xl leading-tight font-bold">{key === 'sweetspot' ? `Sweet Spot ${stageLabel(plan.sweetSpot.nextStage)}` : slot.name}</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge color={slotColor(key)}>{slotTypeLabel(key)}</Badge>
          <Badge>{duration} min</Badge>
          {ss && (
            <Badge color="yellow">
              Stufe {plan.sweetSpot.nextStage + 1}/8{plan.sweetSpot.finished ? ' · Progression geschafft' : ''}
            </Badge>
          )}
        </div>
        <p className="mt-3 text-slate-600 dark:text-slate-300">{workout?.description ?? slot.description}</p>
        {target && (
          <div className="mt-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
            <div className="text-xs text-slate-500">Ziel-Watt (FTP {plan.ftp} W)</div>
            <div className="text-3xl font-bold tabular-nums">
              {target.min === target.max ? target.min : `${target.min}–${target.max}`} <span className="text-lg font-semibold">W</span>
            </div>
          </div>
        )}
        {slot.kind === 'bike' && duration > 75 && (
          <div className="mt-3">
            <Alert tone="info">
              🍬 <strong>Verpflegung:</strong> Ab Minute 40 alle 15 min ~6 Gummibärchen (30–40 g KH pro Stunde).
            </Alert>
          </div>
        )}
        {currentWarnings.length > 0 && (
          <div className="mt-3">
            <Alert tone="warn">
              ⚠️ In der Vorschau liegt {ROTATION_SLOTS[currentWarnings[0].before].shortName} direkt vor dem Sweet Spot. Beintraining vor harten Intervallen
              vermeiden.
            </Alert>
          </div>
        )}

        <div className="mt-4 grid gap-2">
          {slot.intensity === 'hard' && (
            <Button variant="secondary" onClick={() => setRecoveryOpen(true)}>
              Erholungs-Check vor dem Training
            </Button>
          )}
          <Button size="lg" variant="success" onClick={() => navigate(`/eintragen?slot=${key}`)}>
            ✓ Erledigt eintragen
          </Button>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" className="px-1 text-[15px]" onClick={() => setConfirm('skip')}>
              Überspringen
            </Button>
            <Button variant="secondary" onClick={() => setConfirm('swap')}>
              Tauschen
            </Button>
            <Button variant="secondary" onClick={() => setRestOpen(true)}>
              Pausetag
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              const last = await undoLastAction()
              setUndoMsg(
                last
                  ? `${last.type === 'skip' ? 'Überspringen' : 'Tauschen'} vom ${formatDate(last.date)} rückgängig gemacht.`
                  : 'Nichts zum Rückgängigmachen.',
              )
              setTimeout(() => setUndoMsg(null), 3000)
            }}
          >
            Letztes Überspringen/Tauschen rückgängig
          </Button>
          {undoMsg && <p className="text-center text-sm text-slate-500">{undoMsg}</p>}
        </div>
      </Card>

      <ConfirmActionModal plan={plan} action={confirm} today={today} onClose={() => setConfirm(null)} />
      <RestDayModal open={restOpen} onClose={() => setRestOpen(false)} />
      <RecoveryModal open={recoveryOpen} onClose={() => setRecoveryOpen(false)} today={today} />
    </>
  )
}

function ConfirmActionModal({ plan, action, today, onClose }: { plan: PlanInfo; action: null | 'skip' | 'swap'; today: string; onClose: () => void }) {
  if (!action) return null
  const preview = previewAction(plan.settings.rotationOrder, plan.rotation, action, 5)
  const current = plan.next[0]
  return (
    <Modal open title={action === 'skip' ? 'Einheit überspringen?' : 'Mit der nächsten tauschen?'} onClose={onClose}>
      <p className="mb-3 text-slate-600 dark:text-slate-300">
        {action === 'skip'
          ? `„${ROTATION_SLOTS[current].name}" fällt aus. Danach geht es so weiter:`
          : `„${ROTATION_SLOTS[plan.next[1]].name}" wird vorgezogen. Neue Reihenfolge:`}
      </p>
      <ol className="mb-3 space-y-1">
        {preview.next.map((k, i) => (
          <li key={i} className={`flex items-center gap-2 ${preview.warnings.some((w) => w.index === i) ? 'font-bold text-amber-600' : ''}`}>
            <span className="w-5 text-right text-slate-400">{i + 1}.</span> {ROTATION_SLOTS[k].name}
          </li>
        ))}
      </ol>
      {preview.warnings.length > 0 && (
        <div className="mb-3">
          <Alert tone="warn">
            ⚠️ Achtung: Dann liegt <strong>{ROTATION_SLOTS[preview.warnings[0].before].shortName}</strong> direkt vor dem Sweet Spot. Vor dem Sweet Spot darf
            nie Gym 1 oder Gym 2 liegen.
          </Alert>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          variant={preview.warnings.length ? 'danger' : 'primary'}
          onClick={async () => {
            if (action === 'skip') await skipSlot(today, current)
            else await swapNext(today)
            onClose()
          }}
        >
          {preview.warnings.length ? 'Trotzdem' : action === 'skip' ? 'Überspringen' : 'Tauschen'}
        </Button>
      </div>
    </Modal>
  )
}

function RestDayModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  return (
    <Modal open={open} title="Pausetag eintragen" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">Die Rotation bleibt stehen, die nächste Einheit ändert sich nicht.</p>
        <Field label="Datum">
          <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Notiz (optional)">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. krank, Termin, müde" />
        </Field>
        <Button
          className="w-full"
          onClick={async () => {
            await logRestDay(date, note || undefined)
            setNote('')
            onClose()
          }}
        >
          Pausetag speichern
        </Button>
      </div>
    </Modal>
  )
}

function RecoveryModal({ open, onClose, today }: { open: boolean; onClose: () => void; today: string }) {
  const navigate = useNavigate()
  const [sleep, setSleep] = useState<number>()
  const [legs, setLegs] = useState<number>()
  const [mood, setMood] = useState<number>()
  const complete = sleep && legs && mood
  const avg = complete ? (sleep + legs + mood) / 3 : 0
  const bad = complete && (avg < 3 || Math.min(sleep, legs, mood) <= 1)

  return (
    <Modal open={open} title="Erholungs-Check" onClose={onClose}>
      <div className="space-y-4">
        <Field label="Schlaf">
          <Rating value={sleep} onChange={setSleep} labels={['schlecht', 'super']} />
        </Field>
        <Field label="Beine">
          <Rating value={legs} onChange={setLegs} labels={['schwer', 'frisch']} />
        </Field>
        <Field label="Stimmung">
          <Rating value={mood} onChange={setMood} labels={['mies', 'top']} />
        </Field>
        {complete &&
          (bad ? (
            <Alert tone="warn">
              Deine Werte sind heute eher schlecht (Ø {avg.toFixed(1).replace('.', ',')}). Vorschlag: <strong>Sweet Spot gegen Zone 2 tauschen</strong>. Du
              fährst heute Zone 2 Grundlage 60 als Zusatzeinheit, der Sweet Spot bleibt als Nächstes dran.
            </Alert>
          ) : (
            <Alert tone="success">Gute Werte (Ø {avg.toFixed(1).replace('.', ',')}). Viel Erfolg beim Sweet Spot!</Alert>
          ))}
        <div className="grid gap-2">
          {bad && (
            <Button
              onClick={async () => {
                await addRecoveryCheck({ date: today, sleep: sleep!, legs: legs!, mood: mood! })
                navigate('/eintragen?context=extra&workout=z2base')
              }}
            >
              Heute Zone 2 statt Sweet Spot
            </Button>
          )}
          <Button
            variant={bad ? 'secondary' : 'primary'}
            disabled={!complete}
            onClick={async () => {
              await addRecoveryCheck({ date: today, sleep: sleep!, legs: legs!, mood: mood! })
              onClose()
            }}
          >
            {bad ? 'Trotzdem Sweet Spot fahren' : 'Speichern'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function DeloadCard({ plan }: { plan: PlanInfo }) {
  const navigate = useNavigate()
  const items = plan.deload!
  return (
    <Card className="ring-2 ring-emerald-500/40">
      <div className="text-xs font-semibold tracking-wide text-emerald-600 uppercase">Entlastungswoche</div>
      <h2 className="mt-1 text-2xl font-bold">{plan.phase!.name}</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Die Rotation pausiert. Diese Woche nur lockere Einheiten, keine harten Intervalle. Danach geht es mit {ROTATION_SLOTS[plan.next[0]].shortName} weiter.
      </p>
      <ul className="mt-4 space-y-2">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${it.done ? 'bg-emerald-600 text-white' : 'bg-slate-300 dark:bg-slate-700'}`}
            >
              {it.done ? '✓' : i + 1}
            </span>
            <div className="flex-1">
              <div className="font-semibold">{it.name}</div>
              <div className="text-xs text-slate-500">{it.hint}</div>
            </div>
            {!it.done && (
              <Button
                size="sm"
                onClick={() =>
                  navigate(
                    it.type === 'gym'
                      ? `/eintragen?context=deload&template=${it.gymKey}`
                      : `/eintragen?context=deload&workout=${it.type === 'ramp' ? 'ramp' : 'deload45'}`,
                  )
                }
              >
                Eintragen
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <Button variant="ghost" size="sm" className="w-full" onClick={() => navigate('/eintragen?context=extra')}>
          Andere Einheit eintragen
        </Button>
      </div>
    </Card>
  )
}

function UpcomingList({ plan }: { plan: PlanInfo }) {
  const rest = plan.next.slice(1, 6)
  const warnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)
  // n-ter Sweet Spot in der Vorschau → Stufe nextStage + n (vorausgesetzt, jede wird geschafft)
  const ssStageAt = (j: number) => Math.min(plan.sweetSpot.nextStage + plan.next.slice(0, j).filter((k) => k === 'sweetspot').length, 7)
  return (
    <Card title="Danach">
      <ol className="space-y-2">
        {rest.map((k, i) => {
          const isWarn = warnings.some((w) => w.index === i + 1)
          const label = k === 'sweetspot' ? `Sweet Spot ${stageLabel(ssStageAt(i + 1))}` : ROTATION_SLOTS[k].name
          return (
            <li key={i} className="flex items-center gap-3">
              <span className="w-5 text-right text-sm text-slate-400">{i + 2}.</span>
              <span
                className={`h-2.5 w-2.5 rounded-full ${slotColor(k) === 'purple' ? 'bg-purple-500' : slotColor(k) === 'blue' ? 'bg-sky-500' : 'bg-orange-500'}`}
              />
              <span className={`flex-1 ${isWarn ? 'font-semibold text-amber-600' : ''}`}>{label}</span>
              {isWarn && <span title="Beine vor Sweet Spot">⚠️</span>}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

function KeyFigures({ plan, today }: { plan: PlanInfo; today: string }) {
  const week = weekSummary(plan.sessions, today)
  const streak = weekStreak(plan.sessions, today)
  const goals = plan.settings.yearGoals
  const year = goals.year
  const totals = yearTotals(plan.sessions, year)
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat
          label="Einheiten diese Woche"
          value={week.units}
          sub={streak > 0 ? `🔥 ${streak} ${streak === 1 ? 'Woche' : 'Wochen'} ≥ 5` : 'Streak: Woche mit ≥ 5'}
        />
        <Stat label="Rad diese Woche" value={fmtHours(week.bikeHours)} sub={`${fmtNum(week.bikeKm)} km`} />
        <Stat label="Aktuelle FTP" value={`${plan.ftp} W`} sub={plan.weight ? `${(plan.ftp / plan.weight).toFixed(2).replace('.', ',')} W/kg` : undefined} />
        <Stat label="Gewicht" value={plan.weight ? `${fmtNum(plan.weight, 1)} kg` : '–'} />
        <Stat
          label="Phase"
          value={plan.phase ? PHASE_LABELS[plan.phase.kind] : '–'}
          sub={plan.phase ? `bis ${formatDate(plan.phase.end, { year: false })}` : undefined}
        />
        <Stat label="Sweet Spot" value={stageLabel(plan.sweetSpot.nextStage)} sub={`${plan.sweetSpot.completedCount}/8 Stufen`} />
      </div>
      {(goals.km || goals.hours) && (
        <Card title={`Jahresziel ${year}`}>
          <div className="space-y-3">
            {goals.km ? <Progress label="Kilometer" value={totals.km} goal={goals.km} unit="km" /> : null}
            {goals.hours ? <Progress label="Stunden" value={totals.hours} goal={goals.hours} unit="h" /> : null}
          </div>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-2">
        <LinkButton to="/eintragen?context=extra" variant="secondary">
          + Zusatzeinheit
        </LinkButton>
        <LinkButton to="/timer" variant="secondary">
          ⏱ Timer
        </LinkButton>
      </div>
    </>
  )
}

function Progress({ label, value, goal, unit }: { label: string; value: number; goal: number; unit: string }) {
  const pct = Math.min(100, (value / goal) * 100)
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums">
          {fmtNum(value, 1)} / {fmtNum(goal)} {unit}
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div className="h-full rounded-full bg-accent-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
