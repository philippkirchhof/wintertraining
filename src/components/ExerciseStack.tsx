import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import { EffectCreative, FreeMode, Mousewheel } from 'swiper/modules'
import type { Swiper as SwiperType } from 'swiper'
import 'swiper/css'
import 'swiper/css/effect-creative'
import { cx } from './ui'
import { shortSwipeAdvances } from '../lib/swiperSnap'

/**
 * Übungskarten als vertikaler Stapel (Swiper, EffectCreative, Muster der Demo „Effect creative“).
 * Die kommenden Übungen liegen gestaffelt hinter der vorderen Karte und schauen oben hervor.
 * Nach unten wischen: die vordere Karte kippt nach hinten, sinkt weg und blendet aus, die nächste rückt vor.
 * Nach oben wischen holt die vorige zurück. Für Swiper ist die Reihenfolge umgekehrt (nach unten = slidePrev);
 * nach außen zählen die Indizes ganz normal (0 = erste Übung).
 * Swiper übernimmt Wischen, Schwung, Einrasten und die Lage der Karten; React erfährt erst nach
 * dem Einrasten (transitionEnd), welche Karte vorne liegt.
 * Glas bleibt scharf: die Stapelkarten werden über eine eigene Ebene abgedunkelt, nicht über opacity/filter.
 */
export interface StackItem {
  key: string
  /** Inhalt der Karte; `front` = liegt vorne und ist bedienbar */
  render: (front: boolean) => ReactNode
  className?: string
}

export interface StackHandle {
  slideTo: (i: number) => void
  next: () => void
}

const RESERVE = 12 // Abstand zum Pausen-Timer
const SIDE = 16 // Seitenrand der Karten
const PEEK = 44 // Platz oben, in dem der Stapel der kommenden Übungen hervorschaut
const BOTTOM = 6
const DEPTH = 3 // so viele Karten des Stapels sind sichtbar

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const typing = () => {
  const a = document.activeElement
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')
}

export const ExerciseStack = forwardRef<StackHandle, { items: StackItem[]; initial: number; onActive: (i: number) => void }>(function ExerciseStack(
  { items, initial, onActive },
  ref,
) {
  const box = useRef<HTMLDivElement>(null)
  const sw = useRef<SwiperType | null>(null)
  const [h, setH] = useState(0)
  const n = items.length
  // Swiper-Index ↔ Übungs-Index (Reihenfolge für Swiper umgekehrt)
  const flip = (i: number) => n - 1 - i
  const nRef = useRef(n)
  nRef.current = n
  const [active, setActive] = useState(initial) // Übungs-Index
  const activeRef = useRef(initial)
  const cb = useRef(onActive)
  cb.current = onActive

  // Höhe: von der Oberkante bis kurz über den Pausen-Timer; nicht neu messen, solange getippt wird (iOS-Tastatur)
  useLayoutEffect(() => {
    const measure = () => {
      const el = box.current
      if (!el || typing()) return
      const top = el.getBoundingClientRect().top + window.scrollY
      const timer = document.querySelector('.rest-bar')
      const bottom = timer ? timer.getBoundingClientRect().top + window.scrollY - RESERVE : window.innerHeight - RESERVE
      setH(Math.max(320, Math.round(bottom - top)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(document.documentElement)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  // Swiper eigene Größenbeobachtung ist aus; nach einer echten Höhenänderung einmal aktualisieren
  useLayoutEffect(() => {
    sw.current?.update()
  }, [h])

  useImperativeHandle(
    ref,
    () => ({
      slideTo: (i: number) => sw.current?.slideTo(nRef.current - 1 - i),
      next: () => sw.current?.slidePrev(),
    }),
    [],
  )

  // Lange Karte (viele Sätze): Inhalt scrollt innen, dort wird nicht geblättert (gewischt wird dann am Stapelrand)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('.stack-body-front')
    if (!el) return
    const check = () => setOverflow(el.scrollHeight > el.clientHeight + 2)
    check()
    // Größe der Karte und hinzugefügte/entfernte Sätze beobachten
    const ro = new ResizeObserver(check)
    ro.observe(el)
    const mo = new MutationObserver(check)
    mo.observe(el, { childList: true, subtree: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [active, h])

  const fast = reduceMotion()

  return (
    <div ref={box} className="exercise-stack relative -mx-4" style={{ height: h || undefined }}>
      {h > 0 && (
        <Swiper
          modules={[EffectCreative, FreeMode, Mousewheel]}
          direction="vertical"
          effect="creative"
          className="h-full"
          style={{ padding: `${PEEK}px ${SIDE}px ${BOTTOM}px` }}
          initialSlide={flip(initial)}
          slidesPerView={1}
          speed={fast ? 0 : 420}
          mousewheel={{ forceToAxis: true, thresholdDelta: 20 }}
          noSwiping
          noSwipingSelector="input, textarea, select, label, .stack-scroll"
          touchStartPreventDefault={false}
          longSwipesRatio={0.3}
          resizeObserver={false}
          updateOnWindowResize={false}
          watchSlidesProgress
          grabCursor
          // Schwung: kurzer Wisch eine Karte, kräftig schnippen blättert mehrere; rastet immer auf einer Karte ein
          freeMode={{ enabled: true, sticky: true, momentum: true, momentumRatio: 0.8, momentumVelocityRatio: 0.6 }}
          creativeEffect={{
            limitProgress: DEPTH,
            // kommende Übungen: gestaffelt hinter der vorderen Karte, oben hervorschauend
            prev: { translate: [0, '-10%', -120], scale: 0.95, opacity: 1 },
            // erledigte Karte: kippt nach hinten, sinkt nach unten weg in die Tiefe und blendet aus
            next: { translate: [0, '45%', -420], rotate: [fast ? 0 : 18, 0, 0], scale: 0.85, opacity: 0 },
          }}
          onSwiper={(s) => {
            sw.current = s
            shortSwipeAdvances(s)
          }}
          onSetTranslate={(s) => {
            for (const el of s.slides) {
              const p = (el as HTMLElement & { progress?: number }).progress ?? 0
              // tiefer im Stapel und ganz weggefallene Karten ausblenden: spart das Zeichnen der Glas-Ebenen
              const v = p > DEPTH + 0.2 || p < -1.2 ? 'hidden' : ''
              if (el.style.visibility !== v) el.style.visibility = v
              // Stapelkarten abdunkeln, je tiefer desto dunkler
              const dim = el.querySelector<HTMLElement>('.stack-dim')
              if (dim) dim.style.opacity = (Math.min(Math.max(p, 0), DEPTH) * 0.28).toFixed(3)
            }
          }}
          onSetTransition={(s, d) => {
            for (const el of s.slides) {
              const dim = el.querySelector<HTMLElement>('.stack-dim')
              if (dim) dim.style.transitionDuration = `${d}ms`
            }
          }}
          onTransitionEnd={(s) => {
            // erst nach dem Einrasten: welche Karte liegt vorne
            const i = nRef.current - 1 - s.activeIndex
            if (i === activeRef.current) return
            activeRef.current = i
            setActive(i)
            navigator.vibrate?.(8)
            cb.current(i)
          }}
        >
          {[...items].reverse().map((it, si) => {
            const i = flip(si)
            return (
              <SwiperSlide
                key={it.key}
                className="stack-slide"
                onClickCapture={(e) => {
                  // Antippen einer hinteren Karte holt sie nach vorne (statt ein Feld darin zu treffen)
                  if (si === sw.current?.activeIndex) return
                  e.preventDefault()
                  e.stopPropagation()
                  sw.current?.slideTo(si)
                }}
              >
                <div className={cx('stack-card log-card', it.className)}>
                  <div className={cx('stack-body', i === active && 'stack-body-front', i === active && overflow && 'stack-scroll')}>
                    {it.render(i === active)}
                  </div>
                </div>
                <span className="stack-dim" aria-hidden />
              </SwiperSlide>
            )
          })}
        </Swiper>
      )}
    </div>
  )
})
