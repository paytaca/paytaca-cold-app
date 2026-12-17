import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { Dark } from 'quasar'
import type { WalletMetadata, WalletSecret } from 'src/core/wallet'
import {
  authenticateBiometric,
  checkBiometrics,
  getSecureVaultKey,
  getSetting,
  isNativePlatform,
  loadVaultFile,
  removeSecureVaultKey,
  removeVaultFile,
  saveVaultFile,
  setSecureVaultKey,
  setSetting
} from 'src/core/storage'
import {
  createVault,
  decryptVaultWithKey,
  rewrapVaultPin,
  sealVaultSecret,
  unsealVaultSecret,
  unlockVaultWithPin,
  updateVaultData,
  type EncryptedBlob,
  type OpenedVault,
  type StoredVault,
  type VaultPayload
} from 'src/core/vault'
import { signPsbtForWallets, type PsbtSummary } from 'src/core/psbt'

export type ThemeMode = 'light' | 'dark' | 'system'

export interface PendingSetup {
  metadata: WalletMetadata;
  secret: WalletSecret;
}

interface SessionState {
  pendingSetup: PendingSetup | null;
  pendingPsbtBase64: string;
  pendingSummary: PsbtSummary | null;
  selectedSigningWalletIds: string[];
  signedPsbtBase64: string;
  signedSummary: PsbtSummary | null;
}

const MAX_PIN_ATTEMPTS = 5
const PIN_LOCK_MS = 30_000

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
  const failedPinAttempts = ref(0)
  const pinLockUntil = ref(0)
  const busy = ref(false)

  const session = ref<SessionState>({
    pendingSetup: null,
    pendingPsbtBase64: '',
    pendingSummary: null,
    selectedSigningWalletIds: [],
    signedPsbtBase64: '',
    signedSummary: null
  })

  const activeWallet = computed(() => wallets.value.find((wallet) => wallet.id === activeWalletId.value) ?? null)
  const effectiveTheme = computed<'light' | 'dark'>(() => {
    if (themeMode.value === 'system') return systemPrefersDark() ? 'dark' : 'light'
    return themeMode.value
  })
  const pinLockedForMs = computed(() => Math.max(0, pinLockUntil.value - Date.now()))

  function applyTheme(): void {
    Dark.set(effectiveTheme.value === 'dark')
  }

  async function initialize(): Promise<void> {
    if (ready.value) return
    const [file, storedTheme, storedActive, storedBiometric, bio] = await Promise.all([
      loadVaultFile(),
      getSetting('theme'),
      getSetting('active-wallet'),
      getSetting('biometric-enabled'),
      checkBiometrics()
    ])
    vaultFile.value = file
    hasVault.value = Boolean(file)
    locked.value = Boolean(file)
    if (storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system') themeMode.value = storedTheme
    activeWalletId.value = storedActive ?? ''
    biometricEnabled.value = storedBiometric === 'true'
    biometricAvailable.value = bio.available
    biometricLabel.value = bio.label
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
    failedPinAttempts.value = 0
    pinLockUntil.value = 0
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
    await setSetting('active-wallet', pending.metadata.id)
    await setSetting('theme', themeMode.value)
    biometricEnabled.value = enableBiometrics && biometricAvailable.value
    await setSetting('biometric-enabled', String(biometricEnabled.value))
    if (biometricEnabled.value) {
      try {
        await authenticateBiometric('Enable biometric unlock for Paytaca Cold')
        await setSecureVaultKey(key)
      } catch {
        biometricEnabled.value = false
        await setSetting('biometric-enabled', 'false')
      }
    } else {
      await removeSecureVaultKey()
    }
  }

  async function unlockWithPin(pin: string): Promise<void> {
    if (!vaultFile.value) throw new Error('No vault exists on this device')
    if (Date.now() < pinLockUntil.value) {
      const seconds = Math.ceil((pinLockUntil.value - Date.now()) / 1000)
      throw new Error(`Too many attempts. Try again in ${seconds}s.`)
    }
    let opened: OpenedVault
    try {
      opened = await unlockVaultWithPin(vaultFile.value, pin)
    } catch (error) {
      failedPinAttempts.value++
      if (failedPinAttempts.value >= MAX_PIN_ATTEMPTS) {
        pinLockUntil.value = Date.now() + PIN_LOCK_MS
        failedPinAttempts.value = 0
      }
      throw error
    }
    await hydrate(opened)
    const storedActive = await getSetting('active-wallet')
    if (storedActive && opened.wallets.some((wallet) => wallet.id === storedActive)) activeWalletId.value = storedActive
    if (biometricEnabled.value) await setSecureVaultKey(opened.vaultKey)
  }

  async function verifyPin(pin: string): Promise<boolean> {
    if (!vaultFile.value) return false
    try {
      await unlockVaultWithPin(vaultFile.value, pin)
      return true
    } catch {
      return false
    }
  }

  async function unlockWithBiometrics(): Promise<void> {
    if (!biometricEnabled.value) throw new Error('Biometric unlock is not enabled')
    if (!vaultFile.value) throw new Error('No vault exists on this device')
    await authenticateBiometric('Unlock Paytaca Cold')
    const key = await getSecureVaultKey()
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
    session.value = {
      pendingSetup: null,
      pendingPsbtBase64: '',
      pendingSummary: null,
      selectedSigningWalletIds: [],
      signedPsbtBase64: '',
      signedSummary: null
    }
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
    session.value = {
      pendingSetup: null,
      pendingPsbtBase64: '',
      pendingSummary: null,
      selectedSigningWalletIds: [],
      signedPsbtBase64: '',
      signedSummary: null
    }
    await setSetting('active-wallet', id)
  }

  async function changePin(currentPin: string, newPin: string): Promise<void> {
    const key = requireUnlocked()
    if (!vaultFile.value) throw new Error('No vault exists')
    try {
      await unlockVaultWithPin(vaultFile.value, currentPin)
    } catch {
      throw new Error('Current PIN is incorrect')
    }
    const nextFile = await rewrapVaultPin(vaultFile.value, key, newPin)
    vaultFile.value = nextFile
    await saveVaultFile(nextFile)
    if (biometricEnabled.value) await setSecureVaultKey(key)
  }

  async function setBiometricEnabled(enabled: boolean): Promise<void> {
    const key = requireUnlocked()
    if (enabled) {
      if (!biometricAvailable.value) throw new Error('Biometrics are not available on this device')
      await authenticateBiometric('Enable biometric unlock for Paytaca Cold')
      await setSecureVaultKey(key)
    } else {
      await removeSecureVaultKey()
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
    await removeVaultFile()
    await setSetting('active-wallet', '')
    await setSetting('biometric-enabled', 'false')
    vaultFile.value = null
    hasVault.value = false
    vaultKey = null
    wallets.value = []
    sealedSecrets.value = {}
    activeWalletId.value = ''
    locked.value = true
    biometricEnabled.value = false
    session.value = {
      pendingSetup: null,
      pendingPsbtBase64: '',
      pendingSummary: null,
      selectedSigningWalletIds: [],
      signedPsbtBase64: '',
      signedSummary: null
    }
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
