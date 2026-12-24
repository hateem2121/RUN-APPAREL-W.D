import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PayloadRequest } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getCloudflareContext } = vi.hoisted(() => ({ getCloudflareContext: vi.fn() }))
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext }))

import { CONTENT_VERSION_KEY, forgetKvMemo, garmentTag, tellStore } from '../pageCache.mjs'
import {
  API_HOST,
  apiCopyName,
  forgetGarmentCopies,
  keepApiAnswer,
  serveViewerApi,
} from '../viewerApiCache.mjs'
import { __clearSiteSettingsCache, publicViewerEndpoint } from './endpoints/publicViewer'
import { __clearRelatedCache } from './endpoints/relatedGarments'
import { __clearViewerCache } from './endpoints/viewerCache'
import {
  keptPagesAfterMediaChange,
  keptPagesAfterProductChange,
  keptPagesAfterProductDelete,
} from './lib/contentVersion'

/**
 * A GARMENT WHOSE 3D, COLOURS OR STATUS CHANGED IS NEVER SERVED FROM BEFORE THE SAVE (owner,
 * 24 Dec 2026, D65). Until then a save only marked the kept copies old, and each region handed the
 * old one out once more: Portland served the Structure Polo Set without its 3D twelve hours after
 * the file was attached, and stopped a release (issue #1085); four minutes after the Training
 * Trouser's new design was saved, 4 of its 6 addresses still showed the old one from Singapore.
 */

const API = `https://${API_HOST}/api/public/viewer`
const GLB = 'https://media.wear-run.com/r-sps.glb'

/** An R2 bucket that lists two keys at a time, so a reader that ignores `truncated` is caught. */
function bucket() {
  const held = new Map<string, string>()
  return {
    held,
    get: async (key: string) => (held.has(key) ? { text: async () => held.get(key) } : null),
    put: async (key: string, body: string) => void held.set(key, body),
    delete: vi.fn(async (keys: string | string[]) => {
      for (const key of [keys].flat()) held.delete(key)
    }),
    list: async ({ prefix, cursor }: { prefix: string; cursor?: string }) => {
      const keys = [...held.keys()].filter((key) => key.startsWith(prefix)).sort()
      const from = cursor ? keys.findIndex((key) => key > cursor) : 0
      const page = from < 0 ? [] : keys.slice(from, from + 2)
      const truncated = from >= 0 && from + 2 < keys.length
      return {
        objects: page.map((key) => ({ key })),
        truncated,
        ...(truncated ? { cursor: page.at(-1) } : {}),
      }
    },
  }
}

/** Workers Cache as Cloudflare documents it: a stale copy is served once while it is renewed. */
function workersCache(draw: (request: Request) => Promise<Response>) {
  const kept = new Map<string, { text: string; headers: Headers; stale: boolean }>()
  const tagged = (tags: string[]) =>
    [...kept].filter(([, copy]) =>
      copy.headers
        .get('cache-tag')
        ?.split(',')
        .some((tag) => tags.includes(tag.trim())),
    )
  const renew = async (key: string, request: Request) => {
    const answer = await draw(request)
    const text = await answer.text()
    const headers = new Headers(answer.headers)
    if (headers.get('cache-control') !== 'no-store') kept.set(key, { text, headers, stale: false })
    return new Response(text, { status: answer.status, headers })
  }
  return {
    kept,
    fetch: async (request: Request, init: { cf: { cacheKey: string } }) => {
      const copy = kept.get(init.cf.cacheKey)
      if (!copy) return renew(init.cf.cacheKey, request)
      if (copy.stale) await renew(init.cf.cacheKey, request)
      return new Response(copy.text, { headers: copy.headers })
    },
    invalidate: vi.fn(async ({ tags }: { tags: string[] }) => {
      for (const [, copy] of tagged(tags)) copy.stale = true
      return { success: true }
    }),
    purge: vi.fn(async ({ tags }: { tags: string[] }) => {
      for (const [key] of tagged(tags)) kept.delete(key)
      return { success: true }
    }),
  }
}

const COMING_SOON = {
  id: 56,
  slug: 'r-sps',
  productCode: 'R-SPS',
  productName: 'Structure Polo Set',
  category: 'Teamwear',
  variantMode: 'single-glb-variants',
  status: 'published',
  glbAsset: null as unknown,
  modelComingSoon: true,
  shortDescription: 'A polo set.',
  colourways: [{ id: 'a', slug: 'sage', displayName: 'Sage', active: true, posterPreview: null }],
}
const WITH_3D = { ...COMING_SOON, modelComingSoon: false, glbAsset: { id: 9, url: GLB } }

/** One region's visitors, the CMS behind them, and the save hook, all real but for Cloudflare. */
function world({ deleteCopies = true } = {}) {
  let product: typeof COMING_SOON = COMING_SOON
  const copies = bucket()
  const env = {
    CF_VERSION_METADATA: { id: 'deploy' },
    PAGE_COPIES: copies,
    // The region keeps reading the version from BEFORE the save, as KV lets it for up to 2 minutes.
    SITE_CACHE: { get: async (key: string) => (key === CONTENT_VERSION_KEY ? 'v1' : null) },
  }
  const waits: Promise<unknown>[] = []
  const ctx = { waitUntil: (work: Promise<unknown>) => void waits.push(work) }
  const settle = async () => {
    while (waits.length) await waits.pop()
  }
  const draw = () =>
    (publicViewerEndpoint.handler as (req: PayloadRequest) => Promise<Response>)({
      routeParams: { productSlug: 'r-sps', colourSlug: 'sage' },
      url: `${API}/r-sps/sage`,
      headers: new Headers(),
      payload: {
        find: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5)) // slower than a copy, as live
          return { docs: [product] }
        },
        findGlobal: async () => ({}),
      },
    } as unknown as PayloadRequest)
  const store = workersCache((request) => keepApiAnswer(request, draw, { env, ctx }))
  return {
    store,
    copies,
    visit: async () => {
      const answer = await serveViewerApi(new Request(`${API}/r-sps/sage`), env, ctx, store)
      const body = (await answer?.json()) as { product: { glbUrl: string | null } }
      await settle()
      return { glbUrl: body.product.glbUrl, headers: answer?.headers }
    },
    save: async (next: typeof COMING_SOON) => {
      const previousDoc = product
      product = next
      getCloudflareContext.mockResolvedValue({
        env: { SITE_CACHE: { put: async () => {} } },
        ctx: {
          ...ctx,
          exports: {
            // worker.mjs SitePages, whose own lines the last test in this file reads.
            SitePages: {
              invalidateKept: (tags: string[]) => tellStore(store, 'invalidate', tags, 0),
              forgetGarments: async (slugs: string[]) => {
                if (deleteCopies) await forgetGarmentCopies(env, slugs)
                return tellStore(store, 'purge', slugs.map(garmentTag), 0)
              },
            },
          },
        },
      })
      await keptPagesAfterProductChange({ doc: next, previousDoc, operation: 'update' } as never)
      await settle()
    },
  }
}

beforeEach(() => {
  forgetKvMemo()
  getCloudflareContext.mockReset()
})
afterEach(() => {
  __clearViewerCache()
  __clearRelatedCache()
  __clearSiteSettingsCache()
  vi.restoreAllMocks()
})

describe('the first visit after a garment gets its 3D', () => {
  it('shows the 3D, even in a region that still reads the version from before the save', async () => {
    const { visit, save } = world()
    expect((await visit()).glbUrl).toBeNull()
    await save(WITH_3D)
    expect((await visit()).glbUrl).toBe(GLB)
    expect((await visit()).glbUrl).toBe(GLB)
  })

  it('CONTROL: emptying the store alone lets the shared copy bring the old garment back', async () => {
    const { visit, save } = world({ deleteCopies: false })
    await visit()
    await save(WITH_3D)
    expect((await visit()).glbUrl, 'the fixture cannot show why the copies go first').toBeNull()
  })

  it('CONTROL: a change of words keeps the 25 Oct plan: the old copy once, nobody waits', async () => {
    const { visit, save, store, copies } = world()
    await visit()
    await save({ ...COMING_SOON, shortDescription: 'New words.' })
    expect(store.purge).not.toHaveBeenCalled()
    expect(copies.delete).not.toHaveBeenCalled()
    expect(store.kept.size).toBe(1)
    expect([...store.kept.values()][0]?.stale).toBe(true)
  })

  it('labels every kept copy with its garment, and never shows a visitor the label', async () => {
    const { visit, store } = world()
    const { headers } = await visit()
    const tags = [...store.kept.values()][0]?.headers.get('cache-tag')
    expect(tags?.split(',')).toEqual(['garment-data', garmentTag('r-sps')])
    expect(headers?.has('cache-tag')).toBe(false)
  })
})

describe('which saves delete a garment’s copies', () => {
  const told = async (hook: (args: never) => unknown, args: Record<string, unknown>) => {
    const SitePages = {
      invalidateKept: vi.fn().mockResolvedValue(true),
      forgetGarments: vi.fn().mockResolvedValue(true),
    }
    const put = vi.fn().mockResolvedValue(undefined)
    getCloudflareContext.mockResolvedValue({
      env: { SITE_CACHE: { put } },
      ctx: { exports: { SitePages } },
    })
    expect(await hook(args as never)).toBe(args.doc)
    return { forgot: SitePages.forgetGarments.mock.calls[0]?.[0], recorded: put.mock.calls.length }
  }
  const change = (doc: object, previousDoc: object = WITH_3D) =>
    told(keptPagesAfterProductChange, { doc, previousDoc, operation: 'update' })
  const second = { id: 'b', slug: 'sand', displayName: 'Sand', active: true, posterPreview: null }

  it.each([
    ['its 3D file is swapped', { ...WITH_3D, glbAsset: 10 }],
    ['a colour is added', { ...WITH_3D, colourways: [...WITH_3D.colourways, second] }],
    ['a colour gets a picture', { ...WITH_3D, colourways: [{ ...second, posterPreview: 4 }] }],
    ['it is taken down', { ...WITH_3D, status: 'archived' }],
  ])('%s', async (_, doc) => {
    expect(await change(doc)).toEqual({ forgot: ['r-sps'], recorded: 1 })
  })

  it('it goes live', async () => {
    expect((await change(WITH_3D, { ...WITH_3D, status: 'draft' })).forgot).toEqual(['r-sps'])
  })

  it('its address changes: both addresses', async () => {
    expect((await change({ ...WITH_3D, slug: 'r-new' })).forgot).toEqual(['r-new', 'r-sps'])
  })

  it('it is deleted while live', async () => {
    expect((await told(keptPagesAfterProductDelete, { doc: WITH_3D })).forgot).toEqual(['r-sps'])
  })

  it.each([
    ['new words', { ...WITH_3D, shortDescription: 'New' }, WITH_3D],
    ['the same file, as an id instead of a document', { ...WITH_3D, glbAsset: 9 }, WITH_3D],
    ['a draft nobody can see', { ...COMING_SOON, status: 'draft', glbAsset: 9 }, {}],
  ])('CONTROL: %s: marked old, as before, nothing deleted', async (_, doc, previousDoc) => {
    expect(await change(doc, previousDoc)).toEqual({ forgot: undefined, recorded: 1 })
  })

  /*
   * 23 Dec 2026, 18:44 to 18:46 UTC: the polo set's launch was 16 uploads and 5 saves, and each
   * told two stores. Cloudflare allows an account 25 such calls and 5 more a minute: the first 32
   * took 345 ms or more, and nine of the last ten came back in 2 to 14 ms, refused. A new upload is
   * on no page until the save that uses it.
   */
  it('a picture just uploaded spends no call; a changed one still does', async () => {
    const doc = { id: 4 }
    const media = (operation: string) => told(keptPagesAfterMediaChange, { doc, operation })
    expect((await media('create')).recorded).toBe(0)
    expect((await media('update')).recorded).toBe(1)
  })
})

describe('deleting the shared copies', () => {
  it('takes every version, colour and page of the list, in every bucket, and no other garment', async () => {
    const apac = bucket()
    const enam = bucket()
    const names = (slug: string) =>
      ['v1', 'v2', 'v3'].flatMap((v) => [
        apiCopyName(`${API}/${slug}`, v),
        apiCopyName(`${API}/${slug}/sage`, v),
      ])
    const others = [...names('r-sp'), ...names('r-sps-2'), ...names('sage')]
    for (const { held } of [apac, enam]) {
      for (const name of [...names('r-sps'), ...names('R-SPS'), ...others]) held.set(name, '{}')
    }
    await forgetGarmentCopies({ PAGE_COPIES: apac, PAGE_COPIES_ENAM: enam }, ['r-sps'])
    expect([...apac.held.keys()].sort()).toEqual([...others].sort())
    expect([...enam.held.keys()].sort()).toEqual([...others].sort())
  })

  it('one bucket that fails is said, and does not stop the others', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const down = { ...bucket(), list: async () => Promise.reject(new Error('R2 down')) }
    const up = bucket()
    up.held.set(apiCopyName(`${API}/r-sps`, 'v1'), '{}')
    await forgetGarmentCopies({ PAGE_COPIES: down, PAGE_COPIES_ENAM: up }, ['r-sps'])
    expect(up.held.size).toBe(0)
    expect(quiet).toHaveBeenCalledTimes(1)
  })
})

describe('telling the store, when Cloudflare refuses the call', () => {
  const refused = { success: false, errors: [{ code: 1, message: 'rate limited' }] }

  it('asks again, and says true only once it was accepted', async () => {
    const purge = vi.fn().mockResolvedValueOnce(refused).mockResolvedValue({ success: true })
    expect(await tellStore({ purge }, 'purge', ['t'], 0)).toBe(true)
    expect(purge.mock.calls).toEqual([[{ tags: ['t'] }], [{ tags: ['t'] }]])
  })

  it('gives up after three, out loud, whether it was refused or threw', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const purge of [
      vi.fn().mockResolvedValue(refused),
      vi.fn().mockRejectedValue(new Error('x')),
    ]) {
      expect(await tellStore({ purge }, 'purge', ['t'], 0)).toBe(false)
      expect(purge).toHaveBeenCalledTimes(3)
    }
    expect(said).toHaveBeenCalledTimes(2)
  })

  it('says false where there is no store (a local preview)', async () => {
    expect(await tellStore(undefined, 'purge', ['t'], 0)).toBe(false)
  })
})

/* worker.mjs imports the Workers runtime, so it is read as text, as pageCache.test.ts does. */
it('worker.mjs deletes the shared copies BEFORE it empties the store', () => {
  const worker = readFileSync(join(import.meta.dirname, '..', 'worker.mjs'), 'utf8')
  const method = worker.slice(worker.indexOf('async forgetGarments('))
  const copies = method.indexOf('await forgetGarmentCopies(this.env, slugs)')
  const store = method.indexOf("tellStore(this.ctx?.cache, 'purge', slugs.map(garmentTag))")
  expect(copies).toBeGreaterThan(-1)
  expect(store).toBeGreaterThan(copies)
})
