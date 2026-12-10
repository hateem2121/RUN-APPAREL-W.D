import { describe, expect, it } from 'vitest'
import { cssTimeMs } from './cssTime'

describe('cssTimeMs', () => {
  // The live stylesheet's own values (wear-run.com, 10 Dec 2026): minified to seconds.
  it('reads the built stylesheet, which writes seconds', () => {
    expect(cssTimeMs('.8s', 1)).toBe(800)
    expect(cssTimeMs('1.4s', 1)).toBe(1400)
    expect(cssTimeMs(' .5s ', 1)).toBe(500)
  })

  it('reads the source, which writes milliseconds', () => {
    expect(cssTimeMs('800ms', 1)).toBe(800)
    expect(cssTimeMs('1400ms', 1)).toBe(1400)
  })

  it('falls back on anything that is not a positive time', () => {
    expect(cssTimeMs('', 800)).toBe(800)
    expect(cssTimeMs('800', 800)).toBe(800)
    expect(cssTimeMs('0s', 800)).toBe(800)
    expect(cssTimeMs('fast', 800)).toBe(800)
  })
})
