/**
 * Storage boundary. Only the encrypted vault, non-secret settings and the
 * biometric-gated vault key ever cross it.
 */
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth'
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin'
import { deleteHardwareVaultKey } from './hardware-security'
import type { PinAttemptState, StoredVault } from './vault'

const VAULT_KEY = 'paytaca-cold.vault'
const PIN_ATTEMPT_KEY = 'paytaca-cold.pin-attempt'
const SETTINGS_PREFIX = 'paytaca-cold.setting.'
const SETTING_KEYS = ['theme', 'active-wallet', 'biometric-enabled'] as const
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
  try {
    await deleteHardwareVaultKey()
  } catch {
    // best effort; the vault file itself is already gone
  }
}

export async function loadPinAttemptState(): Promise<PinAttemptState | null> {
  const raw = await prefGet(PIN_ATTEMPT_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PinAttemptState> | null
    if (!parsed || typeof parsed !== 'object') return null
    return {
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      lockoutUntil: typeof parsed.lockoutUntil === 'number' ? parsed.lockoutUntil : 0,
      lastObservedWallTime:
        typeof parsed.lastObservedWallTime === 'number' ? parsed.lastObservedWallTime : 0
    }
  } catch {
    return null
  }
}

export async function savePinAttemptState(state: PinAttemptState): Promise<void> {
  await prefSet(PIN_ATTEMPT_KEY, JSON.stringify(state))
}

export async function removePinAttemptState(): Promise<void> {
  await prefRemove(PIN_ATTEMPT_KEY)
}

function clearBrowserAppStorage(): void {
  try {
    const storage = globalThis.localStorage
    if (!storage) return
    const keys: string[] = []
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (key?.startsWith('paytaca-cold.')) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch {
    // ignore
  }
}

export async function clearAllAppStorage(): Promise<void> {
  await removeVaultFile()
  await removePinAttemptState()
  await Promise.all(SETTING_KEYS.map((key) => prefRemove(`${SETTINGS_PREFIX}${key}`)))
  try {
    await Preferences.clear()
  } catch {
    // individual removes above already cleared the app's Preferences keys
  }
  clearBrowserAppStorage()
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
