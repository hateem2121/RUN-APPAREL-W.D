import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTO_RETRY_BASE_MS,
  AUTO_RETRY_JITTER_MS,
  MAX_AUTO_RETRIES,
  RecoverablePicture,
} from './RecoverablePicture'

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  vi.useRealTimers()
})

const asset = (url: string) => ({
  url,
  mimeType: 'image/webp',
  alt: 'Jersey in blue',
  width: 100,
  height: 100,
})

describe('RecoverablePicture', () => {
  it('recovers automatically from a single transient failure without showing TRY PICTURE AGAIN', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    act(() =>
      root.render(
        <RecoverablePicture
          pictures={[asset('/screen.webp')]}
          description="Jersey"
          className="stage__picture"
        />,
      ),
    )

    expect(host.querySelector('img')?.getAttribute('src')).toBe('/screen.webp')
    // Transient failure on attempt 0 triggers silent backoff retry; manual button is NOT shown.
    act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
    expect(host.querySelector('button')).toBeNull()
    expect(host.querySelector('[role="status"]')).toBeNull()

    // After backoff window elapses, image remounts silently and succeeds.
    act(() => {
      vi.advanceTimersByTime(AUTO_RETRY_BASE_MS + AUTO_RETRY_JITTER_MS)
    })
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/screen.webp')
    expect(host.querySelector('button')).toBeNull()

    act(() => host.querySelector('img')?.dispatchEvent(new Event('load')))
    expect(host.querySelector('button')).toBeNull()
    expect(host.querySelector('img')?.hasAttribute('hidden')).toBe(false)

    act(() => root.unmount())
    host.remove()
  })

  it('tries one distinct small alternative and up to 2 silent retries before surfacing TRY PICTURE AGAIN', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    act(() =>
      root.render(
        <RecoverablePicture
          pictures={[asset('/screen.webp'), asset('/poster.webp')]}
          description="Jersey"
          className="stage__picture"
        />,
      ),
    )

    // Initial round + MAX_AUTO_RETRIES (2) silent rounds all fail.
    for (let round = 0; round <= MAX_AUTO_RETRIES; round++) {
      expect(host.querySelector('img')?.getAttribute('src')).toBe('/screen.webp')
      act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
      expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp')
      act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
      if (round < MAX_AUTO_RETRIES) {
        expect(host.querySelector('button')).toBeNull()
        act(() => {
          vi.advanceTimersByTime(AUTO_RETRY_BASE_MS * 2 ** round + AUTO_RETRY_JITTER_MS)
        })
      }
    }

    // Persistent failure after bounded silent retries surfaces manual TRY PICTURE AGAIN.
    expect(host.querySelector('img')).toBeNull()
    expect(host.querySelector('[role="status"]')?.textContent).toContain('could not load')
    const retryBtnBefore = host.querySelector('button') as HTMLButtonElement | null
    expect(retryBtnBefore?.disabled).toBe(false)
    expect(retryBtnBefore?.textContent).toBe('TRY PICTURE AGAIN')

    act(() => retryBtnBefore?.click())
    const retryBtn = host.querySelector('button') as HTMLButtonElement | null
    expect(retryBtn?.disabled).toBe(true)
    expect(retryBtn?.textContent).toBe('TRYING PICTURE…')
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/screen.webp')
    expect(host.querySelector('img')?.hasAttribute('hidden')).toBe(true)

    // Candidate 1 fails: button stays disabled while trying candidate 2.
    act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp')
    expect((host.querySelector('button') as HTMLButtonElement | null)?.disabled).toBe(true)

    // Candidate 2 loads: recovery overlay clears and loaded image is visible.
    act(() => host.querySelector('img')?.dispatchEvent(new Event('load')))
    expect(host.querySelector('button')).toBeNull()
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp')
    expect(host.querySelector('img')?.hasAttribute('hidden')).toBe(false)

    act(() => root.unmount())
    host.remove()
  })

  it('re-enables TRY PICTURE AGAIN when all manually retried candidates fail again', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    act(() =>
      root.render(
        <RecoverablePicture
          pictures={[asset('/screen.webp'), asset('/poster.webp')]}
          description="Jersey"
          className="stage__picture"
        />,
      ),
    )

    for (let round = 0; round <= MAX_AUTO_RETRIES; round++) {
      act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
      act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
      if (round < MAX_AUTO_RETRIES) {
        act(() => {
          vi.advanceTimersByTime(AUTO_RETRY_BASE_MS * 2 ** round + AUTO_RETRY_JITTER_MS)
        })
      }
    }

    const retryBtn = host.querySelector('button') as HTMLButtonElement
    expect(retryBtn.disabled).toBe(false)
    expect(retryBtn.textContent).toBe('TRY PICTURE AGAIN')

    act(() => retryBtn.click())
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true)
    expect(host.querySelector('button')?.textContent).toBe('TRYING PICTURE…')

    act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true)

    act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
    const resetBtn = host.querySelector('button') as HTMLButtonElement
    expect(resetBtn.disabled).toBe(false)
    expect(resetBtn.textContent).toBe('TRY PICTURE AGAIN')
    expect(host.querySelector('img')).toBeNull()

    act(() => root.unmount())
    host.remove()
  })

  describe('duplicate picture sources', () => {
    it('deduplicates identical URLs within each attempt round', () => {
      vi.useFakeTimers()
      const host = document.createElement('div')
      const root = createRoot(host)
      const same = { url: '/same.webp', mimeType: 'image/webp', alt: '', width: 10, height: 10 }
      act(() =>
        root.render(
          <RecoverablePicture
            pictures={[same, same]}
            description="Jersey"
            className="stage__picture"
          />,
        ),
      )
      // Fails once -> waits in backoff rather than immediately repeating duplicate URL synchronously.
      act(() => host.querySelector('img')?.dispatchEvent(new Event('error')))
      expect(host.querySelector('img')).toBeNull()
      act(() => root.unmount())
    })
  })
})
