import { cx } from '../../lib/format'

export function PageSkeleton({ layout = 'list', label = 'Loading page…', className }: {
  layout?: 'dashboard' | 'list' | 'map' | 'form'
  label?: string
  className?: string
}) {
  const bar = 'rounded bg-ink/10'
  return (
    <div role="status" className={cx('p-4', className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse">
        <div className="space-y-2">
          <div className={cx(bar, 'h-7 w-40 max-w-full')} />
          <div className={cx(bar, 'h-3 w-60 max-w-full')} />
        </div>
        {layout === 'dashboard' && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map(i => <div key={i} className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <div className={cx(bar, 'h-3 w-20 max-w-full')} />
              <div className={cx(bar, 'h-7 w-12')} />
            </div>)}
          </div>
        )}
        {layout === 'map' ? (
          <div className="h-[55vh] rounded-xl border border-line bg-surface-2" />
        ) : (
          <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
            {Array.from({ length: layout === 'form' ? 3 : 5 }, (_, i) => (
              <div key={i} className={cx(bar, 'h-10', layout === 'form' && i === 2 && 'w-1/2')} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
