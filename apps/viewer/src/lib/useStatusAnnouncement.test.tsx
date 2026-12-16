import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StatusLiveRegion } from '../components/StatusLiveRegion'
import { type StatusAnnouncement, useStatusAnnouncement } from './useStatusAnnouncement'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
let rafCallbacks: Map<number, FrameRequestCallback>
let nextRafId: number
let cancelRafSpy: ReturnType<typeof vi.fn>
let api: StatusAnnouncement

function flushRafFrames() {
  const entries = [...rafCallbacks.entries()]
  rafCallbacks.clear()
  for (const [, cb] of entries) cb(16)
}

function Harness() {
  const hook = useStatusAnnouncement()
  api = hook
  return <StatusLiveRegion message={hook.message} data-test-live="" />
}

beforeEach(() => {
  rafCallbacks = new Map()
  nextRafId = 1
  cancelRafSpy = vi.fn((id: number) => {
    rafCallbacks.delete(id)
  })
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++
      rafCallbacks.set(id, cb)
      return id
    }),
  )
  vi.stubGlobal('cancelAnimationFrame', cancelRafSpy)

  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => {
    root.render(<Harness />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useStatusAnnouncement and StatusLiveRegion', () => {
  it('mounts an empty visually-hidden status region without hidden attribute', () => {
    const live = host.querySelector<HTMLElement>('p.visually-hidden[role="status"][data-test-live]')
    expect(live).not.toBeNull()
    expect(live?.hasAttribute('hidden')).toBe(false)
    expect(live?.textContent).toBe('')
  })

  it('clears synchronously and populates on the next animation frame so repeated actions re-announce', () => {
    const live = host.querySelector<HTMLElement>('[data-test-live]')
    expect(live).not.toBeNull()

    act(() => {
      api.announce('Rotated left.')
    })
    expect(live?.textContent).toBe('')

    act(() => {
      flushRafFrames()
    })
    expect(live?.textContent).toBe('Rotated left.')

    // Repeating the same announcement clears synchronously first, then writes again on next frame.
    act(() => {
      api.announce('Rotated left.')
    })
    expect(live?.textContent).toBe('')

    act(() => {
      flushRafFrames()
    })
    expect(live?.textContent).toBe('Rotated left.')
  })

  it('cancels superseded frames when announce is called rapidly', () => {
    const live = host.querySelector<HTMLElement>('[data-test-live]')
    cancelRafSpy.mockClear()

    act(() => {
      api.announce('Zoomed in.')
      api.announce('Zoom reset.')
    })
    expect(cancelRafSpy).toHaveBeenCalledTimes(1)

    act(() => {
      flushRafFrames()
    })
    expect(live?.textContent).toBe('Zoom reset.')
  })

  it('cancels pending frames and clears text when clear() is called', () => {
    const live = host.querySelector<HTMLElement>('[data-test-live]')
    act(() => {
      api.announce('Panned up.')
      flushRafFrames()
    })
    expect(live?.textContent).toBe('Panned up.')

    cancelRafSpy.mockClear()
    act(() => {
      api.announce('Panned down.')
    })
    expect(rafCallbacks.size).toBe(1)

    act(() => {
      api.clear()
      flushRafFrames()
    })
    expect(cancelRafSpy).toHaveBeenCalledTimes(1)
    expect(live?.textContent).toBe('')
  })

  it('cancels any pending animation frame on unmount', () => {
    cancelRafSpy.mockClear()
    act(() => {
      api.announce('Rotated right.')
    })
    expect(rafCallbacks.size).toBe(1)

    act(() => {
      root.unmount()
    })
    expect(cancelRafSpy).toHaveBeenCalledTimes(1)
    // Recreate root so afterEach unmount is a clean no-op.
    root = createRoot(host)
  })
})
