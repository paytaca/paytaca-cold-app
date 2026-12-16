/**
 * BC-UR framing compatible with paytaca-app.
 *
 * Unsigned and signed PSBTs both travel as `ur:crypto-psbt` where the CBOR
 * payload is a byte string containing the raw BIP174 bytes. The encoder uses
 * the same fragment sizes and UR library version as paytaca-app.
 */
import './buffer-global'
import { UR, UREncoder, URDecoder } from '@ngraveio/bc-ur'
import { Buffer } from 'buffer'
import { base64ToBin, binToBase64 } from '@bitauth/libauth'

export const UR_TYPE_PSBT = 'crypto-psbt'
export const QR_DENSITIES = [70, 150, 250] as const
export const QR_SPEEDS = [450, 300, 100] as const

export type QrDensity = (typeof QR_DENSITIES)[number]
export type QrSpeed = (typeof QR_SPEEDS)[number]

export interface UrFrameEncoder {
  /** Number of distinct fountain-code fragments. */
  fragmentCount: number;
  /** Returns the next frame; cycles forever. */
  nextPart: () => string;
  /** Resets back to the first frame. */
  reset: () => void;
}

/**
 * Minimal RFC 8949 CBOR byte-string codec. paytaca-app wraps PSBT bytes with
 * `cborEncode(buffer)`, which emits a single definite-length byte string.
 */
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

export function encodeCborByteString(bytes: Uint8Array): Uint8Array {
  const length = bytes.length
  let header: Uint8Array
  if (length < 24) {
    header = Uint8Array.from([0x40 | length])
  } else if (length <= 0xff) {
    header = Uint8Array.from([0x58, length])
  } else if (length <= 0xffff) {
    header = Uint8Array.from([0x59, (length >> 8) & 0xff, length & 0xff])
  } else if (length <= 0xffffffff) {
    header = Uint8Array.from([0x5a, (length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff])
  } else {
    throw new Error('CBOR payload is too large')
  }
  return concatBytes(header, bytes)
}

export function decodeCborByteString(data: Uint8Array): Uint8Array {
  let offset = 0
  const readLength = (additional: number): number => {
    if (additional < 24) return additional
    const size = additional === 24 ? 1 : additional === 25 ? 2 : additional === 26 ? 4 : additional === 27 ? 8 : -1
    if (size < 0) throw new Error('Unsupported CBOR length encoding')
    if (offset + size > data.length) throw new Error('Truncated CBOR payload')
    let value = 0n
    for (let i = 0; i < size; i++) value = (value << 8n) | BigInt(data[offset + i]!)
    offset += size
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('CBOR payload is too large')
    return Number(value)
  }

  const first = data[offset++]
  if (first === undefined) throw new Error('Empty CBOR payload')
  if (first >> 5 !== 2) throw new Error('PSBT CBOR payload must be a byte string')
  const additional = first & 0x1f

  if (additional === 31) {
    // Indefinite-length byte string: concatenate definite chunks until break.
    const chunks: Uint8Array[] = []
    while (offset < data.length) {
      if (data[offset] === 0xff) {
        offset++
        return concatBytes(...chunks)
      }
      const chunkHeader = data[offset++]!
      if (chunkHeader >> 5 !== 2 || (chunkHeader & 0x1f) === 31) throw new Error('Invalid indefinite CBOR byte string')
      const chunkLength = readLength(chunkHeader & 0x1f)
      if (offset + chunkLength > data.length) throw new Error('Truncated CBOR payload')
      chunks.push(data.slice(offset, offset + chunkLength))
      offset += chunkLength
    }
    throw new Error('Unterminated indefinite CBOR byte string')
  }

  const length = readLength(additional)
  if (offset + length > data.length) throw new Error('Truncated CBOR payload')
  return data.slice(offset, offset + length)
}

export function createPsbtUrEncoder(psbtBase64: string, fragmentSize: number = 150): UrFrameEncoder {
  const psbtBytes = base64ToBin(psbtBase64.trim())
  const cbor = encodeCborByteString(psbtBytes)
  const ur = new UR(Buffer.from(cbor), UR_TYPE_PSBT)
  let encoder = new UREncoder(ur, fragmentSize)
  return {
    fragmentCount: encoder.fragmentsLength,
    nextPart: () => encoder.nextPart(),
    reset: () => {
      encoder = new UREncoder(ur, fragmentSize)
    }
  }
}

function createUrForPsbt(psbtBase64: string): UR {
  const psbtBytes = base64ToBin(psbtBase64.trim())
  return new UR(Buffer.from(encodeCborByteString(psbtBytes)), UR_TYPE_PSBT)
}

export function encodePsbtToSingleUr(psbtBase64: string): string {
  return UREncoder.encodeSinglePart(createUrForPsbt(psbtBase64))
}

export function psbtBase64FromUr(ur: UR): string {
  if (ur.type !== UR_TYPE_PSBT) throw new Error(`Unsupported UR type: ${ur.type}`)
  const decoded = decodeCborByteString(ur.cbor)
  return binToBase64(decoded)
}

export interface UrCollectResult {
  complete: boolean;
  progress: number;
  duplicate: boolean;
  error?: string;
}

/**
 * Stateful collector for a stream of animated QR frames. New instance per scan.
 */
export class PsbtUrCollector {
  private readonly decoder = new URDecoder()
  private lastFrame = ''
  private failed = false

  receive(rawFrame: string): UrCollectResult {
    const frame = rawFrame.trim().toLowerCase()
    if (this.failed) return { complete: false, progress: 0, duplicate: true, error: 'This QR code is not a valid PSBT payload.' }
    if (!frame) return { complete: this.decoder.isComplete(), progress: this.decoder.estimatedPercentComplete(), duplicate: true }
    if (this.decoder.isComplete()) {
      return { complete: true, progress: 1, duplicate: false }
    }
    if (frame === this.lastFrame) {
      return { complete: false, progress: this.decoder.estimatedPercentComplete(), duplicate: true }
    }
    this.lastFrame = frame
    try {
      this.decoder.receivePart(frame)
    } catch {
      this.failed = true
      return { complete: false, progress: 0, duplicate: false, error: 'This QR code is not a valid PSBT payload.' }
    }
    if (this.decoder.isError()) {
      this.failed = true
      return { complete: false, progress: 0, duplicate: false, error: this.decoder.resultError() }
    }
    const complete = this.decoder.isComplete()
    return {
      complete,
      progress: complete ? 1 : this.decoder.estimatedPercentComplete(),
      duplicate: false
    }
  }

  resultPsbtBase64(): string {
    if (!this.decoder.isComplete()) throw new Error('PSBT QR scan is not complete yet')
    return psbtBase64FromUr(this.decoder.resultUR())
  }
}

export function decodeSingleUrFrame(frame: string): string {
  const collector = new PsbtUrCollector()
  const result = collector.receive(frame)
  if (result.error) throw new Error(result.error)
  if (!result.complete) throw new Error('The PSBT spans multiple QR frames; keep scanning the animated code.')
  return collector.resultPsbtBase64()
}
