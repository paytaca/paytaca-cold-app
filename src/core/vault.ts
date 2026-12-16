/**
 * Encrypted-at-rest vault.
 *
 * - The random 32-byte vault key encrypts the wallet payload with AES-256-GCM.
 * - The PIN wraps that vault key with a key derived via scrypt.
 * - A copy of the vault key may be kept in OS secure storage for biometric unlock.
 *   The biometric prompt is enforced by the app before that copy is read.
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

export interface StoredVault {
  version: 1;
  kdf: {
    algorithm: 'scrypt';
    salt: string;
    N: number;
    r: number;
    p: number;
  };
  wrappedKey: {
    iv: string;
    ciphertext: string;
  };
  vault: {
    iv: string;
    ciphertext: string;
  };
}

const KDF_PARAMS = { N: 16384, r: 8, p: 1 } as const
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encryptBytes(key: Uint8Array, plaintext: Uint8Array): { iv: string; ciphertext: string } {
  const iv = randomBytes(12)
  const ciphertext = gcm(key, iv).encrypt(plaintext)
  return { iv: binToBase64(iv), ciphertext: binToBase64(ciphertext) }
}

function decryptBytes(key: Uint8Array, payload: { iv: string; ciphertext: string }): Uint8Array {
  return gcm(key, base64ToBin(payload.iv)).decrypt(base64ToBin(payload.ciphertext))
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

export async function createVault(payload: VaultPayload, pin: string): Promise<{ file: StoredVault; vaultKey: string }> {
  if (pin.length < 6) throw new Error('PIN must be at least 6 digits')
  const vaultKeyBytes = randomBytes(32)
  const vaultKey = binToBase64(vaultKeyBytes)
  const salt = randomBytes(16)
  const pinKey = await derivePinKey(pin, salt, KDF_PARAMS)
  const file: StoredVault = {
    version: 1,
    kdf: {
      algorithm: 'scrypt',
      salt: binToBase64(salt),
      N: KDF_PARAMS.N,
      r: KDF_PARAMS.r,
      p: KDF_PARAMS.p
    },
    wrappedKey: encryptBytes(pinKey, vaultKeyBytes),
    vault: encryptBytes(vaultKeyBytes, encoder.encode(JSON.stringify(payload)))
  }
  return { file, vaultKey }
}

export async function unlockVaultWithPin(file: StoredVault, pin: string): Promise<{ payload: VaultPayload; vaultKey: string }> {
  if (file.version !== 1 || file.kdf.algorithm !== 'scrypt') throw new Error('Unsupported vault format')
  const pinKey = await derivePinKey(pin, base64ToBin(file.kdf.salt), { N: file.kdf.N, r: file.kdf.r, p: file.kdf.p })
  let vaultKeyBytes: Uint8Array
  try {
    vaultKeyBytes = decryptBytes(pinKey, file.wrappedKey)
  } catch {
    throw new Error('Incorrect PIN')
  }
  return { payload: decryptVault(file, vaultKeyBytes), vaultKey: binToBase64(vaultKeyBytes) }
}

export function decryptVaultWithKey(file: StoredVault, vaultKey: string): VaultPayload {
  return decryptVault(file, base64ToBin(vaultKey))
}

function decryptVault(file: StoredVault, vaultKeyBytes: Uint8Array): VaultPayload {
  if (vaultKeyBytes.length !== 32) throw new Error('Invalid vault key')
  let plaintext: Uint8Array
  try {
    plaintext = decryptBytes(vaultKeyBytes, file.vault)
  } catch {
    throw new Error('Unable to decrypt wallet vault')
  }
  const parsed = JSON.parse(decoder.decode(plaintext)) as VaultPayload
  if (!parsed || !Array.isArray(parsed.wallets) || typeof parsed.secrets !== 'object') {
    throw new Error('Wallet vault is malformed')
  }
  return parsed
}

export async function rewrapVaultPin(file: StoredVault, vaultKey: string, newPin: string): Promise<StoredVault> {
  if (newPin.length < 6) throw new Error('PIN must be at least 6 digits')
  const salt = randomBytes(16)
  const pinKey = await derivePinKey(newPin, salt, KDF_PARAMS)
  return {
    ...file,
    kdf: { algorithm: 'scrypt', salt: binToBase64(salt), N: KDF_PARAMS.N, r: KDF_PARAMS.r, p: KDF_PARAMS.p },
    wrappedKey: encryptBytes(pinKey, base64ToBin(vaultKey))
  }
}

export function encryptVaultPayload(file: StoredVault, vaultKey: string, payload: VaultPayload): StoredVault {
  const key = base64ToBin(vaultKey)
  if (key.length !== 32) throw new Error('Invalid vault key')
  return {
    ...file,
    vault: encryptBytes(key, encoder.encode(JSON.stringify(payload)))
  }
}
