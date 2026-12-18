import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { buildBitjsonQrSvg } from 'src/core/bitjson-qr'
import { neutralizeW3OrgUrls } from '../scripts/vite-plugin-inert-urls.mjs'

describe('buildBitjsonQrSvg', () => {
  it('returns null for empty contents', () => {
    expect(buildBitjsonQrSvg('', true)).toBeNull()
  })

  it('generates viewBox, 3 finder patterns, and circular modules with center mask', () => {
    const address = 'bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a'
    const withMask = buildBitjsonQrSvg(address, true)
    const withoutMask = buildBitjsonQrSvg(address, false)

    expect(withMask).not.toBeNull()
    expect(withoutMask).not.toBeNull()
    expect(withMask!.moduleCount).toBeGreaterThan(20)
    expect(withMask!.viewBox).toBe(`0 0 ${withMask!.moduleCount + 8} ${withMask!.moduleCount + 8}`)

    // 3 position rings + 3 position centers
    expect(withMask!.positionRingsPath.match(/M/g)?.length).toBe(3)
    expect(withMask!.positionCentersPath.match(/M/g)?.length).toBe(3)

    // Circular modules are emitted and center masking removes some center modules
    const maskedCount = withMask!.modulesPath.match(/a\.5 \.5/g)?.length ?? 0
    const unmaskedCount = withoutMask!.modulesPath.match(/a\.5 \.5/g)?.length ?? 0
    expect(maskedCount).toBeGreaterThan(50)
    expect(unmaskedCount).toBeGreaterThan(maskedCount)
  })
})

describe('neutralizeW3OrgUrls', () => {
  it('rewrites w3.org URLs across quotes, escaped quotes, and template literals without syntax errors', () => {
    const samples = [
      'const ns = "http://www.w3.org/2000/svg";',
      "const ns = 'https://www.w3.org/1999/xlink';",
      'const html = "<svg version=\\"1.1\\" xmlns=\\"http://www.w3.org/2000/svg\\"></svg>";',
      'const tpl = `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" data-x="${1 + 2}"></svg>`;',
      'const re = /["\']/g; const ns = "http://www.w3.org/2000/svg";'
    ]

    for (const sample of samples) {
      const rewritten = neutralizeW3OrgUrls(sample)
      expect(rewritten).not.toMatch(/https?:\/\//i)
      // Must remain valid JavaScript and evaluate to the exact same runtime string
      const expected = new vm.Script(sample.replace(/const /g, 'var ')).runInNewContext({})
      expect(() => new vm.Script(rewritten)).not.toThrow()
      const actual = new vm.Script(rewritten.replace(/const /g, 'var ')).runInNewContext({})
      expect(actual).toBe(expected)
    }
  })

  it('produces identical runtime values for nested strings and templates', () => {
    const source = [
      'var a = "http://www.w3.org/2000/svg";',
      'var b = "<svg xmlns=\\"http://www.w3.org/2000/svg\\">";',
      'var c = `<svg xmlns="http://www.w3.org/2000/svg">`;',
      'result = [a, b, c];'
    ].join('\n')

    const rewritten = neutralizeW3OrgUrls(source)
    expect(rewritten).not.toMatch(/https?:\/\//i)

    const ctx1: { result?: string[] } = {}
    const ctx2: { result?: string[] } = {}
    new vm.Script(source).runInNewContext(ctx1)
    new vm.Script(rewritten).runInNewContext(ctx2)
    expect(ctx2.result).toEqual(ctx1.result)
  })
})
