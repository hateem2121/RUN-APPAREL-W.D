import { beforeEach, describe, expect, it } from 'vitest'
import {
  __clearViewerCache,
  __viewerCacheSize,
  __viewerNotFoundCacheSize,
  readViewerCache,
  readViewerNotFoundCache,
  viewerCacheKey,
  viewerNotFoundCacheKey,
  writeViewerCache,
  writeViewerNotFoundCache,
} from './viewerCache'

const T0 = 1_000_000

beforeEach(() => {
  __clearViewerCache()
})

describe('viewerCacheKey', () => {
  /**
   * ⚠️ THE FAILURE THIS PREVENTS LOOKS LIKE A BROKEN IMAGE, NOT LIKE A CACHE BUG.
   * `buildViewerResponse` resolves every poster and model URL against the request origin,
   * so one product genuinely has different payloads on different hosts. A key without the
   * origin would serve a preview's URLs to production, or the reverse.
   */
  it('separates the same product on different origins', () => {
    expect(viewerCacheKey('https://cms.wear-run.help', 'rxps', 'wine')).not.toBe(
      viewerCacheKey('http://localhost:3100', 'rxps', 'wine'),
    )
  })

  it('separates colourways, and the default form from a named one', () => {
    expect(viewerCacheKey('o', 'rxps', 'wine')).not.toBe(viewerCacheKey('o', 'rxps', 'navy'))
    expect(viewerCacheKey('o', 'rxps', null)).not.toBe(viewerCacheKey('o', 'rxps', 'wine'))
  })

  /**
   * The separator must not be a character a slug can contain, or two different requests
   * could collide into one key. `normalizeSlug` permits letters, digits and hyphens.
   */
  it('cannot be collided by a hyphenated slug', () => {
    expect(viewerCacheKey('o', 'a-b', 'c')).not.toBe(viewerCacheKey('o', 'a', 'b-c'))
  })
})

describe('read and write', () => {
  it('returns what was stored, inside the window', () => {
    writeViewerCache('k', { product: 'rxps' }, T0)
    expect(readViewerCache('k', T0 + 59_000)).toEqual({ product: 'rxps' })
  })

  it('misses on an unknown key', () => {
    expect(readViewerCache('nothing')).toBeNull()
  })

  /**
   * ⚠️ ASSERTED AGAINST AN INJECTED CLOCK, NOT A `setTimeout`. A test that waits for real
   * time either takes a minute or proves nothing; this proves the boundary exactly.
   */
  it('expires at the TTL and drops the entry', () => {
    writeViewerCache('k', 1, T0)
    expect(readViewerCache('k', T0 + 60_000)).toBeNull()
    expect(__viewerCacheSize(), 'an expired read must not leave the entry behind').toBe(0)
  })

  it('the negative control: one millisecond earlier is still a hit', () => {
    writeViewerCache('k', 1, T0)
    expect(readViewerCache('k', T0 + 59_999)).toBe(1)
  })
})

describe('the map cannot grow without bound', () => {
  it('stays at the ceiling under pressure', () => {
    for (let i = 0; i < 500; i += 1) writeViewerCache(`k${i}`, i, T0)
    expect(__viewerCacheSize()).toBeLessThanOrEqual(400)
  })

  /**
   * Expired entries are free to lose, so eviction must take those first — dropping a live
   * entry while a dead one sits beside it would throw away the work this cache exists to
   * save. Half the map is written a full TTL earlier, so it is expired by the time the
   * pressure arrives.
   */
  it('evicts expired entries before live ones', () => {
    for (let i = 0; i < 200; i += 1) writeViewerCache(`old${i}`, i, T0)
    for (let i = 0; i < 200; i += 1) writeViewerCache(`new${i}`, i, T0 + 61_000)
    writeViewerCache('trigger', 'x', T0 + 61_000)

    expect(readViewerCache('old0', T0 + 61_000), 'an expired entry should be gone').toBeNull()
    expect(readViewerCache('new0', T0 + 61_000), 'a live entry should survive').toBe(0)
    expect(readViewerCache('trigger', T0 + 61_000)).toBe('x')
  })

  it('re-writing an existing key does not count against the ceiling', () => {
    for (let i = 0; i < 400; i += 1) writeViewerCache(`k${i}`, i, T0)
    const before = __viewerCacheSize()
    writeViewerCache('k0', 'updated', T0)
    expect(__viewerCacheSize()).toBe(before)
    expect(readViewerCache('k0', T0)).toBe('updated')
  })
})

describe('bounded 30s negative-cache tier for verified 404s', () => {
  it('keys by origin, productSlug, colourSlug, and contentVersion without collisions', () => {
    expect(viewerNotFoundCacheKey('https://cms.wear-run.help', 'gone', 'wine', 'v1')).not.toBe(
      viewerNotFoundCacheKey('http://localhost:3100', 'gone', 'wine', 'v1'),
    )
    expect(viewerNotFoundCacheKey('o', 'gone', 'wine', 'v1')).not.toBe(
      viewerNotFoundCacheKey('o', 'gone', 'navy', 'v1'),
    )
    expect(viewerNotFoundCacheKey('o', 'gone', null, 'v1')).not.toBe(
      viewerNotFoundCacheKey('o', 'gone', 'wine', 'v1'),
    )
    expect(viewerNotFoundCacheKey('o', 'gone', 'wine', 'v1')).not.toBe(
      viewerNotFoundCacheKey('o', 'gone', 'wine', 'v2'),
    )
    expect(viewerNotFoundCacheKey('o', 'a-b', 'c', 'v1')).not.toBe(
      viewerNotFoundCacheKey('o', 'a', 'b-c', 'v1'),
    )
  })

  it('expires at 30s and drops the entry (negative control: 29,999ms still hits)', () => {
    const key = viewerNotFoundCacheKey('o', 'gone', 'wine', 'v1')
    writeViewerNotFoundCache(key, 'Not available', T0)
    expect(readViewerNotFoundCache(key, T0 + 29_999)).toBe('Not available')
    expect(readViewerNotFoundCache(key, T0 + 30_000)).toBeNull()
    expect(__viewerNotFoundCacheSize()).toBe(0)
  })

  it('caps negative entries at 200 with expired-first eviction and never evicts live 200 garment entries', () => {
    // Seed live 200 garment entries in the positive tier.
    for (let i = 0; i < 50; i += 1) writeViewerCache(`live-${i}`, { ok: i }, T0)
    expect(__viewerCacheSize()).toBe(50)

    // Seed 100 negative entries at T0, then 100 more after those expire (T0 + 31_000),
    // then trigger eviction with 150 more unknown slugs.
    for (let i = 0; i < 100; i += 1) writeViewerNotFoundCache(`old-404-${i}`, 'gone', T0)
    for (let i = 0; i < 100; i += 1) {
      writeViewerNotFoundCache(`fresh-404-${i}`, 'gone', T0 + 31_000)
    }
    writeViewerNotFoundCache('trigger-404', 'gone', T0 + 31_000)
    expect(readViewerNotFoundCache('old-404-0', T0 + 31_000)).toBeNull()
    expect(readViewerNotFoundCache('fresh-404-0', T0 + 31_000)).toBe('gone')
    expect(readViewerNotFoundCache('trigger-404', T0 + 31_000)).toBe('gone')

    // Flood with 250 more distinct unknown slugs.
    for (let i = 0; i < 250; i += 1) {
      writeViewerNotFoundCache(`flood-${i}`, 'gone', T0 + 31_000)
    }
    expect(__viewerNotFoundCacheSize()).toBeLessThanOrEqual(200)
    expect(__viewerCacheSize(), 'live 200 garment entries must survive unknown-slug floods').toBe(
      50,
    )
    expect(readViewerCache('live-0', T0 + 31_000)).toEqual({ ok: 0 })
  })
})
