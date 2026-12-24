import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Camera, Minus, Plus, X } from 'lucide-react'
import { cacheUploadedProfilePhoto, getCachedProfilePhoto, loadProfilePhoto } from '../lib/profilePhotoCache'

import { loadPhotoSource, MAX_REPORT_PHOTO_BYTES } from '../lib/reportPhoto'

const maxBytes = MAX_REPORT_PHOTO_BYTES
const targetBytes = 500_000

const cropSize = 320

type Photo = { url: string; image: HTMLImageElement }

export function ProfilePhotoEditor({ token, name, size = 72, compact = false }: {
  token: string
  name: string
  size?: number
  compact?: boolean
  inverse?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const [url, setUrl] = useState('')
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    const cached = getCachedProfilePhoto(token)
    if (cached) setUrl(cached)
    void loadProfilePhoto(token).then(photoUrl => {
      if (active) setUrl(photoUrl || '')
    }).catch(error => {
      if (active && !cached) setMessage(error instanceof Error ? error.message : 'Could not load your profile photo.')
    })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    if (!photo) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) closeEditor() }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [photo, busy])

  function closeEditor() {
    setPhoto(current => {
      if (current) URL.revokeObjectURL(current.url)
      return null
    })
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const source = await loadPhotoSource(file)
      setPhoto(current => { if (current) URL.revokeObjectURL(current.url); return source })
      setZoom(1)
      setPan({ x: 0, y: 0 })
      setMessage('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not read that image.')
    }
  }

  function imageGeometry() {
    if (!photo) return { width: cropSize, height: cropSize, x: 0, y: 0 }
    const scale = Math.max(cropSize / photo.image.naturalWidth, cropSize / photo.image.naturalHeight) * zoom
    const width = photo.image.naturalWidth * scale
    const height = photo.image.naturalHeight * scale
    const x = (cropSize - width) / 2 + pan.x
    const y = (cropSize - height) / 2 + pan.y
    return { width, height, x, y }
  }

  function clampPan(x: number, y: number, zoomLevel = zoom) {
    if (!photo) return { x, y }
    const scale = Math.max(cropSize / photo.image.naturalWidth, cropSize / photo.image.naturalHeight) * zoomLevel
    const width = photo.image.naturalWidth * scale
    const height = photo.image.naturalHeight * scale
    const baseX = (cropSize - width) / 2
    const baseY = (cropSize - height) / 2
    return {
      x: Math.max(cropSize - width - baseX, Math.min(-baseX, x)),
      y: Math.max(cropSize - height - baseY, Math.min(-baseY, y)),
    }
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!photo) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    setPan(clampPan(drag.panX + event.clientX - drag.x, drag.panY + event.clientY - drag.y))
  }

  function endDrag() { dragRef.current = null }

  function setZoomLevel(value: number) {
    setZoom(value)
    setPan(current => clampPan(current.x, current.y, value))
  }

  async function savePhoto() {
    if (!photo || busy) return
    setBusy(true)
    setMessage('')
    try {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Your browser could not prepare the photo.')
      const geometry = imageGeometry()
      let dimension = 1024
      let quality = 0.88
      let blob: Blob | null = null
      for (let attempt = 0; attempt < 14; attempt++) {
        canvas.width = dimension
        canvas.height = dimension
        context.clearRect(0, 0, dimension, dimension)
        context.drawImage(photo.image, geometry.x / cropSize * dimension, geometry.y / cropSize * dimension, geometry.width / cropSize * dimension, geometry.height / cropSize * dimension)
        blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
        if (blob && blob.size <= targetBytes) break
        if (quality > 0.4) quality = Math.max(0.4, quality - 0.12)
        else dimension = Math.max(256, Math.round(dimension * 0.8))
      }
      if (!blob?.size || blob.type !== 'image/jpeg') throw new Error('Could not compress this image. Please choose another photo.')
      if (blob.size >= maxBytes) throw new Error('Could not reduce the image enough. Please choose another photo.')
      const response = await fetch('/api/profile-photo?action=upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
        body: blob, cache: 'no-store',
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || typeof result?.url !== 'string') throw new Error(result?.message || 'Could not upload your profile photo.')
      setUrl(result.url)
      void cacheUploadedProfilePhoto(token, result.url).then(setUrl).catch(() => {})
      setMessage('Profile photo saved.')
      closeEditor()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not upload your profile photo.')
    } finally {
      setBusy(false)
    }
  }

  const initials = name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase() || '?'
  const geometry = imageGeometry()
  return <div className="min-w-0">
    <div className={compact ? 'flex items-center' : 'flex items-center gap-3'}>
      <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} aria-label={`Change profile photo for ${name}`} className="group relative grid shrink-0 place-items-center overflow-hidden rounded-2xl border border-line-2 bg-surface-2 font-semibold text-ink-2 transition hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60" style={{ width: size, height: size }}>
        {url ? <img src={url} alt={`${name} profile`} className="absolute inset-0 h-full w-full object-cover" /> : <span className="text-2xl">{initials}</span>}
        <span className="absolute right-1 bottom-1 grid size-6 place-items-center rounded-full bg-surface text-ink shadow-sm ring-1 ring-line"><Camera size={13} /></span>
      </button>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={choosePhoto} />
      {!compact && <div className="min-w-0">
        <p className="text-sm font-semibold">Profile picture</p>
        <p className="mt-0.5 text-xs text-ink-3">JPEG, PNG, or WebP · under 4 MB</p>
        <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="mt-1 text-xs font-semibold text-accent hover:underline disabled:opacity-50">{url ? 'Change photo' : 'Add photo'}</button>
      </div>}
    </div>
    {message && <p role="status" className="mt-1 text-xs text-ink-2">{message}</p>}
    {/* Glass cards are containing blocks for fixed children, so the dialog must sit outside them. */}
    {photo && createPortal(<div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy) closeEditor() }}>
      <section role="dialog" aria-modal="true" aria-labelledby="profile-photo-title" className="w-full max-w-md rounded-2xl bg-surface p-5 text-ink shadow-2xl">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div><h2 id="profile-photo-title" className="text-lg font-semibold">Adjust profile photo</h2><p className="text-xs text-ink-3">Drag to position · zoom to crop</p></div>
          <button type="button" disabled={busy} onClick={closeEditor} aria-label="Close photo editor" className="rounded-lg p-2 hover:bg-surface-2 disabled:opacity-50"><X size={18} /></button>
        </header>
        <div className="relative mx-auto overflow-hidden rounded-xl bg-black touch-none" style={{ width: 'min(100%, 320px)', aspectRatio: '1' }} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
          <img src={photo.url} alt="Photo crop preview" draggable={false} className="pointer-events-none absolute max-w-none select-none" style={{ width: `${geometry.width / cropSize * 100}%`, height: `${geometry.height / cropSize * 100}%`, left: `${geometry.x / cropSize * 100}%`, top: `${geometry.y / cropSize * 100}%` }} />
        </div>
        <div className="mx-auto mt-4 flex max-w-xs items-center gap-3"><Minus size={16} /><input aria-label="Zoom" type="range" min="1" max="3" step="0.01" value={zoom} onChange={event => setZoomLevel(Number(event.target.value))} className="w-full accent-accent" /><Plus size={16} /></div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={closeEditor} className="rounded-lg border border-line-2 px-4 py-2 text-sm font-medium disabled:opacity-50">Cancel</button><button type="button" disabled={busy} onClick={() => void savePhoto()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-60">{busy ? 'Saving…' : 'Save photo'}</button></div>
      </section>
    </div>, inputRef.current?.closest('.staff-workspace') ?? document.body)}
  </div>
}
