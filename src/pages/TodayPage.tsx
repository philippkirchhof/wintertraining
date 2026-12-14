import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { discardDraft, formatTime } from '../db/drafts'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Alert, Aurora, Button, Field, LinkButton, Modal, Rating, cx, fmtHours, fmtNum, type Tone } from '../components/ui'
import { Icon } from '../components/icons'
import { HERO_TITLE, UNIT_MEDIA } from '../components/media'
import { CoverBand, type CoverItem } from '../components/CoverBand'
import type { BlendHandle, BlendLayer } from '../components/Backdrop'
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
  // Einheiten im Band: sonst die Rotation, in der Entlastungswoche alle Gym-Einheiten und „Entlastung 45“
  const units = bandUnits(plan)
  const deload = !!plan.deload
  const sig = units.join() + (deload ? '|deload' : '') + (test ? '|ftp' : '')
  const [picked, setPicked] = useState<{ idx: number; sig: string } | null>(null)
  const interactive = !sessionDraft
  const pickedIdx = picked && picked.sig === sig ? picked.idx : null
  const ftpSel = !!test && (pickedIdx === null || pickedIdx === -1 || !interactive)
  const idx = interactive && pickedIdx !== null && pickedIdx >= 0 ? pickedIdx : 0
  const key = units[idx] ?? units[0]
  const off = test ? 1 : 0
  const [dir, setDir] = useState(1)
  const sheetRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  // Live beim Wischen, ohne React: Farbe von Kasten und Titel fließend mischen, Überschrift sofort tauschen
  const colors = [...(test ? ['var(--ftp)'] : []), ...units.map((k) => unitMedia(k, deload).color)]
  // Hintergrund-Ebenen je Karte im Band (Anordnung und Farben der Punkte)
  const layers: BlendLayer[] = [
    ...(test ? [{ key: 'ftp', tone: 'hard', accent: 'var(--ftp)' }] : []),
    ...units.map((k) => ({ key: k, tone: unitMedia(k, deload).tone, accent: unitMedia(k, deload).color })),
  ]
  const blendRef = useRef<BlendHandle | null>(null)
  const live = useRef({ colors, layers, off, sig, blend: '', front: null as { i: number; sig: string } | null })
  live.current = { ...live.current, colors, layers, off, sig }
  const band = useRef({
    // pro Frame beim Wischen: Überschriften und Hintergrund gleiten mit (nur transform/opacity), der Kasten mischt die Farbe
    onBlend: (a: number, b: number, f: number) => {
      const L = live.current
      blendHeads(headRef.current, a - L.off, b - L.off, f)
      if (L.layers[a] && L.layers[b]) blendRef.current?.set(L.layers[a], L.layers[b], f)
      const v = f < 0.01 ? L.colors[a] : f > 0.99 ? L.colors[b] : `color-mix(in oklab, ${L.colors[a]}, ${L.colors[b]} ${Math.round(f * 100)}%)`
      if (v === L.blend) return
      L.blend = v
      // nur Linie und Tönung des Kastens (--tint ist nicht vererbt): kein Neuberechnen aller Blöcke pro Frame
      const sheet = sheetRef.current
      sheet?.style.setProperty('--tint', v)
      sheet?.querySelector<HTMLElement>(':scope > .blk-stack')?.style.setProperty('--tint', v)
    },
    onFront: (i: number) => {
      live.current.front = { i: i - live.current.off, sig: live.current.sig }
    },
    onSettle: (i: number, d: number) => {
      setDir(d)
      setPicked({ idx: i - live.current.off, sig: live.current.sig })
    },
  }).current
  // Höhe des Kastens und Lage des Buttons messen: danach richtet sich die Höhe des oberen Bereichs
  const [fit, setFit] = useState<{ box: number; btn: number } | null>(null)
  useLayoutEffect(() => {
    const sheet = sheetRef.current
    const box = sheet?.firstElementChild as HTMLElement | null
    if (!sheet || !box) return
    const measure = () => {
      const top = sheet.getBoundingClientRect().top
      const btn = sheet.querySelector<HTMLElement>('[data-main-btn]')
      const b = Math.round(box.getBoundingClientRect().bottom - top)
      const t = btn ? Math.round(btn.getBoundingClientRect().bottom - top) + 12 : b
      setFit((f) => (f && f.box === b && f.btn === t ? f : { box: b, btn: t }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [sessionDraft, plan.deload, test])
  const tone: Tone = sessionDraft ? (sessionDraft.unitType === 'gym' ? 'gym' : 'easy') : ftpSel ? 'hard' : unitMedia(key, deload).tone
  const selColor = ftpSel ? 'var(--ftp)' : sessionDraft ? UNIT_MEDIA[next].color : unitMedia(key, deload).color

  // Hintergrund-Punkte ordnen sich erst neu, wenn die Auswahl einen Moment steht (die Animation der vielen Punkte kostet Rechenzeit)
  const aurora = useSettled(`${tone}|${sessionDraft ? '' : selColor}|${sessionDraft ? 'draft' : ftpSel ? 'ftp' : key}`, 150).split('|')

  // In Ruhe zeigt der Karussell-Hintergrund die gewählte Karte (nach dem Wischen ist das schon der letzte Stand)
  const rest = ftpSel ? 0 : idx + off
  const restLayer = layers[rest] ?? layers[0]
  const blend = useMemo(
    () => ({ ref: blendRef, initial: restLayer }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useLayoutEffect(() => {
    if (restLayer) blendRef.current?.set(restLayer, null, 0)
    // nach dem Einrasten gilt wieder die Farbe der gewählten Einheit
    const sheet = sheetRef.current
    sheet?.style.removeProperty('--tint')
    sheet?.querySelector<HTMLElement>(':scope > .blk-stack')?.style.removeProperty('--tint')
    live.current.blend = ''
  }, [restLayer?.key, restLayer?.tone, restLayer?.accent])

  return (
    <div
      className="no-select"
      style={
        {
          '--sel': selColor,
          '--box-h': `${fit?.box ?? 334}px`,
          '--btn-h': `${fit?.btn ?? 190}px`,
        } as CSSProperties
      }
    >
      {interactive && restLayer ? (
        <Aurora height={820} blend={blend} />
      ) : (
        <Aurora tone={aurora[0] as Tone} height={820} accent={aurora[1] || undefined} seedKey={aurora[2]} />
      )}
      {/* Oberer Bereich so hoch, dass der farbige Kasten beim Öffnen ganz zu sehen ist (mindestens der Button) */}
      <div className="hero relative flex flex-col">
        <div className="pt-safe flex min-h-14 shrink-0 items-center justify-between gap-3 pt-2">
          <span className="text-[13px] font-medium text-ink-soft">
            {formatDate(today, { weekday: true, year: false })}
            {plan.phase && ` · ${plan.phase.name}`}
          </span>
          <Link to="/phasen" aria-label="Phasen" className="key press flex h-11 w-11 items-center justify-center rounded-xl text-ink">
            <Icon name="calendar" />
          </Link>
        </div>
        <HeadStack ref={headRef} active={interactive && live.current.front?.sig === sig ? live.current.front.i : ftpSel ? -1 : interactive ? idx : 0}>
          {sessionDraft
            ? [{ i: 0, color: selColor, node: <DraftHead draft={sessionDraft} /> }]
            : ftpSel && test && !interactive
              ? [{ i: -1, color: 'var(--ftp)', node: <TestHead plan={plan} test={test} /> }]
              : [
                  ...(test ? [{ i: -1, color: 'var(--ftp)', node: <TestHead plan={plan} test={test} /> }] : []),
                  ...units.map((k, i) => ({
                    i,
                    color: unitMedia(k, deload).color,
                    node: deload ? <DeloadHead plan={plan} unit={k} /> : <NextUpHead plan={plan} idx={i} />,
                  })),
                ]}
        </HeadStack>
        <RotationBand
          plan={plan}
          units={units}
          today={today}
          test={!!test}
          start={ftpSel ? -1 : idx}
          interactive={interactive}
          onBlend={interactive ? band.onBlend : undefined}
          onFront={interactive ? band.onFront : undefined}
          onSettle={band.onSettle}
        />
      </div>

      {/* Ebene 2: Blatt mit Werkzeugen und Werten, oben in der Farbe der gewählten Kachel */}
      <div ref={sheetRef} className={'sheet sheet-linked relative -mx-4 min-h-[55vh] space-y-6 px-4 pt-5 pb-4'}>
        {sessionDraft ? (
          <DraftActions draft={sessionDraft} />
        ) : (
          <BlockStack active={ftpSel ? -1 : idx} dir={dir}>
            {[
              ...(test ? [{ i: -1, node: <TestBlock plan={plan} test={test} /> }] : []),
              ...units.map((k, i) => ({
                i,
                node: deload ? <DeloadBlock plan={plan} unit={k} /> : <WorkoutBlock plan={plan} idx={i} today={today} />,
              })),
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

/** Wert erst übernehmen, wenn er sich `ms` lang nicht mehr geändert hat */
function useSettled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    if (Object.is(v, value)) return
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, v, ms])
  return v
}

/**
 * Alles zur gewählten Einheit an einer Stelle und in ihrer Farbe:
 * eine leicht getönte Fläche direkt unter den Kacheln, der farbige Eintragen-Button am Ende.
 */
function WorkoutBlockImpl({ plan, idx, today }: { plan: PlanInfo; idx: number; today: string }) {
  const navigate = useNavigate()
  const key = plan.next[idx]
  const { slot, workout, duration, target } = useSlotDetails(plan, key)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const warnings = findLegsBeforeSweetSpot(plan.next, plan.rotation.previous)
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
      <div className="blk-move flex items-baseline justify-between gap-3">
        <h2 className={'min-w-0 truncate font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]'}>{title}</h2>
      </div>
      <div className="blk-move mt-3 flex gap-6">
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
          data-main-btn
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
      <p className={'blk-move mt-4 text-[15px] leading-snug text-ink-soft'}>{workout?.description ?? slot.description}</p>
      {notes.map((n, i) => (
        <div key={i} className={'blk-move mt-3 flex gap-2.5 rounded-lg bg-(--sel)/12 p-3 text-sm leading-snug text-ink'}>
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
function BlockStack({ active, dir, children }: { active: number; dir: number; children: { i: number; node: ReactNode }[] }) {
  // vorheriger Block blendet kurz aus, der neue kommt aus der Wischrichtung (nur Inhalt, der Button bleibt stehen)
  const [shown, setShown] = useState({ active, leaving: null as number | null })
  if (shown.active !== active) setShown({ active, leaving: shown.active })
  return (
    <div className="blk-stack -mx-4 -mt-5 grid grid-cols-[minmax(0,1fr)]" style={{ '--dir': dir < 0 ? -1 : 1 } as CSSProperties}>
      {children.map(({ i, node }) => (
        <div
          key={i}
          className={cx(
            'flex min-w-0 flex-col [grid-area:1/1]',
            i === active ? shown.leaving !== null && 'blk-in' : i === shown.leaving ? 'blk-out' : 'invisible',
          )}
          aria-hidden={i !== active || undefined}
          inert={i !== active}
        >
          {node}
        </div>
      ))}
    </div>
  )
}

/**
 * Karten im Band nach der FTP-Karte. Sonst die Rotation ab der fälligen Einheit.
 * In der Entlastungswoche pausiert die Rotation: dann alle Gym-Einheiten (in Rotationsreihenfolge)
 * und „Entlastung 45“, das im Band auf dem Platz von Zone 2 steht.
 */
function bandUnits(plan: PlanInfo): SlotKey[] {
  if (!plan.deload) return plan.next.slice(0, Math.min(plan.settings.rotationOrder.length, plan.next.length))
  const gyms: SlotKey[] = []
  for (const k of [...plan.next, ...plan.settings.rotationOrder]) if (ROTATION_SLOTS[k].kind === 'gym' && !gyms.includes(k)) gyms.push(k)
  return [...gyms, 'z2base']
}

const DELOAD_RIDE = { color: 'var(--mint)', tone: 'calm' as Tone, code: 'E' }

/** Farbe, Lichtton und Kürzel einer Karte; in der Entlastungswoche steht die Rad-Karte für „Entlastung 45“ */
function unitMedia(k: SlotKey, deload: boolean) {
  return deload && ROTATION_SLOTS[k].kind === 'bike' ? DELOAD_RIDE : UNIT_MEDIA[k]
}

/** Gewählte Einheit der Entlastungswoche: Gym mit 2 Sätzen oder lockere 45 min, eingetragen als Entlastung */
function DeloadBlockImpl({ plan, unit }: { plan: PlanInfo; unit: SlotKey }) {
  const navigate = useNavigate()
  const slot = ROTATION_SLOTS[unit]
  const gym = slot.kind === 'gym'
  const ride = gym ? undefined : plan.workoutByKey('deload45')
  const t = gym && slot.templateKey ? plan.templates.find((x) => x.key === slot.templateKey) : undefined
  const target = ride ? targetWatts(ride, plan.ftp) : null
  const facts = gym
    ? [
        { k: 'Übungen', v: t ? String(t.exercises.length) : '–' },
        { k: 'Sätze', v: '2' },
        { k: 'RIR', v: '3–4' },
      ]
    : [
        { k: 'Dauer', v: `${ride ? workoutDurationMin(ride) : 45} min` },
        ...(target ? [{ k: 'Ziel', v: `${target.min === target.max ? target.min : `${target.min}–${target.max}`} W` }] : []),
      ]
  const name = gym ? HERO_TITLE[unit] : 'Entlastung 45'
  return (
    <Tinted>
      <h2 className={'blk-move font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]'}>
        {gym ? `${name} · Entlastung` : name}
      </h2>
      <div className="blk-move mt-3 flex gap-6">
        {facts.map((f) => (
          <div key={f.k}>
            <div className={'text-[11px] font-semibold tracking-wide text-ink-soft uppercase'}>{f.k}</div>
            <div className={'font-display text-[26px] leading-none font-bold whitespace-nowrap text-ink tabular-nums'}>{f.v}</div>
          </div>
        ))}
      </div>
      <button
        type="button"
        data-main-btn
        onClick={() => navigate(gym ? `/eintragen?context=deload&template=${slot.templateKey ?? unit}` : '/eintragen?context=deload&workout=deload45')}
        className={
          'press mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-bold text-[#0b0d0c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_14px_28px_-12px_rgba(0,0,0,0.85)]'
        }
        style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--sel) 82%, white), var(--sel))' }}
      >
        <Icon name="check" />
        {gym ? ROTATION_SLOTS[unit].shortName : 'Entlastung 45'} eintragen
      </button>
      <p className={'blk-move mt-4 text-[15px] leading-snug text-ink-soft'}>
        {gym ? '2 Sätze pro Übung, Gewicht halten, 3–4 Wiederholungen im Tank.' : (ride?.description ?? 'Locker 58–60 % FTP mit 4 × 10 s Spritzigkeit.')}
      </p>
    </Tinted>
  )
}

/** Getönte Fläche direkt unter den Kacheln, in der Farbe der gewählten Kachel */
function Tinted({ children }: { children: ReactNode }) {
  return <section className="tinted -mx-4 -mt-5 flex-1 px-4 pt-5 pb-6 in-[.grid]:mx-0 in-[.grid]:mt-0">{children}</section>
}

/** Ramp-Test als eigene Einheit, solange die Testphase läuft und er noch fehlt */
function TestBlockImpl({ plan, test }: { plan: PlanInfo; test: Phase }) {
  const navigate = useNavigate()
  const ramp = plan.workoutByKey('ramp')
  const facts = [
    { k: 'Dauer', v: ramp ? `~${workoutDurationMin(ramp)} min` : '~20 min' },
    { k: 'FTP jetzt', v: `${plan.ftp} W` },
    { k: 'Bis', v: formatShort(test.end) },
  ]
  return (
    <Tinted>
      <h2 className={'blk-move font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]'}>Ramp-Test</h2>
      <div className="blk-move mt-3 flex gap-6">
        {facts.map((f) => (
          <div key={f.k}>
            <div className={'text-[11px] font-semibold tracking-wide text-ink-soft uppercase'}>{f.k}</div>
            <div className={'font-display text-[26px] leading-none font-bold whitespace-nowrap text-ink tabular-nums'}>{f.v}</div>
          </div>
        ))}
      </div>
      <button
        type="button"
        data-main-btn
        onClick={() => navigate(`/eintragen?context=${plan.deload ? 'deload' : 'extra'}&workout=ramp`)}
        className={
          'press mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-bold text-[#0b0d0c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_14px_28px_-12px_rgba(0,0,0,0.85)]'
        }
        style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--sel) 82%, white), var(--sel))' }}
      >
        <Icon name="check" />
        Ramp-Test eintragen
      </button>
      <p className={'blk-move mt-4 text-[15px] leading-snug text-ink-soft'}>
        {ramp?.description ?? 'Start 100 W, +20 W pro Minute bis zum Abbruch.'} Ausgeruht fahren, am besten nach einem Ruhetag.
      </p>
      <div className={'blk-move mt-3 flex gap-2.5 rounded-lg bg-(--sel)/12 p-3 text-sm leading-snug text-ink'}>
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

/**
 * Riesige Überschrift über die volle Bildschirmbreite: die Schriftgröße wird so berechnet,
 * dass der Text genau von Rand zu Rand reicht. Das untere Drittel liegt hinter einer Glasscheibe.
 */
function DepthTitle({ title, front, label }: { title: string; front: ReactNode; label?: string }) {
  const outerRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLHeadingElement>(null)
  const frontRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(120)
  // bis die Schrift geladen und die Größe gemessen ist, bleibt der Titel unsichtbar: kein Springen beim Öffnen
  const [ready, setReady] = useState(() => typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded')
  useLayoutEffect(() => {
    const outer = outerRef.current
    const box = boxRef.current
    const text = textRef.current
    const fr = frontRef.current
    if (!outer || !box || !text || !fr) return
    let widthFit = 0
    const fit = () => {
      // Breite: bei 100px messen (breiter von Titel und „Sweet Spot“), dann auf die Breite skalieren
      if (!widthFit) {
        const prev = text.style.fontSize
        text.style.fontSize = '100px'
        const w = Math.max(...Array.from(text.children, (c) => (c as HTMLElement).scrollWidth))
        text.style.fontSize = prev
        if (w > 0) widthFit = Math.floor((box.clientWidth / w) * 100 * 0.96)
      }
      // Höhe: Titel (Zeilenhöhe 0,8) + Abstand (0,12) müssen über die Unterzeile passen
      const avail = outer.clientHeight - fr.offsetHeight - 16 - 6
      const heightFit = Math.floor(avail / 0.92)
      const next = Math.max(40, Math.min(380, widthFit || 120, heightFit))
      setSize((s) => (s === next ? s : next))
    }
    fit()
    const ro = new ResizeObserver(() => {
      widthFit = 0
      fit()
    })
    ro.observe(outer)
    document.fonts?.ready.then(() => {
      widthFit = 0
      fit()
      setReady(true)
    })
    return () => ro.disconnect()
  }, [title])
  return (
    <div ref={outerRef} className="depth-title flex min-h-0 flex-1 flex-col justify-end" data-ready={ready}>
      <div ref={boxRef} className="-mx-3">
        <h1
          ref={textRef}
          aria-label={label ? `${title}, ${label}` : undefined}
          className="mega-full relative text-[color-mix(in_srgb,var(--sel)_55%,#050706)] [text-shadow:0_30px_60px_rgba(0,0,0,0.55)]"
          style={{ fontSize: size }}
        >
          <span className="block w-max">{title}</span>
          {/* Maßstab: alle Überschriften so groß wie „Sweet Spot“, damit nichts springt */}
          <span aria-hidden className="invisible absolute top-0 left-0 w-max">
            Sweet Spot
          </span>
        </h1>
      </div>
      <div ref={frontRef} className="mb-4 flex items-baseline justify-between gap-3 text-xl font-semibold text-ink" style={{ marginTop: size * 0.12 }}>
        {front}
      </div>
    </div>
  )
}

const HEAD_SHIFT = 40
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * Überschriften folgen dem Finger: die alte (a) gleitet in Wischrichtung hinaus und blendet aus,
 * die neue (b) kommt von der anderen Seite und blendet ein. Nur transform und opacity, kein Umschalten.
 */
function blendHeads(stack: HTMLElement | null, a: number, b: number, f: number) {
  stack?.querySelectorAll<HTMLElement>(':scope > [data-head]').forEach((el) => {
    const i = Number(el.dataset.head)
    // versetztes Überblenden: die alte ist fast weg, bevor die neue deutlich wird (kein Doppelbild in der Mitte)
    const op = i === a ? clamp01(1 - f / 0.6) : i === b ? clamp01((f - 0.4) / 0.6) : 0
    const tx = i === a ? -HEAD_SHIFT * f : i === b ? HEAD_SHIFT * (1 - f) : 0
    const on = String(op > 0.001)
    if (el.dataset.on !== on) {
      el.dataset.on = on
      el.toggleAttribute('aria-hidden', op < 0.5)
    }
    el.style.opacity = op > 0.999 ? '' : op.toFixed(3)
    el.style.transform = Math.abs(tx) < 0.05 ? '' : `translate3d(${tx.toFixed(1)}px,0,0)`
    // die beiden beteiligten Überschriften liegen auf eigenen Ebenen: kein Neuzeichnen des großen Titels pro Frame
    el.style.willChange = i === a || i === b ? 'transform, opacity' : ''
  })
}

/** In Ruhe: nur Überschrift i, ohne Versatz */
const showHead = (stack: HTMLElement | null, i: number) => blendHeads(stack, i, Number.NaN, 0)

/**
 * Überschriften aller Einheiten liegen übereinander, jede in ihrer eigenen Farbe;
 * beim Wischen blendet das Karussell direkt im DOM über (blendHeads), jede Überschrift hat ihre Größe schon berechnet.
 */
function HeadStack({
  ref,
  active,
  children,
}: {
  ref: RefObject<HTMLDivElement | null>
  active: number
  children: { i: number; color: string; node: ReactNode }[]
}) {
  // Sichtbarkeit setzt nur dieser Effekt bzw. das Karussell direkt im DOM, nie React selbst:
  // so kann ein späteres Rendern nie eine zweite Überschrift einblenden
  // nur wenn sich die gewählte Überschrift oder die Liste ändert: ein Rendern mitten im Wischen setzt die Überblendung nicht zurück
  const keys = children.map((c) => c.i).join()
  useLayoutEffect(() => showHead(ref.current, active), [ref, active, keys])
  return (
    <div ref={ref} className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
      {children.map(({ i, color, node }) => (
        <div key={i} data-head={i} className="head-item flex min-h-0 min-w-0 flex-col [grid-area:1/1]" style={{ '--sel': color } as CSSProperties}>
          {node}
        </div>
      ))}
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

function NextUpHeadImpl({ plan, idx }: { plan: PlanInfo; idx: number }) {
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

function DraftHeadImpl({ draft }: { draft: Draft }) {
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

function TestHeadImpl({ plan, test }: { plan: PlanInfo; test: Phase }) {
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

function DeloadHeadImpl({ plan, unit }: { plan: PlanInfo; unit: SlotKey }) {
  const done = plan.deload!.filter((d) => d.done).length
  const gym = ROTATION_SLOTS[unit].kind === 'gym'
  return (
    <DepthTitle
      label="Entlastung"
      title={gym ? HERO_TITLE[unit] : 'Entlastung'}
      front={
        <>
          <span className="truncate">{gym ? 'Entlastung · 2 Sätze, Gewicht halten' : '45 min locker, keine harten Intervalle'}</span>
          <span className="shrink-0 font-display text-2xl font-bold text-(--sel) tabular-nums">
            {done}/{plan.deload!.length} erledigt
          </span>
        </>
      }
    />
  )
}

/**
 * Rotation als endloses Coverflow-Karussell: die vordere Karte ist gewählt.
 * Reihenfolge ab der fälligen Einheit, in der Testwoche steht die FTP-Karte davor.
 * Lang drücken und ziehen verschiebt die vordere Einheit (mit Warnung bei Beinen vor dem Sweet Spot).
 */
function RotationBand({
  plan,
  units,
  today,
  test,
  start,
  interactive,
  onBlend,
  onFront,
  onSettle,
}: {
  plan: PlanInfo
  /** Karten nach der FTP-Karte (Rotation oder Einheiten der Entlastungswoche) */
  units: SlotKey[]
  today: string
  test: boolean
  /** -1 = FTP-Karte, sonst Position in plan.next */
  start: number
  interactive: boolean
  onBlend?: (a: number, b: number, f: number) => void
  onFront?: (i: number) => void
  /** Index im Band (mit FTP-Karte) und Wischrichtung */
  onSettle: (i: number, dir: number) => void
}) {
  const [pending, setPending] = useState<{ from: number; to: number } | null>(null)
  const [undo, setUndo] = useState(false)
  // Nach dem Speichern: übersprungene Einheiten kurz melden (kommt per Navigationszustand von Eintragen)
  const location = useLocation()
  const navigate = useNavigate()
  const [skipNote] = useState<string | null>(() => {
    const sk = (location.state as { skipped?: string[] } | null)?.skipped
    if (!sk?.length) return null
    return sk.length === 1 ? `${sk[0]} übersprungen` : `${sk.length} Einheiten übersprungen`
  })
  const [skipOpen, setSkipOpen] = useState(false)
  useEffect(() => {
    if (!skipNote) return
    // Zustand aus dem Verlauf nehmen, damit der Hinweis beim Neuladen nicht wiederkommt
    navigate(location.pathname + location.search, { replace: true, state: null })
    const t0 = window.setTimeout(() => setSkipOpen(true), 300)
    const t1 = window.setTimeout(() => setSkipOpen(false), 4300)
    return () => {
      window.clearTimeout(t0)
      window.clearTimeout(t1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipNote])
  const next = plan.next
  const deload = !!plan.deload
  const n = units.length
  const items: CoverItem[] = [
    ...(test ? [{ id: 'ftp', code: 'FTP', label: 'Test', color: 'var(--ftp)', title: 'Ramp-Test' }] : []),
    ...units.map((k, i) => ({
      id: `${k}-${i}`,
      code: unitMedia(k, deload).code,
      label: deload ? (ROTATION_SLOTS[k].kind === 'gym' ? 'leicht' : 'locker') : i === 0 ? (test ? 'danach' : 'jetzt') : '',
      color: unitMedia(k, deload).color,
      title: deload && ROTATION_SLOTS[k].kind !== 'gym' ? 'Entlastung 45' : ROTATION_SLOTS[k].shortName,
    })),
  ]
  const off = test ? 1 : 0
  // Rückrufe bleiben gleich, das Karussell rendert dadurch beim Auswahlwechsel nicht neu
  const h = useRef({ drop: (_f: number, _t: number) => {}, off, n })
  const [reorder] = useState(() => (from: number, steps: number) => {
    const { drop, off, n } = h.current
    const i = from - off
    if (i < 0) return
    drop(i, Math.max(0, Math.min(n - 1, i + steps)))
  })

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
  h.current = { drop, off, n }

  return (
    <>
      <CoverBand
        key={units.join() + (deload ? '|deload' : '') + (test ? '|ftp' : '')}
        items={items}
        start={start + off}
        interactive={interactive}
        onBlend={onBlend}
        onFront={onFront}
        onSettle={onSettle}
        onReorder={deload ? undefined : reorder}
      />
      <div
        data-open={undo}
        aria-hidden={!undo}
        className="snack fixed inset-x-4 bottom-[calc(var(--nav-space)+12px)] z-50 flex items-center justify-between rounded-xl bg-surface-2 px-4 py-3 text-sm shadow-card"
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
      <div
        data-open={skipOpen && !undo}
        aria-hidden={!(skipOpen && !undo)}
        className="snack fixed inset-x-4 bottom-[calc(var(--nav-space)+12px)] z-50 flex items-center rounded-xl bg-surface-2 px-4 py-3 text-sm shadow-card"
        role="status"
      >
        <span className="text-ink">{skipNote}</span>
      </div>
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

function DeloadListImpl({ plan, hideRamp }: { plan: PlanInfo; hideRamp?: boolean }) {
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

function KeyFiguresImpl({ plan, today }: { plan: PlanInfo; today: string }) {
  const week = weekSummary(plan.sessions, today)
  const streak = weekStreak(plan.sessions, today)
  const goals = plan.settings.yearGoals
  const totals = yearTotals(plan.sessions, goals.year)
  const ss = plan.sweetSpot
  return (
    <section className="space-y-3 pb-2">
      <div className="flex items-center justify-between">
        <h2 className="font-sans text-lg font-semibold tracking-[-0.02em]">Deine Woche</h2>
        <Link to="/fortschritt" className="key flex min-h-11 items-center rounded-md px-3 text-[13px] text-ink-soft">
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

// Beim Auswahlwechsel rendern diese Teile nicht neu (ihre Props bleiben gleich)
const WorkoutBlock = memo(WorkoutBlockImpl)
const TestBlock = memo(TestBlockImpl)
const NextUpHead = memo(NextUpHeadImpl)
const TestHead = memo(TestHeadImpl)
const DeloadHead = memo(DeloadHeadImpl)
const DeloadBlock = memo(DeloadBlockImpl)
const DraftHead = memo(DraftHeadImpl)
const KeyFigures = memo(KeyFiguresImpl)
const DeloadList = memo(DeloadListImpl)
