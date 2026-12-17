import { beforeEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({
  calls: [] as boolean[],
  apply: null as null | ((enabled: boolean) => Promise<void>)
}))

vi.mock('../src/core/screen-security', () => ({
  setNativeScreenProtected: vi.fn(async (enabled: boolean) => {
    native.calls.push(enabled)
    if (native.apply) await native.apply(enabled)
  })
}))

async function load() {
  vi.resetModules()
  return import('../src/core/screen-protection')
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  native.calls.length = 0
  native.apply = null
})

describe('screen protection', () => {
  it('toggles native protection with route sensitivity', async () => {
    const { setRouteSensitive } = await load()
    await setRouteSensitive(true)
    expect(native.calls).toEqual([true])
    await setRouteSensitive(true)
    expect(native.calls).toEqual([true])
    await setRouteSensitive(false)
    expect(native.calls).toEqual([true, false])
  })

  it('keeps protection active while an overlay lease is held', async () => {
    const { acquireSensitiveScreen, setRouteSensitive } = await load()
    await setRouteSensitive(true)
    const release = acquireSensitiveScreen()
    await setRouteSensitive(false)
    await flush()
    expect(native.calls).toEqual([true])
    await release()
    expect(native.calls).toEqual([true, false])
  })

  it('does not release protection on duplicate release', async () => {
    const { acquireSensitiveScreen } = await load()
    const release = acquireSensitiveScreen()
    await flush()
    expect(native.calls).toEqual([true])
    await release()
    expect(native.calls).toEqual([true, false])
    await release()
    expect(native.calls).toEqual([true, false])
  })

  it('applies rapid changes in order and ends on the latest state', async () => {
    const pending: Array<{ enabled: boolean; resolve: () => void }> = []
    native.apply = (enabled) =>
      new Promise((resolve) => {
        pending.push({ enabled, resolve })
      })

    const { setRouteSensitive } = await load()
    const first = setRouteSensitive(true)
    await flush()
    expect(native.calls).toEqual([true])

    const latest = setRouteSensitive(false)
    pending.shift()?.resolve()
    await flush()
    expect(native.calls).toEqual([true, false])

    pending.shift()?.resolve()
    await Promise.all([first, latest])
    expect(native.calls).toEqual([true, false])
  })
})
