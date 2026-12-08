import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { discardDraft, formatTime } from '../db/drafts'
import { Link, useNavigate } from 'react-router-dom'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Alert, Aurora, Button, Field, LinkButton, Modal, Rating, cx, fmtHours, fmtNum, type Tone } from '../components/ui'
import { Icon } from '../components/icons'
import { UNIT_MEDIA } from '../components/media'
import { ROTATION_SLOTS, findLegsBeforeSweetSpot } from '../logic/rotation'
import { stageLabel } from '../logic/sweetspot'
import { targetWatts, workoutDurationMin } from '../logic/workouts'
import { dueTestPhase, nextTestPhase } from '../logic/phases'
import { weekStreak, weekSummary, yearTotals } from '../logic/stats'
import { daysBetween, formatDate, formatShort, todayISO } from '../lib/dates'
import { addRecoveryCheck, moveSlot, undoLastAction } from '../db/actions'
import type { Draft, Phase, SlotKey } from '../types'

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
  // Testphase läuft und der Ramp-Test fehlt noch: eigene Kachel vor der Rotation, anfangs gewählt
  const test = sessionDraft ? undefined : dueTestPhase(plan.phases, plan.sessions, today)
  // gewählte Kachel (Position in der Vorschau, -1 = Ramp-Test); zurück zum Start, sobald sich die Rotation ändert
  const sig = plan.next.join() + (test ? '|ftp' : '')
  const [picked, setPicked] = useState<{ idx: number; sig: string } | null>(null)
  const interactive = !sessionDraft && !plan.deload
  const pickedIdx = picked && picked.sig === sig ? picked.idx : null
  const ftpSel = !!test && (pickedIdx === null || pickedIdx === -1 || !interactive)
  const idx = interactive && pickedIdx !== null && pickedIdx >= 0 ? pickedIdx : 0
  const key = plan.next[idx]
  const tone: Tone = sessionDraft ? (sessionDraft.unitType === 'gym' ? 'gym' : 'easy') : ftpSel ? 'hard' : plan.deload ? 'calm' : UNIT_MEDIA[key].tone
  const selColor = ftpSel ? 'var(--ftp)' : plan.deload ? 'var(--mint)' : UNIT_MEDIA[sessionDraft ? next : key].color

  return (
    <div style={{ ['--sel' as string]: selColor }}>
      <Aurora
        tone={tone}
        height={820}
        accent={sessionDraft || (plan.deload && !ftpSel) ? undefined : selColor}
        seedKey={sessionDraft ? 'draft' : ftpSel ? 'ftp' : plan.deload ? 'deload' : key}
      />
      <div className="relative">
        <div className="pt-safe flex min-h-14 items-center justify-between gap-3 pt-2">
          <span className="text-[13px] font-medium text-ink-soft">
            {formatDate(today, { weekday: true, year: false })}
            {plan.phase && ` · ${plan.phase.name}`}
          </span>
          <Link to="/phasen" aria-label="Phasen" className="key press flex h-11 w-11 items-center justify-center rounded-xl text-ink">
            <Icon name="calendar" />
          </Link>
        </div>
        {sessionDraft ? (
          <DraftHead draft={sessionDraft} />
        ) : ftpSel && test ? (
          <TestHead plan={plan} test={test} />
        ) : plan.deload ? (
          <DeloadHead plan={plan} />
        ) : (
          <NextUpHead plan={plan} idx={idx} />
        )}
        <RotationStrip
          plan={plan}
          today={today}
          selected={ftpSel || plan.deload ? -1 : sessionDraft ? 0 : idx}
          onSelect={interactive ? (i) => setPicked({ idx: i, sig }) : undefined}
          test={test ? { selected: ftpSel, onSelect: () => setPicked({ idx: -1, sig }) } : undefined}
        />
      </div>

      {/* Ebene 2: Blatt mit Werkzeugen und Werten, oben in der Farbe der gewählten Kachel */}
      <div className={'sheet sheet-linked relative -mx-4 min-h-[55vh] space-y-6 px-4 pt-5 pb-4'}>
        {sessionDraft ? (
          <DraftActions draft={sessionDraft} />
        ) : plan.deload ? (
          test && <TestBlock plan={plan} test={test} />
        ) : (
          <BlockStack active={ftpSel ? -1 : idx}>
            {[
              ...(test ? [{ i: -1, node: <TestBlock plan={plan} test={test} /> }] : []),
              ...plan.next.map((_, i) => ({ i, node: <WorkoutBlock plan={plan} idx={i} today={today} /> })),
            ]}
          </BlockStack>
        )}
        {bodyDraft && <RunningDraftRow draft={bodyDraft} />}
        {plan.deload && !sessionDraft && <DeloadList plan={plan} hideRamp={!!test} />}
        <KeyFigures plan={plan} today={today} />
      </div>
    </div>
  )
}

/**
 * Alles zur gewählten Einheit an einer Stelle und in ihrer Farbe:
 * eine leicht getönte Fläche direkt unter den Kacheln, der farbige Eintragen-Button am Ende.
 */
function WorkoutBlock({ plan, idx, today }: { plan: PlanInfo; idx: number; today: string }) {
  const navigate = useNavigate()
  const key = plan.next[idx]
  const { slot, workout, duration, target } = useSlotDetails(plan, key)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const warnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)
  const skipped = plan.next.slice(0, idx).map((k) => ROTATION_SLOTS[k].shortName)
  const title = key === 'sweetspot' ? `Sweet Spot ${stageLabel(plan.sweetSpot.nextStage)}` : slot.name
  const notes: { icon: 'info' | 'alert'; text: ReactNode }[] = []
  if (slot.kind === 'bike' && duration > 75)
    notes.push({
      icon: 'info',
      text: (
        <>
          <strong>Verpflegung:</strong> ab Minute 40 alle 15 min etwa 6 Gummibärchen, 30–40 g KH pro Stunde.
        </>
      ),
    })
  if (warnings.length > 0)
    notes.push({
      icon: 'alert',
      text: <>{ROTATION_SLOTS[warnings[0].before].shortName} liegt direkt vor dem Sweet Spot. Beintraining vor harten Intervallen vermeiden.</>,
    })

  const facts = [
    { k: 'Dauer', v: `${duration} min` },
    target ? { k: 'Ziel', v: `${target.min === target.max ? target.min : `${target.min}–${target.max}`} W` } : null,
    key === 'sweetspot' ? { k: 'Stufe', v: `${plan.sweetSpot.nextStage + 1}/8` } : null,
    slot.kind === 'gym'
      ? {
          k: 'Übungen',
          v: (() => {
            const t = slot.templateKey ? plan.templates.find((x) => x.key === slot.templateKey) : undefined
            return t ? String(t.exercises.length) : '–'
          })(),
        }
      : null,
  ].filter(Boolean) as { k: string; v: string }[]

  const body = (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={'min-w-0 truncate font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]'}>{title}</h2>
        {skipped.length > 0 && <span className={'shrink-0 text-[12px] font-semibold text-ink-soft'}>überspringt {skipped.join(', ')}</span>}
      </div>
      <div className="mt-3 flex gap-6">
        {facts.map((f) => (
          <div key={f.k}>
            <div className={'text-[11px] font-semibold tracking-wide text-ink-soft uppercase'}>{f.k}</div>
            <div className={'font-display text-[26px] leading-none font-bold whitespace-nowrap text-ink tabular-nums'}>{f.v}</div>
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(`/eintragen?slot=${key}`)}
          className={
            'press flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-bold text-[#0b0d0c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_14px_28px_-12px_rgba(0,0,0,0.85)]'
          }
          style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--sel) 82%, white), var(--sel))' }}
        >
          <Icon name="check" />
          {ROTATION_SLOTS[key].shortName} eintragen
        </button>
        {slot.intensity === 'hard' && (
          <button
            type="button"
            aria-label="Erholungs-Check"
            onClick={() => setRecoveryOpen(true)}
            className={'key press grid h-14 w-14 place-items-center rounded-xl text-ink'}
          >
            <Icon name="heart" />
          </button>
        )}
      </div>
      <p className={'mt-4 text-[15px] leading-snug text-ink-soft'}>{workout?.description ?? slot.description}</p>
      {notes.map((n, i) => (
        <div key={i} className={'mt-3 flex gap-2.5 rounded-lg bg-(--sel)/12 p-3 text-sm leading-snug text-ink'}>
          <Icon name={n.icon} size={18} className={'mt-px shrink-0 text-(--sel)'} />
          <div className="min-w-0">{n.text}</div>
        </div>
      ))}
      <RecoveryModal open={recoveryOpen} onClose={() => setRecoveryOpen(false)} today={today} />
    </>
  )

  return <Tinted>{body}</Tinted>
}

/**
 * Alle Blöcke der Vorschau liegen übereinander in einer Rasterzelle, nur der gewählte ist sichtbar.
 * So ist der getönte Kasten immer so hoch wie der höchste, und nichts darunter verrutscht beim Kachelwechsel.
 */
function BlockStack({ active, children }: { active: number; children: { i: number; node: ReactNode }[] }) {
  return (
    <div className="-mx-4 -mt-5 grid">
      {children.map(({ i, node }) => (
        <div key={i} className={cx('flex flex-col [grid-area:1/1]', i !== active && 'invisible')} aria-hidden={i !== active || undefined} inert={i !== active}>
          {node}
        </div>
      ))}
    </div>
  )
}

/** Getönte Fläche direkt unter den Kacheln, in der Farbe der gewählten Kachel */
function Tinted({ children }: { children: ReactNode }) {
  return (
    <section
      className="-mx-4 -mt-5 flex-1 px-4 pt-5 pb-6 in-[.grid]:mx-0 in-[.grid]:mt-0"
      style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--sel) 22%, transparent), color-mix(in srgb, var(--sel) 8%, transparent))' }}
    >
      {children}
    </section>
  )
}

/** Ramp-Test als eigene Einheit, solange die Testphase läuft und er noch fehlt */
function TestBlock({ plan, test }: { plan: PlanInfo; test: Phase }) {
  const navigate = useNavigate()
  const ramp = plan.workoutByKey('ramp')
  const facts = [
    { k: 'Dauer', v: ramp ? `~${workoutDurationMin(ramp)} min` : '~20 min' },
    { k: 'FTP jetzt', v: `${plan.ftp} W` },
    { k: 'Bis', v: formatShort(test.end) },
  ]
  return (
    <Tinted>
      <h2 className={'font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]'}>Ramp-Test</h2>
      <div className="mt-3 flex gap-6">
        {facts.map((f) => (
          <div key={f.k}>
            <div className={'text-[11px] font-semibold tracking-wide text-ink-soft uppercase'}>{f.k}</div>
            <div className={'font-display text-[26px] leading-none font-bold whitespace-nowrap text-ink tabular-nums'}>{f.v}</div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => navigate(`/eintragen?context=${plan.deload ? 'deload' : 'extra'}&workout=ramp`)}
        className={
          'press mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-bold text-[#0b0d0c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_14px_28px_-12px_rgba(0,0,0,0.85)]'
        }
        style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--sel) 82%, white), var(--sel))' }}
      >
        <Icon name="check" />
        Ramp-Test eintragen
      </button>
      <p className={'mt-4 text-[15px] leading-snug text-ink-soft'}>
        {ramp?.description ?? 'Start 100 W, +20 W pro Minute bis zum Abbruch.'} Ausgeruht fahren, am besten nach einem Ruhetag.
      </p>
      <div className={'mt-3 flex gap-2.5 rounded-lg bg-(--sel)/12 p-3 text-sm leading-snug text-ink'}>
        <Icon name="info" size={18} className={'mt-px shrink-0 text-(--sel)'} />
        <div className="min-w-0">
          Danach die neue FTP eintragen, dann passen alle Wattziele.{' '}
          <Link to="/ftp" className="font-semibold text-(--sel) underline-offset-2 hover:underline">
            Zur FTP
          </Link>
        </div>
      </div>
    </Tinted>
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
function DepthTitle({ title, front, label }: { title: string; front: ReactNode; label?: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLHeadingElement>(null)
  const [size, setSize] = useState(120)
  useLayoutEffect(() => {
    const box = boxRef.current
    const text = textRef.current
    if (!box || !text) return
    const fit = () => {
      // bei 100px messen (breiter von Titel und „Sweet Spot“), dann auf die Breite skalieren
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
      <div ref={boxRef} className="-mx-3 mt-auto pt-10">
        <h1
          ref={textRef}
          aria-label={label ? `${title}, ${label}` : undefined}
          className="mega-full relative text-ink [text-shadow:0_30px_60px_rgba(0,0,0,0.55)]"
          style={{ fontSize: size }}
        >
          <span className="block w-max">{title}</span>
          {/* Maßstab: alle Überschriften so groß wie „Sweet Spot“, damit nichts springt */}
          <span aria-hidden className="invisible absolute top-0 left-0 w-max">
            Sweet Spot
          </span>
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

function NextUpHead({ plan, idx }: { plan: PlanInfo; idx: number }) {
  const key = plan.next[idx]
  const { duration, target } = useSlotDetails(plan, key)
  const order = plan.settings.rotationOrder
  const pos = order.indexOf(key) + 1
  const label = idx === 0 ? 'als Nächstes' : idx === 1 ? 'danach' : `${idx + 1}. in der Reihe`
  return (
    <DepthTitle
      label={label}
      title={HERO_TITLE[key]}
      front={
        <>
          <span className="truncate">
            {slotSubline(plan, key, target)}
            {pos > 0 && (
              <span className="text-ink-soft/60">
                {' '}
                · {pos}/{order.length}
              </span>
            )}
          </span>
          <span className="shrink-0 font-display text-2xl font-bold text-(--sel) tabular-nums">{duration} min</span>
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
      label="läuft"
      title={shortTitle(draft.title)}
      front={
        <>
          <span className="truncate">Läuft seit {formatTime(draft.startedAt)} Uhr</span>
          <span className="flex shrink-0 items-center gap-1.5 self-center text-[13px] text-mint">
            <span className="h-2 w-2 rounded-full bg-mint" aria-hidden />
            Entwurf gesichert
          </span>
        </>
      }
    />
  )
}

function TestHead({ plan, test }: { plan: PlanInfo; test: Phase }) {
  const ramp = plan.workoutByKey('ramp')
  return (
    <DepthTitle
      label="steht an"
      title="Ramp-Test"
      front={
        <>
          <span className="truncate">Testwoche bis {formatDate(test.end, { weekday: true, year: false })}</span>
          <span className="shrink-0 font-display text-2xl font-bold text-(--sel) tabular-nums">~{ramp ? workoutDurationMin(ramp) : 20} min</span>
        </>
      }
    />
  )
}

function DeloadHead({ plan }: { plan: PlanInfo }) {
  const done = plan.deload!.filter((d) => d.done).length
  return (
    <DepthTitle
      title="Entlastung"
      front={
        <>
          <span className="truncate">Locker bleiben, keine harten Intervalle</span>
          <span className="shrink-0 font-display text-2xl font-bold text-mint tabular-nums">
            {done}/{plan.deload!.length} erledigt
          </span>
        </>
      }
    />
  )
}

const TILE = 51 // Schrittweite beim Ziehen: 61 px Breite minus 10 px Überlappung

/**
 * Rotation als wischbare Leiste aus Parallelogramm-Kacheln: links die zuletzt erledigten,
 * dann die nächsten Einheiten. Antippen wählt eine Einheit (Eintragen überspringt die davor),
 * gedrückt halten und ziehen verschiebt sie in der Reihenfolge.
 */
function RotationStrip({
  plan,
  today,
  selected,
  onSelect,
  test,
}: {
  plan: PlanInfo
  today: string
  selected: number
  onSelect?: (i: number) => void
  /** Kachel für den fälligen Ramp-Test vor der Rotation */
  test?: { selected: boolean; onSelect: () => void }
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ from: number; dx: number } | null>(null)
  const [pending, setPending] = useState<{ from: number; to: number } | null>(null)
  const [undo, setUndo] = useState(false)
  const press = useRef<{ i: number; x: number; t: number; active: boolean; moved: boolean } | null>(null)
  const done = plan.sessions
    .filter((s) => s.context === 'rotation' && s.slotKey)
    .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
    .slice(-3)
    .map((s) => s.slotKey!)
  const next = plan.next
  const warnings = findLegsBeforeSweetSpot(next, plan.rotation.previous)
  const target = drag ? Math.max(0, Math.min(next.length - 1, drag.from + Math.round(drag.dx / TILE))) : -1

  // Startposition: die nächste Einheit steht an zweiter Stelle
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, done.length * TILE - TILE * 0.6)
  }, [done.length])
  // Während des Ziehens darf die Leiste nicht scrollen
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const block = (e: TouchEvent) => {
      if (press.current?.active) e.preventDefault()
    }
    el.addEventListener('touchmove', block, { passive: false })
    return () => el.removeEventListener('touchmove', block)
  }, [])

  const apply = async (from: number, to: number) => {
    await moveSlot(today, from, to)
    setUndo(true)
    setTimeout(() => setUndo(false), 4000)
  }
  const drop = (from: number, to: number) => {
    if (from === to) return
    const moved = [...next]
    moved.splice(to, 0, moved.splice(from, 1)[0])
    if (findLegsBeforeSweetSpot(moved, plan.rotation.previous).length) setPending({ from, to })
    else void apply(from, to)
  }

  return (
    <>
      <div
        ref={scroller}
        className="no-scrollbar relative z-10 -mx-4 mt-2 flex h-[92px] snap-x scroll-px-4 items-end gap-0 overflow-x-auto overflow-y-hidden px-4"
        role={onSelect ? 'tablist' : 'list'}
        aria-label="Rotation"
        // Fokus auf eine tiefer liegende Kachel darf das Band nicht senkrecht verschieben
        onScroll={(e) => {
          if (e.currentTarget.scrollTop) e.currentTarget.scrollTop = 0
        }}
      >
        {done.map((k, i) => (
          <div
            key={`d${i}`}
            role="listitem"
            aria-label={`${ROTATION_SLOTS[k].shortName}, erledigt`}
            className="tile h-[88px] w-[61px] shrink-0 opacity-60"
            style={{
              ['--c' as string]: UNIT_MEDIA[k].color,
              background: `color-mix(in srgb, ${UNIT_MEDIA[k].color} 34%, #0d1312)`,
              transform: 'translateY(28px)',
            }}
          >
            <TileText code={UNIT_MEDIA[k].code} sub={<Icon name="check" size={14} />} />
          </div>
        ))}
        {test && (
          <button
            type="button"
            role={onSelect ? 'tab' : undefined}
            aria-selected={onSelect ? test.selected : undefined}
            aria-label="Ramp-Test, steht an"
            onClick={test.onSelect}
            className={cx('tile relative h-[88px] w-[61px] shrink-0 snap-start select-none', test.selected && 'tile-sel')}
            style={{
              ['--c' as string]: 'var(--ftp)',
              background: test.selected ? 'var(--ftp)' : 'color-mix(in srgb, var(--ftp) 18%, #0d1312)',
              transform: `translateY(${test.selected ? 0 : 24}px)`,
            }}
          >
            <TileText code="FTP" sub="Test" dark={test.selected} color="var(--ftp)" />
          </button>
        )}
        {next.map((k, i) => {
          const sel = i === selected
          const color = UNIT_MEDIA[k].color
          const isDrag = drag?.from === i
          // Kacheln zwischen Start und Ziel rücken beim Ziehen eine Position weiter
          const shift = drag && !isDrag ? (i > drag.from && i <= target ? -TILE : i < drag.from && i >= target ? TILE : 0) : 0
          const sub = i === 0 ? (test ? 'danach' : 'jetzt') : warnings.some((w) => w.index === i) ? 'Beine davor' : ''
          return (
            <button
              key={`n${i}`}
              type="button"
              role={onSelect ? 'tab' : undefined}
              aria-selected={onSelect ? sel : undefined}
              aria-label={`${ROTATION_SLOTS[k].shortName}${i === 0 ? ', als Nächstes' : `, Position ${i + 1}`}`}
              disabled={!onSelect}
              className={cx(
                'tile relative w-[61px] shrink-0 snap-start select-none [-webkit-touch-callout:none]',
                'h-[88px]',
                sel && 'tile-sel',
                isDrag ? 'z-20 scale-105 transition-none' : 'transition-[height,transform] duration-200',
              )}
              style={{
                ['--c' as string]: color,
                background: sel || isDrag ? color : `color-mix(in srgb, ${color} 18%, #0d1312)`,
                // gewählte Kachel steht oben, die anderen liegen 24px tiefer (Transform statt Höhe, ruckelfrei)
                transform: isDrag ? `translateX(${drag.dx}px) translateY(-6px)` : `translateX(${shift}px) translateY(${sel ? 0 : 24}px)`,
              }}
              onPointerDown={(e) => {
                if (!onSelect) return
                const el = e.currentTarget
                const id = e.pointerId
                press.current = { i, x: e.clientX, active: false, moved: false, t: 0 }
                press.current.t = window.setTimeout(() => {
                  if (!press.current || press.current.moved) return
                  press.current.active = true
                  el.setPointerCapture(id)
                  navigator.vibrate?.(12)
                  setDrag({ from: i, dx: 0 })
                }, 320)
              }}
              onPointerMove={(e) => {
                const p = press.current
                if (!p) return
                const dx = e.clientX - p.x
                if (!p.active) {
                  if (Math.abs(dx) > 8) {
                    p.moved = true
                    clearTimeout(p.t)
                  }
                  return
                }
                setDrag({ from: p.i, dx })
              }}
              onPointerUp={() => {
                const p = press.current
                press.current = null
                if (!p) return
                clearTimeout(p.t)
                if (p.active) {
                  setDrag(null)
                  drop(p.i, target)
                } else if (!p.moved) onSelect?.(i)
              }}
              onPointerCancel={() => {
                if (press.current) clearTimeout(press.current.t)
                press.current = null
                setDrag(null)
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <TileText code={UNIT_MEDIA[k].code} sub={sub} dark={sel || isDrag} color={color} />
            </button>
          )
        })}
      </div>
      {onSelect && (
        <div
          data-open={undo}
          aria-hidden={!undo}
          className="snack fixed inset-x-4 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 flex items-center justify-between rounded-xl bg-surface-2 px-4 py-3 text-sm shadow-card"
          role="status"
        >
          <span className="text-ink">Reihenfolge geändert</span>
          <button
            type="button"
            className="font-semibold text-mint"
            tabIndex={undo ? 0 : -1}
            onClick={async () => {
              await undoLastAction()
              setUndo(false)
            }}
          >
            Rückgängig
          </button>
        </div>
      )}
      <MoveWarnModal
        pending={pending}
        next={next}
        onCancel={() => setPending(null)}
        onConfirm={async () => {
          if (pending) await apply(pending.from, pending.to)
          setPending(null)
        }}
      />
    </>
  )
}

function TileText({ code, sub, dark, color }: { code: string; sub: ReactNode; dark?: boolean; color?: string }) {
  return (
    <>
      <span
        className={cx(
          'absolute top-2 left-[16px] font-display text-[22px] leading-none font-extrabold [font-stretch:72%]',
          dark ? 'text-[#071010]' : color ? '' : 'text-ink',
        )}
        style={!dark && color ? { color } : undefined}
      >
        {code}
      </span>
      <span className={cx('absolute top-[44px] left-[7px] text-[10px] font-semibold whitespace-nowrap', dark ? 'text-[#071010]/70' : 'text-ink-soft')}>
        {sub}
      </span>
    </>
  )
}

function MoveWarnModal({
  pending,
  next,
  onCancel,
  onConfirm,
}: {
  pending: { from: number; to: number } | null
  next: SlotKey[]
  onCancel: () => void
  onConfirm: () => void
}) {
  if (!pending) return null
  return (
    <Modal open title="Trotzdem verschieben?" onClose={onCancel}>
      <p className="mb-4 text-ink-soft">
        Dann liegt ein Beintraining direkt vor dem Sweet Spot. „{ROTATION_SLOTS[next[pending.from]].shortName}" lieber an eine andere Stelle ziehen.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Abbrechen
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          Verschieben
        </Button>
      </div>
    </Modal>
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
        <Icon name="close" size={20} className="mx-auto" />
      </button>
      <DiscardModal open={confirm} draft={draft} onClose={() => setConfirm(false)} />
    </div>
  )
}

/**
 * Zeitleiste bis zum Ramp-Test: ein Strich pro Tag, die Testwoche als ein leuchtend blauer Block
 * mit Beschriftung, damit auf einen Blick klar ist, wann getestet wird.
 */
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

function DeloadList({ plan, hideRamp }: { plan: PlanInfo; hideRamp?: boolean }) {
  const navigate = useNavigate()
  return (
    <section className="space-y-3">
      <p className="text-[1.05rem] leading-snug text-ink-soft">
        Die Rotation pausiert, keine harten Intervalle. Danach geht es mit {ROTATION_SLOTS[plan.next[0]].shortName} weiter.
      </p>
      <ul className="overflow-hidden rounded-xl bg-surface shadow-card">
        {plan
          .deload!.filter((it) => !(hideRamp && it.type === 'ramp'))
          .map((it, i) => (
            <li key={i} className="flex min-h-16 items-center gap-3 border-hairline px-3.5 py-3 [&+&]:border-t">
              <span
                className={cx(
                  'inline-grid h-6 min-w-7 place-items-center rounded-[4px] px-1 text-[10px] font-extrabold text-[#0a1312]',
                  it.done && 'opacity-40',
                )}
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

/** FTP mit Countdown zum nächsten Ramp-Test (ab 14 Tagen vorher) */
function FtpRow({ plan, today }: { plan: PlanInfo; today: string }) {
  const wkg = plan.weight ? `${(plan.ftp / plan.weight).toFixed(2).replace('.', ',')} W/kg` : undefined
  const test = nextTestPhase(plan.phases, today)
  const days = test ? daysBetween(today, test.start) : Infinity
  const due = dueTestPhase(plan.phases, plan.sessions, today)
  if (!test || days > 14 || (days <= 0 && !due)) return <FigureRow title="FTP" sub={wkg} value={plan.ftp} unit="W" />
  const when = days <= 0 ? 'diese Woche' : days === 1 ? 'morgen' : `in ${days} Tagen`
  return (
    <FigureRow
      title="FTP"
      sub={
        <>
          Ramp-Test {when}
          {days > 0 && ` · ${formatDate(test.start, { weekday: true, year: false })}`}
        </>
      }
      value={plan.ftp}
      unit="W"
    >
      {days > 0 && (
        <div className="mt-2 flex items-center gap-[3px]" aria-hidden>
          {Array.from({ length: days }, (_, i) => (
            <span key={i} className={cx('h-1.5 flex-1 rounded-[2px]', i === 0 ? 'bg-ink' : 'bg-white/10')} />
          ))}
          <span className="h-1.5 w-8 shrink-0 rounded-[2px] shadow-[inset_0_0_0_1.5px_var(--ftp)]" />
        </div>
      )}
    </FigureRow>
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
        <FigureRow
          code="SS"
          color="var(--effort)"
          title="Sweet-Spot-Leiter"
          value={stageLabel(ss.nextStage)}
          unit={`Stufe ${ss.finished ? 8 : ss.nextStage + 1}/8`}
        >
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
        <FtpRow plan={plan} today={today} />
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
