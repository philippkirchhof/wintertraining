import type { BikeWorkout, WorkoutBlock } from '../types'
import { blockDuration } from '../logic/workouts'
import { ZONES } from '../logic/zones'

function colorFor(p: number) {
  const z = [...ZONES].reverse().find((z) => p >= z.low - 0.005) ?? ZONES[0]
  return p > 1.2 ? '#c2321f' : z.color
}

/** Segmente (Dauer, Start-/Endleistung) für die Profilgrafik */
function segments(b: WorkoutBlock, ftp: number): { d: number; p0: number; p1: number }[] {
  const abs = b.watts ? b.watts / ftp : undefined
  switch (b.type) {
    case 'intervals': {
      const out = []
      for (let i = 0; i < (b.repeat ?? 1); i++) {
        out.push({ d: b.onSec ?? 0, p0: b.onPower ?? 0, p1: b.onPower ?? 0 })
        out.push({ d: b.offSec ?? 0, p0: b.offPower ?? 0, p1: b.offPower ?? 0 })
      }
      return out
    }
    case 'free':
      return [{ d: b.durationSec, p0: 0.5, p1: 0.5 }]
    case 'steady':
      return [{ d: b.durationSec, p0: abs ?? b.power ?? 0, p1: abs ?? b.power ?? 0 }]
    default:
      return [{ d: blockDuration(b), p0: b.power ?? 0, p1: b.powerHigh ?? b.power ?? 0 }]
  }
}

/** Kleine Leistungsprofil-Grafik eines Rad-Workouts (wie in Zwift) */
export function WorkoutProfile({ workout, ftp = 200, height = 64 }: { workout: Pick<BikeWorkout, 'blocks'>; ftp?: number; height?: number }) {
  const segs = workout.blocks.flatMap((b) => segments(b, ftp))
  const total = segs.reduce((s, x) => s + x.d, 0) || 1
  const maxP = Math.max(1.2, ...segs.map((s) => Math.max(s.p0, s.p1)))
  let x = 0
  return (
    <svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" className="w-full rounded-lg bg-slate-100 dark:bg-slate-800" style={{ height }}>
      {segs.map((s, i) => {
        const w = (s.d / total) * 1000
        const y0 = height - (s.p0 / maxP) * height
        const y1 = height - (s.p1 / maxP) * height
        const pts = `${x},${height} ${x},${y0} ${x + w},${y1} ${x + w},${height}`
        x += w
        return <polygon key={i} points={pts} fill={colorFor(Math.max(s.p0, s.p1))} opacity={0.9} />
      })}
    </svg>
  )
}
