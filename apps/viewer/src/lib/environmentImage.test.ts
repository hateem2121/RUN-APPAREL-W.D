import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chooseEnvironment,
  ENVIRONMENT_TIMEOUT_MS,
  NEUTRAL_ENVIRONMENT,
  resetEnvironmentCacheForTests,
} from './environmentImage'

const URL_ = '/env/studio-soft.hdr'
const VALID_HDR_RGBE = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 12 +X 24\n\x02\x02\x00\x18'
const VALID_HDR_XYZE = '#?RGBE\nFORMAT=32-bit_rle_xyze\n\n-Y 4 +X 8\n\x00\x00\x00\x00'
const answer = (body: string, status = 200) =>
  vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch

/*
 * The bodies are what production sends and what broke it: a real Radiance header (the shipped
 * file starts `#?RADIANCE`), truncated headers, and an HTML page, which is what a hotel Wi-Fi
 * sign-in or a blocker returns — the live VIEWER-R case (audit VWR-01).
 */
describe('chooseEnvironment', () => {
  it('gives the file at least twice the 13.6 s it took on slow 3G, live, 24 Dec 2026', () => {
    expect(ENVIRONMENT_TIMEOUT_MS).toBeGreaterThanOrEqual(2 * 13_600)
  })

  it('keeps the studio lighting when the file is an HDR, as the bytes already fetched', async () => {
    const body = VALID_HDR_RGBE
    const given: string[] = []
    const toAddress = (bytes: ArrayBuffer) => {
      given.push(new TextDecoder().decode(bytes))
      return 'blob:http://localhost/abc'
    }
    const choice = await chooseEnvironment(URL_, answer(body), 1000, toAddress)
    // The SAME bytes, so model-viewer never asks the server again (LIVE-10), and an address
    // ending in `.hdr`, which is how model-viewer picks its HDR loader.
    expect(given).toEqual([body])
    expect(choice).toEqual({ src: 'blob:http://localhost/abc#studio-soft.hdr', failure: null })
    expect(choice.src).toMatch(/\.hdr(\.js)?$/)
  })

  it('accepts valid 32-bit_rle_xyze Radiance HDR buffers', async () => {
    const choice = await chooseEnvironment(URL_, answer(VALID_HDR_XYZE), 1000, () => 'blob:xyze')
    expect(choice).toEqual({ src: 'blob:xyze#studio-soft.hdr', failure: null })
  })

  it('asks the way the preload did, so the preloaded response is reused', async () => {
    const fetchFn = answer(VALID_HDR_XYZE)
    await chooseEnvironment(URL_, fetchFn, 1000, () => 'blob:x')
    expect(fetchFn).toHaveBeenCalledWith(
      URL_,
      expect.objectContaining({ mode: 'cors', credentials: 'same-origin' }),
    )
  })

  it('falls back to neutral light when a truncated HDR lacks FORMAT, resolution, or pixel bytes', async () => {
    const truncatedCases = [
      '#?RADIANCE\n',
      '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n',
      '#?RADIANCE\n\n-Y 12 +X 24\n\x02\x02',
      '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n',
      '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\nnot-a-resolution\n\x02\x02',
      '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 12 +X 24\n',
    ]
    for (const body of truncatedCases) {
      expect(await chooseEnvironment(URL_, answer(body), 1000, () => 'blob:bad')).toEqual({
        src: NEUTRAL_ENVIRONMENT,
        failure: 'not-hdr',
      })
    }
  })

  it('falls back to neutral light when the file is an HTML page (VWR-01)', async () => {
    const choice = await chooseEnvironment(
      URL_,
      answer('<html><body>Sign in to the Wi-Fi</body></html>'),
    )
    expect(choice).toEqual({ src: NEUTRAL_ENVIRONMENT, failure: 'not-hdr' })
  })

  it('falls back on an empty body', async () => {
    expect(await chooseEnvironment(URL_, answer(''))).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'not-hdr',
    })
  })

  it('falls back on an HTTP error and says which', async () => {
    expect(await chooseEnvironment(URL_, answer('#?RADIANCE', 404))).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'http-404',
    })
  })

  it('falls back when the request fails outright', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    expect(await chooseEnvironment(URL_, fetchFn)).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'network',
    })
  })

  it('stops waiting for a file that never finishes, and opens in neutral light', async () => {
    // A request that only ends when aborted, as a stalled connection does.
    const fetchFn = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        }),
    ) as unknown as typeof fetch
    expect(await chooseEnvironment(URL_, fetchFn, 20)).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'timeout',
    })
  })
})

describe('chooseEnvironment module cache', () => {
  beforeEach(() => {
    resetEnvironmentCacheForTests()
  })

  afterEach(() => {
    resetEnvironmentCacheForTests()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('fetches and allocates a blob URL once across repeated and concurrent default calls', async () => {
    let resolveResponse!: (response: Response) => void
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve
        }),
    ) as unknown as typeof fetch
    vi.stubGlobal('fetch', fetchMock)

    let blobCount = 0
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:http://localhost/env-${++blobCount}`)
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    // Two concurrent calls share the single in-flight fetch.
    const firstPromise = chooseEnvironment(URL_)
    const secondPromise = chooseEnvironment(URL_)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    resolveResponse(new Response(VALID_HDR_RGBE, { status: 200 }))
    const [first, second] = await Promise.all([firstPromise, secondPromise])

    // A third sequential call reuses the cached blob URL without another fetch or createObjectURL.
    const third = await chooseEnvironment(URL_)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectUrlSpy).not.toHaveBeenCalled()
    expect(first).toEqual({ src: 'blob:http://localhost/env-1#studio-soft.hdr', failure: null })
    expect(second).toEqual(first)
    expect(third).toEqual(first)
  })

  it('evicts failed entries (http, not-hdr, network, timeout) so subsequent calls recover', async () => {
    let blobCount = 0
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:http://localhost/env-${++blobCount}`)

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('<html>captive portal</html>', { status: 200 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            )
          }),
      )
      .mockResolvedValueOnce(
        new Response(VALID_HDR_RGBE, { status: 200 }),
      ) as unknown as typeof fetch
    vi.stubGlobal('fetch', fetchMock)

    expect(await chooseEnvironment(URL_)).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'http-503',
    })
    expect(await chooseEnvironment(URL_)).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'not-hdr',
    })
    expect(await chooseEnvironment(URL_)).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'network',
    })
    expect(await chooseEnvironment(URL_, undefined, 20)).toEqual({
      src: NEUTRAL_ENVIRONMENT,
      failure: 'timeout',
    })

    // Transient failures were evicted, so the next call retries and caches the valid HDR.
    const recovered = await chooseEnvironment(URL_)
    const cached = await chooseEnvironment(URL_)

    expect(recovered).toEqual({
      src: 'blob:http://localhost/env-1#studio-soft.hdr',
      failure: null,
    })
    expect(cached).toEqual(recovered)
    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1)
  })
})
