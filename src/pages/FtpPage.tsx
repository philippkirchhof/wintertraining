import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Alert, Button, Card, Field, Modal, NumberInput, PageHeader, Segmented, Select, TextInput } from '../components/ui'
import { TimeLineChart } from '../components/charts'
import { ZONES, wattsPerKg, zoneWatts } from '../logic/zones'
import { currentFtp, latestWeight } from '../logic/stats'
import { nextTestPhase } from '../logic/phases'
import { ftpFrom20Min, ftpFromRamp } from '../logic/workouts'
import { daysBetween, formatDate, todayISO } from '../lib/dates'
import type { FtpEntry, FtpTestType, TrainingApp } from '../types'

const TEST_LABEL: Record<FtpTestType, string> = { ramp: 'Ramp-Test', '20min': '20-min-Test', manual: 'Manuell' }
const APP_LABEL: Record<TrainingApp, string> = { zwift: 'Zwift', mywhoosh: 'MyWhoosh', other: 'andere' }

export default function FtpPage() {
  // alles in einer Abfrage: die Seite erscheint erst vollständig, statt Karten nachzuschieben (kein Springen beim Laden)
  const data = useLiveQuery(
    async () => ({
      entries: await db.ftpEntries.orderBy('date').toArray(),
      body: await db.bodyEntries.orderBy('date').toArray(),
      phases: await db.phases.orderBy('start').toArray(),
    }),
    [],
  )
  const today = todayISO()
  const [editing, setEditing] = useState<FtpEntry | null>(null)
  if (!data) return <PageHeader title="FTP & Zonen" back tone="hard" />
  const { entries, body, phases } = data
  const ftp = currentFtp(entries)
  const weight = latestWeight(body)?.weight
  const test = nextTestPhase(phases, today)

  return (
    <div className="space-y-4">
      <PageHeader
        title="FTP & Zonen"
        back
        tone="hard"
        action={
          <Button size="sm" onClick={() => setEditing({ date: today, ftp: ftp?.ftp ?? 200, testType: 'ramp', app: 'zwift' })}>
            + FTP
          </Button>
        }
      />

      {test && (
        <Alert tone={daysBetween(today, test.start) <= 7 ? 'warn' : 'info'}>
          Laut Phasenplan steht ein Test an: <strong>{test.name}</strong> ({formatDate(test.start)} – {formatDate(test.end)})
          {test.start > today ? `, in ${daysBetween(today, test.start)} Tagen.` : ', diese Woche.'}
        </Alert>
      )}

      <Card>
        <div className="flex items-end justify-between">
          <div>
            <div className="text-sm text-slate-500">Aktuelle FTP</div>
            <div className="text-4xl font-bold">{ftp?.ftp ?? '–'} W</div>
            {ftp && (
              <div className="text-sm text-slate-500">
                {TEST_LABEL[ftp.testType]} · {APP_LABEL[ftp.app]} · {formatDate(ftp.date)}
              </div>
            )}
          </div>
          {ftp && weight && (
            <div className="text-right">
              <div className="text-2xl font-bold">{wattsPerKg(ftp.ftp, weight).toFixed(2).replace('.', ',')}</div>
              <div className="text-sm text-slate-500">W/kg bei {weight.toLocaleString('de-DE')} kg</div>
            </div>
          )}
        </div>
      </Card>

      {ftp && (
        <Card title="Trainingszonen">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-1 font-medium">Zone</th>
                <th className="font-medium">% FTP</th>
                <th className="font-medium">Watt</th>
                <th className="text-right font-medium">W/kg</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {ZONES.map((z) => {
                const w = zoneWatts(z, ftp.ftp)
                return (
                  <tr key={z.short} className="border-t border-slate-200 dark:border-slate-800">
                    <td className="py-2">
                      <span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ background: z.color }} />
                      <strong>{z.short}</strong> <span className="text-slate-500">{z.name}</span>
                    </td>
                    <td>{z.low === 0 ? `< ${Math.round((z.high ?? 0) * 100)}` : `${Math.round(z.low * 100)}–${Math.round((z.high ?? 0) * 100)}`}</td>
                    <td>{z.low === 0 ? `< ${w.high}` : `${w.low}–${w.high}`}</td>
                    <td className="text-right">
                      {weight
                        ? (z.low === 0
                            ? `< ${wattsPerKg(w.high ?? 0, weight).toFixed(1)}`
                            : `${wattsPerKg(w.low, weight).toFixed(1)}–${wattsPerKg(w.high ?? 0, weight).toFixed(1)}`
                          ).replace(/\./g, ',')
                        : '–'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Calculator onUse={(value, type) => setEditing({ date: today, ftp: value, testType: type, app: 'zwift' })} />

      <Card title="FTP-Verlauf">
        <TimeLineChart data={entries.map((e) => ({ date: e.date, ftp: e.ftp }))} unit="W" series={[{ key: 'ftp', name: 'FTP' }]} />
        <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
          {[...entries].reverse().map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => setEditing(e)} className="flex min-h-12 w-full items-center justify-between py-2 text-left">
                <span>
                  <strong>{e.ftp} W</strong>{' '}
                  <span className="text-sm text-slate-500">
                    · {TEST_LABEL[e.testType]} · {APP_LABEL[e.app]}
                  </span>
                </span>
                <span className="text-sm text-slate-500">{formatDate(e.date)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      {editing && <FtpModal entry={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Calculator({ onUse }: { onUse: (ftp: number, type: FtpTestType) => void }) {
  const [mode, setMode] = useState<'ramp' | '20min'>('ramp')
  const [watts, setWatts] = useState<number>()
  const result = watts ? (mode === 'ramp' ? ftpFromRamp(watts) : ftpFrom20Min(watts)) : undefined
  return (
    <Card title="FTP berechnen">
      <div className="space-y-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'ramp', label: 'Ramp-Test' },
            { value: '20min', label: '20-min-Test' },
          ]}
        />
        <Field
          label={mode === 'ramp' ? 'Beste Minute' : 'Ø Watt über 20 min'}
          hint={mode === 'ramp' ? 'FTP = 75 % der besten Minute (Start 100 W, +20 W/min)' : 'FTP = 95 % der 20-min-Leistung'}
        >
          <NumberInput value={watts} onChange={setWatts} suffix="W" />
        </Field>
        {result && (
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold">{result} W</span>
            <Button onClick={() => onUse(result, mode)}>Als FTP übernehmen</Button>
          </div>
        )}
      </div>
    </Card>
  )
}

function FtpModal({ entry, onClose }: { entry: FtpEntry; onClose: () => void }) {
  const [e, setE] = useState(entry)
  return (
    <Modal open title={entry.id ? 'FTP bearbeiten' : 'FTP eintragen'} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Datum">
          <TextInput type="date" value={e.date} onChange={(x) => setE({ ...e, date: x.target.value })} />
        </Field>
        <Field label="FTP">
          <NumberInput value={e.ftp} suffix="W" onChange={(v) => setE({ ...e, ftp: v ?? 0 })} />
        </Field>
        <Field label="Testart">
          <Select
            value={e.testType}
            onChange={(v) => setE({ ...e, testType: v })}
            options={(Object.keys(TEST_LABEL) as FtpTestType[]).map((k) => ({ value: k, label: TEST_LABEL[k] }))}
          />
        </Field>
        <Field label="App">
          <Select
            value={e.app}
            onChange={(v) => setE({ ...e, app: v })}
            options={(Object.keys(APP_LABEL) as TrainingApp[]).map((k) => ({ value: k, label: APP_LABEL[k] }))}
          />
        </Field>
        <Field label="Notiz">
          <TextInput value={e.note ?? ''} onChange={(x) => setE({ ...e, note: x.target.value })} />
        </Field>
        <Button
          className="w-full"
          disabled={!e.ftp}
          onClick={async () => {
            await db.ftpEntries.put(e)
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
              if (!confirm('FTP-Eintrag löschen?')) return
              await db.ftpEntries.delete(entry.id!)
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
