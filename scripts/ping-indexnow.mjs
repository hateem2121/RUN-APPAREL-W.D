#!/usr/bin/env node
/**
 * Bing IndexNow push script.
 *
 * Submits public site URLs to the IndexNow protocol (supported by Bing, Microsoft Copilot,
 * Yandex, Seznam, and Naver) so newly published or updated garments and pages are indexed
 * in minutes instead of waiting for passive web crawls.
 *
 * Free protocol: zero subscription fees, instantaneous notification to search engines.
 * Key location verified via https://<host>/<key>.txt (served from apps/cms/public/).
 *
 * WHAT IT SENDS (since 2026-10-07, plan E10). Only the pages whose source changed in the
 * deploy: `scripts/indexnow-paths.mjs` maps the files in `git diff <before> HEAD` to paths, and
 * when no public page changed nothing is sent at all. IndexNow's documentation says to submit
 * changed, added or deleted URLs only (https://www.indexnow.org/documentation, read 2026-10-07).
 * With no trustworthy `before` (a hand-run workflow, a first push, git cannot see the commit)
 * it sends the whole sitemap, as it always did; `--all` forces that.
 *
 * ⚠️ WHAT IT PRINTS goes to a PUBLIC Actions log (the repository is public): counts and public
 * page paths only. The key is never printed outside `--dry-run`, and even there it is the value
 * served openly at https://<host>/<key>.txt, which is how IndexNow checks it. The key file and
 * `keyLocation` are unchanged.
 *
 * `--since <time>` (owner, 10 Dec 2026): THE PAGES A CMS SAVE CHANGED. A deploy sees only code;
 * a case study, a Journal post or a garment saved in the CMS changes no file. The CMS Worker used
 * to send those itself, and every request it made got 525, Cloudflare's own answer when its secure
 * connection to the other server does not complete (Sentry CMS-F and CMS-K: 20 events, 21 Nov to
 * 10 Dec), while this script's requests from GitHub got 200. So `.github/workflows/indexnow-cms.yml`
 * runs this every hour with the start of its last successful run, and it sends every sitemap address
 * whose `<lastmod>` is later: a save moves its page's date there within the minute (measured 10 Dec:
 * a case study saved at 11:15:00Z read `2026-12-10T11:15:00.014Z`). In this mode a failure is a
 * failure (exit 1, a red run), and the next run's `since` is still the last success, so the pages
 * are sent again. Not covered: a page taken off the site leaves the sitemap, so it is not announced;
 * a search engine finds the 404 on its next visit.
 *
 * Usage:
 *   node scripts/ping-indexnow.mjs [--dry-run] [--all] [--host wear-run.com]
 *   node scripts/ping-indexnow.mjs --since 2026-12-10T11:00:00Z [--dry-run]
 *   (in CI: EVENT_NAME and BEFORE come from the push event, as for ci-changed-paths.mjs)
 */

import { realpathSync } from 'node:fs'
import { GUIDE_PAGE_SOURCES } from '../apps/cms/publicViewerHeaders.mjs'
import { gitChangedFiles, indexNowSelection } from './indexnow-paths.mjs'

const DEFAULT_HOST = 'wear-run.com'
/** Public by design: IndexNow checks it at https://wear-run.com/<key>.txt (apps/cms/public/). */
export const DEFAULT_KEY = 'c7e4b2d9a1f83c5e6d0a7b4f2e9c1a3d'
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow'

/**
 * Fallback static URLs list if sitemap fetch is offline or unavailable.
 * The guides come from the site's own list: a hand copy here missed the cost and country
 * guides from #152 (2026-10-08) until 2026-10-24.
 */
const CORE_URLS = [
  '/',
  '/products',
  '/custom-teamwear-manufacturer',
  '/custom-activewear-manufacturer',
  '/custom-outerwear-manufacturer',
  '/private-label-casual-wear-manufacturer',
  '/custom-sports-accessories-manufacturer',
  '/custom-soccer-ball-manufacturer',
  '/custom-football-kit-manufacturer',
  '/custom-american-football-uniform-manufacturer',
  '/custom-leggings-and-sports-bra-manufacturer',
  '/custom-hoodie-and-tracksuit-manufacturer',
  '/custom-sublimation-sportswear-manufacturer',
  '/low-moq-sportswear-manufacturer',
  ...GUIDE_PAGE_SOURCES,
  '/contact',
]

/**
 * Fetch URLs from live sitemap.xml, falling back to CORE_URLS if unreachable.
 */
export async function getSubmissionUrls(origin) {
  try {
    const res = await fetch(`${origin}/sitemap.xml`, { signal: AbortSignal.timeout(5000) })
    if (res.ok) {
      const xml = await res.text()
      const matches = [...xml.matchAll(/<loc>(https:\/\/[^<]+)<\/loc>/g)].map((m) => m[1])
      if (matches.length > 0) {
        return matches
      }
    }
  } catch {
    // Sitemap offline or running locally without deployed server
  }

  return CORE_URLS.map((path) => `${origin}${path === '/' ? '' : path}`)
}

/**
 * Pure: the sitemap addresses whose `<lastmod>` is later than `since` (`--since`). An entry with
 * no date or a date that does not parse is left out: it cannot be shown to have changed (every one
 * of the 231 live entries carried a full time on 10 Dec 2026).
 * @param {string} xml the sitemap
 * @param {number} since milliseconds since 1970
 */
export function urlsChangedSince(xml, since) {
  if (!Number.isFinite(since)) throw new Error('since is not a time')
  const changed = []
  for (const [, entry] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = entry.match(/<loc>(https:\/\/[^<]+)<\/loc>/)?.[1]
    const lastmod = Date.parse(entry.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? '')
    if (loc && lastmod > since) changed.push(loc)
  }
  return changed
}

/**
 * Public paths to absolute URLs. The home page is the bare origin, as in the sitemap.
 */
export function urlsForPaths(origin, paths) {
  return paths.map((path) => (path === '/' ? origin : `${origin}${path}`))
}

/**
 * Build IndexNow submission payload.
 */
export function buildIndexNowPayload(host, key, urlList) {
  return {
    host,
    key,
    keyLocation: `https://${host}/${key}.txt`,
    urlList,
  }
}

/**
 * Submit URLs to IndexNow API.
 */
export async function submitIndexNow(payload, { dryRun = false } = {}) {
  if (dryRun) {
    console.log('[indexnow] DRY RUN: Would submit payload:')
    console.log(JSON.stringify(payload, null, 2))
    return { ok: true, status: 200, message: 'dry-run-ok' }
  }

  const response = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  })

  // IndexNow answers 200 (OK) or 202 (Accepted) on success
  const ok = response.status === 200 || response.status === 202
  return {
    ok,
    status: response.status,
    message: response.statusText,
  }
}

/**
 * The title of the warning a failed ping leaves on the deploy job (audit INF-18, 30 Nov 2026).
 *
 * WHY. A refused or unreachable IndexNow ping must not turn a good deploy red: the release is
 * already live, and Bing finds the pages on its own crawl in time. But it used to print only
 * "Non-fatal: …" in a log nobody opens. Now it is a GitHub warning annotation with this exact
 * title, and scripts/gate-health.mjs reads the deploy job's annotations every week and lists
 * each one in the "CI gate health" issue. Change the title in both places, or the weekly report
 * goes quiet (scripts/gate-health.test.mjs imports it from here).
 */
export const INDEXNOW_MISS_TITLE = 'IndexNow not delivered'

/**
 * Pure: the workflow command for a missed ping. GitHub's workflow-command syntax is
 * `::warning title=<title>::<message>`; a `%`, CR or LF in the message must be escaped.
 * @param {string} reason
 */
export function missAnnotation(reason) {
  const message = String(reason).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  return `::warning title=${INDEXNOW_MISS_TITLE}::${message}`
}

// CLI execution
if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const hostIndex = args.indexOf('--host')
  const host = hostIndex !== -1 && args[hostIndex + 1] ? args[hostIndex + 1] : DEFAULT_HOST
  const key = process.env.INDEXNOW_KEY || DEFAULT_KEY
  const origin = `https://${host}`

  const sinceIndex = args.indexOf('--since')
  if (sinceIndex !== -1) {
    // The scheduled run for CMS saves (header). Here a miss must be red, never a quiet warning:
    // nothing else would ever send these pages, and a red run keeps `since` where it was.
    const since = Date.parse(args[sinceIndex + 1] ?? '')
    if (!Number.isFinite(since)) {
      console.log('::error::--since needs a time, e.g. 2026-12-10T11:00:00Z')
      process.exit(1)
    }
    let xml
    try {
      const res = await fetch(`${origin}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) throw new Error(`the sitemap answered ${res.status}`)
      xml = await res.text()
    } catch (err) {
      console.log(`::error::Not checked: ${err instanceof Error ? err.message : String(err)}`)
      process.exit(1)
    }
    const urlList = urlsChangedSince(xml, since)
    const sinceText = new Date(since).toISOString()
    if (urlList.length === 0) {
      console.log(`[indexnow] No page changed since ${sinceText}; nothing to submit.`)
      process.exit(0)
    }
    console.log(`[indexnow] ${urlList.length} pages changed since ${sinceText}:`)
    for (const url of urlList) console.log(`  ${new URL(url).pathname}`)
    try {
      const result = await submitIndexNow(buildIndexNowPayload(host, key, urlList), { dryRun })
      if (result.ok) {
        console.log(`[indexnow] Success (${result.status}): ${urlList.length} URLs submitted.`)
        process.exit(0)
      }
      console.log(`::error::IndexNow answered ${result.status} for ${urlList.length} URLs.`)
    } catch (err) {
      console.log(
        `::error::IndexNow could not be reached: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
    process.exit(1)
  }

  const selection = args.includes('--all')
    ? { mode: 'all', paths: [] }
    : indexNowSelection({ eventName: process.env.EVENT_NAME, before: process.env.BEFORE }, (base) =>
        gitChangedFiles(base),
      )

  if (selection.mode === 'none') {
    console.log('[indexnow] No public page changed in this deploy; nothing to submit.')
    process.exit(0)
  }

  let urlList
  if (selection.mode === 'changed') {
    console.log(`[indexnow] Pages changed in this deploy: ${selection.paths.join(' ')}`)
    urlList = urlsForPaths(origin, selection.paths)
  } else {
    console.log(`[indexnow] No usable diff for this run; submitting the whole sitemap for ${host}.`)
    urlList = await getSubmissionUrls(origin)
  }
  console.log(`[indexnow] Found ${urlList.length} URLs to submit.`)

  const payload = buildIndexNowPayload(host, key, urlList)
  try {
    const result = await submitIndexNow(payload, { dryRun })

    if (result.ok) {
      console.log(
        `[indexnow] Success (${result.status}): ${urlList.length} URLs submitted to IndexNow.`,
      )
      process.exit(0)
    } else {
      console.log(
        missAnnotation(
          `IndexNow answered ${result.status} for ${urlList.length} URLs (${result.message}); the deploy stays green.`,
        ),
      )
      process.exit(0)
    }
  } catch (err) {
    console.log(
      missAnnotation(
        `IndexNow could not be reached for ${urlList.length} URLs (${err instanceof Error ? err.message : String(err)}); the deploy stays green.`,
      ),
    )
    process.exit(0)
  }
}
