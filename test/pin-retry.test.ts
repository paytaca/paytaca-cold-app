import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createVault } from '../src/core/vault'
import { importMnemonicWallet } from '../src/core/wallet'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

const memory = vi.hoisted(() => {
  const prefs = new Map<string, string>()
  let secureKey: string | null = null
  return {
    prefs,
    getSecureKey: () => secureKey,
    setSecureKey: (value: string | null) => {
      secureKey = value
    },
    reset: () => {
      prefs.clear()
      secureKey = null
    }
  }
})

vi.mock('quasar', () => ({
  Dark: { set: vi.fn() }
}))

vi.mock('src/core/screen-security', () => ({
  setNativeNightMode: vi.fn(async () => true)
}))

vi.mock('src/core/storage', () => ({
  authenticateBiometric: vi.fn(async () => undefined),
  checkBiometrics: vi.fn(async () => ({ available: false, label: 'Biometrics' })),
  clearAllAppStorage: vi.fn(async () => {
    memory.prefs.clear()
    memory.setSecureKey(null)
  }),
  getSecureVaultKey: vi.fn(async () => memory.getSecureKey()),
  getSetting: vi.fn(async (key: string) => memory.prefs.get(`setting.${key}`) ?? null),
  isNativePlatform: vi.fn(() => false),
  loadPinAttemptState: vi.fn(async () => {
    const raw = memory.prefs.get('pin-attempt')
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }),
  loadVaultFile: vi.fn(async () => {
    const raw = memory.prefs.get('vault')
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }),
  removeSecureVaultKey: vi.fn(async () => {
    memory.setSecureKey(null)
  }),
  savePinAttemptState: vi.fn(async (state: unknown) => {
    memory.prefs.set('pin-attempt', JSON.stringify(state))
  }),
  saveVaultFile: vi.fn(async (file: unknown) => {
    memory.prefs.set('vault', JSON.stringify(file))
  }),
  setSecureVaultKey: vi.fn(async (value: string) => {
    memory.setSecureKey(value)
  }),
  setSetting: vi.fn(async (key: string, value: string) => {
    memory.prefs.set(`setting.${key}`, value)
  })
}))

import { PinAttemptError, useWalletStore } from '../src/stores/wallet'

async function seedVault(attemptState: {
  failedAttempts: number
  lockoutUntil: number
  lastObservedWallTime: number
}): Promise<{ walletId: string }> {
  const wallet = importMnemonicWallet('Cold', MNEMONIC)
  const { file } = await createVault(
    {
      wallets: [wallet.metadata],
      secrets: { [wallet.metadata.id]: wallet.secret }
    },
    '123456'
  )
  memory.prefs.set('vault', JSON.stringify(file))
  memory.prefs.set('setting.active-wallet', wallet.metadata.id)
  memory.prefs.set('setting.biometric-enabled', 'true')
  memory.prefs.set('setting.theme', 'dark')
  memory.prefs.set('pin-attempt', JSON.stringify(attemptState))
  memory.setSecureKey('secure-vault-key')
  return { walletId: wallet.metadata.id }
}

describe('wallet store PIN retries', () => {
  beforeEach(() => {
    memory.reset()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('persists failed attempts and the backoff lockout before returning an invalid PIN error', async () => {
    const now = Date.now()
    await seedVault({ failedAttempts: 3, lockoutUntil: 0, lastObservedWallTime: now })
    const store = useWalletStore()
    await store.initialize()

    await expect(store.unlockWithPin('000000')).rejects.toMatchObject({
      reason: 'invalid_pin',
      failedAttempts: 4,
      remainingAttempts: 6
    })
    expect(store.failedAttempts).toBe(4)
    expect(store.remainingAttempts).toBe(6)
    expect(store.isLockedOut).toBe(true)
    expect(store.lockoutRemainingMs).toBeGreaterThan(0)
    expect(store.lockoutRemainingMs).toBeLessThanOrEqual(30_000)

    const persisted = JSON.parse(memory.prefs.get('pin-attempt') ?? '{}')
    expect(persisted.failedAttempts).toBe(4)
    expect(persisted.lockoutUntil).toBeGreaterThan(Date.now())

    await expect(store.unlockWithPin('123456')).rejects.toMatchObject({ reason: 'locked_out' })
    expect(store.failedAttempts).toBe(4)
    await store.wipeAll()
  })

  it('resets failedAttempts and clears lockout on a valid PIN', async () => {
    const now = Date.now()
    const { walletId } = await seedVault({
      failedAttempts: 6,
      lockoutUntil: now - 1_000,
      lastObservedWallTime: now - 2_000
    })
    const store = useWalletStore()
    await store.initialize()
    expect(store.failedAttempts).toBe(6)
    expect(store.remainingAttempts).toBe(4)

    await store.unlockWithPin('123456')
    expect(store.locked).toBe(false)
    expect(store.activeWalletId).toBe(walletId)
    expect(store.failedAttempts).toBe(0)
    expect(store.remainingAttempts).toBe(10)
    expect(store.isLockedOut).toBe(false)
    const persisted = JSON.parse(memory.prefs.get('pin-attempt') ?? '{}')
    expect(persisted.failedAttempts).toBe(0)
    expect(persisted.lockoutUntil).toBe(0)
  })

  it('extends an active lockout when the clock is rolled back', async () => {
    const futureAnchor = Date.now() + 60_000
    await seedVault({
      failedAttempts: 4,
      lockoutUntil: futureAnchor + 30_000,
      lastObservedWallTime: futureAnchor
    })
    const store = useWalletStore()
    await store.initialize()
    expect(store.failedAttempts).toBe(4)
    expect(store.isLockedOut).toBe(true)
    expect(store.lockoutRemainingMs).toBeGreaterThan(30_000)

    await expect(store.unlockWithPin('123456')).rejects.toMatchObject({ reason: 'locked_out' })
    expect(store.failedAttempts).toBe(4)
    await store.wipeAll()
  })

  it('wipes the vault, settings, retry state, secure key and memory on the 10th failed attempt', async () => {
    const now = Date.now()
    await seedVault({
      failedAttempts: 9,
      lockoutUntil: now - 1_000,
      lastObservedWallTime: now - 2_000
    })
    const store = useWalletStore()
    await store.initialize()
    expect(store.hasVault).toBe(true)
    expect(store.failedAttempts).toBe(9)
    expect(store.remainingAttempts).toBe(1)

    let failure: unknown
    try {
      await store.unlockWithPin('000000')
    } catch (error) {
      failure = error
    }
    expect(failure).toBeInstanceOf(PinAttemptError)
    expect((failure as PinAttemptError).reason).toBe('vault_wiped')
    expect(memory.prefs.size).toBe(0)
    expect(memory.getSecureKey()).toBeNull()
    expect(store.hasVault).toBe(false)
    expect(store.locked).toBe(true)
    expect(store.failedAttempts).toBe(0)
    expect(store.remainingAttempts).toBe(10)
    expect(store.isLockedOut).toBe(false)
  })
})
