import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import { EffectCoverflow, FreeMode } from 'swiper/modules'
import type { Swiper as SwiperType } from 'swiper'
import 'swiper/css'
import 'swiper/css/effect-coverflow'
import { shortSwipeAdvances } from '../lib/swiperSnap'

/**
 * Endloses Coverflow-Karussell für die Rotation (Swiper, EffectCoverflow, loop).
 * Swiper übernimmt Wischen, Trägheit, Einrasten und die Lage der Karten.
 * Die Farbe des Kastens folgt live: beim Ziehen über setTranslate, während des Einrastens per rAF
 * aus der tatsächlichen Wrapper-Position (geschrieben wird nur am Kasten, über onBlend).
 * Die Auswahl wird erst übergeben, wenn das Band steht (transitionEnd → onSettle).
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

const LONG_PRESS = 450
const BASE_H = 230 // Bühnenhöhe, für die die Maße gelten
const S1 = 100 // ungefährer Abstand der Karten, für das Umsortieren per Ziehen
const CLIP = 'polygon(16px 0, 100% 0, calc(100% - 16px) 100%, 0 100%)'

const mod = (v: number, m: number) => ((v % m) + m) % m

function CoverBandImpl({ items, start, interactive, onFront, onBlend, onSettle, onReorder }: CoverBandProps) {
  const N = items.length
  // Endlosschleife: Swiper ordnet im loop die Karten um, statt zu klonen. Damit links und rechts immer
  // mehrere Karten stehen (auch nach kräftigem Schnippen), liegt der Satz so oft im Band, dass es mindestens 36 Karten sind
  const copies = Math.max(1, Math.ceil(36 / Math.max(1, N)))
  const slides = Array.from({ length: copies }, () => items).flat()
  const stage = useRef<HTMLDivElement>(null)
  const sw = useRef<SwiperType | null>(null)
  const [k, setK] = useState(1)
  const cb = useRef({ onFront, onBlend, onSettle, onReorder })
  cb.current = { onFront, onBlend, onSettle, onReorder }
  const front = useRef(mod(start, N))
  const settled = useRef(mod(start, N))
  const dir = useRef(1)
  const lastX = useRef(0)
  const raf = useRef(0)
  // läuft gerade eine Einrast-Transition? Dann liefert follow() die echte Position pro Frame
  const gliding = useRef(false)
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // Kartengröße folgt der Bühnenhöhe (wie bisher)
  useLayoutEffect(() => {
    const st = stage.current
    if (!st) return
    const measure = () => setK(st.clientHeight / BASE_H || 1)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(st)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    const s = sw.current
    if (!s || s.destroyed) return
    s.update()
    // nach einer Größenänderung die gewählte Karte wieder genau in die Mitte setzen
    if (!s.animating) s.slideToLoop(settled.current, 0, false)
  }, [k])

  const real = (s: SwiperType, domIndex: number) => {
    const el = s.slides[domIndex]
    const v = el ? Number(el.getAttribute('data-swiper-slide-index')) : 0
    return mod(Number.isFinite(v) ? v : 0, N)
  }

  /** aus einer Wrapper-Position: zwischen welchen Karten, welcher Anteil → Farbe und vordere Karte */
  const apply = (s: SwiperType, x: number) => {
    const g = s.slidesGrid
    if (g.length < 2) return
    const t = -x + g[s.activeIndex] - s.snapGrid[s.activeIndex]
    let i = 0
    while (i < g.length - 2 && t > g[i + 1]) i++
    const span = g[i + 1] - g[i] || 1
    const f = Math.max(0, Math.min(1, (t - g[i]) / span))
    const a = real(s, i)
    const b = real(s, i + 1)
    cb.current.onBlend?.(a, b, reduce ? (f < 0.5 ? 0 : 1) : f)
    const best = f < 0.5 ? a : b
    if (best !== front.current) {
      front.current = best
      cb.current.onFront?.(best)
    }
  }

  // Während des Einrastens läuft eine CSS-Transition: die echte Position pro Frame lesen
  const follow = (s: SwiperType) => {
    cancelAnimationFrame(raf.current)
    const tick = () => {
      const m = new DOMMatrixReadOnly(getComputedStyle(s.wrapperEl).transform)
      apply(s, m.m41)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // Lang drücken auf die vordere Karte: anheben, ziehen, loslassen = umsortieren
  const press = useRef<{ x: number; y: number; t: number; moved: boolean; lifted: boolean; card: HTMLElement } | null>(null)
  const endLift = (commit: boolean) => {
    const p = press.current
    press.current = null
    const s = sw.current
    if (s) s.allowTouchMove = interactive
    if (!p?.lifted) return
    const dx = Number(p.card.dataset.dx ?? 0)
    p.card.style.transform = ''
    p.card.classList.remove('band-lifted')
    if (commit && s) {
      const steps = Math.round(dx / (S1 * 0.9 * k))
      if (steps) cb.current.onReorder?.(real(s, s.activeIndex), steps)
    }
  }

  return (
    <div
      ref={stage}
      className={'cover-band relative -mx-4 h-(--stage-h,230px) shrink-0' + (interactive ? '' : ' pointer-events-none')}
      style={{ ['--k' as string]: k }}
      role="tablist"
      aria-label="Rotation"
      tabIndex={interactive ? 0 : -1}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        if (e.key === 'ArrowRight') sw.current?.slideNext()
        else sw.current?.slidePrev()
      }}
      onPointerDown={(e) => {
        if (!interactive || !cb.current.onReorder) return
        const card = (e.target as HTMLElement).closest<HTMLElement>('.swiper-slide-active .band-card')
        if (!card) return
        const id = e.pointerId
        const target = e.currentTarget
        press.current = { x: e.clientX, y: e.clientY, t: 0, moved: false, lifted: false, card }
        press.current.t = window.setTimeout(() => {
          const p = press.current
          if (!p || p.moved) return
          p.lifted = true
          if (sw.current) sw.current.allowTouchMove = false
          card.classList.add('band-lifted')
          card.dataset.dx = '0'
          target.setPointerCapture?.(id)
          navigator.vibrate?.(12)
        }, LONG_PRESS)
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p) return
        if (p.lifted) {
          const dx = e.clientX - p.x
          p.card.dataset.dx = String(dx)
          p.card.style.transform = `translate3d(${dx.toFixed(1)}px,-6px,0) scale(1.04)`
        } else if (Math.abs(e.clientX - p.x) > 8 || Math.abs(e.clientY - p.y) > 8) {
          p.moved = true
          clearTimeout(p.t)
        }
      }}
      onPointerUp={() => {
        if (press.current) clearTimeout(press.current.t)
        endLift(true)
      }}
      onPointerCancel={() => {
        if (press.current) clearTimeout(press.current.t)
        endLift(false)
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Swiper
        modules={[EffectCoverflow, FreeMode]}
        effect="coverflow"
        className="h-full"
        loop
        // Puffer je Seite: Swiper hält so viele Karten links und rechts der vorderen bereit
        loopAdditionalSlides={8}
        centeredSlides
        slidesPerView="auto"
        initialSlide={mod(start, N)}
        speed={reduce ? 0 : 420}
        slideToClickedSlide
        // Schwung: kräftig schnippen trägt mehrere Karten, am Ende rastet das Band auf einer Karte ein
        freeMode={{ enabled: true, sticky: true, momentum: true, momentumRatio: 0.5, momentumVelocityRatio: 0.5 }}
        allowTouchMove={interactive}
        watchSlidesProgress
        resizeObserver={false}
        coverflowEffect={{ rotate: reduce ? 0 : 30, stretch: '30%', depth: reduce ? 0 : 120, modifier: 1, slideShadows: false, scale: 0.9 }}
        onSwiper={(s) => {
          sw.current = s
          shortSwipeAdvances(s)
          lastX.current = s.translate
        }}
        onSetTranslate={(s, x) => {
          if (x !== lastX.current) dir.current = x < lastX.current ? 1 : -1
          lastX.current = x
          // Swiper setzt beim Einrasten sofort die Zielposition (die CSS-Transition läuft erst danach):
          // nicht übernehmen, sonst springen Farbe, Titel und Hintergrund einen Frame lang ans Ziel
          if (!gliding.current) apply(s, x)
          // Abdunklung der hinteren Karten aus dem Fortschritt jeder Karte
          for (const el of s.slides) {
            const shade = el.querySelector<HTMLElement>('[data-shade]')
            const p = (el as HTMLElement & { progress?: number }).progress ?? 0
            if (shade) shade.style.opacity = (Math.min(Math.abs(p), 2) * 0.3).toFixed(3)
          }
        }}
        onSetTransition={(s, dur) => {
          for (const el of s.slides) {
            const shade = el.querySelector<HTMLElement>('[data-shade]')
            if (shade) shade.style.transitionDuration = `${dur}ms`
          }
          gliding.current = dur > 0
          if (dur > 0) follow(s)
          else cancelAnimationFrame(raf.current)
        }}
        onTransitionEnd={(s) => {
          gliding.current = false
          cancelAnimationFrame(raf.current)
          apply(s, s.translate)
          const i = real(s, s.activeIndex)
          if (i === settled.current) return
          settled.current = i
          // Haptik nur beim Einrasten auf einer neuen Karte
          navigator.vibrate?.(8)
          cb.current.onSettle?.(i, dir.current)
        }}
      >
        {slides.map((it, j) => (
          <SwiperSlide key={`${it.id}-${j}`} className="band-slide" role="tab" aria-label={it.title}>
            <div className="band-card" style={{ ['--c' as string]: it.color }}>
              <span className="band-shadow" aria-hidden />
              <div className="absolute inset-0" style={{ clipPath: CLIP, background: 'var(--c)' }}>
                <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.22),rgba(255,255,255,0)_38%,rgba(0,0,0,0.18))]" />
              </div>
              <span data-shade className="band-shade" style={{ clipPath: CLIP }} />
              <span className="band-code absolute top-3 left-[24px] z-[1] font-display leading-none font-extrabold text-[#071010] [font-stretch:72%]">
                {it.code}
              </span>
              {it.label && <span className="band-label absolute left-5 z-[1] text-[11px] leading-none font-semibold text-[#071010]/70">{it.label}</span>}
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  )
}

const sig = (items: CoverItem[]) => items.map((it) => `${it.id}:${it.color}:${it.label}`).join()

/** Rendert nur neu, wenn sich die Karten selbst ändern; Rückrufe laufen über Refs */
export const CoverBand = memo(CoverBandImpl, (a, b) => a.interactive === b.interactive && sig(a.items) === sig(b.items))
