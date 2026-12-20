import { describe, expect, it } from 'vitest'
import { isMobileTouchViewport } from './HeroGarment'

describe('isMobileTouchViewport', () => {
  it('gates (pointer: coarse), narrow (any-pointer: coarse), and narrow touch-point viewports', () => {
    const mq = (matched: string[]) => (query: string) =>
      ({ matches: matched.includes(query) }) as MediaQueryList

    expect(
      isMobileTouchViewport({
        matchMedia: mq(['(pointer: coarse)']),
        innerWidth: 1440,
        navigator: { maxTouchPoints: 0 } as Navigator,
      }),
    ).toBe(true)

    expect(
      isMobileTouchViewport({
        matchMedia: mq(['(any-pointer: coarse)', '(max-width: 1024px)']),
        innerWidth: 390,
        navigator: { maxTouchPoints: 0 } as Navigator,
      }),
    ).toBe(true)

    expect(
      isMobileTouchViewport({
        matchMedia: mq(['(max-width: 1024px)']),
        innerWidth: 390,
        navigator: { maxTouchPoints: 5 } as Navigator,
      }),
    ).toBe(true)

    // Desktop fine-pointer (even with touch screen at wide desktop width) keeps desktop auto-wake.
    expect(
      isMobileTouchViewport({
        matchMedia: mq(['(any-pointer: coarse)']),
        innerWidth: 1440,
        navigator: { maxTouchPoints: 5 } as Navigator,
      }),
    ).toBe(false)
  })
})
