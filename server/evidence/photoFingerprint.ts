import { createHash } from 'node:crypto'

const size = 32
const basis = Array.from({ length: 8 }, (_, k) =>
  Array.from({ length: size }, (_, x) => Math.cos(Math.PI * (2 * x + 1) * k / (2 * size))))

// v1: separable DCT-II, row-major low 8x8 (including DC), strict median threshold.
function perceptualHash(pixels: Buffer): string {
  const rows = Array.from({ length: size }, (_, y) => basis.map(weights =>
    weights.reduce((sum, weight, x) => sum + weight * pixels[y * size + x], 0)))
  const coefficients = basis.flatMap(weights => basis.map((_, x) => {
    const value = weights.reduce((sum, weight, y) => sum + weight * rows[y][x], 0)
    return Math.abs(value) < 1e-8 ? 0 : value // suppress roundoff on uniform regions
  }))
  const sorted = [...coefficients].sort((a, b) => a - b)
  const median = (sorted[31] + sorted[32]) / 2
  return coefficients.map(value => value > median ? '1' : '0').join('')
}

export async function photoFingerprint(bytes: Buffer) {
  // A missing native dependency must not permanently mark a whole backfill as SHA-only.
  const { default: sharp } = await import('sharp')
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  let phash: string | null = null
  try {
    const pixels = await sharp(bytes, { limitInputPixels: 40_000_000, pages: 1 })
      .rotate().flatten({ background: 'white' }).greyscale()
      .resize(size, size, { fit: 'fill' }).raw().toBuffer()
    phash = perceptualHash(pixels)
  } catch {
    // Undecodable or oversized images still support exact matches.
  }
  return { sha256, phash, algorithm_version: 'v1' }
}
