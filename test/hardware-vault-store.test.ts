import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { WalletMetadata, WalletSecret } from '../src/core/wallet'
import type { HardwareSecurityCapabilities } from '../src/core/hardware-security'

const env = vi.hoisted(() => ({
  native: true,
  vaultFile: null as unknown,
  settings: new Map<string, string>(),
  pinState: null as unknown,
  secureKey: null as string | null,
  hardwareKey: null as string | null,
  protectCalls: [] as string[],
  unlockCalls: [] as string[],
  deleteHardwareCalls: 0,
  removeSecureCalls: 0,
  setSecureCalls: [] as string[],
  biometricAvailable: true,
  capabilities: {
    platform: 'android',
    storageTier: 'tee',
    biometricAvailable: true,
    deviceCredentialAvailable: true,
    hardwareBacked: true,
    bridgeAvailable: true
  } as HardwareSecurityCapabilities
}))

const themeMocks = vi.hoisted(() => ({
  calls: [] as string[],
  applied: true,
  deferred: false,
  pending: [] as Array<(applied: boolean) => void>
}))

const storageMocks = vi.hoisted(() => ({
  authenticateBiometric: vi.fn(async () => undefined),
  checkBiometrics: vi.fn(async () => ({
    available: env.biometricAvailable,
    label: 'Fingerprint'
  })),
  clearAllAppStorage: vi.fn(async () => {
    env.vaultFile = null
    env.settings.clear()
    env.pinState = null
    env.secureKey = null
    env.hardwareKey = null
  }),
  getSecureVaultKey: vi.fn(async () => env.secureKey),
  getSetting: vi.fn(async (key: string) => env.settings.get(key) ?? null),
  isNativePlatform: vi.fn(() => env.native),
  loadPinAttemptState: vi.fn(async () => env.pinState),
  loadVaultFile: vi.fn(async () => env.vaultFile),
  removeSecureVaultKey: vi.fn(async () => {
    env.removeSecureCalls++
    env.secureKey = null
  }),
  savePinAttemptState: vi.fn(async (state: unknown) => {
    env.pinState = state
  }),
  saveVaultFile: vi.fn(async (file: unknown) => {
    env.vaultFile = file
  }),
  setSecureVaultKey: vi.fn(async (key: string) => {
    env.setSecureCalls.push(key)
    env.secureKey = key
  }),
  setSetting: vi.fn(async (key: string, value: string) => {
    env.settings.set(key, value)
  })
}))

vi.mock('../src/core/storage', () => storageMocks)

vi.mock('../src/core/screen-security', () => ({
  setNativeNightMode: vi.fn((mode: string) => {
    themeMocks.calls.push(mode)
    if (themeMocks.deferred) {
      return new Promise<boolean>((resolve) => {
        themeMocks.pending.push(resolve)
      })
    }
    return Promise.resolve(themeMocks.applied)
  })
}))

vi.mock('../src/core/hardware-security', () => ({
  deleteHardwareVaultKey: vi.fn(async () => {
    env.deleteHardwareCalls++
    env.hardwareKey = null
  }),
  getHardwareSecurityCapabilities: vi.fn(async () => env.capabilities),
  hasHardwareVaultKey: vi.fn(async () => env.hardwareKey !== null),
  isHardwareVaultBridgeAvailable: vi.fn(
    () => env.native && env.capabilities.bridgeAvailable
  ),
  protectHardwareVaultKey: vi.fn(async (key: string) => {
    env.protectCalls.push(key)
    env.hardwareKey = key
  }),
  unlockHardwareVaultKey: vi.fn(async (reason: string) => {
    env.unlockCalls.push(reason)
    if (!env.hardwareKey) throw new Error('Hardware vault key is not available')
    return env.hardwareKey
  }),
  webFallbackCapabilities: () => ({
    platform: 'web',
    storageTier: 'web_fallback',
    biometricAvailable: false,
    deviceCredentialAvailable: false,
    hardwareBacked: false,
    bridgeAvailable: false
  })
}))

vi.mock('quasar', () => ({
  Dark: { set: vi.fn() }
}))

vi.mock('../src/core/psbt', () => ({
  signPsbtForWallets: vi.fn()
}))

const metadata: WalletMetadata = {
  id: 'wallet-1',
  name: 'Cold wallet',
  source: 'mnemonic',
  createdAt: 1,
  fingerprint: '00000000',
  derivationPath: "m/44'/145'/0'",
  xpub: 'xpub',
  bsms: 'bsms',
  firstAddress: 'bitcoincash:qtest'
}

const secret: WalletSecret = {
  kind: 'mnemonic',
  value: 'test mnemonic'
}

async function loadStore() {
  vi.resetModules()
  const { useWalletStore } = await import('../src/stores/wallet')
  return useWalletStore()
}

beforeEach(() => {
  setActivePinia(createPinia())
  env.native = true
  env.vaultFile = null
  env.settings.clear()
  env.pinState = null
  env.secureKey = null
  env.hardwareKey = null
  env.protectCalls.length = 0
  env.unlockCalls.length = 0
  env.deleteHardwareCalls = 0
  env.removeSecureCalls = 0
  env.setSecureCalls.length = 0
  themeMocks.calls.length = 0
  themeMocks.applied = true
  themeMocks.deferred = false
  themeMocks.pending.length = 0
  env.biometricAvailable = true
  env.capabilities = {
    platform: 'android',
    storageTier: 'tee',
    biometricAvailable: true,
    deviceCredentialAvailable: true,
    hardwareBacked: true,
    bridgeAvailable: true
  }
  storageMocks.authenticateBiometric.mockClear()
  storageMocks.clearAllAppStorage.mockClear()
})

describe('wallet hardware vault integration', () => {
  it('stores the biometric vault key through the native hardware wrapper', async () => {
    const store = await loadStore()
    await store.initialize()
    env.deleteHardwareCalls = 0

    await store.setupVault({ metadata, secret }, '123456', true)

    expect(env.protectCalls).toHaveLength(1)
    expect(env.protectCalls[0]).toBe(env.hardwareKey)
    expect(env.setSecureCalls).toHaveLength(0)
    expect(store.biometricEnabled).toBe(true)
    expect(store.hardwareVaultActive).toBe(true)
    expect(store.hardwareSecurity.storageTier).toBe('tee')
  })

  it('migrates a legacy biometric key after a successful PIN unlock', async () => {
    const store = await loadStore()
    await store.initialize()
    await store.setupVault({ metadata, secret }, '123456', true)
    const vaultKey = env.protectCalls[0]!
    env.hardwareKey = null
    env.secureKey = vaultKey
    env.protectCalls.length = 0

    store.lock()
    await store.unlockWithPin('123456')

    expect(env.protectCalls).toEqual([vaultKey])
    expect(env.hardwareKey).toBe(vaultKey)
    expect(env.secureKey).toBeNull()
    expect(store.locked).toBe(false)
  })

  it('unlocks with the hardware wrapper instead of the legacy secure key', async () => {
    const store = await loadStore()
    await store.initialize()
    await store.setupVault({ metadata, secret }, '123456', true)
    env.setSecureCalls.length = 0
    storageMocks.authenticateBiometric.mockClear()

    store.lock()
    await store.unlockWithBiometrics()

    expect(env.unlockCalls).toEqual(['Unlock Paytaca Cold'])
    expect(storageMocks.authenticateBiometric).not.toHaveBeenCalled()
    expect(store.locked).toBe(false)
    expect(store.hardwareVaultActive).toBe(true)
  })

  it('falls back to the legacy secure key when the hardware bridge is unavailable', async () => {
    const store = await loadStore()
    await store.initialize()
    await store.setupVault({ metadata, secret }, '123456', true)
    const vaultKey = env.protectCalls[0]!
    env.hardwareKey = null
    env.secureKey = vaultKey
    env.capabilities = { ...env.capabilities, bridgeAvailable: false }
    storageMocks.authenticateBiometric.mockClear()

    store.lock()
    await store.unlockWithBiometrics()

    expect(storageMocks.authenticateBiometric).toHaveBeenCalledWith('Unlock Paytaca Cold')
    expect(store.locked).toBe(false)
    expect(store.hardwareVaultActive).toBe(false)
  })

  it('removes the hardware wrapper when biometric unlock is disabled', async () => {
    const store = await loadStore()
    await store.initialize()
    await store.setupVault({ metadata, secret }, '123456', true)
    env.deleteHardwareCalls = 0

    await store.setBiometricEnabled(false)

    expect(env.deleteHardwareCalls).toBe(1)
    expect(env.hardwareKey).toBeNull()
    expect(store.biometricEnabled).toBe(false)
    expect(store.hardwareVaultActive).toBe(false)
  })

  it('syncs each selected theme mode once and retries after a failed sync', async () => {
    const store = await loadStore()
    await store.initialize()
    expect(themeMocks.calls).toEqual(['dark'])

    await store.setTheme('light')
    store.applyTheme()
    await store.setTheme('light')
    await store.setTheme('system')
    expect(themeMocks.calls).toEqual(['dark', 'light', 'system'])

    await store.setTheme('dark')
    await store.setTheme('dark')
    expect(themeMocks.calls).toEqual(['dark', 'light', 'system', 'dark'])

    themeMocks.applied = false
    await store.setTheme('light')
    expect(themeMocks.calls).toEqual(['dark', 'light', 'system', 'dark', 'light'])
    await Promise.resolve()

    themeMocks.applied = true
    store.applyTheme()
    expect(themeMocks.calls).toEqual(['dark', 'light', 'system', 'dark', 'light', 'light'])
    await Promise.resolve()

    store.applyTheme()
    expect(themeMocks.calls).toEqual(['dark', 'light', 'system', 'dark', 'light', 'light'])
  })

  it('ignores a stale native theme failure after a newer request', async () => {
    const store = await loadStore()
    themeMocks.deferred = true
    await store.initialize()
    await store.setTheme('light')
    expect(themeMocks.calls).toEqual(['dark', 'light'])
    expect(themeMocks.pending).toHaveLength(2)

    themeMocks.pending[0]!(false)
    await Promise.resolve()
    store.applyTheme()
    expect(themeMocks.calls).toEqual(['dark', 'light'])

    themeMocks.pending[1]!(true)
    await Promise.resolve()
    store.applyTheme()
    expect(themeMocks.calls).toEqual(['dark', 'light'])
  })
})
