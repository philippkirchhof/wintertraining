import { useEffect, useMemo, useRef } from 'react'

/**
 * Hintergrund-Grafik hinter dem Kopfbereich: ein Raster aus Punkten, das wie aus einem Sprinkler
 * von einem Punkt aus dichter und größer wird. Jede Einheit hat ihre eigene Anordnung und Farbe;
 * beim Wechsel wachsen, schrumpfen und färben sich die Punkte als kurze Welle um (450 ms + Versatz).
 * Gezeichnet auf einem Canvas: so kostet die Welle kaum Rechenzeit (vorher ~1800 animierte SVG-Kreise).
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

interface Dot {
  x: number
  y: number
  scale: number
  c: 0 | 1 | 2
  delay: number
}

type RGB = [number, number, number]

/** CSS-Farbe → RGB über einen 1×1-Canvas (normalisiert Hex, rgb() und benannte Farben) */
const probe = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
function toRGB(css: string): RGB {
  if (!probe) return [128, 128, 128]
  probe.fillStyle = '#808080'
  probe.fillStyle = css.trim() || '#808080'
  const v = String(probe.fillStyle)
  if (v.startsWith('#')) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)]
  const m = v.match(/[\d.]+/g)
  if (m && m.length >= 3) return [+m[0], +m[1], +m[2]]
  probe.clearRect(0, 0, 1, 1)
  probe.fillRect(0, 0, 1, 1)
  const d = probe.getImageData(0, 0, 1, 1).data
  return [d[0], d[1], d[2]]
}

// entspricht ungefähr cubic-bezier(0.23, 1, 0.32, 1)
const easeOut = (t: number) => 1 - Math.pow(1 - t, 5)
const DUR = 450

export function Backdrop({ seedKey, colorKey }: { seedKey: string; colorKey?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dots = useMemo<Dot[]>(() => {
    const r = rng(hash(seedKey))
    const main = { x: 250 + r() * 170, y: -30 + r() * 190, s: 200 + r() * 90 }
    const side = { x: r() * 140, y: 380 + r() * 180, s: 50 + r() * 50 }
    const out: Dot[] = []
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
          c: pick < 0.1 ? 2 : pick < 0.24 ? 1 : 0,
          delay: Math.round(Math.hypot(x - main.x, y - main.y) * 0.3),
        })
      }
    }
    return out
  }, [seedKey])

  // aktueller Zustand jedes Punkts (Größe und Farbe), von dem aus die nächste Welle startet
  const state = useRef<{ s: Float32Array; r: Float32Array; g: Float32Array; b: Float32Array } | null>(null)
  const view = useRef({ w: 0, h: 0, dpr: 1 })

  const draw = (s: Float32Array, r: Float32Array, g: Float32Array, b: Float32Array) => {
    const cv = ref.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const { w, h, dpr } = view.current
    if (!w || !h) return
    const k = Math.max(w / W, h / 820)
    const ox = (w - W * k) / 2
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, 0)
    for (let i = 0; i < dots.length; i++) {
      const sc = s[i]
      if (sc < 0.01) continue
      ctx.globalAlpha = 0.4 + sc * 0.6
      ctx.fillStyle = `rgb(${r[i] | 0},${g[i] | 0},${b[i] | 0})`
      ctx.beginPath()
      ctx.arc(dots[i].x, dots[i].y, MAX_R * sc, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Größe des Canvas an den Container anpassen (scharf auf Retina)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      view.current = { w: cv.clientWidth, h: cv.clientHeight, dpr }
      cv.width = Math.round(cv.clientWidth * dpr)
      cv.height = Math.round(cv.clientHeight * dpr)
      const st = state.current
      if (st) draw(st.s, st.r, st.g, st.b)
    })
    ro.observe(cv)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots])

  // Welle zur neuen Anordnung/Farbe
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const cs = getComputedStyle(cv)
    const pal = [toRGB(cs.getPropertyValue('--l1')), toRGB(cs.getPropertyValue('--l2')), toRGB(cs.getPropertyValue('--l3'))]
    const N = dots.length
    const to = { s: new Float32Array(N), r: new Float32Array(N), g: new Float32Array(N), b: new Float32Array(N) }
    for (let i = 0; i < N; i++) {
      const c = pal[dots[i].c]
      to.s[i] = dots[i].scale
      to.r[i] = c[0]
      to.g[i] = c[1]
      to.b[i] = c[2]
    }
    const from = state.current
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!from || reduce) {
      state.current = to
      draw(to.s, to.r, to.g, to.b)
      return
    }
    const cur = { s: new Float32Array(from.s), r: new Float32Array(from.r), g: new Float32Array(from.g), b: new Float32Array(from.b) }
    const start = { s: new Float32Array(from.s), r: new Float32Array(from.r), g: new Float32Array(from.g), b: new Float32Array(from.b) }
    state.current = cur
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const t = now - t0
      let running = false
      for (let i = 0; i < N; i++) {
        const p = (t - dots[i].delay) / DUR
        if (p < 1) running = true
        const e = p <= 0 ? 0 : p >= 1 ? 1 : easeOut(p)
        cur.s[i] = start.s[i] + (to.s[i] - start.s[i]) * e
        cur.r[i] = start.r[i] + (to.r[i] - start.r[i]) * e
        cur.g[i] = start.g[i] + (to.g[i] - start.g[i]) * e
        cur.b[i] = start.b[i] + (to.b[i] - start.b[i]) * e
      }
      draw(cur.s, cur.r, cur.g, cur.b)
      if (running) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dots, colorKey])

  return <canvas ref={ref} className="backdrop" aria-hidden />
}
