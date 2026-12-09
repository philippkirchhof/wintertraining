import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatShort } from '../lib/dates'
import { EmptyState } from './ui'

export const CHART_COLORS = ['#17c27f', '#12a9b8', '#ff7a2f', '#f3d9ae', '#8d9a97']

const axis = { stroke: '#8d9a97', fontSize: 12, tickLine: false, axisLine: false }
const tooltipStyle = {
  contentStyle: { borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(17,22,20,0.96)', color: '#efebe3', fontSize: 13 },
  labelStyle: { color: '#aab3ad' },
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
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={(d: string) => (d?.length === 10 ? formatShort(d) : d)} {...axis} minTickGap={16} />
        <YAxis {...axis} domain={domain ?? ['auto', 'auto']} width={48} />
        <Tooltip
          // nur beim Antippen: beim Scrollen über ein Diagramm bleibt sonst eine Beschriftung stehen
          trigger="click"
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
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={xFormatter} {...axis} minTickGap={8} />
        <YAxis {...axis} width={48} />
        <Tooltip
          // nur beim Antippen: beim Scrollen über ein Diagramm bleibt sonst eine Beschriftung stehen
          trigger="click"
          {...tooltipStyle}
          cursor={{ fill: 'rgba(255,255,255,0.05)' }}
          labelFormatter={(v) => (xFormatter ? xFormatter(String(v)) : String(v))}
          formatter={(v) => [`${typeof v === 'number' ? v.toLocaleString('de-DE') : v}${unit ? ` ${unit}` : ''}`, name]}
        />
        <Bar dataKey={yKey} name={name} fill={color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  )
}
