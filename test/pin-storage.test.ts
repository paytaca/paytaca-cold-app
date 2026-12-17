import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = vi.hoisted(() => ({
  preferences: new Map<string, string>(),
  secure: new Map<string, string>()
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true }
}))

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: storage.preferences.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      storage.preferences.set(key, value)
    },
    remove: async ({ key }: { key: string }) => {
      storage.preferences.delete(key)
    },
    clear: async () => {
      storage.preferences.clear()
    }
  }
}))

vi.mock('capacitor-secure-storage-plugin', () => ({
  SecureStoragePlugin: {
    get: async ({ key }: { key: string }) => {
      const value = storage.secure.get(key)
      if (value === undefined) throw new Error('missing')
      return { value }
    },
    set: async ({ key, value }: { key: string; value: string }) => {
      storage.secure.set(key, value)
    },
    remove: async ({ key }: { key: string }) => {
      storage.secure.delete(key)
    }
  }
}))

vi.mock('@aparajita/capacitor-biometric-auth', () => ({
  BiometricAuth: {}
}))

import {
  clearAllAppStorage,
  getSecureVaultKey,
  getSetting,
  loadPinAttemptState,
  loadVaultFile,
  savePinAttemptState,
  setSecureVaultKey,
  setSetting
} from '../src/core/storage'

describe('PIN retry storage', () => {
  beforeEach(() => {
    storage.preferences.clear()
    storage.secure.clear()
  })

  it('persists lockout state and clears vault, Preferences and secure-storage key on wipe', async () => {
    storage.preferences.set('paytaca-cold.vault', JSON.stringify({ version: 2 }))
    await setSetting('theme', 'dark')
    await setSetting('active-wallet', 'wallet-id')
    await setSetting('biometric-enabled', 'true')
    await savePinAttemptState({ failedAttempts: 5, lockoutUntil: 123, lastObservedWallTime: 456 })
    await setSecureVaultKey('vault-key')

    expect(await loadVaultFile()).toMatchObject({ version: 2 })
    expect(await getSetting('theme')).toBe('dark')
    expect(await loadPinAttemptState()).toEqual({
      failedAttempts: 5,
      lockoutUntil: 123,
      lastObservedWallTime: 456
    })
    expect(await getSecureVaultKey()).toBe('vault-key')

    await clearAllAppStorage()

    expect(storage.preferences.size).toBe(0)
    expect(storage.secure.size).toBe(0)
    expect(await loadVaultFile()).toBeNull()
    expect(await getSetting('theme')).toBeNull()
    expect(await loadPinAttemptState()).toBeNull()
    expect(await getSecureVaultKey()).toBeNull()
  })
})
