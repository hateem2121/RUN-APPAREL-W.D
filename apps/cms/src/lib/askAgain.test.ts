import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patientReader, WAITS_MS } from './askAgain'

/** As the database sends them: Drizzle's "Failed query" outside, Cloudflare's own words as the cause. */
const refusal = (why: string) =>
  new Error('Failed query: select "id" from "products"', { cause: new Error(`D1_ERROR: ${why}`) })
// Every kind seen in Sentry in the 30 days to 30 Dec 2026 (42, 2 and 2 of 46).
const PASSING = [
  'Currently processing a long-running export.',
  'Network connection lost.',
  'ReadableStream received over RPC disconnected prematurely.',
]

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a read the database refused for a moment is asked again', () => {
  it.each(PASSING)('%s', async (why) => {
    const find = vi
      .fn()
      .mockRejectedValueOnce(refusal(why))
      .mockResolvedValue({ docs: ['r-xmp'] })
    const read = patientReader({ find, findGlobal: vi.fn() } as never).find({} as never)
    await vi.runAllTimersAsync()
    expect(await read).toEqual({ docs: ['r-xmp'] })
    expect(find).toHaveBeenCalledTimes(2)
  })

  it('outlasts the backup before a release, about 3 seconds', async () => {
    const back = Date.now() + 3_000
    const findGlobal = vi.fn(async () => {
      if (Date.now() < back) throw refusal(PASSING[0] as string)
      return { companyName: 'RUN APPAREL' }
    })
    const read = patientReader({ find: vi.fn(), findGlobal } as never).findGlobal({} as never)
    await vi.runAllTimersAsync()
    expect(await read).toEqual({ companyName: 'RUN APPAREL' })
    // Within the 8 seconds a garment page waits for one answer (apps/viewer/src/lib/api.ts).
    expect(WAITS_MS.reduce((sum, wait) => sum + wait, 0)).toBeLessThan(6_000)
  })

  it('gives up with the database’s own error when it stays away', async () => {
    const find = vi.fn().mockRejectedValue(refusal(PASSING[1] as string))
    const read = patientReader({ find, findGlobal: vi.fn() } as never).find({} as never)
    const caught = expect(read).rejects.toThrow('Failed query')
    await vi.runAllTimersAsync()
    await caught
    expect(find).toHaveBeenCalledTimes(WAITS_MS.length + 1)
  })

  it('never repeats a read that is wrong, only one that was unlucky', async () => {
    const find = vi.fn().mockRejectedValue(refusal('no such table: products'))
    await expect(
      patientReader({ find, findGlobal: vi.fn() } as never).find({} as never),
    ).rejects.toThrow('Failed query')
    expect(find).toHaveBeenCalledTimes(1)
  })
})
