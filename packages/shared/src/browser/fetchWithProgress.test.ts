import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DownloadStalledError,
  fetchFailureReason,
  fetchWithProgress,
  ModelFetchError,
} from './fetchWithProgress.ts'

/**
 * The only route to the megabyte counts the readout promises.
 *
 * `<model-viewer>`'s own `progress` event cannot supply them: its detail is
 * `{ totalProgress, reason }`, the byte counts are reduced to a ratio inside
 * `CachingGLTFLoader` and discarded, and the number it does expose blends the
 * GLB with the environment HDR. Verified against @google/model-viewer 4.3.1.
 * So the app fetches the file itself and counts what arrives.
 */

const makeGlbBytes = (totalBytes: number): Uint8Array => {
  const bytes = new Uint8Array(totalBytes)
  bytes[0] = 0x67 // 'g'
  bytes[1] = 0x6c // 'l'
  bytes[2] = 0x54 // 'T'
  bytes[3] = 0x46 // 'F'
  const view = new DataView(bytes.buffer)
  view.setUint32(4, 2, true)
  view.setUint32(8, totalBytes, true)
  return bytes
}

const splitGlbBytes = (sizes: number[]): Uint8Array[] => {
  const total = sizes.reduce((sum, n) => sum + n, 0)
  const full = makeGlbBytes(total)
  const chunks: Uint8Array[] = []
  let offset = 0
  for (const size of sizes) {
    chunks.push(full.slice(offset, offset + size))
    offset += size
  }
  return chunks
}

const streamOf = (chunks: Uint8Array[]): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })

const stubFetch = (opts: {
  chunks: Uint8Array[]
  contentLength?: string | null
  contentEncoding?: string | null
  ok?: boolean
  status?: number
}) => {
  const fake = vi.fn(async () => ({
    ok: opts.ok ?? true,
    status: opts.status ?? 200,
    headers: {
      get: (name: string) => {
        const key = name.toLowerCase()
        if (key === 'content-length') return opts.contentLength ?? null
        if (key === 'content-encoding') return opts.contentEncoding ?? null
        return null
      },
    },
    body: streamOf(opts.chunks),
  }))
  vi.stubGlobal('fetch', fake)
  return fake
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchWithProgress', () => {
  it('reports CUMULATIVE bytes as each chunk arrives', async () => {
    stubFetch({
      chunks: splitGlbBytes([100, 50, 25]),
      contentLength: '175',
    })
    const seen: number[] = []
    await fetchWithProgress('https://media.example/x.glb', (p) => seen.push(p.loaded))
    // Cumulative, not per-chunk. Reporting 100/50/25 would make the bar jump
    // backwards on every chunk after the first.
    expect(seen).toEqual([100, 150, 175])
  })

  it('reads the total from content-length', async () => {
    stubFetch({ chunks: [makeGlbBytes(256)], contentLength: '256' })
    const seen: number[] = []
    await fetchWithProgress('https://media.example/x.glb', (p) => seen.push(p.total))
    expect(seen).toEqual([256])
  })

  it('with no content-length, takes the total from the first 12 bytes of the model itself', async () => {
    // Until those 12 bytes are in there is no honest total, and 0 is drawn as no percentage at all.
    stubFetch({ chunks: splitGlbBytes([7, 9, 40]), contentLength: null })
    const seen: number[] = []
    await fetchWithProgress('https://media.example/x.glb', (p) => seen.push(p.total))
    expect(seen).toEqual([0, 56, 56])
  })

  it('resolves to a blob carrying every byte, in order', async () => {
    const full = makeGlbBytes(16)
    full[12] = 1
    full[13] = 2
    full[14] = 3
    full[15] = 4
    const a = full.slice(0, 7)
    const b = full.slice(7)
    stubFetch({ chunks: [a, b], contentLength: '16' })
    const blob = await fetchWithProgress('https://media.example/x.glb', () => {})
    expect(blob.size).toBe(16)
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(full)
  })

  it('rejects on a non-OK response so the caller can fall back', async () => {
    // The fallback is what keeps this safe to ship: if our own fetch fails for
    // any reason, Stage hands the plain URL to <model-viewer> and the visitor
    // gets exactly today's behaviour rather than an error screen.
    stubFetch({ chunks: [], ok: false, status: 404 })
    await expect(fetchWithProgress('https://media.example/x.glb', () => {})).rejects.toThrow(/404/)
  })
})

/**
 * Polish F12 (2026-10-04): both media hosts now send models gzipped with no `content-length`,
 * so the total comes from the garment data's size (`glbBytes`). What would have to break for
 * these to fail: the size not used, a compressed length mistaken for the file's, or a wrong
 * size held onto until the readout claimed "preparing" mid-download.
 */
describe('the total when the host compresses the model (polish F12)', () => {
  const URL_ = 'https://media.example/x.glb'
  const totals = async (expectedBytes: number | null | undefined) => {
    const seen: number[] = []
    await fetchWithProgress(URL_, (p) => seen.push(p.total), undefined, { expectedBytes })
    return seen
  }

  it('takes the size in the garment data when no content-length comes (production)', async () => {
    stubFetch({ chunks: [makeGlbBytes(16)], contentLength: null, contentEncoding: 'gzip' })
    expect(await totals(3_839_756)).toEqual([3_839_756])
  })

  it('ignores a content-length beside a content-encoding: it counts the compressed bytes', async () => {
    stubFetch({ chunks: [makeGlbBytes(16)], contentLength: '2900000', contentEncoding: 'gzip' })
    expect(await totals(3_839_756)).toEqual([3_839_756])
    stubFetch({ chunks: [makeGlbBytes(16)], contentLength: '2900000', contentEncoding: 'gzip' })
    expect(await totals(null), 'a compressed length became the total').toEqual([16])
  })

  it('still trusts the header when nothing is encoded, the exact transfer size', async () => {
    stubFetch({ chunks: [makeGlbBytes(256)], contentLength: '256', contentEncoding: null })
    expect(await totals(5)).toEqual([256])
    stubFetch({
      chunks: [makeGlbBytes(256)],
      contentLength: '256',
      contentEncoding: 'identity',
    })
    expect(await totals(5)).toEqual([256])
  })

  it('drops a size the bytes outgrow, rather than read 100% and "preparing" mid-download', async () => {
    stubFetch({
      chunks: splitGlbBytes([60, 60]),
      contentLength: null,
      contentEncoding: 'gzip',
    })
    const events: Array<{ loaded: number; total: number }> = []
    await fetchWithProgress(URL_, (p) => events.push(p), undefined, { expectedBytes: 100 })
    expect(events).toEqual([
      { loaded: 60, total: 100 },
      { loaded: 120, total: 0 },
    ])
  })

  it('refuses a size that is not a positive number, for the one the model states', async () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      stubFetch({ chunks: [makeGlbBytes(16)], contentLength: null, contentEncoding: 'gzip' })
      expect(await totals(bad), String(bad)).toEqual([16])
    }
  })
})

describe('a model URL that answers with an HTML page', () => {
  /**
   * ⚠️ MEASURED LIVE 2026-09-05, and the 200 case is the one that matters.
   *
   *     GET media.wear-run.help/<missing>.glb
   *     -> 404, content-type: text/html, 27,150 bytes, Cloudflare's error document
   *
   * The 404 is already caught by the status check. This covers the same document
   * arriving with a 200 — an edge rule, an interstitial, or a misrouted custom
   * domain — where the bytes would otherwise reach three.js and surface as an
   * unhandled GLB parse error instead of the branded recovery screen.
   */
  it('rejects rather than handing HTML to the 3D loader', async () => {
    const response = new Response('<!doctype html><title>Not Found</title>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': '39' },
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response)
    await expect(fetchWithProgress('https://media.example/x.glb', () => {})).rejects.toThrow(
      /HTML page/i,
    )
  })

  it('still accepts a real model, whatever the type says (negative control)', async () => {
    // The check must be narrow. A GLB served as model/gltf-binary, as
    // application/octet-stream, or with no type at all must all still load — the
    // live environment map already ships with an EMPTY content-type.
    const validGlb = makeGlbBytes(16)
    for (const type of ['model/gltf-binary', 'application/octet-stream', '']) {
      const headers: Record<string, string> = { 'content-length': String(validGlb.byteLength) }
      if (type) headers['content-type'] = type
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(validGlb as BlobPart, { status: 200, headers }),
      )
      await expect(
        fetchWithProgress('https://media.example/x.glb', () => {}),
        `a model served as "${type || '(none)'}" was refused`,
      ).resolves.toBeInstanceOf(Blob)
    }
  })
})

describe('GLB payload integrity validation', () => {
  const URL_ = 'https://media.example/x.glb'

  it('rejects a 0-byte streamed response with reason "empty body"', async () => {
    stubFetch({ chunks: [], contentLength: null })
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('empty body')
  })

  it('rejects a 0-byte !body fallback response with reason "empty body"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: null,
        blob: async () => new Blob([]),
      })),
    )
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('empty body')
  })

  it('rejects a Content-Length shortfall on the streamed path with reason "truncated body"', async () => {
    stubFetch({ chunks: [makeGlbBytes(32)], contentLength: '64' })
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('truncated body')
  })

  it('rejects a Content-Length shortfall on the !body fallback path with reason "truncated body"', async () => {
    const partial = makeGlbBytes(32)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => (name.toLowerCase() === 'content-length' ? '64' : null),
        },
        body: null,
        blob: async () => new Blob([partial as BlobPart]),
      })),
    )
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('truncated body')
  })

  it('rejects sub-12-byte payloads with reason "invalid glb"', async () => {
    stubFetch({ chunks: [new Uint8Array([0x67, 0x6c, 0x54, 0x46])], contentLength: '4' })
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('invalid glb')
  })

  it('rejects bad GLB magic bytes with reason "invalid glb"', async () => {
    const bad = makeGlbBytes(32)
    bad[0] = 0x00
    stubFetch({ chunks: [bad], contentLength: '32' })
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('invalid glb')
  })

  it('rejects non-2 GLB version bytes with reason "invalid glb"', async () => {
    const bad = makeGlbBytes(32)
    new DataView(bad.buffer).setUint32(4, 1, true)
    stubFetch({ chunks: [bad], contentLength: '32' })
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('invalid glb')
  })

  it('rejects a GLB header length mismatch with reason "invalid glb"', async () => {
    const bad = makeGlbBytes(32)
    new DataView(bad.buffer).setUint32(8, 64, true)
    stubFetch({ chunks: [bad], contentLength: '32' })
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelFetchError)
    expect(fetchFailureReason(error)).toBe('invalid glb')
  })

  it('validates and accepts a valid GLB 2.0 payload on the !body fallback path', async () => {
    const valid = makeGlbBytes(32)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => (name.toLowerCase() === 'content-length' ? '32' : null),
        },
        body: null,
        blob: async () => new Blob([valid as BlobPart]),
      })),
    )
    const seen: Array<{ loaded: number; total: number }> = []
    const blob = await fetchWithProgress(URL_, (p) => seen.push(p))
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBe(32)
    expect(seen).toEqual([{ loaded: 32, total: 32 }])
  })
})

/**
 * A DOWNLOAD THAT ANSWERS AND THEN SENDS NOTHING — issue #41.
 *
 * Measured at Cloudflare's Islamabad edge on 2026-09-24: `200`, correct headers, then 0 body bytes until the
 * visitor gave up (the edge logged 18 of them as status 499, 0 bytes). Before the watchdog nothing here could
 * settle, so the stage sat at "LOADING 3D MODEL · 0.0 MB" for as long as the tab stayed open.
 *
 * The stub body errors when its request is aborted, as a browser's does. A stub that ignored the signal would
 * hang on abort where production rejects, and every test below would measure the stub.
 */
const silentAfterHeaders = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: { signal?: AbortSignal }) => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? 'model/gltf-binary' : null),
      },
      body: new ReadableStream<Uint8Array>({
        // An already-aborted signal must error at once, as a real fetch body does: listening only for a LATER
        // abort would hang the "caller abort" test instead of failing it.
        start(controller) {
          const fail = () => controller.error(new DOMException('aborted', 'AbortError'))
          if (init?.signal?.aborted) fail()
          else init?.signal?.addEventListener('abort', fail)
        },
      }),
    })),
  )

describe('a download that stops sending (issue #41)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('rejects with DownloadStalledError once stallMs passes with no bytes', async () => {
    vi.useFakeTimers()
    silentAfterHeaders()
    const p = fetchWithProgress('https://media.example/x.glb', () => {}, undefined, {
      stallMs: 12_000,
    })
    const settled = expect(p).rejects.toBeInstanceOf(DownloadStalledError)
    await vi.advanceTimersByTimeAsync(12_000)
    await settled
  })

  it('never settles WITHOUT stallMs — the control that proves the stub really is silent', async () => {
    vi.useFakeTimers()
    silentAfterHeaders()
    let settled = false
    fetchWithProgress('https://media.example/x.glb', () => {}).then(
      () => {
        settled = true
      },
      () => {
        settled = true
      },
    )
    await vi.advanceTimersByTimeAsync(600_000)
    expect(settled).toBe(false)
  })

  it('does not stall a slow download that keeps moving', async () => {
    // Two bytes every 11 s against a 12 s window: slower than any real phone, and never a stall. A total
    // timeout would have killed this; a no-progress window must not.
    vi.useFakeTimers()
    const chunks = splitGlbBytes([2, 2, 2, 2, 2, 2])
    let sent = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: new ReadableStream<Uint8Array>({
          pull(controller) {
            return new Promise<void>((resolve) =>
              setTimeout(() => {
                const chunk = chunks[sent++]
                if (!chunk) controller.close()
                else controller.enqueue(chunk)
                resolve()
              }, 11_000),
            )
          },
        }),
      })),
    )
    const p = fetchWithProgress('https://media.example/x.glb', () => {}, undefined, {
      stallMs: 12_000,
    })
    await vi.advanceTimersByTimeAsync(11_000 * 8)
    await expect(p).resolves.toBeInstanceOf(Blob)
  })

  it('keeps a caller abort as an abort, not a stall', async () => {
    // A colourway change or an unmount aborts on purpose. Reporting that as a stall would retry a download
    // nobody wants any more.
    vi.useFakeTimers()
    silentAfterHeaders()
    const ac = new AbortController()
    const p = fetchWithProgress('https://media.example/x.glb', () => {}, ac.signal, {
      stallMs: 12_000,
    })
    ac.abort()
    await expect(p).rejects.not.toBeInstanceOf(DownloadStalledError)
  })

  it('does not count time while the page is hidden, and resumes when it is visible again', async () => {
    // A QR visitor who flips to WhatsApp: a hidden tab's reads are deferred, so silence we cannot observe must not
    // be called a stall. Both directions in one test — hidden for 60 s settles nothing, visible again stalls 12 s
    // later — so a watchdog that simply never fired would fail the second half.
    vi.useFakeTimers()
    silentAfterHeaders()
    let state: DocumentVisibilityState = 'hidden'
    // This package's tests have no page, so a stand-in with the two things the watchdog reads.
    const page = Object.defineProperty(new EventTarget(), 'visibilityState', { get: () => state })
    vi.stubGlobal('document', page)
    try {
      let settled: unknown = null
      fetchWithProgress('https://media.example/x.glb', () => {}, undefined, {
        stallMs: 12_000,
      }).then(
        () => {
          settled = 'resolved'
        },
        (error) => {
          settled = error
        },
      )
      await vi.advanceTimersByTimeAsync(60_000)
      expect(settled).toBeNull()
      state = 'visible'
      page.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(12_000)
      expect(settled).toBeInstanceOf(DownloadStalledError)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('stalls before the headers arrive, too', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: { signal?: AbortSignal }) =>
          new Promise((_, reject) =>
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            ),
          ),
      ),
    )
    const p = fetchWithProgress('https://media.example/x.glb', () => {}, undefined, {
      stallMs: 12_000,
    })
    const settled = expect(p).rejects.toBeInstanceOf(DownloadStalledError)
    await vi.advanceTimersByTimeAsync(12_000)
    await settled
  })
})

/**
 * 2026-10-21: `model-prefetch-failed` said only "falling back…" on all 13 rows of the previous
 * 30 days, so the largest cause of "The 3D view is not available" had no cause attached. Each
 * reason below is what a real failure produces — the reason must name it, and never the URL.
 */
describe('fetchFailureReason', () => {
  afterEach(() => vi.restoreAllMocks())
  const URL_ = 'https://media.example/secret-path/x.glb?sig=abc'

  it('names the HTTP status of a refused model', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }))
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(fetchFailureReason(error)).toBe('http 404')
  })

  it('names an HTML page that arrived as a 200', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    )
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(fetchFailureReason(error)).toBe('html page')
  })

  it('names a network failure — Safari rejects fetch with TypeError "Load failed"', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Load failed'))
    const error = await fetchWithProgress(URL_, () => {}).catch((e: unknown) => e)
    expect(fetchFailureReason(error)).toBe('network')
  })

  it('names a stall and an abort, and never carries the URL', () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError')
    const reasons = [
      fetchFailureReason(new DownloadStalledError(URL_, 0, 12_000)),
      fetchFailureReason(abort),
      fetchFailureReason('a string'),
    ]
    expect(reasons).toEqual(['stalled', 'aborted', 'unknown'])
    for (const reason of reasons) expect(reason).not.toContain('media.example')
  })
})

describe('throttled progress callbacks (progressIntervalMs)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const timedStream = (steps: Array<{ delayMs: number; size: number }>) => {
    const chunks = splitGlbBytes(steps.map((s) => s.size))
    return new ReadableStream<Uint8Array>({
      start(controller) {
        let index = 0
        const pushNext = () => {
          const step = steps[index]
          const chunk = chunks[index]
          index += 1
          if (!step || !chunk) {
            controller.close()
            return
          }
          if (step.delayMs === 0) {
            controller.enqueue(chunk)
            pushNext()
            return
          }
          setTimeout(() => {
            controller.enqueue(chunk)
            pushNext()
          }, step.delayMs)
        }
        pushNext()
      },
    })
  }

  it('emits on the first chunk, throttles intermediate chunks, and flushes the final count', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => (name.toLowerCase() === 'content-length' ? '500' : null),
        },
        body: timedStream([
          { delayMs: 0, size: 100 }, // t=0: first chunk -> emit 100
          { delayMs: 30, size: 100 }, // t=30: suppressed
          { delayMs: 30, size: 100 }, // t=60: suppressed
          { delayMs: 40, size: 100 }, // t=100: interval elapsed -> emit 400
          { delayMs: 20, size: 100 }, // t=120: suppressed during loop, flushed on close -> emit 500
        ]),
      })),
    )

    const seen: Array<{ loaded: number; total: number }> = []
    const promise = fetchWithProgress(
      'https://media.example/x.glb',
      (p) => seen.push(p),
      undefined,
      { progressIntervalMs: 100 },
    )
    await vi.runAllTimersAsync()
    const blob = await promise

    expect(blob.size).toBe(500)
    expect(seen).toEqual([
      { loaded: 100, total: 500 },
      { loaded: 400, total: 500 },
      { loaded: 500, total: 500 },
    ])
  })

  it('does not duplicate the final progress callback when the last chunk was already emitted', async () => {
    vi.useFakeTimers()
    stubFetch({ chunks: [makeGlbBytes(100)], contentLength: '100' })
    const seen: Array<{ loaded: number; total: number }> = []
    await fetchWithProgress('https://media.example/x.glb', (p) => seen.push(p), undefined, {
      progressIntervalMs: 100,
    })
    expect(seen).toEqual([{ loaded: 100, total: 100 }])
  })

  it('emits immediately when total resets to 0 after bytes outgrow expectedBytes', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) => (name.toLowerCase() === 'content-encoding' ? 'gzip' : null),
        },
        body: timedStream([
          { delayMs: 0, size: 60 }, // t=0: first chunk -> emit { 60, 100 }
          { delayMs: 20, size: 60 }, // t=20: total resets 100 -> 0 -> emit immediately
        ]),
      })),
    )

    const seen: Array<{ loaded: number; total: number }> = []
    const promise = fetchWithProgress(
      'https://media.example/x.glb',
      (p) => seen.push(p),
      undefined,
      { expectedBytes: 100, progressIntervalMs: 100 },
    )
    await vi.runAllTimersAsync()
    await promise

    expect(seen).toEqual([
      { loaded: 60, total: 100 },
      { loaded: 120, total: 0 },
    ])
  })

  it('still resets the stall watchdog on every chunk while onProgress is throttled', async () => {
    vi.useFakeTimers()
    const chunks = splitGlbBytes([10, 10, 10, 10])
    let sent = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: new ReadableStream<Uint8Array>({
          pull(controller) {
            return new Promise<void>((resolve) =>
              setTimeout(() => {
                const chunk = chunks[sent++]
                if (!chunk) controller.close()
                else controller.enqueue(chunk)
                resolve()
              }, 11_000),
            )
          },
        }),
      })),
    )

    const seen: number[] = []
    const promise = fetchWithProgress(
      'https://media.example/x.glb',
      (p) => seen.push(p.loaded),
      undefined,
      { stallMs: 12_000, progressIntervalMs: 60_000 },
    )
    await vi.advanceTimersByTimeAsync(11_000 * 6)
    await expect(promise).resolves.toBeInstanceOf(Blob)
    // First chunk emitted at 11 s; chunks 2-4 suppressed inside the 60 s window; final flushed at close.
    expect(seen).toEqual([10, 40])
  })
})
