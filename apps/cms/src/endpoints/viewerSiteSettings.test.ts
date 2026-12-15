import type { Payload, PayloadRequest } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { keptRenders } from '../../pageCache.mjs'
import * as reportCaughtModule from '../lib/reportCaught'
import {
  __clearViewerSiteSettingsCache,
  readViewerSiteSettings,
  type ViewerSiteSettingsResult,
} from './viewerSiteSettings'

describe('readViewerSiteSettings', () => {
  afterEach(() => {
    __clearViewerSiteSettingsCache()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('reads site-settings at depth 0, caches for 60 s, and refreshes after TTL expires', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T00:00:00Z'))

    const findGlobal = vi
      .fn()
      .mockResolvedValueOnce({ companyName: 'First' })
      .mockResolvedValueOnce({ companyName: 'Second' })
    const payload = { findGlobal } as unknown as Payload
    const req = {} as PayloadRequest

    const first: ViewerSiteSettingsResult = await readViewerSiteSettings(payload, { req })
    expect(first).toEqual({ settings: { companyName: 'First' }, degraded: false })
    expect(findGlobal).toHaveBeenCalledWith({ slug: 'site-settings', depth: 0, req })

    vi.advanceTimersByTime(59_999)
    const warm = await readViewerSiteSettings(payload, { req })
    expect(warm).toEqual({ settings: { companyName: 'First' }, degraded: false })
    expect(findGlobal).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    const refreshed = await readViewerSiteSettings(payload, { req })
    expect(refreshed).toEqual({ settings: { companyName: 'Second' }, degraded: false })
    expect(findGlobal).toHaveBeenCalledTimes(2)
  })

  it('handles non-object responses safely without throwing', async () => {
    const findGlobal = vi.fn().mockResolvedValue(null)
    const payload = { findGlobal } as unknown as Payload

    const result = await readViewerSiteSettings(payload)
    expect(result).toEqual({ settings: {}, degraded: false })
    expect(findGlobal).toHaveBeenCalledWith({ slug: 'site-settings', depth: 0 })
  })

  it('handles non-Error rejections by reporting, spoiling, and logging undefined cause', async () => {
    const reportSpy = vi.spyOn(reportCaughtModule, 'reportCaught').mockResolvedValue(undefined)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const findGlobal = vi.fn().mockRejectedValue('transient string failure')
    const payload = { findGlobal } as unknown as Payload

    const render = { spoiled: false }
    const result = await keptRenders().run(render, () =>
      readViewerSiteSettings(payload, { fresh: true, contentVersion: 'v1' }),
    )

    expect(result).toEqual({ settings: {}, degraded: true })
    expect(render.spoiled).toBe(true)
    expect(reportSpy).toHaveBeenCalledWith('viewer.site-settings', 'transient string failure')
    expect(errorSpy).toHaveBeenCalledWith(
      '[public viewer] site-settings unavailable, using defaults:',
      'transient string failure',
      undefined,
    )
  })
})
