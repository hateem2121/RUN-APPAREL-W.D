import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const destroy = vi.fn()
  const stop = vi.fn()
  const start = vi.fn()
  const scrollTo = vi.fn()
  const Lenis = vi.fn(function lenisCtor(this: Record<string, unknown>, options: unknown) {
    this.options = options
    this.isScrolling = false
    this.targetScroll = 0
    this.destroy = destroy
    this.stop = stop
    this.start = start
    this.scrollTo = scrollTo
  })
  return { Lenis, destroy, stop, start, scrollTo }
})

vi.mock('lenis', () => ({ default: mocks.Lenis }))

function setMatchMedia(matchesFor: (query: string) => boolean) {
  window.matchMedia = ((query: string) => ({
    matches: matchesFor(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

beforeEach(() => {
  vi.resetModules()
  mocks.Lenis.mockClear()
  mocks.destroy.mockClear()
  mocks.stop.mockClear()
  mocks.start.mockClear()
  mocks.scrollTo.mockClear()
  setMatchMedia((query) => query.includes('any-pointer: fine'))
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true })
})

describe('startSmoothScroll', () => {
  it('returns a no-op and does not instantiate Lenis on a coarse-pointer device', async () => {
    setMatchMedia((query) => query.includes('(pointer: coarse)'))
    const { startSmoothScroll } = await import('./smooth-scroll')
    const stop = startSmoothScroll()
    expect(mocks.Lenis).not.toHaveBeenCalled()
    expect(() => stop()).not.toThrow()
    expect(mocks.destroy).not.toHaveBeenCalled()
  })

  it('returns a no-op under automation or reduced motion', async () => {
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    const { startSmoothScroll } = await import('./smooth-scroll')
    startSmoothScroll()
    expect(mocks.Lenis).not.toHaveBeenCalled()

    Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true })
    setMatchMedia(
      (query) => query.includes('prefers-reduced-motion') || query.includes('any-pointer: fine'),
    )
    startSmoothScroll()
    expect(mocks.Lenis).not.toHaveBeenCalled()
  })

  it('instantiates Lenis when a fine pointer exists (including hybrid touch laptops) and tears down cleanly', async () => {
    setMatchMedia(
      (query) => query.includes('(pointer: coarse)') || query.includes('(any-pointer: fine)'),
    )
    const { startSmoothScroll } = await import('./smooth-scroll')
    const stop = startSmoothScroll()
    expect(mocks.Lenis).toHaveBeenCalledTimes(1)
    stop()
    expect(mocks.destroy).toHaveBeenCalledTimes(1)
  })
})
