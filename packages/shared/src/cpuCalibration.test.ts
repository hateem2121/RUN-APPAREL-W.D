import { describe, expect, it } from 'vitest'
import {
  calibratedThrottleRate,
  cpuBenchmarkInPage,
  isReferenceClass,
  REFERENCE_BENCHMARK,
  slowRunnerCeiling,
  TARGET_SLOWDOWN,
} from './cpuCalibration'

describe('calibratedThrottleRate', () => {
  it('is exactly the target slowdown on the reference machine', () => {
    expect(calibratedThrottleRate(REFERENCE_BENCHMARK)).toBe(TARGET_SLOWDOWN)
  })
  it('throttles a slower machine LESS, in proportion — CI measured ~2.2x slower', () => {
    expect(calibratedThrottleRate(REFERENCE_BENCHMARK / 2)).toBe(TARGET_SLOWDOWN / 2)
  })
  it('throttles a faster machine more', () => {
    expect(calibratedThrottleRate(REFERENCE_BENCHMARK * 1.5)).toBe(TARGET_SLOWDOWN * 1.5)
  })
  it('never asks a machine to run faster than it can (floor 1) or crawl absurdly (cap 8)', () => {
    expect(calibratedThrottleRate(1)).toBe(1)
    expect(calibratedThrottleRate(REFERENCE_BENCHMARK * 100)).toBe(8)
  })
  it('refuses a score that is not a positive number instead of throttling blindly', () => {
    expect(() => calibratedThrottleRate(0)).toThrow(/positive/)
    expect(() => calibratedThrottleRate(Number.NaN)).toThrow(/positive/)
  })
})

describe('cpuBenchmarkInPage', () => {
  it('references nothing outside its own body, so page.evaluate can serialise it', () => {
    // Rebuilt from its own SOURCE with no closure: a helper it silently leaned on would
    // throw ReferenceError here, exactly as it would inside the browser.
    const rebuilt = new Function(`return (${cpuBenchmarkInPage.toString()})()`) as () => number
    expect(rebuilt()).toBeGreaterThan(0)
  })
})

describe('isReferenceClass', () => {
  it('counts the reference and anything within 20% of it', () => {
    expect(isReferenceClass(REFERENCE_BENCHMARK)).toBe(true)
    expect(isReferenceClass(REFERENCE_BENCHMARK * 0.8)).toBe(true)
  })
  it("does NOT count CI's measured runners (scores 104 and 171), even where a rate exists", () => {
    expect(isReferenceClass(104)).toBe(false)
    expect(isReferenceClass(171)).toBe(false)
    expect(calibratedThrottleRate(171)).toBeGreaterThan(1)
  })
})

/*
 * The colour pick's CI ceiling on a runner too slow to imitate (owner, 29 Nov 2026: "scale it by
 * speed"). The four CI runs that failed its 200 ms scored 91, 107, 115 and 126; every run that passed
 * before them scored 160-383, and the pick measured the same before and after PR #509 here.
 */
describe('slowRunnerCeiling', () => {
  it('leaves the ceiling as it is on a runner the throttle can still imitate', () => {
    const imitable = REFERENCE_BENCHMARK / TARGET_SLOWDOWN
    expect(imitable).toBe(145)
    expect(slowRunnerCeiling(200, imitable)).toBe(200)
    expect(slowRunnerCeiling(200, 383)).toBe(200)
  })
  it('grows it in proportion below that, for the runners that failed', () => {
    expect(slowRunnerCeiling(200, 126)).toBe(230)
    expect(slowRunnerCeiling(200, 115)).toBe(252)
    expect(slowRunnerCeiling(200, 107)).toBe(271)
    expect(slowRunnerCeiling(200, 91)).toBe(319)
  })
  it('refuses a score that is not a positive number instead of granting any ceiling', () => {
    expect(() => slowRunnerCeiling(200, 0)).toThrow()
    expect(() => slowRunnerCeiling(200, Number.NaN)).toThrow()
  })
})
