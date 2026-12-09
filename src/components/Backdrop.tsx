import { useEffect, useMemo, useRef, type RefObject } from 'react'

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

function makeDots(seedKey: string): Dot[] {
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
}

interface View {
  w: number
  h: number
  dpr: number
}

/** Farbe des Seitengrunds hinter dem Canvas (--ground), einmal je Canvas gelesen */
const grounds = new WeakMap<HTMLCanvasElement, RGB>()
function groundRGB(cv: HTMLCanvasElement): RGB {
  let v = grounds.get(cv)
  if (!v) {
    v = toRGB(getComputedStyle(cv).getPropertyValue('--ground') || '#040605')
    grounds.set(cv, v)
  }
  return v
}

function paint(cv: HTMLCanvasElement, view: View, dots: Dot[], s: Float32Array, r: Float32Array, g: Float32Array, b: Float32Array) {
  const ctx = cv.getContext('2d')
  if (!ctx) return
  const { w, h, dpr } = view
  if (!w || !h) return
  const k = Math.max(w / W, h / 820)
  const ox = (w - W * k) / 2
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, cv.width, cv.height)
  ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, 0)
  // Punkte deckend zeichnen, die Transparenz steckt schon in der Farbe (gemischt mit dem Seitengrund):
  // so verdeckt im Karussell jeder Punkt der oberen Ebene seinen Zwilling darunter vollständig,
  // und beim Überblenden mischen sich nur die Farben, statt dass die untere Ebene durchscheint
  const [gr, gg, gb] = groundRGB(cv)
  ctx.globalAlpha = 1
  for (let i = 0; i < dots.length; i++) {
    const sc = s[i]
    if (sc < 0.01) continue
    const al = 0.4 + sc * 0.6
    ctx.fillStyle = `rgb(${(gr + (r[i] - gr) * al) | 0},${(gg + (g[i] - gg) * al) | 0},${(gb + (b[i] - gb) * al) | 0})`
    ctx.beginPath()
    ctx.arc(dots[i].x, dots[i].y, MAX_R * sc, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Zielzustand (Größe und Farbe jedes Punkts) aus der Palette, die am Canvas gilt (--l1, --l2, --l3) */
function target(cv: HTMLCanvasElement, dots: Dot[]) {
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
  return to
}

export function Backdrop({ seedKey, colorKey }: { seedKey: string; colorKey?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const dots = useMemo(() => makeDots(seedKey), [seedKey])

  // aktueller Zustand jedes Punkts (Größe und Farbe), von dem aus die nächste Welle startet
  const state = useRef<{ s: Float32Array; r: Float32Array; g: Float32Array; b: Float32Array } | null>(null)
  const view = useRef({ w: 0, h: 0, dpr: 1 })

  const draw = (s: Float32Array, r: Float32Array, g: Float32Array, b: Float32Array) => {
    if (ref.current) paint(ref.current, view.current, dots, s, r, g, b)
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
    const to = target(cv, dots)
    const N = dots.length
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

/** Eine Ebene des Karussell-Hintergrunds: Anordnung (seedKey) und Farben (tone, accent) einer Einheit */
export interface BlendLayer {
  key: string
  tone: string
  accent?: string
}

export interface BlendHandle {
  /**
   * Übergang von Ebene a nach b mit Anteil f (0..1), live beim Wischen.
   * Nur Deckkraft und Verschiebung ändern sich pro Frame; gezeichnet wird eine Ebene nur, wenn sie eine neue Einheit zeigt.
   */
  set: (a: BlendLayer, b: BlendLayer | null, f: number) => void
}

/** Weg der Parallaxe in px (größter Versatz mitten im Wechsel) */
const SHIFT = 14

/** Ein gemeinsames Punkte-Raster für alle Einheiten des Karussells: beim Wechsel ändert sich nur die Farbe */
let bandDots: Dot[] | null = null
const getBandDots = () => (bandDots ??= makeDots('rotation'))

/**
 * Hintergrund für das Rotations-Karussell: zwei deckungsgleiche Canvas-Ebenen, alte und neue Einheitsfarbe.
 * Die neue liegt oben und blendet mit dem Wischfortschritt ein; weil jeder Punkt der unteren Ebene
 * genau von einem Punkt der oberen bedeckt wird, mischen sich nur die Farben, kein Punkt verschwindet.
 * Beide Ebenen wandern gemeinsam leicht in Wischrichtung und sind am Ende wieder an ihrem Platz.
 */
export function BlendBackdrop({ ref, initial }: { ref: RefObject<BlendHandle | null>; initial: BlendLayer }) {
  const c0 = useRef<HTMLCanvasElement>(null)
  const c1 = useRef<HTMLCanvasElement>(null)
  const layers = useRef<{ key: string; sig: string }[]>([
    { key: '', sig: '' },
    { key: '', sig: '' },
  ])
  const view = useRef<View>({ w: 0, h: 0, dpr: 1 })
  const last = useRef<{ a: BlendLayer; b: BlendLayer | null; f: number }>({ a: initial, b: null, f: 0 })

  const api = useRef<BlendHandle>({
    set: (a, b, f) => {
      last.current = { a, b, f }
      const cvs = [c0.current, c1.current]
      if (!cvs[0] || !cvs[1]) return
      const L = layers.current
      const sig = (x: BlendLayer) => `${x.key}|${x.tone}|${x.accent ?? ''}`
      // Ebene A: die, die a schon zeigt; sonst die, die nicht b zeigt
      let ia = L.findIndex((l) => l.sig === sig(a))
      if (ia < 0) ia = b && L[0].sig === sig(b) ? 1 : 0
      const ib = 1 - ia
      const show = (i: number, x: BlendLayer) => {
        const cv = cvs[i]!
        if (L[i].sig === sig(x)) return
        L[i] = { key: x.key, sig: sig(x) }
        cv.className = `backdrop backdrop-layer tone-${x.tone}`
        if (x.accent) cv.style.setProperty('--l1', x.accent)
        else cv.style.removeProperty('--l1')
        const dots = getBandDots()
        const t = target(cv, dots)
        paint(cv, view.current, dots, t.s, t.r, t.g, t.b)
      }
      show(ia, a)
      const A = cvs[ia]!
      const B = cvs[ib]!
      // gemeinsamer Versatz: 0 bei f = 0 und f = 1, dazwischen ein leichtes Mitwandern in Wischrichtung
      const dx = -SHIFT * Math.sin(Math.PI * f)
      const tf = Math.abs(dx) < 0.05 ? '' : `translate3d(${dx.toFixed(1)}px,0,0)`
      A.style.zIndex = '0'
      A.style.opacity = '1'
      A.style.transform = tf
      if (b && f > 0.001) {
        show(ib, b)
        B.style.zIndex = '1'
        B.style.opacity = f.toFixed(3)
        B.style.visibility = ''
        B.style.transform = tf
      } else {
        B.style.visibility = 'hidden'
      }
    },
  })

  useEffect(() => {
    ref.current = api.current
    const cvs = [c0.current, c1.current]
    const ro = new ResizeObserver(() => {
      const cv = cvs[0]
      if (!cv) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      view.current = { w: cv.clientWidth, h: cv.clientHeight, dpr }
      for (const c of cvs) {
        if (!c) continue
        c.width = Math.round(cv.clientWidth * dpr)
        c.height = Math.round(cv.clientHeight * dpr)
      }
      // nach einer Größenänderung beide Ebenen neu zeichnen
      layers.current = [
        { key: '', sig: '' },
        { key: '', sig: '' },
      ]
      const { a, b, f } = last.current
      api.current.set(a, b, f)
    })
    if (cvs[0]) ro.observe(cvs[0])
    return () => {
      ro.disconnect()
      ref.current = null
    }
  }, [ref])

  return (
    <>
      <canvas ref={c0} className="backdrop backdrop-layer" aria-hidden />
      <canvas ref={c1} className="backdrop backdrop-layer" aria-hidden style={{ visibility: 'hidden' }} />
    </>
  )
}
