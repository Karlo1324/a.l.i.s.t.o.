const activeDocks = new WeakMap<HTMLElement, Set<HTMLElement>>()

function clearItem(item: HTMLElement) {
  item.style.removeProperty('--dock-lift')
  item.style.removeProperty('--dock-scale')
}

export function resetDockMotion(container: HTMLElement) {
  activeDocks.get(container)?.forEach(clearItem)
  activeDocks.delete(container)
}

export function applyDockMotion(container: HTMLElement, distances: Iterable<{ item: HTMLElement; distance: number }>, lift: number, scale: number) {
  const next = new Set<HTMLElement>()
  for (const { item, distance } of distances) {
    if (distance >= 1) continue
    const influence = (1 + Math.cos(Math.PI * Math.max(0, distance))) / 2
    item.style.setProperty('--dock-lift', `${-lift * influence}px`)
    item.style.setProperty('--dock-scale', `${1 + scale * influence}`)
    next.add(item)
  }
  activeDocks.get(container)?.forEach(item => { if (!next.has(item)) clearItem(item) })
  activeDocks.set(container, next)
}
