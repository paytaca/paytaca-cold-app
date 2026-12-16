/**
 * Storage boundary. Only the encrypted vault, non-secret settings and the
 * biometric-gated vault key ever cross it.
 */
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import type { StoredVault } from './vault'

const VAULT_KEY = 'paytaca-cold.vault'
const SETTINGS_PREFIX = 'paytaca-cold.setting.'
const SECURE_VAULT_KEY = 'paytaca-cold.vault-key'

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform()
}

async function prefGet(key: string): Promise<string | null> {
  try {
    const result = await Preferences.get({ key })
    return result.value ?? null
  } catch {
    try {
      return globalThis.localStorage?.getItem(key) ?? null
    } catch {
      return null
    }
  }
}

async function prefSet(key: string, value: string): Promise<void> {
  try {
    await Preferences.set({ key, value })
  } catch {
    try {
      globalThis.localStorage?.setItem(key, value)
    } catch {
      throw new Error('Device storage is unavailable')
    }
  }
}

async function prefRemove(key: string): Promise<void> {
  try {
    await Preferences.remove({ key })
  } catch {
    try {
      globalThis.localStorage?.removeItem(key)
    } catch {
      // ignore
    }
  }
}

export async function loadVaultFile(): Promise<StoredVault | null> {
  const raw = await prefGet(VAULT_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as StoredVault
    return parsed?.version === 1 || parsed?.version === 2 ? parsed : null
  } catch {
    return null
  }
}

export async function saveVaultFile(file: StoredVault): Promise<void> {
  await prefSet(VAULT_KEY, JSON.stringify(file))
}

export async function removeVaultFile(): Promise<void> {
  await prefRemove(VAULT_KEY)
  await removeSecureVaultKey()
}

export async function getSetting(key: string): Promise<string | null> {
  return prefGet(`${SETTINGS_PREFIX}${key}`)
}

export async function setSetting(key: string, value: string): Promise<void> {
  await prefSet(`${SETTINGS_PREFIX}${key}`, value)
}

export async function setSecureVaultKey(value: string): Promise<void> {
  if (isNativePlatform()) {
    await SecureStoragePlugin.set({ key: SECURE_VAULT_KEY, value })
  } else {
    // Browser preview only; native builds use Keychain / Android Keystore.
    await prefSet(SECURE_VAULT_KEY, value)
  }
}

export async function getSecureVaultKey(): Promise<string | null> {
  try {
    if (isNativePlatform()) {
      const result = await SecureStoragePlugin.get({ key: SECURE_VAULT_KEY })
      return result.value || null
    }
    return await prefGet(SECURE_VAULT_KEY)
  } catch {
    return null
  }
}

export async function removeSecureVaultKey(): Promise<void> {
  try {
    if (isNativePlatform()) await SecureStoragePlugin.remove({ key: SECURE_VAULT_KEY })
    else await prefRemove(SECURE_VAULT_KEY)
  } catch {
    // already absent
  }
}

export interface BiometricStatus {
  available: boolean;
  label: string;
}

export async function checkBiometrics(): Promise<BiometricStatus> {
  if (!isNativePlatform()) return { available: false, label: 'Biometrics' }
  try {
    const result = await BiometricAuth.checkBiometry()
    const label =
      result.biometryType === 1
        ? 'Touch ID'
        : result.biometryType === 2
          ? 'Face ID'
          : result.biometryType === 3
            ? 'Fingerprint'
            : result.biometryType === 4
              ? 'Face Unlock'
              : result.biometryType === 5
                ? 'Iris'
                : 'Biometrics'
    return { available: Boolean(result.isAvailable), label }
  } catch {
    return { available: false, label: 'Biometrics' }
  }
}

export async function authenticateBiometric(reason: string): Promise<void> {
  await BiometricAuth.authenticate({
    reason,
    cancelTitle: 'Use PIN',
    allowDeviceCredential: false,
    iosFallbackTitle: 'Use PIN',
    androidTitle: 'Unlock Paytaca Cold',
    androidSubtitle: reason
  })
}
