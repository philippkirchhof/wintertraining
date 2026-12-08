import { useMemo, type ReactElement } from 'react'
import type { Tone } from './ui'

/**
 * Hintergrund-Grafik hinter dem Kopfbereich. Vier Varianten zum Vergleich:
 * Fetzen (gerissene Splitter), Polymorph (geometrische Figur aus Kreis-/Viertelformen),
 * Raster (Sprühpunkte wie ein Sprinkler) und Höhenlinien.
 * Farben kommen aus --l1/--l2/--l3 der jeweiligen Einheit.
 */
export type BackdropVariant = 'fetzen' | 'poly' | 'raster' | 'linien'
export const BACKDROPS: BackdropVariant[] = ['fetzen', 'poly', 'raster', 'linien']

export function currentBackdrop(): BackdropVariant {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem('wt-bg') : null
  return BACKDROPS.includes(v as BackdropVariant) ? (v as BackdropVariant) : 'fetzen'
}

const W = 400
const H = 820
const SEEDS: Record<Tone, number> = { gym: 11, easy: 23, long: 37, hard: 41, calm: 53 }

function rng(seed: number) {
  let a = seed * 9973
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const C = ['var(--l1)', 'var(--l2)', 'var(--l3)']
const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`

function fetzen(r: () => number) {
  const out: ReactElement[] = []
  for (let i = 0; i < 12; i++) {
    const cx = 170 + r() * 260
    const cy = -40 + r() * 380
    const size = 22 + r() * 78
    const n = 5 + Math.floor(r() * 4)
    const rot = r() * Math.PI * 2
    const pts: string[] = []
    for (let k = 0; k < n; k++) {
      const a = rot + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.5
      const rad = size * (0.55 + r() * 0.6)
      pts.push(pt(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.7))
      // gerissene Kante: kleine Zacken zwischen den Ecken
      const a2 = a + (Math.PI / n) * (0.6 + r() * 0.8)
      const rad2 = rad * (0.82 + r() * 0.2)
      pts.push(pt(cx + Math.cos(a2) * rad2, cy + Math.sin(a2) * rad2 * 0.7))
    }
    const c = C[i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0]
    out.push(<polygon key={i} points={pts.join(' ')} style={{ fill: c, opacity: 0.35 + r() * 0.55 }} />)
  }
  return out
}

function poly(r: () => number) {
  const out: ReactElement[] = []
  const cell = 76
  const ox = 400 - cell * 4.2
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      const x = ox + col * cell - (row % 2) * cell * 0.5
      const y = -20 + row * cell
      const d = Math.hypot(col - 2.6, row - 2)
      if (d > 2.9 || r() < 0.22) continue
      const c = C[Math.floor(r() * 3)]
      const op = 0.5 + r() * 0.45
      const t = Math.floor(r() * 5)
      const q = Math.floor(r() * 4)
      const key = `${row}-${col}`
      if (t === 0) out.push(<circle key={key} cx={x + cell / 2} cy={y + cell / 2} r={cell / 2} style={{ fill: c, opacity: op }} />)
      else if (t === 1) {
        // Viertelkreis aus einer Ecke
        const [ax, ay] = [
          [x, y],
          [x + cell, y],
          [x + cell, y + cell],
          [x, y + cell],
        ][q]
        const sx = q === 0 || q === 3 ? 1 : -1
        const sy = q < 2 ? 1 : -1
        out.push(
          <path
            key={key}
            d={`M${ax},${ay} L${ax + sx * cell},${ay} A${cell},${cell} 0 0 ${sx * sy > 0 ? 1 : 0} ${ax},${ay + sy * cell} Z`}
            style={{ fill: c, opacity: op }}
          />,
        )
      } else if (t === 2) {
        // Halbkreis
        const horiz = q % 2 === 0
        const d0 = horiz
          ? `M${x},${y + cell / 2} A${cell / 2},${cell / 2} 0 0 ${q === 0 ? 1 : 0} ${x + cell},${y + cell / 2} Z`
          : `M${x + cell / 2},${y} A${cell / 2},${cell / 2} 0 0 ${q === 1 ? 1 : 0} ${x + cell / 2},${y + cell} Z`
        out.push(<path key={key} d={d0} style={{ fill: c, opacity: op }} />)
      } else if (t === 3) out.push(<rect key={key} x={x + 4} y={y + 4} width={cell - 8} height={cell - 8} style={{ fill: c, opacity: op * 0.8 }} />)
      else out.push(<circle key={key} cx={x + cell / 2} cy={y + cell / 2} r={cell / 2 - 10} style={{ fill: 'none', stroke: c, strokeWidth: 9, opacity: op }} />)
    }
  }
  return out
}

function raster(r: () => number) {
  const out: ReactElement[] = []
  const step = 12
  const origins = [
    { x: 380, y: 40, s: 260 },
    { x: 40, y: 470, s: 70 },
  ]
  for (let y = step / 2; y < 620; y += step) {
    for (let x = step / 2; x < W; x += step) {
      let v = 0
      for (const o of origins) v = Math.max(v, Math.exp(-Math.hypot(x - o.x, (y - o.y) * 0.9) / o.s))
      v = v * (0.7 + r() * 0.5)
      const rad = v * 6
      if (rad < 0.7) continue
      const c = r() < 0.12 ? C[2] : r() < 0.2 ? C[1] : C[0]
      out.push(<circle key={`${x}-${y}`} cx={x} cy={y} r={Math.min(rad, 5.6)} style={{ fill: c, opacity: 0.35 + v * 0.6 }} />)
    }
  }
  return out
}

function linien(r: () => number) {
  const out: ReactElement[] = []
  const peaks = [
    { x: 300, y: 170, n: 22, ph: r() * 6 },
    { x: 60, y: 540, n: 12, ph: r() * 6 },
  ]
  peaks.forEach((p, pi) => {
    for (let k = 0; k < p.n; k++) {
      const base = 12 + k * 14
      let d = ''
      for (let s = 0; s <= 72; s++) {
        const a = (s / 72) * Math.PI * 2
        const rr = base * (1 + 0.16 * Math.sin(3 * a + p.ph + k * 0.25) + 0.07 * Math.sin(5 * a - p.ph * 1.7 + k * 0.4))
        d += `${s ? 'L' : 'M'}${pt(p.x + Math.cos(a) * rr * 1.1, p.y + Math.sin(a) * rr * 0.85)}`
      }
      const hot = k === 7 || k === 8
      out.push(
        <path
          key={`${pi}-${k}`}
          d={d + 'Z'}
          style={{ fill: 'none', stroke: hot ? C[0] : k % 4 === 0 ? C[2] : C[1], strokeWidth: hot ? 2.4 : 1.2, opacity: hot ? 0.95 : 0.75 - k * 0.022 }}
        />,
      )
    }
  })
  return out
}

const MAKERS: Record<BackdropVariant, (r: () => number) => ReactElement[]> = { fetzen, poly, raster, linien }

export function Backdrop({ tone, variant }: { tone: Tone; variant: BackdropVariant }) {
  const shapes = useMemo(() => MAKERS[variant](rng(SEEDS[tone])), [tone, variant])
  return (
    <svg className="backdrop" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" aria-hidden>
      {shapes}
    </svg>
  )
}
