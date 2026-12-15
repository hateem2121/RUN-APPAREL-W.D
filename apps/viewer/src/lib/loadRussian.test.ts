import { afterEach, describe, expect, it, vi } from 'vitest'
import { diagnostic } from './diagnostic'
import { RELOAD_GUARD_MS, resetStaleChunkReload } from './staleChunkReload'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  }
}

describe('loadRussian stale-chunk recovery and diagnostics', () => {
  afterEach(() => {
    vi.resetModules()
    vi.restoreAllMocks()
    resetStaleChunkReload()
  })

  it('registers RU_PACK on success without triggering a reload', async () => {
    const registerRussian = vi.fn()
    const fakePack = { words: { title: 'ok' } }
    vi.doMock('./locale', () => ({ registerRussian }))
    vi.doMock('./ru', () => ({ RU_PACK: fakePack }))

    const { loadRussian } = await import('./loadRussian')
    const reload = vi.fn()

    await loadRussian({
      storage: memoryStorage(),
      now: () => 1_000,
      online: () => true,
      reload,
    })

    expect(registerRussian).toHaveBeenCalledWith(fakePack)
    expect(reload).not.toHaveBeenCalled()
  })

  it('triggers stale-chunk reload once on import failure and respects the single-reload guard', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const reports: unknown[] = []
    const listener = (e: Event) => reports.push((e as CustomEvent).detail)
    document.addEventListener('run:diagnostic', listener)

    vi.doMock('./ru', () => {
      throw new Error('Failed to fetch dynamically imported module')
    })

    const { loadRussian } = await import('./loadRussian')
    const storage = memoryStorage()
    const reload = vi.fn()
    let now = 1_000
    const deps = { storage, now: () => now, online: () => true, reload }

    try {
      // First failure triggers one reload and records a stale-chunk-reload diagnostic for 'ru'.
      await expect(loadRussian(deps)).rejects.toThrow()
      expect(reload).toHaveBeenCalledTimes(1)
      expect(reports).toEqual([{ reason: 'ru', kind: 'stale-chunk-reload' }])

      // Simulated post-reload document inside the guard window must not reload again.
      const { resetStaleChunkReload: resetLoaded } = await import('./staleChunkReload')
      resetLoaded()
      now += RELOAD_GUARD_MS - 1

      await expect(loadRussian(deps)).rejects.toThrow()
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      document.removeEventListener('run:diagnostic', listener)
    }
  })

  it('does not reload when registerRussian throws after ./ru loads', async () => {
    vi.doMock('./locale', () => ({
      registerRussian: () => {
        throw new Error('registration bug')
      },
    }))
    vi.doMock('./ru', () => ({ RU_PACK: {} }))

    const { loadRussian } = await import('./loadRussian')
    const reload = vi.fn()

    await expect(
      loadRussian({
        storage: memoryStorage(),
        now: () => 1_000,
        online: () => true,
        reload,
      }),
    ).rejects.toThrow('registration bug')
    expect(reload).not.toHaveBeenCalled()
  })

  it('emits module-load-failed diagnostic and resolves to undefined on fallback when reload is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const reports: unknown[] = []
    const listener = (e: Event) => reports.push((e as CustomEvent).detail)
    document.addEventListener('run:diagnostic', listener)

    vi.doMock('./ru', () => {
      throw new Error('Failed to fetch dynamically imported module')
    })

    const { loadRussian } = await import('./loadRussian')
    const reload = vi.fn()

    try {
      // Mirrors main.tsx's fallback when reloadOnChunkFailure refuses to reload (e.g. offline).
      const result = await loadRussian({
        storage: memoryStorage(),
        now: () => 1_000,
        online: () => false,
        reload,
      }).catch(() => {
        diagnostic('module-load-failed', { reason: 'ru' })
        return undefined
      })

      expect(result).toBeUndefined()
      expect(reload).not.toHaveBeenCalled()
      expect(reports).toEqual([{ reason: 'ru', kind: 'module-load-failed' }])
    } finally {
      document.removeEventListener('run:diagnostic', listener)
    }
  })
})
