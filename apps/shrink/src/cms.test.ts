import {
  MEDIA_CONTENT_REFERENCES as SHARED_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT as SHARED_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES as SHARED_GLOBAL_REFERENCES,
  MEDIA_REFERENCE_PATHS as SHARED_REFERENCE_PATHS,
} from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import {
  CMS_TIMEOUT_MS,
  MEDIA_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES,
  MEDIA_REFERENCE_PATHS,
  cmsFetch as cmsFetchWithTimeout,
  isMediaReferenced,
} from './cms'

/**
 * `isMediaReferenced` is the guard in front of an irreversible DELETE against
 * production media. Its only job is to be wrong in the safe direction, so that
 * is what these test: every failure mode has to answer "still referenced".
 *
 * The shrink Worker had no tests at all before this. That was defensible while
 * it only created things; it stopped being defensible the moment it could
 * delete one.
 */

type FetchStub = (path: string) => { status?: number; body?: unknown } | Error

/** Minimal Env with a CMS service binding driven by a per-path stub. */
function envWith(stub: FetchStub) {
  const calls: string[] = []
  return {
    calls,
    env: {
      CMS: {
        fetch: (request: Request) => {
          const path = new URL(request.url).pathname + new URL(request.url).search
          calls.push(path)
          const result = stub(path)
          if (result instanceof Error) return Promise.reject(result)
          return Promise.resolve(
            new Response(JSON.stringify(result.body ?? {}), {
              status: result.status ?? 200,
              headers: { 'content-type': 'application/json' },
            }),
          )
        },
      },
      CMS_ORIGIN: 'https://cms.example',
      CMS_ROBOT_API_KEY: 'test-key',
    } as never,
  }
}

const nothingFound = { body: { totalDocs: 0 } }

describe('isMediaReferenced', () => {
  it('reports unreferenced only when BOTH collections come back empty', async () => {
    const { env } = envWith(() => nothingFound)
    expect(await isMediaReferenced(env, 7)).toBe(false)
  })

  it('reports referenced when a product uses it', async () => {
    const { env } = envWith((path) =>
      path.startsWith('/api/products') ? { body: { totalDocs: 1 } } : nothingFound,
    )
    expect(await isMediaReferenced(env, 7)).toBe(true)
  })

  it('reports referenced when another raw upload uses it', async () => {
    // The gap this closes: the Worker used to check products only, while
    // find-orphan-media.mjs checked raw uploads too. Two definitions of
    // "orphan", one of which deletes.
    const { env } = envWith((path) =>
      path.startsWith('/api/raw-uploads') ? { body: { totalDocs: 1 } } : nothingFound,
    )
    expect(await isMediaReferenced(env, 7)).toBe(true)
  })

  it('excludes the upload being processed, whose pointer has already moved', async () => {
    const { env, calls } = envWith(() => nothingFound)
    await isMediaReferenced(env, 7, 42)
    const uploadsCall = calls.find((c) => c.startsWith('/api/raw-uploads'))
    expect(uploadsCall).toContain('not_equals')
    expect(decodeURIComponent(uploadsCall!)).toContain('42')
  })

  it.each([
    ['a 500 from the CMS', { status: 500, body: {} }],
    ['a 401 from the CMS', { status: 401, body: {} }],
    ['a body with no totalDocs', { body: { docs: [] } }],
    ['a body that is not an object', { body: 'nope' }],
  ])('assumes referenced on %s', async (_label, response) => {
    for (const failing of ['/api/products', '/api/raw-uploads']) {
      const { env } = envWith((path) => (path.startsWith(failing) ? response : nothingFound))
      expect(await isMediaReferenced(env, 7)).toBe(true)
    }
  })

  it('assumes referenced when the request throws outright', async () => {
    const { env } = envWith(() => new Error('network down'))
    expect(await isMediaReferenced(env, 7)).toBe(true)
  })

  it('re-exports the canonical media reference registries from @run-apparel/shared', () => {
    expect(MEDIA_REFERENCE_PATHS).toBe(SHARED_REFERENCE_PATHS)
    expect(MEDIA_CONTENT_REFERENCES).toBe(SHARED_CONTENT_REFERENCES)
    expect(MEDIA_CONTENT_RICH_TEXT).toBe(SHARED_CONTENT_RICH_TEXT)
    expect(MEDIA_GLOBAL_REFERENCES).toBe(SHARED_GLOBAL_REFERENCES)
  })

  it('queries every field that can point at Media', async () => {
    // A Media relationship added to a collection without being added here would
    // make the reaper treat a live asset as an orphan.
    const { env, calls } = envWith(() => nothingFound)
    await isMediaReferenced(env, 7)
    const productsCall = decodeURIComponent(calls.find((c) => c.startsWith('/api/products'))!)
    expect(MEDIA_REFERENCE_PATHS).toHaveLength(6)
    for (const path of MEDIA_REFERENCE_PATHS) {
      expect(productsCall).toContain(path)
    }
  })

  describe('the globals (the site logo, 2026-10-24)', () => {
    const settings =
      (body: unknown, status = 200) =>
      (path: string) =>
        path.startsWith('/api/globals/site-settings') ? { status, body } : nothingFound

    it('reports referenced when the site logo is this file, as a bare id', async () => {
      const { env } = envWith(settings({ logo: 7 }))
      expect(await isMediaReferenced(env, 7)).toBe(true)
    })

    it('reports referenced when the logo came back populated, as an object', async () => {
      const { env } = envWith(settings({ logo: { id: 7 } }))
      expect(await isMediaReferenced(env, '7')).toBe(true)
    })

    it('does not count a different logo, or an empty picker', async () => {
      for (const body of [{ logo: 8 }, { logo: null }, {}]) {
        const { env } = envWith(settings(body))
        expect(await isMediaReferenced(env, 7)).toBe(false)
      }
    })

    it.each([
      ['a 500', 500, {}],
      ['a 403', 403, {}],
      ['a body that is not an object', 200, 'nope'],
      ['a body that is a list', 200, []],
    ])('assumes referenced on %s from the global', async (_label, status, body) => {
      const { env } = envWith(settings(body, status))
      expect(await isMediaReferenced(env, 7)).toBe(true)
    })

    it('assumes referenced when the global request throws', async () => {
      const { env } = envWith((path) =>
        path.startsWith('/api/globals') ? new Error('network down') : nothingFound,
      )
      expect(await isMediaReferenced(env, 7)).toBe(true)
    })

    it('asks for every global it lists', async () => {
      const { env, calls } = envWith(() => nothingFound)
      await isMediaReferenced(env, 7)
      expect(calls.some((c) => c.startsWith('/api/globals/site-settings'))).toBe(true)
    })
  })

  describe('website content collections (journal-posts, case-studies, authors)', () => {
    it.each([
      ['journal-posts', '/api/journal-posts?limit=1'],
      ['case-studies', '/api/case-studies?limit=1'],
      ['authors', '/api/authors?limit=1'],
    ])(
      'reports referenced when %s uses the media in a direct upload field',
      async (_label, prefix) => {
        const { env } = envWith((path) =>
          path.startsWith(prefix) ? { body: { totalDocs: 1 } } : nothingFound,
        )
        expect(await isMediaReferenced(env, 7)).toBe(true)
      },
    )

    it('queries journal-posts, case-studies (images with in), and authors fields', async () => {
      const { env, calls } = envWith(() => nothingFound)
      await isMediaReferenced(env, 7)

      const journalFieldCall = decodeURIComponent(
        calls.find((c) => c.startsWith('/api/journal-posts?limit=1'))!,
      )
      expect(journalFieldCall).toContain('heroImage][equals]=7')
      expect(journalFieldCall).toContain('shareImage][equals]=7')

      const caseStudyCall = decodeURIComponent(
        calls.find((c) => c.startsWith('/api/case-studies?limit=1'))!,
      )
      expect(caseStudyCall).toContain('images][in]=7')
      expect(caseStudyCall).toContain('shareImage][equals]=7')

      const authorCall = decodeURIComponent(
        calls.find((c) => c.startsWith('/api/authors?limit=1'))!,
      )
      expect(authorCall).toContain('photo][equals]=7')
    })

    it('reports referenced when a journal post embeds the media in rich-text body (bare id or object)', async () => {
      for (const value of [7, { id: '7' }]) {
        const { env } = envWith((path) =>
          path.startsWith('/api/journal-posts?limit=100')
            ? {
                body: {
                  totalDocs: 1,
                  hasNextPage: false,
                  docs: [
                    {
                      id: 10,
                      body: {
                        root: {
                          children: [
                            {
                              type: 'paragraph',
                              children: [{ type: 'upload', relationTo: 'media', value }],
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
              }
            : nothingFound,
        )
        expect(await isMediaReferenced(env, 7)).toBe(true)
      }
    })

    it('paginates journal-posts rich-text body across pages and ignores unrelated uploads', async () => {
      const { env, calls } = envWith((path) => {
        if (path.startsWith('/api/journal-posts?limit=100') && path.includes('page=1')) {
          return {
            body: {
              totalDocs: 2,
              hasNextPage: true,
              docs: [
                {
                  id: 1,
                  body: {
                    root: {
                      children: [
                        { type: 'upload', relationTo: 'media', value: 99 },
                        { type: 'upload', relationTo: 'other', value: 7 },
                      ],
                    },
                  },
                },
              ],
            },
          }
        }
        if (path.startsWith('/api/journal-posts?limit=100') && path.includes('page=2')) {
          return {
            body: {
              totalDocs: 2,
              hasNextPage: false,
              docs: [
                {
                  id: 2,
                  body: {
                    root: {
                      children: [{ type: 'upload', relationTo: 'media', value: 7 }],
                    },
                  },
                },
              ],
            },
          }
        }
        return nothingFound
      })
      expect(await isMediaReferenced(env, 7)).toBe(true)
      expect(calls.some((c) => c.includes('/api/journal-posts?limit=100&depth=0&page=2'))).toBe(
        true,
      )
    })

    it('returns false when journal posts have empty or unrelated rich-text bodies', async () => {
      const { env } = envWith((path) =>
        path.startsWith('/api/journal-posts?limit=100')
          ? {
              body: {
                totalDocs: 2,
                hasNextPage: false,
                docs: [
                  { id: 1, body: null },
                  {
                    id: 2,
                    body: {
                      root: {
                        children: [{ type: 'upload', relationTo: 'media', value: 99 }],
                      },
                    },
                  },
                ],
              },
            }
          : nothingFound,
      )
      expect(await isMediaReferenced(env, 7)).toBe(false)
    })

    it('fails safe when rich-text pagination exceeds the page cap', async () => {
      const { env } = envWith((path) =>
        path.startsWith('/api/journal-posts?limit=100')
          ? { body: { totalDocs: 9999, hasNextPage: true, docs: [] } }
          : nothingFound,
      )
      expect(await isMediaReferenced(env, 7)).toBe(true)
    })

    it.each([
      ['a 500 on content collection', { status: 500, body: {} }],
      ['a 403 on content collection', { status: 403, body: {} }],
      ['an unexpected payload shape', { body: 'nope' }],
      ['a missing docs array when totalDocs > 0', { body: { totalDocs: 2 } }],
    ])('fails safe on %s', async (_label, response) => {
      for (const failing of [
        '/api/journal-posts?limit=1&',
        '/api/journal-posts?limit=100',
        '/api/case-studies',
        '/api/authors',
      ]) {
        const { env } = envWith((path) => (path.startsWith(failing) ? response : nothingFound))
        expect(await isMediaReferenced(env, 7)).toBe(true)
      }
    })

    it('fails safe when a rich-text docs array contains a non-object entry', async () => {
      const { env } = envWith((path) =>
        path.startsWith('/api/journal-posts?limit=100')
          ? { body: { totalDocs: 1, hasNextPage: false, docs: [null] } }
          : nothingFound,
      )
      expect(await isMediaReferenced(env, 7)).toBe(true)
    })

    it('fails safe when a content collection request throws', async () => {
      for (const failing of ['/api/journal-posts?limit=100', '/api/case-studies', '/api/authors']) {
        const { env } = envWith((path) =>
          path.startsWith(failing) ? new Error('network down') : nothingFound,
        )
        expect(await isMediaReferenced(env, 7)).toBe(true)
      }
    })
  })

  it('sends the robot API key', async () => {
    const seen: string[] = []
    const env = {
      CMS: {
        fetch: (request: Request) => {
          seen.push(request.headers.get('Authorization') ?? '')
          return Promise.resolve(new Response(JSON.stringify({ totalDocs: 0 })))
        },
      },
      CMS_ORIGIN: 'https://cms.example',
      CMS_ROBOT_API_KEY: 'secret',
    } as never
    await isMediaReferenced(env, 7)
    expect(seen.every((h) => h === 'users API-Key secret')).toBe(true)
  })
})

/**
 * A stalled CMS write aborts INSIDE the Worker (fix plan Rank 12, audit Q-03). Until
 * 2026-09-03 the container fetch was the only outbound call with a timeout; a CMS call
 * that never answered was killed only by the queue's 15-minute ceiling, which reports
 * nothing. Two transports are tried: one that honours the request's AbortSignal, and one
 * that ignores it entirely and never settles — the Worker must move on in both cases.
 */
describe('cmsFetch — every CMS call has a timeout', () => {
  const env = (fetch: (req: Request) => Promise<Response>) => ({
    CMS: { fetch },
    CMS_ORIGIN: 'https://cms.example',
    CMS_ROBOT_API_KEY: 'k',
    CMS_TIMEOUT_MS: '30',
  })

  it('rejects, naming the call, when the transport honours the abort', async () => {
    const stalled = env(
      (req) =>
        new Promise<Response>((_, reject) => {
          req.signal.addEventListener('abort', () => reject(req.signal.reason))
        }),
    )
    const started = Date.now()
    await expect(
      cmsFetchWithTimeout(stalled, '/api/raw-uploads/12', { method: 'PATCH' }),
    ).rejects.toThrow(/did not answer within 0s: PATCH \/api\/raw-uploads\/12/)
    expect(Date.now() - started).toBeLessThan(2_000)
  })

  it('rejects even when the transport IGNORES the signal and never settles', async () => {
    const black_hole = env(() => new Promise<Response>(() => {}))
    const started = Date.now()
    await expect(cmsFetchWithTimeout(black_hole, '/api/media', { method: 'POST' })).rejects.toThrow(
      /did not answer within/,
    )
    expect(Date.now() - started).toBeLessThan(2_000)
  })

  it('passes a prompt answer straight through, and sends the timeout on the request', async () => {
    let seen: Request | undefined
    const prompt = env(async (req) => {
      seen = req
      return new Response('ok', { status: 200 })
    })
    const res = await cmsFetchWithTimeout(prompt, '/api/products/1', { method: 'GET' })
    expect(res.status).toBe(200)
    expect(seen?.signal).toBeInstanceOf(AbortSignal)
    expect(seen?.signal.aborted).toBe(false)
  })

  it('defaults to two minutes when the override is absent or nonsense', async () => {
    expect(CMS_TIMEOUT_MS).toBe(120_000)
    const nonsense = { ...env(async () => new Response('ok')), CMS_TIMEOUT_MS: 'soon' }
    await expect(
      cmsFetchWithTimeout(nonsense, '/api/x', { method: 'GET' }),
    ).resolves.toBeInstanceOf(Response)
  })

  it('passes a transport failure through as itself, not as a timeout', async () => {
    const broken = env(async () => {
      throw new Error('socket hang up')
    })
    await expect(cmsFetchWithTimeout(broken, '/api/x', { method: 'GET' })).rejects.toThrow(
      'socket hang up',
    )
  })

  it('a caller’s own already-aborted signal is refused up front', async () => {
    const never = env(() => new Promise<Response>(() => {}))
    const controller = new AbortController()
    controller.abort()
    await expect(
      cmsFetchWithTimeout(never, '/api/x', { method: 'GET', signal: controller.signal }),
    ).rejects.toThrow(/did not answer/)
  })
})
