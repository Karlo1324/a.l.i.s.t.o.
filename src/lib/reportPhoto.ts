export const MAX_REPORT_PHOTO_BYTES = 4_000_000

export async function loadPhotoSource(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo.')
  }
  if (!file.size) throw new Error('This photo is empty.')
  if (file.size > 32_000_000) throw new Error('Choose a photo of at most 32 MB.')
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const starts = (bytes: number[], offset = 0) => bytes.every((byte, i) => header[offset + i] === byte)
  const valid = file.type === 'image/jpeg' ? starts([255, 216, 255])
    : file.type === 'image/png' ? starts([137, 80, 78, 71, 13, 10, 26, 10])
    : starts([82, 73, 70, 70]) && starts([87, 69, 66, 80], 8)
  if (!valid) throw new Error('The file does not match its image type.')
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Could not read that image.'))
      image.src = url
    })
    const pixels = image.naturalWidth * image.naturalHeight
    if (!pixels || pixels > 64_000_000) throw new Error('Choose a photo of at most 64 megapixels.')
    return { image, url }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

export async function prepareReportPhoto(file: File): Promise<Blob> {
  const { image, url } = await loadPhotoSource(file)
  const canvas = document.createElement('canvas')
  try {
    const longest = Math.max(image.naturalWidth, image.naturalHeight)
    for (let edge = Math.min(1600, longest); edge >= 1; edge = Math.floor(edge / 1.5)) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * edge / longest))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * edge / longest))
      const context = canvas.getContext('2d')
      if (!context) break
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.72))
      if (blob?.type === 'image/jpeg' && blob.size > 0 && blob.size < MAX_REPORT_PHOTO_BYTES) return blob
    }
    throw new Error('Could not compress this photo.')
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}
