/**
 * BSMS 1.0 / BIP-380 helpers for pairing a Paytaca Cold signer with the
 * watch-only wallet importer in paytaca-app.
 *
 * Record shape (exactly what paytaca-app's parseReadOnlyDescriptor expects):
 *
 *   BSMS 1.0
 *   pkh([<fingerprint>/44'/145'/0']<xpub>/0/*)#<checksum>
 *   /0/*,/1/*
 *   <first p2pkh address>
 */

const INPUT_CHARSET =
  "0123456789()[],'/*abcdefgh@:$%{}IJKLMNOPQRSTUVWXYZ&+-.;<=>?!^_|~ijklmnopqrstuvwxyzABCDEFGH`#\"\\ "
const CHECKSUM_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const GENERATOR = [0xf5dee51989n, 0xa9fdca3312n, 0x1bab10e32dn, 0x3706b1677an, 0x644d626ffdn]

function polymod(c: bigint, value: number): bigint {
  const top = c >> 35n
  c = ((c & 0x7ffffffffn) << 5n) ^ BigInt(value)
  for (let i = 0; i < 5; i++) {
    if ((top >> BigInt(i)) & 1n) c ^= GENERATOR[i]!
  }
  return c
}

export function descriptorChecksum(descriptor: string): string {
  let c = 1n
  let cls = 0
  let clscount = 0
  for (const ch of descriptor) {
    const pos = INPUT_CHARSET.indexOf(ch)
    if (pos < 0) throw new Error(`Descriptor contains an invalid character: ${JSON.stringify(ch)}`)
    c = polymod(c, pos & 31)
    cls = cls * 3 + (pos >> 5)
    clscount++
    if (clscount === 3) {
      c = polymod(c, cls)
      cls = 0
      clscount = 0
    }
  }
  if (clscount > 0) c = polymod(c, cls)
  for (let j = 0; j < 8; j++) c = polymod(c, 0)
  c ^= 1n

  let checksum = ''
  for (let j = 0; j < 8; j++) {
    checksum += CHECKSUM_CHARSET[Number((c >> BigInt(5 * (7 - j))) & 0x1fn)]
  }
  return checksum
}

export interface BsmsConfig {
  xpub: string
  masterFingerprint: string
  derivationPath: string
  firstAddress: string
}

export function buildBsmsRecord(config: BsmsConfig): string {
  const xpub = config.xpub.trim()
  if (!xpub.startsWith('xpub')) {
    throw new Error('Paytaca watch-only pairing requires a mainnet xpub')
  }
  const fingerprint = config.masterFingerprint.trim().toLowerCase()
  if (!/^[0-9a-f]{8}$/.test(fingerprint)) {
    throw new Error('Invalid master fingerprint')
  }
  const path = config.derivationPath.replace(/^m\//, '').replace(/^\//, '')
  const descriptor = `pkh([${fingerprint}/${path}]${xpub}/0/*)`
  const checksum = descriptorChecksum(descriptor)
  return [
    'BSMS 1.0',
    `${descriptor}#${checksum}`,
    '/0/*,/1/*',
    config.firstAddress
  ].join('\n')
}

export interface ParsedBsms {
  xpub: string
  masterFingerprint: string
  derivationPath: string
  firstAddress: string
  descriptor: string
  checksumValid: boolean
}

/** Minimal parser used for self-tests and for validating records before display. */
export function parseBsmsRecord(record: string): ParsedBsms {
  const lines = record.trim().split('\n').map((line) => line.trim()).filter(Boolean)
  if (lines.length !== 4) throw new Error('Invalid BSMS record: expected 4 lines')
  if (lines[0] !== 'BSMS 1.0') throw new Error(`Unsupported BSMS version: ${lines[0]}`)
  const descriptorLine = lines[1]!
  const hashIndex = descriptorLine.lastIndexOf('#')
  if (hashIndex < 0) throw new Error('BSMS descriptor is missing its checksum')
  const descriptor = descriptorLine.slice(0, hashIndex)
  const checksum = descriptorLine.slice(hashIndex + 1)
  const match = descriptor.match(/^pkh\(\[([0-9a-fA-F]{8})\/([^\]]+)\](xpub[1-9A-HJ-NP-Za-km-z]+)\/0\/\*\)$/)
  if (!match) throw new Error('Unsupported BSMS descriptor shape')
  return {
    masterFingerprint: match[1]!.toLowerCase(),
    derivationPath: `m/${match[2]!.replace(/^m\//, '').replace(/^\//, '')}`,
    xpub: match[3]!,
    firstAddress: lines[3]!,
    descriptor,
    checksumValid: descriptorChecksum(descriptor) === checksum
  }
}
