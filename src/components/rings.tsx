import type { ReactNode } from 'react'
import type { SlotKey } from '../types'
import { ROTATION_SLOTS } from '../logic/rotation'

/** Farben je Einheitstyp – überall gleich: Gym violett, locker Gletscherblau, hart Glut-Orange */
export const SLOT_HEX = { gym: '#8a78f0', easy: '#22a4d4', hard: '#ff6a33' } as const
export const slotHex = (k: SlotKey) => SLOT_HEX[ROTATION_SLOTS[k].intensity]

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

/** Fortschrittsring (0–1) mit Inhalt in der Mitte */
export function Ring({
  value,
  size = 96,
  stroke = 10,
  color = '#22a4d4',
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
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200 dark:stroke-slate-800" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          className="ring-anim"
        />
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
  stroke = 10,
  color = '#22a4d4',
  children,
  label,
}: {
  total: number
  filled: number
  /** Segment, das gerade dran ist (wird betont) */
  highlight?: number
  size?: number
  stroke?: number
  color?: string
  children?: ReactNode
  label?: string
}) {
  const cx = size / 2
  const r = (size - stroke) / 2
  const gap = total > 1 ? 9 : 0
  const step = 360 / total
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {Array.from({ length: total }, (_, i) => {
          const a0 = i * step + gap / 2
          const a1 = (i + 1) * step - gap / 2
          const on = i < filled
          return (
            <path
              key={i}
              d={arcPath(cx, cx, r, a0, a1)}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap="round"
              stroke={on || i === highlight ? color : undefined}
              strokeOpacity={on ? 1 : i === highlight ? 0.4 : 1}
              className={on || i === highlight ? undefined : 'stroke-slate-200 dark:stroke-slate-800'}
            />
          )
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

/**
 * Die 6er-Rotation als Zifferblatt: jedes Segment eine Einheit in Rotationsreihenfolge,
 * Farbe nach Typ. Die nächste Einheit ist voll und breiter, die übernächste angedeutet.
 */
export function RotationDial({ order, next, size = 220, children }: { order: SlotKey[]; next: SlotKey[]; size?: number; children?: ReactNode }) {
  const cx = size / 2
  const stroke = 16
  const r = (size - stroke - 18) / 2
  const step = 360 / order.length
  const gap = 7
  const nextIdx = order.indexOf(next[0])
  // Zifferblatt so drehen, dass die nächste Einheit oben steht
  const rotation = -(nextIdx * step + step / 2)
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <g style={{ transform: `rotate(${rotation}deg)`, transformOrigin: 'center', transition: 'transform 900ms cubic-bezier(0.22,1,0.36,1)' }}>
          {order.map((k, i) => {
            const isNext = k === next[0]
            const isAfter = k === next[1]
            const a0 = i * step + gap / 2
            const a1 = (i + 1) * step - gap / 2
            return (
              <path
                key={k}
                d={arcPath(cx, cx, isNext ? r + 4 : r, a0, a1)}
                fill="none"
                stroke={slotHex(k)}
                strokeWidth={isNext ? stroke + 8 : stroke}
                strokeLinecap="butt"
                strokeOpacity={isNext ? 1 : isAfter ? 0.55 : 0.2}
              />
            )
          })}
        </g>
        {/* Markierung oben: hier steht die nächste Einheit */}
        <path d={`M ${cx - 6} 2 L ${cx + 6} 2 L ${cx} 10 Z`} className="fill-slate-900 dark:fill-white" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-10 text-center">{children}</div>
    </div>
  )
}

/** Kreisdiagramm (Donut) für Anteile, z. B. Trainingsverteilung */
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
          <circle cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200 dark:stroke-slate-800" />
        ) : (
          parts.map((p) => {
            if (p.value <= 0) return null
            const sweep = (p.value / total) * 360
            const a0 = angle + gap / 2
            const a1 = angle + Math.max(sweep - gap / 2, gap / 2 + 0.01)
            angle += sweep
            return sweep >= 359.9 ? (
              <circle key={p.label} cx={cx} cy={cx} r={r} fill="none" stroke={p.color} strokeWidth={stroke} />
            ) : (
              <path key={p.label} d={arcPath(cx, cx, r, a0, a1)} fill="none" stroke={p.color} strokeWidth={stroke} />
            )
          })
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}
