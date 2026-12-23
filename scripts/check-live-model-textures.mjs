#!/usr/bin/env node
/**
 * Weekly: every LIVE garment's model, fetched the way a buyer's browser fetches it, against the
 * repo's own texture limit (`checkModelTextures`, packages/shared/src/modelTextureSafety.ts).
 *
 * WHY (audit finding VWR-06, owner's decision of 30 Nov 2026). The limit — no picture edge over
 * 4096 px, and a 256 MiB texture review budget — was added on 29 Oct (#294) and runs only when a
 * model is MADE (the shrink container, the pipeline's validate, the post-deploy smoke of a few
 * garments). Nothing re-checked the models already live. r-mxt had been serving a 17,787 × 18,856
 * PNG since 28 Sep: three.js shrank it to 7727×8192 and the page held 472.8 MB of WebGL memory,
 * about twice the ~256 MB iOS Safari allows a page (apps/viewer/src/components/Stage.tsx), and every
 * check stayed green.
 *
 * WHICH GARMENTS. The union of scripts/live-products.mjs and the product pages in the live sitemap,
 * so a garment missing from either list is still checked. Each one's model comes from the public
 * viewer API (`GET /api/public/viewer/<slug>`), by the viewer's own rule: the product's `glbUrl`, or
 * each colourway's for `separate-glb-per-colour`. A garment marked `modelComingSoon` with no model is
 * skipped and named (none since 2026-12-23).
 *
 * A FAILED RUN IS THE ALARM: heartbeat.yml watches this workflow for SUCCESS. Exit codes:
 *   0  every live model was checked and passed;
 *   1  at least one model breaks the limit, or could not be fetched (named, with the reason);
 *   2  something could not be checked: an inconclusive 403/429 twice in a row (Bot Fight Mode can
 *      block a runner, .github/CLAUDE.md), or no garment list. "Not checked" is never a pass.
 *
 * The log is public (public repository): it prints slugs, public model addresses and numbers only.
 *
 * Usage: node scripts/check-live-model-textures.mjs [apiBase]
 */
import { appendFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LIVE_PRODUCTS } from './live-products.mjs'
import { inspectModelResponse, responseCategory } from './model-response.mjs'

const INCONCLUSIVE = new Set([403, 429])
const SITE = 'https://wear-run.com'

/** Pure: the product slugs on the live sitemap (`/products/<slug>/…`), sorted, without repeats. */
export function sitemapSlugs(xml) {
  const slugs = new Set()
  for (const m of String(xml ?? '').matchAll(/<loc>https:\/\/[^<]*?\/products\/([a-z0-9-]+)\//g))
    slugs.add(m[1])
  return [...slugs].sort()
}

/** Pure: every slug to check — the repo's list and the sitemap's, together. */
export function slugsToCheck(liveProducts, fromSitemap) {
  return [...new Set([...liveProducts.map((p) => p.slug), ...fromSitemap])].sort()
}

/** Pure: the model addresses the viewer would load for this payload, by its own rule. */
export function modelsFor(payload) {
  const product = payload?.product ?? {}
  if (product.variantMode === 'separate-glb-per-colour') {
    const urls = new Map()
    for (const c of payload?.colourways ?? [])
      if (c?.glbUrl && !urls.has(c.glbUrl)) urls.set(c.glbUrl, Number(c.glbBytes) || 0)
    return [...urls].map(([url, bytes]) => ({ url, bytes }))
  }
  return product.glbUrl ? [{ url: product.glbUrl, bytes: Number(product.glbBytes) || 0 }] : []
}

async function fetchOnceMore(fetchImpl, url, init, pauseMs) {
  const first = await fetchImpl(url, init)
  if (!INCONCLUSIVE.has(first.status)) return first
  await first.body?.cancel?.().catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, pauseMs))
  return fetchImpl(url, init)
}

/**
 * Check one garment. Never throws: the result says `ok`, `fail`, `not-checked` or `skipped`.
 * @returns {Promise<{slug: string, verdict: 'ok'|'fail'|'not-checked'|'skipped', lines: string[]}>}
 */
export async function checkGarment(slug, { apiBase, fetchImpl = fetch, pauseMs = 5000 }) {
  const lines = []
  let payload
  try {
    const res = await fetchOnceMore(
      fetchImpl,
      `${apiBase}/api/public/viewer/${encodeURIComponent(slug)}`,
      { headers: { accept: 'application/json' } },
      pauseMs,
    )
    if (INCONCLUSIVE.has(res.status))
      return {
        slug,
        verdict: 'not-checked',
        lines: [`viewer API: ${responseCategory(res)}, twice`],
      }
    if (!res.ok)
      return {
        slug,
        verdict: 'fail',
        lines: [`viewer API: ${responseCategory(res)} (HTTP ${res.status})`],
      }
    payload = await res.json()
  } catch (error) {
    return { slug, verdict: 'not-checked', lines: [`viewer API unreadable: ${error.message}`] }
  }
  const models = modelsFor(payload)
  if (models.length === 0) {
    if (payload?.product?.modelComingSoon === true)
      return { slug, verdict: 'skipped', lines: ['no model on purpose (modelComingSoon)'] }
    return { slug, verdict: 'fail', lines: ['the viewer API names no model for a live garment'] }
  }
  let verdict = 'ok'
  for (const { url, bytes } of models) {
    const name = url.split('/').pop()
    const seen = await inspectModel(fetchImpl, url, bytes, pauseMs)
    lines.push(`${name}: ${seen.text}`)
    if (seen.kind === 'fail') verdict = 'fail'
    else if (seen.kind === 'inconclusive' && verdict === 'ok') verdict = 'not-checked'
  }
  return { slug, verdict, lines }
}

/** What `inspectModelResponse` says about the MODEL, as opposed to the road it came by. */
const MODEL_VERDICT =
  /^(model-image-check|incomplete-media|wrong-content|model-size-limit|missing-media|service-error|http-error)\b/

/**
 * One model, at most two attempts. A download that breaks off ("terminated", "fetch failed") or a
 * 403/429 says nothing about the model, so it is tried once more and then reported as not checked;
 * an answer about the model itself (over the limit, wrong size, 404) is final at once. Seen on
 * 30 Nov: a run stopped part-way left "kura …: terminated", which read as a broken model; kura's
 * model was fine (62 pictures, 247.0 MiB) on the next full run.
 */
async function inspectModel(fetchImpl, url, bytes, pauseMs) {
  let last = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt === 2) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    try {
      // A plain GET, never HEAD and never a Range: on this domain they hit different edge cache
      // entries (root CLAUDE.md), and a buyer's browser sends a plain GET.
      const res = await fetchImpl(url, {})
      if (INCONCLUSIVE.has(res.status)) {
        await res.body?.cancel?.().catch(() => {})
        last = `${responseCategory(res)} (HTTP ${res.status})`
        continue
      }
      const seen = await inspectModelResponse(res, bytes)
      const mib = (seen.estimatedTextureBytes / 2 ** 20).toFixed(1)
      return {
        kind: 'ok',
        text: `${seen.imageCount} pictures, about ${mib} MiB of textures — within the limit`,
      }
    } catch (error) {
      if (MODEL_VERDICT.test(error.message)) return { kind: 'fail', text: error.message }
      last = `download broke off: ${error.message}`
    }
  }
  return { kind: 'inconclusive', text: `${last}, twice — not checked` }
}

/** Pure: the exit code and the report for a list of results. */
export function summarise(results) {
  const count = (v) => results.filter((r) => r.verdict === v).length
  const failed = count('fail')
  const notChecked = count('not-checked')
  const report = [
    `${results.length} live garments: ${count('ok')} within the limit, ${failed} over it or broken, ` +
      `${notChecked} not checked, ${count('skipped')} with no model on purpose.`,
  ]
  for (const r of results) {
    if (r.verdict === 'ok') continue
    report.push(`- ${r.slug} (${r.verdict}): ${r.lines.join('; ')}`)
  }
  if (results.length === 0)
    return { code: 2, report: ['No live garments to check: the lists were empty.'] }
  return { code: failed > 0 ? 1 : notChecked > 0 ? 2 : 0, report }
}

async function main() {
  const apiBase = (process.argv[2] ?? 'https://cms.wear-run.help').replace(/\/+$/, '')
  let fromSitemap = []
  try {
    const res = await fetch(`${SITE}/sitemap.xml`)
    if (res.ok) fromSitemap = sitemapSlugs(await res.text())
    else
      console.log(
        `::warning::the live sitemap answered HTTP ${res.status}; checking the repo's list only`,
      )
  } catch (error) {
    console.log(
      `::warning::the live sitemap could not be read (${error.message}); checking the repo's list only`,
    )
  }
  const slugs = slugsToCheck(LIVE_PRODUCTS, fromSitemap)
  const results = []
  // One garment at a time: each model is 2–10 MB, and nothing here needs them faster.
  for (const slug of slugs) {
    const result = await checkGarment(slug, { apiBase })
    console.log(`${result.verdict.padEnd(11)} ${slug}  ${result.lines.join('; ')}`)
    results.push(result)
  }
  const { code, report } = summarise(results)
  console.log(`\n${report.join('\n')}`)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Live model textures\n\n${report.join('\n')}\n`,
    )
  if (code === 1)
    console.log(
      '::error title=A live model breaks the texture limit::Rebuild it from its original CLO export, review the print, then swap it (scripts/swap-live-model.mjs).',
    )
  if (code === 2)
    console.log(
      '::error title=Live models not checked::Some garments could not be checked. Re-run; not checked is not a pass.',
    )
  process.exit(code)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  await main()
