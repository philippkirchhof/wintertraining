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

// Eigene, schlichte Icons: Zifferblatt (Rotation), Tagebuch, Kurve, Waage, Raster
const tabs = [
  { to: '/', label: 'Heute', icon: icon('M12 3a9 9 0 1 1 0 18a9 9 0 0 1 0-18M12 3v4M12 12l3.5-2'), end: true },
  { to: '/verlauf', label: 'Verlauf', icon: icon('M6 4h12v16H6zM9 8h6M9 12h6M9 16h3') },
  { to: '/fortschritt', label: 'Fortschritt', icon: icon('M4 19h16M5 15l4-5l4 3l6-7') },
  { to: '/koerper', label: 'Körper', icon: icon('M5 7h14l-1.5 12h-11zM9 7a3 3 0 0 1 6 0M12 12l1.5-2') },
  { to: '/mehr', label: 'Mehr', icon: icon('M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z') },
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
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-32">
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<div className="p-8 text-center text-slate-500">Lade …</div>}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
      <nav className="fixed inset-x-3 z-30 mx-auto max-w-md" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 8px)' }}>
        <div className="flex rounded-[1.75rem] bg-white/80 p-1.5 shadow-[0_8px_30px_-12px_rgba(11,18,28,0.35)] ring-1 ring-slate-200/80 backdrop-blur-xl dark:bg-slate-900/80 dark:ring-white/10">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cx(
                  'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.35rem] text-[11px] font-semibold transition-colors',
                  isActive ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950' : 'text-slate-500 dark:text-slate-400',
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
