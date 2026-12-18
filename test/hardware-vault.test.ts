import { describe, expect, it } from 'vitest'
import {
  isLegacyVaultKeyForVault,
  shouldCreateHardwareVaultKey
} from '../src/core/hardware-vault'

describe('hardware vault migration decisions', () => {
  it('creates a hardware wrapper only on native builds with biometric unlock enabled', () => {
    expect(
      shouldCreateHardwareVaultKey({
        native: true,
        bridgeAvailable: true,
        biometricEnabled: true,
        hasHardwareKey: false
      })
    ).toBe(true)
    expect(
      shouldCreateHardwareVaultKey({
        native: false,
        bridgeAvailable: true,
        biometricEnabled: true,
        hasHardwareKey: false
      })
    ).toBe(false)
    expect(
      shouldCreateHardwareVaultKey({
        native: true,
        bridgeAvailable: false,
        biometricEnabled: true,
        hasHardwareKey: false
      })
    ).toBe(false)
    expect(
      shouldCreateHardwareVaultKey({
        native: true,
        bridgeAvailable: true,
        biometricEnabled: false,
        hasHardwareKey: false
      })
    ).toBe(false)
    expect(
      shouldCreateHardwareVaultKey({
        native: true,
        bridgeAvailable: true,
        biometricEnabled: true,
        hasHardwareKey: true
      })
    ).toBe(false)
  })

  it('recognizes a legacy biometric copy that belongs to the unlocked vault', () => {
    expect(isLegacyVaultKeyForVault('vault-key-a', 'vault-key-a')).toBe(true)
    expect(isLegacyVaultKeyForVault('vault-key-a', 'vault-key-b')).toBe(false)
    expect(isLegacyVaultKeyForVault(null, 'vault-key-a')).toBe(false)
  })
})
