import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  native: false,
  available: false,
  calls: [] as boolean[]
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => core.native,
    isPluginAvailable: () => core.available
  },
  registerPlugin: () => ({
    setScreenProtected: async (options: { enabled: boolean }) => {
      core.calls.push(options.enabled)
      return { enabled: options.enabled, supported: true }
    }
  })
}))

import { setNativeScreenProtected } from '../src/core/screen-security'

beforeEach(() => {
  core.native = false
  core.available = false
  core.calls.length = 0
})

describe('screen security bridge', () => {
  it('is a no-op on web and when the native plugin is unavailable', async () => {
    await setNativeScreenProtected(true)
    core.native = true
    await setNativeScreenProtected(true)
    expect(core.calls).toEqual([])
  })

  it('calls the native plugin when available', async () => {
    core.native = true
    core.available = true
    await setNativeScreenProtected(true)
    await setNativeScreenProtected(false)
    expect(core.calls).toEqual([true, false])
  })
})
