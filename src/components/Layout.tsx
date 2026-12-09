import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { cx } from './ui'
import { ErrorBoundary } from './ErrorBoundary'
import { rememberRoute } from '../lib/lastRoute'

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)

// Eigene, schlichte Icons: Uhr (Heute), Tagebuch, Kurve, Person, Raster
const tabs = [
  { to: '/', label: 'Heute', icon: icon('M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18M12 7v5l3 2'), end: true },
  { to: '/verlauf', label: 'Verlauf', icon: icon('M6 4h12v16H6zM9 8h6M9 12h6M9 16h3') },
  { to: '/fortschritt', label: 'Fortschritt', icon: icon('M4 19h16M5 15l4-5l4 3l6-7') },
  { to: '/koerper', label: 'Körper', icon: icon('M12 3a3 3 0 1 1 0 6a3 3 0 0 1 0-6M6 21v-5a6 6 0 0 1 12 0v5') },
  { to: '/mehr', label: 'Mehr', icon: icon('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z') },
]

export function Layout() {
  const { pathname, search } = useLocation()
  const active = tabs.findIndex((t) => (t.end ? pathname === t.to : pathname === t.to || pathname.startsWith(t.to + '/')))
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  // Aktuellen Screen merken, damit die App nach dem Neuladen dort weitermacht
  useEffect(() => {
    rememberRoute(pathname + search)
  }, [pathname, search])
  return (
    <div className="relative isolate mx-auto min-h-dvh max-w-2xl overflow-x-clip px-4 pb-32">
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<div className="p-8 text-center text-slate-500">Lade …</div>}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
      {/* Ebene 2: schwebende, einfarbige Tab-Leiste aus dunklem Glas; die helle Fläche gleitet zum aktiven Tab */}
      <nav className="tabbar" aria-label="Hauptnavigation">
        <div className="tabbar-row">
          {active >= 0 && <span className="tabbar-glow" aria-hidden style={{ transform: `translateX(${active * 100}%)` }} />}
          {tabs.map((t, i) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              onClick={() => {
                if (i !== active) navigator.vibrate?.(6)
              }}
              className={({ isActive }) => cx('tabbar-item', isActive && 'is-active')}
            >
              {t.icon}
              <span>{t.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
