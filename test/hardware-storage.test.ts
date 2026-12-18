import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  preferences: new Map<string, string>(),
  secure: new Map<string, string>(),
  hardwareDeletes: 0
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true }
}))

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({
      value: state.preferences.get(key) ?? null
    }),
    set: async ({ key, value }: { key: string; value: string }) => {
      state.preferences.set(key, value)
    },
    remove: async ({ key }: { key: string }) => {
      state.preferences.delete(key)
    },
    clear: async () => {
      state.preferences.clear()
    }
  }
}))

vi.mock('@aparajita/capacitor-biometric-auth', () => ({
  BiometricAuth: {
    checkBiometry: async () => ({ isAvailable: false, biometryType: 0 }),
    authenticate: async () => undefined
  }
}))

vi.mock('capacitor-secure-storage-plugin', () => ({
  SecureStoragePlugin: {
    get: async ({ key }: { key: string }) => {
      const value = state.secure.get(key)
      if (value === undefined) throw new Error('missing')
      return { value }
    },
    set: async ({ key, value }: { key: string; value: string }) => {
      state.secure.set(key, value)
    },
    remove: async ({ key }: { key: string }) => {
      state.secure.delete(key)
    }
  }
}))

vi.mock('../src/core/hardware-security', () => ({
  deleteHardwareVaultKey: async () => {
    state.hardwareDeletes++
  }
}))

import { clearAllAppStorage, setSecureVaultKey } from '../src/core/storage'

beforeEach(() => {
  state.preferences.clear()
  state.secure.clear()
  state.hardwareDeletes = 0
})

describe('hardware vault wipe', () => {
  it('removes the native hardware wrapper together with the vault and legacy key', async () => {
    state.preferences.set('paytaca-cold.vault', '{"v":2}')
    state.preferences.set('paytaca-cold.pin-attempt', '{"failedAttempts":10}')
    state.preferences.set('paytaca-cold.setting.biometric-enabled', 'true')
    await setSecureVaultKey('legacy-key')

    await clearAllAppStorage()

    expect(state.hardwareDeletes).toBe(1)
    expect(state.preferences.size).toBe(0)
    expect(state.secure.size).toBe(0)
  })
})
