import { useEffect, useLayoutEffect, useRef } from 'react'

/**
 * Endloses Coverflow-Karussell für die Rotation.
 * Eine unsichtbare native Scroll-Snap-Schiene liegt über einer Bühne mit den sichtbaren Karten.
 * Jede Karte bekommt ihre Lage aus dem kürzesten Kreisabstand zur vorderen Position,
 * dadurch geht es links und rechts endlos weiter. Nach dem Ausrollen springt die Schiene
 * unbemerkt zurück zur Mitte.
 */

export interface CoverItem {
  id: string
  code: string
  label: string
  color: string
  title: string
}

const STEP = 84 // Scrollweg pro Karte
const COPIES = 41 // so viele Runden hintereinander, Start in der Mitte
const LONG_PRESS = 450
// Variante B „sehr breit“
const P = { w: 220, h: 240, s1: 132, s2: 20, rot: 58, z: 130, sc: 0.1 }
const CLIP = 'polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)'

const mod = (v: number, m: number) => ((v % m) + m) % m
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const smooth = (t: number) => t * t * (3 - 2 * t)

export function CoverBand({
  items,
  start,
  interactive,
  onChange,
  onReorder,
}: {
  items: CoverItem[]
  /** Index der Karte, die anfangs vorne steht */
  start: number
  /** Wischen und Antippen erlaubt */
  interactive: boolean
  onChange?: (i: number) => void
  /** Vordere Karte um `steps` Plätze verschoben (lang drücken und ziehen) */
  onReorder?: (from: number, steps: number) => void
}) {
  const N = items.length
  const MID = Math.floor(COPIES / 2) * N
  const rail = useRef<HTMLDivElement>(null)
  const cards = useRef<(HTMLDivElement | null)[]>([])
  const current = useRef(-1)
  const lift = useRef<{ i: number; dx: number } | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const render = () => {
    const el = rail.current
    if (!el) return
    const pos = el.scrollLeft / STEP
    const best = mod(Math.round(pos), N)
    const lo = -N / 2
    cards.current.forEach((c, i) => {
      if (!c) return
      const d = mod(i - pos - lo, N) + lo
      const a = Math.abs(d)
      const sg = Math.sign(d)
      let tf: string
      let dim: number
      if (reduce) {
        tf = `translateX(${d * 64}px) scale(${a < 0.5 ? 1 : 0.7})`
        dim = Math.min(0.6, a * 0.4)
      } else {
        const n = smooth(clamp(a, 0, 1))
        const far = Math.max(0, a - 1)
        tf = `translateX(${sg * (n * P.s1 + far * P.s2)}px) translateZ(${-n * P.z - far * 30}px) rotateY(${-sg * n * P.rot}deg) scale(${clamp(1 - n * P.sc - far * 0.05, 0.6, 1)})`
        dim = clamp(n * 0.4 + far * 0.15, 0, 0.8)
      }
      const l = lift.current
      if (l && l.i === i) tf = `translateX(${l.dx}px) translateY(-6px) scale(1.04)`
      c.style.transform = tf
      c.style.zIndex = String(l && l.i === i ? 200 : 100 - Math.round(a * 10))
      c.style.opacity = String(clamp((N / 2 - a) * 2, 0, 1))
      c.style.filter = `drop-shadow(${d > 0 ? -10 : 10}px 10px 14px rgba(0,0,0,${0.55 - Math.min(0.3, a * 0.08)}))`
      const shade = c.querySelector<HTMLElement>('[data-shade]')
      if (shade) shade.style.opacity = String(dim)
    })
    if (best !== current.current) {
      const first = current.current === -1
      current.current = best
      el.querySelectorAll('[role=tab]').forEach((s, k) => s.setAttribute('aria-selected', String(k % N === best)))
      if (!first) {
        navigator.vibrate?.(8)
        onChangeRef.current?.(best)
      }
    }
  }

  // Startposition nur beim Aufbau; ändert sich die Rotation, wird das Band neu aufgebaut (key)
  const startRef = useRef(start)
  useLayoutEffect(() => {
    const el = rail.current
    if (!el) return
    current.current = -1
    el.scrollLeft = (MID + mod(startRef.current, N)) * STEP
    render()
    const ro = new ResizeObserver(render)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [N])

  // Scrollen: Karten nachführen, nach dem Ausrollen zurück zur Mitte
  useEffect(() => {
    const el = rail.current
    if (!el) return
    let raf = 0
    let idle = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(render)
      clearTimeout(idle)
      idle = window.setTimeout(() => {
        const k = Math.round(el.scrollLeft / STEP)
        if (Math.abs(k - MID) > N * 6) el.scrollLeft = (MID + mod(k, N)) * STEP
      }, 180)
    }
    // Während eine Karte angehoben ist, darf die Schiene nicht scrollen
    const block = (e: TouchEvent) => {
      if (lift.current) e.preventDefault()
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('touchmove', block, { passive: false })
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('touchmove', block)
      cancelAnimationFrame(raf)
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

  // Antippen: oberste Karte unter dem Finger nach vorne holen
  const cardAt = (x: number, y: number) =>
    cards.current
      .map((c, i) => ({ i, r: c?.getBoundingClientRect(), z: Number(c?.style.zIndex ?? 0) }))
      .filter(({ r }) => r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      .sort((a, b) => b.z - a.z)[0]?.i

  // Lang drücken auf die vordere Karte: anheben, ziehen, loslassen = umsortieren
  const press = useRef<{ x: number; y: number; t: number; moved: boolean; i: number } | null>(null)
  const endLift = (commit: boolean) => {
    const l = lift.current
    lift.current = null
    if (rail.current) rail.current.style.overflowX = ''
    render()
    if (commit && l) {
      const steps = Math.round(l.dx / (P.s1 * 0.9))
      if (steps) onReorder?.(l.i, steps)
    }
  }

  return (
    <div className="relative -mx-4 mt-1 h-[230px]">
      <div className="absolute inset-0 overflow-hidden [perspective-origin:50%_40%] [perspective:1000px]" aria-hidden>
        {items.map((it, i) => (
          <div
            key={it.id}
            ref={(el) => {
              cards.current[i] = el
            }}
            className="absolute bottom-[-46px] origin-bottom will-change-transform"
            style={{ left: '50%', width: P.w, height: P.h, marginLeft: -P.w / 2, ['--c' as string]: it.color }}
          >
            <div className="absolute inset-0" style={{ clipPath: CLIP, background: 'var(--c)' }}>
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.22),rgba(255,255,255,0)_38%,rgba(0,0,0,0.18))]" />
            </div>
            <span data-shade className="pointer-events-none absolute inset-0 bg-[#0b100f]" style={{ clipPath: CLIP, opacity: 0 }} />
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
          'no-scrollbar absolute inset-0 z-[5] snap-x snap-mandatory overflow-y-hidden ' +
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
          if (i === current.current && onReorder) {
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
        <div className="flex h-full">
          <div className="shrink-0" style={{ width: `calc(50% - ${STEP / 2}px)` }} />
          {Array.from({ length: N * COPIES }, (_, k) => (
            <div
              key={k}
              role="tab"
              aria-label={items[k % N].title}
              aria-selected={false}
              className="h-full shrink-0 snap-center [scroll-snap-stop:always]"
              style={{ width: STEP }}
            />
          ))}
          <div className="shrink-0" style={{ width: `calc(50% - ${STEP / 2}px)` }} />
        </div>
      </div>
    </div>
  )
}
