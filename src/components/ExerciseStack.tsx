import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import { EffectCreative, Mousewheel } from 'swiper/modules'
import type { Swiper as SwiperType } from 'swiper'
import 'swiper/css'
import 'swiper/css/effect-creative'
import { cx } from './ui'

/**
 * Übungskarten als vertikaler Stapel (Swiper, EffectCreative).
 * Nach oben wischen: die vordere Karte hebt sich, kippt nach hinten weg und blendet früh und weich aus;
 * die nächste kommt von unten aus dem Stapel nach vorne. Nach unten wischen holt die vorige zurück.
 * Die kommenden Übungen liegen gestaffelt dahinter und schauen unten hervor.
 * Swiper übernimmt Wischen, Mitgehen mit dem Finger, Einrasten und die Lage der Karten; React erfährt erst
 * nach dem Einrasten (transitionEnd), welche Karte vorne liegt.
 * Kleiner Zusatz zu Swiper: im progress-Handler (gecachte Refs, nur opacity) blendet die weggewischte Karte
 * schon bis Progress 0,6 aus, die Stapelkarten werden je Stufe abgedunkelt.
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
const TOP = 6
const PEEK = 40 // Platz unten, in dem der Stapel der kommenden Übungen hervorschaut
const PEEK_SMALL = 24 // dasselbe auf kleinen Bildschirmen
const DEPTH = 3 // so viele Karten des Stapels sind sichtbar
const FADE = 0.6 // bei diesem Fortschritt ist die weggewischte Karte ganz ausgeblendet

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
/** Stapelhöhen, unter denen die Karten kompakter werden (gemessen: ab ~300 px passt alles normal) */
const FIT_TIGHT = 330
const FIT_TIGHTER = 295
/** kleinste Stapelhöhe; darunter scrollt die Seite statt die Karten unter den Timer zu schieben */
const MIN_H = 260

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
  // passt der Stapel nicht über den Pausen-Timer, bekommt die Seite unten Platz, damit man ihn ganz darüber scrollen kann
  const [short, setShort] = useState(0)
  const [active, setActive] = useState(initial)
  // pro Karte die Elemente, die der progress-Handler anfasst (nicht in jedem Frame suchen)
  const parts = useRef(new Map<Element, { card: HTMLElement | null; dim: HTMLElement | null; last: string }>())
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
      const fit = Math.round(bottom - top)
      setH(Math.max(MIN_H, fit))
      // Polster = Strecke vom Timer bis zum Bildschirmrand: dann lässt sich die Seite genau um den fehlenden Platz hochscrollen
      setShort(fit < MIN_H && timer ? Math.round(window.innerHeight - timer.getBoundingClientRect().top + RESERVE) : 0)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(document.documentElement)
    // auch wenn sich der Kopf darüber ändert (Schrift geladen, Zeile umgebrochen): neu messen
    const page = box.current?.parentElement
    if (page) for (const el of page.children) if (el !== box.current) ro.observe(el)
    document.fonts?.ready.then(measure)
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
    <div
      ref={box}
      className="exercise-stack relative -mx-4"
      // wenig Platz: Karten rücken zusammen (kleinere Abstände und Ziffern), damit sich nie etwas überlappt
      data-fit={h && h < FIT_TIGHTER ? 'tighter' : h && h < FIT_TIGHT ? 'tight' : undefined}
      style={{ height: h || undefined, marginBottom: short || undefined }}
    >
      {h > 0 && (
        <Swiper
          modules={[EffectCreative, Mousewheel]}
          direction="vertical"
          effect="creative"
          className="h-full"
          style={{ padding: `${TOP}px ${SIDE}px ${h < 420 ? PEEK_SMALL : PEEK}px` }}
          initialSlide={initial}
          slidesPerView={1}
          speed={fast ? 0 : 360}
          followFinger
          threshold={4}
          touchRatio={1}
          resistanceRatio={0.6}
          longSwipesRatio={0.25}
          longSwipesMs={250}
          mousewheel={{ forceToAxis: true, thresholdDelta: 20 }}
          noSwiping
          noSwipingSelector="textarea, select"
          touchStartPreventDefault={false}
          resizeObserver={false}
          updateOnWindowResize={false}
          watchSlidesProgress
          grabCursor
          creativeEffect={{
            limitProgress: DEPTH,
            // weggewischte Karte: hebt sich, kippt nach hinten weg (die Deckkraft steuert der Handler unten)
            prev: { translate: [0, '-38%', -260], rotate: [fast ? 0 : -14, 0, 0], scale: 0.88, opacity: 1 },
            // kommende Übungen: gestaffelt dahinter, schauen unten hervor
            next: { translate: [0, '14%', -90], scale: 0.94, opacity: 1 },
          }}
          onSwiper={(s) => {
            sw.current = s
          }}
          onSetTranslate={(s) => {
            for (const el of s.slides) {
              let c = parts.current.get(el)
              if (!c)
                parts.current.set(el, (c = { card: el.querySelector<HTMLElement>('.stack-card'), dim: el.querySelector<HTMLElement>('.stack-dim'), last: '' }))
              const p = (el as HTMLElement & { progress?: number }).progress ?? 0
              // Swiper: p > 0 = schon vorbei (nach oben weggewischt), p < 0 = kommt noch (Stapel unten)
              const op = p > 0 ? Math.min(1, Math.max(0, 1 - p / FADE)) : 1
              const vis = p < -(DEPTH + 0.2) || op === 0 ? 'hidden' : ''
              const key = `${op.toFixed(2)}|${vis}`
              if (key !== c.last) {
                c.last = key
                // Deckkraft an der Karte selbst: die Slide-Deckkraft setzt Swiper in jedem Frame
                if (c.card) c.card.style.opacity = op === 1 ? '' : op.toFixed(2)
                el.style.visibility = vis
                el.style.willChange = vis ? '' : 'transform'
              }
              if (c.dim) c.dim.style.opacity = (Math.min(Math.max(-p, 0), DEPTH) * 0.25).toFixed(2)
            }
          }}
          onSetTransition={(s, d) => {
            // Ausblenden und Abdunkeln laufen beim Einrasten im selben Takt wie die Bewegung
            for (const el of s.slides) {
              const c = parts.current.get(el)
              for (const x of [c?.card, c?.dim]) {
                if (!x) continue
                x.style.transitionProperty = 'opacity'
                x.style.transitionDuration = `${d}ms`
              }
            }
          }}
          onTransitionEnd={(s) => {
            // erst nach dem Einrasten: welche Karte liegt vorne
            const i = s.activeIndex
            if (i === activeRef.current) return
            activeRef.current = i
            setActive(i)
            navigator.vibrate?.(8)
            cb.current(i)
          }}
        >
          {items.map((it, i) => {
            return (
              <SwiperSlide
                key={it.key}
                className="stack-slide"
                onClickCapture={(e) => {
                  // Antippen des Stapelrands holt die Karte nach vorne (statt ein Feld darin zu treffen)
                  if (i === sw.current?.activeIndex) return
                  e.preventDefault()
                  e.stopPropagation()
                  sw.current?.slideTo(i)
                }}
              >
                <div className={cx('stack-card log-card', it.className)}>
                  <div className={cx('stack-body', i === active && 'stack-body-front')}>{it.render(i === active)}</div>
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
