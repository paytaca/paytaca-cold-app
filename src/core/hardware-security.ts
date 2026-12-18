import { Capacitor, registerPlugin } from '@capacitor/core'
import { base64ToBin } from '@bitauth/libauth'

export type HardwarePlatform = 'android' | 'ios' | 'web'
export type HardwareStorageTier =
  | 'strongbox'
  | 'tee'
  | 'secure_enclave'
  | 'software_keystore'
  | 'web_fallback'

export interface HardwareSecurityCapabilities {
  platform: HardwarePlatform;
  storageTier: HardwareStorageTier;
  biometricAvailable: boolean;
  deviceCredentialAvailable: boolean;
  hardwareBacked: boolean;
  bridgeAvailable: boolean;
}

export interface NativeHardwareSecurityCapabilities {
  platform?: string;
  storageTier?: string;
  biometricAvailable?: boolean;
  deviceCredentialAvailable?: boolean;
  hardwareBacked?: boolean;
}

interface HardwareVaultPlugin {
  getCapabilities(): Promise<NativeHardwareSecurityCapabilities>;
  protectVaultKey(options: {
    vaultKeyBase64: string;
    requireUserAuth: boolean;
    reason?: string;
  }): Promise<{ storageTier?: string }>;
  unlockVaultKey(options: { reason: string }): Promise<{ vaultKeyBase64: string }>;
  hasProtectedVaultKey(): Promise<{ exists: boolean }>;
  deleteProtectedVaultKey(): Promise<void>;
}

let hardwareVaultPlugin: HardwareVaultPlugin | null = null

function getHardwareVaultPlugin(): HardwareVaultPlugin {
  if (!hardwareVaultPlugin) {
    hardwareVaultPlugin = registerPlugin<HardwareVaultPlugin>('HardwareVault')
  }
  return hardwareVaultPlugin
}

const STORAGE_TIERS: readonly HardwareStorageTier[] = [
  'strongbox',
  'tee',
  'secure_enclave',
  'software_keystore',
  'web_fallback'
]

function nativePlatform(): HardwarePlatform {
  return Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'
}

export function webFallbackCapabilities(): HardwareSecurityCapabilities {
  return {
    platform: 'web',
    storageTier: 'web_fallback',
    biometricAvailable: false,
    deviceCredentialAvailable: false,
    hardwareBacked: false,
    bridgeAvailable: false
  }
}

function isStorageTier(value: unknown): value is HardwareStorageTier {
  return typeof value === 'string' && (STORAGE_TIERS as readonly string[]).includes(value)
}

export function normalizeHardwareCapabilities(
  raw: NativeHardwareSecurityCapabilities | null | undefined,
  platform: HardwarePlatform,
  bridgeAvailable = true
): HardwareSecurityCapabilities {
  const tier = isStorageTier(raw?.storageTier) ? raw.storageTier : 'software_keystore'
  const normalizedTier = tier === 'web_fallback' ? 'software_keystore' : tier
  const reportedPlatform =
    raw?.platform === 'android' || raw?.platform === 'ios' ? raw.platform : platform
  return {
    platform: reportedPlatform,
    storageTier: normalizedTier,
    biometricAvailable: raw?.biometricAvailable === true,
    deviceCredentialAvailable: raw?.deviceCredentialAvailable === true,
    hardwareBacked:
      raw?.hardwareBacked === true ||
      normalizedTier === 'strongbox' ||
      normalizedTier === 'tee' ||
      normalizedTier === 'secure_enclave',
    bridgeAvailable
  }
}

export function isHardwareVaultBridgeAvailable(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    typeof Capacitor.isPluginAvailable === 'function' &&
    Capacitor.isPluginAvailable('HardwareVault')
  )
}

let cachedCapabilities: Promise<HardwareSecurityCapabilities> | null = null

export async function getHardwareSecurityCapabilities(
  force = false
): Promise<HardwareSecurityCapabilities> {
  if (!isHardwareVaultBridgeAvailable()) {
    if (!Capacitor.isNativePlatform()) return webFallbackCapabilities()
    return {
      platform: nativePlatform(),
      storageTier: 'software_keystore',
      biometricAvailable: false,
      deviceCredentialAvailable: false,
      hardwareBacked: false,
      bridgeAvailable: false
    }
  }
  if (!cachedCapabilities || force) {
    cachedCapabilities = (async () => {
      try {
        const raw = await getHardwareVaultPlugin().getCapabilities()
        return normalizeHardwareCapabilities(raw, nativePlatform(), true)
      } catch {
        return {
          ...webFallbackCapabilities(),
          platform: nativePlatform(),
          storageTier: 'software_keystore',
          bridgeAvailable: false
        }
      }
    })()
  }
  return cachedCapabilities
}

export function resetHardwareSecurityCache(): void {
  cachedCapabilities = null
}

function isValidVaultKey(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return base64ToBin(value).length === 32
  } catch {
    return false
  }
}

function requireBridge(): void {
  if (!isHardwareVaultBridgeAvailable()) throw new Error('Hardware vault is not available')
}

export async function protectHardwareVaultKey(
  vaultKey: string,
  requireUserAuth = true,
  reason = 'Enable biometric unlock for Paytaca Cold'
): Promise<HardwareStorageTier | null> {
  requireBridge()
  if (!isValidVaultKey(vaultKey)) throw new Error('Invalid vault key')
  const result = await getHardwareVaultPlugin().protectVaultKey({
    vaultKeyBase64: vaultKey,
    requireUserAuth,
    reason
  })
  return isStorageTier(result?.storageTier) && result.storageTier !== 'web_fallback'
    ? result.storageTier
    : null
}

export async function unlockHardwareVaultKey(reason = 'Unlock with Fingerprint'): Promise<string> {
  requireBridge()
  const result = await getHardwareVaultPlugin().unlockVaultKey({ reason })
  if (!isValidVaultKey(result?.vaultKeyBase64)) throw new Error('Hardware vault returned an invalid key')
  return result.vaultKeyBase64
}

export async function hasHardwareVaultKey(): Promise<boolean> {
  if (!isHardwareVaultBridgeAvailable()) return false
  try {
    const result = await getHardwareVaultPlugin().hasProtectedVaultKey()
    return result?.exists === true
  } catch {
    return false
  }
}

export async function deleteHardwareVaultKey(): Promise<void> {
  if (!isHardwareVaultBridgeAvailable()) return
  await getHardwareVaultPlugin().deleteProtectedVaultKey()
}
