import { describe, expect, it } from 'vitest'
import { updateNavScrollState, type NavScrollState } from 'src/core/nav-scroll'

describe('updateNavScrollState', () => {
  it('stays visible near the top of the page', () => {
    let state: NavScrollState = { hidden: false, anchorY: 0 }
    for (const y of [-10, 0, 10, 24]) {
      state = updateNavScrollState({ scrollY: y, maxScrollY: 800, state })
      expect(state.hidden).toBe(false)
    }
  })

  it('hides on gradual downward scroll past threshold and reveals on upward reversal', () => {
    let state: NavScrollState = { hidden: false, anchorY: 0 }

    // Gradual downward scroll (2px increments) past topRevealY (24) + deltaThreshold (8)
    for (let y = 2; y <= 32; y += 2) {
      state = updateNavScrollState({ scrollY: y, maxScrollY: 800, state })
    }
    expect(state.hidden).toBe(true)

    // Continuing down keeps nav hidden and advances anchor
    state = updateNavScrollState({ scrollY: 300, maxScrollY: 800, state })
    expect(state).toEqual({ hidden: true, anchorY: 300 })

    // Sub-threshold upward jitter stays hidden
    state = updateNavScrollState({ scrollY: 295, maxScrollY: 800, state })
    expect(state.hidden).toBe(true)

    // Crossing upward threshold from furthest point (300 -> 292) reveals nav
    state = updateNavScrollState({ scrollY: 292, maxScrollY: 800, state })
    expect(state).toEqual({ hidden: false, anchorY: 292 })
  })

  it('ignores iOS bottom overscroll bounce when snapping back to maxScrollY', () => {
    let state: NavScrollState = { hidden: true, anchorY: 500 }

    // Overscroll past bottom (maxScrollY = 500, scrollY = 530), then snap back to 500
    state = updateNavScrollState({ scrollY: 530, maxScrollY: 500, state })
    expect(state).toEqual({ hidden: true, anchorY: 500 })

    state = updateNavScrollState({ scrollY: 500, maxScrollY: 500, state })
    expect(state).toEqual({ hidden: true, anchorY: 500 })
  })
})
