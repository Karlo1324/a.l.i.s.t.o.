// Ribbon from the Android app header: lines fan out on the left, dip, then pinch and cross as they rise.
const LINES = Array.from({ length: 13 }, (_, index) => {
  const offset = index / 6 - 1 // -1 to 1 across the ribbon
  const points = Array.from({ length: 41 }, (_, step) => {
    const x = step / 40
    const y = 50 + 26 * Math.sin(2 * Math.PI * (x - .02) / 1.24) + offset * 22 * (1 - x / .74)
    return `${(x * 100).toFixed(1)},${y.toFixed(2)}`
  })
  return { points: points.join(' '), opacity: .5 - Math.abs(offset) * .32 }
})

export function WaveLines({ className }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="#fff" className={className}>
    {LINES.map((line, index) => <polyline key={index} points={line.points} strokeOpacity={line.opacity} strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
  </svg>
}
