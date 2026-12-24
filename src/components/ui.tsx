import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ComponentPropsWithRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, CircleCheck, CircleExclamationPoint, Info, Search, Sparkles, X, type LucideIcon } from 'lucide-react'
import logo from '../assets/logo.svg'
import { CATEGORIES, PRIORITIES, ROLES, STATUSES, type Category, type Priority, type Role, type Status } from '../data/meta'
import { cx } from '../lib/format'
import { useDialogFocus } from '../lib/useDialogFocus'
import { useStore } from '../store'

/* ---------- Brand ---------- */

export function LogoMark({ size = 36 }: { size?: number }) {
  return <img src={logo} alt="A.L.I.S.T.O. logo" width={size} height={size} className="shrink-0" draggable={false} />
}

/* ---------- Pills & badges ---------- */

const badgeMeta = { ...STATUSES, ...PRIORITIES }
const tint = (c: string, pct = 14) => `color-mix(in srgb, ${c} ${pct}%, transparent)`
const ink = (c: string) => `color-mix(in srgb, ${c} 55%, var(--ink))`

export function IncidentBadge({ value }: { value: Status | Priority }) {
  const { label, color } = badgeMeta[value]
  return <span className="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: tint(color), color: ink(color) }}>{label}</span>
}

export function StatusPill({ status, size = 'md' }: { status: Status; size?: 'sm' | 'md' }) {
  const s = STATUSES[status]
  return (
    <span
      className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold', size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs')}
      style={{ background: tint(s.color), color: ink(s.color) }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  )
}

export function PriorityPill({ priority, size = 'md' }: { priority?: Priority; size?: 'sm' | 'md' }) {
  if (!priority) return <span className="text-xs text-ink-3">Unset</span>
  const p = PRIORITIES[priority]
  const bars = { critical: 4, high: 3, medium: 2, low: 1 }[priority]
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap font-semibold', size === 'sm' ? 'text-[11px]' : 'text-xs')} style={{ color: ink(p.color) }}>
      <span className="flex items-end gap-[2px]">
        {[1, 2, 3, 4].map((b) => (
          <span key={b} className="w-[3px] rounded-full" style={{ height: 4 + b * 2, background: b <= bars ? p.color : 'var(--line-2)' }} />
        ))}
      </span>
      {p.label}
    </span>
  )
}

export function RolePill({ role }: { role: Role }) {
  const r = ROLES[role]
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: tint(r.color, 12), color: ink(r.color) }}>
      {r.label}
    </span>
  )
}

export function CategoryIcon({ category, size = 40, rounded = 'xl' }: { category: Category; size?: number; rounded?: 'xl' | 'full' }) {
  const c = CATEGORIES[category]
  const Icon = c.icon
  return (
    <span
      data-category={category}
      className={cx('category-icon relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-blue-soft text-blue', rounded === 'full' ? 'rounded-full' : '')}
      style={{ width: size, height: size, borderRadius: rounded === 'xl' ? size * 0.28 : undefined }}
    >
      <Icon className="category-icon-glyph relative" size={size * 0.5} strokeWidth={2} />
    </span>
  )
}

export function CategoryTag({ category }: { category: Category }) {
  const c = CATEGORIES[category]
  const Icon = c.icon
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-ink-2">
      <Icon size={14} style={{ color: c.color }} />
      {c.label}
    </span>
  )
}

export function AIBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#7c5cff]/14 to-[#3b6ef0]/14 px-2 py-0.5 text-[11px] font-semibold text-[#6a4cf0] dark:text-[#b4a4ff]">
      <Sparkles size={12} />
      {compact ? 'AI suggestion' : 'AI suggestion · needs human verification'}
    </span>
  )
}

/* ---------- Buttons ---------- */

type BtnVariant = 'primary' | 'secondary' | 'tinted' | 'ghost' | 'danger' | 'danger-tinted' | 'plain'
export function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; icon?: LucideIcon; iconRight?: LucideIcon; loading?: boolean }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-accent text-accent-ink hover:brightness-110',
    secondary: 'bg-surface text-ink ring-1 ring-line-2 hover:bg-surface-2',
    tinted: 'bg-blue-soft text-blue hover:brightness-[.97] dark:hover:brightness-125',
    ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
    danger: 'bg-danger text-white hover:brightness-110',
    'danger-tinted': 'bg-danger-soft text-danger hover:brightness-[.97] dark:hover:brightness-125',
    plain: 'text-blue hover:opacity-80',
  }
  const s = { sm: 'min-h-9 px-3.5 text-sm gap-1.5 rounded-xl', md: 'min-h-11 px-4 text-base gap-2 rounded-[14px]', lg: 'min-h-[52px] px-5 text-base gap-2 rounded-[14px]' }[size]
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx('inline-flex select-none items-center justify-center font-semibold transition-all duration-150 active:scale-[0.97] disabled:opacity-45 disabled:active:scale-100', v[variant], s, className)}
    >
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : Icon && <Icon size={size === 'lg' ? 20 : size === 'sm' ? 15 : 17} strokeWidth={2.2} />}
      {children}
      {IconRight && <IconRight size={size === 'lg' ? 20 : 16} strokeWidth={2.2} />}
    </button>
  )
}

export function IconButton({ icon: Icon, label, badge, className, size = 40, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; badge?: number | boolean; size?: number }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx('relative inline-flex shrink-0 items-center justify-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink active:scale-95', className)}
      style={{ width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.48)} strokeWidth={2} />
      {badge ? (
        <span className="absolute right-1 top-1 flex min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-4 text-white ring-2 ring-[var(--surface)]">
          {typeof badge === 'number' ? badge : ''}
        </span>
      ) : null}
    </button>
  )
}

/* ---------- Surfaces ---------- */

/* ---------- Controls ---------- */

export function Segmented<T extends string>({ options, value, onChange, size = 'md', className, full }: { options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T, button: HTMLButtonElement) => void; size?: 'sm' | 'md'; className?: string; full?: boolean }) {
  return (
    <div role="group" className={cx('inline-flex gap-1 rounded-2xl border border-line bg-surface-2 p-1', full && 'flex w-full', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          data-val={o.value}
          aria-pressed={value === o.value}
          onClick={event => onChange(o.value, event.currentTarget)}
          className={cx('relative z-[1] flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-semibold transition-colors', size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm', full && 'flex-1', value === o.value ? 'bg-surface text-accent shadow-card' : 'text-ink-2 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Checkbox({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className={cx('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[6px] transition disabled:cursor-not-allowed disabled:opacity-50', checked ? 'bg-accent text-accent-ink' : 'ring-1 ring-line-2 ring-inset hover:ring-ink-3')}
    >
      {checked && <Check size={13} strokeWidth={3} />}
    </button>
  )
}

export function Chip({ active, onClick, children, color, icon: Icon, className }: { active?: boolean; onClick?: () => void; children: ReactNode; color?: string; icon?: LucideIcon; className?: string }) {
  return (
    <button
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition active:scale-95',
        active ? 'bg-accent text-accent-ink' : 'bg-surface text-ink-2 ring-1 ring-line-2 hover:text-ink',
        className,
      )}
    >
      {Icon && <Icon size={14} style={{ color: active ? undefined : color }} />}
      {!Icon && color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  )
}

export function Avatar({ name, size = 36, src, className }: { name: string; size?: number; src?: string; className?: string }) {
  const initials = name
    .replace(/^(Kgd\.|Hon\.|Engr\.|Teacher)\s/, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
  const hues = ['#1f4fd1', '#0ea5b7', '#8b5cf6', '#ef8a2b', '#22a06b', '#e5372a', '#5b8def', '#b0683f']
  const h = hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length]
  return src ? (
    <img src={src} alt={name} className={cx('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', className)} style={{ width: size, height: size, fontSize: size * 0.38, background: tint(h, 16), color: ink(h) }}>
      {initials}
    </span>
  )
}

/* ---------- Inputs ---------- */

export function Field({ label, hint, children, error }: { label?: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-sm font-semibold text-head">{label}</span>}
      {children}
      {error ? <span className="mt-1.5 block text-xs font-medium text-danger">{error}</span> : hint && <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

export function TextInput({ icon: Icon, className, right, ...rest }: ComponentPropsWithRef<'input'> & { icon?: LucideIcon; right?: ReactNode }) {
  return (
    <div className={cx('flex min-h-[52px] items-center gap-2.5 rounded-[14px] border border-line-2 bg-surface-2 px-3.5 transition focus-within:border-blue focus-within:ring-1 focus-within:ring-blue', className)}>
      {Icon && <Icon size={18} className="shrink-0 text-ink-3" />}
      <input {...rest} className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none" />
      {right}
    </div>
  )
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cx('w-full resize-none rounded-[14px] border border-line-2 bg-surface-2 px-3.5 py-3 text-base leading-relaxed text-ink outline-none transition placeholder:text-ink-3 focus:border-blue focus:ring-1 focus:ring-blue focus-visible:outline-none', props.className)}
    />
  )
}

export function SearchField({ value, onChange, placeholder = 'Search', className, kbd }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; kbd?: string }) {
  return (
    <div className={cx('flex h-[52px] items-center gap-2 rounded-[14px] border border-line-2 bg-surface-2 px-3.5 transition focus-within:border-blue focus-within:ring-1 focus-within:ring-blue', className)}>
      <Search size={16} className="shrink-0 text-ink-3" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-3 focus-visible:outline-none" />
      {value ? (
        <button onClick={() => onChange('')} className="rounded-full bg-ink-3/40 p-0.5 text-surface" aria-label="Clear search">
          <X size={11} strokeWidth={3} />
        </button>
      ) : (
        kbd && <kbd className="rounded-md bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-ink-3 ring-1 ring-line">{kbd}</kbd>
      )}
    </div>
  )
}

/* ---------- Overlays ---------- */

export function Modal({ open, onClose, title, subtitle, children, footer, width = 520, icon }: { open: boolean; onClose: () => void; title?: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number; icon?: ReactNode }) {
  const panel = useDialogFocus(open)
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [open, onClose])
  if (!open) return null
  const inWorkspace = Boolean(document.querySelector('.staff-workspace'))
  return createPortal(
    <div className={cx('fixed inset-0 z-[100] flex items-center justify-center p-4', inWorkspace && 'ops-modal-root')}>
      <div className="ops-modal-backdrop absolute inset-0 animate-fade-in bg-[#060d1f]/35 backdrop-blur-[6px]" onClick={onClose} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} className="ops-modal-panel relative flex max-h-[90vh] w-full animate-pop flex-col overflow-hidden rounded-[26px] bg-surface shadow-pop outline-none" style={{ maxWidth: width }}>
        {title && (
          <div className="ops-modal-header flex items-start gap-3 px-6 pt-6 pb-2">
            {icon}
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="ops-modal-title text-[19px] font-bold tracking-tight">{title}</h2>
              {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
            </div>
            <IconButton icon={X} label="Close" size={32} onClick={onClose} className="-mt-1 -mr-2 bg-surface-2" />
          </div>
        )}
        <div className="ops-modal-body min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="ops-modal-footer flex items-center justify-end gap-2 border-t border-line bg-surface-2/50 px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Toaster() {
  const { toasts } = useStore()
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-28 z-[200] flex flex-col items-center gap-2 lg:bottom-6">
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? CircleCheck : t.tone === 'danger' ? CircleExclamationPoint : Info
        return (
          <div key={t.id} className="glass-strong pointer-events-auto flex max-w-[92%] animate-slide-up items-center gap-2.5 rounded-full py-2.5 pr-5 pl-3.5 text-sm font-semibold shadow-float ring-1 ring-line">
            <Icon size={18} className={t.tone === 'success' ? 'text-success' : t.tone === 'danger' ? 'text-danger' : 'text-accent'} />
            {t.message}
          </div>
        )
      })}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-2 text-ink-3">
        <Icon size={26} />
      </span>
      <div className="text-[17px] font-semibold">{title}</div>
      {body && <p className="mt-1 max-w-xs text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ProgressBar({ value, color = 'var(--accent)', className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cx('h-1.5 overflow-hidden rounded-full bg-surface-3', className)}>
      <div className="h-full rounded-full transition-all duration-700 ease-out" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  )
}

export { tint, ink }
