import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { discardDraft, formatTime } from '../db/drafts'
import { useNavigate } from 'react-router-dom'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Alert, Badge, Button, Card, Field, LinkButton, Modal, PageHeader, Rating, Stat, TextInput, fmtHours, fmtNum } from '../components/ui'
import { Ring, RotationDial, SegmentRing, slotHex } from '../components/rings'
import { ROTATION_SLOTS, findLegsBeforeSweetSpot, previewAction } from '../logic/rotation'
import { stageLabel, SWEET_SPOT_STAGES } from '../logic/sweetspot'
import { targetWatts, workoutDurationMin } from '../logic/workouts'
import { nextTestPhase } from '../logic/phases'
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
      <PageHeader
        title="Heute"
        subtitle={formatDate(today, { weekday: true })}
        action={
          plan.phase && (
            <Badge color={plan.phase.kind === 'deload' ? 'green' : plan.phase.kind === 'holiday' ? 'purple' : plan.phase.kind === 'build' ? 'orange' : 'blue'}>
              {plan.phase.name}
            </Badge>
          )
        }
      />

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
    <Card className="ring-2 ring-emerald-500/40">
      <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-500">{isBody ? 'Messung angefangen' : 'Einheit läuft'}</div>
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
      <section className="rounded-[1.75rem] bg-white px-5 pt-4 pb-5 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/[0.06]">
        <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
          <span>Als Nächstes dran</span>
          <span>
            Einheit {plan.settings.rotationOrder.indexOf(key) + 1} von {plan.settings.rotationOrder.length}
          </span>
        </div>
        <RotationDial order={plan.settings.rotationOrder} next={plan.next} size={232}>
          <span className="font-display text-[2.7rem] leading-[0.9]" style={{ color: slotHex(key) }}>
            {slot.shortName}
          </span>
          <span className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            {ss ? `${stageLabel(plan.sweetSpot.nextStage)} · ` : ''}
            {duration} min
          </span>
        </RotationDial>
        <h2 className="mt-2 text-center text-xl leading-tight font-bold">
          {key === 'sweetspot' ? `Sweet Spot ${stageLabel(plan.sweetSpot.nextStage)}` : slot.name}
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-center text-[0.95rem] text-slate-600 dark:text-slate-300">{workout?.description ?? slot.description}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Badge color={slotColor(key)}>{slotTypeLabel(key)}</Badge>
          {ss && (
            <Badge color="orange">
              Stufe {plan.sweetSpot.nextStage + 1} von 8{plan.sweetSpot.finished ? ', Progression geschafft' : ''}
            </Badge>
          )}
        </div>
        {target && (
          <div className="mt-4 flex items-end justify-center gap-3 border-t border-slate-200/70 pt-4 dark:border-white/[0.06]">
            <span className="font-display text-[3.4rem] leading-[0.85]">{target.min === target.max ? target.min : `${target.min}–${target.max}`}</span>
            <span className="pb-1 text-sm leading-tight text-slate-500">
              Watt Ziel
              <br />
              bei FTP {plan.ftp} W
            </span>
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
      </section>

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
      <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-500">Entlastungswoche</div>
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
      <ol className="relative">
        {rest.map((k, i) => {
          const isWarn = warnings.some((w) => w.index === i + 1)
          const label = k === 'sweetspot' ? `Sweet Spot ${stageLabel(ssStageAt(i + 1))}` : ROTATION_SLOTS[k].name
          return (
            <li key={i} className="scroll-reveal flex items-stretch gap-3">
              {/* Zeitleiste: farbiger Abschnitt je Einheit */}
              <span className="flex w-1.5 flex-col items-center py-1">
                <span className="w-1.5 flex-1 rounded-full" style={{ background: slotHex(k), opacity: 1 - i * 0.13 }} />
              </span>
              <span className="flex min-h-12 flex-1 items-center justify-between gap-2 border-b border-slate-200/70 py-2 last:border-0 dark:border-white/[0.06]">
                <span className={isWarn ? 'font-semibold text-amber-600' : ''}>{label}</span>
                <span className="shrink-0 text-xs text-slate-500">{isWarn ? 'Beine davor!' : slotTypeLabel(k)}</span>
              </span>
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
  const totals = yearTotals(plan.sessions, goals.year)
  const tile =
    'flex w-[11.5rem] shrink-0 flex-col items-center gap-3 rounded-[1.4rem] bg-white p-4 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/[0.06]'
  return (
    <>
      {/* Wischbare Reihe mit Ringen */}
      <div className="snap-row -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 scroll-px-4">
        <div className={tile}>
          <SegmentRing total={5} filled={Math.min(week.units, 5)} color="#22a4d4" size={104} label={`${week.units} von 5 Einheiten diese Woche`}>
            <span className="font-display text-4xl leading-none">{week.units}</span>
            <span className="text-xs text-slate-500">von 5</span>
          </SegmentRing>
          <div className="text-center">
            <div className="text-sm font-semibold">Einheiten diese Woche</div>
            <div className="text-xs text-slate-500">{streak > 0 ? `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} in Serie` : 'Ziel: 5 pro Woche'}</div>
          </div>
        </div>
        <div className={tile}>
          <SegmentRing
            total={8}
            filled={plan.sweetSpot.completedCount}
            highlight={plan.sweetSpot.finished ? undefined : plan.sweetSpot.nextStage}
            color="#ff6a33"
            size={104}
            label={`Sweet Spot: ${plan.sweetSpot.completedCount} von 8 Stufen`}
          >
            <span className="font-display text-2xl leading-none">{stageLabel(plan.sweetSpot.nextStage)}</span>
            <span className="text-xs text-slate-500">als Nächstes</span>
          </SegmentRing>
          <div className="text-center">
            <div className="text-sm font-semibold">Sweet Spot</div>
            <div className="text-xs text-slate-500">{plan.sweetSpot.completedCount} von 8 Stufen geschafft</div>
          </div>
        </div>
        {goals.km ? (
          <div className={tile}>
            <Ring value={totals.km / goals.km} color="#0c84b5" size={104} label={`Jahresziel ${totals.km} von ${goals.km} km`}>
              <span className="font-display text-3xl leading-none">{Math.round((totals.km / goals.km) * 100)} %</span>
              <span className="text-xs text-slate-500">{fmtNum(totals.km)} km</span>
            </Ring>
            <div className="text-center">
              <div className="text-sm font-semibold">Jahresziel {goals.year}</div>
              <div className="text-xs text-slate-500">{fmtNum(goals.km)} km</div>
            </div>
          </div>
        ) : null}
        {goals.hours ? (
          <div className={tile}>
            <Ring value={totals.hours / goals.hours} color="#8a78f0" size={104} label={`Jahresziel ${totals.hours} von ${goals.hours} Stunden`}>
              <span className="font-display text-3xl leading-none">{Math.round((totals.hours / goals.hours) * 100)} %</span>
              <span className="text-xs text-slate-500">{fmtNum(totals.hours, 1)} h</span>
            </Ring>
            <div className="text-center">
              <div className="text-sm font-semibold">Stunden {goals.year}</div>
              <div className="text-xs text-slate-500">Ziel {fmtNum(goals.hours)} h</div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Rad, Woche" value={fmtHours(week.bikeHours)} sub={`${fmtNum(week.bikeKm)} km`} />
        <Stat label="FTP" value={`${plan.ftp} W`} sub={plan.weight ? `${(plan.ftp / plan.weight).toFixed(2).replace('.', ',')} W/kg` : undefined} />
        <Stat label="Gewicht" value={plan.weight ? `${fmtNum(plan.weight, 1)}` : '–'} sub={plan.weight ? 'kg' : undefined} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <LinkButton to="/eintragen?context=extra" variant="secondary">
          Zusatzeinheit
        </LinkButton>
        <LinkButton to="/timer" variant="secondary">
          Timer
        </LinkButton>
      </div>
    </>
  )
}
