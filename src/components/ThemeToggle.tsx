import { Moon, Sun } from 'lucide-react'
import { useStore } from '../store'
import { cx } from '../lib/format'

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { dark, setTheme } = useStore()
  return (
    <button
      type="button"
      onClick={event => setTheme(dark ? 'light' : 'dark', event.currentTarget)}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cx('theme-toggle flex items-center justify-center rounded-full bg-surface text-ink-2 transition hover:text-ink', compact ? 'relative h-9 w-9 shrink-0 border before:absolute before:-inset-1 border-[var(--line-2)]' : 'h-10 w-10 shadow-card ring-1 ring-line')}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}
