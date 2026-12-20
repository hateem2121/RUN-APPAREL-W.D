/**
 * Shared client-side polling coordinator for active `raw-uploads` status cells.
 *
 * Replaces per-row 5-second `setInterval` timers in RawUploadStatusCell.tsx with
 * a single visibility-aware timer per browser tab that batches all active row IDs
 * into one projected Payload REST request (`select[status]=true`, `depth=0`,
 * `pagination=false`), chunked at 50 IDs per request, with an in-flight guard so
 * slow Worker/D1 responses never overlap.
 *
 * Kept free of `'use client'` and React/Payload imports with injectable timer,
 * fetch, and visibility dependencies so Node-environment Vitest tests can drive
 * every edge case deterministically.
 */

export const POLL_INTERVAL_MS = 5000
export const MAX_BATCH_SIZE = 50

export type RawUploadId = string | number
export type StatusListener = (status: string) => void

export interface VisibilityTarget {
  readonly hidden: boolean
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

export interface RawUploadStatusPollerDeps {
  fetchFn?: typeof fetch
  setIntervalFn?: (cb: () => void, ms: number) => ReturnType<typeof setInterval>
  clearIntervalFn?: (id: ReturnType<typeof setInterval>) => void
  visibility?: VisibilityTarget | null
  intervalMs?: number
  maxBatchSize?: number
}

export interface RawUploadStatusPoller {
  subscribe(id: RawUploadId, listener: StatusListener): () => void
  poll(): Promise<void>
}

export function isActiveRawUploadStatus(status: unknown): boolean {
  return status === 'queued' || status === 'processing'
}

export function buildStatusBatchUrl(ids: readonly string[]): string {
  const encodedIds = ids.map((id) => encodeURIComponent(id)).join(',')
  return `/api/raw-uploads?where[id][in]=${encodedIds}&select[status]=true&depth=0&pagination=false`
}

interface RawUploadBatchResponse {
  docs?: Array<{
    id?: unknown
    status?: unknown
  }>
}

function defaultVisibility(): VisibilityTarget | null {
  return typeof document !== 'undefined' ? document : null
}

export function createRawUploadStatusPoller(
  deps: RawUploadStatusPollerDeps = {},
): RawUploadStatusPoller {
  const fetchFn = deps.fetchFn ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args))
  const setIntervalFn =
    deps.setIntervalFn ?? ((cb: () => void, ms: number) => globalThis.setInterval(cb, ms))
  const clearIntervalFn =
    deps.clearIntervalFn ?? ((id: ReturnType<typeof setInterval>) => globalThis.clearInterval(id))
  const visibility = deps.visibility === undefined ? defaultVisibility() : deps.visibility
  const intervalMs = deps.intervalMs ?? POLL_INTERVAL_MS
  const maxBatchSize = deps.maxBatchSize ?? MAX_BATCH_SIZE

  const subscribers = new Map<string, Set<StatusListener>>()
  let timer: ReturnType<typeof setInterval> | null = null
  let inFlight = false
  let visibilityAttached = false

  const isHidden = (): boolean => visibility?.hidden === true

  const stopTimer = (): void => {
    if (timer !== null) {
      clearIntervalFn(timer)
      timer = null
    }
  }

  const startTimer = (): void => {
    if (timer !== null || subscribers.size === 0 || isHidden()) return
    timer = setIntervalFn(() => {
      void poll()
    }, intervalMs)
  }

  const detachVisibility = (): void => {
    if (!visibilityAttached || !visibility) return
    visibility.removeEventListener('visibilitychange', onVisibilityChange)
    visibilityAttached = false
  }

  const attachVisibility = (): void => {
    if (visibilityAttached || !visibility) return
    visibility.addEventListener('visibilitychange', onVisibilityChange)
    visibilityAttached = true
  }

  const cleanupIfIdle = (): void => {
    if (subscribers.size > 0) return
    stopTimer()
    detachVisibility()
  }

  const onVisibilityChange = (): void => {
    if (!visibility) return
    if (visibility.hidden) {
      stopTimer()
      return
    }
    if (subscribers.size > 0) {
      startTimer()
      void poll()
    }
  }

  const removeListener = (key: string, listener: StatusListener): void => {
    const listeners = subscribers.get(key)
    if (!listeners) return
    listeners.delete(listener)
    if (listeners.size === 0) {
      subscribers.delete(key)
    }
    cleanupIfIdle()
  }

  const poll = async (): Promise<void> => {
    if (inFlight || isHidden()) return
    const ids = [...subscribers.keys()]
    if (ids.length === 0) {
      cleanupIfIdle()
      return
    }

    inFlight = true
    try {
      for (let offset = 0; offset < ids.length; offset += maxBatchSize) {
        if (isHidden() || subscribers.size === 0) break
        const chunk = ids.slice(offset, offset + maxBatchSize)
        const res = await fetchFn(buildStatusBatchUrl(chunk), { credentials: 'include' })
        if (!res.ok) continue
        const body = (await res.json()) as RawUploadBatchResponse | null
        if (!body || !Array.isArray(body.docs)) continue
        for (const doc of body.docs) {
          if (
            doc == null ||
            (typeof doc.id !== 'string' && typeof doc.id !== 'number') ||
            typeof doc.status !== 'string'
          ) {
            continue
          }
          const key = String(doc.id)
          const listeners = subscribers.get(key)
          if (!listeners) continue
          const nextStatus = doc.status
          const snapshot = [...listeners]
          for (const listener of snapshot) {
            listener(nextStatus)
            if (!isActiveRawUploadStatus(nextStatus)) {
              removeListener(key, listener)
            }
          }
        }
      }
    } catch {
      // A dropped poll is not worth reporting — the next one is 5s away.
    } finally {
      inFlight = false
    }
  }

  const subscribe = (id: RawUploadId, listener: StatusListener): (() => void) => {
    const key = String(id)
    let listeners = subscribers.get(key)
    if (!listeners) {
      listeners = new Set()
      subscribers.set(key, listeners)
    }
    listeners.add(listener)
    attachVisibility()
    startTimer()

    let active = true
    return () => {
      if (!active) return
      active = false
      removeListener(key, listener)
    }
  }

  return { subscribe, poll }
}

let sharedPoller: RawUploadStatusPoller | null = null

export function subscribeRawUploadStatus(id: RawUploadId, listener: StatusListener): () => void {
  sharedPoller ??= createRawUploadStatusPoller()
  return sharedPoller.subscribe(id, listener)
}
