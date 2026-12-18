import qrcode from 'qrcode-generator'

export interface BitjsonQrSvgData {
  viewBox: string;
  positionRingsPath: string;
  positionCentersPath: string;
  modulesPath: string;
  moduleCount: number;
}

const QUIET_MARGIN = 4
const FINDER_WIDTH = 7

function isPositioningElement(row: number, col: number, count: number): boolean {
  return row <= FINDER_WIDTH
    ? col <= FINDER_WIDTH || col >= count - FINDER_WIDTH
    : col <= FINDER_WIDTH
      ? row >= count - FINDER_WIDTH
      : false
}

/**
 * For ErrorCorrectionLevel 'H', up to 30% of the code can be corrected.
 * Limit the center cutout to ~10% of modules to preserve generous scan margin.
 */
function isRemovableCenter(row: number, col: number, count: number, maskCenter: boolean): boolean {
  if (!maskCenter) return false
  const center = count / 2
  const half = Math.floor((count * Math.sqrt(0.1)) / 2)
  return row >= center - half && row <= center + half && col >= center - half && col <= center + half
}

function positionRingSubpath(x: number, y: number): string {
  return (
    `M${x} ${y - 0.5}h6s.5 0 .5 .5v6s0 .5-.5 .5h-6s-.5 0-.5-.5v-6s0-.5 .5-.5z` +
    `m.75 1s-.25 0-.25 .25v4.5s0 .25 .25 .25h4.5s.25 0 .25-.25v-4.5s0-.25 -.25 -.25h-4.5z`
  )
}

function positionCenterSubpath(x: number, y: number): string {
  return `M${x + 2} ${y + 1.5}h2s.5 0 .5 .5v2s0 .5-.5 .5h-2s-.5 0-.5-.5v-2s0-.5 .5-.5z`
}

/**
 * Build rounded-module SVG path data matching @bitjson/qr-code's visual style
 * without relying on the async Stencil custom element runtime.
 */
export function buildBitjsonQrSvg(contents: string, maskCenter: boolean): BitjsonQrSvgData | null {
  if (!contents) return null

  let qr
  try {
    qr = qrcode(0, 'H')
    qr.addData(contents)
    qr.make()
  } catch {
    return null
  }

  const count = qr.getModuleCount()
  const pixelSize = count + QUIET_MARGIN * 2

  const finderOrigins: Array<[number, number]> = [
    [QUIET_MARGIN, QUIET_MARGIN],
    [count - FINDER_WIDTH + QUIET_MARGIN, QUIET_MARGIN],
    [QUIET_MARGIN, count - FINDER_WIDTH + QUIET_MARGIN]
  ]

  const positionRingsPath = finderOrigins.map(([x, y]) => positionRingSubpath(x, y)).join('')
  const positionCentersPath = finderOrigins.map(([x, y]) => positionCenterSubpath(x, y)).join('')

  const moduleSubpaths: string[] = []
  for (let row = 0; row < count; row += 1) {
    const cy = row + QUIET_MARGIN
    for (let col = 0; col < count; col += 1) {
      if (
        qr.isDark(row, col) &&
        !isPositioningElement(row, col, count) &&
        !isRemovableCenter(row, col, count, maskCenter)
      ) {
        const cx = col + QUIET_MARGIN
        moduleSubpaths.push(`M${cx - 0.5} ${cy}a.5 .5 0 1 0 1 0a.5 .5 0 1 0-1 0z`)
      }
    }
  }

  return {
    viewBox: `0 0 ${pixelSize} ${pixelSize}`,
    positionRingsPath,
    positionCentersPath,
    modulesPath: moduleSubpaths.join(''),
    moduleCount: count
  }
}
