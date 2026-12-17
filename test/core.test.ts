import { describe, expect, it } from 'vitest'
import { gcm } from '@noble/ciphers/aes.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { randomBytes } from '@noble/hashes/utils.js'
import {
  base64ToBin,
  binToBase64,
  binToHex,
  cashAddressToLockingBytecode,
  decodeTransaction,
  encodeLockingBytecodeP2pkh,
  encodeTransaction,
  generateSigningSerializationBCH,
  hash160,
  hash256,
  hashTransaction,
  hexToBin,
  secp256k1
} from '@bitauth/libauth'
import { descriptorChecksum, buildBsmsRecord, parseBsmsRecord } from '../src/core/bsms'
import {
  BCH_DERIVATION_PATH,
  createMnemonicWallet,
  deriveReceiveAddresses,
  deriveSigningKey,
  importBip38Wallet,
  importMnemonicWallet,
  importWifWallet,
  toTokenAwareAddress,
  validateMnemonic
} from '../src/core/wallet'
import {
  BCH_SIGHASH_ALL_FORKID,
  BCH_SIGHASH_ALL_UTXOS_FORKID,
  analyzePsbt,
  analyzePsbtForWallets,
  parsePsbtBase64,
  serializePsbtBase64,
  signPsbt,
  signPsbtForWallets,
  type PsbtEntry,
  type PsbtMap,
  type RawPsbt
} from '../src/core/psbt'
import { PsbtUrCollector, createPsbtUrEncoder } from '../src/core/ur'
import {
  createPinAttemptState,
  createVault,
  decryptVaultWithKey,
  normalizePinAttemptState,
  PIN_BACKOFF_MS,
  PIN_MAX_ATTEMPTS,
  reconcilePinAttemptState,
  recordFailedPinAttempt,
  resetPinAttemptState,
  rewrapVaultPin,
  sealVaultSecret,
  unsealVaultSecret,
  unlockVaultWithPin,
  updateVaultData,
  type StoredVaultV1
} from '../src/core/vault'
import type { WalletMetadata, WalletSecret } from '../src/core/wallet'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const TEST_WIF = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn'
const RECIPIENT = 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a'

function u32(value: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, value, true)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function entry(keyType: number, data: Uint8Array, value: Uint8Array): PsbtEntry {
  return { key: concat(Uint8Array.from([keyType]), data), value }
}

function derivationValue(fingerprintHex: string, indexes: number[]): Uint8Array {
  return concat(hexToBin(fingerprintHex), ...indexes.map(u32))
}

function hardened(index: number): number {
  return index + 0x80000000
}

function map(entries: PsbtEntry[] = []): PsbtMap {
  return { entries }
}

describe('BSMS pairing', () => {
  it('matches the BIP380 descriptor checksum example', () => {
    expect(descriptorChecksum('raw(deadbeef)')).toBe('89f8spxm')
  })

  it('builds a record paytaca-app can parse', () => {
    const wallet = importMnemonicWallet('Cold', MNEMONIC)
    const parsed = parseBsmsRecord(wallet.metadata.bsms)
    expect(parsed.checksumValid).toBe(true)
    expect(parsed.xpub).toBe(wallet.metadata.xpub)
    expect(parsed.masterFingerprint).toBe(wallet.metadata.fingerprint)
    expect(parsed.derivationPath).toBe(BCH_DERIVATION_PATH)
    expect(parsed.firstAddress).toBe(wallet.metadata.firstAddress)
    expect(wallet.metadata.bsms.split('\n')[2]).toBe('/0/*,/1/*')
    expect(parsed.firstAddress.startsWith('bitcoincash:q')).toBe(true)
    expect(() =>
      buildBsmsRecord({
        xpub: 'tpubbad',
        masterFingerprint: wallet.metadata.fingerprint,
        derivationPath: BCH_DERIVATION_PATH,
        firstAddress: wallet.metadata.firstAddress
      })
    ).toThrow()
  })
})

describe('wallet engine', () => {
  it('generates and validates mnemonics', () => {
    const created = createMnemonicWallet('Generated', 24)
    expect(created.metadata.wordCount).toBe(24)
    expect(validateMnemonic(created.secret.value)).toBe(true)
    expect(validateMnemonic(MNEMONIC)).toBe(true)
    expect(validateMnemonic(MNEMONIC.replace('about', 'abandon'))).toBe(false)
  })

  it('derives deterministically and produces valid receive/change addresses', () => {
    const first = importMnemonicWallet('Cold', `  ${MNEMONIC.toUpperCase()}  `)
    const second = importMnemonicWallet('Cold 2', MNEMONIC)
    expect(first.metadata.xpub).toBe(second.metadata.xpub)
    expect(first.metadata.fingerprint).toBe(second.metadata.fingerprint)
    expect(first.metadata.firstAddress).toBe(second.metadata.firstAddress)
    expect(first.metadata.xpub.startsWith('xpub')).toBe(true)
    const receive = deriveReceiveAddresses(first.metadata.xpub, 0, 3)
    const change = deriveReceiveAddresses(first.metadata.xpub, 1, 2)
    expect(receive).toHaveLength(3)
    expect(new Set([...receive, ...change].map((item) => item.address)).size).toBe(5)
    expect(deriveSigningKey(first.secret, "m/44'/145'/0'/0/0").address).toBe(first.metadata.firstAddress)

    // Pagination: a second page starts at 0/10 and continues through 0/19.
    const secondPage = deriveReceiveAddresses(first.metadata.xpub, 0, 10, 10)
    expect(secondPage).toHaveLength(10)
    expect(secondPage[0]!.path).toBe('0/10')
    expect(secondPage[9]!.path).toBe('0/19')
    expect(secondPage[0]!.address).toBe(deriveSigningKey(first.secret, "m/44'/145'/0'/0/10").address)
    expect(secondPage[0]!.address).not.toBe(receive[0]!.address)

    // Token-aware CashAddress uses the z-prefixed payload for the same script.
    const tokenAddress = toTokenAwareAddress(first.metadata.firstAddress)
    expect(tokenAddress.startsWith('bitcoincash:z')).toBe(true)
    expect(tokenAddress).not.toBe(first.metadata.firstAddress)
    expect(toTokenAwareAddress(tokenAddress)).toBe(tokenAddress)
  })

  it('imports a known mainnet WIF deterministically', () => {
    const first = importWifWallet('Vanity', TEST_WIF)
    const second = importWifWallet('Vanity', TEST_WIF)
    expect(first.metadata.xpub).toBe(second.metadata.xpub)
    expect(first.metadata.xpub.startsWith('xpub')).toBe(true)
    expect(parseBsmsRecord(first.metadata.bsms).checksumValid).toBe(true)
    expect(deriveSigningKey(first.secret, "m/44'/145'/0'/0/0").address).toBe(first.metadata.firstAddress)
    expect(() => importWifWallet('Bad', 'not-a-wif')).toThrow()
  })

  it('decrypts BIP38 test vector 1 (non-EC multiplied)', async () => {
    const encrypted = '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg'
    const imported = await importBip38Wallet('BIP38', encrypted, 'TestingOneTwoThree')
    expect(imported.secret.kind).toBe('wif')
    // The decrypted key is CBF4B9F7…33A5; libauth encodes it as compressed WIF.
    expect(imported.secret.value).toBe('L44B5gGEpqEDRS9vVPz7QT35jcBG2r3CZwSwQ4fCewXAhAhqGVpP')
    expect(imported.metadata.source).toBe('bip38')
    expect(imported.metadata.firstAddress.startsWith('bitcoincash:q')).toBe(true)
    await expect(importBip38Wallet('BIP38', encrypted, 'wrong')).rejects.toThrow()
  })
})

const vaultEncoder = new TextEncoder()

function encryptLegacyBlob(key: Uint8Array, plaintext: Uint8Array) {
  const iv = randomBytes(12)
  return {
    iv: binToBase64(iv),
    ciphertext: binToBase64(gcm(key, iv).encrypt(plaintext))
  }
}

async function makeLegacyVaultV1(
  wallets: WalletMetadata[],
  secrets: Record<string, WalletSecret>,
  pin = '123456'
): Promise<{ file: StoredVaultV1; vaultKey: string }> {
  const vaultKeyBytes = randomBytes(32)
  const salt = randomBytes(16)
  const pinKey = await scryptAsync(vaultEncoder.encode(pin), salt, {
    N: 16384,
    r: 8,
    p: 1,
    dkLen: 32,
    maxmem: 128 * 1024 * 1024
  })
  return {
    file: {
      version: 1,
      kdf: { algorithm: 'scrypt', salt: binToBase64(salt), N: 16384, r: 8, p: 1 },
      wrappedKey: encryptLegacyBlob(pinKey, vaultKeyBytes),
      vault: encryptLegacyBlob(vaultKeyBytes, vaultEncoder.encode(JSON.stringify({ wallets, secrets })))
    },
    vaultKey: binToBase64(vaultKeyBytes)
  }
}

describe('encrypted vault', () => {
  it('seals each wallet secret separately and decrypts only on demand', async () => {
    const cold = importMnemonicWallet('Cold', MNEMONIC)
    const vanity = importWifWallet('Vanity', TEST_WIF)
    const { file } = await createVault(
      {
        wallets: [cold.metadata, vanity.metadata],
        secrets: { [cold.metadata.id]: cold.secret, [vanity.metadata.id]: vanity.secret }
      },
      '123456'
    )
    expect(file.version).toBe(2)
    expect(file.secrets[cold.metadata.id]).toBeTruthy()
    expect(file.secrets[vanity.metadata.id]).toBeTruthy()
    expect(JSON.stringify(file)).not.toContain(MNEMONIC)
    expect(JSON.stringify(file)).not.toContain(TEST_WIF)

    const opened = await unlockVaultWithPin(file, '123456')
    expect(opened.migrated).toBe(false)
    expect(opened.wallets.map((wallet) => wallet.id)).toEqual([cold.metadata.id, vanity.metadata.id])
    expect(Object.keys(opened.sealedSecrets)).toEqual([cold.metadata.id, vanity.metadata.id])
    expect(JSON.stringify(opened)).not.toContain(MNEMONIC)
    expect(JSON.stringify(opened)).not.toContain(TEST_WIF)
    expect(unsealVaultSecret(opened.vaultKey, opened.sealedSecrets[cold.metadata.id]!)).toEqual(cold.secret)
    expect(unsealVaultSecret(opened.vaultKey, opened.sealedSecrets[vanity.metadata.id]!)).toEqual(vanity.secret)
    await expect(unlockVaultWithPin(file, '000000')).rejects.toThrow('Incorrect PIN')
  })

  it('updates metadata without re-encrypting existing sealed secrets', async () => {
    const cold = importMnemonicWallet('Cold', MNEMONIC)
    const { file } = await createVault(
      { wallets: [cold.metadata], secrets: { [cold.metadata.id]: cold.secret } },
      '123456'
    )
    const opened = await unlockVaultWithPin(file, '123456')
    const vanity = importWifWallet('Vanity', TEST_WIF)
    const sealedVanity = sealVaultSecret(opened.vaultKey, vanity.secret)
    const added = updateVaultData(opened.file, opened.vaultKey, [cold.metadata, vanity.metadata], {
      ...opened.sealedSecrets,
      [vanity.metadata.id]: sealedVanity
    })
    expect(added.secrets[cold.metadata.id]).toEqual(opened.sealedSecrets[cold.metadata.id])

    const reopened = decryptVaultWithKey(added, opened.vaultKey)
    expect(reopened.wallets.map((wallet) => wallet.id)).toEqual([cold.metadata.id, vanity.metadata.id])
    expect(unsealVaultSecret(reopened.vaultKey, reopened.sealedSecrets[vanity.metadata.id]!)).toEqual(vanity.secret)

    const removed = updateVaultData(reopened.file, reopened.vaultKey, [cold.metadata], reopened.sealedSecrets)
    expect(Object.keys(removed.secrets)).toEqual([cold.metadata.id])
    expect(removed.secrets[cold.metadata.id]).toEqual(opened.sealedSecrets[cold.metadata.id])

    const rewrapped = await rewrapVaultPin(removed, reopened.vaultKey, '654321')
    await expect(unlockVaultWithPin(rewrapped, '123456')).rejects.toThrow('Incorrect PIN')
    const unlocked = await unlockVaultWithPin(rewrapped, '654321')
    expect(unlocked.wallets.map((wallet) => wallet.id)).toEqual([cold.metadata.id])
    expect(unsealVaultSecret(unlocked.vaultKey, unlocked.sealedSecrets[cold.metadata.id]!)).toEqual(cold.secret)
  })

  it('upgrades a legacy v1 vault to per-wallet sealed secrets on unlock', async () => {
    const cold = importMnemonicWallet('Cold', MNEMONIC)
    const legacy = await makeLegacyVaultV1([cold.metadata], { [cold.metadata.id]: cold.secret })
    const opened = await unlockVaultWithPin(legacy.file, '123456')
    expect(opened.migrated).toBe(true)
    expect(opened.file.version).toBe(2)
    expect(opened.vaultKey).toBe(legacy.vaultKey)
    expect(Object.keys(opened.file.secrets)).toEqual([cold.metadata.id])
    expect(JSON.stringify(opened.file)).not.toContain(MNEMONIC)
    expect(unsealVaultSecret(opened.vaultKey, opened.sealedSecrets[cold.metadata.id]!)).toEqual(cold.secret)

    const reopened = decryptVaultWithKey(opened.file, opened.vaultKey)
    expect(reopened.migrated).toBe(false)
    expect(reopened.wallets.map((wallet) => wallet.id)).toEqual([cold.metadata.id])
    expect(unsealVaultSecret(reopened.vaultKey, reopened.sealedSecrets[cold.metadata.id]!)).toEqual(cold.secret)
  })
})

function makePsbtFixture() {
  const wallet = importMnemonicWallet('Cold', MNEMONIC)
  const receiveKey = deriveSigningKey(wallet.secret, "m/44'/145'/0'/0/0")
  const changeKey = deriveSigningKey(wallet.secret, "m/44'/145'/0'/1/0")
  const receiveScript = encodeLockingBytecodeP2pkh(hash160(receiveKey.publicKey))
  const recipientAddress = cashAddressToLockingBytecode(RECIPIENT)
  if (typeof recipientAddress === 'string') throw new Error(recipientAddress)
  const recipientScript = recipientAddress.bytecode

  const prevTx = {
    version: 2,
    locktime: 0,
    inputs: [
      {
        outpointIndex: 0,
        outpointTransactionHash: hexToBin('11'.repeat(32)),
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array()
      }
    ],
    outputs: [{ lockingBytecode: receiveScript, valueSatoshis: 100_000n }]
  }
  const prevRaw = encodeTransaction(prevTx)
  const prevTxid = hashTransaction(prevRaw)

  const unsignedTx = {
    version: 2,
    locktime: 0,
    inputs: [
      {
        outpointIndex: 0,
        outpointTransactionHash: hexToBin(prevTxid),
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array()
      }
    ],
    outputs: [
      { lockingBytecode: recipientScript, valueSatoshis: 60_000n },
      { lockingBytecode: encodeLockingBytecodeP2pkh(hash160(changeKey.publicKey)), valueSatoshis: 39_000n }
    ]
  }
  const unsignedRaw = encodeTransaction(unsignedTx)

  const fingerprintBytes = hexToBin(wallet.metadata.fingerprint)
  const inputPath = [hardened(44), hardened(145), hardened(0), 0, 0]
  const changePath = [hardened(44), hardened(145), hardened(0), 1, 0]

  const originKeyData = concat(Uint8Array.from([7]), new TextEncoder().encode('paytaca'), Uint8Array.from([1]), new TextEncoder().encode('origin'))
  const purposeKeyData = concat(Uint8Array.from([7]), new TextEncoder().encode('paytaca'), Uint8Array.from([2]), new TextEncoder().encode('purpose'))

  const psbt: RawPsbt = {
    global: map([
      entry(0x00, new Uint8Array(), unsignedRaw),
      entry(0x04, new Uint8Array(), Uint8Array.from([1])),
      entry(0x05, new Uint8Array(), Uint8Array.from([2])),
      entry(0xfb, new Uint8Array(), u32(145)),
      { key: concat(Uint8Array.from([0xfc]), originKeyData), value: new TextEncoder().encode('paytaca-wallet') },
      { key: concat(Uint8Array.from([0xfc]), purposeKeyData), value: new TextEncoder().encode('send-bch') }
    ]),
    inputs: [
      map([
        entry(0x00, new Uint8Array(), prevRaw),
        entry(0x06, receiveKey.publicKey, derivationValue(wallet.metadata.fingerprint, inputPath))
      ])
    ],
    outputs: [
      map(),
      map([entry(0x02, changeKey.publicKey, derivationValue(wallet.metadata.fingerprint, changePath))])
    ]
  }
  return { wallet, psbt, unsignedRaw, prevRaw, receiveKey, changeKey, fingerprintBytes }
}

/** Independently splice paytaca-app's extra 0x00 after the input maps. */
function insertPaytacaInputPadding(base64: string, inputCount = 1): string {
  const bytes = base64ToBin(base64)
  const readCompact = (position: number): { value: number; size: number } => {
    const first = bytes[position]!
    if (first < 0xfd) return { value: first, size: 1 }
    if (first === 0xfd) return { value: bytes[position + 1]! | (bytes[position + 2]! << 8), size: 3 }
    if (first === 0xfe) {
      const value = new DataView(bytes.buffer, bytes.byteOffset + position + 1, 4).getUint32(0, true)
      return { value, size: 5 }
    }
    throw new Error('Unsupported test compact size')
  }
  const skipMap = (start: number): number => {
    let position = start
    while (true) {
      const keyLength = readCompact(position)
      position += keyLength.size
      if (keyLength.value === 0) return position
      position += keyLength.value
      const valueLength = readCompact(position)
      position += valueLength.size + valueLength.value
    }
  }
  let cursor = skipMap(5) // magic + global map
  for (let i = 0; i < inputCount; i++) cursor = skipMap(cursor)
  const padded = new Uint8Array(bytes.length + 1)
  padded.set(bytes.slice(0, cursor), 0)
  padded[cursor] = 0x00
  padded.set(bytes.slice(cursor), cursor + 1)
  return binToBase64(padded)
}

describe('PSBT analysis and signing', () => {
  it('summarises recipients, change, fee and Paytaca metadata', () => {
    const { wallet, psbt } = makePsbtFixture()
    const summary = analyzePsbt(serializePsbtBase64(psbt), wallet.metadata, wallet.secret)
    expect(summary.canSign).toBe(true)
    expect(summary.blockers).toEqual([])
    expect(summary.psbtVersion).toBe(145)
    expect(summary.origin).toBe('paytaca-wallet')
    expect(summary.purpose).toBe('send-bch')
    expect(summary.metadata).toEqual({ origin: 'paytaca-wallet' })
    expect(summary.totalInputSatoshis).toBe(100_000n)
    expect(summary.totalOutputSatoshis).toBe(99_000n)
    expect(summary.feeSatoshis).toBe(1_000n)
    expect(summary.recipients).toHaveLength(1)
    expect(summary.recipients[0]!.address).toBe(RECIPIENT)
    expect(summary.recipients[0]!.valueSatoshis).toBe(60_000n)
    expect(summary.changeOutputs).toHaveLength(1)
    expect(summary.changeOutputs[0]!.valueSatoshis).toBe(39_000n)
    expect(summary.inputs[0]!.signingPath).toBe("m/44'/145'/0'/0/0")
  })

  it('exposes non-purpose metadata from both Paytaca proprietary namespaces', () => {
    const { wallet, psbt } = makePsbtFixture()
    const proprietaryKey = (identifier: string, subtype: number, subKey: string) => {
      const encoded = new TextEncoder().encode(identifier)
      return concat(
        Uint8Array.from([0xfc, encoded.length]),
        encoded,
        Uint8Array.from([subtype]),
        new TextEncoder().encode(subKey)
      )
    }
    const withMetadata: RawPsbt = {
      ...psbt,
      global: map([
        ...psbt.global.entries,
        { key: proprietaryKey('paytaca', 3, 'network'), value: new TextEncoder().encode('mainnet') },
        { key: proprietaryKey('paytaca', 4, 'creator'), value: new TextEncoder().encode('Paytaca') },
        { key: proprietaryKey('metadata', 3, 'network'), value: new TextEncoder().encode('mainnet') },
        { key: proprietaryKey('metadata', 1, 'origin'), value: new TextEncoder().encode('paytaca-wallet') }
      ])
    }
    const summary = analyzePsbt(serializePsbtBase64(withMetadata), wallet.metadata, wallet.secret)
    expect(summary.metadata).toEqual({
      origin: 'paytaca-wallet',
      network: 'mainnet',
      creator: 'Paytaca'
    })
  })

  it('accepts paytaca-app output maps after the extra input-section padding byte', () => {
    const { wallet, psbt } = makePsbtFixture()
    const standard = serializePsbtBase64(psbt)
    const paytaca = insertPaytacaInputPadding(standard, 1)

    expect(parsePsbtBase64(paytaca).inputSectionPadding).toBe(true)
    expect(parsePsbtBase64(standard).inputSectionPadding).toBeUndefined()

    const summary = analyzePsbt(paytaca, wallet.metadata, wallet.secret)
    expect(summary.canSign).toBe(true)
    expect(summary.blockers).toEqual([])
    expect(summary.feeSatoshis).toBe(1_000n)
    expect(summary.recipients).toHaveLength(1)
    expect(summary.recipients[0]!.address).toBe(RECIPIENT)
    expect(summary.changeOutputs).toHaveLength(1)
    expect(summary.changeOutputs[0]!.valueSatoshis).toBe(39_000n)

    const { signedPsbtBase64 } = signPsbt(paytaca, wallet.metadata, wallet.secret)
    const signed = parsePsbtBase64(signedPsbtBase64)
    expect(signed.inputSectionPadding).toBe(true)
    expect(signed.inputs[0]!.entries.some((e) => e.key[0] === 0x02)).toBe(true)
    expect(signed.outputs[1]!.entries.some((e) => e.key[0] === 0x02)).toBe(true)

    // The Paytaca-layout signed PSBT keeps exactly one extra byte versus the
    // standard signed payload produced from the same fixture.
    const standardSigned = signPsbt(standard, wallet.metadata, wallet.secret).signedPsbtBase64
    expect(base64ToBin(signedPsbtBase64).length).toBe(base64ToBin(standardSigned).length + 1)
  })

  it('blocks output maps whose derivation does not match the output script', () => {
    const { wallet, psbt } = makePsbtFixture()
    const mismatched: RawPsbt = { ...psbt, outputs: [psbt.outputs[1]!, psbt.outputs[0]!] }
    const summary = analyzePsbt(serializePsbtBase64(mismatched), wallet.metadata, wallet.secret)
    expect(summary.canSign).toBe(false)
    expect(summary.blockers).toContain('Output #1 has a BIP32 derivation that does not match its locking script')
    expect(summary.changeOutputs).toHaveLength(0)
  })

  it('adds verifiable partial signatures and preserves all other fields', () => {
    const { wallet, psbt, unsignedRaw, prevRaw, receiveKey } = makePsbtFixture()
    const originalBase64 = serializePsbtBase64(psbt)
    const { signedPsbtBase64 } = signPsbt(originalBase64, wallet.metadata, wallet.secret)
    expect(signedPsbtBase64).not.toBe(originalBase64)

    const signed = parsePsbtBase64(signedPsbtBase64)
    expect(binToHex(signed.global.entries.find((e) => e.key[0] === 0x00)!.value)).toBe(binToHex(unsignedRaw))
    expect(binToHex(signed.inputs[0]!.entries.find((e) => e.key[0] === 0x00)!.value)).toBe(binToHex(prevRaw))
    expect(signed.outputs[1]!.entries.some((e) => e.key[0] === 0x02)).toBe(true)

    const partialSig = signed.inputs[0]!.entries.find((e) => e.key[0] === 0x02)
    expect(partialSig).toBeTruthy()
    expect(binToHex(partialSig!.key.slice(1))).toBe(binToHex(receiveKey.publicKey))
    expect(partialSig!.value[partialSig!.value.length - 1]).toBe(BCH_SIGHASH_ALL_UTXOS_FORKID)
    expect(partialSig!.value.length).toBeGreaterThan(68)

    // Original fixture still re-parses in the unsigned state.
    expect(parsePsbtBase64(originalBase64).inputs[0]!.entries.some((e) => e.key[0] === 0x02)).toBe(false)
  })

  it('refuses a PSBT whose previous transaction does not match the outpoint', async () => {
    const { wallet, psbt } = makePsbtFixture()
    const unsigned = psbt.global.entries.find((e) => e.key[0] === 0x00)!.value
    const decoded = (await import('@bitauth/libauth')).decodeTransaction(unsigned)
    if (typeof decoded === 'string') throw new Error(decoded)
    decoded.inputs[0]!.outpointTransactionHash = new Uint8Array(32).fill(9)
    psbt.global.entries.find((e) => e.key[0] === 0x00)!.value = encodeTransaction(decoded)
    const summary = analyzePsbt(serializePsbtBase64(psbt), wallet.metadata, wallet.secret)
    expect(summary.canSign).toBe(false)
    expect(summary.blockers.join(' ')).toMatch(/does not match its outpoint/)
    expect(() => signPsbt(serializePsbtBase64(psbt), wallet.metadata, wallet.secret)).toThrow()
  })

  it('shows CashToken details on outputs', async () => {
    const { wallet, psbt } = makePsbtFixture()
    const libauth = await import('@bitauth/libauth')
    const unsigned = libauth.decodeTransaction(psbt.global.entries.find((e) => e.key[0] === 0x00)!.value)
    if (typeof unsigned === 'string') throw new Error(unsigned)
    const category = new Uint8Array(32).fill(0xab)
    unsigned.outputs[0]!.token = {
      amount: 123_456n,
      category,
      nft: { capability: 'mutable', commitment: Uint8Array.from([1, 2, 3]) }
    }
    psbt.global.entries.find((e) => e.key[0] === 0x00)!.value = libauth.encodeTransaction(unsigned)
    const summary = analyzePsbt(serializePsbtBase64(psbt), wallet.metadata, wallet.secret)
    expect(summary.recipients[0]!.token?.category).toBe('ab'.repeat(32))
    expect(summary.recipients[0]!.token?.amount).toBe(123_456n)
    expect(summary.recipients[0]!.token?.nft?.capability).toBe('mutable')
    expect(summary.recipients[0]!.token?.nft?.commitment).toBe('010203')
  })
})

const MNEMONIC_B = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
const MNEMONIC_C = 'letter advice cage absurd amount doctor acoustic avoid letter advice cage above'
const INPUT_PATH = "m/44'/145'/0'/0/0"
const CHANGE_PATH = "m/44'/145'/0'/1/0"
const INPUT_PATH_INDEXES = [hardened(44), hardened(145), hardened(0), 0, 0]
const CHANGE_PATH_INDEXES = [hardened(44), hardened(145), hardened(0), 1, 0]

function makeMultisigPsbtFixture() {
  const walletA = importMnemonicWallet('Cold A', MNEMONIC)
  const walletB = importMnemonicWallet('Cold B', MNEMONIC_B)
  const walletC = importMnemonicWallet('Cold C', MNEMONIC_C)
  const cosigners = [walletA, walletB, walletC]
  const inputKeys = cosigners.map((wallet) => deriveSigningKey(wallet.secret, INPUT_PATH))
  const changeKeys = cosigners.map((wallet) => deriveSigningKey(wallet.secret, CHANGE_PATH))

  const buildRedeemScript = (keys: { publicKey: Uint8Array }[]): Uint8Array =>
    concat(
      Uint8Array.from([0x52]),
      ...keys.flatMap((key) => [Uint8Array.from([0x21]), key.publicKey]),
      Uint8Array.from([0x53, 0xae])
    )
  const toP2sh = (redeemScript: Uint8Array): Uint8Array =>
    concat(Uint8Array.from([0xa9, 0x14]), hash160(redeemScript), Uint8Array.from([0x87]))
  const redeemScript = buildRedeemScript(inputKeys)
  const changeRedeemScript = buildRedeemScript(changeKeys)
  const inputLockingBytecode = toP2sh(redeemScript)
  const changeLockingBytecode = toP2sh(changeRedeemScript)

  const recipientAddress = cashAddressToLockingBytecode(RECIPIENT)
  if (typeof recipientAddress === 'string') throw new Error(recipientAddress)

  const prevTx = {
    version: 2,
    locktime: 0,
    inputs: [
      {
        outpointIndex: 0,
        outpointTransactionHash: hexToBin('22'.repeat(32)),
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array()
      }
    ],
    outputs: [{ lockingBytecode: inputLockingBytecode, valueSatoshis: 100_000n }]
  }
  const prevRaw = encodeTransaction(prevTx)
  const prevTxid = hashTransaction(prevRaw)

  const unsignedTx = {
    version: 2,
    locktime: 0,
    inputs: [
      {
        outpointIndex: 0,
        outpointTransactionHash: hexToBin(prevTxid),
        sequenceNumber: 0xfffffffe,
        unlockingBytecode: new Uint8Array()
      }
    ],
    outputs: [
      { lockingBytecode: recipientAddress.bytecode, valueSatoshis: 60_000n },
      { lockingBytecode: changeLockingBytecode, valueSatoshis: 39_000n }
    ]
  }
  const unsignedRaw = encodeTransaction(unsignedTx)

  const derivationEntry = (
    key: { publicKey: Uint8Array },
    wallet: { metadata: WalletMetadata },
    indexes: number[]
  ): PsbtEntry => entry(0x06, key.publicKey, derivationValue(wallet.metadata.fingerprint, indexes))

  const psbt: RawPsbt = {
    global: map([
      entry(0x00, new Uint8Array(), unsignedRaw),
      entry(0xfb, new Uint8Array(), u32(145))
    ]),
    inputs: [
      map([
        entry(0x00, new Uint8Array(), prevRaw),
        entry(0x03, new Uint8Array(), u32(BCH_SIGHASH_ALL_FORKID)),
        entry(0x04, new Uint8Array(), redeemScript),
        ...cosigners.map((wallet, index) => derivationEntry(inputKeys[index]!, wallet, INPUT_PATH_INDEXES))
      ])
    ],
    outputs: [
      map(),
      map([
        entry(0x00, new Uint8Array(), changeRedeemScript),
        ...cosigners.map((wallet, index) => entry(0x02, changeKeys[index]!.publicKey, derivationValue(wallet.metadata.fingerprint, CHANGE_PATH_INDEXES)))
      ])
    ]
  }

  return {
    walletA,
    walletB,
    walletC,
    cosigners,
    inputKeys,
    changeKeys,
    redeemScript,
    changeRedeemScript,
    prevRaw,
    unsignedRaw,
    psbt
  }
}

describe('P2SH multisig signing', () => {
  it('matches BIP32 derivations across device wallets and detects P2SH change', () => {
    const { walletA, walletB, psbt } = makeMultisigPsbtFixture()
    const base64 = serializePsbtBase64(psbt)

    const summary = analyzePsbtForWallets(base64, [walletA.metadata, walletB.metadata])
    expect(summary.canSign).toBe(true)
    expect(summary.blockers).toEqual([])
    expect(summary.inputs[0]!.multisig).toEqual({ m: 2, n: 3 })
    expect(summary.inputs[0]!.signingPath).toBe(INPUT_PATH)
    expect(summary.signingWalletIds).toEqual([walletA.metadata.id, walletB.metadata.id])
    expect(summary.recipients).toHaveLength(1)
    expect(summary.recipients[0]!.address).toBe(RECIPIENT)
    expect(summary.changeOutputs).toHaveLength(1)
    expect(summary.changeOutputs[0]!.valueSatoshis).toBe(39_000n)
    expect(summary.feeSatoshis).toBe(1_000n)

    // The legacy single-wallet API keeps matching a single cosigner.
    const single = analyzePsbt(base64, walletA.metadata, walletA.secret)
    expect(single.canSign).toBe(true)
    expect(single.signingWalletIds).toEqual([walletA.metadata.id])

    // A wallet that is not part of the multisig cannot sign the input.
    const outsider = importWifWallet('Outsider', TEST_WIF)
    const rejected = analyzePsbtForWallets(base64, [outsider.metadata])
    expect(rejected.canSign).toBe(false)
    expect(rejected.blockers.join(' ')).toMatch(/not owned by any wallet on this device/)
  })

  it('adds verifiable Schnorr partial signatures with sighash 0x41 for selected wallets', () => {
    const { walletA, walletB, inputKeys, redeemScript, prevRaw, unsignedRaw, psbt } = makeMultisigPsbtFixture()
    const base64 = serializePsbtBase64(psbt)
    const { signedPsbtBase64, summary } = signPsbtForWallets(base64, [walletA.metadata, walletB.metadata], {
      [walletA.metadata.id]: walletA.secret,
      [walletB.metadata.id]: walletB.secret
    })
    expect(summary.canSign).toBe(true)

    const signed = parsePsbtBase64(signedPsbtBase64)
    expect(binToHex(signed.inputs[0]!.entries.find((e) => e.key[0] === 0x04)!.value)).toBe(binToHex(redeemScript))
    expect(signed.inputs[0]!.entries.filter((e) => e.key[0] === 0x06)).toHaveLength(3)
    const partialSigs = signed.inputs[0]!.entries.filter((e) => e.key[0] === 0x02)
    expect(partialSigs).toHaveLength(2)
    expect(new Set(partialSigs.map((entry) => binToHex(entry.key.slice(1))))).toEqual(
      new Set([binToHex(inputKeys[0]!.publicKey), binToHex(inputKeys[1]!.publicKey)])
    )

    const unsigned = decodeTransaction(unsignedRaw)
    if (typeof unsigned === 'string') throw new Error(unsigned)
    const prev = decodeTransaction(prevRaw)
    if (typeof prev === 'string') throw new Error(prev)
    const preimage = generateSigningSerializationBCH(
      {
        inputIndex: 0,
        sourceOutputs: [prev.outputs[0]!] as never,
        transaction: unsigned
      } as never,
      {
        coveredBytecode: redeemScript,
        signingSerializationType: Uint8Array.from([BCH_SIGHASH_ALL_FORKID])
      }
    )
    if (typeof preimage === 'string') throw new Error(preimage)
    const sighash = hash256(preimage)

    for (const partialSig of partialSigs) {
      expect(partialSig.value).toHaveLength(65)
      expect(partialSig.value[64]).toBe(BCH_SIGHASH_ALL_FORKID)
      const rawSignature = partialSig.value.slice(0, 64)
      const publicKey = partialSig.key.slice(1)
      expect(secp256k1.verifySignatureSchnorr(rawSignature, publicKey, sighash)).toBe(true)
    }
  })

  it('signs only with the selected wallets and rejects an empty selection', () => {
    const { walletA, walletB, inputKeys, psbt } = makeMultisigPsbtFixture()
    const base64 = serializePsbtBase64(psbt)

    const { signedPsbtBase64 } = signPsbtForWallets(base64, [walletA.metadata, walletB.metadata], {
      [walletA.metadata.id]: walletA.secret
    })
    const partialSigs = parsePsbtBase64(signedPsbtBase64).inputs[0]!.entries.filter((e) => e.key[0] === 0x02)
    expect(partialSigs).toHaveLength(1)
    expect(binToHex(partialSigs[0]!.key.slice(1))).toBe(binToHex(inputKeys[0]!.publicKey))

    expect(() => signPsbtForWallets(base64, [walletA.metadata, walletB.metadata], {})).toThrow(
      /Select a wallet that can sign input #1/
    )
  })

  it('preserves existing external partial signatures', () => {
    const { walletA, walletB, inputKeys, psbt } = makeMultisigPsbtFixture()
    const externalSignature = new Uint8Array(65).fill(0x42)
    externalSignature[64] = BCH_SIGHASH_ALL_FORKID
    psbt.inputs[0]!.entries.push(entry(0x02, inputKeys[2]!.publicKey, externalSignature))
    const base64 = serializePsbtBase64(psbt)

    const { signedPsbtBase64 } = signPsbtForWallets(base64, [walletA.metadata, walletB.metadata], {
      [walletA.metadata.id]: walletA.secret,
      [walletB.metadata.id]: walletB.secret
    })
    const partialSigs = parsePsbtBase64(signedPsbtBase64).inputs[0]!.entries.filter((e) => e.key[0] === 0x02)
    expect(partialSigs).toHaveLength(3)
    const external = partialSigs.find((entry) => binToHex(entry.key.slice(1)) === binToHex(inputKeys[2]!.publicKey))
    expect(external?.value).toEqual(externalSignature)
  })

  it('blocks tampered redeem scripts and unsupported sighash types', () => {
    const { walletA, walletB, changeRedeemScript, psbt } = makeMultisigPsbtFixture()
    const wallets = [walletA.metadata, walletB.metadata]

    const tampered: RawPsbt = {
      ...psbt,
      inputs: [
        map(
          psbt.inputs[0]!.entries.map((item) =>
            item.key[0] === 0x04 ? { key: item.key, value: changeRedeemScript } : item
          )
        )
      ]
    }
    const tamperedSummary = analyzePsbtForWallets(serializePsbtBase64(tampered), wallets)
    expect(tamperedSummary.canSign).toBe(false)
    expect(tamperedSummary.blockers).toContain('Input #1 redeem script does not match its locking script')
    expect(() =>
      signPsbtForWallets(serializePsbtBase64(tampered), wallets, { [walletA.metadata.id]: walletA.secret })
    ).toThrow(/redeem script does not match/)

    const missingRedeem: RawPsbt = {
      ...psbt,
      inputs: [map(psbt.inputs[0]!.entries.filter((item) => item.key[0] !== 0x04))]
    }
    const missingSummary = analyzePsbtForWallets(serializePsbtBase64(missingRedeem), wallets)
    expect(missingSummary.canSign).toBe(false)
    expect(missingSummary.blockers.join(' ')).toMatch(/P2SH output with no redeem script/)

    const wrongSighash: RawPsbt = {
      ...psbt,
      inputs: [
        map(
          psbt.inputs[0]!.entries.map((item) =>
            item.key[0] === 0x03 ? { key: item.key, value: u32(BCH_SIGHASH_ALL_UTXOS_FORKID) } : item
          )
        )
      ]
    }
    const sighashSummary = analyzePsbtForWallets(serializePsbtBase64(wrongSighash), wallets)
    expect(sighashSummary.canSign).toBe(false)
    expect(sighashSummary.blockers.join(' ')).toMatch(/unsupported sighash type/)
  })

  it('imports and signs a padded paytaca-app multisig PSBT over bc-ur', () => {
    const { walletA, walletB, psbt } = makeMultisigPsbtFixture()
    const padded = insertPaytacaInputPadding(serializePsbtBase64(psbt), 1)
    expect(parsePsbtBase64(padded).inputSectionPadding).toBe(true)

    const encoder = createPsbtUrEncoder(padded, 70)
    const collector = new PsbtUrCollector()
    let completed = false
    let frames = 0
    while (!completed && frames < 5000) {
      const result = collector.receive(encoder.nextPart())
      frames++
      expect(result.error).toBeUndefined()
      completed = result.complete
    }
    expect(completed).toBe(true)
    expect(collector.resultPsbtBase64()).toBe(padded)

    const summary = analyzePsbtForWallets(collector.resultPsbtBase64(), [walletA.metadata, walletB.metadata])
    expect(summary.canSign).toBe(true)
    const { signedPsbtBase64 } = signPsbtForWallets(collector.resultPsbtBase64(), [walletA.metadata, walletB.metadata], {
      [walletA.metadata.id]: walletA.secret,
      [walletB.metadata.id]: walletB.secret
    })
    const signed = parsePsbtBase64(signedPsbtBase64)
    expect(signed.inputSectionPadding).toBe(true)
    expect(signed.inputs[0]!.entries.filter((e) => e.key[0] === 0x02)).toHaveLength(2)
  })

  it('signs a paytaca-app round-tripped PSBT with empty final scriptSig and no output redeem script', () => {
    const { walletA, walletB, psbt } = makeMultisigPsbtFixture()
    const purposeKey = concat(
      Uint8Array.from([0xfc, 7]),
      new TextEncoder().encode('paytaca'),
      Uint8Array.from([2]),
      new TextEncoder().encode('purpose')
    )
    const roundTripped: RawPsbt = {
      ...psbt,
      inputs: [map([...psbt.inputs[0]!.entries, entry(0x07, new Uint8Array(), new Uint8Array())])],
      outputs: [
        psbt.outputs[0]!,
        map([
          ...psbt.outputs[1]!.entries.filter((item) => item.key[0] !== 0x00),
          { key: purposeKey, value: new TextEncoder().encode('sats-self-internal') }
        ])
      ]
    }
    const base64 = serializePsbtBase64(roundTripped)

    const summary = analyzePsbtForWallets(base64, [walletA.metadata, walletB.metadata])
    expect(summary.canSign).toBe(true)
    expect(summary.blockers).toEqual([])
    expect(summary.warnings).toEqual([])
    expect(summary.recipients).toHaveLength(2)
    expect(summary.changeOutputs).toHaveLength(0)
    const taggedOutput = summary.recipients.find((output) => output.index === 1)
    expect(taggedOutput).toBeDefined()
    expect(taggedOutput!.isChange).toBe(false)
    expect(taggedOutput!.unverifiedChange).toBe(true)
    expect(taggedOutput!.address).toBeTruthy()
    expect(taggedOutput!.derivationPaths).toHaveLength(3)
    expect(taggedOutput!.purpose).toBe('sats-self-internal')

    const { signedPsbtBase64 } = signPsbtForWallets(base64, [walletA.metadata, walletB.metadata], {
      [walletA.metadata.id]: walletA.secret,
      [walletB.metadata.id]: walletB.secret
    })
    const signed = parsePsbtBase64(signedPsbtBase64)
    expect(signed.inputs[0]!.entries.some((item) => item.key[0] === 0x07)).toBe(false)
    expect(signed.inputs[0]!.entries.filter((item) => item.key[0] === 0x02)).toHaveLength(2)
  })

  it('warns on an untagged P2SH output with derivations but no redeem script', () => {
    const { walletA, walletB, psbt } = makeMultisigPsbtFixture()
    const roundTripped: RawPsbt = {
      ...psbt,
      outputs: [
        psbt.outputs[0]!,
        map(psbt.outputs[1]!.entries.filter((item) => item.key[0] !== 0x00))
      ]
    }

    const summary = analyzePsbtForWallets(serializePsbtBase64(roundTripped), [walletA.metadata, walletB.metadata])
    expect(summary.canSign).toBe(true)
    expect(summary.changeOutputs).toHaveLength(0)
    expect(summary.recipients[1]!.unverifiedChange).toBeUndefined()
    expect(summary.warnings.join(' ')).toMatch(
      /Output #2 has BIP32 derivations without a matching redeem script/
    )
  })

  it('still blocks inputs with a non-empty final scriptSig', () => {
    const { walletA, walletB, psbt } = makeMultisigPsbtFixture()
    const finalized: RawPsbt = {
      ...psbt,
      inputs: [
        map([...psbt.inputs[0]!.entries, entry(0x07, new Uint8Array(), Uint8Array.from([0x51]))])
      ]
    }
    const base64 = serializePsbtBase64(finalized)
    const summary = analyzePsbtForWallets(base64, [walletA.metadata, walletB.metadata])
    expect(summary.canSign).toBe(false)
    expect(summary.blockers).toContain('Input #1 is already finalized')
    expect(() =>
      signPsbtForWallets(base64, [walletA.metadata, walletB.metadata], { [walletA.metadata.id]: walletA.secret })
    ).toThrow(/already finalized/)
  })
})

describe('PIN retry policy', () => {
  it('applies the exact backoff schedule across attempts 1 through 9', () => {
    const expectedDelays: Record<number, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 30_000,
      5: 60_000,
      6: 300_000,
      7: 900_000,
      8: 3_600_000,
      9: 3_600_000
    }
    for (let attempt = 1; attempt <= 9; attempt++) {
      expect(PIN_BACKOFF_MS[attempt]).toBe(expectedDelays[attempt])
    }

    const base = 1_700_000_000_000
    let state = createPinAttemptState(base)
    for (let attempt = 1; attempt <= 9; attempt++) {
      const now = base + attempt * 1_000
      state = recordFailedPinAttempt(state, now)
      expect(state.failedAttempts).toBe(attempt)
      expect(state.lastObservedWallTime).toBe(now)
      const delay = expectedDelays[attempt]!
      expect(state.lockoutUntil).toBe(delay > 0 ? now + delay : 0)
    }
    expect(state.failedAttempts).toBe(PIN_MAX_ATTEMPTS - 1)
    expect(state.lockoutUntil).toBe(base + 9_000 + 3_600_000)
  })

  it('reaches the hard limit on attempt 10 and clamps persisted counters', () => {
    const base = 1_700_000_000_000
    const state = { failedAttempts: 9, lockoutUntil: 0, lastObservedWallTime: base }
    const finalState = recordFailedPinAttempt(state, base + 1_000)
    expect(finalState.failedAttempts).toBe(PIN_MAX_ATTEMPTS)
    expect(finalState.lockoutUntil).toBe(0)
    expect(normalizePinAttemptState({ failedAttempts: 99 }, base).failedAttempts).toBe(PIN_MAX_ATTEMPTS)
    expect(normalizePinAttemptState({ failedAttempts: -5 }, base).failedAttempts).toBe(0)
    expect(normalizePinAttemptState(null, base)).toEqual(createPinAttemptState(base))
  })

  it('resets failedAttempts and lockout state on a valid PIN', () => {
    const base = 1_700_000_000_000
    const state = { failedAttempts: 7, lockoutUntil: base + 900_000, lastObservedWallTime: base }
    expect(resetPinAttemptState(base + 200_000)).toEqual({
      failedAttempts: 0,
      lockoutUntil: 0,
      lastObservedWallTime: base + 200_000
    })
    expect(state.failedAttempts).toBe(7)
  })

  it('extends an active lockout when the system clock moves backward', () => {
    const base = 1_700_000_000_000
    const state = { failedAttempts: 4, lockoutUntil: base + 30_000, lastObservedWallTime: base }
    const rolledBack = reconcilePinAttemptState(state, base - 10_000)
    expect(rolledBack.lockoutUntil).toBe(base + 40_000)
    expect(rolledBack.lockoutUntil - (base - 10_000)).toBe(50_000)
    expect(rolledBack.lastObservedWallTime).toBe(base)
    expect(rolledBack.failedAttempts).toBe(4)

    const expired = reconcilePinAttemptState(
      { failedAttempts: 4, lockoutUntil: base + 30_000, lastObservedWallTime: base + 30_000 },
      base + 30_000
    )
    expect(expired.lockoutUntil).toBe(base + 30_000)
    const rollbackBeforeExpiry = reconcilePinAttemptState(
      { failedAttempts: 4, lockoutUntil: base + 30_000, lastObservedWallTime: base + 35_000 },
      base + 10_000
    )
    expect(rollbackBeforeExpiry.lockoutUntil).toBe(base + 55_000)
    expect(rollbackBeforeExpiry.lastObservedWallTime).toBe(base + 35_000)

    let lockoutSetDuringRollback = recordFailedPinAttempt(
      { failedAttempts: 3, lockoutUntil: 0, lastObservedWallTime: base },
      base - 10_000
    )
    expect(lockoutSetDuringRollback.lockoutUntil).toBe(base - 10_000 + 30_000)
    lockoutSetDuringRollback = reconcilePinAttemptState(
      { ...lockoutSetDuringRollback, lockoutUntil: base - 10_000 + 30_000 },
      base - 10_000 + 1_000
    )
    expect(lockoutSetDuringRollback.lockoutUntil).toBe(base + 29_000)
    expect(lockoutSetDuringRollback.lastObservedWallTime).toBe(base)
  })
})

describe('BC-UR framing', () => {
  it('round-trips a multi-fragment PSBT through the collector', () => {
    const { wallet, psbt } = makePsbtFixture()
    const psbtBase64 = serializePsbtBase64(psbt)
    const encoder = createPsbtUrEncoder(psbtBase64, 70)
    const collector = new PsbtUrCollector()
    let completed = false
    let frames = 0
    while (!completed && frames < 5000) {
      const part = encoder.nextPart()
      frames++
      const result = collector.receive(part)
      expect(result.error).toBeUndefined()
      completed = result.complete
    }
    expect(completed).toBe(true)
    expect(frames).toBeGreaterThan(1)
    expect(collector.resultPsbtBase64()).toBe(psbtBase64)
    expect(analyzePsbt(collector.resultPsbtBase64(), wallet.metadata, wallet.secret).canSign).toBe(true)
  })

  it('ignores duplicate animation frames and keeps progress intact', () => {
    const psbtBase64 = binToBase64(new Uint8Array(300).fill(7))
    const encoder = createPsbtUrEncoder(psbtBase64, 70)
    const collector = new PsbtUrCollector()
    const first = encoder.nextPart()
    expect(collector.receive(first).duplicate).toBe(false)
    expect(collector.receive(first).duplicate).toBe(true)
    expect(collector.receive('ur:crypto-psbt/1-1/not-valid').error).toBeTruthy()
  })
})
