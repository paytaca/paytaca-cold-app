/**
 * Encrypted-at-rest vault.
 *
 * - The random 32-byte vault key encrypts wallet metadata and each wallet
 *   secret separately with AES-256-GCM.
 * - The PIN wraps that vault key with a key derived via scrypt.
 * - A copy of the vault key may be kept in OS secure storage for biometric unlock.
 *   The biometric prompt is enforced by the app before that copy is read.
 *
 * Version 2 keeps each wallet's secret in its own ciphertext, so unlocking only
 * decrypts non-secret metadata. A secret is decrypted on demand when signing
 * or when the user explicitly reveals a backup. Legacy v1 vaults are upgraded
 * on unlock.
 */
import { gcm } from '@noble/ciphers/aes.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { randomBytes } from '@noble/hashes/utils.js'
import { base64ToBin, binToBase64 } from '@bitauth/libauth'
import type { WalletMetadata, WalletSecret } from './wallet'

export interface VaultPayload {
  wallets: WalletMetadata[];
  secrets: Record<string, WalletSecret>;
}

export interface EncryptedBlob {
  iv: string;
  ciphertext: string;
}

export interface VaultKdf {
  algorithm: 'scrypt';
  salt: string;
  N: number;
  r: number;
  p: number;
}

export interface StoredVaultV1 {
  version: 1;
  kdf: VaultKdf;
  wrappedKey: EncryptedBlob;
  vault: EncryptedBlob;
}

export interface StoredVaultV2 {
  version: 2;
  kdf: VaultKdf;
  wrappedKey: EncryptedBlob;
  /** Encrypted JSON `WalletMetadata[]`; contains no key material. */
  metadata: EncryptedBlob;
  /** Per-wallet encrypted secrets keyed by wallet id. */
  secrets: Record<string, EncryptedBlob>;
}

export type StoredVault = StoredVaultV1 | StoredVaultV2

export interface OpenedVault {
  /** v2 file; for migrated v1 vaults this is the upgraded file that should be saved. */
  file: StoredVaultV2;
  wallets: WalletMetadata[];
  /** Sealed ciphertexts only — never plaintext secrets. */
  sealedSecrets: Record<string, EncryptedBlob>;
  vaultKey: string;
  migrated: boolean;
}

export interface PinAttemptState {
  failedAttempts: number;
  /** Epoch milliseconds; 0 when no lockout is active. */
  lockoutUntil: number;
  /** Highest wall-clock time observed while enforcing PIN retries. */
  lastObservedWallTime: number;
}

export const PIN_MAX_ATTEMPTS = 10

export const PIN_BACKOFF_MS: Readonly<Record<number, number>> = Object.freeze({
  1: 0,
  2: 0,
  3: 0,
  4: 30_000,
  5: 60_000,
  6: 300_000,
  7: 900_000,
  8: 3_600_000,
  9: 3_600_000
})

export function createPinAttemptState(now = Date.now()): PinAttemptState {
  return { failedAttempts: 0, lockoutUntil: 0, lastObservedWallTime: now }
}

export function normalizePinAttemptState(raw: unknown, now = Date.now()): PinAttemptState {
  const input = raw as Partial<PinAttemptState> | null
  const failedAttempts =
    typeof input?.failedAttempts === 'number' && Number.isFinite(input.failedAttempts)
      ? Math.min(PIN_MAX_ATTEMPTS, Math.max(0, Math.trunc(input.failedAttempts)))
      : 0
  const lockoutUntil =
    typeof input?.lockoutUntil === 'number' && Number.isFinite(input.lockoutUntil) && input.lockoutUntil > 0
      ? Math.trunc(input.lockoutUntil)
      : 0
  const lastObservedWallTime =
    typeof input?.lastObservedWallTime === 'number' &&
    Number.isFinite(input.lastObservedWallTime) &&
    input.lastObservedWallTime > 0
      ? Math.trunc(input.lastObservedWallTime)
      : now
  return { failedAttempts, lockoutUntil, lastObservedWallTime }
}

export function reconcilePinAttemptState(state: PinAttemptState, now = Date.now()): PinAttemptState {
  if (now < state.lastObservedWallTime) {
    const backwardDelta = state.lastObservedWallTime - now
    const lockoutUntil = state.lockoutUntil > now ? state.lockoutUntil + backwardDelta : 0
    return {
      failedAttempts: state.failedAttempts,
      lockoutUntil,
      lastObservedWallTime: state.lastObservedWallTime
    }
  }
  return {
    failedAttempts: state.failedAttempts,
    lockoutUntil: state.lockoutUntil,
    lastObservedWallTime: now
  }
}

export function recordFailedPinAttempt(state: PinAttemptState, now = Date.now()): PinAttemptState {
  const base = reconcilePinAttemptState(state, now)
  const failedAttempts = Math.min(PIN_MAX_ATTEMPTS, base.failedAttempts + 1)
  if (failedAttempts >= PIN_MAX_ATTEMPTS) {
    return { failedAttempts, lockoutUntil: 0, lastObservedWallTime: Math.max(base.lastObservedWallTime, now) }
  }
  const delay = PIN_BACKOFF_MS[failedAttempts] ?? 0
  return {
    failedAttempts,
    lockoutUntil: delay > 0 ? now + delay : 0,
    lastObservedWallTime: Math.max(base.lastObservedWallTime, now)
  }
}

export function resetPinAttemptState(now = Date.now()): PinAttemptState {
  return createPinAttemptState(now)
}

export function pinLockoutRemainingMs(state: PinAttemptState, now = Date.now()): number {
  return Math.max(0, state.lockoutUntil - now)
}

function zeroBytes(bytes: Uint8Array): void {
  bytes.fill(0)
}

const KDF_PARAMS = { N: 16384, r: 8, p: 1 } as const
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encryptBytes(key: Uint8Array, plaintext: Uint8Array): EncryptedBlob {
  const iv = randomBytes(12)
  const ciphertext = gcm(key, iv).encrypt(plaintext)
  return { iv: binToBase64(iv), ciphertext: binToBase64(ciphertext) }
}

function decryptBytes(key: Uint8Array, payload: EncryptedBlob): Uint8Array {
  return gcm(key, base64ToBin(payload.iv)).decrypt(base64ToBin(payload.ciphertext))
}

function decodeVaultKey(vaultKey: string): Uint8Array {
  const key = base64ToBin(vaultKey)
  if (key.length !== 32) throw new Error('Invalid vault key')
  return key
}

function isEncryptedBlob(value: unknown): value is EncryptedBlob {
  const blob = value as Partial<EncryptedBlob> | null
  return Boolean(blob) && typeof blob?.iv === 'string' && typeof blob?.ciphertext === 'string'
}

function isWalletSecret(value: unknown): value is WalletSecret {
  const secret = value as Partial<WalletSecret> | null
  return Boolean(secret) && (secret?.kind === 'mnemonic' || secret?.kind === 'wif') && typeof secret?.value === 'string' && secret.value.length > 0
}

function isWalletMetadata(value: unknown): value is WalletMetadata {
  const wallet = value as Partial<WalletMetadata> | null
  return Boolean(wallet) && typeof wallet?.id === 'string' && wallet.id.length > 0 && typeof wallet?.name === 'string'
}

function sealSecretBytes(key: Uint8Array, secret: WalletSecret): EncryptedBlob {
  return encryptBytes(key, encoder.encode(JSON.stringify(secret)))
}

export function sealVaultSecret(vaultKey: string, secret: WalletSecret): EncryptedBlob {
  if (!isWalletSecret(secret)) throw new Error('Wallet secret is malformed')
  const keyBytes = decodeVaultKey(vaultKey)
  try {
    return sealSecretBytes(keyBytes, secret)
  } finally {
    zeroBytes(keyBytes)
  }
}

export function unsealVaultSecret(vaultKey: string, sealed: EncryptedBlob): WalletSecret {
  const keyBytes = decodeVaultKey(vaultKey)
  let plaintext: Uint8Array | null = null
  let parsed: unknown
  try {
    plaintext = decryptBytes(keyBytes, sealed)
    parsed = JSON.parse(decoder.decode(plaintext))
  } catch {
    throw new Error('Unable to decrypt wallet secret')
  } finally {
    zeroBytes(keyBytes)
    if (plaintext) zeroBytes(plaintext)
  }
  if (!isWalletSecret(parsed)) throw new Error('Wallet secret is malformed')
  return parsed
}

async function derivePinKey(pin: string, salt: Uint8Array, params: { N: number; r: number; p: number }): Promise<Uint8Array> {
  return scryptAsync(encoder.encode(pin), salt, {
    N: params.N,
    r: params.r,
    p: params.p,
    dkLen: 32,
    maxmem: 128 * 1024 * 1024
  })
}

function buildV2File(
  base: Pick<StoredVaultV2, 'kdf' | 'wrappedKey'>,
  vaultKeyBytes: Uint8Array,
  wallets: WalletMetadata[],
  sealedSecrets: Record<string, EncryptedBlob>
): StoredVaultV2 {
  return {
    version: 2,
    kdf: base.kdf,
    wrappedKey: base.wrappedKey,
    metadata: encryptBytes(vaultKeyBytes, encoder.encode(JSON.stringify(wallets))),
    secrets: sealedSecrets
  }
}

function parseWallets(plaintext: Uint8Array): WalletMetadata[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(plaintext))
  } catch {
    throw new Error('Wallet vault is malformed')
  }
  if (!Array.isArray(parsed) || !parsed.every(isWalletMetadata)) {
    throw new Error('Wallet vault is malformed')
  }
  return parsed
}

function parseLegacyPayload(plaintext: Uint8Array): VaultPayload {
  let parsed: VaultPayload
  try {
    parsed = JSON.parse(decoder.decode(plaintext)) as VaultPayload
  } catch {
    throw new Error('Wallet vault is malformed')
  }
  if (!parsed || !Array.isArray(parsed.wallets) || !parsed.wallets.every(isWalletMetadata) || !parsed.secrets || typeof parsed.secrets !== 'object') {
    throw new Error('Wallet vault is malformed')
  }
  return parsed
}

export async function createVault(payload: VaultPayload, pin: string): Promise<{ file: StoredVaultV2; vaultKey: string }> {
  if (pin.length < 6) throw new Error('PIN must be at least 6 digits')
  if (!Array.isArray(payload.wallets) || !payload.wallets.every(isWalletMetadata)) throw new Error('Wallet vault is malformed')
  const vaultKeyBytes = randomBytes(32)
  const vaultKey = binToBase64(vaultKeyBytes)
  const sealedSecrets: Record<string, EncryptedBlob> = {}
  for (const wallet of payload.wallets) {
    const secret = payload.secrets[wallet.id]
    if (!isWalletSecret(secret)) throw new Error(`Missing secret for wallet ${wallet.id}`)
    sealedSecrets[wallet.id] = sealSecretBytes(vaultKeyBytes, secret)
  }
  const salt = randomBytes(16)
  const pinKey = await derivePinKey(pin, salt, KDF_PARAMS)
  try {
    const file = buildV2File(
      {
        kdf: {
          algorithm: 'scrypt',
          salt: binToBase64(salt),
          N: KDF_PARAMS.N,
          r: KDF_PARAMS.r,
          p: KDF_PARAMS.p
        },
        wrappedKey: encryptBytes(pinKey, vaultKeyBytes)
      },
      vaultKeyBytes,
      payload.wallets,
      sealedSecrets
    )
    return { file, vaultKey }
  } finally {
    zeroBytes(pinKey)
    zeroBytes(vaultKeyBytes)
  }
}

export async function unlockVaultWithPin(file: StoredVault, pin: string): Promise<OpenedVault> {
  if ((file.version !== 1 && file.version !== 2) || file.kdf.algorithm !== 'scrypt') throw new Error('Unsupported vault format')
  const pinKey = await derivePinKey(pin, base64ToBin(file.kdf.salt), { N: file.kdf.N, r: file.kdf.r, p: file.kdf.p })
  let vaultKeyBytes: Uint8Array | null = null
  try {
    try {
      vaultKeyBytes = decryptBytes(pinKey, file.wrappedKey)
    } catch {
      throw new Error('Incorrect PIN')
    }
    return openVault(file, vaultKeyBytes)
  } finally {
    zeroBytes(pinKey)
    if (vaultKeyBytes) zeroBytes(vaultKeyBytes)
  }
}

export function decryptVaultWithKey(file: StoredVault, vaultKey: string): OpenedVault {
  const keyBytes = decodeVaultKey(vaultKey)
  try {
    return openVault(file, keyBytes)
  } finally {
    zeroBytes(keyBytes)
  }
}

function openVault(file: StoredVault, vaultKeyBytes: Uint8Array): OpenedVault {
  if (vaultKeyBytes.length !== 32) throw new Error('Invalid vault key')
  const vaultKey = binToBase64(vaultKeyBytes)
  if (file.version === 2) {
    let wallets: WalletMetadata[]
    let plaintext: Uint8Array | null = null
    try {
      plaintext = decryptBytes(vaultKeyBytes, file.metadata)
      wallets = parseWallets(plaintext)
    } catch (error) {
      if (error instanceof Error && error.message === 'Wallet vault is malformed') throw error
      throw new Error('Unable to decrypt wallet vault')
    } finally {
      if (plaintext) zeroBytes(plaintext)
    }
    if (!file.secrets || typeof file.secrets !== 'object') throw new Error('Wallet vault is malformed')
    for (const wallet of wallets) {
      if (!isEncryptedBlob(file.secrets[wallet.id])) throw new Error('Wallet vault is malformed')
    }
    return {
      file,
      wallets,
      sealedSecrets: file.secrets,
      vaultKey,
      migrated: false
    }
  }
  if (file.version !== 1) throw new Error('Unsupported vault format')
  let payload: VaultPayload
  let plaintext: Uint8Array | null = null
  try {
    plaintext = decryptBytes(vaultKeyBytes, file.vault)
    payload = parseLegacyPayload(plaintext)
  } catch (error) {
    if (error instanceof Error && error.message === 'Wallet vault is malformed') throw error
    throw new Error('Unable to decrypt wallet vault')
  } finally {
    if (plaintext) zeroBytes(plaintext)
  }
  const sealedSecrets: Record<string, EncryptedBlob> = {}
  for (const wallet of payload.wallets) {
    const secret = payload.secrets[wallet.id]
    if (!isWalletSecret(secret)) throw new Error('Wallet vault is malformed')
    sealedSecrets[wallet.id] = sealSecretBytes(vaultKeyBytes, secret)
  }
  const migratedFile = buildV2File(file, vaultKeyBytes, payload.wallets, sealedSecrets)
  return {
    file: migratedFile,
    wallets: payload.wallets,
    sealedSecrets: migratedFile.secrets,
    vaultKey,
    migrated: true
  }
}

export async function rewrapVaultPin(file: StoredVault, vaultKey: string, newPin: string): Promise<StoredVault> {
  if (newPin.length < 6) throw new Error('PIN must be at least 6 digits')
  const keyBytes = decodeVaultKey(vaultKey)
  const salt = randomBytes(16)
  const pinKey = await derivePinKey(newPin, salt, KDF_PARAMS)
  try {
    return {
      ...file,
      kdf: { algorithm: 'scrypt', salt: binToBase64(salt), N: KDF_PARAMS.N, r: KDF_PARAMS.r, p: KDF_PARAMS.p },
      wrappedKey: encryptBytes(pinKey, keyBytes)
    }
  } finally {
    zeroBytes(pinKey)
    zeroBytes(keyBytes)
  }
}

/**
 * Persist wallet metadata changes without touching the sealed secret
 * ciphertexts. Adding or removing a wallet never requires decrypting existing
 * wallet secrets.
 */
export function updateVaultData(
  file: StoredVault,
  vaultKey: string,
  wallets: WalletMetadata[],
  sealedSecrets: Record<string, EncryptedBlob>
): StoredVaultV2 {
  const keyBytes = decodeVaultKey(vaultKey)
  try {
    if (file.version !== 2) throw new Error('Unsupported vault format')
    if (!wallets.every(isWalletMetadata)) throw new Error('Wallet vault is malformed')
    const nextSecrets: Record<string, EncryptedBlob> = {}
    for (const wallet of wallets) {
      const sealed = sealedSecrets[wallet.id]
      if (!isEncryptedBlob(sealed)) throw new Error(`Missing secret for wallet ${wallet.id}`)
      nextSecrets[wallet.id] = sealed
    }
    return buildV2File(file, keyBytes, wallets, nextSecrets)
  } finally {
    zeroBytes(keyBytes)
  }
}
