import { memo, useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Endloses Coverflow-Karussell für die Rotation.
 * Eine unsichtbare native Scroll-Snap-Schiene liegt über einer Bühne mit den sichtbaren Karten.
 * Jede Karte bekommt ihre Lage aus dem kürzesten Kreisabstand zur vorderen Position,
 * dadurch geht es links und rechts endlos weiter.
 *
 * Butterweich: Pro Frame wird nur transform, z-index und opacity geschrieben (und nur, wenn sich der Wert ändert).
 * React rendert während des Wischens nichts; die Auswahl wird erst übergeben, wenn das Band steht (onSettle).
 */

export interface CoverItem {
  id: string
  code: string
  label: string
  color: string
  title: string
}

export interface CoverBandProps {
  items: CoverItem[]
  /** Index der Karte, die anfangs vorne steht (nur beim Aufbau) */
  start: number
  /** Wischen und Antippen erlaubt */
  interactive: boolean
  /** Live, sobald eine andere Karte vorne steht (nur DOM-Arbeit, kein setState) */
  onFront?: (i: number) => void
  /** Live pro Frame: Übergang zwischen Karte a und b, Anteil f (0..1) */
  onBlend?: (a: number, b: number, f: number) => void
  /** Band steht: Auswahl übernehmen. dir = letzte Wischrichtung (+1 nach rechts weiter, -1 zurück) */
  onSettle?: (i: number, dir: number) => void
  /** Vordere Karte um `steps` Plätze verschoben (lang drücken und ziehen) */
  onReorder?: (from: number, steps: number) => void
}

const STEP = 84 // Scrollweg pro Karte
const COPIES = 41 // so viele Runden hintereinander, Start in der Mitte
const LONG_PRESS = 450
const BASE_H = 230 // Bühnenhöhe, für die die Maße unten gelten
// Variante B „sehr breit“
const P = { w: 220, h: 240, s1: 132, s2: 20, rot: 58, z: 130, sc: 0.1, bottom: 46 }
const CLIP = 'polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)'

const mod = (v: number, m: number) => ((v % m) + m) % m
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const smooth = (t: number) => t * t * (3 - 2 * t)
const r1 = (v: number) => Math.round(v * 10) / 10
const r2 = (v: number) => Math.round(v * 100) / 100

interface CardRefs {
  el: HTMLDivElement
  shade: HTMLElement
  shadowL: HTMLElement
  shadowR: HTMLElement
  last: { tf: string; z: number; op: number; dim: number; sl: number; sr: number }
}

function CoverBandImpl({ items, start, interactive, onFront, onBlend, onSettle, onReorder }: CoverBandProps) {
  const N = items.length
  const MID = Math.floor(COPIES / 2) * N
  const stage = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const cardEls = useRef<(HTMLDivElement | null)[]>([])
  const cards = useRef<CardRefs[]>([])
  const tabs = useRef<HTMLElement[]>([])
  const current = useRef(-1)
  const scale = useRef(1)
  const lift = useRef<{ i: number; dx: number } | null>(null)
  const dir = useRef(0)
  const lastPos = useRef(0)
  const cb = useRef({ onFront, onBlend, onSettle, onReorder })
  cb.current = { onFront, onBlend, onSettle, onReorder }
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const render = () => {
    const el = rail.current
    if (!el) return
    const pos = el.scrollLeft / STEP
    if (pos !== lastPos.current) dir.current = Math.sign(pos - lastPos.current)
    lastPos.current = pos
    const best = mod(Math.round(pos), N)
    const lo = -N / 2
    const k = scale.current
    for (let i = 0; i < cards.current.length; i++) {
      const c = cards.current[i]
      const d = mod(i - pos - lo, N) + lo
      const a = Math.abs(d)
      const sg = Math.sign(d)
      let tf: string
      let dim: number
      if (reduce) {
        tf = `translate3d(${r1(d * 64 * k)}px,0,0) scale(${r2((a < 0.5 ? 1 : 0.7) * k)})`
        dim = Math.min(0.6, a * 0.4)
      } else {
        const n = smooth(clamp(a, 0, 1))
        const far = Math.max(0, a - 1)
        const x = sg * (n * P.s1 + far * P.s2) * k
        const z = (-n * P.z - far * 30) * k
        const s = clamp(1 - n * P.sc - far * 0.05, 0.6, 1) * k
        tf = `translate3d(${r1(x)}px,0,${r1(z)}px) rotateY(${r1(-sg * n * P.rot)}deg) scale(${r2(s)})`
        dim = clamp(n * 0.4 + far * 0.15, 0, 0.8)
      }
      const l = lift.current
      const lifted = !!l && l.i === i
      if (lifted) tf = `translate3d(${r1(l.dx)}px,-6px,0) scale(${r2(1.04 * k)})`
      const zi = lifted ? 200 : 100 - Math.round(a * 10)
      const op = r2(clamp((N / 2 - a) * 2, 0, 1))
      // Schatten auf die Karte dahinter: vorgerendert, nur die Deckkraft ändert sich
      const sh = r2(0.55 - Math.min(0.3, a * 0.08))
      const sl = d > 0.02 ? sh : a <= 0.02 ? sh * 0.5 : 0
      const sr = d < -0.02 ? sh : a <= 0.02 ? sh * 0.5 : 0
      dim = r2(dim)
      const L = c.last
      if (L.tf !== tf) c.el.style.transform = L.tf = tf
      if (L.z !== zi) c.el.style.zIndex = String((L.z = zi))
      if (L.op !== op) c.el.style.opacity = String((L.op = op))
      if (L.dim !== dim) c.shade.style.opacity = String((L.dim = dim))
      if (L.sl !== sl) c.shadowL.style.opacity = String((L.sl = sl))
      if (L.sr !== sr) c.shadowR.style.opacity = String((L.sr = sr))
    }
    // Farbe des Kastens fließend mitnehmen
    const fl = Math.floor(pos)
    cb.current.onBlend?.(mod(fl, N), mod(fl + 1, N), reduce ? (pos - fl < 0.5 ? 0 : 1) : pos - fl)
    if (best !== current.current) {
      const first = current.current === -1
      if (current.current >= 0) {
        for (let t = current.current; t < tabs.current.length; t += N) tabs.current[t].setAttribute('aria-selected', 'false')
      }
      current.current = best
      for (let t = best; t < tabs.current.length; t += N) tabs.current[t].setAttribute('aria-selected', 'true')
      if (!first) {
        navigator.vibrate?.(8)
        cb.current.onFront?.(best)
      }
    }
  }

  // Refs einmal sammeln, Startposition setzen, Bühnenhöhe beobachten
  const startRef = useRef(start)
  useLayoutEffect(() => {
    const el = rail.current
    const st = stage.current
    if (!el || !st) return
    cards.current = cardEls.current.slice(0, N).map((c) => ({
      el: c!,
      shade: c!.querySelector<HTMLElement>('[data-shade]')!,
      shadowL: c!.querySelector<HTMLElement>('[data-shadow=l]')!,
      shadowR: c!.querySelector<HTMLElement>('[data-shadow=r]')!,
      last: { tf: '', z: -1, op: -1, dim: -1, sl: -1, sr: -1 },
    }))
    tabs.current = Array.from(el.querySelectorAll<HTMLElement>('[role=tab]'))
    current.current = -1
    const measure = () => {
      scale.current = st.clientHeight / BASE_H
      const bottom = `${-P.bottom * scale.current}px`
      cards.current.forEach((c) => (c.el.style.bottom = bottom))
      for (const c of cards.current) c.last.tf = ''
      render()
    }
    el.scrollLeft = (MID + mod(startRef.current, N)) * STEP
    lastPos.current = el.scrollLeft / STEP
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(st)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [N])

  // Scrollen: ein rAF pro Frame; Band steht → zurück zur Mitte und Auswahl übergeben
  useEffect(() => {
    const el = rail.current
    if (!el) return
    let queued = false
    let idle = 0
    let settledAt = -1
    const frame = () => {
      queued = false
      render()
    }
    const settle = () => {
      clearTimeout(idle)
      if (lift.current) return
      const k = Math.round(el.scrollLeft / STEP)
      if (Math.abs(k - MID) > N * 6) {
        el.scrollLeft = (MID + mod(k, N)) * STEP
        lastPos.current = el.scrollLeft / STEP
        render()
      }
      // erst übergeben, wenn die Schiene auf einer Karte eingerastet ist, sonst gleich noch einmal prüfen
      if (Math.abs(el.scrollLeft / STEP - Math.round(el.scrollLeft / STEP)) > 0.02) {
        idle = window.setTimeout(settle, 120)
        return
      }
      render()
      if (settledAt === current.current) return
      settledAt = current.current
      cb.current.onSettle?.(current.current, dir.current || 1)
    }
    const onScroll = () => {
      if (!queued) {
        queued = true
        requestAnimationFrame(frame)
      }
      clearTimeout(idle)
      idle = window.setTimeout(settle, 120)
    }
    // Während eine Karte angehoben ist, darf die Schiene nicht scrollen
    const block = (e: TouchEvent) => {
      if (lift.current) e.preventDefault()
    }
    settledAt = mod(Math.round(el.scrollLeft / STEP), N)
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', settle)
    el.addEventListener('touchmove', block, { passive: false })
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', settle)
      el.removeEventListener('touchmove', block)
      clearTimeout(idle)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [N])

  const goTo = (i: number) => {
    const el = rail.current
    if (!el) return
    const here = Math.round(el.scrollLeft / STEP)
    const target = here + (mod(i - here + N / 2, N) - N / 2)
    el.scrollTo({ left: target * STEP, behavior: reduce ? 'auto' : 'smooth' })
  }

  // Antippen: oberste Karte unter dem Finger (nur beim Tippen, nicht im Frame)
  const cardAt = (x: number, y: number) =>
    cards.current
      .map((c, i) => ({ i, r: c.el.getBoundingClientRect(), z: c.last.z }))
      .filter(({ r }) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      .sort((a, b) => b.z - a.z)[0]?.i

  // Lang drücken auf die vordere Karte: anheben, ziehen, loslassen = umsortieren
  const press = useRef<{ x: number; y: number; t: number; moved: boolean; i: number } | null>(null)
  const endLift = (commit: boolean) => {
    const l = lift.current
    lift.current = null
    if (rail.current) rail.current.style.overflowX = ''
    render()
    if (commit && l) {
      const steps = Math.round(l.dx / (P.s1 * 0.9 * scale.current))
      if (steps) cb.current.onReorder?.(l.i, steps)
    }
  }

  return (
    <div ref={stage} className="relative -mx-4 h-(--stage-h,230px) shrink-0">
      <div className="absolute inset-0 overflow-hidden [perspective-origin:50%_40%] [perspective:1000px]" aria-hidden>
        {items.map((it, i) => (
          <div
            key={it.id}
            ref={(el) => {
              cardEls.current[i] = el
            }}
            className="absolute origin-bottom [backface-visibility:hidden] [contain:layout_style] will-change-transform"
            style={{ left: '50%', bottom: -P.bottom, width: P.w, height: P.h, marginLeft: -P.w / 2, ['--c' as string]: it.color }}
          >
            {/* weicher Schatten nach links bzw. rechts, einmal gerastert */}
            <span data-shadow="l" className="pointer-events-none absolute inset-0 opacity-0 will-change-[opacity]" style={{ transform: 'translate(-10px,10px)' }}>
              <span className="absolute inset-0 blur-[7px]">
                <span className="absolute inset-0 bg-black" style={{ clipPath: CLIP }} />
              </span>
            </span>
            <span data-shadow="r" className="pointer-events-none absolute inset-0 opacity-0 will-change-[opacity]" style={{ transform: 'translate(10px,10px)' }}>
              <span className="absolute inset-0 blur-[7px]">
                <span className="absolute inset-0 bg-black" style={{ clipPath: CLIP }} />
              </span>
            </span>
            <div className="absolute inset-0" style={{ clipPath: CLIP, background: 'var(--c)' }}>
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.22),rgba(255,255,255,0)_38%,rgba(0,0,0,0.18))]" />
            </div>
            <span
              data-shade
              className="pointer-events-none absolute inset-0 bg-[#0b100f] will-change-[opacity]"
              style={{ clipPath: CLIP, opacity: 0 }}
            />
            <span className="absolute top-4 left-[30px] z-[1] font-display text-[46px] leading-none font-extrabold text-[#071010] [font-stretch:72%]">
              {it.code}
            </span>
            {it.label && <span className="absolute top-[68px] left-6 z-[1] text-[12px] leading-none font-semibold text-[#071010]/70">{it.label}</span>}
          </div>
        ))}
      </div>
      <div
        ref={rail}
        role="tablist"
        aria-label="Rotation"
        tabIndex={interactive ? 0 : -1}
        className={
          'no-scrollbar absolute inset-0 z-[5] snap-x snap-mandatory overflow-y-hidden overscroll-x-contain [touch-action:pan-x] ' +
          (interactive ? 'overflow-x-auto' : 'pointer-events-none overflow-x-hidden')
        }
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          goTo(current.current + (e.key === 'ArrowRight' ? 1 : -1))
        }}
        onPointerDown={(e) => {
          if (!interactive) return
          const i = cardAt(e.clientX, e.clientY)
          press.current = { x: e.clientX, y: e.clientY, t: 0, moved: false, i: i ?? -1 }
          if (i === current.current && cb.current.onReorder) {
            const id = e.pointerId
            const target = e.currentTarget
            press.current.t = window.setTimeout(() => {
              const p = press.current
              if (!p || p.moved) return
              lift.current = { i: p.i, dx: 0 }
              target.style.overflowX = 'hidden'
              target.setPointerCapture?.(id)
              navigator.vibrate?.(12)
              render()
            }, LONG_PRESS)
          }
        }}
        onPointerMove={(e) => {
          const p = press.current
          if (!p) return
          if (lift.current) {
            lift.current.dx = e.clientX - p.x
            render()
          } else if (Math.abs(e.clientX - p.x) > 8 || Math.abs(e.clientY - p.y) > 8) {
            p.moved = true
            clearTimeout(p.t)
          }
        }}
        onPointerUp={() => {
          const p = press.current
          press.current = null
          if (!p) return
          clearTimeout(p.t)
          if (lift.current) endLift(true)
          else if (!p.moved && p.i >= 0 && p.i !== current.current) goTo(p.i)
        }}
        onPointerCancel={() => {
          if (press.current) clearTimeout(press.current.t)
          press.current = null
          if (lift.current) endLift(false)
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Track n={N} titles={items.map((it) => it.title).join('|')} />
      </div>
    </div>
  )
}

/** Die unsichtbaren Snap-Plätze: viele Runden, ändern sich nur mit der Rotation */
const Track = memo(function Track({ n, titles }: { n: number; titles: string }) {
  const t = titles.split('|')
  return (
    <div className="flex h-full">
      <div className="shrink-0" style={{ width: `calc(50% - ${STEP / 2}px)` }} />
      {Array.from({ length: n * COPIES }, (_, k) => (
        <div key={k} role="tab" aria-label={t[k % n]} className="h-full shrink-0 snap-center" style={{ width: STEP }} />
      ))}
      <div className="shrink-0" style={{ width: `calc(50% - ${STEP / 2}px)` }} />
    </div>
  )
})

const sig = (items: CoverItem[]) => items.map((it) => `${it.id}:${it.color}:${it.label}`).join()

/** Rendert nur neu, wenn sich die Karten selbst ändern; Rückrufe laufen über Refs */
export const CoverBand = memo(CoverBandImpl, (a, b) => a.interactive === b.interactive && sig(a.items) === sig(b.items))
