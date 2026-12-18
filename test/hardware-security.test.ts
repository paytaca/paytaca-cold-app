import { beforeEach, describe, expect, it, vi } from 'vitest'
import { binToBase64 } from '@bitauth/libauth'
import { randomBytes } from '@noble/hashes/utils.js'

const native = vi.hoisted(() => ({
  native: false,
  available: false,
  platform: 'web',
  capabilities: {
    platform: 'android',
    storageTier: 'strongbox',
    biometricAvailable: true,
    deviceCredentialAvailable: true,
    hardwareBacked: true
  },
  protectCalls: [] as Array<{
    vaultKeyBase64: string;
    requireUserAuth: boolean;
    reason?: string;
  }>,
  unlockCalls: [] as Array<{ reason: string }>,
  getCapabilitiesCalls: 0,
  deleteCalls: 0,
  has: true,
  storedKey: null as string | null,
  failCapabilities: false,
  failProtect: false,
  failUnlock: false
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.native,
    isPluginAvailable: () => native.available,
    getPlatform: () => native.platform
  },
  registerPlugin: () => ({
    getCapabilities: async () => {
      native.getCapabilitiesCalls++
      if (native.failCapabilities) throw new Error('unavailable')
      return native.capabilities
    },
    protectVaultKey: async (options: {
      vaultKeyBase64: string;
      requireUserAuth: boolean;
      reason?: string;
    }) => {
      native.protectCalls.push(options)
      if (native.failProtect) throw new Error('cancelled')
      native.storedKey = options.vaultKeyBase64
      return { storageTier: native.capabilities.storageTier }
    },
    unlockVaultKey: async (options: { reason: string }) => {
      native.unlockCalls.push(options)
      if (native.failUnlock) throw new Error('cancelled')
      return { vaultKeyBase64: native.storedKey ?? '' }
    },
    hasProtectedVaultKey: async () => ({ exists: native.has }),
    deleteProtectedVaultKey: async () => {
      native.deleteCalls++
    }
  })
}))

async function load() {
  vi.resetModules()
  return import('../src/core/hardware-security')
}

const VALID_KEY = binToBase64(randomBytes(32))
const INVALID_KEY = binToBase64(randomBytes(16))

beforeEach(() => {
  native.native = false
  native.available = false
  native.platform = 'web'
  native.capabilities = {
    platform: 'android',
    storageTier: 'strongbox',
    biometricAvailable: true,
    deviceCredentialAvailable: true,
    hardwareBacked: true
  }
  native.protectCalls.length = 0
  native.unlockCalls.length = 0
  native.getCapabilitiesCalls = 0
  native.deleteCalls = 0
  native.has = true
  native.storedKey = null
  native.failCapabilities = false
  native.failProtect = false
  native.failUnlock = false
})

describe('hardware security bridge', () => {
  it('reports a clean web fallback without calling native code', async () => {
    const { getHardwareSecurityCapabilities } = await load()
    const capabilities = await getHardwareSecurityCapabilities()
    expect(capabilities).toEqual({
      platform: 'web',
      storageTier: 'web_fallback',
      biometricAvailable: false,
      deviceCredentialAvailable: false,
      hardwareBacked: false,
      bridgeAvailable: false
    })
    expect(native.getCapabilitiesCalls).toBe(0)
  })

  it('reports native software fallback when the plugin is not available', async () => {
    native.native = true
    native.available = false
    native.platform = 'ios'
    const { getHardwareSecurityCapabilities } = await load()
    const capabilities = await getHardwareSecurityCapabilities()
    expect(capabilities.platform).toBe('ios')
    expect(capabilities.storageTier).toBe('software_keystore')
    expect(capabilities.bridgeAvailable).toBe(false)
    expect(native.getCapabilitiesCalls).toBe(0)
  })

  it('reports native capabilities and caches the probe', async () => {
    native.native = true
    native.available = true
    native.platform = 'android'
    const { getHardwareSecurityCapabilities } = await load()
    const first = await getHardwareSecurityCapabilities()
    const second = await getHardwareSecurityCapabilities()
    expect(first).toEqual({
      platform: 'android',
      storageTier: 'strongbox',
      biometricAvailable: true,
      deviceCredentialAvailable: true,
      hardwareBacked: true,
      bridgeAvailable: true
    })
    expect(second).toEqual(first)
    expect(native.getCapabilitiesCalls).toBe(1)
  })

  it('falls back to software storage when the native probe fails', async () => {
    native.native = true
    native.available = true
    native.platform = 'ios'
    native.failCapabilities = true
    const { getHardwareSecurityCapabilities } = await load()
    const capabilities = await getHardwareSecurityCapabilities()
    expect(capabilities.platform).toBe('ios')
    expect(capabilities.storageTier).toBe('software_keystore')
    expect(capabilities.bridgeAvailable).toBe(false)
    expect(capabilities.hardwareBacked).toBe(false)
  })

  it('round-trips a vault key through the native envelope bridge', async () => {
    native.native = true
    native.available = true
    const { protectHardwareVaultKey, unlockHardwareVaultKey } = await load()
    await expect(protectHardwareVaultKey(VALID_KEY, true, 'Enable unlock')).resolves.toBe(
      'strongbox'
    )
    expect(native.protectCalls).toEqual([
      { vaultKeyBase64: VALID_KEY, requireUserAuth: true, reason: 'Enable unlock' }
    ])
    await expect(unlockHardwareVaultKey('Unlock Paytaca Cold')).resolves.toBe(VALID_KEY)
    expect(native.unlockCalls).toEqual([{ reason: 'Unlock Paytaca Cold' }])
  })

  it('rejects malformed keys before calling native code', async () => {
    native.native = true
    native.available = true
    const { protectHardwareVaultKey, unlockHardwareVaultKey } = await load()
    await expect(protectHardwareVaultKey(INVALID_KEY)).rejects.toThrow('Invalid vault key')
    expect(native.protectCalls).toHaveLength(0)

    native.storedKey = INVALID_KEY
    await expect(unlockHardwareVaultKey()).rejects.toThrow('invalid key')
  })

  it('propagates native authentication failures and deletes wrappers on request', async () => {
    native.native = true
    native.available = true
    native.failProtect = true
    const { protectHardwareVaultKey, deleteHardwareVaultKey, hasHardwareVaultKey } = await load()
    await expect(protectHardwareVaultKey(VALID_KEY)).rejects.toThrow('cancelled')
    await expect(hasHardwareVaultKey()).resolves.toBe(true)
    await deleteHardwareVaultKey()
    expect(native.deleteCalls).toBe(1)
  })

  it('normalizes unknown native tiers to software storage', async () => {
    const { normalizeHardwareCapabilities } = await load()
    const capabilities = normalizeHardwareCapabilities(
      { platform: 'android', storageTier: 'unexpected' },
      'android'
    )
    expect(capabilities.storageTier).toBe('software_keystore')
    expect(capabilities.hardwareBacked).toBe(false)
  })
})
