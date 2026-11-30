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
