import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The upload gates' WIRING, and the two hooks nobody had looked at.
 *
 * ⚠️ THE SHAPE OF THIS GAP. `rawRules.ts` and `mediaRules.ts` are at 94-100% coverage
 * and every test calls them directly. The hooks that CALL them were never invoked by
 * anything: `Media.ts` sat at 14.28% lines and **0% functions** — not one function in
 * that file had ever executed in a test — and `RawUploads.ts` at 4.76%.
 *
 * Two of the four hooks here were not even named in the audit, and they are arguably
 * the most consequential:
 *   - `Media.beforeDelete` is the hole that left a live product with an empty 3D stage
 *   - `RawUploads.beforeChange` is what stops a document being created for bytes that
 *     never arrived, after a 382 MB export did exactly that
 *
 * What is tested is the glue, not the rules: the `if (data?.filename)` guard that lets
 * the robot's own writes through, the warn-vs-throw split, and the APIError rethrows.
 */

const head = vi.fn()
vi.mock('@opennextjs/cloudflare', () => ({
  getCloudflareContext: vi.fn(async () => ({ env: { R2_INGEST: { head } } })),
}))

const { Media } = await import('./Media')
const { RawUploads } = await import('./RawUploads')
const { getCloudflareContext } = await import('@opennextjs/cloudflare')

/**
 * ⚠️ beforeValidate here is SYNCHRONOUS and beforeChange/beforeDelete are not. That
 * distinction is invisible from a test written against the rules module, and it is
 * real: a sync hook THROWS where an async one REJECTS, so `.rejects.toThrow()` silently
 * fails to assert anything against the sync pair.
 */
type SyncHook = (args: Record<string, unknown>) => unknown
type AsyncHook = (args: Record<string, unknown>) => Promise<unknown>
const mediaValidate = Media.hooks?.beforeValidate?.[0] as SyncHook
const mediaDelete = Media.hooks?.beforeDelete?.[0] as AsyncHook
const rawValidate = RawUploads.hooks?.beforeValidate?.[0] as SyncHook
const rawChange = RawUploads.hooks?.beforeChange?.[0] as AsyncHook
const rawAfterChange = RawUploads.hooks?.afterChange?.[0] as AsyncHook

type ProductDoc = { productName: string }
type FindArgs = Record<string, unknown>
type FindResult = { docs: Record<string, unknown>[]; hasNextPage?: boolean }

/**
 * Typed on purpose. A loosely-typed `Record<string, unknown>` helper compiles at
 * runtime and then fails `tsc` on every `.mock.calls` read — and `apps/cms` typecheck
 * is a separate CI gate from the suite, so a test file can be green and still break the
 * build.
 */
const logger = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() })
const reqWith = (over: { find?: (args: FindArgs) => Promise<FindResult> } = {}) => ({
  payload: { logger: logger(), find: over.find ?? makeFind([]) },
})
const makeFind = (docs: ProductDoc[]) =>
  vi.fn(async (_args: FindArgs): Promise<FindResult> => ({ docs }))

/**
 * The per-upload folder Payload 3.94.1 gave the real export refused on 1 Dec 2026. It is a
 * folder name, not a credential, but gitleaks' generic-api-key rule reads "KEY" in the name and
 * failed the `secrets` job on it (PR #562's first run), so the line carries gitleaks' own
 * documented `gitleaks:allow` marker rather than an entry in `.gitleaks.toml`.
 */
const OBJECT_KEY_1_DEC = '15f7c01c-1cd1-49a1-83b0-e1444e8d28a4' // gitleaks:allow

beforeEach(() => {
  head.mockReset()
  vi.mocked(getCloudflareContext).mockResolvedValue({
    env: { R2_INGEST: { head } },
  } as never)
})

describe('every hook under test is actually wired to the collection', () => {
  it('exists, so a Payload shape change cannot silently empty this file', () => {
    expect(typeof mediaValidate).toBe('function')
    expect(typeof mediaDelete).toBe('function')
    expect(typeof rawValidate).toBe('function')
    expect(typeof rawChange).toBe('function')
  })
})

describe('Media.beforeValidate', () => {
  it('warns about a heavy file but never blocks it', () => {
    /*
     * The size guideline is advice, not a limit — the hard 40 MB ceiling is enforced
     * elsewhere. A gate that refused here would block legitimate large garments.
     */
    const req = reqWith()
    const data = { filename: 'big.glb', mimeType: 'model/gltf-binary', filesize: 30 * 1024 * 1024 }

    expect(mediaValidate({ data, req })).toBeDefined()
    expect(req.payload.logger.warn).toHaveBeenCalledOnce()
    expect(String(req.payload.logger.warn.mock.calls[0]?.[0] ?? '')).toContain('big.glb')
  })

  it('stays quiet about a small file', () => {
    const req = reqWith()
    mediaValidate({
      data: { filename: 'ok.webp', mimeType: 'image/webp', filesize: 1024 },
      req,
    })
    expect(req.payload.logger.warn).not.toHaveBeenCalled()
  })

  it('throws on a filename that caused a live outage', () => {
    // Spaces in a media filename broke serving once already. NOTE these hooks are
    // SYNCHRONOUS — they throw rather than reject, which is exactly the distinction a
    // test written against the rules module instead of the hook cannot notice.
    const req = reqWith()
    expect(() =>
      mediaValidate({
        data: { filename: 'my garment.glb', mimeType: 'model/gltf-binary', filesize: 10 },
        req,
      }),
    ).toThrow(/spaces or unsafe characters/)
  })
})

describe('Media.beforeDelete — the hole that left a live product with an empty stage', () => {
  it('refuses to delete a file a published product is still using', async () => {
    /*
     * ⚠️ THIS HOOK HAD 0% FUNCTION COVERAGE. The publish gate only runs when the PRODUCT
     * is saved, and the database sets the reference to NULL on delete — so deleting a
     * model from the media library walked past every check. The product stayed
     * "published" and "colours checked" while pointing at nothing, and the only symptom
     * was a blank box for anyone scanning the QR code.
     */
    const req = reqWith({ find: makeFind([{ productName: 'X-MILO PRO BIB' }]) })

    await expect(mediaDelete({ id: 42, req })).rejects.toThrow(/X-MILO PRO BIB/)
  })

  it('allows the delete when nothing published references it', async () => {
    const req = reqWith({ find: makeFind([]) })
    await expect(mediaDelete({ id: 42, req })).resolves.toBeUndefined()
  })

  it('names every product and tells the owner what to do instead', async () => {
    /*
     * A refusal the owner cannot act on is the failure mode this repo keeps hitting.
     * "It is in use" is useless; naming the products and the two ways out is not.
     */
    const req = reqWith({ find: makeFind([{ productName: 'A' }, { productName: 'B' }]) })
    const error = (await mediaDelete({ id: 1, req }).catch((e: unknown) => e)) as Error

    expect(error.message).toContain('“A”, “B”')
    expect(error.message).toContain('are published')
    expect(error.message).toMatch(/Draft/)
    expect((error as { status?: number }).status).toBe(400)
  })

  it('searches every place a product can point at media', async () => {
    /*
     * Four reference paths, and missing one reopens the hole for that field. This
     * asserts the query shape rather than trusting the list.
     */
    const find = makeFind([])
    await mediaDelete({ id: 7, req: reqWith({ find }) })

    const where = JSON.stringify(find.mock.calls[0]?.[0]?.where)
    for (const path of [
      'glbAsset',
      'posterFallback',
      'colourways.posterPreview',
      'colourways.glbAsset',
    ])
      expect(where).toContain(path)
    expect(where).toContain('published')
  })

  it('refuses to delete a file used by a journal post heroImage or shareImage', async () => {
    const find = vi.fn(async (args: FindArgs) => {
      if (args.collection === 'journal-posts' && args.where) {
        return { docs: [{ title: 'How we test prints' }] }
      }
      return { docs: [] }
    })
    const error = (await mediaDelete({ id: 42, req: reqWith({ find }) }).catch(
      (e: unknown) => e,
    )) as Error & { status?: number }
    expect(error.message).toContain('How we test prints')
    expect(error.status).toBe(400)
    const journalCall = find.mock.calls.find(
      (call) => call[0]?.collection === 'journal-posts' && call[0]?.where,
    )?.[0]
    expect(JSON.stringify(journalCall?.where)).toContain('heroImage')
    expect(JSON.stringify(journalCall?.where)).toContain('shareImage')
  })

  it('refuses to delete a file embedded in a journal post rich-text body across pages', async () => {
    const find = vi.fn(async (args: FindArgs) => {
      if (args.collection === 'journal-posts' && !args.where) {
        if (args.page === 1) {
          return {
            docs: [{ id: 1, title: 'First post', body: { root: { children: [] } } }],
            hasNextPage: true,
          }
        }
        return {
          docs: [
            {
              id: 2,
              title: 'Second post',
              body: {
                root: {
                  children: [
                    {
                      type: 'paragraph',
                      children: [{ type: 'upload', relationTo: 'media', value: { id: 42 } }],
                    },
                  ],
                },
              },
            },
          ],
          hasNextPage: false,
        }
      }
      return { docs: [] }
    })
    const error = (await mediaDelete({ id: '42', req: reqWith({ find }) }).catch(
      (e: unknown) => e,
    )) as Error & { status?: number }
    expect(error.message).toContain('Second post')
    expect(error.status).toBe(400)
  })

  it('refuses to delete a file used by a case study images or shareImage', async () => {
    const find = vi.fn(async (args: FindArgs) => {
      if (args.collection === 'case-studies') {
        return { docs: [{ title: 'Club kit order' }] }
      }
      return { docs: [] }
    })
    const error = (await mediaDelete({ id: 42, req: reqWith({ find }) }).catch(
      (e: unknown) => e,
    )) as Error & { status?: number }
    expect(error.message).toContain('Club kit order')
    expect(error.status).toBe(400)
    const caseStudyCall = find.mock.calls.find(
      (call) => call[0]?.collection === 'case-studies',
    )?.[0]
    expect(caseStudyCall?.where).toEqual({
      or: [{ images: { in: [42] } }, { shareImage: { equals: 42 } }],
    })
  })

  it('refuses to delete a file used as an author photo', async () => {
    const find = vi.fn(async (args: FindArgs) => {
      if (args.collection === 'authors') {
        return { docs: [{ name: 'Sam Taylor' }] }
      }
      return { docs: [] }
    })
    const error = (await mediaDelete({ id: 42, req: reqWith({ find }) }).catch(
      (e: unknown) => e,
    )) as Error & { status?: number }
    expect(error.message).toContain('Sam Taylor')
    expect(error.status).toBe(400)
    const authorCall = find.mock.calls.find((call) => call[0]?.collection === 'authors')?.[0]
    expect(authorCall?.where).toEqual({ photo: { equals: 42 } })
  })

  it('lets query errors propagate so deletion fails safe', async () => {
    const find = vi.fn(async (args: FindArgs) => {
      if (args.collection === 'authors') throw new Error('D1 unavailable')
      return { docs: [] }
    })
    await expect(mediaDelete({ id: 42, req: reqWith({ find }) })).rejects.toThrow('D1 unavailable')
  })

  /*
   * Database round trips and concurrency (parallelize & slim Media.beforeDelete).
   *
   * Baseline before this change: 5 sequential `req.payload.find` calls without
   * `pagination: false`, `joins: false`, or `select` (plus a serial `journal-posts`
   * pagination loop) cost at least 11 serial D1 round trips on an unused media delete
   * (products: read + COUNT + rawUploads join = 3; journal hero/share, journal body,
   * case-studies, authors: read + COUNT = 2 each; 11 × ~0.4 s ENAM RTT ≈ 4.4 s).
   *
   * After this change: 5 single-trip queries (`pagination: false`, `joins: false`,
   * minimal `select`) launched concurrently in 1 parallel wave (5 total D1 trips,
   * 1 wave ≈ 0.4 s ENAM RTT).
   */
  describe('database round trips, projections, concurrency, and precedence', () => {
    /** Same round-trip formula as `publicViewer.test.ts` (read + COUNT + join). */
    const tripsFor = (args: FindArgs): number =>
      1 + (args.pagination === false ? 0 : 1) + (args.joins === false ? 0 : 1)

    it('the trip counter sees the baseline cost (control) and the slimmed cost', () => {
      const ENAM_RTT_MS = 400
      // Baseline: products (read + COUNT + rawUploads join = 3) + 4 collections without
      // join fields (read + COUNT = 2 each) = 11 serial D1 round trips (~4.4 s).
      const baselineSerialTrips = tripsFor({}) + 4 * tripsFor({ joins: false })
      expect(baselineSerialTrips).toBe(11)
      expect(baselineSerialTrips * ENAM_RTT_MS).toBe(4400)

      // After fix: 5 single-trip queries in 1 parallel wave (~0.4 s).
      expect(tripsFor({ pagination: false, joins: false })).toBe(1)
    })

    it('passes pagination: false, joins: false, depth: 0, and minimal select on all 5 queries', async () => {
      const find = makeFind([])
      await mediaDelete({ id: 42, req: reqWith({ find }) })

      expect(find).toHaveBeenCalledTimes(5)

      const calls = find.mock.calls.map(([args]) => args)
      for (const args of calls) {
        expect(args, 'a COUNT or join came back').toMatchObject({
          depth: 0,
          pagination: false,
          joins: false,
        })
        expect(args.select, 'every query must project only required fields').toBeDefined()
      }

      const totalTrips = calls.reduce((sum, args) => sum + tripsFor(args), 0)
      expect(totalTrips, '5 single-trip queries with zero COUNT(*) and zero joins').toBe(5)

      expect(calls[0]).toMatchObject({
        collection: 'products',
        limit: 5,
        depth: 0,
        pagination: false,
        joins: false,
        select: { productName: true },
      })
      expect(calls[1]).toMatchObject({
        collection: 'journal-posts',
        limit: 5,
        depth: 0,
        pagination: false,
        joins: false,
        select: { title: true },
      })
      expect(calls[1]?.where).toBeDefined()
      expect(calls[2]).toMatchObject({
        collection: 'journal-posts',
        depth: 0,
        pagination: false,
        joins: false,
        select: { title: true, body: true },
      })
      expect(calls[2]?.where).toBeUndefined()
      expect(calls[2]?.page).toBeUndefined()
      expect(calls[3]).toMatchObject({
        collection: 'case-studies',
        limit: 5,
        depth: 0,
        pagination: false,
        joins: false,
        select: { title: true },
      })
      expect(calls[4]).toMatchObject({
        collection: 'authors',
        limit: 5,
        depth: 0,
        pagination: false,
        joins: false,
        select: { name: true },
      })
    })

    it('starts all 5 reference queries concurrently before any single query resolves', async () => {
      const started: string[] = []
      const resolvers: Array<() => void> = []

      const find = vi.fn((args: FindArgs) => {
        const label =
          args.collection === 'journal-posts'
            ? args.where
              ? 'journal-posts:refs'
              : 'journal-posts:body'
            : String(args.collection)
        started.push(label)
        return new Promise<FindResult>((resolve) => {
          resolvers.push(() => resolve({ docs: [] }))
        })
      })

      const pending = mediaDelete({ id: 42, req: reqWith({ find }) })

      // All 5 queries must have started synchronously in one parallel wave before
      // any of their promises have resolved.
      expect(started).toEqual([
        'products',
        'journal-posts:refs',
        'journal-posts:body',
        'case-studies',
        'authors',
      ])
      expect(resolvers).toHaveLength(5)

      for (const resolve of resolvers) resolve()
      await expect(pending).resolves.toBeUndefined()
    })

    it('scans all journal posts from the single pagination: false query for embedded media', async () => {
      const find = vi.fn(async (args: FindArgs) => {
        if (args.collection === 'journal-posts' && !args.where) {
          return {
            docs: [
              { id: 1, title: 'Unrelated post', body: { root: { children: [] } } },
              {
                id: 2,
                title: 'Embedded post',
                body: {
                  root: {
                    children: [
                      {
                        type: 'paragraph',
                        children: [{ type: 'upload', relationTo: 'media', value: 42 }],
                      },
                    ],
                  },
                },
              },
            ],
          }
        }
        return { docs: [] }
      })

      const error = (await mediaDelete({ id: 42, req: reqWith({ find }) }).catch(
        (e: unknown) => e,
      )) as Error & { status?: number }
      expect(error.message).toContain('Embedded post')
      expect(error.status).toBe(400)
      const bodyScanCalls = find.mock.calls.filter(
        ([args]) => args.collection === 'journal-posts' && !args.where,
      )
      expect(bodyScanCalls).toHaveLength(1)
    })

    it('preserves exact error precedence when multiple collections reference the same file', async () => {
      const bodyDoc = {
        id: 9,
        title: 'Body Post',
        body: {
          root: {
            children: [{ type: 'upload', relationTo: 'media', value: 42 }],
          },
        },
      }

      const runWith = async (present: {
        products?: boolean
        journalRefs?: boolean
        journalBody?: boolean
        caseStudies?: boolean
        authors?: boolean
      }) => {
        const find = vi.fn(async (args: FindArgs) => {
          if (args.collection === 'products' && present.products) {
            return { docs: [{ productName: 'X-MILO PRO BIB' }] }
          }
          if (args.collection === 'journal-posts' && args.where && present.journalRefs) {
            return { docs: [{ title: 'Hero Post' }] }
          }
          if (args.collection === 'journal-posts' && !args.where && present.journalBody) {
            return { docs: [bodyDoc] }
          }
          if (args.collection === 'case-studies' && present.caseStudies) {
            return { docs: [{ title: 'Case Study One' }] }
          }
          if (args.collection === 'authors' && present.authors) {
            return { docs: [{ name: 'Sam Taylor' }] }
          }
          return { docs: [] }
        })
        return (await mediaDelete({ id: 42, req: reqWith({ find }) }).catch(
          (e: unknown) => e,
        )) as Error & { status?: number }
      }

      // 1. products beats everything else
      const e1 = await runWith({
        products: true,
        journalRefs: true,
        journalBody: true,
        caseStudies: true,
        authors: true,
      })
      expect(e1.status).toBe(400)
      expect(e1.message).toContain('X-MILO PRO BIB')

      // 2. journal-posts hero/share beats journal body, case-studies, authors
      const e2 = await runWith({
        journalRefs: true,
        journalBody: true,
        caseStudies: true,
        authors: true,
      })
      expect(e2.status).toBe(400)
      expect(e2.message).toContain('Hero Post')

      // 3. journal-posts body beats case-studies and authors
      const e3 = await runWith({
        journalBody: true,
        caseStudies: true,
        authors: true,
      })
      expect(e3.status).toBe(400)
      expect(e3.message).toContain('Body Post')

      // 4. case-studies beats authors
      const e4 = await runWith({
        caseStudies: true,
        authors: true,
      })
      expect(e4.status).toBe(400)
      expect(e4.message).toContain('Case Study One')
    })
  })
})

describe('RawUploads.beforeValidate', () => {
  it('⚠️ skips the GLB checks when the write carries no filename', () => {
    /*
     * THE ROBOT'S OWN WRITES. Its status/report/resultGlb updates carry no filename; if
     * they were validated they would be rejected as "not a GLB" and the shrink pipeline
     * could never report back. That guard is one `if` and nothing tested it.
     */
    const req = reqWith()
    expect(
      rawValidate({ data: { status: 'failed', report: 'something broke' }, req }),
    ).toBeDefined()
    expect(req.payload.logger.warn).not.toHaveBeenCalled()
  })

  it('warns about a missing extension but never repairs it', () => {
    /*
     * Repairing the name here would desync the R2 key, which was set at multipart-init
     * from the ORIGINAL name. The record would then point at an object that is not
     * there — the exact failure the beforeChange hook below exists to catch.
     */
    const req = reqWith()
    const data = { filename: 'MinecutMotion', mimeType: 'model/gltf-binary', filesize: 10 }

    const result = rawValidate({ data, req }) as Record<string, unknown>

    expect(req.payload.logger.warn).toHaveBeenCalledOnce()
    expect(result.filename).toBe('MinecutMotion')
  })

  it('rejects a CLO project file, which is not a garment', () => {
    expect(() =>
      rawValidate({
        data: { filename: 'garment.zprj', mimeType: 'application/octet-stream', filesize: 10 },
        req: reqWith(),
      }),
    ).toThrow(/\.zprj/)
  })
})

describe('RawUploads.beforeChange — did the bytes actually arrive?', () => {
  const create = (data: Record<string, unknown>, req = reqWith()) =>
    rawChange({ data, operation: 'create', req })

  it('accepts an upload whose object IS in the ingest bucket', async () => {
    head.mockResolvedValue({ size: 1000 })
    await expect(create({ filename: 'x.glb', prefix: 'raw/2026' })).resolves.toBeDefined()
    expect(head).toHaveBeenCalledWith('raw/2026/x.glb')
  })

  it('⚠️ REFUSES one whose object is missing, in words the owner can act on', async () => {
    /*
     * Payload does NOT check this. With clientUploads the browser puts the file in R2
     * first and the document is created afterwards from client metadata — and a 404 when
     * fetching it back is treated as SUCCESS, producing a record with a correct-looking
     * name and size pointing at nothing. That happened on 2026-07-27 with a 382 MB
     * export, surfacing minutes later as an opaque shrink failure.
     */
    head.mockResolvedValue(null)
    const req = reqWith()

    const error = (await create({ filename: 'x.glb', prefix: 'raw' }, req).catch(
      (e: unknown) => e,
    )) as Error

    expect(error.message).toContain('did not finish uploading')
    expect(error.message).toContain('Nothing was saved')
    // MUST be an APIError, or Payload shows "Something went wrong." — which is exactly
    // what happened on this guard's first live test, costing a diagnostic round-trip.
    expect((error as { status?: number }).status).toBe(400)
    expect(req.payload.logger.error).toHaveBeenCalledOnce()
  })

  it('finds a browser upload in its per-upload folder (Payload 3.94; refused live on 1 Dec 2026)', async () => {
    /*
     * The production shape: Payload's create sets `_objectKey` from the upload before any
     * hook runs, and the storage plugin put the bytes at `<_objectKey>/<filename>`. The
     * bucket holds ONLY that key, as R2 did on 1 Dec 2026, when this check asked for
     * `X-MILO PRO SKIN-SUIT.glb` and turned a complete 35 MB export away.
     */
    const stored = `${OBJECT_KEY_1_DEC}/X-MILO PRO SKIN-SUIT.glb`
    head.mockImplementation(async (key: string) => (key === stored ? { size: 35_330_244 } : null))

    await expect(
      create({ filename: 'X-MILO PRO SKIN-SUIT.glb', prefix: '', _objectKey: OBJECT_KEY_1_DEC }),
    ).resolves.toBeDefined()
    expect(head).toHaveBeenCalledWith(stored)
  })

  it('still refuses a browser upload whose per-upload folder is empty', async () => {
    head.mockResolvedValue(null)
    await expect(
      create({ filename: 'x.glb', prefix: '', _objectKey: OBJECT_KEY_1_DEC }),
    ).rejects.toThrow(/did not finish uploading/)
  })

  it('treats a head() that throws as missing, rather than letting it through', async () => {
    head.mockRejectedValue(new Error('R2 unavailable'))
    await expect(create({ filename: 'x.glb', prefix: 'raw' })).rejects.toThrow(
      /did not finish uploading/,
    )
  })

  it('only runs on create, so the robot can update the record afterwards', async () => {
    const result = await rawChange({
      data: { filename: 'x.glb', status: 'done' },
      operation: 'update',
      req: reqWith(),
    })
    expect(result).toBeDefined()
    expect(head).not.toHaveBeenCalled()
  })

  it('no-ops without the R2 binding, so local dev is not blocked', async () => {
    vi.mocked(getCloudflareContext).mockResolvedValue({ env: {} } as never)
    await expect(create({ filename: 'x.glb', prefix: 'raw' })).resolves.toBeDefined()
    expect(head).not.toHaveBeenCalled()
  })

  it('survives getCloudflareContext throwing entirely', async () => {
    vi.mocked(getCloudflareContext).mockRejectedValue(new Error('no context'))
    await expect(create({ filename: 'x.glb', prefix: 'raw' })).resolves.toBeDefined()
  })
})

/**
 * The Retry tick-box (fix plan Rank 12, audits Q-07 and CI-01). Every case asserts what
 * reached the queue: nothing, or exactly one job. A test that only checked the report text
 * could pass while a duplicate run was still being enqueued underneath it.
 */
describe('RawUploads.afterChange — Retry only when it can work', () => {
  const send = vi.fn(async (_message: Record<string, unknown>) => {})
  const update = vi.fn(async (_args: Record<string, unknown>) => ({}))
  const firstUpdate = () => (update.mock.calls[0]?.[0] ?? {}) as { data?: Record<string, unknown> }
  const reqFor = () => ({ payload: { logger: logger(), update, find: makeFind([]) } })
  const row = (over: Record<string, unknown>) => ({
    id: 9,
    filename: 'X-MILO PRO BIB.glb',
    prefix: 'uploads',
    filesize: 59_555_468,
    status: 'failed',
    retry: true,
    ...over,
  })

  beforeEach(() => {
    send.mockClear()
    update.mockClear()
    head.mockReset()
    vi.mocked(getCloudflareContext).mockResolvedValue({
      env: { R2_INGEST: { head }, SHRINK_QUEUE: { send } },
    } as never)
  })

  it('exists, so a Payload shape change cannot silently empty this block', () => {
    expect(typeof rawAfterChange).toBe('function')
  })

  it('ticking Retry while the upload is still PROCESSING enqueues nothing and un-ticks the box (Q-07)', async () => {
    await rawAfterChange({
      doc: row({ status: 'processing' }),
      previousDoc: row({ status: 'processing', retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    expect(send).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]?.[0]).toMatchObject({
      data: { retry: false },
      context: { skipShrinkEnqueue: true },
    })
    expect(head).not.toHaveBeenCalled()
  })

  it('ticking Retry while QUEUED is refused the same way', async () => {
    await rawAfterChange({
      doc: row({ status: 'queued' }),
      previousDoc: row({ status: 'queued', retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    expect(send).not.toHaveBeenCalled()
  })

  it('a retry on a FAILED row whose file has expired says re-upload and enqueues nothing (CI-01)', async () => {
    head.mockResolvedValue(null)
    await rawAfterChange({
      doc: row({}),
      previousDoc: row({ retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    expect(head).toHaveBeenCalledWith('uploads/X-MILO PRO BIB.glb')
    expect(send).not.toHaveBeenCalled()
    const written = firstUpdate()
    expect(written.data).toMatchObject({ retry: false, status: 'failed' })
    expect(String(written.data?.report)).toMatch(/expired from the upload store/)
    expect(String(written.data?.report)).toMatch(/Upload the CLO export again/)
  })

  it('a retry on a FAILED row whose file is still there enqueues exactly one job and resets the row', async () => {
    head.mockResolvedValue({ size: 59_555_468 })
    await rawAfterChange({
      doc: row({}),
      previousDoc: row({ retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      rawUploadId: 9,
      filename: 'X-MILO PRO BIB.glb',
      prefix: 'uploads',
    })
    expect(update.mock.calls[0]?.[0]).toMatchObject({ data: { retry: false, status: 'queued' } })
  })

  it("tells the robot the file's exact key, per-upload folder included (1 Dec 2026)", async () => {
    // A browser upload since Payload 3.94: the robot used to read `prefix/filename` and would
    // have found nothing, the same miss as the arrival check.
    const stored = `${OBJECT_KEY_1_DEC}/X-MILO PRO BIB.glb`
    head.mockImplementation(async (key: string) => (key === stored ? { size: 59_555_468 } : null))
    await rawAfterChange({
      doc: row({ prefix: '', _objectKey: OBJECT_KEY_1_DEC }),
      previousDoc: row({ prefix: '', _objectKey: OBJECT_KEY_1_DEC, retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    // The retry's own existence check found it there, so the row was not marked expired…
    expect(head).toHaveBeenCalledWith(stored)
    // …and the job carries that key for the robot.
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[0]).toMatchObject({ rawKey: stored })
  })

  it('an upload with no per-upload folder (made before Payload 3.94) keeps prefix/filename', async () => {
    await rawAfterChange({
      doc: row({ status: 'queued', retry: false }),
      previousDoc: undefined,
      operation: 'create',
      req: reqFor(),
      context: {},
    })
    expect(send.mock.calls[0]?.[0]).toMatchObject({ rawKey: 'uploads/X-MILO PRO BIB.glb' })
  })

  it('a retry on a READY row is allowed too — re-running a finished garment after a pipeline fix', async () => {
    head.mockResolvedValue({ size: 1 })
    await rawAfterChange({
      doc: row({ status: 'ready' }),
      previousDoc: row({ status: 'ready', retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('a fresh upload enqueues without the existence check (beforeChange already made it)', async () => {
    await rawAfterChange({
      doc: row({ status: 'queued', retry: false }),
      previousDoc: undefined,
      operation: 'create',
      req: reqFor(),
      context: {},
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(head).not.toHaveBeenCalled()
  })

  it("the robot's own status patches never enqueue", async () => {
    await rawAfterChange({
      doc: row({ status: 'ready', retry: false }),
      previousDoc: row({ status: 'processing', retry: false }),
      operation: 'update',
      req: reqFor(),
      context: {},
    })
    expect(send).not.toHaveBeenCalled()
  })
})

describe('Media image verification on new or replacement models', () => {
  const data = { filename: 'garment.glb', mimeType: 'model/gltf-binary', filesize: 1024 }
  it('refuses a metadata-only create instead of trusting a supplied pass flag', () => {
    expect(() =>
      mediaValidate({
        data: { ...data, textureCheck: { ok: true } },
        req: reqWith(),
        operation: 'create',
      }),
    ).toThrow('bytes are missing')
  })
  it('inspects replacement bytes even on update and refuses an unreadable container', () => {
    expect(() =>
      mediaValidate({
        data,
        req: { ...reqWith(), file: { name: 'garment.glb', data: Buffer.from('not a model') } },
        operation: 'update',
      }),
    ).toThrow('not saved')
  })
  it('leaves existing metadata-only updates usable', () => {
    expect(mediaValidate({ data, req: reqWith(), operation: 'update' })).toBeDefined()
  })
  it('accepts an inspectable untextured GLB without changing existing references', () => {
    const json = Buffer.from('{"asset":{"version":"2.0"}}'.padEnd(28))
    const header = Buffer.alloc(20)
    header.writeUInt32LE(0x46546c67, 0)
    header.writeUInt32LE(2, 4)
    header.writeUInt32LE(20 + json.length, 8)
    header.writeUInt32LE(json.length, 12)
    header.writeUInt32LE(0x4e4f534a, 16)
    const file = { name: 'garment.glb', data: Buffer.concat([header, json]) }
    expect(mediaValidate({ data, req: { ...reqWith(), file }, operation: 'create' })).toBeDefined()
  })
})
