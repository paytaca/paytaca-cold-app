import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { Dark } from 'quasar'
import type { WalletMetadata, WalletSecret } from 'src/core/wallet'
import {
  authenticateBiometric,
  checkBiometrics,
  clearAllAppStorage,
  getSecureVaultKey,
  getSetting,
  isNativePlatform,
  loadPinAttemptState,
  loadVaultFile,
  removeSecureVaultKey,
  savePinAttemptState,
  saveVaultFile,
  setSecureVaultKey,
  setSetting
} from 'src/core/storage'
import {
  deleteHardwareVaultKey,
  getHardwareSecurityCapabilities,
  hasHardwareVaultKey,
  isHardwareVaultBridgeAvailable,
  protectHardwareVaultKey,
  unlockHardwareVaultKey,
  webFallbackCapabilities,
  type HardwareSecurityCapabilities,
  type HardwareStorageTier
} from 'src/core/hardware-security'
import { isLegacyVaultKeyForVault, shouldCreateHardwareVaultKey } from 'src/core/hardware-vault'
import { setNativeNightMode } from 'src/core/screen-security'
import {
  createVault,
  decryptVaultWithKey,
  normalizePinAttemptState,
  PIN_MAX_ATTEMPTS,
  pinLockoutRemainingMs,
  reconcilePinAttemptState,
  recordFailedPinAttempt,
  resetPinAttemptState,
  rewrapVaultPin,
  sealVaultSecret,
  unsealVaultSecret,
  unlockVaultWithPin,
  updateVaultData,
  type EncryptedBlob,
  type OpenedVault,
  type PinAttemptState,
  type StoredVault,
  type VaultPayload
} from 'src/core/vault'
import { signPsbtForWallets, type PsbtSummary } from 'src/core/psbt'

export type ThemeMode = 'light' | 'dark' | 'system'

export interface PendingSetup {
  metadata: WalletMetadata;
  secret: WalletSecret;
}

export type PinFailureReason = 'invalid_pin' | 'locked_out' | 'vault_wiped'

export class PinAttemptError extends Error {
  readonly reason: PinFailureReason
  readonly failedAttempts: number
  readonly remainingAttempts: number
  readonly lockoutRemainingMs: number

  constructor(
    reason: PinFailureReason,
    failedAttempts: number,
    remainingAttempts: number,
    lockoutRemainingMs: number
  ) {
    super(reason)
    this.name = 'PinAttemptError'
    this.reason = reason
    this.failedAttempts = failedAttempts
    this.remainingAttempts = remainingAttempts
    this.lockoutRemainingMs = lockoutRemainingMs
  }
}

interface SessionState {
  pendingSetup: PendingSetup | null;
  pendingPsbtBase64: string;
  pendingSummary: PsbtSummary | null;
  selectedSigningWalletIds: string[];
  signedPsbtBase64: string;
  signedSummary: PsbtSummary | null;
}

function emptySession(): SessionState {
  return {
    pendingSetup: null,
    pendingPsbtBase64: '',
    pendingSummary: null,
    selectedSigningWalletIds: [],
    signedPsbtBase64: '',
    signedSummary: null
  }
}

function systemPrefersDark(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  } catch {
    return false
  }
}

export const useWalletStore = defineStore('wallet', () => {
  const ready = ref(false)
  const hasVault = ref(false)
  const locked = ref(true)
  const vaultFile = ref<StoredVault | null>(null)
  /** The unlocked vault key lives in memory only and is never part of store state. */
  let vaultKey: string | null = null
  const wallets = ref<WalletMetadata[]>([])
  /** Per-wallet secret ciphertexts; plaintext secrets are decrypted only on demand. */
  const sealedSecrets = shallowRef<Record<string, EncryptedBlob>>({})
  const activeWalletId = ref('')
  const themeMode = ref<ThemeMode>('dark')
  const biometricEnabled = ref(false)
  const biometricAvailable = ref(false)
  const biometricLabel = ref('Biometrics')
  const hardwareSecurity = ref<HardwareSecurityCapabilities>(webFallbackCapabilities())
  const hardwareVaultActive = ref(false)
  const failedAttempts = ref(0)
  const lockoutUntil = ref(0)
  const clockNow = ref(Date.now())
  let lastObservedWallTime = 0
  const busy = ref(false)

  const session = ref<SessionState>(emptySession())

  const activeWallet = computed(() => wallets.value.find((wallet) => wallet.id === activeWalletId.value) ?? null)
  const effectiveTheme = computed<'light' | 'dark'>(() => {
    if (themeMode.value === 'system') return systemPrefersDark() ? 'dark' : 'light'
    return themeMode.value
  })
  const remainingAttempts = computed(() => Math.max(0, PIN_MAX_ATTEMPTS - failedAttempts.value))
  const lockoutRemainingMs = computed(() => Math.max(0, lockoutUntil.value - clockNow.value))
  const isLockedOut = computed(() => lockoutRemainingMs.value > 0)
  const failedPinAttempts = failedAttempts
  const pinLockUntil = lockoutUntil
  const pinLockedForMs = lockoutRemainingMs

  let lockoutTicker: ReturnType<typeof setInterval> | null = null
  let appliedNativeTheme: ThemeMode | null = null
  let nativeThemeRequest = 0

  function applyTheme(): void {
    Dark.set(effectiveTheme.value === 'dark')
    if (!isNativePlatform()) return
    const mode = themeMode.value
    if (appliedNativeTheme === mode) return
    appliedNativeTheme = mode
    const request = ++nativeThemeRequest
    void setNativeNightMode(mode)
      .then((applied) => {
        if (request === nativeThemeRequest && !applied) appliedNativeTheme = null
      })
      .catch(() => {
        if (request === nativeThemeRequest) appliedNativeTheme = null
      })
  }

  function stopLockoutTicker(): void {
    if (!lockoutTicker) return
    clearInterval(lockoutTicker)
    lockoutTicker = null
  }

  function startLockoutTicker(): void {
    clockNow.value = Date.now()
    if (lockoutTicker) return
    lockoutTicker = setInterval(() => {
      clockNow.value = Date.now()
      if (lockoutUntil.value <= clockNow.value) stopLockoutTicker()
    }, 1000)
  }

  function currentAttemptState(): PinAttemptState {
    return {
      failedAttempts: failedAttempts.value,
      lockoutUntil: lockoutUntil.value,
      lastObservedWallTime
    }
  }

  function syncAttemptState(state: PinAttemptState): void {
    failedAttempts.value = state.failedAttempts
    lockoutUntil.value = state.lockoutUntil
    lastObservedWallTime = state.lastObservedWallTime
    clockNow.value = Date.now()
    if (state.lockoutUntil > clockNow.value) startLockoutTicker()
    else stopLockoutTicker()
  }

  async function initialize(): Promise<void> {
    if (ready.value) return
    const now = Date.now()
    const [file, storedTheme, storedActive, storedBiometric, bio, storedAttempts, hardware, hardwareKeyExists] = await Promise.all([
      loadVaultFile(),
      getSetting('theme'),
      getSetting('active-wallet'),
      getSetting('biometric-enabled'),
      checkBiometrics(),
      loadPinAttemptState(),
      getHardwareSecurityCapabilities(),
      hasHardwareVaultKey()
    ])
    const normalized = normalizePinAttemptState(storedAttempts, now)
    const reconciled = reconcilePinAttemptState(normalized, now)
    const attemptsChanged =
      !storedAttempts ||
      storedAttempts.failedAttempts !== reconciled.failedAttempts ||
      storedAttempts.lockoutUntil !== reconciled.lockoutUntil ||
      storedAttempts.lastObservedWallTime !== reconciled.lastObservedWallTime
    if (attemptsChanged) await savePinAttemptState(reconciled)
    syncAttemptState(reconciled)
    if (reconciled.failedAttempts >= PIN_MAX_ATTEMPTS) {
      await wipeAll()
      ready.value = true
      return
    }
    vaultFile.value = file
    hasVault.value = Boolean(file)
    locked.value = Boolean(file)
    if (!file) {
      try {
        await deleteHardwareVaultKey()
      } catch {
        // stale wrapper cleanup is best effort
      }
    }
    if (storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system') themeMode.value = storedTheme
    activeWalletId.value = storedActive ?? ''
    biometricEnabled.value = storedBiometric === 'true'
    biometricAvailable.value = bio.available
    biometricLabel.value = bio.label
    hardwareSecurity.value = hardware
    hardwareVaultActive.value = Boolean(file) && biometricEnabled.value && hardwareKeyExists
    applyTheme()
    ready.value = true
  }

  function requireUnlocked(): string {
    if (locked.value || !vaultKey) throw new Error('Wallet is locked')
    return vaultKey
  }

  async function hydrate(opened: OpenedVault, storedActive?: string | null): Promise<void> {
    vaultKey = opened.vaultKey
    vaultFile.value = opened.file
    wallets.value = opened.wallets
    sealedSecrets.value = opened.sealedSecrets
    const wanted = storedActive ?? activeWalletId.value
    activeWalletId.value = opened.wallets.some((wallet) => wallet.id === wanted) ? wanted : opened.wallets[0]?.id ?? ''
    locked.value = false
    if (opened.migrated) await saveVaultFile(opened.file)
  }

  async function persistVault(): Promise<void> {
    const key = requireUnlocked()
    if (!vaultFile.value) throw new Error('No vault exists')
    const nextFile = updateVaultData(vaultFile.value, key, wallets.value, sealedSecrets.value)
    vaultFile.value = nextFile
    await saveVaultFile(nextFile)
  }

  /** Decrypt a single wallet's secret on demand for an immediate operation. */
  function unsealSecretById(id: string): WalletSecret {
    const key = requireUnlocked()
    if (!id || !wallets.value.some((wallet) => wallet.id === id)) throw new Error('Wallet not found')
    const sealed = sealedSecrets.value[id]
    if (!sealed) throw new Error('Wallet secret is missing')
    return unsealVaultSecret(key, sealed)
  }

  /** Decrypt only the active wallet's secret for an immediate operation. */
  function getActiveSecret(): WalletSecret {
    const id = activeWalletId.value
    if (!id || !wallets.value.some((wallet) => wallet.id === id)) throw new Error('No active wallet')
    return unsealSecretById(id)
  }

  function applyHardwareTier(tier: HardwareStorageTier | null): void {
    if (!tier) return
    hardwareSecurity.value = {
      ...hardwareSecurity.value,
      storageTier: tier,
      hardwareBacked: tier === 'strongbox' || tier === 'tee' || tier === 'secure_enclave',
      bridgeAvailable: true
    }
  }

  async function protectBiometricKey(key: string, reason: string): Promise<void> {
    if (isHardwareVaultBridgeAvailable()) {
      const tier = await protectHardwareVaultKey(key, true, reason)
      applyHardwareTier(tier)
      hardwareVaultActive.value = true
      await removeSecureVaultKey()
      return
    }
    hardwareVaultActive.value = false
    await authenticateBiometric(reason)
    await setSecureVaultKey(key)
  }

  async function ensureHardwareBiometricKey(key: string): Promise<void> {
    if (!biometricEnabled.value) return
    if (!isHardwareVaultBridgeAvailable()) {
      hardwareVaultActive.value = false
      await setSecureVaultKey(key)
      return
    }
    const hardwareKeyExists = await hasHardwareVaultKey()
    if (hardwareKeyExists) {
      hardwareVaultActive.value = true
      await removeSecureVaultKey()
      return
    }
    if (
      !shouldCreateHardwareVaultKey({
        native: isNativePlatform(),
        bridgeAvailable: true,
        biometricEnabled: biometricEnabled.value,
        hasHardwareKey: hardwareKeyExists
      })
    ) {
      return
    }
    const legacyKey = await getSecureVaultKey()
    try {
      const tier = await protectHardwareVaultKey(
        key,
        true,
        'Upgrade biometric unlock to hardware-backed storage'
      )
      applyHardwareTier(tier)
      hardwareVaultActive.value = true
      await removeSecureVaultKey()
    } catch {
      hardwareVaultActive.value = false
      if (!isLegacyVaultKeyForVault(legacyKey, key)) await removeSecureVaultKey()
    }
  }

  async function setupVault(pending: PendingSetup, pin: string, enableBiometrics: boolean): Promise<void> {
    const payload: VaultPayload = {
      wallets: [pending.metadata],
      secrets: { [pending.metadata.id]: pending.secret }
    }
    const { file, vaultKey: key } = await createVault(payload, pin)
    await saveVaultFile(file)
    vaultFile.value = file
    hasVault.value = true
    await hydrate(decryptVaultWithKey(file, key), pending.metadata.id)
    session.value.pendingSetup = null
    const resetAttempts = resetPinAttemptState()
    await savePinAttemptState(resetAttempts)
    syncAttemptState(resetAttempts)
    await setSetting('active-wallet', pending.metadata.id)
    await setSetting('theme', themeMode.value)
    biometricEnabled.value = false
    hardwareVaultActive.value = false
    await setSetting('biometric-enabled', 'false')
    if (enableBiometrics && biometricAvailable.value) {
      try {
        await protectBiometricKey(key, 'Enable biometric unlock for Paytaca Cold')
        biometricEnabled.value = true
        await setSetting('biometric-enabled', 'true')
      } catch {
        biometricEnabled.value = false
        hardwareVaultActive.value = false
        await setSetting('biometric-enabled', 'false')
        await removeSecureVaultKey()
        try {
          await deleteHardwareVaultKey()
        } catch {
          // best effort cleanup
        }
      }
    } else {
      await removeSecureVaultKey()
      try {
        await deleteHardwareVaultKey()
      } catch {
        // best effort cleanup
      }
    }
  }

  async function checkPinAttemptAllowed(now = Date.now()): Promise<PinAttemptState> {
    const normalized = normalizePinAttemptState(currentAttemptState(), now)
    const state = reconcilePinAttemptState(normalized, now)
    await savePinAttemptState(state)
    syncAttemptState(state)
    if (state.failedAttempts >= PIN_MAX_ATTEMPTS) {
      await wipeAll()
      throw new PinAttemptError('vault_wiped', PIN_MAX_ATTEMPTS, 0, 0)
    }
    const lockoutRemaining = Math.max(0, state.lockoutUntil - now)
    if (lockoutRemaining > 0) {
      throw new PinAttemptError(
        'locked_out',
        state.failedAttempts,
        Math.max(0, PIN_MAX_ATTEMPTS - state.failedAttempts),
        lockoutRemaining
      )
    }
    return state
  }

  async function verifyPinAgainstVault(pin: string): Promise<OpenedVault> {
    if (!vaultFile.value) throw new Error('No vault exists on this device')
    const state = await checkPinAttemptAllowed()
    let opened: OpenedVault
    try {
      opened = await unlockVaultWithPin(vaultFile.value, pin)
    } catch {
      const now = Date.now()
      const next = recordFailedPinAttempt(state, now)
      await savePinAttemptState(next)
      syncAttemptState(next)
      if (next.failedAttempts >= PIN_MAX_ATTEMPTS) {
        await wipeAll()
        throw new PinAttemptError('vault_wiped', PIN_MAX_ATTEMPTS, 0, 0)
      }
      throw new PinAttemptError(
        'invalid_pin',
        next.failedAttempts,
        Math.max(0, PIN_MAX_ATTEMPTS - next.failedAttempts),
        pinLockoutRemainingMs(next, now)
      )
    }
    const reset = resetPinAttemptState()
    await savePinAttemptState(reset)
    syncAttemptState(reset)
    return opened
  }

  async function unlockWithPin(pin: string): Promise<void> {
    if (!vaultFile.value) throw new Error('No vault exists on this device')
    const opened = await verifyPinAgainstVault(pin)
    await hydrate(opened)
    const storedActive = await getSetting('active-wallet')
    if (storedActive && opened.wallets.some((wallet) => wallet.id === storedActive)) activeWalletId.value = storedActive
    if (biometricEnabled.value) await ensureHardwareBiometricKey(opened.vaultKey)
  }

  async function verifyPin(pin: string): Promise<boolean> {
    if (!vaultFile.value) return false
    try {
      await verifyPinAgainstVault(pin)
      return true
    } catch (error) {
      if (error instanceof PinAttemptError && error.reason === 'invalid_pin') return false
      throw error
    }
  }

  async function unlockWithBiometrics(): Promise<void> {
    if (!biometricEnabled.value) throw new Error('Biometric unlock is not enabled')
    if (!vaultFile.value) throw new Error('No vault exists on this device')
    let key: string | null = null
    if (isHardwareVaultBridgeAvailable() && (await hasHardwareVaultKey())) {
      try {
        key = await unlockHardwareVaultKey('Unlock Paytaca Cold')
        hardwareVaultActive.value = true
      } catch (error) {
        if (!(await hasHardwareVaultKey())) hardwareVaultActive.value = false
        throw error
      }
    } else {
      hardwareVaultActive.value = false
      await authenticateBiometric('Unlock Paytaca Cold')
      key = await getSecureVaultKey()
    }
    if (!key) throw new Error('Biometric key is missing. Unlock with your PIN.')
    const opened = decryptVaultWithKey(vaultFile.value, key)
    await hydrate(opened)
    const storedActive = await getSetting('active-wallet')
    if (storedActive && opened.wallets.some((wallet) => wallet.id === storedActive)) activeWalletId.value = storedActive
  }

  function lock(): void {
    locked.value = true
    vaultKey = null
    wallets.value = []
    sealedSecrets.value = {}
    session.value = emptySession()
  }

  async function addWallet(metadata: WalletMetadata, secret: WalletSecret): Promise<void> {
    const key = requireUnlocked()
    if (wallets.value.some((wallet) => wallet.id === metadata.id)) throw new Error('Wallet already exists')
    const sealed = sealVaultSecret(key, secret)
    wallets.value = [...wallets.value, metadata]
    sealedSecrets.value = { ...sealedSecrets.value, [metadata.id]: sealed }
    activeWalletId.value = metadata.id
    await persistVault()
    await setSetting('active-wallet', metadata.id)
  }

  async function removeWallet(id: string): Promise<void> {
    requireUnlocked()
    if (wallets.value.length <= 1) throw new Error('Use “Erase all wallets” to remove the last wallet')
    wallets.value = wallets.value.filter((wallet) => wallet.id !== id)
    const { [id]: _removed, ...rest } = sealedSecrets.value
    sealedSecrets.value = rest
    if (activeWalletId.value === id) {
      activeWalletId.value = wallets.value[0]?.id ?? ''
      await setSetting('active-wallet', activeWalletId.value)
    }
    await persistVault()
  }

  async function setActiveWallet(id: string): Promise<void> {
    requireUnlocked()
    if (!wallets.value.some((wallet) => wallet.id === id)) throw new Error('Wallet not found')
    activeWalletId.value = id
    session.value = emptySession()
    await setSetting('active-wallet', id)
  }

  async function changePin(currentPin: string, newPin: string): Promise<void> {
    const key = requireUnlocked()
    if (!vaultFile.value) throw new Error('No vault exists')
    try {
      await verifyPinAgainstVault(currentPin)
    } catch (error) {
      if (error instanceof PinAttemptError && error.reason === 'invalid_pin') {
        throw new Error('Current PIN is incorrect')
      }
      throw error
    }
    const nextFile = await rewrapVaultPin(vaultFile.value, key, newPin)
    vaultFile.value = nextFile
    await saveVaultFile(nextFile)
    if (biometricEnabled.value) await ensureHardwareBiometricKey(key)
  }

  async function setBiometricEnabled(enabled: boolean): Promise<void> {
    const key = requireUnlocked()
    if (enabled) {
      if (!biometricAvailable.value) throw new Error('Biometrics are not available on this device')
      await protectBiometricKey(key, 'Enable biometric unlock for Paytaca Cold')
    } else {
      await removeSecureVaultKey()
      hardwareVaultActive.value = false
      try {
        await deleteHardwareVaultKey()
      } catch {
        // best effort cleanup
      }
    }
    biometricEnabled.value = enabled
    await setSetting('biometric-enabled', String(enabled))
  }

  async function setTheme(mode: ThemeMode): Promise<void> {
    themeMode.value = mode
    applyTheme()
    await setSetting('theme', mode)
  }

  async function wipeAll(): Promise<void> {
    stopLockoutTicker()
    await clearAllAppStorage()
    vaultFile.value = null
    hasVault.value = false
    vaultKey = null
    wallets.value = []
    sealedSecrets.value = {}
    activeWalletId.value = ''
    locked.value = true
    biometricEnabled.value = false
    hardwareVaultActive.value = false
    themeMode.value = 'dark'
    applyTheme()
    failedAttempts.value = 0
    lockoutUntil.value = 0
    lastObservedWallTime = Date.now()
    clockNow.value = lastObservedWallTime
    session.value = emptySession()
  }

  function setPendingSetup(setup: PendingSetup | null): void {
    session.value.pendingSetup = setup
  }

  function setPendingPsbt(psbtBase64: string, summary: PsbtSummary): void {
    session.value.pendingPsbtBase64 = psbtBase64
    session.value.pendingSummary = summary
    // A single matching wallet signs without extra confirmation; multiple
    // matches are chosen in the signer dialog on ReviewPage.
    session.value.selectedSigningWalletIds = summary.signingWalletIds.length === 1 ? [...summary.signingWalletIds] : []
    session.value.signedPsbtBase64 = ''
    session.value.signedSummary = null
  }

  function setSelectedSigningWalletIds(ids: string[]): void {
    session.value.selectedSigningWalletIds = Array.from(new Set(ids))
  }

  function clearPendingPsbt(): void {
    session.value.pendingPsbtBase64 = ''
    session.value.pendingSummary = null
    session.value.selectedSigningWalletIds = []
  }

  function signPendingPsbt(selectedWalletIds?: string[]): void {
    if (!session.value.pendingPsbtBase64) throw new Error('No transaction to sign')
    const selectedIds = selectedWalletIds ?? session.value.selectedSigningWalletIds
    const ids = Array.from(new Set(selectedIds.filter((id) => wallets.value.some((wallet) => wallet.id === id))))
    if (ids.length === 0) throw new Error('Select at least one wallet to sign with')
    const secrets: Record<string, WalletSecret> = {}
    for (const id of ids) secrets[id] = unsealSecretById(id)
    const result = signPsbtForWallets(session.value.pendingPsbtBase64, wallets.value, secrets)
    session.value.signedPsbtBase64 = result.signedPsbtBase64
    session.value.signedSummary = result.summary
    session.value.pendingPsbtBase64 = ''
    session.value.pendingSummary = null
    session.value.selectedSigningWalletIds = []
  }

  function clearSignedPsbt(): void {
    session.value.signedPsbtBase64 = ''
    session.value.signedSummary = null
  }

  return {
    ready,
    hasVault,
    locked,
    wallets,
    activeWalletId,
    activeWallet,
    getActiveSecret,
    themeMode,
    effectiveTheme,
    biometricEnabled,
    biometricAvailable,
    biometricLabel,
    hardwareSecurity,
    hardwareVaultActive,
    failedAttempts,
    remainingAttempts,
    lockoutRemainingMs,
    isLockedOut,
    failedPinAttempts,
    pinLockUntil,
    pinLockedForMs,
    busy,
    session,
    isNativePlatform,
    initialize,
    setupVault,
    unlockWithPin,
    verifyPin,
    unlockWithBiometrics,
    lock,
    addWallet,
    removeWallet,
    setActiveWallet,
    changePin,
    setBiometricEnabled,
    setTheme,
    wipeAll,
    applyTheme,
    setPendingSetup,
    setPendingPsbt,
    setSelectedSigningWalletIds,
    clearPendingPsbt,
    signPendingPsbt,
    clearSignedPsbt
  }
})
