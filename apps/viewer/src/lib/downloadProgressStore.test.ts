import { describe, expect, it, vi } from 'vitest'
import { createDownloadProgressStore } from './downloadProgressStore'

describe('createDownloadProgressStore', () => {
  it('starts at zero bytes, null rate, and attempt 1', () => {
    const store = createDownloadProgressStore()
    expect(store.getSnapshot()).toEqual({
      bytesLoaded: 0,
      bytesTotal: 0,
      rate: null,
      downloadAttempt: 1,
    })
  })

  it('notifies subscribers on changes and skips notification when values are unchanged', () => {
    const store = createDownloadProgressStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    const initial = store.getSnapshot()
    store.update({ bytesLoaded: 0, bytesTotal: 0 })
    expect(listener).not.toHaveBeenCalled()
    expect(store.getSnapshot()).toBe(initial)

    store.update({ bytesLoaded: 1024, bytesTotal: 4096, rate: 512 })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot()).toEqual({
      bytesLoaded: 1024,
      bytesTotal: 4096,
      rate: 512,
      downloadAttempt: 1,
    })

    // Partial update preserves untouched fields and allows explicitly clearing rate to null.
    store.update({ downloadAttempt: 2, bytesLoaded: 0, bytesTotal: 0, rate: null })
    expect(listener).toHaveBeenCalledTimes(2)
    expect(store.getSnapshot()).toEqual({
      bytesLoaded: 0,
      bytesTotal: 0,
      rate: null,
      downloadAttempt: 2,
    })

    store.reset()
    expect(listener).toHaveBeenCalledTimes(3)
    expect(store.getSnapshot()).toEqual({
      bytesLoaded: 0,
      bytesTotal: 0,
      rate: null,
      downloadAttempt: 1,
    })

    // Redundant reset is a no-op.
    store.reset()
    expect(listener).toHaveBeenCalledTimes(3)

    unsubscribe()
    store.update({ bytesLoaded: 2048 })
    expect(listener).toHaveBeenCalledTimes(3)
  })
})
