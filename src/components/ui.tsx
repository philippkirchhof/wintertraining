import { Backdrop, BlendBackdrop, type BlendHandle, type BlendLayer } from './Backdrop'
import { Icon } from './icons'
import { memo, useEffect, useState, type CSSProperties, type RefObject, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx('rounded-xl bg-surface p-4 shadow-card', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="font-sans text-[1.05rem] font-semibold tracking-[-0.01em]">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'

const variants: Record<Variant, string> = {
  // Creme ist die Hauptaktion, Smaragd markiert Links und Fortschritt
  primary: 'key-mint active:brightness-95',
  secondary: 'key text-ink active:brightness-125',
  ghost: 'bg-transparent text-mint active:bg-white/[0.06]',
  danger: 'bg-danger text-[#1d0705] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] active:brightness-95',
  success: 'key-mint active:brightness-95',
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
        'hoverable inline-flex items-center justify-center gap-2 rounded-xl font-semibold press disabled:opacity-40',
        size === 'sm' && 'min-h-11 px-3 text-sm',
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
      className={cx('hoverable inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 font-semibold press', variants[variant], className)}
    >
      {children}
    </Link>
  )
}

export function Field({ label, children, hint, className }: { label: ReactNode; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1', className)}>
      <span className="field-label text-sm font-medium text-ink-soft">{label}</span>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'well min-h-12 w-full rounded-xl px-3 text-base text-ink tabular outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-mint/40'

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
    <div className={cx('well flex gap-1 rounded-xl p-1', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold transition-colors', value === o.value ? 'key text-ink' : 'text-ink-soft')}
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
            className={cx('min-h-12 flex-1 rounded-xl text-lg font-bold', value === n ? 'key-mint' : 'key text-ink-soft')}
          >
            {n}
          </button>
        ))}
      </div>
      {labels && (
        <div className="mt-1 flex justify-between text-[13px] text-slate-500">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
        </div>
      )}
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl bg-surface p-3 shadow-card">
      <div className="text-[13px] text-slate-500">{label}</div>
      <div className="font-display text-[1.75rem] leading-tight">{value}</div>
      {sub && <div className="text-[13px] text-slate-500">{sub}</div>}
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
    slate: 'bg-white/[0.08] text-ink-soft',
    blue: 'bg-z2/15 text-z2',
    orange: 'bg-effort/15 text-effort',
    green: 'bg-mint/15 text-mint',
    purple: 'bg-gym/15 text-gym',
    red: 'bg-danger/15 text-danger',
    yellow: 'bg-warn/15 text-warn',
  }
  return <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold', colors[color], className)}>{children}</span>
}

/** Hinweis: Tönung plus Icon statt Seitenbalken (Impeccable) */
export function Alert({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'success' }) {
  const tones = {
    info: { box: 'bg-z2/[0.1] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--z2)_28%,transparent)]', icon: 'text-z2', name: 'info' as const },
    warn: { box: 'bg-warn/[0.1] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--warn)_28%,transparent)]', icon: 'text-warn', name: 'alert' as const },
    success: { box: 'bg-mint/[0.1] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--mint)_28%,transparent)]', icon: 'text-mint', name: 'check' as const },
  }[tone]
  return (
    <div className={cx('flex gap-2.5 rounded-lg p-3 text-sm leading-snug text-ink', tones.box)}>
      <Icon name={tones.name} size={18} className={cx('mt-px shrink-0', tones.icon)} />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export type Tone = 'gym' | 'easy' | 'long' | 'hard' | 'calm'

/** Ebene 0: Polarlicht hinter dem Kopf eines Screens, Farbe = Einheitstyp */
export const Aurora = memo(function Aurora({
  tone = 'calm',
  height,
  accent,
  seedKey,
  subtle,
  blend,
  children,
}: {
  /** Karussell-Hintergrund: zwei Ebenen, die beim Wischen live überblenden (statt der Welle) */
  blend?: { ref: RefObject<BlendHandle | null>; initial: BlendLayer }
  tone?: Tone
  height?: number | string
  /** überschreibt die Hauptfarbe der Punkte, z. B. mit der Farbe der gewählten Einheit */
  accent?: string
  /** bestimmt die Anordnung der Punkte */
  seedKey?: string
  /** gedämpft für Unterseiten, damit die Überschrift ruhig steht */
  subtle?: boolean
  children?: ReactNode
}) {
  return (
    <div
      aria-hidden
      className={cx('aurora -mx-4', `tone-${tone}`, subtle && 'aurora-subtle')}
      style={
        {
          ...(height ? { '--aurora-h': typeof height === 'number' ? `${height}px` : height } : {}),
          ...(accent ? { '--l1': accent } : {}),
        } as CSSProperties
      }
    >
      {blend ? <BlendBackdrop ref={blend.ref} initial={blend.initial} /> : <Backdrop seedKey={seedKey ?? tone} colorKey={`${tone}|${accent ?? ''}`} />}
      {children}
    </div>
  )
})

export function BackButton({ to }: { to?: boolean | string }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      aria-label="Zurück"
      onClick={() => (typeof to === 'string' ? navigate(to) : navigate(-1))}
      className="key press -ml-1 flex h-11 w-11 items-center justify-center rounded-xl text-ink"
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M15 6l-6 6l6 6" />
      </svg>
    </button>
  )
}

export function PageHeader({
  title,
  back,
  action,
  subtitle,
  tone = 'calm',
}: {
  title: string
  back?: boolean | string
  action?: ReactNode
  subtitle?: ReactNode
  /** Farbe des Lichts hinter der Überschrift */
  tone?: Tone
}) {
  return (
    <>
      <Aurora tone={tone} height={340} subtle />
      <header data-no-draft className="pt-safe sticky top-0 z-20 -mx-4 px-4">
        <div className="collapse-bg pointer-events-none absolute inset-0 bg-ground/85 backdrop-blur-xl" />
        <div className="relative flex min-h-14 items-center gap-2">
          {/* Kleiner Titel erscheint erst, wenn die große Überschrift weggescrollt ist */}
          <span className="collapse-bar pointer-events-none absolute inset-x-14 truncate text-center text-[1.05rem] font-semibold">{title}</span>
          {back && <BackButton to={back} />}
          <span className="flex-1" />
          {action}
        </div>
      </header>
      <div className="collapse-title relative mt-6 mb-6 [container-type:inline-size]">
        {subtitle && <div className="mb-2 text-sm font-medium text-ink-soft">{subtitle}</div>}
        <h1 className="font-display line-clamp-2 text-[clamp(3rem,16cqw,4.6rem)] leading-[0.86] font-extrabold [font-stretch:66%]">{title}</h1>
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
  // Portal: das Blatt liegt immer über Tab-Leiste und Glas-Ebenen
  return createPortal(
    <div data-no-draft className="modal-scrim fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="modal-sheet sheet pb-safe max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[18px] px-5 pt-2.5 pb-5 sm:rounded-[18px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-8 rounded-sm bg-white/25" aria-hidden />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-sans text-lg font-semibold tracking-[-0.01em]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Schließen" className="key press grid h-11 w-11 place-items-center rounded-xl text-ink-soft">
            <Icon name="close" size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="well rounded-xl p-6 text-center text-sm text-slate-500">{children}</div>
}

export const fmtNum = (n: number | undefined, digits = 0) =>
  n === undefined || Number.isNaN(n) ? '–' : n.toLocaleString('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

export const fmtHours = (h: number) => {
  const total = Math.round(h * 60)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} h`
}
