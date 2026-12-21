/**
 * L1, second attempt — 2026-08-18.
 *
 * ⚠️ READ THIS BEFORE MOVING THE `Vary` HEADER ANYWHERE ELSE. The first fix set
 * `Vary: 'Origin, Sec-CH-Prefers-Color-Scheme'` inside the route handler
 * (`src/endpoints/publicViewer.ts`), its unit test asserted the returned
 * `Response` carried it, the test passed, the change merged and deployed — and
 * production still answered `vary: Sec-CH-Prefers-Color-Scheme`, with no
 * `Origin`, for the whole time it was believed fixed.
 *
 * WHY. `withPayload` builds its own `headers()` that calls the app's and appends
 * its own rule AFTER it, matching every path:
 *
 *   headers: async () => {
 *     const headersFromConfig = 'headers' in nextConfig ? await nextConfig.headers() : []
 *     return [...(headersFromConfig || []), {
 *       headers: [Accept-CH, Vary: 'Sec-CH-Prefers-Color-Scheme', Critical-CH, ...],
 *       source: '/:path*',
 *     }]
 *   }
 *
 * Next applies matching rules in order and the LAST one wins, so Payload's blanket
 * rule overrides both the handler's `Response` header and anything added to
 * SECURITY_HEADERS. Ordering inside `nextConfig.headers()` cannot win either — the
 * whole array is spread first by construction.
 *
 * So the rule has to be appended to the config `withPayload` RETURNS, which is what
 * `withPublicViewerVary` does. It is scoped to the public viewer API alone, and it
 * re-states `Sec-CH-Prefers-Color-Scheme` because overriding Payload's rule on that
 * path would otherwise drop the admin's colour-scheme hint from it.
 *
 * Verified live before the change: /api/health, /admin and the *.workers.dev host
 * all returned the identical `vary: Sec-CH-Prefers-Color-Scheme`. The workers.dev
 * host sits outside the wear-run.help zone, which is what ruled out a Cloudflare
 * Transform Rule and pointed here.
 */

/** The public viewer API — the only path whose ACAO varies by request Origin. */
const PUBLIC_VIEWER_SOURCE = '/api/public/viewer/:path*'

/**
 * Both tokens, deliberately. This rule overrides Payload's on this path, so
 * dropping `Sec-CH-Prefers-Color-Scheme` here would silently narrow it.
 */
export const PUBLIC_VIEWER_VARY = 'Origin, Sec-CH-Prefers-Color-Scheme'

/**
 * The PUBLIC MARKETING PAGES' Content-Security-Policy.
 *
 * ⚠️ THERE IS NO NONCE HERE, AND IT IS NOT FOR WANT OF TRYING. A nonce-based policy is
 * the right answer and is impossible on this stack today. Measured 2026-09-05:
 *
 *   `proxy.ts` on the Node runtime  ->  `opennextjs-cloudflare build` fails:
 *                                        "Node.js middleware is not currently supported"
 *   the same file with `runtime: 'edge'` ->  the build fails earlier:
 *                                        "Proxy does not support Edge runtime"
 *
 * Both were reached with `pnpm build`, `pnpm typecheck` and the full suite GREEN — only
 * the Cloudflare build, the one that actually produces a deploy, fails. Nothing inside Next
 * can generate a per-request nonce: a layout cannot set a response header, and hashes cannot
 * work against dynamically-rendered pages whose inline flight data changes per request.
 * Since 2026-09-18, `worker.mjs` does it OUTSIDE Next (SE-04; see PUBLIC_PAGE_CSP below).
 *
 * So this constant's `script-src` still carries 'unsafe-inline'. next.config.mjs rightly
 * calls that a false sense of safety AGAINST INLINE INJECTION, and it is now only the
 * fallback the guard rewrites. The rest of this policy is not
 * theatre. `object-src 'none'`, `base-uri 'self'` and `form-action 'self'` each close a
 * real attack class that has nothing to do with inline scripts: base-tag hijacking of
 * every relative URL on the page, plugin-based execution, and a stolen page posting
 * credentials elsewhere. Those are worth having on their own.
 *
 * ⚠️ SCOPED TO AN EXPLICIT LIST OF PUBLIC PATHS. `/admin` keeps only `frame-ancestors
 * 'none'` from SECURITY_HEADERS, deliberately — see the note in next.config.mjs. Widening
 * this source would break the Payload login rather than fail loudly.
 *
 * ⚠️ WHICH MEANS A NEW PUBLIC PAGE SHIPS WITH NO CSP UNTIL IT IS ADDED HERE, and nothing
 * about that failure is visible: the page renders, every test passes, and only a header
 * dump shows the policy missing. `/privacy` and `/terms` were added on 2026-09-07 in the
 * same commit that created them. `publicSite.test.ts` pins this list, so at least the
 * omission cannot happen silently twice.
 *
 * ⚠️ THE BUYER PAGES ARE THEIR OWN LIST (2026-09-30), spread in below, so the admin host's
 * redirects (`siteHostRules.mjs`) and the page copy (`src/lib/familyPages.ts`) can be held
 * to the same addresses. `src/lib/familyPages.test.ts` fails when they differ.
 */
export const FAMILY_PAGE_SOURCES = [
  '/custom-teamwear-manufacturer',
  '/custom-activewear-manufacturer',
  '/custom-outerwear-manufacturer',
  '/private-label-casual-wear-manufacturer',
  '/custom-sports-accessories-manufacturer',
  '/custom-soccer-ball-manufacturer',
  // The football kit page (owner's plan, approved 2026-12-06).
  '/custom-football-kit-manufacturer',
  // Wave-1 commercial product-line and capability pages.
  '/custom-american-football-uniform-manufacturer',
  '/custom-leggings-and-sports-bra-manufacturer',
  '/custom-hoodie-and-tracksuit-manufacturer',
  '/custom-sublimation-sportswear-manufacturer',
  '/low-moq-sportswear-manufacturer',
]

/** The buyer guides and their index (2026-09-30). Held to `src/lib/guides.ts` by `guides.test.ts`. */
export const GUIDE_PAGE_SOURCES = [
  '/guides',
  '/guides/how-a-private-label-order-works',
  '/guides/3d-garment-reference',
  '/guides/minimum-order-and-samples',
  '/guides/garment-printing-methods',
  '/guides/sportswear-fabrics-and-weights',
  '/guides/private-label-packaging',
  '/guides/shipping-and-import-duties',
  // The cost guide and the country comparison (owner's approval, 2026-10-08).
  '/guides/cost-to-start-an-activewear-brand',
  '/guides/pakistan-vs-china-vs-turkey',
  // Wave 1 of the buyer library (owner's approval, 2026-11-05).
  '/guides/how-soccer-balls-are-made',
  '/guides/how-we-write-our-guides',
  // Waves 2 to 12 of the buyer library (owner approved every word, 2026-11-06), in `GUIDES` order.
  '/guides/how-to-vet-a-clothing-manufacturer',
  '/guides/clothing-labels',
  '/guides/apparel-trims',
  '/guides/sportswear-fibers',
  '/guides/yarn-count-and-denier',
  '/guides/sportswear-pattern-making',
  '/guides/stitch-and-seam-types',
  '/guides/outerwear-and-waterproof-fabrics',
  '/guides/dyeing-and-color-matching',
  '/guides/garment-cutting',
  '/guides/sportswear-compliance-by-market',
  '/guides/apparel-manufacturing-machinery',
  '/guides/apparel-design-software',
  '/guides/how-to-order-team-kits',
  '/guides/apparel-manufacturing-technology',
  // C1 (owner approved, 6 Nov 2026): the tech pack guide and its free template.
  '/guides/tech-pack-template',
  // C2, C3 and C7 (owner approved, 6 Nov 2026), HELD until the team's facts arrive.
  '/guides/aql-inspection',
  '/guides/fabric-and-garment-testing',
  '/guides/what-sportswear-buyers-ask',
]

/**
 * The policies hub and the approved policies (2026-10-07), in `POLICIES`' order. Held to
 * `src/lib/policies.ts` by `policies.test.ts`. The anti-harassment policy is deliberately
 * absent: the owner holds it until a complaints committee exists.
 */
export const POLICY_PAGE_SOURCES = [
  '/policies',
  '/policies/workplace-conduct',
  '/policies/health-and-safety',
  '/policies/health-and-vaccination',
  '/policies/equal-opportunity',
  '/policies/labor-rights',
  '/policies/quality',
  '/policies/environmental',
]

/**
 * The company pages (2026-10-07): careers and community, in `COMPANY_PATHS`' order. Held to
 * `src/lib/companyPages.ts` by `companyPages.test.ts`. Phase 5 adds `/press`. The about and
 * factory pages joined on 2026-10-09 (the about-factory build); their words are `aboutPages.ts`.
 */
export const COMPANY_PAGE_SOURCES = [
  '/careers',
  '/community',
  '/press',
  '/about',
  '/inside-the-factory',
]

/**
 * The FAQ hub and its topic pages (2026-10-07), in `FAQ_PATHS`' order. Held to
 * `src/lib/faqs.ts` by `newPagesWiring.test.ts`.
 */
export const FAQ_PAGE_SOURCES = [
  '/faq',
  '/faq/orders-and-samples',
  '/faq/quality-and-certifications',
  '/faq/shipping-and-importing',
  '/faq/fabrics-and-printing',
  '/faq/working-with-us',
]

/** The glossary (2026-10-07). Held to `src/lib/glossary.ts` by `newPagesWiring.test.ts`. */
export const GLOSSARY_PAGE_SOURCES = ['/glossary']

/**
 * The Journal (2026-10-07, PLAN.md E6): the hub and every post. `:slug` is one path segment
 * (`sourceMatches`), so it covers `/journal/rss.xml` too, which only gains the public pages'
 * headers. Held to `src/lib/journal.ts` by `newPagesWiring.test.ts`.
 */
export const JOURNAL_PAGE_SOURCES = ['/journal', '/journal/:slug']

/** The case studies (2026-10-07, PLAN.md E6): the hub and each one. As the Journal. */
export const CASE_STUDY_PAGE_SOURCES = ['/case-studies', '/case-studies/:slug']

/**
 * The soccer balls' 360° films, each on its own watch page (owner, 11 Dec 2026). Four exact paths,
 * not `/videos/:film`: there is no `/videos` page and no other film, so nothing else under it should
 * look like a page. Held to `src/lib/filmWatch.ts` (`FILM_WATCH_PATHS`) by `filmWatch.test.ts`.
 */
export const VIDEO_PAGE_SOURCES = [
  '/videos/kaizen-360',
  '/videos/maxfly-360',
  '/videos/kura-360',
  '/videos/orbx-360',
]

/**
 * The Russian section (owner's decision 2026-11-15; design in
 * `docs/superpowers/specs/2026-11-15-russian-section-design.md`). `/ru` + the English path, the
 * same rule as `ruPath` in `src/lib/locale.ts` (a .mjs cannot import TypeScript here; `locale.test.ts`
 * pins the two equal). Every English page has a twin EXCEPT a single journal post or case study,
 * whose words live in the database: the Russian hubs list the English posts (owner, same day).
 * The same headers apply, so the script guard and the isolation headers cover Russian pages too.
 */
export const ruSourcePath = (source) => (source === '/' ? '/ru' : `/ru${source}`)

export const RU_PAGE_SOURCES = [
  '/',
  '/products',
  '/contact',
  '/privacy',
  '/terms',
  ...FAMILY_PAGE_SOURCES,
  ...GUIDE_PAGE_SOURCES,
  ...POLICY_PAGE_SOURCES,
  ...COMPANY_PAGE_SOURCES,
  ...FAQ_PAGE_SOURCES,
  ...GLOSSARY_PAGE_SOURCES,
  '/journal',
  '/case-studies',
  ...VIDEO_PAGE_SOURCES,
].map(ruSourcePath)

export const PUBLIC_PAGE_SOURCES = [
  '/',
  '/products',
  '/contact',
  '/privacy',
  '/terms',
  ...FAMILY_PAGE_SOURCES,
  ...GUIDE_PAGE_SOURCES,
  ...POLICY_PAGE_SOURCES,
  ...COMPANY_PAGE_SOURCES,
  ...FAQ_PAGE_SOURCES,
  ...GLOSSARY_PAGE_SOURCES,
  ...JOURNAL_PAGE_SOURCES,
  ...CASE_STUDY_PAGE_SOURCES,
  ...VIDEO_PAGE_SOURCES,
  ...RU_PAGE_SOURCES,
]

/**
 * English HTML routes that expose an explicit `.md` twin (`<path>.md`) and a Russian `.md` twin
 * (`/ru<path>.md`). Shared by `publicViewerHeaders.mjs` (scoped `Link` discovery headers),
 * `siteHostRules.mjs` (`afterFiles` rewrites), and `pageCache.mjs` (Workers Cache).
 */
export const MD_TWIN_BASE_PATHS = [
  '/about',
  '/products',
  '/inside-the-factory',
  ...FAMILY_PAGE_SOURCES,
  ...GUIDE_PAGE_SOURCES.filter((source) => source !== '/guides'),
]

/** Every EN and RU HTML route with an explicit `.md` twin, mapped to its `.md` twin path. */
const MD_TWIN_FOR_HTML = new Map([
  ...MD_TWIN_BASE_PATHS.map((path) => [path, `${path}.md`]),
  ...MD_TWIN_BASE_PATHS.map((path) => [ruSourcePath(path), `${ruSourcePath(path)}.md`]),
])

/** All explicit `.md` twin URL paths (EN + RU). */
export const MD_TWIN_PATHS = Object.freeze([...MD_TWIN_FOR_HTML.values()])

/**
 * RFC 8288 `Link` discovery header for an HTML page: points to its `.md` twin (when one exists)
 * and the locale-appropriate `llms.txt` index (`/ru/llms.txt` for Russian pages, `/llms.txt` for
 * English pages). Scoped strictly to HTML pages in `publicPageCspRules`.
 */
function linkHeaderForPage(source) {
  const isRu = source === '/ru' || source.startsWith('/ru/')
  const llmsIndex = isRu ? '/ru/llms.txt' : '/llms.txt'
  const mdTwin = MD_TWIN_FOR_HTML.get(source)
  const links = []
  if (mdTwin) links.push(`<${mdTwin}>; rel="alternate"; type="text/markdown"`)
  links.push(`<${llmsIndex}>; rel="alternate"; type="text/markdown"`)
  return links.join(', ')
}

/**
 * ⚠️ THIS IS NOW THE FALLBACK, and the script guard's TRIGGER (SE-04, decided 2026-09-18).
 * worker.mjs rewrites every HTML response carrying EXACTLY this string. On that response it
 * swaps script-src's 'unsafe-inline' for a fresh 'nonce-…' and stamps the nonce on every
 * <script> (cspNonce.mjs). If the guard ever fails, pages are served with this policy
 * unchanged, and scripts/public-security-probe.mjs goes red.
 *
 * Editing this string changes the trigger. src/cspNonce.test.ts and src/cspNonceMarker.test.ts
 * pin that the five pages and the 404 carry exactly this string, and that the admin and the API
 * do not.
 */
/*
 * ⚠️ FOUR ADDITIONS ON 2026-09-29, FOR THE HOME PAGE'S LIVE 3D GARMENT (decision D24), and
 * each is one the garment pages' own policy already carries: `'wasm-unsafe-eval'` so the model
 * decoders can compile WebAssembly (it allows WebAssembly only, never `eval`), `blob:` images
 * and workers for textures and decoding, and the media host in connect-src for the model file.
 * The nonce guard (cspNonce.mjs) still swaps only `'unsafe-inline'` — `cspNonce.test.ts`
 * asserts `'wasm-unsafe-eval'` survives the swap — and this stays ONE string, because the
 * guard keys on exact equality with it.
 */
/*
 * ⚠️ THE TWO TRACKERS' HOSTS JOINED ON 2026-09-30 (owner decision): Google Analytics and
 * Apollo's visitor tracker, which run only after a visitor presses Accept on the cookie
 * choice. `packages/shared/src/consent.ts` has the account and the canonical list
 * (`TRACKER_CSP`); these are a pinned copy, because next.config.mjs loads this file under
 * plain Node, and `src/publicViewerHeaders.test.ts` fails if the copy drifts.
 * `d-code.liadm.com` (LiveIntent) is left out on purpose: that absence is what holds
 * Apollo to identifying companies, never people. PostHog joined on 2026-10-04 under the same
 * Accept and since 26 Nov 2026 needs no host: it loads and sends through `/rw` on the site's own
 * address, which `'self'` admits (consent.ts POSTHOG_PROXY_PATH); its replay recorder's `blob:`
 * worker is already admitted by `worker-src`.
 * Ahrefs Web Analytics joined on 2026-11-26 under the same Accept, by its one exact host,
 * `analytics.ahrefs.com`, in script-src and connect-src.
 */
/*
 * The Meta Pixel joined on 2026-12-09 under the same Accept, live site only: its code from
 * `connect.facebook.net`, its events as images to `www.facebook.com` (consent.ts META_PIXEL_ID).
 *
 * ⚠️ TURNSTILE JOINED ON 2026-11-11 (owner): `challenges.cloudflare.com` in script-src for its
 * api.js and in frame-src for the invisible challenge it runs in a frame. Nothing loads it on a
 * plain visit; `TurnstileOnInteract.tsx` adds it once a visitor starts filling in the contact form.
 */
/*
 * ⚠️ media-src JOINED ON 2026-12-11, FOR THE SOCCER BALLS' WATCH PAGES (`/videos/<ball>-360`): their
 * films play from https://media.wear-run.com, the R2 host that answers a range request with 206
 * (packages/shared/src/productFilms.ts says why the files live there). Until then there was no
 * media-src, so `default-src 'self'` governed video, and the /products and factory films, served
 * from the site's own /film/ (apps/cms/filmRange.mjs), still need `'self'`. ONE host, and that host is
 * already in img-src and connect-src. It is in this one string rather than a policy for /videos
 * alone, because the script guard nonces only a response carrying exactly this string
 * (cspNonce.mjs): a second policy would need a second trigger. `filmWatchCsp.test.ts` reads it out
 * of the build for the eight watch pages.
 */
export const PUBLIC_PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com https://www.googletagmanager.com https://assets.apollo.io https://analytics.ahrefs.com https://connect.facebook.net https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://media.wear-run.com https://media.wear-run.help https://*.google-analytics.com https://*.googletagmanager.com https://www.facebook.com",
  "font-src 'self'",
  "connect-src 'self' blob: https://media.wear-run.com https://cloudflareinsights.com https://static.cloudflareinsights.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://www.google.com https://aplo-evnt.com https://analytics.ahrefs.com",
  "media-src 'self' https://media.wear-run.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/**
 * Cross-origin isolation for the HTML surfaces (audit FA-O-07).
 *
 * `Cross-Origin-Opener-Policy: same-origin` severs the `window.opener` relationship, so a
 * page this site opens — or one that opens it — cannot reach into its browsing context.
 * Nothing here opens a cross-origin popup that needs to talk back, so it costs nothing.
 *
 * `Cross-Origin-Resource-Policy: same-origin` says this DOCUMENT may not be embedded as a
 * subresource by another origin. It complements `frame-ancestors 'none'` rather than
 * repeating it: that one covers frames, this one covers every other embedding path.
 *
 * ⚠️ COEP IS DELIBERATELY ABSENT, AND THAT IS THE WHOLE REASON THIS BLOCK IS SCOPED TO
 * PAGES. `Cross-Origin-Embedder-Policy: require-corp` demands a CORP header from every
 * cross-origin subresource — which here means every poster on media.wear-run.help. Any
 * that lacked one would silently stop rendering, and the gallery's whole content is
 * posters. It buys cross-origin isolation this site has no use for: there is no
 * SharedArrayBuffer and no high-resolution timer anywhere in it.
 *
 * ⚠️ AND WHY THESE ARE NOT IN `SECURITY_HEADERS`, which applies to every route including
 * `/api/*`. The viewer fetches the public API from another origin. CORP's interaction with
 * a CORS fetch is subtler than it looks, and the failure mode — the 3D pages rendering
 * "REFERENCE UNAVAILABLE" intermittently — is the exact incident `src/endpoints/
 * publicViewer.ts` already documents from the Vary/ACAO episode. Scoping to the five
 * pages that are documents makes that impossible rather than unlikely.
 */
const PUBLIC_PAGE_ISOLATION = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
]

/**
 * ⚠️ AN EMPTY `Critical-CH`, SO A FIRST VISIT IS ONE FETCH, NOT TWO (2026-09-29).
 *
 * `withPayload` sends `Critical-CH: Sec-CH-Prefers-Color-Scheme` on every path, for the admin's
 * theme. Chrome treats a critical hint it did not send as a reason to discard the response and
 * request the page again, and on a first visit it never has. Measured with Lighthouse 13.5.0
 * (mobile) on the live /products, 2026-09-29: a 307 from the page to itself before every run,
 * costing 0.7–3.0 s before the first byte; sending the hint up front removed it and brought
 * First Contentful Paint from 1.8–2.2 s to 1.4–1.6 s. The public pages never read the hint —
 * their theme is CSS, `prefers-color-scheme` — so here nothing is critical. ⚠️ Measured on the
 * OpenNext build: the empty value is DROPPED, so the page carries no `critical-ch` header at all.
 * That is equally correct; a `curl -I` that shows none is this rule working, not missing. `Accept-CH` and
 * `Vary` stay as Payload set them, and /admin keeps its own Critical-CH (the rule is scoped to
 * the five pages, like the policy above).
 */
const NO_CRITICAL_CLIENT_HINTS = { key: 'Critical-CH', value: '' }

export const publicPageCspRules = PUBLIC_PAGE_SOURCES.map((source) => ({
  source,
  headers: [
    { key: 'Content-Security-Policy', value: PUBLIC_PAGE_CSP },
    ...PUBLIC_PAGE_ISOLATION,
    NO_CRITICAL_CLIENT_HINTS,
    { key: 'Link', value: linkHeaderForPage(source) },
  ],
}))

/**
 * The CSP for everything else — which in practice means THE 404 (audit FA-O-01).
 *
 * ⚠️ THE BRANDED 404 SHIPPED WITH NO POLICY AT ALL. Measured 2026-09-07 on the real
 * build: `/` and `/products` answered with the full `PUBLIC_PAGE_CSP`, and
 * `/definitely-not-a-page` answered `content-security-policy: frame-ancestors 'none'` —
 * no `default-src`, no `script-src`, no `form-action`. `PUBLIC_PAGE_SOURCES` is an
 * explicit list of five paths and a 404 is by definition not on any list, so the page a
 * visitor reaches by mistyping a URL was the one page with no policy.
 *
 * ⚠️ AND AN EXPLICIT LIST IS STILL RIGHT FOR THOSE FIVE. This rule is appended BEFORE
 * them, so for `/`, `/products`, `/contact`, `/privacy` and `/terms` the later, explicit
 * rule wins — last matching rule wins in Next, which is the whole mechanism this file
 * exists to exploit. Nothing about those five changes.
 *
 * ⚠️ THE LOOKAHEAD IS THE DANGEROUS PART, AND IT IS WHY THIS IS VERIFIED IN THE BUILD.
 * The comment on PUBLIC_PAGE_SOURCES warns that a wrong negative lookahead reaches
 * `/admin` — where this policy has no `unsafe-eval` and would break the Payload login,
 * on the side of the system that holds the password. `sourceMatches` below cannot model
 * a custom regex parameter (it rewrites `:name` to `[^/]+` and knows nothing of
 * `(?!…)`), so asserting against it would prove nothing. `src/notFoundCsp.test.ts`
 * compiles the regex Next actually emitted into `.next/routes-manifest.json` and checks
 * `/admin` and `/api/*` against THAT.
 *
 * ⚠️ AND SINCE 2026-09-16 COOP AND CORP TOO, with CORP deliberately `cross-origin`. This
 * rule reaches the text files the site's code serves as well as documents, and
 * `same-origin` here would change how other origins may fetch /robots.txt, as a side
 * effect. It does not reach the static images in production. See OTHER_PATH_ISOLATION.
 */
/*
 * ⚠️ THE ROOTS, NOT THE PREFIXES. The first version was `(?!admin|api/)`, which also
 * excluded `/administrator` — a path that does not exist here, and whose 404 would
 * therefore have been the one page still shipping without a policy. `(?:/|$)` pins the
 * exclusion to the two real route roots.
 */
export const OTHER_PAGE_CSP_SOURCE = '/:path((?!admin(?:/|$)|api(?:/|$)).*)'

/**
 * Cross-origin headers for everything the five pages do not cover (audit SE-05): the 404
 * and the text files the site's code serves (/robots.txt, /sitemap.xml, /llms.txt).
 * Measured live 2026-09-16: those answered with neither header.
 *
 * ⚠️ NOT THE STATIC FILES. /og-default.png, /icon.svg, /favicon.ico and
 * /apple-touch-icon.png are answered by Workers Static Assets BEFORE the Worker runs
 * (wrangler.jsonc sets no `run_worker_first`), so no next.config header reaches them in
 * production. Measured live 2026-09-17: they carry no Content-Security-Policy either,
 * while /robots.txt and the 404 do. Only `next start`, which the browser tests use,
 * applies this rule to them.
 *
 * `Cross-Origin-Opener-Policy: same-origin` only ever applies to a document, so on a text
 * file it does nothing, and on the 404 it does what it does on the five pages.
 *
 * `Cross-Origin-Resource-Policy: cross-origin`, deliberately NOT `same-origin`: the text
 * files are meant to be read by anyone, and `cross-origin` says so openly without changing
 * anything that works today. The five pages still end `same-origin`, because their own
 * rules come later and win.
 */
export const OTHER_PATH_ISOLATION = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
]

export const notFoundCspRule = {
  source: OTHER_PAGE_CSP_SOURCE,
  headers: [{ key: 'Content-Security-Policy', value: PUBLIC_PAGE_CSP }, ...OTHER_PATH_ISOLATION],
}

/**
 * Explicit header rules for the dynamic text/XML feeds (`/llms-full.txt`, `/ru/llms.txt`, and
 * `/journal/rss.xml`). Appended AFTER `publicPageCspRules` so `/journal/rss.xml` overrides the
 * `same-origin` CORP and `Link` header inherited from `/journal/:slug`, and all feeds drop
 * Payload's `Critical-CH` hint (`NO_CRITICAL_CLIENT_HINTS`).
 */
export const PUBLIC_FEED_SOURCES = ['/llms-full.txt', '/ru/llms.txt', '/journal/rss.xml']

const publicFeedHeaderRules = PUBLIC_FEED_SOURCES.map((source) => ({
  source,
  headers: [
    { key: 'Content-Security-Policy', value: PUBLIC_PAGE_CSP },
    ...OTHER_PATH_ISOLATION,
    NO_CRITICAL_CLIENT_HINTS,
    ...(source === '/journal/rss.xml' ? [{ key: 'Link', value: '' }] : []),
  ],
}))

const publicViewerVaryRule = {
  source: PUBLIC_VIEWER_SOURCE,
  headers: [{ key: 'Vary', value: PUBLIC_VIEWER_VARY }],
}

/**
 * Append the rule AFTER whatever the wrapped config produced — including
 * Payload's blanket `/:path*` rule. Last matching rule wins in Next, and being
 * last is the entire point of this function.
 */
export function withPublicViewerVary(config) {
  const inner = config.headers
  return {
    ...config,
    // ⚠️ ORDER IS THE WHOLE MECHANISM. Next applies matching rules in order and the LAST
    // one wins, and `withPayload` appends its own blanket `/:path*` rule after whatever
    // nextConfig.headers() returns. These therefore go after BOTH: the Vary rule for the
    // public viewer API, then the CSP for the three marketing pages, which overrides the
    // weaker `frame-ancestors`-only policy SECURITY_HEADERS sets for everything else.
    headers: async () => [
      ...((await inner?.()) ?? []),
      publicViewerVaryRule,
      // Before the five explicit pages on purpose — they must win for themselves, and
      // this catches everything else, which in practice is the 404. See its docblock.
      notFoundCspRule,
      ...publicPageCspRules,
      ...publicFeedHeaderRules,
    ],
  }
}

/**
 * Model Next's own matching well enough to assert PRECEDENCE in a test.
 *
 * This exists because the previous fix was verified against the handler's return
 * value, which was genuinely correct and still not what shipped. A test has to ask
 * "what does the last matching rule say", not "did we set it somewhere".
 */
export function sourceMatches(source, pathname) {
  const pattern = source
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\/:[A-Za-z_][A-Za-z0-9_]*\*/g, '(?:/.*)?')
    .replace(/:[A-Za-z_][A-Za-z0-9_]*/g, '[^/]+')
  return new RegExp(`^${pattern}$`).test(pathname)
}

/** The value a client actually receives: last matching rule wins. */
export function effectiveHeader(rules, pathname, key) {
  let value
  for (const rule of rules ?? []) {
    if (!sourceMatches(rule.source, pathname)) continue
    for (const header of rule.headers ?? []) {
      if (header.key.toLowerCase() === key.toLowerCase()) value = header.value
    }
  }
  return value
}
