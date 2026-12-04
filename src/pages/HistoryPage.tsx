import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSessions, usePhases } from '../hooks/data'
import { Badge, Card, EmptyState, PageHeader, Segmented, cx } from '../components/ui'
import { contextLabel, sessionDot, sessionSubtitle, sessionTitle } from '../components/sessionText'
import { sortEvents } from '../logic/rotation'
import { PHASE_COLORS, phaseForDate } from '../logic/phases'
import { formatDate, monthName, toISODate, todayISO } from '../lib/dates'
import type { Session } from '../types'

type Filter = 'all' | 'bike' | 'gym' | 'rest'

export default function HistoryPage() {
  const sessions = useSessions()
  const actions = useLiveQuery(() => db.rotationActions.toArray(), []) ?? []
  const [filter, setFilter] = useState<Filter>('all')
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const filtered = useMemo(() => sortEvents(sessions.filter((s) => filter === 'all' || s.kind === filter)).reverse(), [sessions, filter])

  return (
    <div className="space-y-4">
      <PageHeader title="Verlauf" />
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Alle' },
          { value: 'bike', label: 'Rad' },
          { value: 'gym', label: 'Gym' },
          { value: 'rest', label: 'Pausetag' },
        ]}
      />
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: 'Liste' },
          { value: 'calendar', label: 'Kalender' },
        ]}
      />
      {view === 'calendar' ? <CalendarView sessions={filtered} /> : <SessionList sessions={filtered} />}
      {view === 'list' && actions.length > 0 && filter === 'all' && (
        <p className="text-center text-xs text-slate-500">
          {actions.filter((a) => a.type === 'skip').length}× übersprungen · {actions.filter((a) => a.type === 'swap').length}× getauscht
        </p>
      )}
    </div>
  )
}

export function SessionList({ sessions }: { sessions: Session[] }) {
  if (!sessions.length) return <EmptyState>Noch keine Einträge. Trag deine erste Einheit auf „Heute" ein.</EmptyState>
  let lastMonth = ''
  return (
    <div className="space-y-2">
      {sessions.map((s) => {
        const month = s.date.slice(0, 7)
        const header = month !== lastMonth
        lastMonth = month
        const ctx = contextLabel(s)
        return (
          <div key={s.id}>
            {header && (
              <h3 className="mt-4 mb-2 text-sm font-semibold text-slate-500">
                {monthName(Number(month.slice(5)) - 1)} {month.slice(0, 4)}
              </h3>
            )}
            <Link
              to={`/verlauf/${s.id}`}
              className="flex items-center gap-3 rounded-[1.1rem] bg-surface p-3 shadow-card active:bg-slate-50 dark:ring-1 dark:ring-hairline dark:active:bg-slate-800"
            >
              <span className={cx('h-3 w-3 shrink-0 rounded-full', sessionDot(s))} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold">{sessionTitle(s)}</span>
                  {ctx && <Badge>{ctx}</Badge>}
                  {s.sweetSpot && !s.sweetSpot.completed && <Badge color="yellow">wiederholen</Badge>}
                </div>
                <div className="truncate text-sm text-slate-500">{sessionSubtitle(s)}</div>
              </div>
              <div className="text-right text-sm text-slate-500">{formatDate(s.date, { weekday: true, year: false })}</div>
            </Link>
          </div>
        )
      })}
    </div>
  )
}

function CalendarView({ sessions }: { sessions: Session[] }) {
  const phases = usePhases()
  const today = todayISO()
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const [selected, setSelected] = useState<string | null>(null)

  const first = new Date(cursor.y, cursor.m, 1)
  const offset = (first.getDay() + 6) % 7
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate()
  const cells: (string | null)[] = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => toISODate(new Date(cursor.y, cursor.m, i + 1))),
  ]
  const byDate = new Map<string, Session[]>()
  for (const s of sessions) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s])

  const move = (d: number) => {
    const m = cursor.m + d
    setCursor({ y: cursor.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 })
    setSelected(null)
  }

  const selectedSessions = selected ? (byDate.get(selected) ?? []) : []

  return (
    <>
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => move(-1)}
            className="h-12 w-12 rounded-xl text-2xl active:bg-slate-200 dark:active:bg-slate-800"
            aria-label="Vorheriger Monat"
          >
            ‹
          </button>
          <h2 className="text-lg font-bold">
            {monthName(cursor.m)} {cursor.y}
          </h2>
          <button
            type="button"
            onClick={() => move(1)}
            className="h-12 w-12 rounded-xl text-2xl active:bg-slate-200 dark:active:bg-slate-800"
            aria-label="Nächster Monat"
          >
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500">
          {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((date, i) => {
            if (!date) return <div key={i} />
            const list = byDate.get(date) ?? []
            const phase = phaseForDate(phases, date)
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date === selected ? null : date)}
                className={cx(
                  'relative flex aspect-square flex-col items-center justify-start overflow-hidden rounded-lg pt-1 text-sm tabular',
                  date === selected ? 'bg-accent-100 dark:bg-accent-700/40' : 'bg-slate-100/70 dark:bg-white/[0.04]',
                  date === today && 'font-bold text-accent-600 ring-2 ring-accent-500',
                )}
              >
                {/* Phase als Tönung des ganzen Tages, nicht als Randstreifen */}
                {phase && <span aria-hidden className="absolute inset-0" style={{ background: PHASE_COLORS[phase.kind] + '1f' }} />}
                <span className="relative">{Number(date.slice(8))}</span>
                <span className="relative mt-1 flex flex-wrap justify-center gap-0.5">
                  {list.map((s) => (
                    <span key={s.id} className={cx('h-2 w-2 rounded-full', sessionDot(s))} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
          <Legend c="bg-lift" l="Lift (Gym)" />
          <Legend c="bg-run-blue" l="Blau" />
          <Legend c="bg-run-red" l="Rot" />
          <Legend c="bg-run-black" l="Schwarz" />
          <Legend c="bg-slate-400" l="Pausetag" />
          <span>Tönung = Phase</span>
        </div>
      </Card>
      {selected && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-500">
            {formatDate(selected, { weekday: true })}
            {phaseForDate(phases, selected) ? ` · ${phaseForDate(phases, selected)!.name}` : ''}
          </h3>
          {selectedSessions.length ? <SessionList sessions={selectedSessions} /> : <EmptyState>Kein Eintrag an diesem Tag.</EmptyState>}
        </div>
      )}
    </>
  )
}

const Legend = ({ c, l }: { c: string; l: string }) => (
  <span className="flex items-center gap-1">
    <span className={cx('h-2 w-2 rounded-full', c)} />
    {l}
  </span>
)
