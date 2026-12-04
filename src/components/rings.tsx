import type { ReactNode } from 'react'
import type { SlotKey } from '../types'
import { ROTATION_SLOTS } from '../logic/rotation'

/**
 * Pistenplan-Farben: Gym ist ein Lift (Liftkarten-Gelb), Radeinheiten sind Pisten nach Schwierigkeit.
 * Als CSS-Variablen, damit Hell/Dunkel automatisch wechselt (in SVG immer über style setzen).
 */
export const PISTE: Record<SlotKey, { color: string; label: string; kind: 'lift' | 'run' }> = {
  gym1: { color: 'var(--lift)', label: 'Lift', kind: 'lift' },
  gym2: { color: 'var(--lift)', label: 'Lift', kind: 'lift' },
  gym3: { color: 'var(--lift)', label: 'Lift', kind: 'lift' },
  z2base: { color: 'var(--run-blue)', label: 'Blaue Piste', kind: 'run' },
  z2long: { color: 'var(--run-red)', label: 'Rote Piste', kind: 'run' },
  sweetspot: { color: 'var(--run-black)', label: 'Schwarze Piste', kind: 'run' },
}

export const slotHex = (k: SlotKey) => PISTE[k].color

export const SLOT_HEX = { gym: 'var(--lift)', easy: 'var(--run-blue)', long: 'var(--run-red)', hard: 'var(--run-black)' } as const

/** Pistenmarkierung: farbiges Schild mit Namen, wie an der Piste */
export function PisteChip({ slot, className = '' }: { slot: SlotKey; className?: string }) {
  const p = PISTE[slot]
  const s = ROTATION_SLOTS[slot]
  const detail = s.kind === 'gym' ? (s.legs ? 'mit Beinen' : 'ohne Beine') : s.intensity === 'hard' ? 'hart' : 'locker'
  return (
    <span className={`inline-flex items-center gap-2 text-sm font-semibold ${className}`}>
      <span className="h-3.5 w-3.5 rounded-[4px]" style={{ background: p.color }} aria-hidden />
      {p.label}
      <span className="font-medium text-ink-soft">{detail}</span>
    </span>
  )
}

const polar = (cx: number, cy: number, r: number, deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
}

/** SVG-Bogen von a0 bis a1 (Grad, 0 = oben, im Uhrzeigersinn) */
function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const [x0, y0] = polar(cx, cy, r, a0)
  const [x1, y1] = polar(cx, cy, r, a1)
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`
}

const track = 'stroke-slate-200 dark:stroke-white/10'

/** Fortschrittsring (0–1) mit Inhalt in der Mitte */
export function Ring({
  value,
  size = 96,
  stroke = 9,
  color = 'var(--run-blue)',
  children,
  label,
}: {
  value: number
  size?: number
  stroke?: number
  color?: string
  children?: ReactNode
  label?: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={track} />
        {v > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - v)}
            className="ring-anim"
            style={{ stroke: color }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

/** Ring aus gleich großen Segmenten, z. B. 8 Sweet-Spot-Stufen oder 5 Einheiten pro Woche */
export function SegmentRing({
  total,
  filled,
  highlight,
  size = 96,
  stroke = 9,
  color = 'var(--run-blue)',
  children,
  label,
}: {
  total: number
  filled: number
  highlight?: number
  size?: number
  stroke?: number
  color?: string
  children?: ReactNode
  label?: string
}) {
  const cx = size / 2
  const r = (size - stroke) / 2
  const gap = total > 1 ? 10 : 0
  const step = 360 / total
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {Array.from({ length: total }, (_, i) => {
          const on = i < filled
          const next = i === highlight
          return (
            <path
              key={i}
              d={arcPath(cx, cx, r, i * step + gap / 2, (i + 1) * step - gap / 2)}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap="round"
              className={on || next ? undefined : track}
              style={on || next ? { stroke: color, strokeOpacity: on ? 1 : 0.35 } : undefined}
            />
          )
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

/**
 * Signatur der App: die Rotation als Pistenplan. Gym-Einheiten sind Lifte (gerade, mit Stützen),
 * Radeinheiten sind Abfahrten (geschwungen, in Pistenfarbe). Der Punkt markiert „Sie sind hier".
 */
export function PistePlan({ order, next, height = 132 }: { order: SlotKey[]; next: SlotKey; height?: number }) {
  const W = 340
  const padX = 14
  const top = 30
  const bottom = height - 30
  const seg = (W - padX * 2) / order.length
  // Höhenprofil: Lifte steigen, Abfahrten fallen. Auf die verfügbare Höhe normalisieren.
  const alt: number[] = [0]
  order.forEach((k) => alt.push(alt[alt.length - 1] + (PISTE[k].kind === 'lift' ? 1 : -1)))
  const min = Math.min(...alt)
  const max = Math.max(...alt)
  const y = (a: number) => (max === min ? (top + bottom) / 2 : bottom - ((a - min) / (max - min)) * (bottom - top))
  const x = (i: number) => padX + i * seg
  const nextIdx = order.indexOf(next)

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" role="img" aria-label={`Pistenplan der Rotation, als Nächstes ${ROTATION_SLOTS[next].name}`}>
      {/* Bergsilhouette als stille Fläche unter dem Plan */}
      <path
        d={`M ${x(0)} ${bottom + 12} ${order.map((_, i) => `L ${x(i)} ${y(alt[i])}`).join(' ')} L ${x(order.length)} ${y(alt[order.length])} L ${x(order.length)} ${bottom + 12} Z`}
        className="fill-slate-100 dark:fill-white/[0.04]"
      />
      {order.map((k, i) => {
        const x0 = x(i)
        const x1 = x(i + 1)
        const y0 = y(alt[i])
        const y1 = y(alt[i + 1])
        const isNext = i === nextIdx
        const done = i < nextIdx
        const p = PISTE[k]
        const opacity = done ? 0.28 : 1
        if (p.kind === 'lift') {
          // Lift: gerade Seillinie mit Stützen
          const pylons = [0.33, 0.66].map((t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t])
          return (
            <g key={k} style={{ opacity }}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} strokeWidth={isNext ? 4 : 2.5} style={{ stroke: p.color }} strokeLinecap="round" />
              {pylons.map(([px, py], j) => (
                <line key={j} x1={px} y1={py} x2={px} y2={py + 9} strokeWidth={2} className="stroke-slate-400 dark:stroke-slate-500" />
              ))}
            </g>
          )
        }
        // Abfahrt: geschwungene Linie in Pistenfarbe
        const mx = (x0 + x1) / 2
        return (
          <path
            key={k}
            d={`M ${x0} ${y0} Q ${x0 + seg * 0.15} ${(y0 + y1) / 2 - 6} ${mx} ${(y0 + y1) / 2} T ${x1} ${y1}`}
            fill="none"
            strokeWidth={isNext ? 6 : 4}
            strokeLinecap="round"
            style={{ stroke: p.color, opacity }}
          />
        )
      })}
      {/* Stationen */}
      {alt.map((a, i) => (
        <circle key={i} cx={x(i)} cy={y(a)} r={2.6} className="fill-surface stroke-slate-400 dark:stroke-slate-500" strokeWidth={1.5} />
      ))}
      {/* Sie sind hier */}
      {nextIdx >= 0 && (
        <g>
          <circle cx={x(nextIdx)} cy={y(alt[nextIdx])} r={9} style={{ fill: 'var(--run-blue)', opacity: 0.18 }} className="pulse-dot" />
          <circle cx={x(nextIdx)} cy={y(alt[nextIdx])} r={5.5} className="fill-surface" strokeWidth={3} style={{ stroke: 'var(--ink)' }} />
          <rect
            x={Math.min(Math.max(x(nextIdx), 34), W - 34) - 33}
            y={y(alt[nextIdx]) - 27}
            width={66}
            height={17}
            rx={8.5}
            className="fill-surface"
            style={{ stroke: 'var(--hairline)' }}
          />
          <text
            x={Math.min(Math.max(x(nextIdx), 34), W - 34)}
            y={y(alt[nextIdx]) - 15}
            textAnchor="middle"
            className="fill-ink text-[11px] font-semibold"
            style={{ fontFamily: 'var(--font-sans)' }}
          >
            Sie sind hier
          </text>
        </g>
      )}
      {/* Kurznamen unter jedem Abschnitt */}
      {order.map((k, i) => (
        <text
          key={k}
          x={(x(i) + x(i + 1)) / 2}
          y={height - 6}
          textAnchor="middle"
          className={i === nextIdx ? 'fill-ink text-[11px] font-bold' : 'fill-slate-400 text-[11px] font-medium dark:fill-slate-500'}
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {ROTATION_SLOTS[k].shortName}
        </text>
      ))}
    </svg>
  )
}

/** Kreisdiagramm (Donut) für Anteile, z. B. Trainingsmix */
export function Donut({
  parts,
  size = 150,
  stroke = 22,
  children,
}: {
  parts: { value: number; color: string; label: string }[]
  size?: number
  stroke?: number
  children?: ReactNode
}) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  const cx = size / 2
  const r = (size - stroke) / 2
  let angle = 0
  const gap = parts.filter((p) => p.value > 0).length > 1 ? 3 : 0
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / (total || 1)) * 100)} %`).join(', ')}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {total === 0 ? (
          <circle cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke} className={track} />
        ) : (
          parts.map((p) => {
            if (p.value <= 0) return null
            const sweep = (p.value / total) * 360
            const a0 = angle + gap / 2
            const a1 = angle + Math.max(sweep - gap / 2, gap / 2 + 0.01)
            angle += sweep
            return sweep >= 359.9 ? (
              <circle key={p.label} cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke} style={{ stroke: p.color }} />
            ) : (
              <path key={p.label} d={arcPath(cx, cx, r, a0, a1)} fill="none" strokeWidth={stroke} style={{ stroke: p.color }} />
            )
          })
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}
