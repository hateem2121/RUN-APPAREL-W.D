#!/usr/bin/env node
/**
 * Report how heavy each live product's posters are, against its OWN family's
 * median (audit L-11/IM-02).
 *
 * WHY A MEDIAN PER FAMILY, NOT ONE NUMBER FOR THE WHOLE CATALOGUE. A teamwear kit's
 * poster carries more print than a plain tee, and comparing every product against
 * one catalogue-wide average would flag every kit forever. `category` (Sportswear,
 * Outerwear, …) is the grouping the CMS already uses, so "too big" means too big
 * for its OWN kind of garment.
 *
 * WHY AN EXCEPTION LIST RATHER THAN A HIGHER CEILING. Raising FLAG_AT to stop
 * flagging `r-wzu` would stop catching the same problem on every other product.
 * The owner's 2026-09-17 call on "Shrink gently" ("the vest keeps its detail") is
 * ONE product with its OWN ceiling, on the record in OWNER_EXCEPTIONS below — not a
 * global loosening. An exception still has a ceiling: past it, the product is
 * flagged same as anything else.
 *
 * Reads production, writes nothing — this script never uploads or PATCHes
 * anything. See scripts/shrink-posters-gently.mjs for the script that re-encodes
 * the two products this one already found.
 *
 * Usage:
 *   node scripts/poster-sizes.mjs             # exits 1 if anything is flagged
 *   node scripts/poster-sizes.mjs --report     # same table, always exits 0
 */
import { LIVE_PRODUCTS } from './live-products.mjs'
import { createCmsClient, publicCmsClient } from './cms-client.mjs'
import { realpathSync } from 'node:fs'

const REPORT = process.argv.includes('--report')

/**
 * A KEYLESS client: everything this file reads is a public endpoint, and it never writes. Made
 * on first use, never at import, so a test (or the probe) that imports `judgePosters` does not
 * read the environment or print a "renamed" note. The address is CMS_API_BASE (CMS_ORIGIN and
 * CMS_URL still work), through scripts/cms-client.mjs (2026-10-25).
 * @param {string} [apiBase] an explicit address, as `resolveLiveModelUrl` has always taken
 */
const publicClient = (apiBase) => (apiBase ? createCmsClient({ base: apiBase }) : publicCmsClient())

/**
 * Pure: pull the model URL a real viewer load would use out of an already-fetched
 * live payload.
 *
 * Same fallback `zone-security-probe.mjs`'s `samplesFromPayload` uses
 * (scripts/zone-security-probe.mjs:91-112): `product.glbUrl` is the shared URL
 * single-GLB-variants mode writes; in separate-file mode the model sits on the
 * COLOURWAY instead, and `product.glbUrl` is null there BY CONSTRUCTION, not a
 * missing value. Without the fallback this silently stops resolving anything the
 * day a product switches mode.
 *
 * @param {unknown} body `GET /api/public/viewer/<product>/<colourway>`
 * @returns {{ url: string } | { error: string }}
 */
export function modelUrlFromPayload(body) {
  const payload = /** @type {any} */ (body)
  const url = payload?.product?.glbUrl ?? payload?.selectedColourway?.glbUrl
  if (typeof url !== 'string' || url.length === 0) {
    return { error: 'the live payload named no model' }
  }
  return { url }
}

/**
 * Fetch one product+colourway's viewer payload and resolve its model URL.
 *
 * SHARED HELPER — a live-model-URL resolver two separate pieces of work both need
 * and neither found already built. Exported by this exact name and signature so a
 * second caller can import it rather than re-deriving it: `resolveLiveModelUrl(slug,
 * colourway, { apiBase? }) => Promise<{ url: string } | { error: string }>`.
 *
 * @param {string} slug
 * @param {string} colourway
 * @param {{ apiBase?: string }} [options]
 * @returns {Promise<{ url: string } | { error: string }>}
 */
export async function resolveLiveModelUrl(slug, colourway, { apiBase } = {}) {
  try {
    const response = await publicClient(apiBase).fetchRaw(
      `/api/public/viewer/${slug}/${colourway}`,
      { auth: false, timeoutMs: 20_000 },
    )
    if (!response.ok) return { error: `viewer payload answered ${response.status}` }
    const body = await response.json()
    return modelUrlFromPayload(body)
  } catch (error) {
    return { error: error.message ?? String(error) }
  }
}

/** A poster this many times (or more) its family's median is worth a look. */
export const FLAG_AT = 2

/**
 * Products the owner has looked at and accepted, each with its OWN ceiling.
 * Still judged — see judgePosters: past `maxRatio`, the exception stops covering it
 * and the row is flagged same as anything else.
 */
const REVIEWED_2026_09_29 = 'owner reviewed the print on 2026-09-29 and kept it: '

export const OWNER_EXCEPTIONS = [
  {
    product: 'r-wzu',
    maxRatio: 3,
    reason: 'owner\'s choice on 2026-09-17, "Shrink gently": the vest keeps its detail',
  },
  /*
   * 2026-09-29: the nine posters the first frozen-baseline run flagged. The owner looked at each,
   * with a gentler re-encode beside it (quality 75, the vest's settings), and kept all nine. The
   * re-encode left r-ifs and r-xmp identical but smoothed the knit texture on r-cch and r-csp, and
   * r-asb is already the owner's 2026-09-17 trim — a second lossy pass would compound it. Each
   * ceiling sits just above the ratio measured that day, so a heavier re-export still flags.
   */
  { product: 'r-csp', maxRatio: 3, reason: `${REVIEWED_2026_09_29}knit texture (2.84–2.93×)` },
  { product: 'r-ifs', maxRatio: 2.5, reason: `${REVIEWED_2026_09_29}all-over print (navy 2.24×)` },
  { product: 'r-xmp', maxRatio: 2.5, reason: `${REVIEWED_2026_09_29}dot print on white (2.14×)` },
  { product: 'r-cch', maxRatio: 2.5, reason: `${REVIEWED_2026_09_29}rib texture (blush 2.14×)` },
  {
    product: 'r-asb',
    maxRatio: 2.5,
    reason: `${REVIEWED_2026_09_29}already trimmed 2026-09-17 (2.12×)`,
  },
  { product: 'r-pps', maxRatio: 2.5, reason: `${REVIEWED_2026_09_29}fleece texture (peach 2.10×)` },
  /*
   * 2026-10-08: Structure Polo Set's posters were its brightened CLO studio renders (it was live as
   * "3D coming soon"), so they carried the waffle knit a 3D poster smooths away. Quality 50 would
   * have cleared 2× and visibly smoothed the knit; the owner chose quality 75 with this ceiling.
   * Drawn from its 3D since 2026-12-23: 34,268–40,026 B, 1.05–1.23×.
   */
  {
    product: 'r-sps',
    maxRatio: 3,
    reason: 'owner chose quality 75 on 2026-10-08: waffle-knit texture (2.28–2.67×)',
  },
  /*
   * 2026-11-30: three Casual Wear posters that went live with #489 measured just over 2× on the
   * day's live run. The owner looked at all three side by side and accepted them: r-cso carries a
   * dense full-colour front print (dove, wave pattern, small text), r-xmc a marl knit only just
   * over the line. Each ceiling is 2.5×, as for the 29 Sep group, so a heavier re-export flags.
   */
  {
    product: 'r-cso',
    maxRatio: 2.5,
    reason: 'owner accepted on 2026-11-30: dense full-colour print (blush 2.11×, sky 2.30×)',
  },
  {
    product: 'r-xmc',
    maxRatio: 2.5,
    reason: 'owner accepted on 2026-11-30: marl knit, just over the line (aqua 2.01×)',
  },
  /*
   * 2026-12-11: Athletic V-Neck Jersey is live as "3D coming soon", so its posters are its CLO
   * renders, and its all-over brush-stroke print is detail a poster cannot shed. Measured on
   * 2026-12-10 (the files are not committed): the uploaded posters weigh 142,870–181,798 B,
   * 2.69–3.42× the Teamwear median of 53,096 B; a quality-45 re-encode came to 89–125 KB
   * (1.7–2.4×), so its heavier colours still flagged. The owner chose this ceiling over a softer
   * print. Drawn from its 3D since 2026-12-23: 116,200–140,322 B, 2.19–2.64×.
   */
  {
    product: 'r-avn',
    maxRatio: 3.5,
    reason: 'owner chose a 3.5× ceiling on 2026-12-11: all-over brush-stroke print (2.69–3.42×)',
  },
  // Quality 40 only brought the two heaviest to 2.00–2.01×, by flattening the cloth.
  {
    product: 'r-kss',
    maxRatio: 3,
    reason: 'owner chose sharp posters on 2026-12-23: dense splatter print (1.80–2.80×)',
  },
  // Quality 50 keeps every rib at double zoom; quality 40 still flagged (2.37×).
  {
    product: 'r-ecte',
    maxRatio: 3,
    reason: 'owner chose sharp posters on 2026-12-30: rib knit at quality 50 (2.08–2.83×)',
  },
]

/**
 * The family medians every poster is judged against, FROZEN on the day they were measured: all
 * 200 live posters, 2026-09-29.
 *
 * ⚠️ WHY FROZEN. A median taken live moves every time garments are added. The rollout of
 * 2026-09-27/28 added lighter Sportswear posters, the Sportswear median fell from 50,517 B
 * (2026-09-17) to 46,635 B, and r-asb's two trims — unchanged files the owner had approved at
 * 1.96× — became 2.12× and "flagged". A tripwire that fires because OTHER garments arrived
 * measures the catalogue, not the poster. A family not listed here (a new category) is judged
 * against its live median until someone measures it and adds it.
 */
export const BASELINE_MEDIANS = {
  'Teamwear & Uniforms': 53096,
  Sportswear: 46635,
  Outerwear: 47106,
  'Casual Wear': 32510,
}
export const BASELINE_MEASURED = '2026-09-29'

/**
 * @param {number[]} values
 * @returns {number} 0 for an empty list; the mean of the two middle values for an
 *   even count.
 */
export function median(values) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

/**
 * Pure: judge each poster against its OWN family's median. No network — the network
 * half lives in collectPosters() below, kept separate so this can be unit-tested
 * against fixed numbers instead of a live fetch.
 *
 * @param {import('./poster-sizes.d.mts').PosterSample[]} posters
 * `baseline` (family -> bytes) replaces a family's live median; the CLI passes BASELINE_MEDIANS.
 *
 * @param {{ exceptions?: import('./poster-sizes.d.mts').OwnerException[], baseline?: Record<string, number> }} [options]
 * @returns {import('./poster-sizes.d.mts').PosterJudgement}
 */
export function judgePosters(posters, { exceptions = OWNER_EXCEPTIONS, baseline = {} } = {}) {
  const byFamily = new Map()
  for (const poster of posters) {
    const bucket = byFamily.get(poster.family) ?? []
    bucket.push(poster.bytes)
    byFamily.set(poster.family, bucket)
  }
  const medians = {}
  for (const [family, values] of byFamily) medians[family] = baseline[family] ?? median(values)

  const rows = posters.map((poster) => {
    const familyMedian = medians[poster.family] ?? 0
    const ratio = familyMedian > 0 ? poster.bytes / familyMedian : 0
    const exception = exceptions.find((row) => row.product === poster.slug)
    const at = `${ratio.toFixed(2)}× the ${poster.family} median (${familyMedian})`

    if (ratio < FLAG_AT) return { ...poster, ratio, verdict: 'ok', note: at }
    if (exception) {
      // The exception still has a ceiling. Past it, this product is flagged same
      // as anything else — "gentler", not "unlimited".
      if (ratio <= exception.maxRatio) {
        return { ...poster, ratio, verdict: 'excepted', note: `${at} — ${exception.reason}` }
      }
      return {
        ...poster,
        ratio,
        verdict: 'flagged',
        note: `${at}, above the ${exception.maxRatio}× exception ceiling`,
      }
    }
    return { ...poster, ratio, verdict: 'flagged', note: at }
  })

  return {
    rows,
    medians,
    flagged: rows.filter((row) => row.verdict === 'flagged'),
    excepted: rows.filter((row) => row.verdict === 'excepted'),
  }
}

/**
 * IM-03: what every poster must BE, read from its bytes and its own GET's headers, never
 * from a filename or a CMS field. Measured on all 80 live posters 2026-09-25: image/webp,
 * 1200x1500 (VP8X header), `max-age=604800`, served from the edge. The lifetime floor is
 * that measured 7 days: a shorter one is a regression, not a choice this check should
 * bless.
 */
export const POSTER_WIDTH = 1200
export const POSTER_HEIGHT = 1500
export const MIN_MAX_AGE_SECONDS = 604_800

/**
 * Pure: a WebP's pixel size from its first 30 bytes (RIFF header, then a VP8X, VP8 or
 * VP8L chunk, per Google's WebP container spec). `null` when it is not a WebP.
 * @param {Uint8Array} bytes
 * @returns {{ width: number, height: number } | null}
 */
export function webpDimensions(bytes) {
  if (bytes.length < 30) return null
  const text = (offset, length) => String.fromCharCode(...bytes.slice(offset, offset + length))
  if (text(0, 4) !== 'RIFF' || text(8, 4) !== 'WEBP') return null
  const u24 = (o) => bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16)
  const chunk = text(12, 4)
  if (chunk === 'VP8X') return { width: 1 + u24(24), height: 1 + u24(27) }
  if (chunk === 'VP8 ') {
    return {
      width: (bytes[26] | (bytes[27] << 8)) & 0x3fff,
      height: (bytes[28] | (bytes[29] << 8)) & 0x3fff,
    }
  }
  if (chunk === 'VP8L') {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  return null
}

/**
 * Pure: every way one poster falls short, as readable sentences. Empty = fine.
 * @param {{ head: Uint8Array, contentType: string | null, cacheControl: string | null, cache: string[] }} poster
 * @returns {string[]}
 */
export function judgePosterContent({ head, contentType, cacheControl, cache }) {
  const problems = []
  if (!String(contentType ?? '').startsWith('image/webp')) {
    problems.push(`served as ${contentType ?? 'no content-type'}, not image/webp`)
  }
  const size = webpDimensions(head)
  if (!size) problems.push('the bytes are not a WebP image')
  else if (size.width !== POSTER_WIDTH || size.height !== POSTER_HEIGHT) {
    problems.push(`${size.width}x${size.height}, not ${POSTER_WIDTH}x${POSTER_HEIGHT}`)
  }
  const maxAge = Number(/max-age=(\d+)/.exec(cacheControl ?? '')?.[1] ?? 0)
  if (maxAge < MIN_MAX_AGE_SECONDS) {
    problems.push(`cache-control "${cacheControl ?? ''}" keeps it under 7 days`)
  }
  if (!cache.some((status) => status === 'HIT' || status === 'REVALIDATED')) {
    problems.push(`not served from the edge cache (cf-cache-status ${cache.join(' then ')})`)
  }
  return problems
}

/**
 * One more try for a request whose CONNECTION dropped, then a sentence instead of a throw.
 *
 * WHY. The scheduled perf-watch run of 23 Nov 2026 (run 45237101298) ended `poster-sizes: fetch
 * failed`, exit 2, with no table: one dropped connection among ~200 requests threw out of the loop,
 * so the run named neither the request nor the poster, and the five manual runs that day passed.
 * Now a dropped connection is retried once after a short pause, the same rule as
 * scripts/smoke-retry.mjs ("only the network is retried"), and a second drop becomes an
 * `unreadable` line naming the request and Node's cause code. The run still exits 2 (not
 * checked), so heartbeat.yml's success watch still alarms if it keeps happening.
 *
 * @template T
 * @param {string} what names the request in the sentence (`r-afp viewer payload`)
 * @param {() => Promise<T>} attempt
 * @param {(ms: number) => Promise<void>} [sleep]
 * @returns {Promise<{ value: T } | { error: string }>}
 */
export async function readWithOneRetry(
  what,
  attempt,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  let firstCause = ''
  for (let tryNumber = 1; tryNumber <= 2; tryNumber += 1) {
    try {
      return { value: await attempt() }
    } catch (error) {
      const cause = networkCause(error)
      // Not a dropped connection (a bad JSON body, a bug): never retried, reported at once.
      if (!cause) throw error
      if (tryNumber === 2) {
        return { error: `${what} could not be fetched (${firstCause}, then ${cause})` }
      }
      firstCause = cause
      await sleep(3000)
    }
  }
  /* c8 ignore next */
  throw new Error('unreachable')
}

/**
 * Pure: Node's code for a request that never got an answer, or '' when the error is anything else.
 * undici throws `TypeError('fetch failed')` with the real reason on `.cause`; an abort is a timeout.
 * @param {unknown} error
 */
export function networkCause(error) {
  const err = /** @type {any} */ (error)
  const code = err?.cause?.code ?? err?.code
  if (
    typeof code === 'string' &&
    /^(ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR_[A-Z_]+)$/.test(code)
  ) {
    return code
  }
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'timed out'
  if (err instanceof TypeError && err.message === 'fetch failed') return 'fetch failed'
  return ''
}

/**
 * All network lives here. Every LIVE_PRODUCTS row's viewer payload, then a plain
 * GET of each colourway's poster bytes — the same request shape a browser makes,
 * so `cf-cache-status` and friends read the way root CLAUDE.md says to trust them.
 *
 * @returns {Promise<{ posters: import('./poster-sizes.d.mts').PosterSample[], unreadable: string[], contentProblems: string[] }>}
 */
async function collectPosters() {
  const posters = []
  const unreadable = []
  const contentProblems = []
  for (const { slug } of LIVE_PRODUCTS) {
    const payload = await readWithOneRetry(`${slug} viewer payload`, async () => {
      const response = await publicClient().fetchRaw(`/api/public/viewer/${slug}`, { auth: false })
      return {
        status: response.status,
        ok: response.ok,
        body: response.ok ? await response.json() : null,
      }
    })
    if ('error' in payload) {
      unreadable.push(payload.error)
      continue
    }
    if (!payload.value.ok) {
      unreadable.push(`${slug}: viewer payload answered ${payload.value.status}`)
      continue
    }
    const body = payload.value.body
    const family = String(body?.product?.category ?? '')
    for (const colourway of body?.colourways ?? []) {
      const colour = String(colourway?.slug ?? '')
      const url = colourway?.poster?.url
      if (!url) {
        unreadable.push(`${slug} ${colour}: no poster url in the payload`)
        continue
      }
      const read = await readWithOneRetry(`${slug} ${colour} poster`, async () => {
        const response = await fetch(url)
        return {
          response,
          bytes: response.ok ? new Uint8Array(await response.arrayBuffer()) : null,
        }
      })
      if ('error' in read) {
        unreadable.push(read.error)
        continue
      }
      const posterResponse = read.value.response
      if (!posterResponse.ok || !read.value.bytes) {
        unreadable.push(`${slug} ${colour}: poster answered ${posterResponse.status}`)
        continue
      }
      const body = read.value.bytes
      // Read off this GET's own headers (root CLAUDE.md: never a HEAD). A first MISS only
      // means the file was cold; a second, one-byte GET must then come from the edge.
      const cache = [posterResponse.headers.get('cf-cache-status') ?? 'none']
      if (cache[0] !== 'HIT') {
        const again = await readWithOneRetry(`${slug} ${colour} poster repeat`, async () => {
          const response = await fetch(url, { headers: { range: 'bytes=0-0' } })
          await response.body?.cancel()
          return response.headers.get('cf-cache-status') ?? 'none'
        })
        if ('error' in again) {
          unreadable.push(again.error)
          continue
        }
        cache.push(again.value)
      }
      const problems = judgePosterContent({
        head: body.slice(0, 64),
        contentType: posterResponse.headers.get('content-type'),
        cacheControl: posterResponse.headers.get('cache-control'),
        cache,
      })
      for (const problem of problems) contentProblems.push(`${slug} ${colour}: ${problem}`)
      posters.push({ slug, colour, family, bytes: body.byteLength })
    }
  }
  return { posters, unreadable, contentProblems }
}

function printTable(rows) {
  for (const row of rows) {
    console.log(
      `  ${row.slug.padEnd(8)} ${row.colour.padEnd(14)} ${row.family.padEnd(20)} ` +
        `${String(row.bytes).padStart(7)} B  ${row.verdict.padEnd(9)} ${row.note}`,
    )
  }
}

/** What `main()` judges with: the frozen medians. Exported so a test pins that it does. */
export function judgeLive(posters) {
  return judgePosters(posters, { baseline: BASELINE_MEDIANS })
}

/**
 * One line per family, saying whether its median is the frozen one or measured live (a family
 * missing from BASELINE_MEDIANS). The count is today's posters, not the baseline's.
 */
export function medianLines(medians, posters) {
  return Object.entries(medians).map(([family, value]) => {
    const count = posters.filter((poster) => poster.family === family).length
    const source = family in BASELINE_MEDIANS ? `frozen ${BASELINE_MEASURED}` : 'live'
    return `  ${family.padEnd(20)} median ${value} B (${source})  ${count} posters today`
  })
}

async function main() {
  const { posters, unreadable, contentProblems } = await collectPosters()
  const { rows, medians, flagged, excepted } = judgeLive(posters)

  console.log(`poster weight — per-family median (run ${new Date().toISOString().slice(0, 10)})\n`)
  for (const line of medianLines(medians, posters)) console.log(line)
  console.log()
  printTable(rows)

  if (unreadable.length > 0) {
    console.log('\nunreadable:')
    for (const line of unreadable) console.log(`  - ${line}`)
  }
  if (contentProblems.length > 0) {
    console.log('\nposter content (IM-03: WebP, 1200x1500, 7-day cache, edge-cached):')
    for (const line of contentProblems) console.log(`  - ${line}`)
  }
  console.log(
    `\n${flagged.length} flagged, ${excepted.length} excepted, ${unreadable.length} unreadable, ` +
      `${contentProblems.length} content problem(s) across ${posters.length} posters.`,
  )

  if (REPORT) process.exit(0)
  if (unreadable.length > 0) process.exit(2)
  if (flagged.length > 0 || contentProblems.length > 0) process.exit(1)
}

if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  main().catch((error) => {
    console.error(`poster-sizes: ${error instanceof Error ? error.message : String(error)}`)
    // A thrown error here means something could not be READ — a fetch that never
    // got a response, or response.json() failing on a non-JSON body (a Cloudflare
    // challenge page, say) — never that a poster was judged too heavy. That is
    // exactly the `unreadable` exit code below, not the `flagged` one (docs/RUNBOOK.md
    // "Is a poster too heavy?": "2 if anything could not be read"). Before this fix
    // both cases exited 1, so the RUNBOOK's own documented contract did not hold.
    process.exit(2)
  })
}
