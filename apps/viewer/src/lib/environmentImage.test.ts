import { describe, expect, it, vi } from 'vitest'
import { chooseEnvironment, NEUTRAL_ENVIRONMENT } from './environmentImage'

const URL_ = '/env/studio-soft.hdr'
const answer = (body: string, status = 200) =>
  vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch

/*
 * The bodies are what production sends and what broke it: a real Radiance header (the shipped
 * file starts `#?RADIANCE`), and an HTML page, which is what a hotel Wi-Fi sign-in or a blocker
 * returns — the live VIEWER-R case (audit VWR-01).
 */
describe('chooseEnvironment', () => {
  it('keeps the studio lighting when the file is an HDR, as the bytes already fetched', async () => {
    const body = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 12 +X 24\n'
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

  it('asks the way the preload did, so the preloaded response is reused', async () => {
    const fetchFn = answer('#?RGBE\n')
    await chooseEnvironment(URL_, fetchFn, 1000, () => 'blob:x')
    expect(fetchFn).toHaveBeenCalledWith(
      URL_,
      expect.objectContaining({ mode: 'cors', credentials: 'same-origin' }),
    )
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
