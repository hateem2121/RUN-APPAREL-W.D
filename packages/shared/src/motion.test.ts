import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isMotionReduced,
  MOTION_ATTRIBUTE,
  MOTION_CHANGE_EVENT,
  MOTION_FULL_VALUE,
  MOTION_REDUCED_VALUE,
  MOTION_STORAGE_KEY,
  setMotionReduced,
  storedMotion,
  subscribeMotion,
  toggleMotion,
} from './motion'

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

describe('shared motion preference contract', () => {
  let media: FakeMediaQueryList
  let attrs: Map<string, string>
  let storage: Map<string, string>
  let windowListeners: Map<string, Set<() => void>>

  beforeEach(() => {
    media = new FakeMediaQueryList('(prefers-reduced-motion: reduce)', false)
    attrs = new Map()
    storage = new Map()
    windowListeners = new Map()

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
      addEventListener: (type: string, listener: () => void) => {
        const set = windowListeners.get(type) ?? new Set()
        set.add(listener)
        windowListeners.set(type, set)
      },
      removeEventListener: (type: string, listener: () => void) => {
        windowListeners.get(type)?.delete(listener)
      },
      dispatchEvent: (event: { type: string }) => {
        for (const listener of windowListeners.get(event.type) ?? []) listener()
        return true
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses a plain-word storage key safe for inline boot scripts', () => {
    expect(MOTION_STORAGE_KEY).toBe('run-motion')
    expect(MOTION_STORAGE_KEY).toMatch(/^[a-z-]+$/)
  })

  it('defaults to false and writes nothing on reads', () => {
    expect(storedMotion()).toBeNull()
    expect(isMotionReduced()).toBe(false)
    expect(storage.size).toBe(0)
  })

  it('combines OS prefers-reduced-motion with data-motion="reduced"', () => {
    media.setMatches(true)
    expect(isMotionReduced()).toBe(true)
    media.setMatches(false)
    expect(isMotionReduced()).toBe(false)

    attrs.set(MOTION_ATTRIBUTE, MOTION_REDUCED_VALUE)
    expect(isMotionReduced()).toBe(true)
  })

  it('toggles data-motion, persists only when reduced, and notifies subscribers', () => {
    const seen: boolean[] = []
    const unsubscribe = subscribeMotion((reduced) => seen.push(reduced))

    expect(toggleMotion()).toBe(true)
    expect(attrs.get(MOTION_ATTRIBUTE)).toBe(MOTION_REDUCED_VALUE)
    expect(storage.get(MOTION_STORAGE_KEY)).toBe(MOTION_REDUCED_VALUE)
    expect(storedMotion()).toBe(MOTION_REDUCED_VALUE)
    expect(seen).toEqual([true])

    expect(toggleMotion()).toBe(false)
    expect(attrs.has(MOTION_ATTRIBUTE)).toBe(false)
    expect(storage.has(MOTION_STORAGE_KEY)).toBe(false)
    expect(storedMotion()).toBeNull()
    expect(seen).toEqual([true, false])

    media.setMatches(true)
    expect(seen).toEqual([true, false, true])

    unsubscribe()
    setMotionReduced(true)
    media.setMatches(false)
    expect(seen).toEqual([true, false, true])
    expect(windowListeners.get(MOTION_CHANGE_EVENT)?.size ?? 0).toBe(0)
  })

  it('survives unavailable localStorage while still updating the attribute and subscribers', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('SecurityError')
      },
      removeItem: () => {
        throw new Error('SecurityError')
      },
    })
    const seen: boolean[] = []
    const stop = subscribeMotion((reduced) => seen.push(reduced))
    expect(storedMotion()).toBeNull()
    expect(setMotionReduced(true)).toBe(true)
    expect(attrs.get(MOTION_ATTRIBUTE)).toBe(MOTION_REDUCED_VALUE)
    expect(seen).toEqual([true])

    media.setMatches(true)
    expect(setMotionReduced(false)).toBe(false)
    expect(attrs.get(MOTION_ATTRIBUTE)).toBe(MOTION_FULL_VALUE)
    expect(isMotionReduced()).toBe(false)
    expect(seen).toEqual([true, true, false])
    stop()
  })

  it('overrides OS prefers-reduced-motion with data-motion="full" when resuming and toggles back', () => {
    media.setMatches(true)
    const seen: boolean[] = []
    const stop = subscribeMotion((reduced) => seen.push(reduced))

    expect(isMotionReduced()).toBe(true)
    expect(storage.size).toBe(0)

    expect(toggleMotion()).toBe(false)
    expect(isMotionReduced()).toBe(false)
    expect(attrs.get(MOTION_ATTRIBUTE)).toBe(MOTION_FULL_VALUE)
    expect(storage.get(MOTION_STORAGE_KEY)).toBe(MOTION_FULL_VALUE)
    expect(storedMotion()).toBe(MOTION_FULL_VALUE)
    expect(seen).toEqual([false])

    expect(toggleMotion()).toBe(true)
    expect(isMotionReduced()).toBe(true)
    expect(attrs.get(MOTION_ATTRIBUTE)).toBe(MOTION_REDUCED_VALUE)
    expect(storage.get(MOTION_STORAGE_KEY)).toBe(MOTION_REDUCED_VALUE)
    expect(storedMotion()).toBe(MOTION_REDUCED_VALUE)
    expect(seen).toEqual([false, true])

    expect(setMotionReduced(false)).toBe(false)
    expect(attrs.get(MOTION_ATTRIBUTE)).toBe(MOTION_FULL_VALUE)
    expect(storage.get(MOTION_STORAGE_KEY)).toBe(MOTION_FULL_VALUE)
    expect(seen).toEqual([false, true, false])
    stop()
  })
})
