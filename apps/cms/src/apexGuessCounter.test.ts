import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GUESS_BUDGET,
  GUESS_WINDOW_MS,
  GuessCounter,
} from '../../../infra/apex-404/guessCounter.js'

/**
 * The strict guess count (infra/apex-404/guessCounter.js), against an in-memory stand-in for a
 * Durable Object's storage. It must be EXACT where the rate-limit binding was measured leaky on
 * 30 Nov 2026 (~1 in 3 wrong codes through): the 16th wrong code in a minute is refused, every time.
 */
function fakeState() {
  const data = new Map<string, unknown>()
  const alarms: number[] = []
  return {
    data,
    alarms,
    storage: {
      get: async (key: string) => structuredClone(data.get(key)),
      put: async (key: string, value: unknown) => {
        data.set(key, structuredClone(value))
      },
      setAlarm: async (at: number) => {
        alarms.push(at)
      },
      deleteAll: async () => {
        data.clear()
      },
    },
  }
}

const charge = (counter: GuessCounter, w: number | string) =>
  counter.fetch(new Request(`https://guess-counter/charge?w=${w}`, { method: 'POST' }))

afterEach(() => vi.useRealTimers())

describe('the strict guess count', () => {
  it('allows exactly 15 wrong codes (20 units each) in a window, and refuses the 16th', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') })
    const counter = new GuessCounter(fakeState() as never)
    const statuses: number[] = []
    for (let i = 0; i < 16; i += 1) statuses.push((await charge(counter, 20)).status)
    expect(statuses.slice(0, 15).every((s) => s === 200)).toBe(true)
    expect(statuses[15]).toBe(429)
    expect(GUESS_BUDGET / 20).toBe(15)
  })

  it('keeps refusing for the rest of the window, then starts a fresh one', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') })
    const counter = new GuessCounter(fakeState() as never)
    for (let i = 0; i < 16; i += 1) await charge(counter, 20)
    vi.advanceTimersByTime(GUESS_WINDOW_MS - 1)
    expect((await charge(counter, 1)).status).toBe(429)
    vi.advanceTimersByTime(1)
    expect((await charge(counter, 20)).status).toBe(200)
  })

  it('a reader at weight 1 has 300 requests a minute', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') })
    const counter = new GuessCounter(fakeState() as never)
    for (let i = 0; i < 300; i += 1) expect((await charge(counter, 1)).status).toBe(200)
    expect((await charge(counter, 1)).status).toBe(429)
  })

  it('sets a clean-up alarm two windows after each window starts, and the alarm deletes all', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') })
    const state = fakeState()
    const counter = new GuessCounter(state as never)
    await charge(counter, 20)
    await charge(counter, 20)
    expect(state.alarms).toEqual([Date.parse('2026-12-01T10:00:00Z') + 2 * GUESS_WINDOW_MS])
    expect(state.data.size).toBe(1)
    await counter.alarm()
    expect(state.data.size).toBe(0)
  })

  it('w=0 only looks: it stores nothing, and refuses only while the window is over budget', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') })
    const state = fakeState()
    const counter = new GuessCounter(state as never)
    expect((await charge(counter, 0)).status).toBe(200)
    expect(state.data.size).toBe(0)
    for (let i = 0; i < 15; i += 1) await charge(counter, 20)
    for (let i = 0; i < 500; i += 1) expect((await charge(counter, 0)).status).toBe(200)
    await charge(counter, 20) // the 16th wrong code
    expect((await charge(counter, 0)).status).toBe(429)
    vi.advanceTimersByTime(GUESS_WINDOW_MS)
    expect((await charge(counter, 0)).status).toBe(200)
  })

  it('past the budget a wrong and a right code do the SAME storage work: one read, no write', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-01T10:00:00Z') })
    const state = fakeState()
    const calls: string[] = []
    const traced = {
      get: async (k: string) => {
        calls.push('get')
        return state.storage.get(k)
      },
      put: async (k: string, v: unknown) => {
        calls.push('put')
        return state.storage.put(k, v)
      },
      setAlarm: async (at: number) => {
        calls.push('setAlarm')
        return state.storage.setAlarm(at)
      },
      deleteAll: state.storage.deleteAll,
    }
    const counter = new GuessCounter({ storage: traced } as never)
    for (let i = 0; i < 16; i += 1) await charge(counter, 20)
    calls.length = 0
    expect((await charge(counter, 20)).status).toBe(429)
    const miss = [...calls]
    calls.length = 0
    expect((await charge(counter, 0)).status).toBe(429)
    expect(miss).toEqual(['get'])
    expect(calls).toEqual(['get'])
  })

  it.each([-1, 1.5, 'x', GUESS_BUDGET + 1])(
    'a bad weight (%s) is refused, nothing counted',
    async (w) => {
      const state = fakeState()
      const res = await charge(new GuessCounter(state as never), w)
      expect(res.status).toBe(400)
      expect(state.data.size).toBe(0)
    },
  )
})
