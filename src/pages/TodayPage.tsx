import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { discardDraft, formatTime } from '../db/drafts'
import { Link, useNavigate } from 'react-router-dom'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Alert, Aurora, Button, Field, LinkButton, Modal, Rating, TextInput, cx, fmtHours, fmtNum, type Tone } from '../components/ui'
import { Icon, type IconName } from '../components/icons'
import { UNIT_MEDIA } from '../components/media'
import { ROTATION_SLOTS, findLegsBeforeSweetSpot, previewAction } from '../logic/rotation'
import { stageLabel } from '../logic/sweetspot'
import { targetWatts, workoutDurationMin } from '../logic/workouts'
import { nextTestPhase } from '../logic/phases'
import { weekStreak, weekSummary, yearTotals } from '../logic/stats'
import { daysBetween, formatDate, todayISO } from '../lib/dates'
import { addRecoveryCheck, logRestDay, skipSlot, swapNext, undoLastAction } from '../db/actions'
import type { Draft, SlotKey } from '../types'

/**
 * „Heute“ im Designsystem „Tiefe“:
 * Ebene 0 Polarlicht in der Farbe der Einheit, davor die riesige Überschrift hinter einer Glasscheibe
 * (Tiefeneffekt wie beim iPhone-Sperrbildschirm), Rotationsband, die nächsten Einheiten als Kartenstapel,
 * darüber schiebt sich das Blatt mit den Aktionen und Werten.
 */
export default function TodayPage() {
  const today = todayISO()
  const plan = usePlan(today)
  const drafts = useLiveQuery(() => db.drafts.toArray(), [])
  if (!plan) return <div className="p-8 text-center text-slate-500">Lade …</div>
  const sessionDraft = drafts?.find((d) => d.id === 'session')
  const bodyDraft = drafts?.find((d) => d.id === 'body')
  const key = plan.next[0]
  const tone: Tone = sessionDraft ? (sessionDraft.unitType === 'gym' ? 'gym' : 'easy') : plan.deload ? 'calm' : UNIT_MEDIA[key].tone

  return (
    <div>
      <Aurora tone={tone} height={820} />
      <div className="relative">
        <div className="pt-safe flex min-h-14 items-center justify-between gap-3 pt-2">
          <span className="text-[13px] font-medium text-ink-soft">
            {formatDate(today, { weekday: true, year: false })}
            {plan.phase && ` · ${plan.phase.name}`}
          </span>
          <Link to="/phasen" aria-label="Phasen" className="glass flex h-11 w-11 items-center justify-center rounded-xl text-ink">
            <Icon name="calendar" />
          </Link>
        </div>
        {sessionDraft ? <DraftHead draft={sessionDraft} /> : plan.deload ? <DeloadHead plan={plan} /> : <NextUpHead plan={plan} />}
        <RotationBand plan={plan} />
        {!plan.deload && <NextDeck plan={plan} skipFirst={!sessionDraft} />}
      </div>

      {/* Ebene 2: Blatt mit Werkzeugen und Werten */}
      <div className="sheet relative -mx-4 -mt-6 min-h-[55vh] space-y-6 rounded-t-[18px] px-4 pt-2.5 pb-4">
        <div className="mx-auto h-1 w-8 rounded-sm bg-white/25" aria-hidden />
        {sessionDraft ? <DraftActions draft={sessionDraft} /> : !plan.deload && <NextUpActions plan={plan} today={today} />}
        {bodyDraft && <RunningDraftRow draft={bodyDraft} />}
        <TestHint plan={plan} today={today} />
        {!sessionDraft && !plan.deload && <NextUpNotes plan={plan} today={today} />}
        {plan.deload && !sessionDraft && <DeloadList plan={plan} />}
        <KeyFigures plan={plan} today={today} />
      </div>
    </div>
  )
}

const HERO_TITLE: Record<SlotKey, string> = {
  gym1: 'Gym 1',
  gym2: 'Gym 2',
  gym3: 'Gym 3',
  z2base: 'Zone 2',
  z2long: 'Z2 Lang',
  sweetspot: 'Sweet Spot',
}

/**
 * Riesige Überschrift über die volle Bildschirmbreite: die Schriftgröße wird so berechnet,
 * dass der Text genau von Rand zu Rand reicht. Das untere Drittel liegt hinter einer Glasscheibe.
 */
function DepthTitle({ kicker, title, front }: { kicker: ReactNode; title: string; front: ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLHeadingElement>(null)
  const [size, setSize] = useState(120)
  useLayoutEffect(() => {
    const box = boxRef.current
    const text = textRef.current
    if (!box || !text) return
    const fit = () => {
      // bei 100px messen (breiteste Zeile), dann auf die Breite skalieren (max. 300px)
      const prev = text.style.fontSize
      text.style.fontSize = '100px'
      const w = Math.max(...Array.from(text.children, (c) => (c as HTMLElement).scrollWidth))
      text.style.fontSize = prev
      if (w > 0) setSize(Math.min(300, Math.floor((box.clientWidth / w) * 100 * 0.96)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [title])
  return (
    <div className="mt-3">
      <div className="text-sm font-medium text-ink-soft">{kicker}</div>
      <div ref={boxRef} className="-mx-3 mt-4">
        <h1 ref={textRef} className="mega-full text-ink [text-shadow:0_30px_60px_rgba(0,0,0,0.55)]" style={{ fontSize: size }}>
          {title.split(' ').map((line, i) => (
            <span key={i} className="block w-max">
              {line}
            </span>
          ))}
        </h1>
      </div>
      <div
        className="glass-clear relative flex min-h-[54px] items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm font-semibold"
        style={{ marginTop: -size * 0.3 }}
      >
        {front}
      </div>
    </div>
  )
}

function useSlotDetails(plan: PlanInfo, key: SlotKey) {
  const slot = ROTATION_SLOTS[key]
  const workout = slot.kind === 'bike' ? plan.workoutForSlot(key) : undefined
  const duration = workout ? workoutDurationMin(workout) : (slot.defaultDurationMin ?? 60)
  const target = workout ? targetWatts(workout, plan.ftp) : null
  return { slot, workout, duration, target }
}

/** Unterzeile einer Einheit: Vorlage/Workout und Ziel */
function slotSubline(plan: PlanInfo, key: SlotKey, target: { min: number; max: number } | null) {
  const slot = ROTATION_SLOTS[key]
  if (key === 'sweetspot') return `Stufe ${plan.sweetSpot.nextStage + 1}/8 · ${stageLabel(plan.sweetSpot.nextStage)}`
  if (slot.kind === 'gym') {
    const t = slot.templateKey ? plan.templates.find((x) => x.key === slot.templateKey) : undefined
    const name = slot.name.split(' – ')[1]?.split(' + ')[0] ?? slot.name
    return t ? `${name} · ${t.exercises.length} Übungen` : name
  }
  return target ? `${target.min === target.max ? target.min : `${target.min}–${target.max}`} W` : slot.shortName
}

function NextUpHead({ plan }: { plan: PlanInfo }) {
  const key = plan.next[0]
  const { duration, target } = useSlotDetails(plan, key)
  const pos = plan.settings.rotationOrder.indexOf(key) + 1
  return (
    <DepthTitle
      kicker={`Als Nächstes${pos > 0 ? ` · Einheit ${pos} von ${plan.settings.rotationOrder.length}` : ''}`}
      title={HERO_TITLE[key]}
      front={
        <>
          <span className="truncate">{slotSubline(plan, key, target)}</span>
          <span className="key-mint shrink-0 rounded-md px-2 py-1 text-[13px]">{duration} min</span>
        </>
      }
    />
  )
}

function shortTitle(t: string) {
  return t.split(' – ')[0].split(' (')[0]
}

function DraftHead({ draft }: { draft: Draft }) {
  return (
    <DepthTitle
      kicker={`Läuft seit ${formatTime(draft.startedAt)} Uhr`}
      title={shortTitle(draft.title)}
      front={
        <>
          <span className="truncate">{draft.title}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-mint">
            <span className="h-2 w-2 rounded-full bg-mint" aria-hidden />
            Entwurf gesichert
          </span>
        </>
      }
    />
  )
}

function DeloadHead({ plan }: { plan: PlanInfo }) {
  const done = plan.deload!.filter((d) => d.done).length
  return (
    <DepthTitle
      kicker="Entlastungswoche · locker bleiben"
      title="Entlastung"
      front={
        <>
          <span className="truncate">Keine harten Intervalle</span>
          <span className="key-mint shrink-0 rounded-md px-2 py-1 text-[13px]">
            {done}/{plan.deload!.length} erledigt
          </span>
        </>
      }
    />
  )
}

/** Die 6er-Rotation als Band: erledigte Einheiten dieses Durchlaufs farbig, die aktuelle weiß umrandet */
function RotationBand({ plan }: { plan: PlanInfo }) {
  const order = plan.settings.rotationOrder
  const current = plan.next[0]
  const idx = order.indexOf(current)
  return (
    <ol className="mt-4 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))` }} aria-label="Rotation">
      {order.map((k, i) => {
        const done = !plan.deload && i < idx
        const now = !plan.deload && i === idx
        return (
          <li
            key={k}
            aria-current={now ? 'step' : undefined}
            aria-label={`${ROTATION_SLOTS[k].shortName}${done ? ', erledigt' : now ? ', als Nächstes' : ''}`}
            className={cx(
              'grid h-[30px] place-items-center rounded-[4px] text-[11px] font-bold tracking-[0.02em]',
              now
                ? 'bg-ink text-[#0a1312] shadow-[0_0_0_2px_var(--ground),0_0_0_3px_var(--ink),0_8px_20px_-6px_rgba(255,255,255,0.4)]'
                : done
                  ? 'text-[#0a1312]'
                  : 'bg-white/[0.08] text-slate-400 shadow-[var(--rim)]',
            )}
            style={done ? { background: UNIT_MEDIA[k].color } : undefined}
          >
            {UNIT_MEDIA[k].code}
          </li>
        )
      })}
    </ol>
  )
}

/** Die nächsten Einheiten als gestapelte Glaskarten */
function NextDeck({ plan, skipFirst }: { plan: PlanInfo; skipFirst: boolean }) {
  const navigate = useNavigate()
  const warnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)
  const start = skipFirst ? 1 : 0
  const cards = plan.next.slice(start, start + 2)
  if (!cards.length) return null
  return (
    <div className="relative mt-4 h-[104px]">
      {[...cards].reverse().map((k) => {
        const i = cards.indexOf(k)
        const back = i === 1
        const warn = warnings.some((w) => w.index === start + i)
        const { target } = slotDetailsStatic(plan, k)
        return (
          <button
            key={`${k}-${i}`}
            type="button"
            onClick={() => navigate(`/eintragen?slot=${k}`)}
            className={cx(
              'glass absolute flex h-[62px] items-start justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-[13px] text-ink-soft',
              back ? 'inset-x-5 top-0 opacity-75' : 'inset-x-2 top-[34px]',
            )}
          >
            <span className="flex min-w-0 items-center">
              <span
                className="mr-2 inline-grid h-5 min-w-6 place-items-center rounded-[4px] px-1 text-[10px] font-extrabold text-[#0a1312]"
                style={{ background: UNIT_MEDIA[k].color }}
              >
                {UNIT_MEDIA[k].code}
              </span>
              <b className="truncate font-semibold text-ink">{ROTATION_SLOTS[k].shortName}</b>
            </span>
            <span className={cx('shrink-0', warn && 'font-semibold text-[#ffc861]')}>{warn ? 'Beine davor' : slotSubline(plan, k, target)}</span>
          </button>
        )
      })}
    </div>
  )
}

function slotDetailsStatic(plan: PlanInfo, key: SlotKey) {
  const slot = ROTATION_SLOTS[key]
  const workout = slot.kind === 'bike' ? plan.workoutForSlot(key) : undefined
  return { target: workout ? targetWatts(workout, plan.ftp) : null }
}

function ActionKey({ icon, label, onClick, main }: { icon: IconName; label: string; onClick: () => void; main?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cx('flex flex-col items-center gap-1.5 text-[13px]', main ? 'font-semibold text-ink' : 'text-ink-soft')}>
      <span
        className={cx('flex h-[58px] w-[58px] items-center justify-center rounded-xl transition-transform active:scale-95', main ? 'key-mint' : 'key text-ink')}
      >
        <Icon name={icon} />
      </span>
      {label}
    </button>
  )
}

function NextUpActions({ plan, today }: { plan: PlanInfo; today: string }) {
  const navigate = useNavigate()
  const key = plan.next[0]
  const [confirm, setConfirm] = useState<null | 'skip' | 'swap'>(null)
  const [restOpen, setRestOpen] = useState(false)
  return (
    <>
      <div className="grid grid-cols-4 gap-2">
        <ActionKey main icon="check" label="Eintragen" onClick={() => navigate(`/eintragen?slot=${key}`)} />
        <ActionKey icon="skip" label="Weiter" onClick={() => setConfirm('skip')} />
        <ActionKey icon="swap" label="Tauschen" onClick={() => setConfirm('swap')} />
        <ActionKey icon="moon" label="Pause" onClick={() => setRestOpen(true)} />
      </div>
      <ConfirmActionModal plan={plan} action={confirm} today={today} onClose={() => setConfirm(null)} />
      <RestDayModal open={restOpen} onClose={() => setRestOpen(false)} />
    </>
  )
}

function DraftActions({ draft }: { draft: Draft }) {
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <div className="flex gap-2">
        <Button className="min-h-14 flex-1 text-[1.05rem]" onClick={() => navigate(draft.route)}>
          Fortsetzen
        </Button>
        <Button variant="secondary" className="min-h-14 px-5" onClick={() => setConfirm(true)}>
          <Icon name="undo" size={20} />
          Verwerfen
        </Button>
      </div>
      <DiscardModal open={confirm} draft={draft} onClose={() => setConfirm(false)} />
    </>
  )
}

function DiscardModal({ open, draft, onClose }: { open: boolean; draft: Draft; onClose: () => void }) {
  const isBody = draft.id === 'body'
  return (
    <Modal open={open} title={isBody ? 'Messung verwerfen?' : 'Laufende Einheit verwerfen?'} onClose={onClose}>
      <p className="mb-4 text-ink-soft">Alle bisher eingegebenen Werte werden gelöscht.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          variant="danger"
          onClick={async () => {
            await discardDraft(db, draft.id)
            onClose()
          }}
        >
          Verwerfen
        </Button>
      </div>
    </Modal>
  )
}

/** Angefangene Körper-Messung als schmale Zeile im Blatt */
function RunningDraftRow({ draft }: { draft: Draft }) {
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface p-3 shadow-card">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-mint/15 text-mint">
        <Icon name="heart" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{draft.title}</div>
        <div className="text-[13px] text-ink-soft">angefangen um {formatTime(draft.startedAt)} Uhr</div>
      </div>
      <Button size="sm" variant="primary" onClick={() => navigate(draft.route)}>
        Weiter
      </Button>
      <button type="button" aria-label="Verwerfen" className="key h-11 w-11 rounded-xl text-ink-soft" onClick={() => setConfirm(true)}>
        ✕
      </button>
      <DiscardModal open={confirm} draft={draft} onClose={() => setConfirm(false)} />
    </div>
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

/** Hinweise zur nächsten Einheit im Blatt: nur wenn nötig */
function NextUpNotes({ plan, today }: { plan: PlanInfo; today: string }) {
  const key = plan.next[0]
  const { slot, workout, duration } = useSlotDetails(plan, key)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const [undoMsg, setUndoMsg] = useState<string | null>(null)
  const warnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)
  return (
    <section className="space-y-3">
      <p className="text-[1.05rem] leading-snug text-ink-soft">
        <span className="font-semibold text-ink">{key === 'sweetspot' ? `Sweet Spot ${stageLabel(plan.sweetSpot.nextStage)}.` : `${slot.name}.`}</span>{' '}
        {workout?.description ?? slot.description}
      </p>
      {slot.kind === 'bike' && duration > 75 && (
        <Alert tone="info">
          <strong>Verpflegung:</strong> ab Minute 40 alle 15 min etwa 6 Gummibärchen, 30–40 g Kohlenhydrate pro Stunde.
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert tone="warn">
          In der Vorschau liegt {ROTATION_SLOTS[warnings[0].before].shortName} direkt vor dem Sweet Spot. Beintraining vor harten Intervallen vermeiden.
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        {slot.intensity === 'hard' && (
          <Button size="sm" variant="secondary" onClick={() => setRecoveryOpen(true)}>
            <Icon name="heart" size={18} />
            Erholungs-Check
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            const last = await undoLastAction()
            setUndoMsg(last ? `${last.type === 'skip' ? 'Überspringen' : 'Tauschen'} rückgängig gemacht.` : 'Nichts zum Rückgängigmachen.')
            setTimeout(() => setUndoMsg(null), 3000)
          }}
        >
          <Icon name="undo" size={18} />
          Rückgängig
        </Button>
      </div>
      {undoMsg && <p className="text-sm text-ink-soft">{undoMsg}</p>}
      <RecoveryModal open={recoveryOpen} onClose={() => setRecoveryOpen(false)} today={today} />
    </section>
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
            Achtung: Dann liegt <strong>{ROTATION_SLOTS[preview.warnings[0].before].shortName}</strong> direkt vor dem Sweet Spot. Vor dem Sweet Spot darf nie
            Gym 1 oder Gym 2 liegen.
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

function DeloadList({ plan }: { plan: PlanInfo }) {
  const navigate = useNavigate()
  return (
    <section className="space-y-3">
      <p className="text-[1.05rem] leading-snug text-ink-soft">
        Die Rotation pausiert, keine harten Intervalle. Danach geht es mit {ROTATION_SLOTS[plan.next[0]].shortName} weiter.
      </p>
      <ul className="overflow-hidden rounded-xl bg-surface shadow-card">
        {plan.deload!.map((it, i) => (
          <li key={i} className="flex min-h-16 items-center gap-3 border-hairline px-3.5 py-3 [&+&]:border-t">
            <span
              className={cx('inline-grid h-6 min-w-7 place-items-center rounded-[4px] px-1 text-[10px] font-extrabold text-[#0a1312]', it.done && 'opacity-40')}
              style={{ background: it.type === 'gym' ? 'var(--gym)' : it.type === 'ramp' ? 'var(--effort)' : 'var(--long)' }}
            >
              {it.type === 'gym' ? 'G' : it.type === 'ramp' ? 'FTP' : 'E'}
            </span>
            <div className="min-w-0 flex-1">
              <div className={cx('font-semibold', it.done && 'text-ink-soft line-through')}>{it.name}</div>
              <div className="text-[13px] text-ink-soft">{it.hint}</div>
            </div>
            {it.done ? (
              <Icon name="check" className="text-mint" />
            ) : (
              <Button
                size="sm"
                variant="primary"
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
    </section>
  )
}

/** Eine Zeile mit großer Zahl rechts */
function FigureRow({
  code,
  color,
  title,
  sub,
  value,
  unit,
  children,
}: {
  code?: string
  color?: string
  title: string
  sub?: ReactNode
  value: ReactNode
  unit?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex min-h-16 items-center gap-3 border-hairline py-3 [&+&]:border-t">
      {code && (
        <span
          className="inline-grid h-6 min-w-7 shrink-0 place-items-center rounded-[4px] px-1 text-[10px] font-extrabold text-[#0a1312]"
          style={{ background: color }}
        >
          {code}
        </span>
      )}
      <div className="min-w-0 flex-1 leading-tight">
        <div className="font-semibold">{title}</div>
        {sub && <div className="mt-0.5 text-[13px] text-slate-500">{sub}</div>}
        {children}
      </div>
      <div className="shrink-0 text-right leading-none">
        <div className="font-display text-[1.75rem] font-bold">{value}</div>
        {unit && <div className="mt-1 text-[13px] text-slate-500">{unit}</div>}
      </div>
    </div>
  )
}

/** Fortschritt als gefüllter Balken in Segmenten */
function Segments({ total, filled, color, highlight }: { total: number; filled: number; color: string; highlight?: number }) {
  return (
    <div className="mt-2 flex gap-[3px]" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className="h-1.5 flex-1 rounded-[2px]"
          style={
            i < filled
              ? { background: color, boxShadow: `0 0 10px -2px ${color}` }
              : i === highlight
                ? { boxShadow: `inset 0 0 0 1.5px ${color}` }
                : { background: 'rgba(255,255,255,0.1)' }
          }
        />
      ))}
    </div>
  )
}

function KeyFigures({ plan, today }: { plan: PlanInfo; today: string }) {
  const week = weekSummary(plan.sessions, today)
  const streak = weekStreak(plan.sessions, today)
  const goals = plan.settings.yearGoals
  const totals = yearTotals(plan.sessions, goals.year)
  const ss = plan.sweetSpot
  return (
    <section className="space-y-3 pb-2">
      <div className="flex items-center justify-between">
        <h2 className="font-sans text-lg font-semibold tracking-[-0.02em]">Deine Woche</h2>
        <Link to="/fortschritt" className="key rounded-md px-2.5 py-1.5 text-[13px] text-ink-soft">
          Fortschritt
        </Link>
      </div>
      <div className="rounded-xl bg-surface px-3.5 shadow-card">
        <FigureRow
          title="Einheiten"
          sub={streak > 0 ? `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} in Serie` : 'Ziel: 5 pro Woche'}
          value={`${week.units}/5`}
        >
          <Segments total={5} filled={Math.min(week.units, 5)} color="var(--mint)" />
        </FigureRow>
        <FigureRow code="SS" color="var(--effort)" title="Sweet-Spot-Leiter" value={stageLabel(ss.nextStage)} unit={`Stufe ${ss.completedCount}/8`}>
          <Segments total={8} filled={ss.completedCount} highlight={ss.finished ? undefined : ss.nextStage} color="var(--effort)" />
        </FigureRow>
        <FigureRow
          code="Rad"
          color="var(--z2)"
          title="Rad diese Woche"
          sub={`${fmtNum(week.bikeKm)} km`}
          value={fmtHours(week.bikeHours).replace(' h', '')}
          unit="h"
        />
        <FigureRow title="FTP" sub={plan.weight ? `${(plan.ftp / plan.weight).toFixed(2).replace('.', ',')} W/kg` : undefined} value={plan.ftp} unit="W" />
        {plan.weight && <FigureRow title="Gewicht" value={fmtNum(plan.weight, 1)} unit="kg" />}
        {goals.km ? (
          <FigureRow
            title={`Jahresziel ${goals.year}`}
            sub={`${fmtNum(totals.km)} von ${fmtNum(goals.km)} km${goals.hours ? `, ${fmtNum(totals.hours, 1)} von ${fmtNum(goals.hours)} h` : ''}`}
            value={`${Math.round((totals.km / goals.km) * 100)}`}
            unit="%"
          >
            <div className="well mt-2 h-1.5 overflow-hidden rounded-[2px]">
              <div className="h-full bg-mint" style={{ width: `${Math.min(100, (totals.km / goals.km) * 100)}%` }} />
            </div>
          </FigureRow>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <LinkButton to="/eintragen?context=extra" variant="secondary">
          Zusatzeinheit
        </LinkButton>
        <LinkButton to="/timer" variant="secondary">
          Timer
        </LinkButton>
      </div>
    </section>
  )
}
