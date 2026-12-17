import { setNativeScreenProtected } from './screen-security'

let routeSensitive = false
let overlayLocks = 0
let wanted = false
let applied = false
let draining: Promise<void> | null = null

function reconcile(): Promise<void> {
  wanted = routeSensitive || overlayLocks > 0
  if (draining) return draining
  if (applied === wanted) return Promise.resolve()
  draining = drain()
  return draining
}

async function drain(): Promise<void> {
  try {
    while (applied !== wanted) {
      const next = wanted
      try {
        await setNativeScreenProtected(next)
      } catch (error) {
        console.warn('Unable to update screen protection', error)
      }
      applied = next
    }
  } finally {
    draining = null
  }
}

export function setRouteSensitive(active: boolean): Promise<void> {
  routeSensitive = active
  return reconcile()
}

export function acquireSensitiveScreen(): () => Promise<void> {
  overlayLocks += 1
  void reconcile()
  let released = false
  return () => {
    if (released) return Promise.resolve()
    released = true
    overlayLocks = Math.max(0, overlayLocks - 1)
    return reconcile()
  }
}
