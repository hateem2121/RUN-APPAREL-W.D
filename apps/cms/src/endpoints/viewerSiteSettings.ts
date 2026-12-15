import type { Payload, PayloadRequest } from 'payload'
import { spoilKeptRender } from '../../pageCache.mjs'
import { COPY_KEY_HEADER } from '../../pageCopy.mjs'
import { reportCaught } from '../lib/reportCaught'
import { contentVersionFromCopyKey } from './relatedGarments'

/**
 * Site-wide settings for `GET /api/public/viewer/*`, kept for a minute per isolate.
 *
 * ⚠️ NOT `lib/content.ts`'s `getSiteSettings`, though it reads the same global: that module is
 * `server-only`, which throws outside Next, and this file is loaded with the Payload config by
 * the CLI that runs the deploy's migrations (same reason as `relatedGarments.ts`).
 *
 * ⚠️ CAUGHT AND DEGRADED, NOT THROWN (Sentry CMS-A, CMS-E). D1 blocks reads during backup
 * exports (~11 s) and transient wobbles. An uncaught `findGlobal` rejection turned every cache
 * miss into an HTTP 500 even when the garment itself loaded. Catching here lets
 * `buildViewerResponse` populate `DEFAULT_SITE_SETTINGS` and `EMPTY_FOOTER`, while reporting to
 * Sentry under a stable label (`viewer.site-settings`) and spoiling the kept render so a
 * degraded answer never enters Workers Cache, R2 copies, or the in-process viewer cache.
 */

const TTL_MS = 60_000

let cached: {
  settings: Record<string, unknown>
  expires: number
  version: string | null
} | null = null

export interface ViewerSiteSettingsResult {
  settings: Record<string, unknown>
  degraded: boolean
}

/**
 * Read `site-settings` at `depth: 0`, cached per isolate for 60 s and keyed by the content
 * version from `COPY_KEY_HEADER`.
 *
 * `fresh`: true while `worker.mjs` is drawing a copy to keep (`drawingToKeep()`). When a
 * content version is present, multi-garment warmups reuse one D1 read for that version while a
 * CMS save (new version) or an unversioned draw still reads fresh from D1.
 *
 * On any D1 error: reports via `reportCaught('viewer.site-settings', err)` without awaiting,
 * marks the kept render spoiled, logs `err.cause`, never caches the failure, and returns
 * `{ settings: {}, degraded: true }`.
 */
export async function readViewerSiteSettings(
  payload: Payload,
  {
    fresh = false,
    req,
    contentVersion = null,
  }: { fresh?: boolean; req?: PayloadRequest; contentVersion?: string | null } = {},
): Promise<ViewerSiteSettingsResult> {
  const version =
    contentVersion ?? contentVersionFromCopyKey(req?.headers?.get?.(COPY_KEY_HEADER)) ?? null
  if (cached && cached.expires > Date.now()) {
    if (!fresh || (version !== null && cached.version === version)) {
      return { settings: cached.settings, degraded: false }
    }
  }
  try {
    const doc = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      ...(req ? { req } : {}),
    })
    const settings =
      doc && typeof doc === 'object' ? (doc as unknown as Record<string, unknown>) : {}
    cached = { settings, expires: Date.now() + TTL_MS, version }
    return { settings, degraded: false }
  } catch (err) {
    void reportCaught('viewer.site-settings', err)
    spoilKeptRender()
    console.error(
      '[public viewer] site-settings unavailable, using defaults:',
      err,
      // D1's own message travels as `cause` (Drizzle wraps it); the stack alone says nothing.
      err instanceof Error ? err.cause : undefined,
    )
    return { settings: {}, degraded: true }
  }
}

/** Tests only: forget the kept site-settings entry. */
export function __clearViewerSiteSettingsCache(): void {
  cached = null
}
