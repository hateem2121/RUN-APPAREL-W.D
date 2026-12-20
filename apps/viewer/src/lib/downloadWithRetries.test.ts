import { afterEach, describe, expect, it, vi } from 'vitest'
import { DownloadStalledError, ModelFetchError, retryAfterMs } from './fetchWithProgress'
import {
  downloadWithRetries,
  FIRST_BYTE_STALL_MS,
  MAX_ATTEMPTS,
  STALL_MS,
} from './downloadWithRetries'

const stall = () => Promise.reject(new DownloadStalledError('u', 0, STALL_MS))
const ok = () => Promise.resolve(new Blob(['x']))
const makeGlbBytes = (totalBytes: number): Uint8Array => {
  const bytes = new Uint8Array(totalBytes)
  bytes[0] = 0x67
  bytes[1] = 0x6c
  bytes[2] = 0x54
  bytes[3] = 0x46
  const view = new DataView(bytes.buffer)
  view.setUint32(4, 2, true)
  view.setUint32(8, totalBytes, true)
  return bytes
}

describe('downloadWithRetries (issue #41)', () => {
  it('uses the approved limits: 12 s mid-stream, faster first-byte window, three tries in all', () => {
    // The visitor reads "TRYING AGAIN (2 OF 3)", so these numbers ARE copy.
    expect(STALL_MS).toBe(12_000)
    expect(FIRST_BYTE_STALL_MS).toBe(5_000)
    expect(FIRST_BYTE_STALL_MS).toBeLessThan(STALL_MS)
    expect(MAX_ATTEMPTS).toBe(3)
  })

  it('retries a stall and resolves on a later attempt', async () => {
    const fetcher = vi
      .fn()
      .mockImplementationOnce(stall)
      .mockImplementationOnce(stall)
      .mockImplementationOnce(ok)
    const attempts: number[] = []
    await expect(
      downloadWithRetries('u', {
        onProgress: () => {},
        onAttempt: (n) => attempts.push(n),
        fetcher,
      }),
    ).resolves.toBeInstanceOf(Blob)
    expect(attempts).toEqual([1, 2, 3])
  })

  it('gives up with the stall error after MAX_ATTEMPTS, reporting every stall', async () => {
    const fetcher = vi.fn(stall)
    const stalls: number[] = []
    await expect(
      downloadWithRetries('u', { onProgress: () => {}, onStall: (a) => stalls.push(a), fetcher }),
    ).rejects.toBeInstanceOf(DownloadStalledError)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(stalls).toEqual([1, 2, 3])
  })

  it('never retries any other failure', async () => {
    // A 404 or an HTML page is not made better by asking again; the caller's plain-URL fallback handles it.
    const fetcher = vi.fn(() => Promise.reject(new Error('responded 404')))
    await expect(downloadWithRetries('u', { onProgress: () => {}, fetcher })).rejects.toThrow('404')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('passes the stall window and the caller signal through', async () => {
    const fetcher = vi.fn(ok)
    const ac = new AbortController()
    await downloadWithRetries('u', { onProgress: () => {}, signal: ac.signal, fetcher })
    expect(fetcher).toHaveBeenCalledWith('u', expect.any(Function), ac.signal, {
      stallMs: 12_000,
      firstByteStallMs: FIRST_BYTE_STALL_MS,
      expectedBytes: undefined,
    })
  })

  it('passes the garment data’s size to every attempt, for the percentage (polish F12)', async () => {
    const fetcher = vi.fn().mockImplementationOnce(stall).mockImplementationOnce(ok)
    await downloadWithRetries('u', { onProgress: () => {}, fetcher, expectedBytes: 3_839_756 })
    expect(fetcher).toHaveBeenCalledTimes(2)
    for (const call of fetcher.mock.calls) {
      expect(call[3]).toEqual({
        stallMs: 12_000,
        firstByteStallMs: FIRST_BYTE_STALL_MS,
        expectedBytes: 3_839_756,
      })
    }
  })

  it('forwards progressIntervalMs to every attempt', async () => {
    const fetcher = vi.fn().mockImplementationOnce(stall).mockImplementationOnce(ok)
    await downloadWithRetries('u', {
      onProgress: () => {},
      fetcher,
      expectedBytes: 3_839_756,
      progressIntervalMs: 100,
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
    for (const call of fetcher.mock.calls) {
      expect(call[3]).toEqual({
        stallMs: 12_000,
        firstByteStallMs: FIRST_BYTE_STALL_MS,
        expectedBytes: 3_839_756,
        progressIntervalMs: 100,
      })
    }
  })

  it('fails over a hung first-byte connection faster than the 12 s mid-stream watchdog', async () => {
    vi.useFakeTimers()
    try {
      const payload = makeGlbBytes(32)
      let calls = 0
      const fetch = vi.fn((_url: string, init?: RequestInit) => {
        calls += 1
        if (calls === 1) {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          })
        }
        return Promise.resolve(
          new Response(payload as BlobPart, {
            headers: { 'content-length': '32', 'content-type': 'model/gltf-binary' },
          }),
        )
      })
      vi.stubGlobal('fetch', fetch)

      const stalls: Array<[number, number]> = []
      const result = downloadWithRetries('https://media.example/garment.glb', {
        onProgress: () => {},
        onStall: (attempt, bytes) => stalls.push([attempt, bytes]),
      })

      // Still waiting just before FIRST_BYTE_STALL_MS (5 s).
      await vi.advanceTimersByTimeAsync(FIRST_BYTE_STALL_MS - 100)
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(stalls).toEqual([])

      // At FIRST_BYTE_STALL_MS (+ retry backoff < 1 s), attempt 1 aborts and attempt 2 succeeds well before 12 s.
      await vi.advanceTimersByTimeAsync(1_000)
      const blob = await result
      expect(blob.size).toBe(32)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(stalls).toEqual([[1, 0]])
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('keeps the full 12 s mid-stream watchdog once the first byte has arrived', async () => {
    vi.useFakeTimers()
    try {
      const payload = makeGlbBytes(64)
      const fetch = vi.fn(
        async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(payload.slice(0, 32))
                // Wait 8 s (> FIRST_BYTE_STALL_MS, < STALL_MS) before sending the rest.
                setTimeout(() => {
                  controller.enqueue(payload.slice(32))
                  controller.close()
                }, FIRST_BYTE_STALL_MS + 3_000)
              },
            }),
            { headers: { 'content-length': '64', 'content-type': 'model/gltf-binary' } },
          ),
      )
      vi.stubGlobal('fetch', fetch)

      const result = downloadWithRetries('https://media.example/garment.glb', {
        onProgress: () => {},
      })
      await vi.advanceTimersByTimeAsync(FIRST_BYTE_STALL_MS + 3_100)
      const blob = await result
      expect(blob.size).toBe(64)
      expect(fetch).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('emits the first chunk of a retry immediately even when progressIntervalMs is set', async () => {
    vi.useFakeTimers()
    try {
      const payload = makeGlbBytes(128)
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          new Response('busy', { status: 503, headers: { 'Retry-After': '1' } }),
        )
        .mockResolvedValueOnce(
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(payload.slice(0, 64))
                setTimeout(() => {
                  controller.enqueue(payload.slice(64))
                  controller.close()
                }, 20)
              },
            }),
            { headers: { 'content-length': '128', 'content-type': 'model/gltf-binary' } },
          ),
        )
      vi.stubGlobal('fetch', fetch)
      const seen: number[] = []
      const result = downloadWithRetries('https://media.example/garment.glb', {
        onProgress: (p) => seen.push(p.loaded),
        progressIntervalMs: 100,
      })
      await vi.runAllTimersAsync()
      await result
      expect(seen).toEqual([64, 128])
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })
})

describe('temporary connection recovery', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it.each([new TypeError('Load failed'), new ModelFetchError('busy', 'http 503', 503)])(
    'recovers within the same bounded loader',
    async (error) => {
      vi.useFakeTimers()
      const fetcher = vi.fn().mockRejectedValueOnce(error).mockImplementation(ok)
      const result = downloadWithRetries('u', { onProgress: () => {}, fetcher })
      await vi.runAllTimersAsync()
      await expect(result).resolves.toBeInstanceOf(Blob)
      expect(fetcher).toHaveBeenCalledTimes(2)
    },
  )
  it.each([403, 404, 401])('does not retry permanent HTTP %s', async (status) => {
    const fetcher = vi
      .fn()
      .mockRejectedValue(new ModelFetchError('denied', `http ${status}`, status))
    await expect(downloadWithRetries('u', { onProgress: () => {}, fetcher })).rejects.toThrow(
      'denied',
    )
    expect(fetcher).toHaveBeenCalledOnce()
  })
  it('honours Retry-After and cancellation while waiting', async () => {
    vi.useFakeTimers()
    const ac = new AbortController()
    const fetcher = vi.fn().mockRejectedValue(new ModelFetchError('busy', 'http 429', 429, 2000))
    const result = downloadWithRetries('u', { onProgress: () => {}, fetcher, signal: ac.signal })
    const rejection = expect(result).rejects.toHaveProperty('name', 'AbortError')
    await vi.advanceTimersByTimeAsync(1999)
    expect(fetcher).toHaveBeenCalledOnce()
    ac.abort()
    await rejection
    await vi.runAllTimersAsync()
    expect(fetcher).toHaveBeenCalledOnce()
  })
  it('carries the real HTTP Retry-After header through the counted loader before retrying', async () => {
    vi.useFakeTimers()
    const bytes = makeGlbBytes(16)
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(
        new Response(bytes as BlobPart, { headers: { 'content-type': 'model/gltf-binary' } }),
      )
    vi.stubGlobal('fetch', fetch)
    // No injected fetcher: a dropped header in fetchWithProgress must fail this check.
    const result = downloadWithRetries('https://media.example/garment.glb', {
      onProgress: () => {},
    })
    await vi.advanceTimersByTimeAsync(1999)
    expect(fetch).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(2)
    const blob = await result
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
  })
  it('gives up after three network failures without a fourth direct-loader request', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn().mockRejectedValue(new TypeError('offline'))
    const result = downloadWithRetries('u', { onProgress: () => {}, fetcher, attempts: 100 })
    const rejection = expect(result).rejects.toThrow('offline')
    await vi.runAllTimersAsync()
    await rejection
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
  it('does not automatically retry before a long server pause', async () => {
    const fetcher = vi.fn().mockRejectedValue(new ModelFetchError('busy', 'http 429', 429, 60000))
    await expect(downloadWithRetries('u', { onProgress: () => {}, fetcher })).rejects.toThrow(
      'busy',
    )
    expect(fetcher).toHaveBeenCalledOnce()
  })
  it('parses both standard Retry-After forms', () => {
    expect(retryAfterMs('2')).toBe(2000)
    expect(retryAfterMs('Wed, 28 Oct 2026 00:00:02 GMT', Date.parse('2026-10-28T00:00:00Z'))).toBe(
      2000,
    )
    expect(retryAfterMs('invalid')).toBeUndefined()
    expect(retryAfterMs('-1')).toBeUndefined()
  })

  it.each(['empty body', 'truncated body'])(
    'retries ModelFetchError(%s) up to MAX_ATTEMPTS',
    async (reason) => {
      vi.useFakeTimers()
      const fetcher = vi.fn().mockRejectedValue(new ModelFetchError(reason, reason))
      const result = downloadWithRetries('u', { onProgress: () => {}, fetcher })
      const rejection = expect(result).rejects.toThrow(reason)
      await vi.runAllTimersAsync()
      await rejection
      expect(fetcher).toHaveBeenCalledTimes(MAX_ATTEMPTS)
    },
  )

  it('does not retry ModelFetchError("invalid glb")', async () => {
    const fetcher = vi.fn().mockRejectedValue(new ModelFetchError('bad glb', 'invalid glb'))
    await expect(downloadWithRetries('u', { onProgress: () => {}, fetcher })).rejects.toThrow(
      'bad glb',
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
