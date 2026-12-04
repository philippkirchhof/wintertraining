import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Suspense, useEffect } from 'react'
import { cx } from './ui'
import { ErrorBoundary } from './ErrorBoundary'
import { rememberRoute } from '../lib/lastRoute'

const tabs = [
  { to: '/', label: 'Heute', icon: '◎', end: true },
  { to: '/verlauf', label: 'Verlauf', icon: '☰' },
  { to: '/fortschritt', label: 'Fortschritt', icon: '↗' },
  { to: '/koerper', label: 'Körper', icon: '⚖' },
  { to: '/mehr', label: 'Mehr', icon: '⋯' },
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
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-28">
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<div className="p-8 text-center text-slate-500">Lade …</div>}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-2xl">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                cx(
                  'flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium',
                  isActive ? 'text-accent-600 dark:text-accent-400' : 'text-slate-500 dark:text-slate-400',
                )
              }
            >
              <span className="text-xl leading-none" aria-hidden>
                {t.icon}
              </span>
              {t.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
