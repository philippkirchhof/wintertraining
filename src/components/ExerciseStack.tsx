import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import { EffectCreative, Mousewheel } from 'swiper/modules'
import type { Swiper as SwiperType } from 'swiper'
import 'swiper/css'
import 'swiper/css/effect-creative'
import { cx } from './ui'

/**
 * Hinweis: centeredSlides ist mit EffectCreative in vertikaler Richtung fehlerhaft (Swiper verschiebt
 * den Wrapper waagerecht). Die vordere Karte wird deshalb über das Polster oben/unten mittig gesetzt.
 *
 * Übungskarten als vertikaler Kartenstapel (Swiper, EffectCreative).
 * Swiper übernimmt Wischen, Trägheit, Einrasten und die Lage der Karten; React erfährt erst nach
 * dem Einrasten (slideChangeTransitionEnd), welche Karte vorne liegt.
 * Glas bleibt scharf: keine opacity/filter auf den Slides, abgedunkelt wird über Swipers Schatten-Ebene.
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
const PEEK = 44 // so viel Platz bleibt oben und unten für die Nachbarkarten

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
  const [active, setActive] = useState(initial)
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
      slideTo: (i: number) => sw.current?.slideTo(i),
      next: () => sw.current?.slideNext(),
    }),
    [],
  )

  const fast = reduceMotion()

  return (
    <div ref={box} className="exercise-stack relative -mx-4" style={{ height: h || undefined }}>
      {h > 0 && (
        <Swiper
          modules={[EffectCreative, Mousewheel]}
          direction="vertical"
          effect="creative"
          className="h-full"
          style={{ paddingTop: PEEK, paddingBottom: PEEK }}
          initialSlide={initial}
          slidesPerView={1}
          speed={fast ? 0 : 380}
          mousewheel={{ forceToAxis: true, thresholdDelta: 20 }}
          noSwiping
          noSwipingSelector="input, textarea, select, label"
          touchStartPreventDefault={false}
          longSwipesRatio={0.3}
          resizeObserver={false}
          updateOnWindowResize={false}
          watchSlidesProgress
          creativeEffect={{
            limitProgress: 2,
            shadowPerProgress: true,
            prev: { translate: [0, '-88%', -120], rotate: [fast ? 0 : 8, 0, 0], opacity: 1, shadow: true },
            next: { translate: [0, '88%', -120], rotate: [fast ? 0 : -8, 0, 0], opacity: 1, shadow: true },
          }}
          onSwiper={(s) => {
            sw.current = s
          }}
          onTransitionEnd={(s) => {
            // erst nach dem Einrasten: welche Karte liegt vorne
            if (s.activeIndex === activeRef.current) return
            activeRef.current = s.activeIndex
            setActive(s.activeIndex)
            navigator.vibrate?.(8)
            cb.current(s.activeIndex)
          }}
        >
          {items.map((it, i) => (
            <SwiperSlide
              key={it.key}
              className="stack-slide"
              onClickCapture={(e) => {
                // Antippen einer hinteren Karte holt sie nach vorne (statt ein Feld darin zu treffen)
                if (i === sw.current?.activeIndex) return
                e.preventDefault()
                e.stopPropagation()
                sw.current?.slideTo(i)
              }}
            >
              <div className={cx('stack-card log-card', it.className)}>
                <div className={cx('stack-body', i === active && 'stack-body-front')}>{it.render(i === active)}</div>
              </div>
            </SwiperSlide>
          ))}
        </Swiper>
      )}
    </div>
  )
})
