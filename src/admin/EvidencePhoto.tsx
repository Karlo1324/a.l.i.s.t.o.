import { useState } from 'react'
import { Camera } from 'lucide-react'
import { cx } from '../lib/format'

export function EvidencePhoto({ src, alt = '', className, thumbnail = false, fit = thumbnail ? 'cover' : 'contain' }: {
  src?: string
  alt?: string
  className?: string
  thumbnail?: boolean
  fit?: 'cover' | 'contain'
}) {
  const [failed, setFailed] = useState<string>()
  const fallback = !src || failed === src

  return <div className={cx('grid shrink-0 place-items-center overflow-hidden rounded-[14px] border border-line bg-surface-2', className)}>
    {fallback ? <div className="flex flex-col items-center gap-2 p-1 text-center text-ink-3">
      <Camera size={thumbnail ? 17 : 22} aria-hidden="true" />
      {!thumbnail && <span className="text-xs">{src ? 'Photo unavailable' : 'No photo submitted'}</span>}
    </div> : <img src={src} alt={alt} loading={thumbnail ? 'lazy' : undefined} decoding="async" onError={() => setFailed(src)}
      className={cx('h-full w-full min-h-0', fit === 'cover' ? 'object-cover' : 'object-contain')} />}
  </div>
}
