import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLEANUP_DELETES,
  CLEANUP_SWITCH_KEY,
  copyGroup,
  DELETE_BATCH,
  listAll,
  liveNames,
  MAX_LIST_CALLS,
  MAX_LISTED_OBJECTS,
  planCleanup,
  runCopyCleanup,
} from '../copyCleanup.mjs'
import door, { cleanUpCopies, forgetBuild } from '../door.mjs'
import { copyKey } from '../pageCopy.mjs'
import { apiCopyName, VIEWER_DATA_SHAPE } from '../viewerApiCache.mjs'

/**
 * Fixtures are the production shapes measured on 1 Dec 2026 (run-apparel-page-copies, full
 * listing): website builds of ~133 pages under `wear-run.com`, garment-data shapes of ~288 copies
 * under `cms.wear-run.help`, each key made by the same copyKey/apiCopyName the Workers use.
 */
const LIVE = 'site-c3468c998688dc1f414e.67e2cc7b0bf4'
const PREVIOUS = 'site-015830b497ef6ba5ebc9.f278170c8d27'
const OLDER = [
  'site-34fd785e54ff994900b3.51a08f2fe921',
  'site-301dbcfc5bfc81724147.3aa6e882ebfd',
  'site-d346ef7a6b5860ed6a50.893898b54d33',
] as const
const OLD_SHAPES = [
  'shape-ebdeced0ea53ccdc',
  'shape-975bca44cd0f199d',
  'shape-b7fa83099c7d1f25',
] as const
/** With one live build: the previous one plus the spare are kept, the rest go. */
const DELETED = [OLDER[1], OLDER[2], OLD_SHAPES[2]] as const
const DELETED_KEYS = 133 + 133 + 60
const HOUR = 3_600_000
const NOW = Date.parse('2026-12-01T06:00:00Z')

type Stored = { key: string; size: number; uploaded: Date }

function pageKeys(build: string, pages: number, contentVersion = 'cv-1') {
  return Array.from({ length: pages }, (_, i) =>
    copyKey(`https://wear-run.com/guides/page-${i}`, build, contentVersion),
  )
}

function dataKeys(contentVersion: string, garments: number) {
  return Array.from({ length: garments }, (_, i) =>
    apiCopyName(`https://cms.wear-run.help/api/public/viewer/r-${i}/wine`, contentVersion),
  )
}

/** The production mix: live, previous and older builds and shapes, plus things never to touch. */
function productionObjects(): Stored[] {
  const at = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR)
  const objects: Stored[] = []
  const add = (keys: string[], hoursAgo: number, size: number) => {
    for (const key of keys) objects.push({ key, size, uploaded: at(hoursAgo) })
  }
  add(pageKeys(LIVE, 133), 1, 177_000)
  add(pageKeys(PREVIOUS, 133), 11, 177_000)
  add(pageKeys(OLDER[0], 133), 13, 177_000)
  add(pageKeys(OLDER[1], 133), 14, 177_000)
  add(pageKeys(OLDER[2], 133), 20, 177_000)
  add(dataKeys('cv-1', 288), 1, 12_000)
  add(
    dataKeys('cv-1', 291).map((key) => key.replace(VIEWER_DATA_SHAPE, OLD_SHAPES[0])),
    15,
    12_000,
  )
  add(
    dataKeys('cv-2', 300).map((key) => key.replace(VIEWER_DATA_SHAPE, OLD_SHAPES[1])),
    50,
    12_000,
  )
  add(
    dataKeys('cv-3', 60).map((key) => key.replace(VIEWER_DATA_SHAPE, OLD_SHAPES[2])),
    100,
    12_000,
  )
  // Never this file's to delete: a per-deploy key (a version id) and a stray object.
  add(['pages/wear-run.com/0b1e7c39-5f7a-4f1e-9d0b-2a6f4d1c8e11/cv-1/index'], 30, 177_000)
  add(['notes/readme.txt'], 100, 10)
  return objects
}

/**
 * A fake R2 bucket that behaves like the real one where it matters: list pages in key order, a
 * page may be SHORTER than the limit while more remain (Workers API reference: "may return less in
 * order to minimize memory pressure"), and delete takes up to 1,000 keys.
 */
function fakeBucket(objects: Stored[], { pageSize = 1000 } = {}) {
  const store = new Map(objects.map((object) => [object.key, object]))
  const deleteCalls: number[] = []
  let listCalls = 0
  return {
    store,
    deleteCalls,
    get listCalls() {
      return listCalls
    },
    async list({ limit = 1000, cursor }: { limit?: number; cursor?: string } = {}) {
      listCalls++
      const keys = [...store.keys()].sort()
      const from = cursor ? Number(cursor) : 0
      const take = Math.min(limit, pageSize)
      const page = keys.slice(from, from + take).map((key) => store.get(key) as Stored)
      const next = from + take
      return next < keys.length
        ? { objects: page, truncated: true, cursor: String(next) }
        : { objects: page, truncated: false }
    },
    async delete(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys]
      if (list.length > DELETE_BATCH) throw new Error('R2 refuses more than 1,000 keys')
      deleteCalls.push(list.length)
      for (const key of list) store.delete(key)
    },
  }
}

const liveSet = () => new Set([LIVE, VIEWER_DATA_SHAPE])
const liveKeys = (objects: Stored[]) =>
  objects
    .map((object) => object.key)
    .filter((key) => key.includes(`/${LIVE}/`) || key.includes(`/${VIEWER_DATA_SHAPE}/`))

describe('copyGroup', () => {
  it('names the group of a page copy and of a garment-data copy', () => {
    expect(copyGroup(copyKey('https://wear-run.com/', LIVE, 'v1'))).toEqual({
      host: 'wear-run.com',
      name: LIVE,
      kind: 'build',
    })
    expect(
      copyGroup(apiCopyName('https://cms.wear-run.help/api/public/viewer/rxps/wine', null)),
    ).toEqual({ host: 'cms.wear-run.help', name: VIEWER_DATA_SHAPE, kind: 'shape' })
  })

  it('is null for anything outside pages/, and `other` for a name it does not know', () => {
    expect(copyGroup('notes/readme.txt')).toBeNull()
    expect(copyGroup('pages/wear-run.com')).toBeNull()
    expect(copyGroup('pages/wear-run.com/0b1e7c39-version-id/cv/index')?.kind).toBe('other')
    expect(copyGroup('pages/wear-run.com/%E0%A4%A/cv/index')?.kind).toBe('other')
  })
})

describe('listAll reads EVERY object, however R2 pages them', () => {
  // 2,500 objects in pages of 7 while the limit is 1,000: each page is short AND truncated.
  const many = Array.from({ length: 2500 }, (_, i) => ({
    key: `pages/wear-run.com/${LIVE}/cv/p-${String(i).padStart(4, '0')}`,
    size: 1,
    uploaded: new Date(NOW),
  }))

  it('pages on `truncated` + `cursor` until R2 says there is no more', async () => {
    const bucket = fakeBucket(many, { pageSize: 7 })
    const { objects, calls } = await listAll(bucket)
    expect(objects).toHaveLength(2500)
    expect(new Set(objects.map((object) => object.key)).size).toBe(2500)
    expect(calls).toBe(Math.ceil(2500 / 7))
  })

  it('negative control: a lister that stops on a short page misses objects in this same bucket', async () => {
    // The defect the real lister must not have, run against the same fake: proof that the fake
    // CAN show a cut-short list, so the pass above means something.
    const bucket = fakeBucket(many, { pageSize: 7 })
    const naive: unknown[] = []
    let cursor: string | undefined
    for (;;) {
      const page = await bucket.list({ limit: 1000, cursor })
      naive.push(...page.objects)
      if (page.objects.length < 1000) break
      cursor = page.cursor
    }
    expect(naive.length).toBeLessThan(2500)
  })

  it('reads a bucket of exactly 1,000 objects in one call and 1,001 in two', async () => {
    expect((await listAll(fakeBucket(many.slice(0, 1000)))).calls).toBe(1)
    const two = await listAll(fakeBucket(many.slice(0, 1001)))
    expect(two.calls).toBe(2)
    expect(two.objects).toHaveLength(1001)
  })

  it('throws, rather than return part of a list, past its limits or on a missing cursor', async () => {
    await expect(listAll(fakeBucket(many.slice(0, 1001), { pageSize: 1 }))).rejects.toThrow(
      `more than ${MAX_LIST_CALLS} list calls`,
    )
    const huge = Array.from({ length: MAX_LISTED_OBJECTS + 1001 }, (_, i) => ({
      key: `pages/wear-run.com/${LIVE}/cv/p-${String(i).padStart(6, '0')}`,
      size: 1,
      uploaded: new Date(NOW),
    }))
    await expect(listAll(fakeBucket(huge))).rejects.toThrow(
      `more than ${MAX_LISTED_OBJECTS} objects`,
    )
    const noCursor = { list: async () => ({ objects: [], truncated: true }) }
    await expect(listAll(noCursor)).rejects.toThrow('no cursor')
  })
})

describe('planCleanup', () => {
  it('keeps the live build and shape, the previous of each plus one spare, and deletes the rest', () => {
    const objects = productionObjects().map((object) => ({
      ...object,
      uploaded: object.uploaded.getTime(),
    }))
    const plan = planCleanup(objects, liveSet())
    expect(plan.kept).toEqual(
      [LIVE, PREVIOUS, OLDER[0], VIEWER_DATA_SHAPE, OLD_SHAPES[0], OLD_SHAPES[1]].sort(),
    )
    expect(plan.deletedGroups).toBe(3)
    expect(plan.deleteKeys).toHaveLength(DELETED_KEYS)
    for (const key of plan.deleteKeys) {
      expect(DELETED.some((name) => key.includes(`/${name}/`))).toBe(true)
    }
    expect(plan.deleteBytes).toBe(266 * 177_000 + 60 * 12_000)
  })

  it('never deletes a name it does not recognise (a per-deploy version id) or a non-copy', () => {
    const objects = productionObjects().map((object) => ({
      ...object,
      uploaded: object.uploaded.getTime(),
    }))
    const plan = planCleanup(objects, liveSet())
    expect(plan.deleteKeys.some((key) => key.includes('0b1e7c39'))).toBe(false)
    expect(plan.deleteKeys).not.toContain('notes/readme.txt')
  })

  it('right after a deploy, before the new build has a copy, keeps the build that was live', () => {
    const objects = productionObjects()
      .filter((object) => !object.key.includes(`/${LIVE}/`))
      .map((object) => ({ ...object, uploaded: object.uploaded.getTime() }))
    const plan = planCleanup(objects, liveSet())
    expect(plan.kept).toContain(PREVIOUS)
  })

  it('a deploy whose checks wrote copies and then failed does not push out the rollback target', () => {
    // ci.yml "Undo the staging": the new build drew pages for its pre-live checks, then never
    // went live. It is the newest non-live group; the build before the live one must survive it.
    const failed = 'site-aaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaa'
    const objects = [
      ...productionObjects(),
      ...pageKeys(failed, 4).map((key) => ({ key, size: 177_000, uploaded: new Date(NOW) })),
    ].map((object) => ({ ...object, uploaded: object.uploaded.getTime() }))
    const plan = planCleanup(objects, liveSet())
    expect(plan.kept).toContain(PREVIOUS)
    expect(plan.kept).toContain(failed)
    expect(plan.kept).toContain(LIVE)
  })

  it('with BOTH Workers live, each one’s previous build is kept', () => {
    // The site-only Worker's build and the CMS Worker's build (KV front-door = full) are both live;
    // each has its own rollback target, written at different times.
    const whole = 'site-0123456789abcdef0123.0123456789ab'
    const wholePrevious = 'site-bbbbbbbbbbbbbbbbbbbb.bbbbbbbbbbbb'
    const objects = [
      ...productionObjects(),
      ...pageKeys(whole, 10).map((key) => ({ key, size: 1, uploaded: new Date(NOW - HOUR) })),
      ...pageKeys(wholePrevious, 10).map((key) => ({
        key,
        size: 1,
        uploaded: new Date(NOW - 12 * HOUR),
      })),
    ].map((object) => ({ ...object, uploaded: object.uploaded.getTime() }))
    const plan = planCleanup(objects, new Set([LIVE, whole, VIEWER_DATA_SHAPE]))
    for (const name of [LIVE, whole, PREVIOUS, wholePrevious]) expect(plan.kept).toContain(name)
    // Two live builds: two previous plus the spare (PREVIOUS 11 h, wholePrevious 12 h, OLDER[0] 13 h).
    expect(plan.kept).toContain(OLDER[0])
    expect(plan.deleteKeys.some((key) => key.includes(`/${OLDER[1]}/`))).toBe(true)
  })
})

describe('liveNames', () => {
  it('keeps both Workers’ builds and the shape', () => {
    const whole = 'site-0123456789abcdef0123.0123456789ab'
    expect(liveNames([whole, LIVE], VIEWER_DATA_SHAPE)).toEqual(
      new Set([whole, LIVE, VIEWER_DATA_SHAPE]),
    )
  })

  it('a Worker that keys per deploy is fine; a FAILED read or no build at all is null', () => {
    expect(liveNames(['per-deploy', LIVE], VIEWER_DATA_SHAPE)).toEqual(
      new Set([LIVE, VIEWER_DATA_SHAPE]),
    )
    expect(liveNames([null, LIVE], VIEWER_DATA_SHAPE)).toBeNull()
    expect(liveNames(['per-deploy', 'per-deploy'], VIEWER_DATA_SHAPE)).toBeNull()
    expect(liveNames(['<html>not found</html>'], VIEWER_DATA_SHAPE)).toBeNull()
    expect(liveNames([], VIEWER_DATA_SHAPE)).toBeNull()
    // One Worker answering something it never writes, beside a good answer from the other: the
    // first Worker's live build is unknown, so nothing may be deleted.
    expect(liveNames(['<html>not found</html>', LIVE], VIEWER_DATA_SHAPE)).toBeNull()
    expect(liveNames(['', LIVE], VIEWER_DATA_SHAPE)).toBeNull()
    expect(liveNames([LIVE, 'site-new-format-name'], VIEWER_DATA_SHAPE)).toBeNull()
    expect(liveNames([LIVE], 'not-a-shape')).toBeNull()
  })
})

describe('runCopyCleanup: the live build’s copies are never deleted', () => {
  it('with deletes on, every live copy is still there and every superseded one is gone', async () => {
    const objects = productionObjects()
    const bucket = fakeBucket(objects, { pageSize: 97 })
    const [line] = await runCopyCleanup([{ name: 'apac', bucket }], liveSet(), true)
    for (const key of liveKeys(objects)) expect(bucket.store.has(key), key).toBe(true)
    for (const key of bucket.store.keys()) {
      expect(
        DELETED.some((name) => key.includes(`/${name}/`)),
        key,
      ).toBe(false)
    }
    expect(line).toMatchObject({
      copyCleanup: 'deleted',
      bucket: 'apac',
      objects: DELETED_KEYS,
      groups: 3,
    })
  })

  it('negative control: told the WRONG live name, the same check sees the live copies deleted', async () => {
    // Run both ways (.claude/rules/tests-and-fixtures.md): the check above must be able to fail.
    // A live set that misses the real build (the bug this guards against) deletes it, and the
    // assertion used above reports it.
    // Two newer builds are planted so "keep the previous one and a spare" cannot rescue LIVE by luck.
    const objects = productionObjects()
    const newer = [
      'site-eeeeeeeeeeeeeeeeeeee.eeeeeeeeeeee',
      'site-dddddddddddddddddddd.dddddddddddd',
    ]
    const bucket = fakeBucket([
      ...objects,
      ...newer.flatMap((build) =>
        pageKeys(build, 5).map((key) => ({ key, size: 1, uploaded: new Date(NOW) })),
      ),
    ])
    const wrong = new Set(['site-ffffffffffffffffffff.ffffffffffff', VIEWER_DATA_SHAPE])
    await runCopyCleanup([{ name: 'apac', bucket }], wrong, true)
    const lost = liveKeys(objects).filter((key) => !bucket.store.has(key))
    expect(lost).toHaveLength(133)
    expect(lost.every((key) => key.includes(`/${LIVE}/`))).toBe(true)
  })

  it('reports without deleting when the switch is not `delete`', async () => {
    const objects = productionObjects()
    const bucket = fakeBucket(objects)
    const [line] = await runCopyCleanup([{ name: 'enam', bucket }], liveSet(), false)
    expect(bucket.store.size).toBe(objects.length)
    expect(bucket.deleteCalls).toEqual([])
    expect(line).toMatchObject({ copyCleanup: 'report', objects: DELETED_KEYS, groups: 3 })
  })

  it('deletes nothing at all when the live builds are unknown', async () => {
    const objects = productionObjects()
    const bucket = fakeBucket(objects)
    expect(await runCopyCleanup([{ name: 'apac', bucket }], null, true)).toEqual([
      { copyCleanup: 'skipped', reason: 'live builds unknown' },
    ])
    expect(bucket.listCalls).toBe(0)
    expect(bucket.store.size).toBe(objects.length)
  })

  it('deletes in calls of at most 1,000 keys (the 1 Dec backlog was 8,837 to 8,838 a bucket)', async () => {
    const backlog = Array.from({ length: 51 }, (_, b) =>
      pageKeys(`site-${String(b).padStart(20, '0')}.000000000000`, 133).map((key) => ({
        key,
        size: 1,
        uploaded: new Date(NOW - (b + 2) * HOUR),
      })),
    ).flat()
    const bucket = fakeBucket([
      ...productionObjects().filter((object) => object.key.includes(`/${LIVE}/`)),
      ...backlog,
    ])
    await runCopyCleanup([{ name: 'eeur', bucket }], liveSet(), true)
    // 51 old builds, the newest two kept (previous + spare): 49 x 133 = 6,517 keys, in 7 calls.
    expect(bucket.deleteCalls).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 517])
  })

  it('one bucket failing leaves the others cleaned, and says so', async () => {
    const broken = {
      list: async () => {
        throw new Error('R2 down')
      },
    }
    const good = fakeBucket(productionObjects())
    const lines = await runCopyCleanup(
      [
        { name: 'apac', bucket: broken },
        { name: 'enam', bucket: good },
      ],
      liveSet(),
      true,
    )
    expect(lines[0]).toEqual({ copyCleanup: 'failed', bucket: 'apac', reason: 'R2 down' })
    expect(lines[1]).toMatchObject({ copyCleanup: 'deleted', bucket: 'enam' })
  })
})

describe('the door runs it every hour', () => {
  afterEach(() => {
    forgetBuild()
    vi.restoreAllMocks()
  })

  function doorEnv({
    whole = 'per-deploy',
    siteOnly = LIVE as string | number,
    switchValue = CLEANUP_DELETES as string | null,
  } = {}) {
    const fileAnswer = (value: string | number) => ({
      fetch: async (request: Request) => {
        expect(new URL(request.url).pathname).toBe('/__site-build.txt')
        return typeof value === 'number'
          ? new Response('nope', { status: value })
          : new Response(`${value}\n`)
      },
    })
    const buckets = [fakeBucket(productionObjects()), fakeBucket(productionObjects())] as const
    const kvReads: string[] = []
    return {
      buckets,
      kvReads,
      env: {
        SITE_FILES: fileAnswer(whole),
        SITE_ONLY: fileAnswer(siteOnly),
        SITE_ONLY_PAGES: {},
        SITE_CACHE: {
          get: async (key: string) => {
            kvReads.push(key)
            return switchValue
          },
        },
        PAGE_COPIES: buckets[0],
        PAGE_COPIES_ENAM: buckets[1],
      },
    }
  }

  it('reads both Workers’ build files and the switch, then cleans every bucket', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const { env, buckets, kvReads } = doorEnv()
    const lines = await cleanUpCopies(env)
    expect(kvReads).toEqual([CLEANUP_SWITCH_KEY])
    expect(lines.map((line) => line.copyCleanup)).toEqual(['deleted', 'deleted'])
    for (const bucket of buckets) {
      expect(bucket.store.size).toBe(productionObjects().length - DELETED_KEYS)
    }
  })

  it('deletes nothing when one build file answers 200 with something it never writes', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const { env, buckets } = doorEnv({ whole: '<!doctype html><title>404</title>' })
    expect(await cleanUpCopies(env)).toEqual([
      { copyCleanup: 'skipped', reason: 'live builds unknown' },
    ])
    for (const bucket of buckets) expect(bucket.store.size).toBe(productionObjects().length)
  })

  it('deletes nothing when the site-only Worker’s build file does not answer', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const { env, buckets } = doorEnv({ siteOnly: 503 })
    const lines = await cleanUpCopies(env)
    expect(lines).toEqual([{ copyCleanup: 'skipped', reason: 'live builds unknown' }])
    for (const bucket of buckets) expect(bucket.store.size).toBe(productionObjects().length)
  })

  it('only reports while the switch is unset, or when it cannot be read', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const unset = doorEnv({ switchValue: null })
    expect((await cleanUpCopies(unset.env)).every((line) => line.copyCleanup === 'report')).toBe(
      true,
    )
    const failing = doorEnv()
    failing.env.SITE_CACHE.get = async () => {
      throw new Error('KV over its limit')
    }
    expect((await cleanUpCopies(failing.env)).every((line) => line.copyCleanup === 'report')).toBe(
      true,
    )
    for (const bucket of [...unset.buckets, ...failing.buckets]) {
      expect(bucket.store.size).toBe(productionObjects().length)
    }
  })

  it('`scheduled` hands the run to waitUntil', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const { env, buckets } = doorEnv()
    const [first] = buckets
    const waited: Promise<unknown>[] = []
    await door.scheduled({}, env, {
      waitUntil: (promise: Promise<unknown>) => waited.push(promise),
    })
    expect(waited).toHaveLength(1)
    await waited[0]
    expect(first.store.size).toBe(productionObjects().length - DELETED_KEYS)
  })

  it('wrangler.door.jsonc fires it at minute 23 of every hour', () => {
    const text = readFileSync(join(import.meta.dirname, '..', 'wrangler.door.jsonc'), 'utf8')
    expect(text).toContain('"triggers": { "crons": ["23 * * * *"] }')
  })
})
