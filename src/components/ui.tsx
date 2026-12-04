import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react'
import { Link, useNavigate } from 'react-router-dom'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx('rounded-[1.25rem] bg-surface p-4 shadow-card dark:ring-1 dark:ring-hairline', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-[1.05rem] font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'

const variants: Record<Variant, string> = {
  primary: 'bg-accent-600 text-white active:bg-accent-700',
  secondary: 'bg-slate-200/70 text-ink active:bg-slate-300 dark:bg-white/[0.07] dark:active:bg-white/[0.12]',
  ghost: 'bg-transparent text-accent-600 active:bg-slate-200 dark:text-accent-400 dark:active:bg-slate-800',
  danger: 'bg-red-600 text-white active:bg-red-700',
  // Hauptaktion in Pistenplan-Tinte: Navy auf Schnee, Schnee auf Nacht
  success: 'bg-ink text-ground shadow-[0_8px_20px_-10px_rgba(14,42,71,0.6)] active:opacity-90',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'hoverable inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-transform active:scale-[0.98] disabled:opacity-40',
        size === 'sm' && 'min-h-10 px-3 text-sm',
        size === 'md' && 'min-h-12 px-4',
        size === 'lg' && 'min-h-14 px-5 text-lg',
        variants[variant],
        className,
      )}
    />
  )
}

export function LinkButton({ to, variant = 'primary', className, children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cx(
        'hoverable inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-semibold active:scale-[0.98]',
        variants[variant],
        className,
      )}
    >
      {children}
    </Link>
  )
}

export function Field({ label, children, hint, className }: { label: ReactNode; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1', className)}>
      <span className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</span>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'min-h-12 w-full rounded-xl border border-hairline bg-surface px-3 text-base text-ink tabular outline-none placeholder:text-slate-400 focus:border-accent-500 focus:ring-2 focus:ring-accent-500/25 dark:bg-white/[0.05]'

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputClass, props.className)} />
}

/** Zahlenfeld, das leere Eingaben als undefined zurückgibt und Komma akzeptiert */
export function NumberInput({
  value,
  onChange,
  placeholder,
  step,
  className,
  suffix,
  min,
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  placeholder?: string
  step?: number
  className?: string
  suffix?: string
  min?: number
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value).replace('.', ','))
  useEffect(() => {
    const parsed = text === '' ? undefined : Number(text.replace(',', '.'))
    if (parsed !== value) setText(value === undefined || Number.isNaN(value) ? '' : String(value).replace('.', ','))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <div className={cx('relative', className)}>
      <input
        inputMode={step && step < 1 ? 'decimal' : 'numeric'}
        value={text}
        placeholder={placeholder}
        min={min}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9,.-]/g, '')
          setText(t)
          if (t === '' || t === '-') return onChange(undefined)
          const n = Number(t.replace(',', '.'))
          if (!Number.isNaN(n)) onChange(n)
        }}
        className={cx(inputClass, suffix && 'pr-12')}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-slate-500">{suffix}</span>}
    </div>
  )
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  className?: string
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)} className={cx(inputClass, 'appearance-auto', className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  className?: string
}) {
  return (
    <div className={cx('flex gap-1 rounded-2xl bg-slate-200/70 p-1 dark:bg-white/[0.06]', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-10 flex-1 rounded-xl px-2 text-sm font-semibold transition-colors',
            value === o.value ? 'bg-surface text-ink shadow-card dark:bg-white/[0.14]' : 'text-ink-soft',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Rating({ value, onChange, labels }: { value?: number; onChange: (v: number) => void; labels?: [string, string] }) {
  return (
    <div>
      <div className="flex gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={cx(
              'min-h-12 flex-1 rounded-xl text-lg font-bold',
              value === n ? 'bg-accent-600 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
            )}
          >
            {n}
          </button>
        ))}
      </div>
      {labels && (
        <div className="mt-1 flex justify-between text-xs text-slate-500">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
        </div>
      )}
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-[1.1rem] bg-surface p-3 shadow-card dark:ring-1 dark:ring-hairline">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="font-display text-2xl leading-tight">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  )
}

export function Badge({
  children,
  color = 'slate',
  className,
}: {
  children: ReactNode
  color?: 'slate' | 'blue' | 'orange' | 'green' | 'purple' | 'red' | 'yellow'
  className?: string
}) {
  const colors = {
    slate: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    blue: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300',
    orange: 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-300',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
    purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
    yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/50 dark:text-yellow-300',
  }
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold', colors[color], className)}>{children}</span>
}

export function Alert({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'success' }) {
  const tones = {
    info: 'bg-sky-50 text-sky-900 ring-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:ring-sky-900',
    warn: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-900',
    success: 'bg-emerald-50 text-emerald-900 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-900',
  }
  return <div className={cx('rounded-xl p-3 text-sm ring-1', tones[tone])}>{children}</div>
}

export function PageHeader({ title, back, action, subtitle }: { title: string; back?: boolean | string; action?: ReactNode; subtitle?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <>
      <header data-no-draft className="pt-safe sticky top-0 z-20 -mx-4 bg-ground/85 px-4 backdrop-blur-xl">
        <div className="relative flex min-h-12 items-center gap-2">
          {/* Kleiner Titel erscheint erst, wenn die große Überschrift weggescrollt ist */}
          <span className="collapse-bar pointer-events-none absolute inset-x-14 truncate text-center text-[1.05rem] font-bold">{title}</span>
          {back && (
            <button
              type="button"
              aria-label="Zurück"
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
              className="-ml-2 flex h-12 w-12 items-center justify-center rounded-xl text-2xl text-accent-600 active:bg-slate-200 dark:text-accent-400 dark:active:bg-slate-800"
            >
              ‹
            </button>
          )}
          <span className="flex-1" />
          {action}
        </div>
      </header>
      <div className="collapse-title mt-1 mb-5">
        {subtitle && <div className="mb-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</div>}
        <h1 className="font-display line-clamp-2 text-[2.5rem] leading-[0.95]">{title}</h1>
      </div>
    </>
  )
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div data-no-draft className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="pb-safe max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] bg-surface p-5 shadow-xl sm:rounded-[1.75rem] dark:ring-1 dark:ring-hairline"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="h-10 w-10 rounded-full text-xl text-slate-500 active:bg-slate-200 dark:active:bg-slate-800"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">{children}</div>
}

export const fmtNum = (n: number | undefined, digits = 0) =>
  n === undefined || Number.isNaN(n) ? '–' : n.toLocaleString('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

export const fmtHours = (h: number) => {
  const total = Math.round(h * 60)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} h`
}
