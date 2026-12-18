export interface NavScrollState {
  hidden: boolean;
  anchorY: number;
}

export interface NavScrollInput {
  scrollY: number;
  maxScrollY: number;
  state: NavScrollState;
  topRevealY?: number;
  deltaThreshold?: number;
}

/**
 * Compute bottom-nav visibility from scroll position.
 * Tracks the furthest point in the active direction so slow scrolling works
 * while ignoring sub-threshold jitter and iOS overscroll bounce.
 */
export function updateNavScrollState({
  scrollY,
  maxScrollY,
  state,
  topRevealY = 24,
  deltaThreshold = 8
}: NavScrollInput): NavScrollState {
  const safeMax = Math.max(0, maxScrollY)
  const clampedY = Math.min(Math.max(0, scrollY), safeMax)

  if (clampedY <= topRevealY) {
    return { hidden: false, anchorY: clampedY }
  }

  const delta = clampedY - state.anchorY
  if (state.hidden && delta > 0) {
    return { hidden: true, anchorY: clampedY }
  }
  if (!state.hidden && delta < 0) {
    return { hidden: false, anchorY: clampedY }
  }
  if (Math.abs(delta) < deltaThreshold) {
    return state
  }

  return {
    hidden: delta > 0,
    anchorY: clampedY
  }
}
