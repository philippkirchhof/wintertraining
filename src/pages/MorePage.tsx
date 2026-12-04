import { Link } from 'react-router-dom'
import { PageHeader } from '../components/ui'
import { Icon, type IconName } from '../components/icons'

const items = [
  { to: '/ftp', icon: 'bolt' as IconName, title: 'FTP & Zonen', sub: 'FTP-Tests, Zonentabelle, Rechner' },
  { to: '/phasen', icon: 'calendar' as IconName, title: 'Phasen & Entlastung', sub: 'Trainingsblöcke und Entlastungswochen' },
  { to: '/vorlagen', icon: 'list' as IconName, title: 'Workouts & Vorlagen', sub: 'Rad-Workouts (.zwo), Gym-Vorlagen' },
  { to: '/timer', icon: 'timer' as IconName, title: 'Timer', sub: 'Satzpause und Core-Countdown' },
  { to: '/eintragen?context=extra', icon: 'plus' as IconName, title: 'Zusatzeinheit eintragen', sub: 'Zählt nicht für die Rotation' },
  { to: '/einstellungen', icon: 'gear' as IconName, title: 'Einstellungen', sub: 'Backup, CSV, Rotation, Zurücksetzen' },
]

export default function MorePage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Mehr" />
      <ul className="overflow-hidden rounded-[1.25rem] bg-surface shadow-card dark:ring-1 dark:ring-hairline">
        {items.map((it) => (
          <li key={it.to} className="border-b border-hairline last:border-0">
            <Link to={it.to} className="flex min-h-16 items-center gap-4 px-4 py-3 active:bg-slate-100 dark:active:bg-slate-800">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-ink dark:bg-white/[0.07]">
                <Icon name={it.icon} />
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{it.title}</span>
                <span className="block text-sm text-slate-500">{it.sub}</span>
              </span>
              <Icon name="chevron" size={18} className="text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
