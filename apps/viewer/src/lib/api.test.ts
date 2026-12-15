import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchViewerData, SERVER_RETRY_DELAY_MS, SERVER_RETRY_JITTER_MS } from './api'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** Runs a fetch to the end under fake timers, through the pause before a 5xx retry. */
async function settled<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {})
  await vi.advanceTimersByTimeAsync(SERVER_RETRY_DELAY_MS + SERVER_RETRY_JITTER_MS)
  return promise
}

describe('fetchViewerData', () => {
  it('returns the JSON payload on success', async () => {
    const payload = { product: { productCode: 'N001' } }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => payload }),
    )
    await expect(fetchViewerData('n001', 'navy')).resolves.toEqual(payload)
  })

  it('returns the error body on 404 without throwing', async () => {
    const err = { error: 'not_found', message: 'nope' }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => err }),
    )
    await expect(fetchViewerData('x', 'y')).resolves.toEqual(err)
  })

  it('throws on other non-ok statuses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) }),
    )
    await expect(fetchViewerData('x', 'y')).rejects.toThrow(/400/)
  })

  it('URL-encodes the slugs into the request path', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await fetchViewerData('n 001', 'na/vy')
    const url = String(fetchMock.mock.calls[0]![0])
    expect(url).toContain(encodeURIComponent('n 001'))
    expect(url).toContain(encodeURIComponent('na/vy'))
  })

  // "/n001" — no colour named. The request must omit the colour segment entirely
  // rather than send an empty one: ".../n001/" would 404 as a mangled colour.
  it('omits the colour segment when no colour is requested', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await fetchViewerData('n001', null)
    const url = String(fetchMock.mock.calls[0]![0])
    expect(url).toMatch(/\/api\/public\/viewer\/n001$/)
  })
})

describe('fetchViewerData — timeout and retry', () => {
  // ⚠️ THERE WAS NO TIMEOUT AT ALL BEFORE 2026-09-04. A slow (not down) CMS left
  // App.tsx in `{ kind: 'loading' }` forever, with the whole document aria-hidden
  // behind the preloader. These tests pin the bound and the retry policy.

  it('passes an abort signal, so a hung request cannot wait forever', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    })
    vi.stubGlobal('fetch', fetchMock)
    await fetchViewerData('rxps', 'wine')
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    // NEGATIVE CONTROL: drop `signal:` from api.ts and this line fails. Asserting
    // only that fetch was called would pass against the unbounded version.
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('retries exactly once on a transport failure, then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchViewerData('rxps', 'wine')).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after the retry and rethrows the transport error', async () => {
    const timeout = new DOMException('The operation timed out.', 'TimeoutError')
    const fetchMock = vi.fn().mockRejectedValue(timeout)
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchViewerData('rxps', 'wine')).rejects.toThrow(/timed out/i)
    // bounded: two attempts, not an unbounded loop
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does NOT retry a 404 — it is a real answer, not a failure', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: 'not_found' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchViewerData('nope', 'wine')).resolves.toEqual({ error: 'not_found' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does NOT retry a 4xx other than 404 — the request itself is wrong', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchViewerData('rxps', 'wine')).rejects.toThrow(/400/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

/**
 * Issue #189, 2026-10-14 17:20 UTC: the CMS answered 500 for r-xmp/wine and r-afp/petrol,
 * two seconds apart, because D1 failed on Cloudflare's side (`D1_ERROR: internal error`). A
 * request 0.8 s after the last error succeeded. Until then a 5xx was never retried here
 * ("re-asking cannot change it"), so a buyer scanning during those seconds got the
 * unavailable screen for a garment that was fine.
 */
describe('fetchViewerData — one retry after a server error', () => {
  const failing = (status: number) => ({ ok: false, status, json: async () => ({}) })
  const ok = { ok: true, status: 200, json: async () => ({ ok: true }) }

  it('asks once more after a pause, and the garment arrives', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockResolvedValueOnce(failing(500)).mockResolvedValueOnce(ok)
    vi.stubGlobal('fetch', fetchMock)
    const pending = fetchViewerData('r-xmp', 'wine')

    // Not at once: the 14 Oct failure lasted seconds, and an immediate retry lands inside it.
    await vi.advanceTimersByTimeAsync(SERVER_RETRY_DELAY_MS - 1)
    expect(fetchMock, 'retried before the pause was over').toHaveBeenCalledTimes(1)

    await expect(settled(pending)).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([500, 502, 503, 504])(
    'retries a %i once, then gives up as a server failure',
    async (status) => {
      vi.useFakeTimers()
      const fetchMock = vi.fn().mockResolvedValue(failing(status))
      vi.stubGlobal('fetch', fetchMock)
      await expect(settled(fetchViewerData('rxps', 'wine'))).rejects.toMatchObject({
        name: 'ViewerFetchError',
        kind: 'server',
        message: expect.stringContaining(String(status)),
      })
      // Bounded: two attempts in all, shared with the transport retry, never a loop.
      expect(fetchMock).toHaveBeenCalledTimes(2)
    },
  )

  it('shares ONE retry with transport failures: a 500 then a timeout stops there', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(failing(500))
      .mockRejectedValueOnce(new DOMException('The operation timed out.', 'TimeoutError'))
      .mockResolvedValue(ok)
    vi.stubGlobal('fetch', fetchMock)
    await expect(settled(fetchViewerData('rxps', 'wine'))).rejects.toThrow(/timed out/i)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('pauses within the stated window, never longer', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    const fetchMock = vi.fn().mockResolvedValueOnce(failing(500)).mockResolvedValueOnce(ok)
    vi.stubGlobal('fetch', fetchMock)
    const pending = fetchViewerData('rxps', 'wine')
    await vi.advanceTimersByTimeAsync(SERVER_RETRY_DELAY_MS + SERVER_RETRY_JITTER_MS)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await expect(pending).resolves.toEqual({ ok: true })
  })
})

/**
 * RO-04 — how long a visitor watches "PREPARING…" when the CMS holds the request.
 *
 * The block above proves a signal is passed and that there are two attempts. Neither
 * pins the NUMBERS, and the numbers are the contract: 8 s per attempt, one retry, so a
 * server that never answers ends in the unavailable notice after 16 s. The audit held
 * the API for 12 s and read "PREPARING…" on the loading screen; the words are guarded
 * by e2e/audit-guards.spec.ts (FA-P-07), and this guards how long they stay up. A
 * timeout raised to 30 s would keep that visitor there for a full minute, and a second
 * retry for 24 s, with every test above still green.
 *
 * The server here holds every request until its signal aborts — the real shape of a
 * stalled mobile connection — and `AbortSignal.timeout` is replaced by one built on
 * `setTimeout`, so fake time drives it and the test takes milliseconds, not 16 s. The
 * replacement records every value it is asked for, so the 8 s itself is asserted too.
 */
describe('fetchViewerData — the retry-timeout ceiling (RO-04)', () => {
  const realTimeout = AbortSignal.timeout

  afterEach(() => {
    AbortSignal.timeout = realTimeout
    vi.useRealTimers()
  })

  it('gives up on a server that never answers at 16 s — not before, not after', async () => {
    vi.useFakeTimers()
    const timeouts: number[] = []
    AbortSignal.timeout = (ms: number) => {
      timeouts.push(ms)
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('signal timed out', 'TimeoutError')), ms)
      return controller.signal
    }
    const held = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal
          if (!signal) throw new Error('no signal: this request could wait forever')
          signal.addEventListener('abort', () => reject(signal.reason))
        }),
    )
    vi.stubGlobal('fetch', held)

    let settled: 'pending' | 'resolved' | 'rejected' = 'pending'
    let reason: unknown
    // Not awaited: a request that is still waiting at 16 s is the failure being tested
    // for, and awaiting it would turn that into a bare test timeout.
    void fetchViewerData('rxps', 'wine').then(
      () => {
        settled = 'resolved'
      },
      (error: unknown) => {
        settled = 'rejected'
        reason = error
      },
    )

    await vi.advanceTimersByTimeAsync(7_999)
    expect(held, 'the first attempt was abandoned before 8 s').toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(held, 'no retry at 8 s: the per-attempt timeout is not 8 s').toHaveBeenCalledTimes(2)

    // The audit's own case: held for 12 s, the visitor is still being told
    // "PREPARING…", because the fetch has not settled.
    await vi.advanceTimersByTimeAsync(4_000)
    expect(settled, 'the request settled before 12 s').toBe('pending')

    await vi.advanceTimersByTimeAsync(3_999)
    expect(settled, 'the request settled before 16 s').toBe('pending')

    await vi.advanceTimersByTimeAsync(1)
    expect(
      settled,
      'still waiting at 16 s: a longer timeout or another retry keeps the visitor on the ' +
        'loading screen past the ceiling',
    ).toBe('rejected')
    expect(reason).toMatchObject({ kind: 'network' })
    expect(held).toHaveBeenCalledTimes(2)
    expect(timeouts).toEqual([8_000, 8_000])
  })
})

/**
 * ⚠️ WHY THE FAILURE'S KIND IS A TESTED CONTRACT AND NOT AN IMPLEMENTATION DETAIL.
 *
 * Audit FA-P-05/FA-P-06: a 500 and a phone with no signal both reached
 * `App.tsx`'s catch, which rendered the retired-product screen — "THIS REFERENCE
 * IS NO LONGER LIVE". Nothing had been retired. `App.tsx` now picks the screen
 * from `ViewerFetchError.kind`, so these three values ARE the copy a buyer reads.
 */
describe('fetchViewerData — why it failed', () => {
  const onLine = (value: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)

  it('labels a 5xx as a server failure', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    )
    await expect(settled(fetchViewerData('rxps', 'wine'))).rejects.toMatchObject({
      name: 'ViewerFetchError',
      kind: 'server',
    })
  })

  it('labels a dropped request as a network failure when the device says it is online', async () => {
    onLine(true)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(fetchViewerData('rxps', 'wine')).rejects.toMatchObject({ kind: 'network' })
  })

  it('labels it offline when the device says it has no network', async () => {
    // The case the service worker makes reachable: the shell is precached, so the
    // page renders perfectly and only the payload is missing. Measured on the live
    // site — the navigation SUCCEEDED offline and showed "no longer live".
    onLine(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(fetchViewerData('rxps', 'wine')).rejects.toMatchObject({ kind: 'offline' })
  })

  it('keeps the underlying message, which is what reaches the beacon', async () => {
    onLine(true)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('signal timed out')))
    // The visitor sees the KIND; Sentry needs to tell a timeout from a CORS
    // rejection, and both arrive here as the same kind.
    await expect(fetchViewerData('rxps', 'wine')).rejects.toThrow(/signal timed out/)
  })

  it('reads onLine at the moment of failure, not at import — negative control', async () => {
    // Without this the two assertions above could both be satisfied by a constant.
    // Same fetch rejection, opposite navigator state, opposite kind.
    const failing = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', failing)
    onLine(false)
    await expect(fetchViewerData('a', 'b')).rejects.toMatchObject({ kind: 'offline' })
    onLine(true)
    await expect(fetchViewerData('a', 'b')).rejects.toMatchObject({ kind: 'network' })
  })
})

describe('fetchViewerData — caller AbortSignal', () => {
  it('aborts an in-flight request immediately without retrying', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const pending = fetchViewerData('rxps', 'wine', controller.signal)
    controller.abort()

    await expect(pending).rejects.toThrow(/abort/i)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('cancels the 5xx retry pause immediately when the caller aborts', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const cancel = vi.fn().mockResolvedValue(undefined)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      body: { cancel },
      json: async () => ({}),
    })
    vi.stubGlobal('fetch', fetchMock)

    const pending = fetchViewerData('rxps', 'wine', controller.signal)
    // Allow attempt 1 to settle into the 5xx retry pause.
    await vi.advanceTimersByTimeAsync(100)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    controller.abort()
    await expect(pending).rejects.toThrow(/abort/i)

    // Advancing past the full retry window must not trigger a second fetch.
    await vi.advanceTimersByTimeAsync(SERVER_RETRY_DELAY_MS + SERVER_RETRY_JITTER_MS)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects immediately without calling fetch when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchViewerData('rxps', 'wine', controller.signal)).rejects.toThrow(/abort/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('fetchViewerData — body-read protection and 408/429 retries', () => {
  const realTimeout = AbortSignal.timeout
  const realAny = AbortSignal.any
  const onLine = (value: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)

  afterEach(() => {
    AbortSignal.timeout = realTimeout
    AbortSignal.any = realAny
    vi.useRealTimers()
  })

  it('retries once when res.json() fails mid-body and succeeds on the second attempt', async () => {
    const cancel = vi.fn().mockResolvedValue(undefined)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: { cancel },
        json: async () => {
          throw new TypeError('body stream interrupted')
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchViewerData('rxps', 'wine')).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('classifies exhausted mid-body failures as ViewerFetchError network when online', async () => {
    onLine(true)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new TypeError('network connection lost while reading body')
      },
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchViewerData('rxps', 'wine')).rejects.toMatchObject({
      name: 'ViewerFetchError',
      kind: 'network',
      message: expect.stringContaining('network connection lost while reading body'),
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('classifies exhausted mid-body failures as ViewerFetchError offline when offline', async () => {
    onLine(false)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new TypeError('body read aborted offline')
      },
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchViewerData('rxps', 'wine')).rejects.toMatchObject({
      name: 'ViewerFetchError',
      kind: 'offline',
      message: expect.stringContaining('body read aborted offline'),
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps the fallback combined signal active during res.json() for timeouts when AbortSignal.any is unavailable', async () => {
    vi.useFakeTimers()
    onLine(true)
    // Force combineSignals onto its manual addEventListener/removeEventListener fallback.
    ;(AbortSignal as { any?: typeof AbortSignal.any }).any = undefined
    AbortSignal.timeout = (ms: number) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('signal timed out', 'TimeoutError')), ms)
      return controller.signal
    }

    const caller = new AbortController()
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            const sig = init?.signal
            if (!sig) {
              reject(new Error('missing request signal'))
              return
            }
            if (sig.aborted) {
              reject(sig.reason)
              return
            }
            sig.addEventListener('abort', () => reject(sig.reason), { once: true })
          }),
      } as unknown as Response),
    )
    vi.stubGlobal('fetch', fetchMock)

    let outcome: 'pending' | 'resolved' | 'rejected' = 'pending'
    let caught: unknown
    void fetchViewerData('rxps', 'wine', caller.signal).then(
      () => {
        outcome = 'resolved'
      },
      (error: unknown) => {
        outcome = 'rejected'
        caught = error
      },
    )

    // Headers resolved immediately, body stalls until the 8 s per-attempt timeout fires.
    await vi.advanceTimersByTimeAsync(7_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(outcome).toBe('pending')

    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(outcome).toBe('pending')

    await vi.advanceTimersByTimeAsync(8_000)
    expect(outcome).toBe('rejected')
    expect(caught).toMatchObject({
      name: 'ViewerFetchError',
      kind: 'network',
      message: expect.stringMatching(/timed out/i),
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps the fallback combined signal active during res.json() for caller aborts without retrying', async () => {
    ;(AbortSignal as { any?: typeof AbortSignal.any }).any = undefined
    const caller = new AbortController()
    const cancel = vi.fn().mockResolvedValue(undefined)
    let resolveHeaders!: () => void
    const headersResolved = new Promise<void>((resolve) => {
      resolveHeaders = resolve
    })

    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      resolveHeaders()
      return Promise.resolve({
        ok: true,
        status: 200,
        body: { cancel },
        json: () =>
          new Promise((_resolve, reject) => {
            const sig = init?.signal
            if (!sig) {
              reject(new Error('missing request signal'))
              return
            }
            if (sig.aborted) {
              reject(sig.reason)
              return
            }
            sig.addEventListener('abort', () => reject(sig.reason), { once: true })
          }),
      } as unknown as Response)
    })
    vi.stubGlobal('fetch', fetchMock)

    const pending = fetchViewerData('rxps', 'wine', caller.signal)
    await headersResolved
    // Yield a microtask so fetchViewerData enters `await res.json()`.
    await Promise.resolve()

    caller.abort()
    await expect(pending).rejects.toThrow(/abort/i)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it.each([408, 429])(
    'retries a %i once after a pause and succeeds when the retry returns 200',
    async (status) => {
      vi.useFakeTimers()
      const cancel = vi.fn().mockResolvedValue(undefined)
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status,
          body: { cancel },
          json: async () => ({}),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ ok: true }),
        })
      vi.stubGlobal('fetch', fetchMock)

      const pending = fetchViewerData('rxps', 'wine')
      await vi.advanceTimersByTimeAsync(SERVER_RETRY_DELAY_MS - 1)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(cancel).toHaveBeenCalledTimes(1)

      await expect(settled(pending)).resolves.toEqual({ ok: true })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    },
  )

  it.each([408, 429])(
    'gives up as a server ViewerFetchError after retrying %i once',
    async (status) => {
      vi.useFakeTimers()
      const cancel = vi.fn().mockResolvedValue(undefined)
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status,
        body: { cancel },
        json: async () => ({}),
      })
      vi.stubGlobal('fetch', fetchMock)

      await expect(settled(fetchViewerData('rxps', 'wine'))).rejects.toMatchObject({
        name: 'ViewerFetchError',
        kind: 'server',
        message: expect.stringContaining(String(status)),
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(cancel).toHaveBeenCalledTimes(2)
    },
  )

  it('cancels the unread body and does NOT retry a 400 or 404', async () => {
    const cancel400 = vi.fn().mockResolvedValue(undefined)
    const fetch400 = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      body: { cancel: cancel400 },
      json: async () => ({}),
    })
    vi.stubGlobal('fetch', fetch400)

    await expect(fetchViewerData('rxps', 'wine')).rejects.toMatchObject({
      name: 'ViewerFetchError',
      kind: 'server',
      message: expect.stringContaining('400'),
    })
    expect(fetch400).toHaveBeenCalledTimes(1)
    expect(cancel400).toHaveBeenCalledTimes(1)

    const fetch404 = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: 'not_found' }),
    })
    vi.stubGlobal('fetch', fetch404)

    await expect(fetchViewerData('nope', 'wine')).resolves.toEqual({ error: 'not_found' })
    expect(fetch404).toHaveBeenCalledTimes(1)
  })

  it('runs cleanup before sleeping on a retryable status so the first timeout listener is removed', async () => {
    vi.useFakeTimers()
    ;(AbortSignal as { any?: typeof AbortSignal.any }).any = undefined
    const removeSpy = vi.fn()
    let timeoutController!: AbortController
    AbortSignal.timeout = () => {
      timeoutController = new AbortController()
      const sig = timeoutController.signal
      const origRemove = sig.removeEventListener.bind(sig)
      sig.removeEventListener = ((...args: Parameters<AbortSignal['removeEventListener']>) => {
        removeSpy(...args)
        return origRemove(...args)
      }) as AbortSignal['removeEventListener']
      return sig
    }

    const caller = new AbortController()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', fetchMock)

    const pending = fetchViewerData('rxps', 'wine', caller.signal)
    // Wait until the first attempt enters the retry pause.
    await vi.advanceTimersByTimeAsync(100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function))

    await expect(settled(pending)).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
