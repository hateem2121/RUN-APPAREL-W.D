/**
 * CMS access for the shrink service, and the one definition of "is this Media
 * document still in use".
 *
 * SEPARATE FROM index.ts ON PURPOSE. The Worker entry imports the
 * `cloudflare:workers` runtime module (through `@cloudflare/containers` until
 * 9 Dec 2026), which only workerd provides — so anything living there is testable
 * only through the stand-in that vitest.config.ts aliases in, never directly. The reference check guards an
 * irreversible DELETE against production media, which makes it the last thing
 * in this service that should be hard to test.
 */

import {
  MEDIA_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES,
  MEDIA_HAS_MANY_CONTENT_FIELDS,
  MEDIA_REFERENCE_PATHS,
  hasRichTextMediaReference,
  matchesMediaId,
} from '@run-apparel/shared'

export {
  MEDIA_CONTENT_REFERENCES,
  MEDIA_CONTENT_RICH_TEXT,
  MEDIA_GLOBAL_REFERENCES,
  MEDIA_REFERENCE_PATHS,
}

/** Just the bindings CMS calls need, so callers can be stubbed in tests. */
export interface CmsEnv {
  CMS: { fetch: (request: Request) => Promise<Response> }
  CMS_ORIGIN: string
  CMS_ROBOT_API_KEY: string
  /** Optional override, in milliseconds, of `CMS_TIMEOUT_MS` — a var, so it needs no deploy. */
  CMS_TIMEOUT_MS?: string
}

/**
 * How long one CMS call may take before the Worker gives up on it (fix plan Rank 12,
 * audit Q-03). Until 2026-09-03 the container fetch was the ONLY outbound call with a
 * timeout; every CMS write — the 40 MB media upload, the status patches, the product
 * writes — could sit forever, and a stalled one was killed only by the queue's own
 * 15-minute ceiling, which reports nothing and retries into the same stall.
 *
 * Two minutes: the largest call streams a ≤ 40 MB model through the service binding into
 * R2, which takes seconds, and the container fetch already owns ten of the fifteen.
 */
export const CMS_TIMEOUT_MS = 120_000

function timeoutFor(env: CmsEnv): number {
  const raw = Number(env.CMS_TIMEOUT_MS)
  return Number.isFinite(raw) && raw > 0 ? raw : CMS_TIMEOUT_MS
}

/**
 * Fetch the CMS through the internal service binding with robot API-key auth.
 *
 * The timeout is enforced TWICE on purpose: the request carries an `AbortSignal`, so a
 * transport that honours it cancels the work, and the promise is raced against the same
 * signal, so the Worker moves on even if the transport ignores it. A timeout rejects with
 * an ordinary Error naming the call, which the queue treats as retryable — a stalled
 * CMS may well answer next time.
 */
export function cmsFetch(env: CmsEnv, path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `users API-Key ${env.CMS_ROBOT_API_KEY}`)
  const ms = timeoutFor(env)
  const signal = init.signal ?? AbortSignal.timeout(ms)
  const request = new Request(`${env.CMS_ORIGIN}${path}`, { ...init, headers, signal })
  return new Promise<Response>((resolve, reject) => {
    const method = init.method ?? 'GET'
    const onAbort = () =>
      reject(
        new Error(`The CMS did not answer within ${Math.round(ms / 1000)}s: ${method} ${path}`),
      )
    if (signal.aborted) return onAbort()
    signal.addEventListener('abort', onAbort, { once: true })
    env.CMS.fetch(request).then(
      (response) => {
        signal.removeEventListener('abort', onAbort)
        resolve(response)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        if (signal.aborted) onAbort()
        else reject(error)
      },
    )
  })
}

/** Safety cap on rich-text pagination so an unbounded collection fails safe instead of hanging. */
const MAX_RICH_TEXT_PAGES = 20

/**
 * Does a global point at this Media id? `'unknown'` on any doubt (HTTP error, a body that is not
 * an object), which the caller reads as "referenced". An empty picker (`null`, or no key) is a
 * real answer: nothing is picked.
 */
async function globalReferences(
  env: CmsEnv,
  mediaId: number | string,
): Promise<boolean | 'unknown'> {
  for (const [slug, paths] of Object.entries(MEDIA_GLOBAL_REFERENCES)) {
    try {
      const res = await cmsFetch(env, `/api/globals/${slug}?depth=0`, { method: 'GET' })
      if (!res.ok) return 'unknown'
      const doc = (await res.json()) as Record<string, unknown> | null
      if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) return 'unknown'
      for (const path of paths) {
        if (matchesMediaId(doc[path], mediaId)) return true
      }
    } catch {
      return 'unknown'
    }
  }
  return false
}

/** Count matching docs, treating anything unexpected as "cannot rule it out". */
async function countOrUnknown(env: CmsEnv, path: string): Promise<number | 'unknown'> {
  try {
    const res = await cmsFetch(env, path, { method: 'GET' })
    if (!res.ok) return 'unknown'
    const json = (await res.json()) as { totalDocs?: number }
    return typeof json?.totalDocs === 'number' ? json.totalDocs : 'unknown'
  } catch {
    return 'unknown'
  }
}

/**
 * Does any website content collection (`journal-posts`, `case-studies`, `authors`) point at
 * this Media id via a direct upload field? Fails safe (`'unknown'`) on any error.
 */
async function contentFieldReferences(
  env: CmsEnv,
  mediaId: number | string,
): Promise<boolean | 'unknown'> {
  const counts = await Promise.all(
    Object.entries(MEDIA_CONTENT_REFERENCES).map(([collection, paths]) => {
      const params = new URLSearchParams({ limit: '1', depth: '0' })
      paths.forEach((path, index) => {
        const operator = MEDIA_HAS_MANY_CONTENT_FIELDS.has(`${collection}.${path}`)
          ? 'in'
          : 'equals'
        params.set(`where[or][${index}][${path}][${operator}]`, String(mediaId))
      })
      return countOrUnknown(env, `/api/${collection}?${params.toString()}`)
    }),
  )
  if (counts.some((count) => count === 'unknown')) return 'unknown'
  return counts.some((count) => typeof count === 'number' && count > 0)
}

/**
 * Does any rich-text field (e.g. `journal-posts.body`) embed this Media id in a Lexical upload
 * node? Paginates up to `MAX_RICH_TEXT_PAGES` and fails safe (`'unknown'`) on any error,
 * unexpected payload shape, or unexamined remaining pages.
 */
async function contentRichTextReferences(
  env: CmsEnv,
  mediaId: number | string,
): Promise<boolean | 'unknown'> {
  for (const [collection, fields] of Object.entries(MEDIA_CONTENT_RICH_TEXT)) {
    for (let page = 1; page <= MAX_RICH_TEXT_PAGES; page++) {
      try {
        const res = await cmsFetch(env, `/api/${collection}?limit=100&depth=0&page=${page}`, {
          method: 'GET',
        })
        if (!res.ok) return 'unknown'
        const json = (await res.json()) as {
          docs?: unknown
          totalDocs?: unknown
          hasNextPage?: unknown
        } | null
        if (json === null || typeof json !== 'object' || Array.isArray(json)) return 'unknown'
        if (json.totalDocs === 0 && json.docs === undefined) break
        if (!Array.isArray(json.docs)) return 'unknown'
        for (const doc of json.docs) {
          if (doc === null || typeof doc !== 'object') return 'unknown'
          const record = doc as Record<string, unknown>
          for (const field of fields) {
            if (hasRichTextMediaReference(record[field], mediaId)) return true
          }
        }
        if (!json.hasNextPage) break
        if (page === MAX_RICH_TEXT_PAGES) return 'unknown'
      } catch {
        return 'unknown'
      }
    }
  }
  return false
}

/**
 * Is this Media doc used by anything?
 *
 * Checks products, other raw uploads, the globals (the site logo), AND the website content
 * collections (`journal-posts`, `case-studies`, `authors`, including `journal-posts.body`
 * rich-text upload nodes) — the same places scripts/find-orphan-media.mjs walks. One definition
 * of "orphan" that deletes and another that only reports would mean the automated path could
 * remove something the manual audit calls live.
 *
 * Fails SAFE: any error, any unexpected shape, and the answer is "yes, it is
 * referenced". Being wrong in that direction leaves a stale file in a bucket.
 * Being wrong the other way deletes a model off a published product page.
 */
export async function isMediaReferenced(
  env: CmsEnv,
  mediaId: number | string,
  /** The upload being processed — its own pointer has already been repointed. */
  exceptRawUploadId?: number | string,
): Promise<boolean> {
  const productParams = new URLSearchParams({ limit: '1', depth: '0' })
  MEDIA_REFERENCE_PATHS.forEach((path, index) => {
    productParams.set(`where[or][${index}][${path}][equals]`, String(mediaId))
  })

  const uploadParams = new URLSearchParams({ limit: '1', depth: '0' })
  uploadParams.set('where[and][0][resultGlb][equals]', String(mediaId))
  if (exceptRawUploadId != null) {
    uploadParams.set('where[and][1][id][not_equals]', String(exceptRawUploadId))
  }

  const [products, uploads, globals, contentFields, contentRichText] = await Promise.all([
    countOrUnknown(env, `/api/products?${productParams.toString()}`),
    countOrUnknown(env, `/api/raw-uploads?${uploadParams.toString()}`),
    globalReferences(env, mediaId),
    contentFieldReferences(env, mediaId),
    contentRichTextReferences(env, mediaId),
  ])

  if (
    products === 'unknown' ||
    uploads === 'unknown' ||
    globals === 'unknown' ||
    contentFields === 'unknown' ||
    contentRichText === 'unknown'
  ) {
    return true
  }
  return products > 0 || uploads > 0 || globals || contentFields || contentRichText
}
