import { useMemo, useState } from 'react'
import { useFtpEntries, usePlan } from '../hooks/data'
import { Badge, Card, EmptyState, PageHeader, Segmented, Select, cx } from '../components/ui'
import { SimpleBarChart, TimeLineChart } from '../components/charts'
import { trainingMix, weeklyBikeHours, zone2Trend } from '../logic/stats'
import { Donut, SLOT_HEX } from '../components/rings'
import { Icon } from '../components/icons'
import { ALL_MUSCLES, MUSCLE_LABELS, exerciseHistory, fmtKg, muscleFrequency, personalRecords } from '../logic/gym'
import { sortEvents } from '../logic/rotation'
import { formatDate, formatShort, todayISO } from '../lib/dates'

export default function ProgressPage() {
  const [tab, setTab] = useState<'rad' | 'gym' | 'bilanz'>('rad')
  return (
    <div className="space-y-4">
      <PageHeader title="Fortschritt" />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'rad', label: 'Rad' },
          { value: 'gym', label: 'Gym' },
          { value: 'bilanz', label: 'Bilanz' },
        ]}
      />
      {tab === 'rad' && <BikeProgress />}
      {tab === 'gym' && <GymProgress />}
      {tab === 'bilanz' && <Balance />}
    </div>
  )
}

function BikeProgress() {
  const plan = usePlan()
  const ftp = useFtpEntries()
  if (!plan) return null
  const z2 = zone2Trend(plan.sessions)
  const weeks = weeklyBikeHours(plan.sessions, todayISO(), 12)
  return (
    <>
      <Card title="FTP-Verlauf">
        <TimeLineChart data={ftp.map((e) => ({ date: e.date, ftp: e.ftp }))} unit="W" series={[{ key: 'ftp', name: 'FTP' }]} />
      </Card>
      <Card title="Ø Watt in Zone-2-Fahrten">
        <TimeLineChart
          data={z2}
          unit="W"
          series={[{ key: 'avgPower', name: 'Ø Watt' }]}
          empty="Trag Zone-2-Fahrten mit Ø Watt ein, dann erscheint hier der Verlauf."
        />
      </Card>
      <Card title="Rad-Stunden pro Woche">
        <SimpleBarChart data={weeks} xKey="week" yKey="hours" name="Stunden" unit="h" xFormatter={(w) => formatShort(w)} />
      </Card>
      <Card title="Effizienz: Watt pro Puls (Zone 2)">
        <p className="mb-2 text-xs text-slate-500">Steigt der Wert bei gleicher Belastung, wird deine Grundlage besser.</p>
        <TimeLineChart
          data={z2.filter((x) => x.efficiency)}
          series={[{ key: 'efficiency', name: 'W/bpm', color: '#22c55e' }]}
          empty="Für die Effizienz braucht es Zone-2-Fahrten mit Ø Watt und Ø Puls."
        />
      </Card>
    </>
  )
}

function GymProgress() {
  const plan = usePlan()
  const sessions = plan?.sessions ?? []
  const names = useMemo(() => {
    const set = new Set<string>()
    sortEvents(sessions.filter((s) => s.kind === 'gym')).forEach((s) => s.gym?.exercises.forEach((e) => set.add(e.name)))
    return [...set].sort((a, b) => a.localeCompare(b, 'de'))
  }, [sessions])
  const [selected, setSelected] = useState<string>('')
  const name = selected || names[0]
  const history = name ? exerciseHistory(sessions, name) : []
  const prs = personalRecords(sessions)

  if (!names.length) return <EmptyState>Noch keine Gym-Einheiten mit Gewichten eingetragen.</EmptyState>
  return (
    <>
      <Select value={name} onChange={setSelected} options={names.map((n) => ({ value: n, label: n }))} />
      <Card title="Geschätztes 1RM (Epley)">
        <TimeLineChart data={history} unit="kg" series={[{ key: 'e1rm', name: 'e1RM' }]} />
      </Card>
      <Card title="Trainingsvolumen (Sätze × Wdh × kg)">
        <SimpleBarChart data={history} xKey="date" yKey="volume" name="Volumen" unit="kg" color="#a855f7" xFormatter={formatShort} />
      </Card>
      <Card title="Persönliche Bestleistungen">
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {prs.map((p) => (
            <li key={p.name} className="flex min-h-12 items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2">
                <Icon name="trophy" size={20} className="text-lift-ink" />
                <span>
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-xs text-slate-500">{formatDate(p.date)}</span>
                </span>
              </span>
              <span className="flex items-center gap-2">
                {p.isNew && <Badge color="green">Neu!</Badge>}
                <strong className="tabular-nums">{fmtKg(p.e1rm)} kg</strong>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}

function Balance() {
  const plan = usePlan()
  if (!plan) return null
  // Aktueller Durchlauf = die letzten 3 Gym-Einheiten (jeder Durchlauf hat Gym 1, 2 und 3)
  const gyms = sortEvents(plan.sessions.filter((s) => s.kind === 'gym')).slice(-3)
  const freq = muscleFrequency(gyms)
  const mix = trainingMix(plan.sessions, todayISO())
  const parts = [
    { label: 'Rad locker', value: mix.easy, color: SLOT_HEX.easy },
    { label: 'Rad hart', value: mix.hard, color: SLOT_HEX.hard },
    { label: 'Gym', value: mix.gym, color: SLOT_HEX.gym },
    { label: 'Pausetage', value: mix.rest, color: '#8596a9' },
  ]
  const units = mix.easy + mix.hard + mix.gym
  return (
    <>
      <Card title="Trainingsmix, letzte 4 Wochen">
        <div className="flex items-center gap-5">
          <Donut parts={parts} size={148}>
            <span className="font-display text-4xl leading-none">{units}</span>
            <span className="text-xs text-slate-500">Einheiten</span>
          </Donut>
          <ul className="flex-1 space-y-2">
            {parts.map((p) => (
              <li key={p.label} className="flex items-center gap-2 text-sm">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: p.color }} />
                <span className="flex-1">{p.label}</span>
                <span className="font-display text-lg">{p.value}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-3 text-xs text-slate-500">Eine Rotation hat 3 Gym-Einheiten, 2 lockere und 1 harte Radeinheit.</p>
      </Card>
      <Card title="Muskelgruppen im letzten Durchlauf">
        <p className="mb-3 text-xs text-slate-500">Basis: die letzten {gyms.length} Gym-Einheiten. Ziel: jede Gruppe 2× pro Durchlauf, Core 3×.</p>
        {gyms.length === 0 ? (
          <EmptyState>Noch keine Gym-Einheiten.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {ALL_MUSCLES.map((m) => {
              const goal = m === 'core' ? 3 : 2
              const n = freq[m]
              const pct = Math.min(100, (n / goal) * 100)
              return (
                <li key={m}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{MUSCLE_LABELS[m]}</span>
                    <span className={cx('font-semibold tabular-nums', n >= goal ? 'text-emerald-600' : 'text-slate-500')}>
                      {n}/{goal}
                      {n >= goal ? ' ✓' : ''}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className={cx('h-full rounded-full', n >= goal ? 'bg-emerald-500' : 'bg-accent-500')} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </>
  )
}
