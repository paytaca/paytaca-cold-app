/**
 * Minimal, strict BIP174 codec plus a Paytaca-compatible P2PKH signer.
 *
 * paytaca-app builds single-sig BCH PSBTs with:
 *   - a global unsigned transaction (BIP174 v0 layout)
 *   - global PSBT version 145 (Paytaca's BCH marker)
 *   - non-witness UTXOs and BIP32 derivation entries on inputs
 *   - CashToken output prefixes and BIP32 derivation entries on outputs
 *
 * The codec preserves every existing key/value pair byte-for-byte. Signing only
 * adds PSBT_IN_PARTIAL_SIG entries; it never finalizes or mutates the unsigned
 * transaction, because paytaca-app verifies partial signatures on import.
 */
import {
  base64ToBin,
  binToBase64,
  binToHex,
  decodeTransaction,
  deriveHdPath,
  deriveHdPublicNode,
  encodeLockingBytecodeP2pkh,
  generateSigningSerializationBCH,
  hash160,
  hash256,
  hashTransaction,
  lockingBytecodeToCashAddress,
  secp256k1,
  type HdPrivateNodeValid
} from '@bitauth/libauth'
import { deriveRootNode, normalizeFullPath, type WalletMetadata, type WalletSecret } from './wallet'

export const PSBT_MAGIC = new Uint8Array([0x70, 0x73, 0x62, 0x74, 0xff])
export const BCH_SIGHASH_ALL_UTXOS_FORKID = 0x61

const GLOBAL_UNSIGNED_TX = 0x00
const GLOBAL_INPUT_COUNT = 0x04
const GLOBAL_OUTPUT_COUNT = 0x05
const GLOBAL_VERSION = 0xfb
const GLOBAL_PROPRIETARY = 0xfc

const IN_NON_WITNESS_UTXO = 0x00
const IN_PARTIAL_SIG = 0x02
const IN_SIGHASH_TYPE = 0x03
const IN_BIP32_DERIVATION = 0x06
const IN_FINAL_SCRIPTSIG = 0x07

const OUT_BIP32_DERIVATION = 0x02
const OUT_CASHTOKEN = 0x36

const HIGH_FEE_ABSOLUTE = 5_000_000n // 0.05 BCH

export interface PsbtEntry {
  key: Uint8Array;
  value: Uint8Array;
}

export interface PsbtMap {
  entries: PsbtEntry[];
}

export interface RawPsbt {
  global: PsbtMap;
  inputs: PsbtMap[];
  outputs: PsbtMap[];
  /**
   * paytaca-app's InputMap.serialize() appends one extra 0x00 byte after all
   * input maps, and its InputMap.deserialize() skips that byte again. Preserve
   * the quirk when a Paytaca PSBT is re-serialized (for example after signing)
   * so Paytaca can read the result.
   */
  inputSectionPadding?: boolean;
}

export interface TokenSummary {
  category: string;
  amount: bigint;
  nft?: {
    capability: 'none' | 'mutable' | 'minting' | string;
    commitment: string;
  };
}

export interface PsbtOutputSummary {
  index: number;
  address: string | null;
  scriptType: 'p2pkh' | 'p2sh' | 'nonstandard';
  scriptLabel: string;
  lockingBytecode: string;
  valueSatoshis: bigint;
  token?: TokenSummary;
  isChange: boolean;
  derivationPaths: string[];
}

export interface PsbtInputSummary {
  index: number;
  txid: string;
  vout: number;
  valueSatoshis: bigint | null;
  address: string | null;
  token?: TokenSummary;
  derivationPaths: string[];
  signingPath: string | null;
  owned: boolean;
  signable: boolean;
  reason?: string;
}

export interface PsbtSummary {
  psbtVersion: number | null;
  txVersion: number;
  locktime: number;
  origin?: string;
  purpose?: string;
  inputs: PsbtInputSummary[];
  outputs: PsbtOutputSummary[];
  recipients: PsbtOutputSummary[];
  changeOutputs: PsbtOutputSummary[];
  totalInputSatoshis: bigint | null;
  totalOutputSatoshis: bigint;
  feeSatoshis: bigint | null;
  canSign: boolean;
  blockers: string[];
  warnings: string[];
}

interface DecodedTxOutputLike {
  lockingBytecode: Uint8Array;
  valueSatoshis: bigint;
  token?: {
    amount: bigint;
    category: Uint8Array;
    nft?: { capability: string; commitment: Uint8Array };
  };
}

interface DecodedTxLike {
  version: number;
  locktime: number;
  inputs: Array<{
    outpointIndex: number;
    outpointTransactionHash: Uint8Array;
    sequenceNumber: number;
    unlockingBytecode: Uint8Array;
  }>;
  outputs: DecodedTxOutputLike[];
}

/* -------------------------------------------------------------------------- */
/* Binary helpers                                                             */
/* -------------------------------------------------------------------------- */

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function readCompactSize(data: Uint8Array, offset: number): { value: number; next: number } {
  if (offset >= data.length) throw new Error('Unexpected end of PSBT data')
  const first = data[offset]!
  if (first < 0xfd) return { value: first, next: offset + 1 }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (first === 0xfd) {
    if (offset + 3 > data.length) throw new Error('Truncated PSBT compact size')
    return { value: view.getUint16(offset + 1, true), next: offset + 3 }
  }
  if (first === 0xfe) {
    if (offset + 5 > data.length) throw new Error('Truncated PSBT compact size')
    return { value: view.getUint32(offset + 1, true), next: offset + 5 }
  }
  if (offset + 9 > data.length) throw new Error('Truncated PSBT compact size')
  const big = view.getBigUint64(offset + 1, true)
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('PSBT field is too large')
  return { value: Number(big), next: offset + 9 }
}

function writeCompactSize(value: number): Uint8Array {
  if (value < 0xfd) return Uint8Array.from([value])
  if (value <= 0xffff) {
    const out = new Uint8Array(3)
    out[0] = 0xfd
    new DataView(out.buffer).setUint16(1, value, true)
    return out
  }
  if (value <= 0xffffffff) {
    const out = new Uint8Array(5)
    out[0] = 0xfe
    new DataView(out.buffer).setUint32(1, value, true)
    return out
  }
  const out = new Uint8Array(9)
  out[0] = 0xff
  new DataView(out.buffer).setBigUint64(1, BigInt(value), true)
  return out
}

function readUint32LE(data: Uint8Array, offset: number): number {
  if (offset + 4 > data.length) throw new Error('Truncated PSBT uint32')
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(offset, true)
}

function readBytes(data: Uint8Array, offset: number, length: number): { bytes: Uint8Array; next: number } {
  if (length < 0 || offset + length > data.length) throw new Error('Unexpected end of PSBT data')
  return { bytes: data.slice(offset, offset + length), next: offset + length }
}

/* -------------------------------------------------------------------------- */
/* Map helpers                                                                */
/* -------------------------------------------------------------------------- */

function keyType(entry: PsbtEntry): number {
  return entry.key[0]!
}

function keyData(entry: PsbtEntry): Uint8Array {
  return entry.key.slice(1)
}

function makeKey(type: number, data: Uint8Array = new Uint8Array()): Uint8Array {
  return concatBytes(Uint8Array.from([type]), data)
}

function mapFind(map: PsbtMap, type: number, data?: Uint8Array): PsbtEntry | undefined {
  return map.entries.find((entry) => keyType(entry) === type && (data === undefined || bytesEqual(keyData(entry), data)))
}

function mapFindAll(map: PsbtMap, type: number): PsbtEntry[] {
  return map.entries.filter((entry) => keyType(entry) === type)
}

function mapSet(map: PsbtMap, key: Uint8Array, value: Uint8Array): void {
  const existing = map.entries.find((entry) => bytesEqual(entry.key, key))
  if (existing) existing.value = value
  else map.entries.push({ key, value })
}

/* -------------------------------------------------------------------------- */
/* Parser / serializer                                                        */
/* -------------------------------------------------------------------------- */

function parseMap(data: Uint8Array, offset: number): { map: PsbtMap; next: number } {
  const map: PsbtMap = { entries: [] }
  const seen = new Set<string>()
  let cursor = offset
  while (true) {
    const keyLen = readCompactSize(data, cursor)
    cursor = keyLen.next
    if (keyLen.value === 0) return { map, next: cursor }
    const keyRead = readBytes(data, cursor, keyLen.value)
    cursor = keyRead.next
    const valueLen = readCompactSize(data, cursor)
    cursor = valueLen.next
    const valueRead = readBytes(data, cursor, valueLen.value)
    cursor = valueRead.next
    if (keyRead.bytes.length === 0) throw new Error('Malformed PSBT: empty key')
    const keyHex = binToHex(keyRead.bytes)
    if (seen.has(keyHex)) throw new Error('Malformed PSBT: duplicate key in map')
    seen.add(keyHex)
    map.entries.push({ key: keyRead.bytes, value: valueRead.bytes })
  }
}

function serialiseMap(map: PsbtMap): Uint8Array {
  const parts: Uint8Array[] = []
  for (const entry of map.entries) {
    parts.push(writeCompactSize(entry.key.length), entry.key, writeCompactSize(entry.value.length), entry.value)
  }
  parts.push(Uint8Array.from([0x00]))
  return concatBytes(...parts)
}

function unsignedTxBytes(global: PsbtMap): Uint8Array | null {
  return mapFind(global, GLOBAL_UNSIGNED_TX)?.value ?? null
}

function decodePsbtTx(global: PsbtMap): DecodedTxLike {
  const raw = unsignedTxBytes(global)
  if (!raw) throw new Error('This PSBT does not contain an unsigned transaction (PSBTv2 is not supported)')
  const decoded = decodeTransaction(raw)
  if (typeof decoded === 'string') throw new Error(`Invalid unsigned transaction: ${decoded}`)
  return decoded as unknown as DecodedTxLike
}

export function parsePsbt(psbtBytes: Uint8Array): RawPsbt {
  if (psbtBytes.length < PSBT_MAGIC.length || !bytesEqual(psbtBytes.slice(0, PSBT_MAGIC.length), PSBT_MAGIC)) {
    throw new Error('Not a PSBT (missing psbt magic bytes)')
  }
  let cursor = PSBT_MAGIC.length
  const globalResult = parseMap(psbtBytes, cursor)
  const global = globalResult.map
  cursor = globalResult.next

  let inputCount: number
  let outputCount: number
  const rawTx = unsignedTxBytes(global)
  if (rawTx) {
    const tx = decodeTransaction(rawTx)
    if (typeof tx === 'string') throw new Error(`Invalid unsigned transaction: ${tx}`)
    inputCount = tx.inputs.length
    outputCount = tx.outputs.length
  } else {
    const inCount = mapFind(global, GLOBAL_INPUT_COUNT)
    const outCount = mapFind(global, GLOBAL_OUTPUT_COUNT)
    if (!inCount || !outCount) throw new Error('PSBT is missing its input/output counts')
    inputCount = readCompactSize(inCount.value, 0).value
    outputCount = readCompactSize(outCount.value, 0).value
  }

  // Paytaca includes BIP370 count fields even with an unsigned transaction.
  // When present, they must agree with the transaction.
  const declaredInputs = mapFind(global, GLOBAL_INPUT_COUNT)
  const declaredOutputs = mapFind(global, GLOBAL_OUTPUT_COUNT)
  if (declaredInputs && readCompactSize(declaredInputs.value, 0).value !== inputCount) {
    throw new Error('PSBT input count does not match the unsigned transaction')
  }
  if (declaredOutputs && readCompactSize(declaredOutputs.value, 0).value !== outputCount) {
    throw new Error('PSBT output count does not match the unsigned transaction')
  }
  if (inputCount > 10000 || outputCount > 10000) throw new Error('PSBT has an unreasonable number of inputs or outputs')

  const inputs: PsbtMap[] = []
  for (let i = 0; i < inputCount; i++) {
    const parsed = parseMap(psbtBytes, cursor)
    inputs.push(parsed.map)
    cursor = parsed.next
  }

  // Standard BIP174 PSBTs put the output maps immediately after the input maps.
  const parseOutputMaps = (offset: number): { outputs: PsbtMap[]; next: number } => {
    const outputs: PsbtMap[] = []
    let position = offset
    for (let i = 0; i < outputCount; i++) {
      const parsed = parseMap(psbtBytes, position)
      outputs.push(parsed.map)
      position = parsed.next
    }
    return { outputs, next: position }
  }

  let standardOutputs: PsbtMap[] | null = null
  let standardNext = -1
  let standardError: unknown = null
  try {
    const standard = parseOutputMaps(cursor)
    standardOutputs = standard.outputs
    standardNext = standard.next
  } catch (error) {
    standardError = error
  }

  if (standardOutputs && standardNext === psbtBytes.length) {
    return { global, inputs, outputs: standardOutputs }
  }

  // paytaca-app's own Psbt serializer emits a non-standard extra 0x00 byte
  // between the input maps and the output maps (InputMap.serialize appends it;
  // InputMap.deserialize skips it). Its single-sig PSBTs always declare global
  // PSBT version 145. Accept that exact layout and remember it for re-encoding.
  const versionEntry = mapFind(global, GLOBAL_VERSION)
  let declaredVersion: number | null = null
  if (versionEntry && versionEntry.value.length === 4) {
    declaredVersion = new DataView(
      versionEntry.value.buffer,
      versionEntry.value.byteOffset,
      versionEntry.value.byteLength
    ).getUint32(0, true)
  }
  if (declaredVersion === 145 && cursor < psbtBytes.length && psbtBytes[cursor] === 0x00) {
    try {
      const paytacaPadded = parseOutputMaps(cursor + 1)
      if (paytacaPadded.next === psbtBytes.length) {
        return { global, inputs, outputs: paytacaPadded.outputs, inputSectionPadding: true }
      }
    } catch {
      // Fall through and report the standard parse failure below.
    }
  }

  if (standardOutputs) throw new Error('Unexpected trailing data after PSBT maps')
  if (standardError instanceof Error) throw standardError
  throw new Error('Malformed PSBT output maps')
}

export function parsePsbtBase64(psbtBase64: string): RawPsbt {
  const cleaned = psbtBase64.trim()
  if (!cleaned) throw new Error('Empty PSBT payload')
  return parsePsbt(base64ToBin(cleaned))
}

export function serialisePsbt(psbt: RawPsbt): Uint8Array {
  return concatBytes(
    PSBT_MAGIC,
    serialiseMap(psbt.global),
    ...psbt.inputs.map(serialiseMap),
    // Preserve paytaca-app's extra byte between the input and output sections.
    ...(psbt.inputSectionPadding === true ? [Uint8Array.from([0x00])] : []),
    ...psbt.outputs.map(serialiseMap)
  )
}

export function serializePsbtBase64(psbt: RawPsbt): string {
  return binToBase64(serialisePsbt(psbt))
}

/* -------------------------------------------------------------------------- */
/* Derivation helpers                                                         */
/* -------------------------------------------------------------------------- */

interface ParsedDerivation {
  pubkey: Uint8Array;
  pubkeyHex: string;
  fingerprint: string;
  path: string;
}

function parseDerivationPath(bytes: Uint8Array, offset: number): string {
  if ((bytes.length - offset) % 4 !== 0) throw new Error('Malformed BIP32 derivation path')
  const parts: string[] = ['m']
  for (let cursor = offset; cursor < bytes.length; cursor += 4) {
    const index = readUint32LE(bytes, cursor)
    const hardened = index >= 0x80000000
    parts.push(`${index & 0x7fffffff}${hardened ? "'" : ''}`)
  }
  return parts.join('/')
}

function parseDerivationEntry(entry: PsbtEntry): ParsedDerivation {
  const pubkey = keyData(entry)
  if (entry.value.length < 4 || (entry.value.length - 4) % 4 !== 0) {
    throw new Error('Malformed BIP32 derivation entry')
  }
  return {
    pubkey,
    pubkeyHex: binToHex(pubkey),
    fingerprint: binToHex(entry.value.slice(0, 4)),
    path: parseDerivationPath(entry.value, 4)
  }
}

function isUnderAccount(path: string): boolean {
  return path.startsWith("m/44'/145'/0'/")
}

function deriveChild(root: HdPrivateNodeValid, path: string): { privateKey: Uint8Array; publicKey: Uint8Array } | null {
  try {
    const node = deriveHdPath(root, normalizeFullPath(path))
    if (typeof node === 'string') return null
    return {
      privateKey: node.privateKey,
      publicKey: deriveHdPublicNode(node).publicKey
    }
  } catch {
    return null
  }
}

/* -------------------------------------------------------------------------- */
/* CashAddr / token / proprietary decoding                                    */
/* -------------------------------------------------------------------------- */

function scriptInfo(bytecode: Uint8Array): Pick<PsbtOutputSummary, 'address' | 'scriptType' | 'scriptLabel'> {
  const isP2pkh = bytecode.length === 25 && bytecode[0] === 0x76 && bytecode[1] === 0xa9 && bytecode[2] === 0x14 && bytecode[23] === 0x88 && bytecode[24] === 0xac
  const isP2sh = bytecode.length === 23 && bytecode[0] === 0xa9 && bytecode[1] === 0x14 && bytecode[22] === 0x87
  if (isP2pkh) {
    const result = lockingBytecodeToCashAddress({ prefix: 'bitcoincash', bytecode })
    if (typeof result !== 'string') return { address: result.address, scriptType: 'p2pkh', scriptLabel: 'P2PKH' }
  }
  if (isP2sh) {
    const result = lockingBytecodeToCashAddress({ prefix: 'bitcoincash', bytecode })
    if (typeof result !== 'string') return { address: result.address, scriptType: 'p2sh', scriptLabel: 'P2SH' }
  }
  return {
    address: null,
    scriptType: 'nonstandard',
    scriptLabel: bytecode.length > 0 && bytecode[0] === 0x6a ? `OP_RETURN (${bytecode.length} bytes)` : `Non-standard script (${bytecode.length} bytes)`
  }
}

function tokenSummary(output: DecodedTxOutputLike): TokenSummary | undefined {
  const token = output.token
  if (!token) return undefined
  return {
    category: binToHex(token.category),
    amount: BigInt(token.amount),
    ...(token.nft
      ? {
          nft: {
            capability: String(token.nft.capability),
            commitment: binToHex(token.nft.commitment)
          }
        }
      : {})
  }
}

const textDecoder = new TextDecoder('utf-8', { fatal: false })

function parsePaytacaMetadata(global: PsbtMap): { origin?: string; purpose?: string } {
  const result: { origin?: string; purpose?: string } = {}
  for (const entry of mapFindAll(global, GLOBAL_PROPRIETARY)) {
    try {
      const data = keyData(entry)
      const idLen = readCompactSize(data, 0)
      const idBytes = data.slice(idLen.next, idLen.next + idLen.value)
      if (textDecoder.decode(idBytes) !== 'paytaca') continue
      const subtype = readCompactSize(data, idLen.next + idLen.value)
      const value = textDecoder.decode(entry.value).replace(/\0/g, '').trim()
      if (!value) continue
      if (subtype.value === 1) result.origin = value
      if (subtype.value === 2) result.purpose = value
    } catch {
      // Unknown proprietary field: ignore, but preserve it untouched.
    }
  }
  return result
}

/* -------------------------------------------------------------------------- */
/* Inspection                                                                 */
/* -------------------------------------------------------------------------- */

interface ResolvedInput {
  txid: string;
  vout: number;
  sourceOutput: DecodedTxOutputLike;
  signingPath: string | null;
  privateKey: Uint8Array | null;
  publicKey: Uint8Array | null;
  signable: boolean;
  reason?: string;
}

interface Inspection {
  parsed: RawPsbt;
  tx: DecodedTxLike;
  summary: PsbtSummary;
  resolvedInputs: ResolvedInput[];
}

function inspect(psbtBase64: string, wallet: WalletMetadata, secret: WalletSecret): Inspection {
  const parsed = parsePsbtBase64(psbtBase64)
  const tx = decodePsbtTx(parsed.global)
  const root = deriveRootNode(secret)
  const blockers: string[] = []
  const warnings: string[] = []

  const versionEntry = mapFind(parsed.global, GLOBAL_VERSION)
  let psbtVersion: number | null = null
  if (versionEntry) {
    if (versionEntry.value.length !== 4) blockers.push('Unsupported PSBT version field')
    else psbtVersion = new DataView(versionEntry.value.buffer, versionEntry.value.byteOffset, versionEntry.value.byteLength).getUint32(0, true)
  }
  if (psbtVersion !== null && psbtVersion !== 0 && psbtVersion !== 145) {
    blockers.push(`Unsupported PSBT version ${psbtVersion}`)
  }

  const resolvedInputs: ResolvedInput[] = []
  const inputSummaries: PsbtInputSummary[] = []

  tx.inputs.forEach((input, index) => {
    const map = parsed.inputs[index]
    const txidHex = binToHex(input.outpointTransactionHash)
    const vout = input.outpointIndex
    const inputDerivations = map ? mapFindAll(map, IN_BIP32_DERIVATION).map(parseDerivationEntry) : []
    const derivationPaths = inputDerivations.map((d) => d.path)
    let resolved: ResolvedInput = {
      txid: txidHex,
      vout,
      sourceOutput: { lockingBytecode: new Uint8Array(), valueSatoshis: 0n },
      signingPath: null,
      privateKey: null,
      publicKey: null,
      signable: false,
      reason: 'Missing input data'
    }
    let valueSatoshis: bigint | null = null
    let address: string | null = null
    let token: TokenSummary | undefined

    const fail = (reason: string): void => {
      resolved.reason = reason
      if (!blockers.includes(reason)) blockers.push(reason)
    }

    if (!map) {
      fail(`Input #${index + 1} is missing its PSBT map`)
    } else if (mapFind(map, IN_FINAL_SCRIPTSIG)) {
      fail(`Input #${index + 1} is already finalized`)
    } else {
      const prevEntry = mapFind(map, IN_NON_WITNESS_UTXO)
      if (!prevEntry) {
        fail(`Input #${index + 1} has no previous transaction, so its value cannot be verified`)
      } else {
        const prevRaw = prevEntry.value
        const prevTx = decodeTransaction(prevRaw)
        if (typeof prevTx === 'string') {
          fail(`Input #${index + 1} has an unreadable previous transaction`)
        } else if (hashTransaction(prevRaw).toLowerCase() !== txidHex.toLowerCase()) {
          fail(`Input #${index + 1} previous transaction does not match its outpoint`)
        } else if (vout < 0 || vout >= prevTx.outputs.length) {
          fail(`Input #${index + 1} points to a missing output in its previous transaction`)
        } else {
          const sourceOutput = prevTx.outputs[vout] as unknown as DecodedTxOutputLike
          resolved.sourceOutput = sourceOutput
          valueSatoshis = sourceOutput.valueSatoshis
          const info = scriptInfo(sourceOutput.lockingBytecode)
          address = info.address
          token = tokenSummary(sourceOutput)
          if (info.scriptType !== 'p2pkh') {
            fail(`Input #${index + 1} is not a standard P2PKH output and cannot be signed by this wallet`)
          } else {
            const sighashEntry = mapFind(map, IN_SIGHASH_TYPE)
            const requiredSighash = sighashEntry && sighashEntry.value.length >= 4 ? readUint32LE(sighashEntry.value, 0) : null
            if (requiredSighash !== null && requiredSighash !== BCH_SIGHASH_ALL_UTXOS_FORKID) {
              fail(`Input #${index + 1} requests an unsupported sighash type (${requiredSighash})`)
            } else {
              for (const derivation of inputDerivations) {
                if (!isUnderAccount(derivation.path)) continue
                const child = deriveChild(root, derivation.path)
                if (!child) continue
                if (!bytesEqual(child.publicKey, derivation.pubkey)) continue
                const expectedScript = encodeLockingBytecodeP2pkh(hash160(child.publicKey))
                if (!bytesEqual(expectedScript, sourceOutput.lockingBytecode)) continue
                resolved = {
                  ...resolved,
                  signingPath: derivation.path,
                  privateKey: child.privateKey,
                  publicKey: child.publicKey,
                  signable: true,
                  reason: undefined
                }
                break
              }
              if (!resolved.signable) {
                fail(
                  inputDerivations.length === 0
                    ? `Input #${index + 1} has no BIP32 derivation and cannot be matched to this wallet`
                    : `Input #${index + 1} is not owned by “${wallet.name}”`
                )
              }
            }
          }
        }
      }
    }

    resolvedInputs.push(resolved)
    inputSummaries.push({
      index,
      txid: txidHex,
      vout,
      valueSatoshis,
      address,
      token,
      derivationPaths,
      signingPath: resolved.signingPath,
      owned: resolved.signable,
      signable: resolved.signable,
      ...(resolved.reason ? { reason: resolved.reason } : {})
    })
  })

  const outputSummaries: PsbtOutputSummary[] = tx.outputs.map((output, index) => {
    const map = parsed.outputs[index]
    const info = scriptInfo(output.lockingBytecode)
    const derivations = map ? mapFindAll(map, OUT_BIP32_DERIVATION).map(parseDerivationEntry) : []
    let isChange = false
    let hasMismatchedDerivation = false
    for (const derivation of derivations) {
      if (!isUnderAccount(derivation.path)) continue
      const child = deriveChild(root, derivation.path)
      if (!child) continue
      if (!bytesEqual(child.publicKey, derivation.pubkey)) continue
      const expectedScript = encodeLockingBytecodeP2pkh(hash160(child.publicKey))
      if (bytesEqual(expectedScript, output.lockingBytecode)) {
        isChange = true
      } else {
        // This catches corrupted/tampered output maps (including a misaligned
        // Paytaca padding byte) before they can be mistaken for change.
        hasMismatchedDerivation = true
      }
    }
    if (hasMismatchedDerivation) {
      const reason = `Output #${index + 1} has a BIP32 derivation that does not match its locking script`
      if (!blockers.includes(reason)) blockers.push(reason)
    }
    // paytaca-app also stores the CashToken prefix separately in output key 0x36.
    // The unsigned transaction is authoritative; the extra field is preserved.
    const token = tokenSummary(output)
    return {
      index,
      ...info,
      lockingBytecode: binToHex(output.lockingBytecode),
      valueSatoshis: output.valueSatoshis,
      ...(token ? { token } : {}),
      isChange,
      derivationPaths: derivations.map((d) => d.path)
    }
  })

  const totalOutputSatoshis = outputSummaries.reduce((sum, output) => sum + output.valueSatoshis, 0n)
  const allInputsResolved = resolvedInputs.every((input) => input.reason === undefined && input.signable)
  const everyInputHasValue = inputSummaries.every((input) => input.valueSatoshis !== null)
  const totalInputSatoshis = everyInputHasValue
    ? inputSummaries.reduce((sum, input) => sum + (input.valueSatoshis ?? 0n), 0n)
    : null
  const feeSatoshis = totalInputSatoshis === null ? null : totalInputSatoshis - totalOutputSatoshis

  if (tx.inputs.length === 0) blockers.push('The transaction has no inputs')
  if (tx.outputs.length === 0) blockers.push('The transaction has no outputs')
  if (feeSatoshis !== null && feeSatoshis < 0n) blockers.push('Outputs exceed the value of the inputs')
  if (feeSatoshis !== null && feeSatoshis > HIGH_FEE_ABSOLUTE) {
    warnings.push(`The network fee is unusually high (${formatBchForWarning(feeSatoshis)} BCH). Review it carefully.`)
  }
  if (feeSatoshis !== null && totalInputSatoshis !== null && totalInputSatoshis > 0n && feeSatoshis * 5n > totalInputSatoshis) {
    if (!warnings.some((warning) => warning.startsWith('The network fee'))) {
      warnings.push('The network fee is more than 20% of the input value. Review it carefully.')
    }
  }
  if (feeSatoshis === 0n) warnings.push('The transaction pays a zero network fee and may not relay.')

  const metadata = parsePaytacaMetadata(parsed.global)
  const canSign = blockers.length === 0 && allInputsResolved && resolvedInputs.length > 0 && resolvedInputs.every((input) => input.signable)

  return {
    parsed,
    tx,
    resolvedInputs,
    summary: {
      psbtVersion,
      txVersion: tx.version,
      locktime: tx.locktime,
      ...metadata,
      inputs: inputSummaries,
      outputs: outputSummaries,
      recipients: outputSummaries.filter((output) => !output.isChange),
      changeOutputs: outputSummaries.filter((output) => output.isChange),
      totalInputSatoshis,
      totalOutputSatoshis,
      feeSatoshis,
      canSign,
      blockers,
      warnings
    }
  }
}

function formatBchForWarning(satoshis: bigint): string {
  const negative = satoshis < 0n
  const absolute = negative ? -satoshis : satoshis
  const whole = absolute / 100_000_000n
  const fraction = (absolute % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '')
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

export function analyzePsbt(psbtBase64: string, wallet: WalletMetadata, secret: WalletSecret): PsbtSummary {
  return inspect(psbtBase64, wallet, secret).summary
}

/**
 * Add partial signatures for every input. Returns the signed PSBT in the same
 * base64 form paytaca-app expects to receive over ur:crypto-psbt.
 */
export function signPsbt(
  psbtBase64: string,
  wallet: WalletMetadata,
  secret: WalletSecret
): { signedPsbtBase64: string; summary: PsbtSummary } {
  const inspection = inspect(psbtBase64, wallet, secret)
  if (!inspection.summary.canSign) {
    throw new Error(inspection.summary.blockers[0] ?? 'This transaction cannot be signed by the active wallet')
  }

  const { parsed, tx, resolvedInputs } = inspection
  const sourceOutputs = resolvedInputs.map((input) => input.sourceOutput)
  const signingSerializationType = Uint8Array.from([BCH_SIGHASH_ALL_UTXOS_FORKID])

  for (let index = 0; index < resolvedInputs.length; index++) {
    const input = resolvedInputs[index]!
    const map = parsed.inputs[index]!
    if (!input.privateKey || !input.publicKey) throw new Error(`Input #${index + 1} has no signing key`)

    const context = {
      inputIndex: index,
      sourceOutputs,
      transaction: tx
    }
    const preimage = generateSigningSerializationBCH(context as never, {
      coveredBytecode: input.sourceOutput.lockingBytecode,
      signingSerializationType
    })
    if (typeof preimage === 'string') throw new Error(`Unable to build signing preimage for input #${index + 1}`)
    const sighash = hash256(preimage)

    const derSignature = secp256k1.signMessageHashDER(input.privateKey, sighash)
    if (typeof derSignature === 'string') throw new Error(`Signing failed for input #${index + 1}: ${derSignature}`)
    if (!secp256k1.verifySignatureDER(derSignature, input.publicKey, sighash)) {
      throw new Error(`Local signature verification failed for input #${index + 1}`)
    }
    const signatureWithType = concatBytes(derSignature, signingSerializationType)
    const partialSigKey = makeKey(IN_PARTIAL_SIG, input.publicKey)
    mapSet(map, partialSigKey, signatureWithType)
  }

  return {
    signedPsbtBase64: serializePsbtBase64(parsed),
    summary: inspection.summary
  }
}

export { GLOBAL_UNSIGNED_TX, OUT_CASHTOKEN }
