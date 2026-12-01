/**
 * THE CLEAN-UP OF SUPERSEDED PAGE COPIES (R2 budget breach of 30 Nov 2026, owner's choices 1 Dec 2026:
 * the front door, hourly; keep the previous build too; report first, delete only after his yes).
 *
 * WHY. Every website build writes its own copy of each page into the three page-copy buckets
 * (pageCopy.mjs copyKey: `pages/<host>/<build>/<content version>/<path>`), and a build's copies
 * are never read again once the next build is live. About 10 builds a day reached the site on
 * 29–30 Nov, so the 8-day lifecycle rule let about 50 of them stack up. Measured 1 Dec 2026 before 06:30
 * UTC by a full listing of each bucket (Cloudflare API `GET /accounts/{id}/r2/buckets/{bucket}/objects`,
 * 9 calls a bucket, summed by `pages/<host>/<name>`): each bucket held 8,837 or 8,838 objects and
 * 1.122 GB, of which the live build (23.6 MB) and the live garment-data shape (3.5 MB) were all the
 * site could still read. The account passed R2's
 * 10 GB free storage (weekly check, scripts/r2-budget-probe.mjs, run 46515812948: 10.20 GB).
 *
 * WHAT IS KEPT, per bucket:
 *   - every group whose name is not a build or a data shape (a key named by a deploy's version id
 *     when KV `page-store-build` = `per-deploy`, anything this file does not recognise): the
 *     lifecycle rule still removes those after 8 days, as before;
 *   - the live builds: BOTH Workers' (the site-only Worker draws the pages; the CMS Worker does
 *     when KV `front-door` = `full`), read from their own `/__site-build.txt` by the door;
 *   - the live garment-data shape (viewerApiCache.mjs VIEWER_DATA_SHAPE: the door is deployed
 *     from the same commit as the CMS Worker that draws the data);
 *   - the PREVIOUS groups: on each host, of each kind, the most recently written groups that are
 *     not live, ONE PER LIVE NAME of that kind (two Workers can each have a live build, and each
 *     has its own rollback target) PLUS ONE SPARE: a deploy whose pre-live checks wrote copies
 *     under its new build and then failed (ci.yml "Undo the staging") leaves a build that was
 *     never live as the newest one, and it must not push out the real rollback target (spec
 *     review, 1 Dec 2026). A rollback (`wrangler rollback`) or a deploy in progress still finds its
 *     copies. With one live build that is at most 2 builds and 2 shapes, about 55 MB a bucket.
 * Everything else that IS a build or a data shape is deleted.
 *
 * ⚠️ A MISSING COPY IS SAFE, A MISSING LIVE COPY IS SLOW. pageCopy.mjs reads a missing copy as "no
 * copy" and the page is drawn (1–3.7 s, docs/RUNBOOK.md "If first visits are slow right after a
 * deploy"). So when the live builds cannot be read, NOTHING is deleted.
 *
 * ⚠️ A LIST CAN STOP SHORT WITHOUT SAYING SO, UNLESS YOU READ `truncated`. R2's `list()` "may
 * return less" than 1,000 even when more remain (Workers API reference, read 1 Dec 2026), so
 * listAll pages on `truncated` + `cursor`, never on a page's length. Listing is Class A
 * (1,000,000 a month free); while each bucket holds under 1,000 objects one run is 3 calls, 2,160
 * a month, and even 10 calls a bucket would be 21,600 a month (CMS saves add content versions under
 * the live build until the 8-day lifecycle rule removes them). Delete is
 * free (`DeleteObject`, R2 pricing, read 1 Dec 2026); up to 1,000 keys go in one call.
 *
 * THE SWITCH, NO DEPLOY: KV `copy-cleanup` (SITE_CACHE) = `delete` deletes; anything else, a
 * missing key or a failed read only REPORTS what it would delete. Undo: delete the key.
 */

import { PER_DEPLOY, SITE_BUILD_PATTERN } from './pageCache.mjs'

/** KV key (SITE_CACHE) whose value `delete` lets the clean-up delete; otherwise it reports. */
export const CLEANUP_SWITCH_KEY = 'copy-cleanup'
export const CLEANUP_DELETES = 'delete'

/** A garment-data shape's name (viewerApiCache.mjs VIEWER_DATA_SHAPE). */
export const SHAPE_PATTERN = /^shape-[0-9a-f]{16}$/

/** Superseded groups kept beyond one per live name: room for a deploy that failed before going live. */
export const SPARE_PREVIOUS = 1

/** R2 deletes at most this many keys per call (Workers API reference, `delete`). */
export const DELETE_BATCH = 1000

/**
 * More objects than this in one bucket and the bucket is left alone: 50,000 is over five times what
 * the backlog of 1 Dec 2026 held (8,838 in the largest bucket), so something is wrong and deleting would be a guess.
 */
export const MAX_LISTED_OBJECTS = 50_000

/**
 * A loop guard, not a size limit: R2 may answer with pages far shorter than 1,000, so the size
 * limit above counts objects, never calls.
 */
export const MAX_LIST_CALLS = 1000

/**
 * Which group a key belongs to, or null for a key that is not a page copy.
 * @param {string} key
 * @returns {{ host: string, name: string, kind: 'build' | 'shape' | 'other' } | null}
 */
export function copyGroup(key) {
  const [root, host, encoded] = key.split('/')
  if (root !== 'pages' || !host || !encoded) return null
  let name
  try {
    name = decodeURIComponent(encoded)
  } catch {
    return { host, name: encoded, kind: 'other' }
  }
  const kind = SITE_BUILD_PATTERN.test(name)
    ? 'build'
    : SHAPE_PATTERN.test(name)
      ? 'shape'
      : 'other'
  return { host, name, kind }
}

/**
 * Every object in the bucket, paged on `truncated` + `cursor`. Throws past MAX_LISTED_OBJECTS or
 * MAX_LIST_CALLS, or when R2 says "truncated" without a cursor: a partial list must never decide
 * what is deleted.
 *
 * @param {{ list: (options: object) => Promise<{ objects: Array<{ key: string, size: number, uploaded: Date | string }>, truncated: boolean, cursor?: string }> }} bucket
 * @returns {Promise<{ objects: Array<{ key: string, size: number, uploaded: number }>, calls: number }>}
 */
export async function listAll(bucket) {
  const objects = []
  let cursor
  let calls = 0
  for (;;) {
    if (calls >= MAX_LIST_CALLS) throw new Error(`more than ${MAX_LIST_CALLS} list calls`)
    if (objects.length > MAX_LISTED_OBJECTS) {
      throw new Error(`more than ${MAX_LISTED_OBJECTS} objects`)
    }
    const page = await bucket.list({ limit: 1000, ...(cursor ? { cursor } : {}) })
    calls++
    for (const { key, size, uploaded } of page.objects) {
      objects.push({ key, size, uploaded: new Date(uploaded).getTime() })
    }
    if (!page.truncated) return { objects, calls }
    if (!page.cursor) throw new Error('list said truncated but gave no cursor')
    cursor = page.cursor
  }
}

/**
 * What to delete from one bucket's objects. Pure: the tests drive it with planted objects.
 *
 * @param {Array<{ key: string, size: number, uploaded: number }>} objects
 * @param {Set<string>} live the live builds' names and the live data shape
 * @returns {{ deleteKeys: string[], deleteBytes: number, deletedGroups: number, kept: string[] }}
 */
export function planCleanup(objects, live) {
  /** @type {Map<string, { host: string, name: string, kind: string, keys: string[], bytes: number, newest: number }>} */
  const groups = new Map()
  for (const object of objects) {
    const group = copyGroup(object.key)
    if (!group || group.kind === 'other') continue
    const id = `${group.host}/${group.name}`
    const entry = groups.get(id) ?? { ...group, keys: [], bytes: 0, newest: 0 }
    entry.keys.push(object.key)
    entry.bytes += object.size
    entry.newest = Math.max(entry.newest, object.uploaded)
    groups.set(id, entry)
  }
  // The most recently written groups of each kind on each host that are not live: one for each live
  // name of that kind (each Worker's rollback target), plus SPARE_PREVIOUS (see the note above).
  const liveCount = {
    build: [...live].filter((name) => SITE_BUILD_PATTERN.test(name)).length,
    shape: [...live].filter((name) => SHAPE_PATTERN.test(name)).length,
  }
  /** @type {Map<string, Array<{ name: string, newest: number }>>} */
  const superseded = new Map()
  for (const entry of groups.values()) {
    if (live.has(entry.name)) continue
    const slot = `${entry.host}/${entry.kind}`
    superseded.set(slot, [...(superseded.get(slot) ?? []), entry])
  }
  const keptNames = new Set()
  for (const entries of superseded.values()) {
    const keep = liveCount[entries[0].kind] + SPARE_PREVIOUS
    entries.sort((a, b) => b.newest - a.newest)
    for (const entry of entries.slice(0, keep)) keptNames.add(entry.name)
  }
  const deleteKeys = []
  let deleteBytes = 0
  let deletedGroups = 0
  const kept = []
  for (const entry of groups.values()) {
    if (live.has(entry.name) || keptNames.has(entry.name)) {
      kept.push(entry.name)
      continue
    }
    deleteKeys.push(...entry.keys)
    deleteBytes += entry.bytes
    deletedGroups++
  }
  return { deleteKeys, deleteBytes, deletedGroups, kept: kept.sort() }
}

/**
 * The names that must be kept, or null when they cannot be trusted. Each read is a build-name file
 * (`/__site-build.txt`) answer, which siteBuild.mjs writes as a build's name or exactly
 * `per-deploy` (that Worker keys by its version id, which this file never deletes). ANYTHING ELSE
 * is null: a failed read, an empty file, an HTML page, a name in a shape this file does not know.
 * Dropping such an answer would leave that Worker's live build unprotected (spec review, 1 Dec 2026).
 *
 * @param {Array<string | null>} buildReads the two Workers' files, trimmed; null for a failed read
 * @param {string} shape VIEWER_DATA_SHAPE
 * @returns {Set<string> | null}
 */
export function liveNames(buildReads, shape) {
  if (buildReads.length === 0) return null
  const understood = (text) => text === PER_DEPLOY || SITE_BUILD_PATTERN.test(text ?? '')
  if (!buildReads.every(understood)) return null
  const builds = buildReads.filter((text) => SITE_BUILD_PATTERN.test(text))
  if (builds.length === 0 || !SHAPE_PATTERN.test(shape)) return null
  return new Set([...builds, shape])
}

/**
 * One run over every page-copy bucket. Never throws; returns one line per bucket for the log
 * (names of builds are public: every page sends its own in `Server-Timing`).
 *
 * @param {Array<{ name: string, bucket: any }>} buckets pageCopy.mjs copyBuckets(env)
 * @param {Set<string> | null} live liveNames(...)
 * @param {boolean} deletes the switch said `delete`
 */
export async function runCopyCleanup(buckets, live, deletes) {
  if (!live) return [{ copyCleanup: 'skipped', reason: 'live builds unknown' }]
  const lines = []
  for (const { name, bucket } of buckets) {
    try {
      const { objects, calls } = await listAll(bucket)
      const plan = planCleanup(objects, live)
      if (deletes) {
        for (let at = 0; at < plan.deleteKeys.length; at += DELETE_BATCH) {
          await bucket.delete(plan.deleteKeys.slice(at, at + DELETE_BATCH))
        }
      }
      lines.push({
        copyCleanup: deletes ? 'deleted' : 'report',
        bucket: name,
        listed: objects.length,
        listCalls: calls,
        groups: plan.deletedGroups,
        objects: plan.deleteKeys.length,
        mb: Math.round(plan.deleteBytes / 1e5) / 10,
        kept: plan.kept,
      })
    } catch (error) {
      lines.push({ copyCleanup: 'failed', bucket: name, reason: String(error?.message ?? error) })
    }
  }
  return lines
}
