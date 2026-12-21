import type { DefaultCellComponentProps } from 'payload'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RawUploadStatusCell } from './RawUploadStatusCell'
import { LABELS } from './rawUploadStatusLabels'
import {
  buildStatusBatchUrl,
  createRawUploadStatusPoller,
  isActiveRawUploadStatus,
  MAX_BATCH_SIZE,
  POLL_INTERVAL_MS,
  type RawUploadStatusPollerDeps,
  type VisibilityTarget,
} from './rawUploadStatusPoller'

interface FakeVisibility extends VisibilityTarget {
  setHidden(next: boolean): void
  listenerCount(): number
}

function createFakeVisibility(initialHidden = false): FakeVisibility {
  let hidden = initialHidden
  const listeners = new Set<() => void>()
  return {
    get hidden() {
      return hidden
    },
    addEventListener(_type, listener) {
      listeners.add(listener)
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener)
    },
    setHidden(next: boolean) {
      hidden = next
      for (const listener of [...listeners]) listener()
    },
    listenerCount() {
      return listeners.size
    },
  }
}

function jsonResponse(docs: Array<{ id: string | number; status: string }>, ok = true): Response {
  return {
    ok,
    json: async () => ({ docs }),
  } as unknown as Response
}

describe('rawUploadStatusPoller', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('batches 10 active rows into 1 timer and 1 projected request per 5-second tick', async () => {
    const setIntervalSpy = vi.fn((cb: () => void, ms: number) => globalThis.setInterval(cb, ms))
    const clearIntervalSpy = vi.fn((id: ReturnType<typeof setInterval>) =>
      globalThis.clearInterval(id),
    )
    const visibility = createFakeVisibility(false)
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse(Array.from({ length: 10 }, (_, i) => ({ id: i + 1, status: 'processing' }))),
    )

    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      setIntervalFn: setIntervalSpy,
      clearIntervalFn: clearIntervalSpy,
      visibility,
    })

    const received = new Map<number, string>()
    const unsubs = Array.from({ length: 10 }, (_, i) => {
      const id = i + 1
      return poller.subscribe(id, (status) => {
        received.set(id, status)
      })
    })

    // Regression guard: only 1 shared interval timer may exist for K > 1 active rows.
    expect(setIntervalSpy).toHaveBeenCalledTimes(1)
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), POLL_INTERVAL_MS)

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]!
    expect(init).toEqual({ credentials: 'include' })
    expect(typeof url).toBe('string')
    const parsed = new URL(url as string, 'http://localhost')
    expect(parsed.pathname).toBe('/api/raw-uploads')
    expect(parsed.searchParams.get('where[id][in]')).toBe('1,2,3,4,5,6,7,8,9,10')
    expect(parsed.searchParams.get('select[status]')).toBe('true')
    expect(parsed.searchParams.get('depth')).toBe('0')
    expect(parsed.searchParams.get('pagination')).toBe('false')
    // Exclude unused fields such as report or full upload metadata.
    expect(String(url)).toContain('select[status]=true')
    expect(String(url)).not.toContain('select[report]')
    expect(received.size).toBe(10)

    for (const unsub of unsubs) unsub()
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1)
    expect(visibility.listenerCount()).toBe(0)
  })

  it('deduplicates multiple subscribers for the same row ID and notifies all of them', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse([{ id: 42, status: 'processing' }]),
    )
    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      visibility: createFakeVisibility(false),
    })

    const a = vi.fn()
    const b = vi.fn()
    const unsubA = poller.subscribe(42, a)
    const unsubB = poller.subscribe('42', b)

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const parsed = new URL(fetchSpy.mock.calls[0]![0] as string, 'http://localhost')
    expect(parsed.searchParams.get('where[id][in]')).toBe('42')
    expect(a).toHaveBeenCalledWith('processing')
    expect(b).toHaveBeenCalledWith('processing')

    unsubA()
    unsubB()
  })

  it('chunks more than 50 subscribed IDs into ceil(K / 50) requests', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => jsonResponse([]))
    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      visibility: createFakeVisibility(false),
    })

    const count = MAX_BATCH_SIZE * 2 + 20 // 120 active rows -> 3 chunks (50, 50, 20)
    const unsubs = Array.from({ length: count }, (_, i) => poller.subscribe(i + 1, () => {}))

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)

    expect(fetchSpy).toHaveBeenCalledTimes(Math.ceil(count / MAX_BATCH_SIZE))
    const chunkSizes = fetchSpy.mock.calls.map(([url]) => {
      const parsed = new URL(url as string, 'http://localhost')
      return parsed.searchParams.get('where[id][in]')!.split(',').length
    })
    expect(chunkSizes).toEqual([50, 50, 20])

    for (const unsub of unsubs) unsub()
  })

  it('unsubscribes rows on terminal status and clears the timer once all rows finish', async () => {
    const clearIntervalSpy = vi.fn((id: ReturnType<typeof setInterval>) =>
      globalThis.clearInterval(id),
    )
    let tick = 0
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      tick += 1
      if (tick === 1) {
        return jsonResponse([
          { id: 1, status: 'ready' },
          { id: 2, status: 'failed' },
          { id: 3, status: 'processing' },
        ])
      }
      return jsonResponse([{ id: 3, status: 'ready' }])
    })

    const visibility = createFakeVisibility(false)
    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      clearIntervalFn: clearIntervalSpy,
      visibility,
    })

    const updates: Record<number, string[]> = { 1: [], 2: [], 3: [] }
    const unsub1 = poller.subscribe(1, (s) => updates[1]!.push(s))
    const unsub2 = poller.subscribe(2, (s) => updates[2]!.push(s))
    const unsub3 = poller.subscribe(3, (s) => updates[3]!.push(s))

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(updates).toEqual({ 1: ['ready'], 2: ['failed'], 3: ['processing'] })

    // Second tick must omit rows 1 and 2 (terminal) and only query row 3.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    const secondUrl = new URL(fetchSpy.mock.calls[1]![0] as string, 'http://localhost')
    expect(secondUrl.searchParams.get('where[id][in]')).toBe('3')
    expect(updates[3]).toEqual(['processing', 'ready'])

    // All rows are now terminal: timer and visibility listener must be cleared, 0 further fetches.
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1)
    expect(visibility.listenerCount()).toBe(0)

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    // Calling React cleanup functions afterward is safe and idempotent.
    unsub1()
    unsub2()
    unsub3()
  })

  it('prevents overlapping in-flight requests when a response stalls past 5000 ms', async () => {
    let resolveFirst!: (res: Response) => void
    let callCount = 0
    const fetchSpy = vi.fn<typeof fetch>(() => {
      callCount += 1
      if (callCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve
        })
      }
      return Promise.resolve(jsonResponse([{ id: 7, status: 'processing' }]))
    })

    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      visibility: createFakeVisibility(false),
    })

    const unsub = poller.subscribe(7, () => {})

    // Tick 1 at 5000 ms starts request #1 (stalls for 6000 ms).
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Tick 2 at 10000 ms (5000 ms into the stall) must NOT overlap.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Resolve request #1 at 11000 ms (6000 ms duration).
    await vi.advanceTimersByTimeAsync(1000)
    resolveFirst(jsonResponse([{ id: 7, status: 'processing' }]))
    await Promise.resolve()
    await Promise.resolve()

    // Next 5000 ms tick fires request #2 cleanly.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    unsub()
  })

  it('pauses polling while document.hidden is true and runs one guarded refresh on resume', async () => {
    const visibility = createFakeVisibility(false)
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse([{ id: 10, status: 'processing' }]),
    )

    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      visibility,
    })

    const unsub = poller.subscribe(10, () => {})

    // Hide the tab before any tick fires.
    visibility.setHidden(true)
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 4)
    expect(fetchSpy).toHaveBeenCalledTimes(0)

    // Return to foreground: triggers 1 immediate guarded batch refresh.
    visibility.setHidden(false)
    await Promise.resolve()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // And resumes regular 5-second ticks.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    unsub()
  })

  it('does not start polling when subscribed while tab is already hidden', async () => {
    const visibility = createFakeVisibility(true)
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse([{ id: 11, status: 'processing' }]),
    )
    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      visibility,
    })

    const unsub = poller.subscribe(11, () => {})
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    expect(fetchSpy).toHaveBeenCalledTimes(0)

    visibility.setHidden(false)
    await Promise.resolve()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    unsub()
  })

  it('silently retries on network failures, non-OK responses, and malformed JSON', async () => {
    let attempt = 0
    const fetchSpy = vi.fn<typeof fetch>(async () => {
      attempt += 1
      if (attempt === 1) throw new Error('network down')
      if (attempt === 2) return jsonResponse([], false)
      if (attempt === 3) {
        return { ok: true, json: async () => ({ docs: [{ id: null, status: 123 }] }) } as Response
      }
      return jsonResponse([{ id: 9, status: 'ready' }])
    })

    const poller = createRawUploadStatusPoller({
      fetchFn: fetchSpy,
      visibility: createFakeVisibility(false),
    })

    const seen: string[] = []
    const unsub = poller.subscribe(9, (s) => seen.push(s))

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // attempt 1: throws
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // attempt 2: !res.ok
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // attempt 3: invalid doc
    expect(seen).toEqual([])

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // attempt 4: ready
    expect(seen).toEqual(['ready'])
    expect(fetchSpy).toHaveBeenCalledTimes(4)

    unsub()
  })

  it('measures baseline vs post-fix polling counts for K = 10 active rows', async () => {
    const activeRows = 10

    // Baseline model (pre-fix per-row unguarded setInterval):
    // K active rows issue K requests per 5s tick while visible, K while hidden,
    // and K overlapping requests during a 6s stalled response.
    const baseline = {
      requestsPerTickVisible: activeRows,
      requestsPerTickHidden: activeRows,
      overlappingRequestsDuring6sStall: activeRows,
    }

    const visibility = createFakeVisibility(false)
    let resolveStall!: (res: Response) => void
    let inFlightCount = 0
    let maxConcurrent = 0
    let stallNext = false

    const fetchSpy = vi.fn<typeof fetch>(() => {
      inFlightCount += 1
      maxConcurrent = Math.max(maxConcurrent, inFlightCount)
      if (stallNext) {
        return new Promise<Response>((resolve) => {
          resolveStall = (res) => {
            inFlightCount -= 1
            resolve(res)
          }
        })
      }
      inFlightCount -= 1
      return Promise.resolve(
        jsonResponse(
          Array.from({ length: activeRows }, (_, i) => ({ id: i + 1, status: 'processing' })),
        ),
      )
    })

    const deps: RawUploadStatusPollerDeps = { fetchFn: fetchSpy, visibility }
    const poller = createRawUploadStatusPoller(deps)
    const unsubs = Array.from({ length: activeRows }, (_, i) => poller.subscribe(i + 1, () => {}))

    // 1) Visible tick
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    const postFixVisible = fetchSpy.mock.calls.length

    // 2) Hidden tick
    fetchSpy.mockClear()
    visibility.setHidden(true)
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    const postFixHidden = fetchSpy.mock.calls.length

    // 3) 6-second stalled response while visible
    visibility.setHidden(false)
    await Promise.resolve()
    fetchSpy.mockClear()
    maxConcurrent = 0
    stallNext = true

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // starts stalled poll
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) // 5s into 6s stall — must not overlap
    await vi.advanceTimersByTimeAsync(1000) // 6s total
    const overlappingDuring6sStall = maxConcurrent - 1
    resolveStall(jsonResponse([]))
    await Promise.resolve()

    expect(baseline).toEqual({
      requestsPerTickVisible: 10,
      requestsPerTickHidden: 10,
      overlappingRequestsDuring6sStall: 10,
    })
    expect({
      requestsPerTickVisible: postFixVisible,
      requestsPerTickHidden: postFixHidden,
      overlappingRequestsDuring6sStall: overlappingDuring6sStall,
    }).toEqual({
      requestsPerTickVisible: 1,
      requestsPerTickHidden: 0,
      overlappingRequestsDuring6sStall: 0,
    })

    for (const unsub of unsubs) unsub()
  })

  it('builds encoded batch URLs and classifies active statuses accurately', () => {
    expect(buildStatusBatchUrl(['1', 'a b'])).toBe(
      '/api/raw-uploads?where[id][in]=1,a%20b&select[status]=true&depth=0&pagination=false',
    )
    expect(isActiveRawUploadStatus('queued')).toBe(true)
    expect(isActiveRawUploadStatus('processing')).toBe(true)
    expect(isActiveRawUploadStatus('ready')).toBe(false)
    expect(isActiveRawUploadStatus('failed')).toBe(false)
    expect(isActiveRawUploadStatus(undefined)).toBe(false)
  })
})

describe('RawUploadStatusCell rendering', () => {
  const renderCell = (cellData: unknown) =>
    renderToStaticMarkup(
      createElement(RawUploadStatusCell, {
        cellData,
        rowData: { id: 1 },
      } as unknown as DefaultCellComponentProps),
    )

  it('preserves aria-live="polite", LABELS lookup, and hourglass indicator for active statuses', () => {
    expect(renderCell('queued')).toBe(`<span aria-live="polite">${LABELS.queued} ⏳</span>`)
    expect(renderCell('processing')).toBe(`<span aria-live="polite">${LABELS.processing} ⏳</span>`)
    expect(renderCell('ready')).toBe(`<span aria-live="polite">${LABELS.ready}</span>`)
    expect(renderCell('failed')).toBe(`<span aria-live="polite">${LABELS.failed}</span>`)
    expect(renderCell('custom')).toBe('<span aria-live="polite">custom</span>')
  })
})
