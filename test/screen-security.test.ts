import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  native: false,
  available: false,
  platform: 'android',
  calls: [] as boolean[],
  nightCalls: [] as string[],
  failNight: false
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => core.native,
    isPluginAvailable: () => core.available,
    getPlatform: () => core.platform
  },
  registerPlugin: () => ({
    setScreenProtected: async (options: { enabled: boolean }) => {
      core.calls.push(options.enabled)
      return { enabled: options.enabled, supported: true }
    },
    setNightMode: async (options: { mode: string }) => {
      if (core.failNight) throw new Error('unavailable')
      core.nightCalls.push(options.mode)
      return { mode: options.mode, supported: true }
    }
  })
}))

import { setNativeNightMode, setNativeScreenProtected } from '../src/core/screen-security'

beforeEach(() => {
  core.native = false
  core.available = false
  core.platform = 'android'
  core.calls.length = 0
  core.nightCalls.length = 0
  core.failNight = false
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

  it('syncs the Android app night mode only when the native plugin is available', async () => {
    expect(await setNativeNightMode('dark')).toBe(true)
    expect(core.nightCalls).toEqual([])

    core.native = true
    core.available = true
    core.platform = 'ios'
    expect(await setNativeNightMode('dark')).toBe(true)
    expect(core.nightCalls).toEqual([])

    core.platform = 'android'
    expect(await setNativeNightMode('light')).toBe(true)
    expect(await setNativeNightMode('system')).toBe(true)
    expect(core.nightCalls).toEqual(['light', 'system'])

    core.failNight = true
    expect(await setNativeNightMode('dark')).toBe(false)
  })
})
