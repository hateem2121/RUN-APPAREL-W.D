import { describe, expect, it, vi } from 'vitest'
import { CMS_PRODUCTION_BASE, CmsConfigError } from '../../../scripts/cms-client.mjs'
import { type CmsPlan, fetchCmsPlan } from './cms-plan'

const TEST_KEY = 'k-test-not-a-real-key-123456'

const SAMPLE_PLAN: CmsPlan = {
  productCode: 'RXPS',
  colours: [
    { displayName: 'Wine', slug: 'wine', variantId: 'RXPS-WINE' },
    { displayName: 'Black', slug: 'black', variantId: 'RXPS-BLACK' },
  ],
  variantIds: ['RXPS-WINE', 'RXPS-BLACK'],
}

function makeFakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  })
}

describe('fetchCmsPlan', () => {
  it('uses CMS_API_BASE with no deprecation notice when set alone (including localhost)', async () => {
    const fakeFetch = makeFakeFetch(200, SAMPLE_PLAN)
    const notes: string[] = []

    const plan = await fetchCmsPlan('rxps', {
      env: { CMS_API_BASE: 'http://localhost:4174/', CMS_API_KEY: TEST_KEY },
      argv: ['node', 'cli.ts'],
      note: (msg) => notes.push(msg),
      fetchImpl: fakeFetch,
    })

    expect(plan).toEqual(SAMPLE_PLAN)
    expect(notes).toEqual([])
    expect(fakeFetch).toHaveBeenCalledTimes(1)
    const [url, init] = fakeFetch.mock.calls[0]!
    expect(url).toBe('http://localhost:4174/api/pipeline/plan/rxps')
    expect(init?.headers).toEqual({
      Authorization: `users API-Key ${TEST_KEY}`,
      accept: 'application/json',
    })
  })

  it('prefers CMS_API_BASE over CMS_URL and prints one notice that CMS_URL is ignored', async () => {
    const fakeFetch = makeFakeFetch(200, SAMPLE_PLAN)
    const notes: string[] = []

    await fetchCmsPlan('rxps', {
      env: {
        CMS_API_BASE: 'http://localhost:4174',
        CMS_URL: 'https://legacy.example',
        CMS_API_KEY: TEST_KEY,
      },
      argv: ['node', 'cli.ts'],
      note: (msg) => notes.push(msg),
      fetchImpl: fakeFetch,
    })

    expect(fakeFetch.mock.calls[0]![0]).toBe('http://localhost:4174/api/pipeline/plan/rxps')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('CMS_URL is renamed to CMS_API_BASE and is ignored')
  })

  it('falls back to CMS_URL when CMS_API_BASE is unset and prints one deprecation notice', async () => {
    const fakeFetch = makeFakeFetch(200, SAMPLE_PLAN)
    const notes: string[] = []

    await fetchCmsPlan('rxps', {
      env: { CMS_URL: 'https://staging.wear-run.help/', CMS_API_KEY: TEST_KEY },
      argv: ['node', 'cli.ts'],
      note: (msg) => notes.push(msg),
      fetchImpl: fakeFetch,
    })

    expect(fakeFetch.mock.calls[0]![0]).toBe('https://staging.wear-run.help/api/pipeline/plan/rxps')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('CMS_URL is renamed, use CMS_API_BASE')
  })

  it('defaults to CMS_PRODUCTION_BASE when no CMS address variable is set', async () => {
    const fakeFetch = makeFakeFetch(200, SAMPLE_PLAN)
    const notes: string[] = []

    await fetchCmsPlan('rxps', {
      env: { CMS_API_KEY: TEST_KEY },
      argv: ['node', 'cli.ts'],
      note: (msg) => notes.push(msg),
      fetchImpl: fakeFetch,
    })

    expect(fakeFetch.mock.calls[0]![0]).toBe(`${CMS_PRODUCTION_BASE}/api/pipeline/plan/rxps`)
    expect(notes).toEqual([])
  })

  it('refuses non-loopback http:// base URLs before sending CMS_API_KEY', async () => {
    const fakeFetch = makeFakeFetch(200, SAMPLE_PLAN)

    await expect(
      fetchCmsPlan('rxps', {
        env: { CMS_API_BASE: 'http://cms.wear-run.help', CMS_API_KEY: TEST_KEY },
        argv: ['node', 'cli.ts'],
        note: () => {},
        fetchImpl: fakeFetch,
      }),
    ).rejects.toThrow(CmsConfigError)

    expect(fakeFetch).not.toHaveBeenCalled()
  })

  it('throws a helpful error naming CMS_API_BASE and CMS_URL when CMS_API_KEY is missing', async () => {
    const fakeFetch = makeFakeFetch(200, SAMPLE_PLAN)

    await expect(
      fetchCmsPlan('rxps', {
        env: {},
        argv: ['node', 'cli.ts'],
        note: () => {},
        fetchImpl: fakeFetch,
      }),
    ).rejects.toThrow(/CMS_API_KEY is not set[\s\S]*CMS_API_BASE[\s\S]*CMS_URL/)

    expect(fakeFetch).not.toHaveBeenCalled()
  })

  it('reports 401, 404, other HTTP errors, empty plans, and network failures without leaking the key', async () => {
    await expect(
      fetchCmsPlan('rxps', {
        env: { CMS_API_KEY: TEST_KEY },
        argv: ['node', 'cli.ts'],
        fetchImpl: makeFakeFetch(401, { error: 'Unauthorized' }),
      }),
    ).rejects.toThrow(/rejected CMS_API_KEY/)

    await expect(
      fetchCmsPlan('missing-slug', {
        env: { CMS_API_KEY: TEST_KEY },
        argv: ['node', 'cli.ts'],
        fetchImpl: makeFakeFetch(404, { error: 'Not Found' }),
      }),
    ).rejects.toThrow(/No product at https:\/\/cms\.wear-run\.help.*"missing-slug"/)

    await expect(
      fetchCmsPlan('rxps', {
        env: { CMS_API_KEY: TEST_KEY },
        argv: ['node', 'cli.ts'],
        fetchImpl: makeFakeFetch(500, { error: 'Server Error' }),
      }),
    ).rejects.toThrow(/returned 500/)

    await expect(
      fetchCmsPlan('rxps', {
        env: { CMS_API_KEY: TEST_KEY },
        argv: ['node', 'cli.ts'],
        fetchImpl: makeFakeFetch(200, { productCode: 'RXPS', colours: [], variantIds: [] }),
      }),
    ).rejects.toThrow(/no colours switched on/)

    const failingFetch = vi.fn<typeof fetch>(async () => {
      throw new Error(`ECONNREFUSED with ${TEST_KEY}`)
    })
    const err = await fetchCmsPlan('rxps', {
      env: { CMS_API_KEY: TEST_KEY },
      argv: ['node', 'cli.ts'],
      fetchImpl: failingFetch,
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toContain('Could not reach the CMS')
    expect((err as Error).message).not.toContain(TEST_KEY)
  })
})
