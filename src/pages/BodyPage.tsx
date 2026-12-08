import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useBodyEntries, useSettings } from '../hooks/data'
import { Alert, Button, Card, EmptyState, Field, Modal, NumberInput, PageHeader, Segmented, TextInput, fmtNum } from '../components/ui'
import { TimeLineChart } from '../components/charts'
import { BlobImage, PhotoPicker } from '../components/PhotoPicker'
import { weightWithAverage } from '../logic/stats'
import { formatDate, todayISO } from '../lib/dates'
import { updateSettings } from '../db/actions'
import { useDraftAutosave } from '../hooks/useDraftAutosave'
import { discardDraft, finishDraft, formatTime, loadDraft } from '../db/drafts'
import type { BodyEntry, Draft, MeasurementDef } from '../types'

interface BodyDraftData {
  entry: BodyEntry
  tab: 'basis' | 'masse'
}

type MetricKey = 'weight' | 'bodyFat' | 'restingHr' | 'sleepH' | string

export default function BodyPage() {
  const entries = useBodyEntries()
  const settings = useSettings()
  const [editing, setEditing] = useState<BodyEntry | null>(null)
  const [draft, setDraft] = useState<Draft<BodyDraftData> | null>(null)
  const [chart, setChart] = useState<MetricKey>('weight')
  // Angefangene Messung (Entwurf) beim Öffnen wiederherstellen
  useEffect(() => {
    loadDraft<BodyDraftData>(db, 'body').then((d) => {
      if (!d) return
      setDraft(d)
      setEditing(d.data.entry)
    })
  }, [])
  if (!settings) return null
  const defs = settings.measurementDefs

  const weightData = weightWithAverage(entries)
  const metricLabel = (k: MetricKey) =>
    ({ weight: 'Gewicht', bodyFat: 'Körperfett', restingHr: 'Ruhepuls', sleepH: 'Schlaf' })[k] ?? defs.find((d) => d.key === k)?.label ?? k
  const metricUnit = (k: MetricKey) => ({ weight: 'kg', bodyFat: '%', restingHr: 'bpm', sleepH: 'h' })[k] ?? 'cm'
  const valueOf = (e: BodyEntry, k: MetricKey): number | undefined =>
    k === 'weight' || k === 'bodyFat' || k === 'restingHr' || k === 'sleepH' ? e[k] : e.measurements[k]

  const otherData = entries.filter((e) => valueOf(e, chart) !== undefined).map((e) => ({ date: e.date, value: valueOf(e, chart) }))

  const metrics: MetricKey[] = ['weight', 'bodyFat', 'restingHr', 'sleepH', ...defs.map((d) => d.key)]
  const usedMetrics = metrics.filter((k) => entries.some((e) => valueOf(e, k) !== undefined))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Körper"
        action={
          <Button size="sm" onClick={() => setEditing({ date: todayISO(), measurements: {} })}>
            + Messung
          </Button>
        }
      />

      <Card title={metricLabel(chart)}>
        {usedMetrics.length > 1 && (
          <div className="-mx-1 mb-3 flex gap-1 overflow-x-auto pb-1">
            {usedMetrics.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setChart(k)}
                className={`min-h-9 shrink-0 rounded-full px-3 text-sm font-medium ${chart === k ? 'bg-accent-600 text-white' : 'bg-slate-200 dark:bg-slate-800'}`}
              >
                {metricLabel(k)}
              </button>
            ))}
          </div>
        )}
        {chart === 'weight' ? (
          <TimeLineChart
            data={weightData}
            unit="kg"
            series={[
              { key: 'weight', name: 'Gewicht' },
              { key: 'avg7', name: '7-Tage-Ø', color: '#e8704a', dot: false },
            ]}
          />
        ) : (
          <TimeLineChart data={otherData} unit={metricUnit(chart)} series={[{ key: 'value', name: metricLabel(chart) }]} />
        )}
      </Card>

      <Comparison entries={entries} metrics={usedMetrics} label={metricLabel} unit={metricUnit} valueOf={valueOf} />
      <ProgressPhotos />

      <Card title="Alle Messungen">
        {entries.length === 0 ? (
          <EmptyState>Noch keine Messungen.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {[...entries].reverse().map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setEditing(e)} className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left">
                  <span className="font-medium">{formatDate(e.date)}</span>
                  <span className="truncate text-sm text-slate-500">
                    {[
                      e.weight && `${fmtNum(e.weight, 1)} kg`,
                      e.bodyFat && `${fmtNum(e.bodyFat, 1)} %`,
                      Object.keys(e.measurements).length ? `${Object.keys(e.measurements).length} Maße` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && (
        <EntryModal
          entry={editing}
          defs={defs}
          draft={draft}
          onClose={() => {
            setEditing(null)
            setDraft(null)
          }}
        />
      )}
    </div>
  )
}

function Comparison({
  entries,
  metrics,
  label,
  unit,
  valueOf,
}: {
  entries: BodyEntry[]
  metrics: MetricKey[]
  label: (k: MetricKey) => string
  unit: (k: MetricKey) => string
  valueOf: (e: BodyEntry, k: MetricKey) => number | undefined
}) {
  const rows = metrics
    .map((k) => {
      const withVal = entries.filter((e) => valueOf(e, k) !== undefined)
      if (!withVal.length) return null
      const first = withVal[0]
      const last = withVal[withVal.length - 1]
      const a = valueOf(first, k)!
      const b = valueOf(last, k)!
      return { k, a, b, diff: Math.round((b - a) * 10) / 10, from: first.date, to: last.date }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
  if (!rows.length) return null
  return (
    <Card title="Start vs. heute">
      <table className="w-full text-sm">
        <thead className="text-left text-slate-500">
          <tr>
            <th className="py-1 font-medium" />
            <th className="font-medium">Start</th>
            <th className="font-medium">Heute</th>
            <th className="text-right font-medium">Diff.</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((r) => (
            <tr key={r.k} className="border-t border-slate-200 dark:border-slate-800">
              <td className="py-2 pr-2">{label(r.k)}</td>
              <td>{fmtNum(r.a, 1)}</td>
              <td>{fmtNum(r.b, 1)}</td>
              <td className={`text-right font-semibold ${r.diff < 0 ? 'text-emerald-600' : r.diff > 0 ? 'text-orange-600' : ''}`}>
                {r.diff > 0 ? '+' : ''}
                {fmtNum(r.diff, 1)} {unit(r.k)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function EntryModal({ entry, defs, draft, onClose }: { entry: BodyEntry; defs: MeasurementDef[]; draft: Draft<BodyDraftData> | null; onClose: () => void }) {
  const [e, setE] = useState<BodyEntry>(() => structuredClone(draft?.data.entry ?? entry))
  const [newLabel, setNewLabel] = useState('')
  const [tab, setTab] = useState<'basis' | 'masse'>(draft?.data.tab ?? 'basis')
  const [touched, setTouched] = useState(false)
  const [showBanner, setShowBanner] = useState(!!draft)
  const autosave = useDraftAutosave<BodyDraftData>({
    id: 'body',
    enabled: touched || !!draft,
    data: { entry: e, tab },
    unitType: 'body',
    title: entry.id ? `Messung vom ${formatDate(e.date)}` : 'Neue Körper-Messung',
    route: '/koerper',
    startedAt: draft?.startedAt,
  })
  const setM = (k: string, v: number | undefined) => {
    const m = { ...e.measurements }
    if (v === undefined) delete m[k]
    else m[k] = v
    setE({ ...e, measurements: m })
  }
  return (
    <Modal open title={entry.id ? 'Messung bearbeiten' : 'Neue Messung'} onClose={onClose}>
      <div className="space-y-3" onInput={() => setTouched(true)} onChange={() => setTouched(true)} onBlurCapture={() => autosave.flush()}>
        {showBanner && draft && (
          <Alert tone="success">
            <div className="flex flex-col gap-2">
              <span>
                <strong>Messung fortgesetzt</strong> (gestartet um {formatTime(draft.startedAt)} Uhr).
              </span>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="success" onClick={() => setShowBanner(false)}>
                  Weiter
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    if (!confirm('Angefangene Messung verwerfen? Die eingegebenen Werte werden gelöscht.')) return
                    autosave.stop()
                    await discardDraft(db, 'body')
                    onClose()
                  }}
                >
                  Verwerfen
                </Button>
              </div>
            </div>
          </Alert>
        )}
        <Field label="Datum">
          <TextInput type="date" value={e.date} onChange={(x) => setE({ ...e, date: x.target.value })} />
        </Field>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'basis', label: 'Gewicht & Co.' },
            { value: 'masse', label: 'Maße (cm)' },
          ]}
        />
        {tab === 'basis' ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Gewicht">
              <NumberInput value={e.weight} step={0.1} suffix="kg" onChange={(v) => setE({ ...e, weight: v })} />
            </Field>
            <Field label="Körperfett">
              <NumberInput value={e.bodyFat} step={0.1} suffix="%" onChange={(v) => setE({ ...e, bodyFat: v })} />
            </Field>
            <Field label="Ruhepuls">
              <NumberInput value={e.restingHr} suffix="bpm" onChange={(v) => setE({ ...e, restingHr: v })} />
            </Field>
            <Field label="Schlaf">
              <NumberInput value={e.sleepH} step={0.1} suffix="h" onChange={(v) => setE({ ...e, sleepH: v })} />
            </Field>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {defs.map((d) => (
                <Field key={d.key} label={d.label}>
                  <NumberInput value={e.measurements[d.key]} step={0.1} suffix="cm" onChange={(v) => setM(d.key, v)} />
                </Field>
              ))}
            </div>
            <div className="flex gap-2">
              <TextInput value={newLabel} placeholder="Neues Maß, z. B. Unterarm" onChange={(x) => setNewLabel(x.target.value)} />
              <Button
                variant="secondary"
                disabled={!newLabel.trim()}
                onClick={async () => {
                  const key =
                    'm_' +
                    newLabel
                      .trim()
                      .toLowerCase()
                      .replace(/[^a-z0-9äöüß]+/g, '_') +
                    '_' +
                    Date.now().toString(36)
                  await updateSettings({ measurementDefs: [...defs, { key, label: newLabel.trim() }] })
                  setNewLabel('')
                }}
              >
                +
              </Button>
            </div>
          </>
        )}
        <Button
          className="w-full"
          onClick={async () => {
            autosave.stop()
            // Entwurf → fertige Messung (Entwurf wird in derselben Transaktion gelöscht)
            await finishDraft(db, 'body', async () => {
              if (e.id) await db.bodyEntries.put(e)
              else await db.bodyEntries.add(e)
            })
            onClose()
          }}
        >
          Speichern
        </Button>
        {entry.id && (
          <Button
            variant="ghost"
            className="w-full text-red-600"
            onClick={async () => {
              if (!confirm('Messung löschen?')) return
              autosave.stop()
              await discardDraft(db, 'body')
              await db.bodyEntries.delete(entry.id!)
              onClose()
            }}
          >
            Löschen
          </Button>
        )}
      </div>
    </Modal>
  )
}

function ProgressPhotos() {
  const photos = useLiveQuery(() => db.photos.where('kind').equals('progress').sortBy('date'), []) ?? []
  const [pending, setPending] = useState<Blob[]>([])
  const [date, setDate] = useState(todayISO())
  const [viewing, setViewing] = useState<number | null>(null)
  const first = photos[0]
  const last = photos[photos.length - 1]
  const current = photos.find((p) => p.id === viewing)

  return (
    <Card title="Fortschrittsfotos">
      <p className="mb-3 text-xs text-slate-500">Bleiben nur lokal auf diesem Gerät (und im Backup).</p>
      {photos.length >= 2 && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          {[first, last].map((p, i) => (
            <figure key={p.id}>
              <BlobImage blob={p.blob} className="aspect-[3/4] w-full rounded-xl object-cover" />
              <figcaption className="mt-1 text-center text-xs text-slate-500">
                {i === 0 ? 'Start' : 'Aktuell'} · {formatDate(p.date)}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {photos.length > 0 && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((p) => (
            <button key={p.id} type="button" onClick={() => setViewing(p.id!)} className="shrink-0">
              <BlobImage blob={p.blob} className="h-20 w-16 rounded-lg object-cover" />
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <PhotoPicker files={pending} onChange={setPending} label="Foto hinzufügen" />
        {pending.length > 0 && (
          <div className="flex gap-2">
            <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <Button
              onClick={async () => {
                await db.photos.bulkAdd(pending.map((blob) => ({ blob, date, kind: 'progress' as const })))
                setPending([])
              }}
            >
              Speichern
            </Button>
          </div>
        )}
      </div>
      {current && (
        <Modal open title={formatDate(current.date)} onClose={() => setViewing(null)}>
          <BlobImage blob={current.blob} className="w-full rounded-xl" />
          <Button
            variant="danger"
            className="mt-3 w-full"
            onClick={async () => {
              if (!confirm('Foto löschen?')) return
              await db.photos.delete(current.id!)
              setViewing(null)
            }}
          >
            Foto löschen
          </Button>
        </Modal>
      )}
    </Card>
  )
}
