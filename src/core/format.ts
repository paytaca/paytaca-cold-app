export function formatBch(satoshis: bigint, options: { minFractionDigits?: number; grouping?: boolean } = {}): string {
  const { minFractionDigits = 0, grouping = true } = options
  const negative = satoshis < 0n
  const absolute = negative ? -satoshis : satoshis
  const whole = absolute / 100_000_000n
  const fraction = (absolute % 100_000_000n).toString().padStart(8, '0')
  let fractionText = fraction.replace(/0+$/, '')
  if (fractionText.length < minFractionDigits) fractionText = fraction.slice(0, Math.min(8, minFractionDigits))
  const wholeText = grouping ? whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole.toString()
  return `${negative ? '-' : ''}${wholeText}${fractionText ? `.${fractionText}` : ''}`
}

export function formatSats(satoshis: bigint): string {
  return `${satoshis.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')} sats`
}

export function formatTokenAmount(amount: bigint): string {
  return amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function shortenMiddle(value: string, head = 10, tail = 8): string {
  if (value.length <= head + tail + 1) return value
  return `${value.slice(0, head)}…${value.slice(-tail)}`
}

export function chunkAddress(address: string): { prefix: string; payload: string } {
  const colon = address.indexOf(':')
  if (colon < 0) return { prefix: '', payload: address }
  return { prefix: address.slice(0, colon), payload: address.slice(colon + 1) }
}

export function formatDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(timestamp)
  } catch {
    return new Date(timestamp).toISOString().slice(0, 10)
  }
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
