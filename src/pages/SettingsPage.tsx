import { useRef, useState } from 'react'
import { db } from '../db/db'
import { usePlan, useBodyEntries, useFtpEntries, type PlanInfo } from '../hooks/data'
import { Alert, Button, Card, Field, Modal, NumberInput, PageHeader, Select, TextInput } from '../components/ui'
import { exportBackup, importBackup, bikeCsv, gymCsv, diaryCsv, bodyCsv, ftpCsv } from '../db/backup'
import { resetAll } from '../db/seed'
import { updateSettings } from '../db/actions'
import { downloadFile } from '../lib/download'
import { ROTATION_SLOTS, orderHasLegsBeforeSweetSpot, DEFAULT_ORDER } from '../logic/rotation'
import { SWEET_SPOT_STAGES, stageLabel } from '../logic/sweetspot'
import { todayISO } from '../lib/dates'
import type { SlotKey } from '../types'

export default function SettingsPage() {
  const plan = usePlan()
  if (!plan) return null
  return (
    <div className="space-y-4">
      <PageHeader title="Einstellungen" back="/mehr" />
      <BackupCard />
      <CsvCard plan={plan} />
      <RotationCard plan={plan} />
      <GeneralCard plan={plan} />
      <DangerCard />
      <p className="pb-4 text-center text-xs text-slate-500">Wintertraining · Alle Daten bleiben lokal auf diesem Gerät.</p>
    </div>
  )
}

function BackupCard() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ tone: 'success' | 'warn'; text: string } | null>(null)
  const [pending, setPending] = useState<unknown>(null)
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')

  return (
    <Card title="Backup (JSON)">
      <p className="mb-3 text-sm text-slate-500">
        Sichert alle Daten inklusive Fotos in einer Datei. Am iPhone landet sie über „Teilen" in Dateien/iCloud. Regelmäßig machen, da die Daten nur in diesem
        Browser liegen.
      </p>
      <div className="grid gap-2">
        <Button
          onClick={async () => {
            const backup = await exportBackup(db)
            downloadFile(`wintertraining-backup-${stamp()}.json`, JSON.stringify(backup), 'application/json')
            setMsg({ tone: 'success', text: 'Backup erstellt.' })
          }}
        >
          ⬇ Backup exportieren
        </Button>
        <Button
          variant="secondary"
          onClick={async () => {
            const backup = await exportBackup(db, { includePhotos: false })
            downloadFile(`wintertraining-backup-ohne-fotos-${stamp()}.json`, JSON.stringify(backup), 'application/json')
          }}
        >
          ⬇ Backup ohne Fotos (klein)
        </Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          ⬆ Backup importieren …
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              setPending(JSON.parse(await f.text()))
            } catch {
              setMsg({ tone: 'warn', text: 'Die Datei konnte nicht gelesen werden.' })
            }
          }}
        />
      </div>
      {msg && (
        <div className="mt-3">
          <Alert tone={msg.tone}>{msg.text}</Alert>
        </div>
      )}
      <Modal open={pending !== null} title="Backup importieren?" onClose={() => setPending(null)}>
        <p className="mb-4 text-slate-600 dark:text-slate-300">Alle aktuellen Daten auf diesem Gerät werden durch das Backup ersetzt.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setPending(null)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await importBackup(db, pending)
                setMsg({ tone: 'success', text: 'Backup wurde eingespielt.' })
              } catch (err) {
                setMsg({ tone: 'warn', text: (err as Error).message })
              }
              setPending(null)
            }}
          >
            Ersetzen
          </Button>
        </div>
      </Modal>
    </Card>
  )
}

function CsvCard({ plan }: { plan: PlanInfo }) {
  const body = useBodyEntries()
  const ftp = useFtpEntries()
  const d = todayISO()
  return (
    <Card title="CSV-Export">
      <p className="mb-3 text-sm text-slate-500">Für Excel/Numbers (Semikolon, Dezimalkomma).</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" size="sm" onClick={() => downloadFile(`tagebuch-${d}.csv`, diaryCsv(plan.sessions), 'text/csv')}>
          Tagebuch
        </Button>
        <Button variant="secondary" size="sm" onClick={() => downloadFile(`rad-${d}.csv`, bikeCsv(plan.sessions), 'text/csv')}>
          Rad
        </Button>
        <Button variant="secondary" size="sm" onClick={() => downloadFile(`gym-${d}.csv`, gymCsv(plan.sessions), 'text/csv')}>
          Gym (Sätze)
        </Button>
        <Button variant="secondary" size="sm" onClick={() => downloadFile(`koerper-${d}.csv`, bodyCsv(body, plan.settings.measurementDefs), 'text/csv')}>
          Körper
        </Button>
        <Button variant="secondary" size="sm" onClick={() => downloadFile(`ftp-${d}.csv`, ftpCsv(ftp), 'text/csv')}>
          FTP
        </Button>
      </div>
    </Card>
  )
}

function RotationCard({ plan }: { plan: PlanInfo }) {
  const s = plan.settings
  const [order, setOrder] = useState<SlotKey[]>(s.rotationOrder)
  const [nextKey, setNextKey] = useState<SlotKey>(plan.next[0])
  const [date, setDate] = useState(todayISO())
  const [ssStage, setSsStage] = useState(String(plan.sweetSpot.nextStage))
  const [done, setDone] = useState<string | null>(null)
  const orderWarn = orderHasLegsBeforeSweetSpot(order)
  const flash = (t: string) => {
    setDone(t)
    setTimeout(() => setDone(null), 2500)
  }

  const move = (i: number, d: number) => {
    const o = [...order]
    const j = i + d
    if (j < 0 || j >= o.length) return
    ;[o[i], o[j]] = [o[j], o[i]]
    setOrder(o)
  }

  return (
    <Card title="Rotation">
      <div className="space-y-5">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Reihenfolge</h3>
          <ol className="space-y-1">
            {order.map((k, i) => (
              <li key={k} className="flex items-center gap-2">
                <span className="w-5 text-right text-sm text-slate-400">{i + 1}.</span>
                <span className="flex-1 text-sm">{ROTATION_SLOTS[k].name}</span>
                <Button size="sm" variant="secondary" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Nach oben">
                  ↑
                </Button>
                <Button size="sm" variant="secondary" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label="Nach unten">
                  ↓
                </Button>
              </li>
            ))}
          </ol>
          {orderWarn && (
            <div className="mt-2">
              <Alert tone="warn">In dieser Reihenfolge liegt Limbs oder Ganzkörper (mit Beinen) direkt vor dem Sweet Spot. Das sollte nie passieren.</Alert>
            </div>
          )}
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              variant={orderWarn ? 'danger' : 'primary'}
              disabled={order.join() === s.rotationOrder.join()}
              onClick={async () => {
                await updateSettings({ rotationOrder: order })
                flash('Reihenfolge gespeichert.')
              }}
            >
              {orderWarn ? 'Trotzdem speichern' : 'Reihenfolge speichern'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOrder([...DEFAULT_ORDER])}>
              Standard
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Startpunkt der Rotation</h3>
          <p className="text-xs text-slate-500">
            Setzt die Rotation neu: Ab dem Datum ist die gewählte Einheit als Nächstes dran. Frühere Einträge zählen dann nicht mehr für die Rotation.
          </p>
          <Field label="Nächste Einheit">
            <Select value={nextKey} onChange={setNextKey} options={s.rotationOrder.map((k) => ({ value: k, label: ROTATION_SLOTS[k].name }))} />
          </Field>
          <Field label="Ab Datum">
            <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Button
            size="sm"
            onClick={async () => {
              const prevIdx = (s.rotationOrder.indexOf(nextKey) + s.rotationOrder.length - 1) % s.rotationOrder.length
              await updateSettings({ rotationStart: { date, setAt: Date.now(), nextKey, queue: [], lastDoneKey: s.rotationOrder[prevIdx] } })
              flash('Startpunkt gesetzt.')
            }}
          >
            Startpunkt setzen
          </Button>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Sweet-Spot-Stufe</h3>
          <p className="text-xs text-slate-500">Stufe manuell setzen, z. B. um eine Stufe zu wiederholen oder neu zu beginnen.</p>
          <Select
            value={ssStage}
            onChange={setSsStage}
            options={SWEET_SPOT_STAGES.map((_, i) => ({ value: String(i), label: `Stufe ${i + 1}: ${stageLabel(i)}` }))}
          />
          <Button
            size="sm"
            onClick={async () => {
              await updateSettings({ sweetSpotOverride: { completedCount: Number(ssStage), date: todayISO(), setAt: Date.now() } })
              flash('Nächste Sweet-Spot-Stufe gesetzt.')
            }}
          >
            Als nächste Stufe setzen
          </Button>
        </div>
        {done && <Alert tone="success">{done}</Alert>}
      </div>
    </Card>
  )
}

function GeneralCard({ plan }: { plan: PlanInfo }) {
  const s = plan.settings
  return (
    <Card title="Allgemein">
      <div className="space-y-3">
        <Field label="Größe">
          <NumberInput value={s.heightCm} suffix="cm" onChange={(v) => v && updateSettings({ heightCm: v })} />
        </Field>
        <Field label="Standard-Satzpause">
          <NumberInput value={s.restTimerSec} suffix="s" onChange={(v) => v && updateSettings({ restTimerSec: v })} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Jahresziel">
            <NumberInput value={s.yearGoals.year} onChange={(v) => v && updateSettings({ yearGoals: { ...s.yearGoals, year: v } })} />
          </Field>
          <Field label="km">
            <NumberInput value={s.yearGoals.km} onChange={(v) => updateSettings({ yearGoals: { ...s.yearGoals, km: v } })} />
          </Field>
          <Field label="Stunden">
            <NumberInput value={s.yearGoals.hours} onChange={(v) => updateSettings({ yearGoals: { ...s.yearGoals, hours: v } })} />
          </Field>
        </div>
        <div className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <strong>Einheiten:</strong> Gewicht kg · Maße cm · Leistung W · Distanz km · Puls bpm
        </div>
      </div>
    </Card>
  )
}

function DangerCard() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  return (
    <Card title="Daten zurücksetzen">
      <p className="mb-3 text-sm text-slate-500">Löscht alle Einträge und stellt die Startdaten wieder her. Vorher ein Backup machen!</p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Alle Daten zurücksetzen …
      </Button>
      <Modal open={open} title="Wirklich alles löschen?" onClose={() => setOpen(false)}>
        <p className="mb-3 text-slate-600 dark:text-slate-300">
          Alle Einheiten, Messungen, Fotos und Einstellungen werden gelöscht. Das lässt sich nicht rückgängig machen. Tippe <strong>LÖSCHEN</strong> zur
          Bestätigung.
        </p>
        <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="LÖSCHEN" />
        <Button
          variant="danger"
          className="mt-3 w-full"
          disabled={text !== 'LÖSCHEN'}
          onClick={async () => {
            await resetAll(db)
            setOpen(false)
            setText('')
          }}
        >
          Endgültig zurücksetzen
        </Button>
      </Modal>
    </Card>
  )
}
