/**
 * A health address that needs no code: `/_health` on each document host.
 *
 * WHY IT EXISTS (audit INF-02, owner decision 29–30 Nov 2026). Two UptimeRobot monitors
 * checked these hosts by fetching a CODE-BEARING path, ~566 times a day (audit evidence
 * E-036). Every wrong path here answers 404, so a monitor that stays "up" must hold a valid
 * code: the codes sat in a third-party account and in its alert emails, against the rule
 * that a code lives only in a Worker secret. This address proves what those monitors were
 * for — the Worker answers, its code is set and servable, and its document is in R2 — and
 * says nothing about the code itself.
 *
 * WHY `/_health`. An underscore is outside a code's alphabet (codes.js, CODE_SHAPE), so this
 * path can never be anyone's code, and the check runs BEFORE the code comparison. It is
 * `no-store`: Workers Caching keys on path, not host (index.js header), and the two hosts'
 * answers differ.
 *
 * WHY IT IS ALSO WHERE PROBLEMS ARE LOGGED. Workers Logs attaches the visited URL to EVERY
 * line a request logs, not only to the automatic request log (measured 30 Nov 2026: 82,708
 * of 83,102 own log lines across this account carried `$workers.event.request.url`). So a
 * line logged while serving `/<code>` stores the code. The link paths therefore log nothing,
 * and this check — whose URL holds no code — names what is wrong, every time a monitor asks.
 */

import { codeProblem, loadManifest } from './checks.js'

export const HEALTH_PATH = '/_health'

/**
 * @param {import('./index.js').ApexEnv} env
 * @param {import('./documents.js').DocumentConfig} doc
 * @returns {Promise<string[]>} what is wrong, in plain words; empty when healthy
 */
export async function healthProblems(env, doc) {
  /** @type {string[]} */
  const problems = []
  const code = codeProblem(env, doc)
  if (code) problems.push(`code ${code}`)
  try {
    const pdf = await env.ASSETS.head(doc.pdfKey)
    if (!pdf) problems.push('PDF missing from R2')
  } catch (error) {
    problems.push(`PDF check failed: ${/** @type {Error} */ (error)?.name}`)
  }
  try {
    const { reason } = await loadManifest(env, doc)
    if (reason) problems.push(`manifest ${reason}`)
  } catch (error) {
    problems.push(`manifest check failed: ${/** @type {Error} */ (error)?.name}`)
  }
  // Optional binding, like visits.js: without it nothing is recorded, by design. With it, a
  // missing table is exactly what a failed visit write would hit, so it is asked here.
  if (env.VISITS) {
    try {
      await env.VISITS.prepare('SELECT 1 FROM document_visits LIMIT 1').all()
    } catch (error) {
      problems.push(`visit table unreadable: ${/** @type {Error} */ (error)?.name}`)
    }
  }
  return problems
}
