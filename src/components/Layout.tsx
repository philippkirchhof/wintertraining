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

// Eigene, schlichte Icons: Uhr (Heute), Tagebuch, Kurve, Person, Punkte
const tabs = [
  { to: '/', label: 'Heute', icon: icon('M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18M12 7v5l3 2'), end: true },
  { to: '/verlauf', label: 'Verlauf', icon: icon('M6 4h12v16H6zM9 8h6M9 12h6M9 16h3') },
  { to: '/fortschritt', label: 'Fortschritt', icon: icon('M4 19h16M5 15l4-5l4 3l6-7') },
  { to: '/koerper', label: 'Körper', icon: icon('M12 3a3 3 0 1 1 0 6a3 3 0 0 1 0-6M6 21v-5a6 6 0 0 1 12 0v5') },
  { to: '/mehr', label: 'Mehr', icon: icon('M5 12h.01M12 12h.01M19 12h.01') },
]

export function Layout() {
  const { pathname, search } = useLocation()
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
      {/* Ebene 2: klassische Tab-Leiste unten */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 bg-[rgba(9,13,13,0.86)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto flex max-w-2xl px-1">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cx(
                  'flex min-h-[3.75rem] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-mint shadow-[inset_0_2px_0_var(--mint)]' : 'text-slate-400',
                )
              }
            >
              {t.icon}
              {t.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
