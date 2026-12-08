import { useEffect, useMemo, useState } from 'react'
import { UNIT_MEDIA, toneForKind } from '../components/media'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { usePlan, type PlanInfo } from '../hooks/data'
import { Alert, Button, Card, Field, Modal, PageHeader, Rating, Segmented, Select, TextInput } from '../components/ui'
import { BikeForm, bikeFromState, emptyBike, type BikeFormState } from '../components/BikeForm'
import { GymForm, gymDataFromState, gymFromSession, gymFromTemplate, type GymFormState } from '../components/GymForm'
import { RestTimerBar } from '../components/RestTimer'
import { PhotoPicker } from '../components/PhotoPicker'
import { ROTATION_SLOTS } from '../logic/rotation'
import { buildSweetSpotWorkout, ftpFromRamp } from '../logic/workouts'
import { todayISO } from '../lib/dates'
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
  const slotParam = params.get('slot') as SlotKey | null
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

  const title = existing ? 'Einheit bearbeiten' : slot && context === 'rotation' ? ROTATION_SLOTS[slot].shortName : 'Einheit eintragen'

  // ---- Entwurf: jede Änderung sofort sichern (iOS beendet die App beim Sperren gern)
  const [touched, setTouched] = useState(false)
  const [showResumeBanner, setShowResumeBanner] = useState(!!draft)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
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

  return (
    <div
      className="space-y-4 pb-20"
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
      <PageHeader title={title} back tone={slot && context === 'rotation' ? UNIT_MEDIA[slot].tone : toneForKind(kind)} />

      {showResumeBanner && draft && (
        <div data-no-draft>
          <Alert tone="success">
            <div className="flex flex-col gap-2">
              <span>
                <strong>Laufende Einheit fortgesetzt</strong> (gestartet um {formatTime(draft.startedAt)} Uhr). Alle Eingaben sind wieder da.
              </span>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="success" onClick={() => setShowResumeBanner(false)}>
                  Weiter
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmDiscard(true)}>
                  Verwerfen
                </Button>
              </div>
            </div>
          </Alert>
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

      <Card>
        <div className="space-y-4">
          <Field label="Datum">
            <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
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
          {context === 'rotation' && slot && slot !== plan.next[0] && !existing && (
            <Alert tone="warn">
              Laut Rotation ist eigentlich {ROTATION_SLOTS[plan.next[0]].shortName} dran. Wenn du {ROTATION_SLOTS[slot].shortName} einträgst, geht die Rotation
              danach mit der folgenden Einheit weiter.
            </Alert>
          )}
        </div>
      </Card>

      {kind === 'bike' ? (
        <Card title="Rad-Einheit">
          <BikeForm
            value={bike}
            onChange={setBike}
            workouts={bikeWorkouts}
            sweetSpot={sweetSpot}
            onSweetSpotChange={setSweetSpot}
            saveRampFtp={existing ? undefined : saveRampFtp}
            onSaveRampFtpChange={existing ? undefined : setSaveRampFtp}
          />
        </Card>
      ) : (
        <>
          {context !== 'rotation' && (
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
          {gym ? <GymForm value={gym} onChange={setGym} sessions={plan.sessions} excludeId={existing?.id} /> : <Alert>Keine Gym-Vorlage gefunden.</Alert>}
          <RestTimerBar defaultSec={plan.settings.restTimerSec} />
        </>
      )}

      <Card title="Wie war's?">
        <div className="space-y-4">
          <Field label="Gefühl">
            <Rating value={feeling} onChange={setFeeling} labels={['sehr schwer', 'super']} />
          </Field>
          <Field label="Notiz">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-hairline bg-surface p-3 text-base text-ink dark:bg-white/[0.05]"
              placeholder="Wie lief es? Besonderheiten?"
            />
          </Field>
          <PhotoPicker files={photos} onChange={setPhotos} label="Foto/Screenshot anhängen" />
        </div>
      </Card>

      <Button size="lg" variant="success" className="w-full" disabled={saving} onClick={save}>
        {saving ? 'Speichere …' : existing ? 'Änderungen speichern' : 'Einheit speichern'}
      </Button>
    </div>
  )
}
