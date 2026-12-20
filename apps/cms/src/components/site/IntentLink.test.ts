import { describe, expect, it } from 'vitest'
import { isTouchPrimary } from './IntentLink'

describe('isTouchPrimary', () => {
  it('detects coarse primary pointer and hover-none coarse devices', () => {
    expect(
      isTouchPrimary({
        matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }) as MediaQueryList,
      }),
    ).toBe(true)
    expect(
      isTouchPrimary({
        matchMedia: (q) =>
          ({ matches: q === '(hover: none)' || q === '(any-pointer: coarse)' }) as MediaQueryList,
      }),
    ).toBe(true)
    expect(
      isTouchPrimary({
        matchMedia: () => ({ matches: false }) as MediaQueryList,
      }),
    ).toBe(false)
  })
})
