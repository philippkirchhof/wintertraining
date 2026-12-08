import { useMemo } from 'react'

/**
 * Hintergrund-Grafik hinter dem Kopfbereich: ein Raster aus Punkten, das wie aus einem Sprinkler
 * von einem Punkt aus dichter und größer wird. Jede Einheit hat ihre eigene Anordnung und Farbe;
 * beim Wechsel wachsen, schrumpfen und färben sich die Punkte als Welle um.
 */
const W = 400
const STEP = 12
const ROWS = 52
const MAX_R = 5.6

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function rng(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COLS = Math.ceil(W / STEP)
// Rauschen pro Punkt bleibt über alle Einheiten gleich, damit die Umordnung ruhig wirkt
const NOISE = (() => {
  const r = rng(7)
  return Array.from({ length: COLS * ROWS }, () => r())
})()

export function Backdrop({ seedKey }: { seedKey: string }) {
  const dots = useMemo(() => {
    const r = rng(hash(seedKey))
    const main = { x: 250 + r() * 170, y: -30 + r() * 190, s: 200 + r() * 90 }
    const side = { x: r() * 140, y: 380 + r() * 180, s: 50 + r() * 50 }
    const out: { x: number; y: number; scale: number; c: string; delay: number }[] = []
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const x = col * STEP + STEP / 2
        const y = row * STEP + STEP / 2
        const n = NOISE[row * COLS + col]
        let v = 0
        for (const o of [main, side]) v = Math.max(v, Math.exp(-Math.hypot(x - o.x, (y - o.y) * 0.9) / o.s))
        v *= 0.7 + n * 0.5
        const rad = v * 6
        const pick = r()
        out.push({
          x,
          y,
          scale: rad < 0.7 ? 0 : Math.min(rad, MAX_R) / MAX_R,
          c: pick < 0.1 ? 'var(--l3)' : pick < 0.24 ? 'var(--l2)' : 'var(--l1)',
          delay: Math.round(Math.hypot(x - main.x, y - main.y) * 0.9),
        })
      }
    }
    return out
  }, [seedKey])

  return (
    <svg className="backdrop" viewBox={`0 0 ${W} 820`} preserveAspectRatio="xMidYMin slice" aria-hidden>
      {dots.map((d, i) => (
        <circle
          key={i}
          className={i % 13 === 0 ? 'dot dot-twinkle' : 'dot'}
          cx={d.x}
          cy={d.y}
          r={MAX_R}
          style={{
            fill: d.c,
            transform: `scale(${d.scale})`,
            opacity: 0.4 + d.scale * 0.6,
            transitionDelay: `${d.delay}ms`,
            animationDelay: `${(i * 37) % 5000}ms`,
          }}
        />
      ))}
    </svg>
  )
}
