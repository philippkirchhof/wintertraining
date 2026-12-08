import type { ReactNode } from 'react'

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
  color = 'var(--effort)',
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
  color = 'var(--effort)',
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
