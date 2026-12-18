export interface HardwareVaultDecisionInput {
  native: boolean;
  bridgeAvailable: boolean;
  biometricEnabled: boolean;
  hasHardwareKey: boolean;
}

export function shouldCreateHardwareVaultKey(input: HardwareVaultDecisionInput): boolean {
  return input.native && input.bridgeAvailable && input.biometricEnabled && !input.hasHardwareKey
}

export function isLegacyVaultKeyForVault(legacyKey: string | null, vaultKey: string): boolean {
  return legacyKey !== null && legacyKey === vaultKey
}
