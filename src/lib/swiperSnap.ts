import type { Swiper as SwiperType } from 'swiper'

/**
 * freeMode mit sticky rastet bei einem langsamen Wisch ohne Schwung auf der nächstgelegenen Karte ein:
 * ein kurzer Wisch bliebe dann auf derselben Karte. Hier genügt schon ein Fünftel des Kartenabstands
 * in Wischrichtung, damit ein kurzer Wisch genau eine Karte weiterblättert (wie ohne freeMode).
 */
export function shortSwipeAdvances(s: SwiperType, ratio = 0.2) {
  const orig = s.slideToClosest.bind(s)
  s.slideToClosest = (speed?: number, runCallbacks?: boolean, internal?: boolean) =>
    orig(speed, runCallbacks, internal, s.swipeDirection === 'prev' ? 1 - ratio : ratio)
}
