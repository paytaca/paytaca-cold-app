import { describe, expect, it } from 'vitest'
import {
  base64ToBin,
  binToBase64,
  binToHex,
  cashAddressToLockingBytecode,
  encodeLockingBytecodeP2pkh,
  encodeTransaction,
  hash160,
  hashTransaction,
  hexToBin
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
  BCH_SIGHASH_ALL_UTXOS_FORKID,
  analyzePsbt,
  parsePsbtBase64,
  serializePsbtBase64,
  signPsbt,
  type PsbtEntry,
  type PsbtMap,
  type RawPsbt
} from '../src/core/psbt'
import { PsbtUrCollector, createPsbtUrEncoder } from '../src/core/ur'

const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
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
    const wif = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn'
    const first = importWifWallet('Vanity', wif)
    const second = importWifWallet('Vanity', wif)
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
