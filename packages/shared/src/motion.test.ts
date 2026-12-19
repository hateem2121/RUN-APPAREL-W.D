import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as motion from './motion'
import { isMotionReduced, subscribeMotion } from './motion'

class FakeMediaQueryList {
  matches: boolean
  readonly media: string
  private readonly listeners = new Set<() => void>()

  constructor(media: string, matches = false) {
    this.media = media
    this.matches = matches
  }

  addEventListener(_type: string, listener: () => void) {
    this.listeners.add(listener)
  }

  removeEventListener(_type: string, listener: () => void) {
    this.listeners.delete(listener)
  }

  setMatches(next: boolean) {
    this.matches = next
    for (const listener of this.listeners) listener()
  }
}

/**
 * Reduced motion follows the system setting ONLY since 18 Dec 2026 (owner; D60). The bar's "Pause
 * motion" switch (#728, 12 Dec) wrote `run-motion` and set `data-motion` on <html>; the owner had
 * the switch removed, so a stored or stale choice must count for nothing — a visitor who paused
 * could otherwise never resume.
 */
describe('shared motion preference: the system setting only', () => {
  let media: FakeMediaQueryList
  let attrs: Map<string, string>
  let storage: Map<string, string>

  beforeEach(() => {
    media = new FakeMediaQueryList('(prefers-reduced-motion: reduce)', false)
    attrs = new Map()
    storage = new Map()
    vi.stubGlobal('document', {
      documentElement: {
        getAttribute: (name: string) => attrs.get(name) ?? null,
        setAttribute: (name: string, value: string) => void attrs.set(name, value),
        removeAttribute: (name: string) => void attrs.delete(name),
      },
    })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    })
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => media),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers only the two readers: no toggle, no storage key, no attribute', () => {
    expect(Object.keys(motion).sort()).toEqual(['isMotionReduced', 'subscribeMotion'])
  })

  it('follows the system setting', () => {
    expect(isMotionReduced()).toBe(false)
    media.setMatches(true)
    expect(isMotionReduced()).toBe(true)
    media.setMatches(false)
    expect(isMotionReduced()).toBe(false)
  })

  it('ignores an old stored choice and a stale attribute, both ways, and writes nothing', () => {
    storage.set('run-motion', 'reduced')
    attrs.set('data-motion', 'reduced')
    expect(isMotionReduced(), 'an old "Pause motion" still holds the page still').toBe(false)
    media.setMatches(true)
    storage.set('run-motion', 'full')
    attrs.set('data-motion', 'full')
    expect(isMotionReduced(), 'an old "Resume motion" overrides the system').toBe(true)
    expect([...storage.keys()]).toEqual(['run-motion'])
    expect(storage.get('run-motion')).toBe('full')
  })

  it('tells subscribers when the system setting changes, until unsubscribed', () => {
    const heard: boolean[] = []
    const stop = subscribeMotion((reduced) => heard.push(reduced))
    media.setMatches(true)
    media.setMatches(false)
    stop()
    media.setMatches(true)
    expect(heard).toEqual([true, false])
  })

  it('is safe without a window (server rendering)', () => {
    vi.stubGlobal('window', undefined)
    expect(isMotionReduced()).toBe(false)
    expect(() => subscribeMotion(() => {})()).not.toThrow()
  })
})
