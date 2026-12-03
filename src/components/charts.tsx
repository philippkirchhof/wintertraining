import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatShort } from '../lib/dates'
import { EmptyState } from './ui'

export const CHART_COLORS = ['#0e8de9', '#f97316', '#a855f7', '#22c55e', '#ef4444']

const axis = { stroke: '#94a3b8', fontSize: 12, tickLine: false, axisLine: false }
const tooltipStyle = {
  contentStyle: { borderRadius: 12, border: '1px solid #cbd5e1', background: 'rgba(255,255,255,0.97)', color: '#0f172a', fontSize: 13 },
  labelStyle: { color: '#475569' },
}

export interface SeriesDef {
  key: string
  name: string
  color?: string
  dashed?: boolean
  dot?: boolean
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

function ChartFrame({ data, minPoints = 1, empty, children }: { data: Row[]; minPoints?: number; empty?: ReactNode; children: ReactNode }) {
  if (data.length < minPoints) return <EmptyState>{empty ?? 'Noch zu wenige Daten für ein Diagramm.'}</EmptyState>
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        {children as React.ReactElement}
      </ResponsiveContainer>
    </div>
  )
}

export function TimeLineChart({
  data,
  series,
  unit,
  xKey = 'date',
  empty,
  domain,
}: {
  data: Row[]
  series: SeriesDef[]
  unit?: string
  xKey?: string
  empty?: ReactNode
  domain?: [number | 'auto' | 'dataMin' | 'dataMax', number | 'auto' | 'dataMin' | 'dataMax']
}) {
  return (
    <ChartFrame data={data} empty={empty}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={(d: string) => (d?.length === 10 ? formatShort(d) : d)} {...axis} minTickGap={16} />
        <YAxis {...axis} domain={domain ?? ['auto', 'auto']} width={48} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(d) => (typeof d === 'string' && d.length === 10 ? formatShort(d) : String(d))}
          formatter={(v) => [`${typeof v === 'number' ? v.toLocaleString('de-DE') : v}${unit ? ` ${unit}` : ''}`]}
        />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s, i) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
            strokeWidth={2.5}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            dot={s.dot === false ? false : { r: 3 }}
            connectNulls
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartFrame>
  )
}

export function SimpleBarChart({
  data,
  xKey,
  yKey,
  name,
  unit,
  color = CHART_COLORS[0],
  xFormatter,
}: {
  data: Row[]
  xKey: string
  yKey: string
  name: string
  unit?: string
  color?: string
  xFormatter?: (v: string) => string
}) {
  return (
    <ChartFrame data={data}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={xFormatter} {...axis} minTickGap={8} />
        <YAxis {...axis} width={48} />
        <Tooltip
          {...tooltipStyle}
          cursor={{ fill: '#94a3b822' }}
          labelFormatter={(v) => (xFormatter ? xFormatter(String(v)) : String(v))}
          formatter={(v) => [`${typeof v === 'number' ? v.toLocaleString('de-DE') : v}${unit ? ` ${unit}` : ''}`, name]}
        />
        <Bar dataKey={yKey} name={name} fill={color} radius={[6, 6, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  )
}
