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
import { daysBetween, formatDate, parseISODate, todayISO } from '../lib/dates'
import { buildOutlook } from '../logic/outlook'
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
  return <TodayView plan={plan} today={today} sessionDraft={sessionDraft} bodyDraft={bodyDraft} />
}

function TodayView({ plan, today, sessionDraft, bodyDraft }: { plan: PlanInfo; today: string; sessionDraft?: Draft; bodyDraft?: Draft }) {
  const next = plan.next[0]
  // angetippte Kachel; zurückfallen auf die nächste Einheit, wenn sich die Rotation ändert
  const [picked, setPicked] = useState<{ key: SlotKey; for: SlotKey } | null>(null)
  const interactive = !sessionDraft && !plan.deload
  const key = interactive && picked && picked.for === next ? picked.key : next
  const select = (k: SlotKey) => setPicked(k === next ? null : { key: k, for: next })
  const tone: Tone = sessionDraft ? (sessionDraft.unitType === 'gym' ? 'gym' : 'easy') : plan.deload ? 'calm' : UNIT_MEDIA[key].tone
  const selColor = plan.deload ? 'var(--mint)' : UNIT_MEDIA[sessionDraft ? next : key].color

  return (
    <div style={{ ['--sel' as string]: selColor }}>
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
        {sessionDraft ? <DraftHead draft={sessionDraft} /> : plan.deload ? <DeloadHead plan={plan} /> : <NextUpHead plan={plan} slotKey={key} />}
        <RotationTiles plan={plan} selected={sessionDraft ? next : key} onSelect={interactive ? select : undefined} />
      </div>

      {/* Ebene 2: Blatt mit Werkzeugen und Werten, oben in der Farbe der gewählten Kachel */}
      <div className="sheet sheet-linked relative -mx-4 min-h-[55vh] space-y-6 px-4 pt-5 pb-4">
        {sessionDraft ? (
          <DraftActions draft={sessionDraft} />
        ) : (
          !plan.deload && (key === next ? <NextUpActions plan={plan} today={today} /> : <PickedActions slotKey={key} onBack={() => setPicked(null)} />)
        )}
        {bodyDraft && <RunningDraftRow draft={bodyDraft} />}
        <TestHint plan={plan} today={today} />
        {!sessionDraft && !plan.deload && <NextUpNotes plan={plan} today={today} slotKey={key} />}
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
      // bei 100px messen (breiteste Zeile), dann auf die Breite skalieren (max. 380px)
      const prev = text.style.fontSize
      text.style.fontSize = '100px'
      const w = Math.max(...Array.from(text.children, (c) => (c as HTMLElement).scrollWidth))
      text.style.fontSize = prev
      if (w > 0) setSize(Math.min(380, Math.floor((box.clientWidth / w) * 100 * 0.96)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [title])
  return (
    <div className="mt-3 flex min-h-[340px] flex-col">
      <div className="text-sm font-medium text-ink-soft">{kicker}</div>
      <div ref={boxRef} className="-mx-3 mt-auto pt-10">
        <h1 ref={textRef} className="mega-full text-ink [text-shadow:0_30px_60px_rgba(0,0,0,0.55)]" style={{ fontSize: size }}>
          <span className="block w-max">{title}</span>
        </h1>
      </div>
      <div className="mb-8 flex items-baseline justify-between gap-3 text-xl font-semibold text-ink-soft" style={{ marginTop: size * 0.12 }}>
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

function NextUpHead({ plan, slotKey: key }: { plan: PlanInfo; slotKey: SlotKey }) {
  const { duration, target } = useSlotDetails(plan, key)
  const order = plan.settings.rotationOrder
  const pos = order.indexOf(key) + 1
  const label = key === plan.next[0] ? 'Als Nächstes' : order.indexOf(key) < order.indexOf(plan.next[0]) ? 'Erledigt' : 'Später'
  return (
    <DepthTitle
      kicker={`${label}${pos > 0 ? ` · Einheit ${pos} von ${order.length}` : ''}`}
      title={HERO_TITLE[key]}
      front={
        <>
          <span className="truncate">{slotSubline(plan, key, target)}</span>
          <span className="shrink-0 font-display text-2xl font-bold text-mint tabular-nums">{duration} min</span>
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
          <span className="flex shrink-0 items-center gap-1.5 self-center text-[13px] text-mint">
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
          <span className="shrink-0 font-display text-2xl font-bold text-mint tabular-nums">
            {done}/{plan.deload!.length} erledigt
          </span>
        </>
      }
    />
  )
}

/**
 * Die 6er-Rotation als große Parallelogramm-Kacheln, je Einheitstyp gefärbt.
 * Die gewählte Kachel tritt hervor und läuft nahtlos in das Blatt darunter über.
 */
function RotationTiles({ plan, selected, onSelect }: { plan: PlanInfo; selected: SlotKey; onSelect?: (k: SlotKey) => void }) {
  const order = plan.settings.rotationOrder
  const idx = order.indexOf(plan.next[0])
  const warnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)
  return (
    <div className="relative z-10 mt-2 flex h-[88px] items-end gap-[3px]" role={onSelect ? 'tablist' : 'list'} aria-label="Rotation">
      {order.map((k, i) => {
        const done = !plan.deload && i < idx
        const now = !plan.deload && i === idx
        const sel = !plan.deload && k === selected
        const warn = warnings.some((w) => w.index === plan.next.indexOf(k))
        const color = UNIT_MEDIA[k].color
        const label = `${ROTATION_SLOTS[k].shortName}${done ? ', erledigt' : now ? ', als Nächstes' : ''}`
        const Tag = onSelect ? 'button' : 'div'
        return (
          <Tag
            key={k}
            {...(onSelect ? { type: 'button' as const, role: 'tab', 'aria-selected': sel, onClick: () => onSelect(k) } : { role: 'listitem' })}
            aria-label={label}
            className={cx('tile relative flex-1 text-left transition-[height,filter] duration-200', sel ? 'tile-sel h-[88px]' : 'h-[64px]')}
            style={{
              ['--c' as string]: color,
              background: sel ? color : done ? `color-mix(in srgb, ${color} 34%, #0d1312)` : `color-mix(in srgb, ${color} 16%, #0d1312)`,
            }}
          >
            <span
              className={cx(
                'absolute top-2 left-[16px] font-display text-[22px] leading-none font-extrabold [font-stretch:72%]',
                sel ? 'text-[#071010]' : done ? 'text-ink' : 'text-(--c)',
              )}
            >
              {UNIT_MEDIA[k].code}
            </span>
            <span className={cx('absolute bottom-2 left-[8px] text-[10px] font-semibold', sel ? 'text-[#071010]/70' : 'text-ink-soft')}>
              {done ? '✓' : now ? 'jetzt' : warn ? '!' : ''}
            </span>
          </Tag>
        )
      })}
    </div>
  )
}

/** Eine andere Kachel ist gewählt: diese Einheit direkt eintragen oder zurück zur nächsten */
function PickedActions({ slotKey, onBack }: { slotKey: SlotKey; onBack: () => void }) {
  const navigate = useNavigate()
  return (
    <div className="flex gap-2">
      <Button className="min-h-14 flex-1 text-[1.05rem]" onClick={() => navigate(`/eintragen?slot=${slotKey}`)}>
        <Icon name="check" size={20} />
        Eintragen
      </Button>
      <Button variant="secondary" className="min-h-14 px-5" onClick={onBack}>
        Zur nächsten
      </Button>
    </div>
  )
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

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']

/**
 * Zeitleiste der nächsten 14 Tage bis zum FTP-Test: ein Block pro Tag in der Farbe der Einheit,
 * Ruhetage flach, der Test als hoher, leuchtender Block mit Fähnchen.
 */
function TestHint({ plan, today }: { plan: PlanInfo; today: string }) {
  const test = nextTestPhase(plan.phases, today)
  if (!test) return null
  const days = daysBetween(today, test.start)
  if (days > 14) return null
  const outlook = buildOutlook({ today, days: 14, phases: plan.phases, next: plan.next, order: plan.settings.rotationOrder })
  const ftpIdx = outlook.findIndex((d) => d.kind === 'ftp')
  const ftpIn = ftpIdx >= 0 ? ftpIdx : days
  const when = ftpIn <= 0 ? 'heute' : ftpIn === 1 ? 'morgen' : `in ${ftpIn} Tagen`
  // Phasen als zusammenhängende Abschnitte für die Beschriftung unten
  const runs: { name: string; from: number; len: number; kind?: string }[] = []
  outlook.forEach((d, i) => {
    const name = d.phase?.name ?? ''
    const last = runs[runs.length - 1]
    if (last && last.name === name) last.len++
    else runs.push({ name, from: i, len: 1, kind: d.phase?.kind })
  })
  const cols = { gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }
  return (
    <Link to="/ftp" className="block" aria-label={`FTP-Test ${when}, Vorschau der nächsten 14 Tage`}>
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-medium text-ink-soft">Nächste 14 Tage · voraussichtlich</span>
        <span className="font-display text-xl font-bold text-(--z2) [font-stretch:72%]">FTP-Test {when}</span>
      </div>
      <div className="mt-3 grid h-[76px] items-end gap-[3px]" style={cols} aria-hidden>
        {outlook.map((d, i) => {
          if (d.kind === 'ftp')
            return (
              <div key={i} className="relative flex h-[76px] flex-col items-center">
                <span className="absolute -top-0.5 font-display text-[11px] font-extrabold text-(--z2) [font-stretch:72%]">FTP</span>
                <span className="mt-auto h-[58px] w-full rounded-[3px] bg-(--z2) shadow-[0_0_18px_rgba(116,184,255,0.75)]" />
              </div>
            )
          const color = d.kind === 'unit' ? UNIT_MEDIA[d.slot].color : d.kind === 'deloadGym' ? 'var(--gym)' : d.kind === 'deload' ? 'var(--mint)' : undefined
          const code = d.kind === 'unit' ? UNIT_MEDIA[d.slot].code : d.kind === 'deloadGym' ? 'G' : d.kind === 'deload' ? 'E' : ''
          const flat = d.kind === 'rest' || d.kind === 'holiday'
          return (
            <div
              key={i}
              className={cx(
                'grid place-items-end justify-center rounded-[3px] pb-1 text-[9px] font-extrabold text-[#071010]',
                flat ? 'h-1.5' : d.kind === 'deload' || d.kind === 'deloadGym' ? 'h-6 opacity-70' : 'h-9',
                d.kind === 'rest' && 'bg-white/12',
                d.kind === 'holiday' && 'bg-[repeating-linear-gradient(135deg,rgba(255,200,97,0.5)_0_2px,transparent_2px_4px)]',
                i === 0 && 'outline-2 outline-offset-2 outline-ink',
              )}
              style={color ? { background: color } : undefined}
            >
              {code}
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 grid gap-[3px] text-center text-[10px] text-ink-soft" style={cols} aria-hidden>
        {outlook.map((d, i) => (
          <span key={i} className={cx(i === 0 && 'font-bold text-ink', d.kind === 'ftp' && 'font-bold text-(--z2)')}>
            {WD[parseISODate(d.date).getDay()]}
          </span>
        ))}
      </div>
      <div className="mt-2 grid gap-[3px] text-[11px]" style={cols} aria-hidden>
        {runs.map((r) => (
          <span
            key={r.from}
            className={cx(
              'truncate border-t-2 pt-1',
              r.kind === 'deload' ? 'border-(--z2) text-(--z2)' : r.kind === 'holiday' ? 'border-[#ffc861]/60 text-[#ffc861]' : 'border-white/20 text-ink-soft',
            )}
            style={{ gridColumn: `${r.from + 1} / span ${r.len}` }}
          >
            {r.name}
          </span>
        ))}
      </div>
    </Link>
  )
}

/** Hinweise zur nächsten Einheit im Blatt: nur wenn nötig */
function NextUpNotes({ plan, today, slotKey: key }: { plan: PlanInfo; today: string; slotKey: SlotKey }) {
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
