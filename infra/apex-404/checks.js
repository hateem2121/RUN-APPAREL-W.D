/**
 * The checks the link paths and the health address (health.js) share. Moved out of index.js
 * on 30 Nov 2026 so both ask exactly the same question; nothing here logs (health.js says
 * why a link path must not).
 */

import { DOCUMENTS, RETIRED_PATH_NAMES } from './documents.js'
import { validateManifest } from './manifest.js'

/**
 * Trim and lower-case a Worker secret for comparing it against the retired path names
 * and the other document's own secret. Never used against a request's candidate code —
 * that stays `codesMatch`'s job alone, unchanged (apps/cms/src/apexWorker.test.ts pins
 * its call site structurally).
 *
 * @param {string | undefined} secret
 * @returns {string | null}
 */
function normalisedSecret(secret) {
  if (typeof secret !== 'string') return null
  const trimmed = secret.trim().toLowerCase()
  return trimmed === '' ? null : trimmed
}

/**
 * ⚠️ THE WORD RULE (review Important 1, owner decision D18, 2026-09-15). Workers Caching
 * keys on path, not host (index.js header), and the four retired routes in wrangler.jsonc
 * match any suffix — so a code shaped like a retired path name, or shared between the two
 * documents, could be served from a cache entry the retired route still matches, or from
 * the other document's host. Checked against the deployed secret itself, never the request.
 * The prefix check runs whenever this document HAS a secret; only the equals-check needs
 * `other` (re-review, New Breakage, 2026-09-15). The reason never holds a secret's value.
 *
 * @param {import('./index.js').ApexEnv} env
 * @param {import('./documents.js').DocumentConfig} doc
 * @returns {string | null} why this document's code must not be served, or null
 */
export function wordRuleProblem(env, doc) {
  const ownSecret = normalisedSecret(env[doc.secret])
  if (ownSecret === null) return null
  const badPrefix = RETIRED_PATH_NAMES.find((name) => ownSecret.startsWith(name))
  if (badPrefix) return `starts with the retired path "${badPrefix}"`
  const other = Object.values(DOCUMENTS).find((candidate) => candidate.id !== doc.id)
  const otherSecret = other ? normalisedSecret(env[other.secret]) : null
  if (other && otherSecret !== null && ownSecret === otherSecret) return `equals ${other.id}'s code`
  return null
}

/**
 * The word rule, plus "is not set" — which the link paths need not ask, because an unset
 * secret already matches nothing (codes.js, fails closed), but a health check must report.
 *
 * @param {import('./index.js').ApexEnv} env
 * @param {import('./documents.js').DocumentConfig} doc
 * @returns {string | null}
 */
export function codeProblem(env, doc) {
  return normalisedSecret(env[doc.secret]) === null ? 'is not set' : wordRuleProblem(env, doc)
}

/**
 * @param {import('./index.js').ApexEnv} env
 * @param {import('./documents.js').DocumentConfig} doc
 * @returns {Promise<{ manifest: import('./manifest.js').Manifest | null, reason: string | null }>}
 */
export async function loadManifest(env, doc) {
  const object = await env.ASSETS.get(doc.manifestKey)
  if (!object) return { manifest: null, reason: 'is missing from R2' }
  let value
  try {
    value = JSON.parse(await object.text())
  } catch {
    return { manifest: null, reason: 'is not JSON' }
  }
  const result = validateManifest(value, doc)
  if (!result.ok) return { manifest: null, reason: `rejected: ${result.reason}` }
  return { manifest: result.manifest, reason: null }
}

/**
 * How long a Worker isolate reuses a validated manifest before reading R2 again.
 *
 * WHY 30 SECONDS. On every matched HTML page and cold picture request, `index.js` needs the
 * manifest; without an isolate cache, a cold 68-page catalogue scroll reads and validates
 * `manifest.json` over 100 times in one scroll. Because `scripts/document-pages.mjs` uploads
 * versioned immutable pictures before writing `manifest.json` last (manifest.js), a 30-second
 * window only delays picking up a newly published version by at most 30 seconds without
 * breaking old picture URLs. `loadManifest` itself stays uncached so `health.js` always reads
 * live R2 state.
 */
export const MANIFEST_CACHE_TTL_MS = 30_000

/**
 * Per-isolate manifest cache for `createHandler` (index.js), following the closure-scoped
 * isolate cache pattern in visits.js.
 *
 * Never caches `null` results or thrown R2 errors, never logs (health.js explains why a link
 * path must stay silent), and never shares in-flight `env.ASSETS.get` promises across requests
 * (Cloudflare `workerd` rejects awaiting one request's I/O promise from another request).
 *
 * @param {{ ttlMs?: number, now?: () => number }} [options]
 * @returns {(
 *   env: import('./index.js').ApexEnv,
 *   doc: import('./documents.js').DocumentConfig,
 * ) => Promise<{ manifest: import('./manifest.js').Manifest | null, reason: string | null }>}
 */
export function createManifestLoader({
  ttlMs = MANIFEST_CACHE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  /** @type {Map<string, { manifest: import('./manifest.js').Manifest, expiresAt: number }>} */
  const cache = new Map()

  return async function loadCachedManifest(env, doc) {
    const entry = cache.get(doc.manifestKey)
    if (entry) {
      if (now() < entry.expiresAt) return { manifest: entry.manifest, reason: null }
      cache.delete(doc.manifestKey)
    }
    const result = await loadManifest(env, doc)
    if (result.manifest !== null && ttlMs > 0) {
      cache.set(doc.manifestKey, { manifest: result.manifest, expiresAt: now() + ttlMs })
    }
    return result
  }
}
