import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { HERO_TITLE, UNIT_MEDIA, toneForKind } from '../components/media'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Aurora, BackButton, Button, Field, Modal, Rating, Segmented, Select, type Tone, cx } from '../components/ui'
import { Icon } from '../components/icons'
import { BikeForm, bikeFromState, emptyBike, type BikeFormState } from '../components/BikeForm'
import { GymForm, gymDataFromState, gymFromSession, gymFromTemplate, type GymFormState } from '../components/GymForm'
import { RestTimerBar } from '../components/RestTimer'
import { PhotoPicker } from '../components/PhotoPicker'
import { ROTATION_SLOTS } from '../logic/rotation'
import { buildSweetSpotWorkout, ftpFromRamp, targetWatts } from '../logic/workouts'
import { stageLabel } from '../logic/sweetspot'
import { addDays, formatDate, todayISO } from '../lib/dates'
import { addPhoto, saveSession } from '../db/actions'
import { useDraftAutosave } from '../hooks/useDraftAutosave'
import { discardDraft, finishDraft, formatTime, loadDraft } from '../db/drafts'
import type { Draft, Session, SessionContext, SessionSweetSpot, SlotKey } from '../types'

/** Kompletter Formularzustand, der als Entwurf gespeichert wird */
export interface LogDraftData {
  context: SessionContext
  slot?: SlotKey
  kind: 'bike' | 'gym'
  date: string
  feeling?: number
  note: string
  photos: Blob[]
  saveRampFtp: boolean
  bike: BikeFormState
  sweetSpot?: SessionSweetSpot
  gym?: GymFormState
}

export default function LogPage() {
  const [params] = useSearchParams()
  const plan = usePlan()
  const id = params.get('id') ? Number(params.get('id')) : undefined
  const existing = useLiveQuery(() => (id ? db.sessions.get(id) : undefined), [id])
  // Laufende Einheit (Entwurf) einmalig laden – nur für neue Einträge, nicht beim Bearbeiten
  const [draft, setDraft] = useState<Draft<LogDraftData> | null | undefined>(id ? null : undefined)
  useEffect(() => {
    if (id) return
    loadDraft<LogDraftData>(db, 'session').then((d) => setDraft(d ?? null))
  }, [id])
  if (!plan || (id && !existing) || draft === undefined) return <div className="p-8 text-center text-slate-500">Lade …</div>
  return <LogForm plan={plan} existing={existing} params={params} draft={draft} />
}

const CONTEXT_LABEL: Record<SessionContext, string> = {
  rotation: 'Rotation',
  deload: 'Entlastung',
  extra: 'Zusatz',
}

function LogForm({ plan, existing, params, draft }: { plan: PlanInfo; existing?: Session; params: URLSearchParams; draft: Draft<LogDraftData> | null }) {
  const navigate = useNavigate()
  const location = useLocation()
  const d = draft?.data
  // unbekannte Einheit im Link (z. B. alter Lesezeichen-Link): wie ohne Einheit öffnen statt abzustürzen
  const rawSlot = params.get('slot')
  const slotParam = rawSlot && Object.hasOwn(ROTATION_SLOTS, rawSlot) ? (rawSlot as SlotKey) : null
  const initialContext: SessionContext = existing?.context ?? (params.get('context') as SessionContext) ?? (slotParam ? 'rotation' : 'extra')
  const initialSlot: SlotKey | undefined = existing?.slotKey ?? slotParam ?? undefined
  const workoutParam = params.get('workout')
  const templateParam = params.get('template')

  const initialKind: 'bike' | 'gym' =
    existing?.kind === 'gym' || existing?.kind === 'bike' ? existing.kind : initialSlot ? ROTATION_SLOTS[initialSlot].kind : templateParam ? 'gym' : 'bike'

  const [context, setContext] = useState<SessionContext>(d?.context ?? initialContext)
  const [slot, setSlot] = useState<SlotKey | undefined>(d ? d.slot : initialSlot)
  const [kind, setKind] = useState<'bike' | 'gym'>(d?.kind ?? initialKind)
  const [date, setDate] = useState(d?.date ?? existing?.date ?? todayISO())
  const [feeling, setFeeling] = useState<number | undefined>(d ? d.feeling : existing?.feeling)
  const [note, setNote] = useState(d?.note ?? existing?.note ?? '')
  const [photos, setPhotos] = useState<Blob[]>(d?.photos ?? [])
  const [saveRampFtp, setSaveRampFtp] = useState(d?.saveRampFtp ?? true)
  const [saving, setSaving] = useState(false)

  const ssStage = existing?.sweetSpot?.stage ?? plan.sweetSpot.nextStage
  const bikeWorkouts = useMemo(() => [...plan.workouts, buildSweetSpotWorkout(ssStage)], [plan.workouts, ssStage])

  const [bike, setBike] = useState<BikeFormState>(() => {
    if (d?.bike) return d.bike
    if (existing?.bike)
      return { ...existing.bike, split: !!existing.bike.parts?.length, parts: existing.bike.parts ?? [{ durationMin: 0 }, { durationMin: 0 }] }
    const wKey = workoutParam ?? (initialSlot ? ROTATION_SLOTS[initialSlot].workoutKey : undefined)
    return emptyBike(wKey ? bikeWorkouts.find((w) => w.key === wKey) : undefined)
  })
  const [sweetSpot, setSweetSpot] = useState<SessionSweetSpot | undefined>(
    d ? d.sweetSpot : (existing?.sweetSpot ?? (initialSlot === 'sweetspot' ? { stage: plan.sweetSpot.nextStage, completed: true } : undefined)),
  )

  const templateFor = (key?: string) => plan.templates.find((t) => t.key === key)
  const [gym, setGym] = useState<GymFormState | undefined>(() => {
    if (d) return d.gym
    if (existing?.gym) return gymFromSession(existing.gym, templateFor(existing.gym.templateKey))
    const tKey = templateParam ?? (initialSlot ? ROTATION_SLOTS[initialSlot].templateKey : undefined) ?? 'gym1'
    const t = templateFor(tKey)
    return t ? gymFromTemplate(t, initialContext === 'deload') : undefined
  })

  // Rotationseinheit gewechselt → passende Vorlage/Workout laden
  const changeSlot = (k: SlotKey) => {
    setSlot(k)
    const s = ROTATION_SLOTS[k]
    setKind(s.kind)
    if (s.kind === 'gym') {
      const t = templateFor(s.templateKey)
      if (t) setGym(gymFromTemplate(t, context === 'deload'))
      setSweetSpot(undefined)
    } else {
      const w = bikeWorkouts.find((x) => x.key === s.workoutKey)
      setBike(emptyBike(w))
      setSweetSpot(k === 'sweetspot' ? { stage: plan.sweetSpot.nextStage, completed: true } : undefined)
    }
  }

  useEffect(() => {
    if (context !== 'rotation') setSweetSpot((s) => (bike.workoutKey === 'sweetspot' ? (s ?? { stage: plan.sweetSpot.nextStage, completed: true }) : undefined))
  }, [bike.workoutKey, context, plan.sweetSpot.nextStage])

  // ---- Farbe und Kopf: wie auf Heute, in der Farbe der Einheit
  const isRamp = kind === 'bike' && bike.workoutKey === 'ramp'
  const unitSlot = context === 'rotation' ? slot : undefined
  const color = isRamp ? 'var(--ftp)' : unitSlot ? UNIT_MEDIA[unitSlot].color : kind === 'gym' ? 'var(--gym1)' : 'var(--z2)'
  const tone: Tone = isRamp ? 'hard' : unitSlot ? UNIT_MEDIA[unitSlot].tone : toneForKind(kind)
  const shortTitle = (t: string) => t.split(' – ')[0].split(' (')[0]
  const title = isRamp
    ? 'Ramp-Test'
    : unitSlot
      ? HERO_TITLE[unitSlot]
      : kind === 'gym'
        ? shortTitle(gym?.templateName ?? 'Gym')
        : sweetSpot
          ? 'Sweet Spot'
          : shortTitle(bike.workoutName || 'Rad')
  const head = (() => {
    if (kind === 'gym') {
      const name = gym?.templateName.split(' – ')[1]?.split(' + ')[0] ?? gym?.templateName ?? 'Gym'
      const min = (unitSlot && ROTATION_SLOTS[unitSlot].defaultDurationMin) || 60
      return { left: `${name} · ${gym?.exercises.length ?? 0} Übungen`, right: `${min} min` }
    }
    if (isRamp) return { left: `FTP jetzt ${plan.ftp} W`, right: `~${bike.durationMin} min` }
    if (sweetSpot) return { left: `Stufe ${sweetSpot.stage + 1}/8 · ${stageLabel(sweetSpot.stage)}`, right: `${bike.durationMin} min` }
    const w = bikeWorkouts.find((x) => x.key === bike.workoutKey)
    const t = w ? targetWatts(w, plan.ftp) : null
    return { left: t ? `${t.min === t.max ? t.min : `${t.min}–${t.max}`} W` : bike.workoutName, right: `${bike.durationMin} min` }
  })()
  // Datum, Zählt als und Einheit: zugeklappt, wenn die Seite von Heute aus geöffnet wurde
  const [metaOpen, setMetaOpen] = useState(!slotParam || !!existing)
  const today = todayISO()
  const dateLabel =
    date === today
      ? `Heute · ${formatDate(date, { weekday: true, year: false })}`
      : date === addDays(today, -1)
        ? `Gestern · ${formatDate(date, { weekday: true, year: false })}`
        : formatDate(date, { weekday: true, year: false })

  // ---- Entwurf: jede Änderung sofort sichern (iOS beendet die App beim Sperren gern)
  const [touched, setTouched] = useState(false)
  const [showResumeBanner, setShowResumeBanner] = useState(!!draft)
  const [resumeOut, setResumeOut] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  // Hinweis schwebt über der Seite (nimmt dem Stapel keinen Platz) und blendet nach einigen Sekunden aus
  useEffect(() => {
    if (!showResumeBanner || confirmDiscard) return
    const t = window.setTimeout(() => setResumeOut(true), 7000)
    return () => window.clearTimeout(t)
  }, [showResumeBanner, confirmDiscard])
  const draftData = useMemo<LogDraftData>(
    () => ({ context, slot, kind, date, feeling, note, photos, saveRampFtp, bike, sweetSpot, gym }),
    [context, slot, kind, date, feeling, note, photos, saveRampFtp, bike, sweetSpot, gym],
  )
  const draftTitle = kind === 'gym' ? (gym?.templateName ?? 'Gym') : sweetSpot ? `Sweet Spot` : bike.workoutName
  const autosave = useDraftAutosave({
    id: 'session',
    enabled: !existing && (touched || !!draft),
    data: draftData,
    unitType: kind,
    title: draftTitle,
    route: draft?.route ?? location.pathname + location.search,
    startedAt: draft?.startedAt,
  })
  const markTouched = () => {
    if (!existing && !touched) setTouched(true)
  }

  async function save() {
    setSaving(true)
    const base: Session = {
      id: existing?.id,
      createdAt: existing?.createdAt ?? Date.now(),
      date,
      kind,
      context,
      slotKey: context === 'rotation' ? slot : undefined,
      feeling,
      note: note || undefined,
      photoIds: existing?.photoIds,
    }
    if (kind === 'bike') {
      base.bike = bikeFromState(bike)
      if (sweetSpot && (slot === 'sweetspot' || bike.workoutKey === 'sweetspot')) base.sweetSpot = sweetSpot
    } else if (gym) {
      base.gym = gymDataFromState(gym)
    }
    autosave.stop()
    const write = async () => {
      const id = await saveSession(base)
      if (photos.length) {
        const ids = await Promise.all(photos.map((b) => addPhoto(b, date, 'session', id)))
        await db.sessions.update(id, { photoIds: [...(base.photoIds ?? []), ...ids] })
      }
      if (kind === 'bike' && bike.workoutKey === 'ramp' && bike.rampBestMinute && saveRampFtp && !existing) {
        await db.ftpEntries.add({
          date,
          ftp: ftpFromRamp(bike.rampBestMinute),
          testType: 'ramp',
          app: 'zwift',
          note: `Ramp-Test, beste Minute ${bike.rampBestMinute} W`,
        })
      }
      return id
    }
    // Neuer Eintrag: Entwurf → fertiger Eintrag (Entwurf wird in derselben Transaktion gelöscht)
    const id = existing ? await write() : await finishDraft(db, 'session', write)
    navigate(existing ? `/verlauf/${id}` : '/', { replace: true })
  }

  const rotationOptions = plan.settings.rotationOrder.map((k) => ({ value: k, label: ROTATION_SLOTS[k].name }))
  let order = 0
  const enter = () => ({ '--i': order++ }) as CSSProperties
  // Gym: alles liegt im Übungs-Karussell, die Seite selbst scrollt nicht
  const wheelMode = kind === 'gym' && !!gym
  const feelingBlock = (
    <>
      <h2 className="mb-3 font-display text-[22px] leading-tight font-extrabold text-(--sel) [font-stretch:72%]">Wie war&apos;s?</h2>
      <div className={wheelMode ? 'finale-body space-y-3' : 'space-y-4'}>
        <div>
          <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-soft uppercase">Gefühl</div>
          <Rating value={feeling} onChange={setFeeling} labels={['sehr schwer', 'super']} />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold tracking-wide text-ink-soft uppercase">Notiz</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={wheelMode ? 1 : 3}
            className="log-input w-full rounded-lg p-3 text-base text-ink outline-none"
            placeholder="Wie lief es? Besonderheiten?"
          />
        </label>
        <PhotoPicker files={photos} onChange={setPhotos} label="Foto/Screenshot anhängen" />
      </div>
    </>
  )
  const saveButton = (
    <button
      type="button"
      className="log-cta log-save press flex min-h-14 w-full items-center justify-center gap-2 px-4 text-[17px] font-bold"
      disabled={saving}
      onClick={save}
    >
      <Icon name="check" />
      {saving ? 'Speichere …' : existing ? 'Änderungen speichern' : `${title} speichern`}
    </button>
  )

  return (
    <div
      className={cx('log-page space-y-3', wheelMode ? 'log-page-wheel' : 'pb-24')}
      style={{ '--sel': color } as CSSProperties}
      onInput={markTouched}
      onChange={markTouched}
      onClickCapture={(e) => {
        // Klicks (Satz hinzufügen/löschen, Abhaken, Auswahl) sofort sichern
        const el = e.target as HTMLElement
        if (el.closest('button') && !el.closest('[data-no-draft]')) {
          markTouched()
          autosave.markImmediate()
        }
      }}
      onBlurCapture={() => autosave.flush()}
    >
      <LogHead title={title} label={existing ? 'Einheit bearbeiten' : undefined} left={head.left} right={head.right} color={color} tone={tone} />

      {showResumeBanner && draft && (
        <div
          data-no-draft
          role="status"
          className={cx('resume-toast log-card p-3.5', resumeOut && 'is-out')}
          onTransitionEnd={(e) => {
            if (resumeOut && e.target === e.currentTarget) setShowResumeBanner(false)
          }}
        >
          <div className="flex gap-2.5 text-sm leading-snug text-ink">
            <Icon name="check" size={18} className="mt-px shrink-0 text-(--sel)" />
            <span>
              <strong>Laufende Einheit fortgesetzt</strong> (gestartet um {formatTime(draft.startedAt)} Uhr). Alle Eingaben sind wieder da.
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="log-cta press min-h-11 text-sm font-bold" onClick={() => setResumeOut(true)}>
              Weiter
            </button>
            <Button size="sm" variant="secondary" onClick={() => setConfirmDiscard(true)}>
              Verwerfen
            </Button>
          </div>
        </div>
      )}
      <Modal open={confirmDiscard} title="Laufende Einheit verwerfen?" onClose={() => setConfirmDiscard(false)}>
        <p className="mb-4 text-slate-600 dark:text-slate-300">Alle bisher eingegebenen Werte dieser Einheit werden gelöscht.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setConfirmDiscard(false)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              autosave.stop()
              await discardDraft(db, 'session')
              navigate('/', { replace: true })
            }}
          >
            Verwerfen
          </Button>
        </div>
      </Modal>

      {/* Datum und Zuordnung: eine ruhige Zeile, aufklappbar */}
      <div className="log-card log-in p-3" style={enter()}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="log-chip relative">
            <Icon name="calendar" size={16} />
            {dateLabel}
            <input
              type="date"
              aria-label="Datum"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <span className="log-chip">
            {CONTEXT_LABEL[context]}
            {context !== 'rotation' && ` · ${kind === 'gym' ? 'Gym' : 'Rad'}`}
          </span>
          <button
            type="button"
            aria-expanded={metaOpen}
            className="relative ml-auto min-h-9 px-2 text-sm font-semibold text-(--sel) after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
            onClick={() => setMetaOpen(!metaOpen)}
          >
            {metaOpen ? 'Fertig' : 'Ändern'}
          </button>
        </div>
        {metaOpen && (
          <div className="mt-3 space-y-4">
            <Field label="Zählt als">
              <Segmented
                value={context}
                onChange={(c) => {
                  setContext(c)
                  if (c === 'rotation' && !slot) changeSlot(plan.next[0])
                  if (gym) setGym({ ...gym, deload: c === 'deload' })
                }}
                options={(['rotation', 'deload', 'extra'] as SessionContext[]).map((c) => ({ value: c, label: CONTEXT_LABEL[c] }))}
              />
            </Field>
            {context === 'rotation' ? (
              <Field label="Rotationseinheit">
                <Select value={slot ?? plan.next[0]} onChange={changeSlot} options={rotationOptions} />
              </Field>
            ) : (
              <Field label="Art">
                <Segmented
                  value={kind}
                  onChange={(k) => setKind(k)}
                  options={[
                    { value: 'bike', label: 'Rad' },
                    { value: 'gym', label: 'Gym' },
                  ]}
                />
              </Field>
            )}
            {kind === 'gym' && context !== 'rotation' && (
              <Field label="Vorlage">
                <Select
                  value={gym?.templateKey ?? ''}
                  onChange={(k) => {
                    const t = templateFor(k)
                    if (t) setGym(gymFromTemplate(t, context === 'deload'))
                  }}
                  options={plan.templates.map((t) => ({ value: String(t.key), label: t.name }))}
                />
              </Field>
            )}
          </div>
        )}
        {context === 'rotation' && slot && slot !== plan.next[0] && !existing && (
          <p className={cx('flex gap-2 text-[13px] leading-snug text-ink-soft', wheelMode ? 'mt-2' : 'mt-3')}>
            <Icon name="alert" size={16} className="mt-px shrink-0 text-warn" />
            {wheelMode ? (
              // im Übungsstapel knapp, damit die Karte ihren Platz behält
              <span className="truncate">
                Eigentlich ist <strong className="text-ink">{ROTATION_SLOTS[plan.next[0]].shortName}</strong> dran, danach geht es weiter.
              </span>
            ) : (
              <span>
                Laut Rotation ist eigentlich <strong className="text-ink">{ROTATION_SLOTS[plan.next[0]].shortName}</strong> dran. Trägst du{' '}
                {ROTATION_SLOTS[slot].shortName} ein, geht die Rotation danach mit der folgenden Einheit weiter.
              </span>
            )}
          </p>
        )}
      </div>

      {kind === 'bike' ? (
        <div className="log-card log-card-lead log-in p-4" style={enter()}>
          <BikeForm
            value={bike}
            onChange={setBike}
            workouts={bikeWorkouts}
            sweetSpot={sweetSpot}
            onSweetSpotChange={setSweetSpot}
            saveRampFtp={existing ? undefined : saveRampFtp}
            onSaveRampFtpChange={existing ? undefined : setSaveRampFtp}
          />
        </div>
      ) : (
        <>
          {gym ? (
            <GymForm
              value={gym}
              onChange={setGym}
              sessions={plan.sessions}
              excludeId={existing?.id}
              finale={
                <div className="finale-card flex h-full flex-col p-4">
                  <div className="min-h-0 flex-1">{feelingBlock}</div>
                  <div className="pt-3">{saveButton}</div>
                </div>
              }
            />
          ) : (
            <div className="log-card flex gap-2.5 p-4 text-sm text-ink">
              <Icon name="info" size={18} className="mt-px shrink-0 text-(--sel)" />
              Keine Gym-Vorlage gefunden. Unter „Ändern“ eine Vorlage wählen.
            </div>
          )}
          <RestTimerBar defaultSec={plan.settings.restTimerSec} />
        </>
      )}

      {!wheelMode && (
        <>
          <div className="log-card log-in p-4" style={enter()}>
            {feelingBlock}
          </div>
          {saveButton}
        </>
      )}
    </div>
  )
}

/** Kopf wie auf Heute: Punkte in der Farbe der Einheit, großer Titel in gedeckter Farbe, Unterzeile mit Dauer */
function LogHead({ title, label, left, right, color, tone }: { title: string; label?: string; left: ReactNode; right: ReactNode; color: string; tone: Tone }) {
  return (
    <>
      {/* Bühne: Punkte in der Farbe der Einheit hinter den Glaskarten, nach unten in Schwarz */}
      <Aurora tone={tone} height="min(62vh, 600px)" accent={color} seedKey={`log-${title}`} />
      <header data-no-draft className="pt-safe sticky top-0 z-20 -mx-4 px-4">
        <div className="collapse-bg log-headbar pointer-events-none absolute inset-0" />
        <div className="relative flex min-h-14 items-center gap-2">
          <span className="collapse-bar pointer-events-none absolute inset-x-14 truncate text-center font-display text-[22px] font-extrabold text-[color-mix(in_srgb,var(--sel)_80%,white)] [font-stretch:72%]">
            {title}
          </span>
          <BackButton to />
        </div>
      </header>
      <div className="collapse-title relative mt-3 mb-4">
        <div className="log-in" style={{ '--i': 0 } as CSSProperties}>
          {label && <div className="mb-1 text-[13px] font-medium text-ink-soft">{label}</div>}
          <FitTitle text={title} />
          <div className="mt-2.5 flex items-baseline justify-between gap-3 text-lg font-semibold text-ink [text-shadow:0_2px_14px_rgba(0,0,0,0.85)]">
            <span className="truncate">{left}</span>
            <span className="shrink-0 font-display text-2xl font-bold text-(--sel) tabular-nums">{right}</span>
          </div>
        </div>
      </div>
    </>
  )
}

/** Einzeiliger Titel, so groß wie möglich (höchstens 80 px), Schrift wie auf Heute */
function FitTitle({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLHeadingElement>(null)
  const [size, setSize] = useState(72)
  useLayoutEffect(() => {
    const b = box.current
    const el = ref.current
    if (!b || !el) return
    const fit = () => {
      const prev = el.style.fontSize
      el.style.fontSize = '100px'
      const w = el.scrollWidth
      el.style.fontSize = prev
      if (w > 0) setSize(Math.max(40, Math.min(72, Math.floor((b.clientWidth / w) * 100 * 0.98))))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(b)
    document.fonts?.ready.then(fit)
    return () => ro.disconnect()
  }, [text])
  return (
    <div ref={box} className="-mx-0.5">
      <h1
        ref={ref}
        className="mega-full text-[color-mix(in_srgb,var(--sel)_55%,#050706)] [text-shadow:0_20px_44px_rgba(0,0,0,0.55)]"
        style={{ fontSize: size }}
      >
        {text}
      </h1>
    </div>
  )
}
