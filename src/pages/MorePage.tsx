import { Link } from 'react-router-dom'
import { PageHeader } from '../components/ui'

const items = [
  { to: '/ftp', icon: '⚡', title: 'FTP & Zonen', sub: 'FTP-Tests, Zonentabelle, Rechner' },
  { to: '/phasen', icon: '📅', title: 'Phasen & Entlastung', sub: 'Trainingsblöcke und Entlastungswochen' },
  { to: '/vorlagen', icon: '📋', title: 'Workouts & Vorlagen', sub: 'Rad-Workouts (.zwo), Gym-Vorlagen' },
  { to: '/timer', icon: '⏱', title: 'Timer', sub: 'Satzpause und Core-Countdown' },
  { to: '/eintragen?context=extra', icon: '➕', title: 'Zusatzeinheit eintragen', sub: 'Zählt nicht für die Rotation' },
  { to: '/einstellungen', icon: '⚙️', title: 'Einstellungen', sub: 'Backup, CSV, Rotation, Zurücksetzen' },
]

export default function MorePage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Mehr" />
      <ul className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        {items.map((it) => (
          <li key={it.to} className="border-b border-slate-200 last:border-0 dark:border-slate-800">
            <Link to={it.to} className="flex min-h-16 items-center gap-4 px-4 py-3 active:bg-slate-100 dark:active:bg-slate-800">
              <span className="text-2xl" aria-hidden>
                {it.icon}
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{it.title}</span>
                <span className="block text-sm text-slate-500">{it.sub}</span>
              </span>
              <span className="text-slate-400">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
