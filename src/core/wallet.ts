/**
 * Offline BCH wallet engine.
 *
 * Everything in this file is deterministic, local-only key work built on
 * @bitauth/libauth. No network, storage, or UI concerns live here.
 */
import {
  binToHex,
  cashAddressToLockingBytecode,
  decodeBip39Mnemonic,
  decodeHdPublicKey,
  decodePrivateKeyWif,
  deriveHdPath,
  deriveHdPathRelative,
  deriveHdPrivateNodeFromBip39Mnemonic,
  deriveHdPrivateNodeFromSeed,
  deriveHdPublicNode,
  deriveHdPublicNodeIdentifier,
  encodeBip39Mnemonic,
  encodeHdPublicKey,
  encodeLockingBytecodeP2pkh,
  encodePrivateKeyWif,
  generateBip39Mnemonic,
  hash160,
  lockingBytecodeToCashAddress,
  type HdPrivateNodeValid,
  type HdPublicNodeValid
} from '@bitauth/libauth'
import bip38 from '@asoltys/bip38'
import { buildBsmsRecord } from './bsms'

export const BCH_DERIVATION_PATH = "m/44'/145'/0'"
export const BCH_COIN_TYPE = 145

export type WalletSource = 'mnemonic' | 'wif' | 'bip38'

export interface WalletSecret {
  kind: 'mnemonic' | 'wif'
  /** Normalized BIP39 phrase, or the mainnet WIF private key. */
  value: string
}

export interface WalletMetadata {
  id: string
  name: string
  source: WalletSource
  createdAt: number
  fingerprint: string
  derivationPath: string
  xpub: string
  bsms: string
  firstAddress: string
  wordCount?: number
}

export interface AccountMaterial {
  root: HdPrivateNodeValid
  account: HdPrivateNodeValid
  accountPublic: HdPublicNodeValid
  fingerprint: string
  derivationPath: string
  xpub: string
}

export interface SigningKey {
  privateKey: Uint8Array
  publicKey: Uint8Array
  path: string
  address: string
}

function isError(value: unknown): value is string {
  return typeof value === 'string'
}

export function normalizeMnemonic(input: string): string {
  return input.trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ')
}

export function normalizeFullPath(path: string): string {
  const trimmed = path.trim()
  if (trimmed.startsWith('m/')) return trimmed
  if (trimmed === 'm') return 'm'
  return `m/${trimmed.replace(/^\/+/, '')}`
}

export function isBip38Key(input: string): boolean {
  return /^6P[1-9A-HJ-NP-Za-km-z]{20,}$/.test(input.trim())
}

export function isWif(input: string): boolean {
  const trimmed = input.trim()
  if (!/^[5KL9c][1-9A-HJ-NP-Za-km-z]{40,}$/.test(trimmed)) return false
  return !isError(decodePrivateKeyWif(trimmed))
}

export function validateMnemonic(input: string): boolean {
  const phrase = normalizeMnemonic(input)
  if (!phrase) return false
  const words = phrase.split(' ').length
  if (![12, 15, 18, 21, 24].includes(words)) return false
  return !isError(decodeBip39Mnemonic(phrase))
}

export function generateMnemonic(wordCount: 12 | 24 = 12): string {
  if (wordCount === 12) return generateBip39Mnemonic()
  if (wordCount !== 24) throw new Error('Only 12 or 24 word mnemonics are supported')
  const entropy = new Uint8Array(32)
  globalThis.crypto.getRandomValues(entropy)
  const encoded = encodeBip39Mnemonic(entropy)
  if (isError(encoded)) throw new Error(encoded)
  return encoded.phrase
}

/**
 * Turn a stored secret into a BIP32 root.
 *
 * Mnemonics use the standard BIP39 → BIP32 seed pipeline. WIF/BIP38 keys have
 * no chain code of their own, so the 32 key bytes are used as a BIP32 seed
 * (`deriveHdPrivateNodeFromSeed`). That gives a deterministic BIP44 account
 * that can be paired through an xpub/BSMS record and recovered later from the
 * same WIF. The UI labels this scheme explicitly.
 */
export function deriveRootNode(secret: WalletSecret): HdPrivateNodeValid {
  if (secret.kind === 'mnemonic') {
    const phrase = normalizeMnemonic(secret.value)
    if (!validateMnemonic(phrase)) throw new Error('Invalid BIP39 mnemonic phrase or checksum')
    return deriveHdPrivateNodeFromBip39Mnemonic(phrase)
  }

  const decoded = decodePrivateKeyWif(secret.value.trim())
  if (isError(decoded)) throw new Error(decoded)
  if (decoded.type !== 'mainnet' && decoded.type !== 'mainnetUncompressed') {
    throw new Error('Only mainnet WIF private keys are supported')
  }
  return deriveHdPrivateNodeFromSeed(decoded.privateKey)
}

export function deriveAccountMaterial(secret: WalletSecret): AccountMaterial {
  const root = deriveRootNode(secret)
  const rootPublic = deriveHdPublicNode(root)
  const identifier = deriveHdPublicNodeIdentifier(rootPublic)
  const fingerprint = binToHex(identifier.slice(0, 4))

  const account = deriveHdPath(root, BCH_DERIVATION_PATH)
  if (isError(account)) throw new Error(account)
  const accountPublic = deriveHdPublicNode(account)
  const encoded = encodeHdPublicKey({ node: accountPublic, network: 'mainnet' })
  if (isError(encoded)) throw new Error(encoded)

  return {
    root,
    account,
    accountPublic,
    fingerprint,
    derivationPath: BCH_DERIVATION_PATH,
    xpub: encoded.hdPublicKey
  }
}

export function publicNodeToCashAddress(node: HdPublicNodeValid): string {
  const lockingBytecode = encodeLockingBytecodeP2pkh(hash160(node.publicKey))
  const result = lockingBytecodeToCashAddress({ prefix: 'bitcoincash', bytecode: lockingBytecode })
  if (isError(result)) throw new Error(result)
  return result.address
}

export function deriveAddressAtNode(node: HdPrivateNodeValid, relativePath: string): string {
  const child = deriveHdPathRelative(node, relativePath)
  if (isError(child)) throw new Error(child)
  return publicNodeToCashAddress(deriveHdPublicNode(child))
}

export function deriveAddressFromXpub(xpub: string, relativePath: string): string {
  const decoded = decodeHdPublicKey(xpub)
  if (isError(decoded)) throw new Error(decoded)
  if (decoded.network !== 'mainnet') throw new Error('Only mainnet xpubs are supported')
  const child = deriveHdPathRelative(decoded.node, relativePath)
  if (isError(child)) throw new Error(child)
  return publicNodeToCashAddress(child)
}

/**
 * Convert a CashAddress to its token-aware (CashTokens) form. Token-aware
 * addresses use the P2PKHWithTokens CashAddr type (the `z…` payload) while
 * committing to the exact same locking bytecode.
 */
export function toTokenAwareAddress(address: string): string {
  const decoded = cashAddressToLockingBytecode(address.trim())
  if (typeof decoded === 'string') throw new Error(decoded)
  const converted = lockingBytecodeToCashAddress({
    prefix: decoded.prefix,
    bytecode: decoded.bytecode,
    tokenSupport: true
  })
  if (typeof converted === 'string') throw new Error(converted)
  return converted.address
}

export function deriveReceiveAddresses(
  xpub: string,
  branch: 0 | 1,
  count = 10,
  startIndex = 0
): Array<{ path: string; address: string }> {
  if (!Number.isInteger(startIndex) || startIndex < 0) throw new Error('Invalid address start index')
  return Array.from({ length: count }, (_, offset) => {
    const index = startIndex + offset
    const relativePath = `${branch}/${index}`
    return { path: relativePath, address: deriveAddressFromXpub(xpub, relativePath) }
  })
}

export function newWalletId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  return binToHex(bytes)
}

export function createWalletMetadata(options: {
  name: string
  source: WalletSource
  secret: WalletSecret
  id?: string
  createdAt?: number
  wordCount?: number
}): WalletMetadata {
  const material = deriveAccountMaterial(options.secret)
  const firstAddress = deriveAddressAtNode(material.account, '0/0')
  const bsms = buildBsmsRecord({
    xpub: material.xpub,
    masterFingerprint: material.fingerprint,
    derivationPath: material.derivationPath,
    firstAddress
  })
  return {
    id: options.id ?? newWalletId(),
    name: options.name.trim() || 'Cold Wallet',
    source: options.source,
    createdAt: options.createdAt ?? Date.now(),
    fingerprint: material.fingerprint,
    derivationPath: material.derivationPath,
    xpub: material.xpub,
    bsms,
    firstAddress,
    ...(options.wordCount ? { wordCount: options.wordCount } : {})
  }
}

export function createMnemonicWallet(name: string, wordCount: 12 | 24 = 12): { metadata: WalletMetadata; secret: WalletSecret } {
  const phrase = generateMnemonic(wordCount)
  const secret: WalletSecret = { kind: 'mnemonic', value: phrase }
  return {
    metadata: createWalletMetadata({ name, source: 'mnemonic', secret, wordCount }),
    secret
  }
}

export function importMnemonicWallet(name: string, phraseInput: string): { metadata: WalletMetadata; secret: WalletSecret } {
  const phrase = normalizeMnemonic(phraseInput)
  if (!validateMnemonic(phrase)) throw new Error('Invalid recovery phrase. Check the words and order.')
  const secret: WalletSecret = { kind: 'mnemonic', value: phrase }
  return {
    metadata: createWalletMetadata({
      name,
      source: 'mnemonic',
      secret,
      wordCount: phrase.split(' ').length
    }),
    secret
  }
}

export function importWifWallet(name: string, wifInput: string): { metadata: WalletMetadata; secret: WalletSecret } {
  const wif = wifInput.trim()
  if (isBip38Key(wif)) throw new Error('This is a BIP38 encrypted key. Enter its passphrase to decrypt it.')
  const decoded = decodePrivateKeyWif(wif)
  if (isError(decoded)) throw new Error('Invalid WIF private key')
  if (decoded.type !== 'mainnet' && decoded.type !== 'mainnetUncompressed') {
    throw new Error('Only mainnet WIF private keys are supported')
  }
  const secret: WalletSecret = { kind: 'wif', value: wif }
  return {
    metadata: createWalletMetadata({ name, source: 'wif', secret }),
    secret
  }
}

export async function importBip38Wallet(
  name: string,
  encryptedKey: string,
  passphrase: string
): Promise<{ metadata: WalletMetadata; secret: WalletSecret }> {
  const encrypted = encryptedKey.trim()
  if (!isBip38Key(encrypted)) throw new Error('Invalid BIP38 key')
  if (!passphrase) throw new Error('Enter the BIP38 passphrase')
  let decrypted: { privateKey: Uint8Array | { toString(hex: string): string }; compressed: boolean }
  try {
    decrypted = await bip38.decryptAsync(encrypted, passphrase.normalize('NFC'), undefined, undefined)
  } catch {
    throw new Error('Could not decrypt this BIP38 key. Check the passphrase.')
  }
  const privateKey =
    decrypted.privateKey instanceof Uint8Array
      ? decrypted.privateKey
      : new Uint8Array(
          (decrypted.privateKey.toString('hex').match(/.{2}/g) ?? []).map((pair) => Number.parseInt(pair, 16))
        )
  if (privateKey.length !== 32) throw new Error('BIP38 decryption returned an invalid key')
  const wif = encodePrivateKeyWif(privateKey, 'mainnet')
  const secret: WalletSecret = { kind: 'wif', value: wif }
  return {
    metadata: createWalletMetadata({ name, source: 'bip38', secret }),
    secret
  }
}

export function deriveSigningKey(secret: WalletSecret, fullPath: string): SigningKey {
  const path = normalizeFullPath(fullPath)
  const root = deriveRootNode(secret)
  const node = deriveHdPath(root, path)
  if (isError(node)) throw new Error(`Unable to derive ${path}`)
  const publicKey = deriveHdPublicNode(node).publicKey
  const lockingBytecode = encodeLockingBytecodeP2pkh(hash160(publicKey))
  const addressResult = lockingBytecodeToCashAddress({ prefix: 'bitcoincash', bytecode: lockingBytecode })
  if (isError(addressResult)) throw new Error(addressResult)
  return {
    privateKey: node.privateKey,
    publicKey,
    path,
    address: addressResult.address
  }
}

export function getSecretMnemonic(secret: WalletSecret): string | null {
  return secret.kind === 'mnemonic' ? secret.value : null
}

export function getSecretWif(secret: WalletSecret): string | null {
  return secret.kind === 'wif' ? secret.value : null
}
