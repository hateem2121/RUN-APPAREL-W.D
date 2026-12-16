// E2E fixture server: serves the built viewer (SPA fallback) plus a mock
// public viewer API shaped exactly like the CMS endpoint, with assets from
// the asset-pipeline output (run `pnpm seed:assets` first).
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants as zlib } from 'node:zlib'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.resolve(dirname, '../dist')
const ASSETS = path.resolve(dirname, '../../../tools/asset-pipeline/output')
const PORT = Number(process.env.PORT ?? 4173)

/** A seeded asset's size in bytes, or null before `pnpm seed:assets` has made it. */
function fixtureBytes(name) {
  const file = path.join(ASSETS, name)
  return existsSync(file) ? statSync(file).size : null
}

// Apply the generated dist/_headers "/*" block (incl. the CSP) to every
// response, so the e2e suite validates the real Content-Security-Policy the way
// Cloudflare will serve it — a missing directive surfaces as a securitypolicy
// violation in the webgl spec instead of only in production.
function loadGlobalHeaders() {
  const p = path.join(DIST, '_headers')
  if (!existsSync(p)) return {}
  const out = {}
  let inGlobal = false
  for (const raw of readFileSync(p, 'utf8').split('\n')) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    if (!/^\s/.test(raw)) {
      inGlobal = raw.trim() === '/*'
      continue
    }
    if (!inGlobal) continue
    const idx = raw.indexOf(':')
    if (idx > 0) out[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim()
  }
  // `upgrade-insecure-requests` is the one production directive that cannot
  // survive here: this fixture serves plain HTTP, and the directive rewrites
  // every asset request to https://localhost:4173, which has no listener.
  //
  // Chromium exempts localhost from the upgrade, so this was invisible for as
  // long as the suite was Chromium-only. WebKit does not — under it the whole
  // bundle failed to load with "A TLS error caused the secure connection to
  // fail" and the SPA rendered an empty shell, which looks exactly like the app
  // being broken in Safari. It is not; production is HTTPS and the directive is
  // correct there. Everything else in the CSP is replayed verbatim, which is
  // what catches the real violations (blob:, the decoders, wasm-unsafe-eval).
  if (out['Content-Security-Policy']) {
    out['Content-Security-Policy'] = out['Content-Security-Policy']
      .split(';')
      .map((directive) => directive.trim())
      .filter((directive) => directive !== 'upgrade-insecure-requests')
      .join('; ')
  }
  return out
}
const GLOBAL_HEADERS = loadGlobalHeaders()

/**
 * ⚠️ COMPRESSED ONLY WHEN A TEST ASKS (`x-e2e-compress: 1`), AS THE LIVE SITE ALWAYS IS.
 *
 * Cloudflare sends this app's text files as brotli: the live stylesheet, 36,533 B, arrived as
 * 8,805 B, and Node's brotli at quality 4 makes 8,797 B of the same file (measured 2026-10-01), so
 * quality 4 it is. Fonts and models are already compressed, and production leaves them alone too.
 *
 * firstPaint.spec.ts (RO-08) asks for it. Uncompressed, every stylesheet byte cost that test about
 * five times its own download time, sharing a 50,000 B/s line with the scripts and fonts — 1,253 B
 * of menu styles read as +120 ms (4,776 → 4,896 ms), where a real visitor gets the brotli file.
 * Opt-in, never global: the 1,100 other tests were measured against this server exactly as it is,
 * and the content-length note below records what one small "harmless" change did to them.
 */
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt'])

function sendBody(req, res, body, ext) {
  const wanted =
    req.headers['x-e2e-compress'] === '1' &&
    /\bbr\b/.test(String(req.headers['accept-encoding'] ?? '')) &&
    COMPRESSIBLE.has(ext)
  if (!wanted) {
    res.end(body)
    return
  }
  res.setHeader('content-encoding', 'br')
  res.setHeader('vary', 'accept-encoding')
  res.end(brotliCompressSync(Buffer.from(body), { params: { [zlib.BROTLI_PARAM_QUALITY]: 4 } }))
}

/**
 * Remove the Cloudflare Web Analytics beacon from the served shell.
 *
 * The beacon is a real `<script src>` pointing at static.cloudflareinsights.com.
 * Left in, every page load in this suite — 66 tests across four browsers — makes a
 * live cross-origin request to Cloudflare. Two consequences, both unwanted:
 *
 *  - `page.goto` waits for the `load` event, so a slow or unreachable third party
 *    turns into test latency and, intermittently, a failure. The first test in
 *    viewer.spec.ts already has a documented cold-start flake (see
 *    playwright.config.ts); a network-shaped second source of the same symptom
 *    would make that one impossible to tell apart from a real regression.
 *  - It would fire a pageview per test run. Cloudflare matches the reporting
 *    hostname by suffix so localhost:4173 ought to be discarded, but beaconing from
 *    CI at all is noise aimed at analytics whose entire purpose is counting real QR
 *    scans.
 *
 * Stripped here rather than made conditional at build time, so the artefact this
 * suite exercises stays byte-for-byte what ships apart from this one tag. The
 * beacon's only risky property — that a `src` script must never contribute a CSP
 * hash — is covered by scripts/csp.test.ts and re-verified against the live header
 * after each deploy.
 */
function stripBeacon(html) {
  return html
    .replace(
      /<script[^>]*static\.cloudflareinsights\.com[^>]*>\s*<\/script>/gi,
      '<!-- cf beacon omitted: e2e runs offline -->',
    )
    .replace(
      // Since 2026-10-08 the beacon is added by an inline loader (packages/shared/src/
      // analyticsBeacon.ts). It already skips an automated browser, but two suites lift
      // `navigator.webdriver` on purpose, so it goes too. Its body holds no `<`.
      /<script[^>]*>[^<]*static\.cloudflareinsights\.com[^<]*<\/script>/gi,
      '<!-- cf beacon loader omitted: e2e runs offline -->',
    )
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.hdr': 'image/vnd.radiance',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
}

/**
 * The colourways N001 actually ships, read from
 * `GET https://cms.wear-run.help/api/public/viewer/n001/wine` on 2026-08-13.
 *
 * WHY THEY WERE CHANGED. This fixture carried navy / black / crimson, and only
 * `black` had ever existed in production — the live garment is wine / blush /
 * butter / lime / black. So the axe scan and the Lighthouse run both audited
 * `/n001/navy`, a colourway the site answers with the stale-QR fallback. The
 * DOM shape happened to be close enough that nothing failed, which is exactly
 * the shape of this repo's most expensive recurring bug: "the test fixtures
 * could not exhibit the failure" (root CLAUDE.md). Fixtures that drift from
 * production are a gate that has quietly stopped describing production.
 *
 * `butter` is worth keeping for a second reason. At #FDFDC8 it is the
 * near-white swatch that `.colourway-tab__swatch` draws its inset ring for —
 * the ring that was missing in production until 2026-08-13 because `page.css`
 * read an undefined `var(--paper)`. Without a near-white colourway here, no
 * test can ever exhibit that class of bug either.
 *
 * 🟢 `lime` was DELIBERATELY ABSENT until 2026-08-30, when it joined the array
 * below as the 4th colourway to close the four-vs-five fixture gap. The
 * retired-colourway notice moved to `navy` in that same change — a slug that has
 * never existed in production — and both `a11y.spec.ts` and `viewer.spec.ts` now
 * visit `/n001/navy` for it. Adding `navy` here would silently turn those tests
 * into second scans of a healthy page, which is the exact hazard the old version
 * of this note described for `lime`.
 *
 * ⚠️ `variantId` IS NOT the production value and must not be "corrected" to it.
 * Production reports `Colorway 2`..`Colorway 6`; these name variants inside the
 * SEEDED PLACEHOLDER GLB, which `pnpm seed:assets` builds from
 * `tools/asset-pipeline/src/placeholders.ts`. `webgl.spec.ts` asserts
 * `model-viewer.variantName` equals one of them — it is the check that proves the
 * real KHR_materials_variants swap happened — so this field must match the asset
 * on disk, not the live CMS.
 *
 * ⚠️ ONE SLUG, ONE VARIANT — do not collapse two slugs onto one id again.
 * Until 2026-08-31 the placeholder carried only N001-NAVY / N001-BLACK /
 * N001-CRIMSON, so blush, butter AND lime all pointed at N001-CRIMSON. Three
 * consequences, none of which failed a test:
 *   1. A swap that had to reach the 4th or 5th variant could not be expressed —
 *      the exact bug that shipped on 2026-08-27, where model-viewer built only
 *      the arriving colourway's materials and four of five flickered.
 *   2. FOUR OF FIVE POSTER URLS 404'd. The poster path below is built from these
 *      slugs, and only `black` existed on disk.
 *   3. The retired-colourway fallback points at the default colourway's poster,
 *      so that path served a 404 as well.
 * The placeholder now ships five colourways under production's own slugs, so all
 * three are closed at once.
 */
const COLOURWAYS = [
  {
    slug: 'wine',
    displayName: 'Wine',
    variantId: 'N001-WINE',
    hasRender: true,
    hexSwatch: '#825353',
    sequence: 1,
    isDefault: true,
  },
  {
    // ⚠️ A TWO-WORD NAME, 20 CHARACTERS, ADDED 2026-09-04 TO CLOSE A SECOND
    // FIXTURE GAP — and it is the longest one production actually ships, not a
    // stress value. This fixture served five single words ('Wine', 'Blush',
    // 'Butter', 'Lime', 'Black', 4-6 chars) while SIX of the eleven live products
    // ship two-word colourways: 'Pebble / Optic White' (20), 'Bottle Green / Mint'
    // (19), 'Blush / Powder Blue' (19), 'Powder Blue / Teal' (18), 'Lavender /
    // Indigo' (17), 'Blush / Fuchsia' (15).
    //
    // The consequence, measured on the live site 2026-09-04 at 844x390: the rail
    // wraps 4 + 1 and strands one swatch alone beside three empty cells. The test
    // written to prevent exactly that — "never strands a single swatch on its own
    // row" — PASSED, because a long word widens every equal-width column and short
    // words never trigger it. Same shape as the four-vs-five gap closed on
    // 2026-08-30 directly below: the gate could not see the defect it exists for.
    //
    // The SLUG stays 'blush' so no URL, no retired-colourway route and no existing
    // assertion moves; only the label a human reads gets longer. 'Blush' was chosen
    // because it was the one display name with zero references in any test.
    slug: 'blush',
    displayName: 'Pebble / Optic White',
    variantId: 'N001-BLUSH',
    hasRender: true,
    hexSwatch: '#F7CDCD',
    sequence: 2,
    isDefault: false,
  },
  {
    slug: 'butter',
    displayName: 'Butter',
    variantId: 'N001-BUTTER',
    hexSwatch: '#FDFDC8',
    sequence: 3,
    isDefault: false,
  },
  {
    // ⚠️ ADDED 2026-08-30 TO CLOSE A FIXTURE GAP, and it changes what the layout
    // assertions can see. serve.mjs served FOUR colourways while production ships
    // FIVE, so `motion-and-layout.spec.ts`'s label-overflow gate could not fail:
    // under equal columns at 320px, four buttons give 71.2px each against
    // production's 55.4px, and "03 Butter" is 55.2px wide — it fitted in the fixture
    // and overflowed in production. The gate could not see the defect it exists for.
    //
    // The retired-colourway URL moved to `navy` in the same change (see below).
    slug: 'lime',
    displayName: 'Lime',
    variantId: 'N001-LIME',
    hasRender: true,
    hexSwatch: '#D6F26B',
    sequence: 4,
    isDefault: false,
  },
  {
    slug: 'black',
    displayName: 'Black',
    variantId: 'N001-BLACK',
    hexSwatch: '#262727',
    sequence: 5,
    isDefault: false,
  },
]

const siteSettings = {
  companyName: 'RUN APPAREL (PVT) LTD',
  email: 'inquiry@wear-run.com',
  whatsappNumber: '+923361777313',
  temporaryWordmark: 'RUN APPAREL',
  footerLine: 'RUN THE EXTRA MILE.',
  legalLine: '© RUN APPAREL (PVT) LTD',
}

function colourwayPayload(origin, c) {
  return {
    variantId: c.variantId,
    displayName: c.displayName,
    slug: c.slug,
    sequence: c.sequence,
    poster: {
      url: `${origin}/fixtures/placeholders/n001-${c.slug}-poster.webp`,
      alt: `Velocity Performance Tee in ${c.displayName}`,
      width: 1200,
      height: 1500,
      mimeType: 'image/webp',
    },
    // THREE of five colours carry an HD studio render (2026-09-27), because production
    // has both kinds on one garment (Aggressor Uniform: 3 renders for 5 colours) and a
    // fixture where every colour had one could never show the button's absence. The
    // path is its own, never a poster's, so a test can prove the page asks for no
    // render before the visitor does.
    render: c.hasRender
      ? {
          url: `${origin}/fixtures/renders/n001-${c.slug}.png`,
          alt: `Velocity Performance Tee in ${c.displayName}, studio render`,
          width: 1200,
          height: 1500,
          mimeType: 'image/png',
        }
      : null,
    // Its screen-sized copy (polish D9 / F16, 2026-10-04), at a path of its own, so a test can
    // prove the 3D window asks for the copy and only FULL SCREEN asks for the full render.
    renderScreen: c.hasRender
      ? {
          url: `${origin}/fixtures/renders/n001-${c.slug}-screen.png`,
          alt: `Velocity Performance Tee in ${c.displayName}, studio render`,
          width: 1200,
          height: 1500,
          mimeType: 'image/png',
        }
      : null,
    glbUrl: null,
    glbBytes: null,
    isDefault: c.isDefault,
    altText: `Velocity Performance Tee in ${c.displayName}`,
    hexSwatch: c.hexSwatch,
  }
}

// `colourSlug === null` mirrors GET /api/public/viewer/:productSlug — the
// visitor named no colour. It must NOT come back flagged as a retired-colourway
// fallback, or the page tells them a colour was discontinued when none was.
// Keep this in step with apps/cms/src/endpoints/projectViewer.ts.
// Products this fixture serves. `n002` has no finished 3D file, which is the
// state a published-but-modelless product is in. Without it the poster-fallback
// path and its diagnostic could not be exercised by any test — the same
// "the fixture cannot exhibit the failure" gap that hid three production bugs.
//
// ⚠️ `shortDescription` IS SET ON n001 AND DELIBERATELY ABSENT ON n002, added
// 2026-08-17. Both branches are real production states and BOTH must be
// renderable here: every product that existed before the field was added has no
// description, so <ProductPanel>'s fallback paragraph is what the live catalogue
// shows today — and a fixture with no description anywhere can only ever exercise
// the fallback, which is how a broken description path would ship green. Same
// gap, same shape, as the three production bugs CLAUDE.md opens with.
const PRODUCTS = {
  n001: {
    productCode: 'N001',
    productName: 'Velocity Performance Tee',
    // Production garments carry a type since 2026-09-30; n002 below has none on purpose,
    // so both branches of the page title are exercised in a real browser.
    garmentType: "Men's Training Tee",
    hasGlb: true,
    shortDescription:
      'A race-fit training tee built for long summer mileage. Recycled face yarn, ' +
      'bonded shoulder seams and a dropped back hem that stays put at speed.',
  },
  n002: { productCode: 'N002', productName: 'Sample Without Model', hasGlb: false },
  // n002's state ON PURPOSE: "3D coming soon" ticked (owner decision 2026-10-08, Structure Polo
  // Set). The pair lets one test prove the calm note here AND the alarm still firing on n002.
  n003: {
    productCode: 'N003',
    productName: 'Sample Coming Soon',
    hasGlb: false,
    modelComingSoon: true,
  },
  // A printed layer under a band 2.5 mm in front of it (tools/asset-pipeline/src/placeholders.ts
  // → buildCoverFixture), with the print nudge the pipeline writes today and with the -8/-8
  // that hid the Minecut waistband. covered-print-webgl.spec.ts renders both (2026-09-27).
  'zcover-new': {
    productCode: 'ZCOVER-NEW',
    productName: 'Covered Print Fixture',
    hasGlb: true,
    glbFile: 'placeholders/cover-new.glb',
  },
  'zcover-old': {
    productCode: 'ZCOVER-OLD',
    productName: 'Covered Print Fixture',
    hasGlb: true,
    glbFile: 'placeholders/cover-old.glb',
  },
}

// "More from this category" (polish S6): what the CMS sends with n001's answer, the four garments
// after it in its category (apps/cms/src/endpoints/relatedGarments.ts). n001 only, so every other
// product answers WITHOUT the field, as an answer cached before it existed does, and draws no
// section. The names are the catalogue's worst (garmentCopy.ts: one longer than any live name, the
// widest word, and the hyphenated words a two-up phone card must keep whole). The pictures are on
// the media host, so the page asks this server's stand-in for Cloudflare's copies (below).
const RELATED = [
  ['zrel-jacket', 'black', 'THE VELOCITY MATRIX JACKET', 'ZREL-01'],
  ['zrel-vneck', 'wine', 'PERFORMANCE V-NECK TEE', 'ZREL-02'],
  ['zrel-hoodie', 'navy', 'METRO-SHIELD ZIP-UP HOODIE', 'ZREL-03'],
  ['zrel-short', 'black', 'TRAINING SHORT', 'ZREL-04'],
].map(([slug, colourSlug, productName, productCode]) => ({
  slug,
  colourSlug,
  productName,
  productCode,
  imageUrl: `https://media.wear-run.com/fixtures/related/${slug}.webp`,
}))

/*
 * Cloudflare's card copies, `/cdn-cgi/image/<options>/<source>`, on the page's own address
 * (packages/shared/src/cardImage.ts). Only the options a firewall rule allows in production are
 * answered; anything else is the 403 that rule sends, which `onerror=redirect` does not catch,
 * so a change to a width or the quality empties the cards here as it would live.
 *
 * The answer is a picture exactly the requested size, and that is what lets a test measure the
 * page's `sizes`: a browser that chose the `w`-wide copy draws it at `w / density`, and its
 * density-corrected `naturalWidth` is then the width `sizes` promised (e2e/related.spec.ts).
 */
const CARD_COPY =
  /^\/cdn-cgi\/image\/fit=scale-down,width=(400|720|1080),height=(\d+),quality=90,format=auto,onerror=redirect\/https:\/\/media\.wear-run\.com\/.+$/

function cardCopy(pathname) {
  const match = pathname.match(CARD_COPY)
  if (!match || Number(match[2]) !== Number(match[1]) * 1.25) return null
  const [width, height] = [match[1], match[2]]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#8a8578"/></svg>`
}

// Per-key request counts for the stall route below. Keyed so tests running in parallel never share a counter.
const STALL_COUNTS = new Map()

function viewerPayload(origin, colourSlug, productSlug = 'n001') {
  const meta = PRODUCTS[productSlug]
  const colourways = COLOURWAYS.map((c) => colourwayPayload(origin, c))
  const requested =
    colourSlug === null ? null : (colourways.find((c) => c.slug === colourSlug) ?? null)
  const unavailable = colourSlug !== null && requested === null
  const fallback = colourways.find((c) => c.isDefault)
  const retiredMessage =
    'The colorway linked by this QR is no longer active. You are viewing the current available reference.'
  return {
    product: {
      productCode: meta.productCode,
      slug: productSlug,
      productName: meta.productName,
      // `?? ''` mirrors projectViewer.ts exactly: the API always emits a string,
      // so the viewer's `||` fallback is the only thing that decides.
      shortDescription: meta.shortDescription ?? '',
      garmentType: meta.garmentType ?? '',
      category: 'Sportswear',
      variantMode: 'single-glb-variants',
      glbUrl: meta.hasGlb ? `${origin}/fixtures/${meta.glbFile ?? 'n001.glb'}` : null,
      // The model's size, as the CMS sends it since polish F12 (2026-10-04): production's models
      // arrive gzipped with no `content-length`, like this server's (below), and this is the
      // total the percentage is drawn from. Read off the real file so it can never drift.
      glbBytes: meta.hasGlb ? fixtureBytes(meta.glbFile ?? 'n001.glb') : null,
      // Only n003 sends it, as projectViewer.ts does only while the box is ticked and no model
      // exists; every other product answers WITHOUT the key, as an older cached answer does.
      ...(meta.modelComingSoon ? { modelComingSoon: true } : {}),
      posterFallback: fallback.poster,
      fabricComposition: 'Recycled polyester / elastane',
      gsm: '160 GSM',
      performanceFeatures: ['Moisture management', 'Four-way stretch'],
      garmentFit: 'Athletic regular',
      // The four fields grouped, each bullet with its glossary note, as the CMS builds them since
      // polish D10 (projectViewer.ts: `specGroups(fields, specNote)`). Written out because this
      // server is plain Node and cannot import the TypeScript glossary; `spec-features.spec.ts`
      // asks the shared package for the same answer and fails if the two differ. Two bullets have
      // no note ("elastane", "Athletic regular"), as a term the glossary lacks would in production.
      specs: [
        {
          key: 'fabric',
          heading: 'Fabric',
          items: [
            {
              text: 'Recycled polyester',
              note: 'Polyester made from recycled plastic, such as used bottles, rather than new material.',
            },
            { text: 'elastane', note: null },
          ],
        },
        {
          key: 'weight',
          heading: 'Weight',
          items: [
            {
              text: '160 GSM',
              note: 'How heavy the fabric is, in grams per square meter: light, an easy layer.',
            },
          ],
        },
        { key: 'fit', heading: 'Fit', items: [{ text: 'Athletic regular', note: null }] },
        {
          key: 'performance',
          heading: 'Performance',
          items: [
            {
              text: 'Moisture management',
              note: 'Moves sweat away from the skin, to keep you dry.',
            },
            {
              text: 'Four-way stretch',
              note: 'Stretches across and along the fabric, so it moves every way you do.',
            },
          ],
        },
      ],
      customisationIntroHtml:
        '<p>Send us a finished design, a tech pack, artwork, a reference image — or simply an idea.</p>',
      customisationSteps: [
        {
          number: 1,
          title: 'SHARE YOUR STARTING POINT',
          body: 'A design, tech pack, artwork or idea.',
        },
        {
          number: 2,
          title: 'DEFINE THE PRODUCT',
          body: 'Fabric, color, fit, trims, performance.',
        },
        { number: 3, title: 'ADD YOUR BRAND', body: 'Logos, labels, prints, embroidery.' },
        { number: 4, title: 'SAMPLE, REFINE AND PRODUCE', body: 'Approve, refine, produce.' },
      ],
      camera: {
        frontCameraOrbit: '0deg 82deg 105%',
        backCameraOrbit: '180deg 82deg 105%',
        sideCameraOrbit: '90deg 82deg 105%',
        cameraTarget: 'auto auto auto',
        defaultFieldOfView: '30deg',
      },
      retiredMessage,
    },
    colourways,
    selectedColourway: requested ?? fallback,
    requestedColourwayUnavailable: unavailable,
    fallbackMessage: unavailable ? retiredMessage : null,
    siteSettings,
    related: productSlug === 'n001' ? RELATED : undefined,
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const origin = `http://localhost:${PORT}`

  // Mirror Cloudflare applying the "/*" headers (CSP + security headers) to
  // every response.
  for (const [key, value] of Object.entries(GLOBAL_HEADERS)) res.setHeader(key, value)

  // The `/render` screenshot route was mirrored here until 2026-08-17, along
  // with a hand-copy of renderGuard.ts's host check. Both went with the
  // automatic poster capture they served.

  // Mock public viewer API. Both real routes: with and without a colour segment.
  const apiMatch = url.pathname.match(/^\/api\/public\/viewer\/([^/]+)(?:\/([^/]+))?$/)
  if (apiMatch) {
    res.setHeader('content-type', 'application/json')
    if (!(apiMatch[1] in PRODUCTS)) {
      res.statusCode = 404
      res.end(
        JSON.stringify({
          error: 'not_found',
          message: 'This product reference is not currently available.',
        }),
      )
      return
    }
    res.end(JSON.stringify(viewerPayload(origin, apiMatch[2] ?? null, apiMatch[1])))
    return
  }

  if (url.pathname.startsWith('/cdn-cgi/image/')) {
    const svg = cardCopy(url.pathname)
    if (!svg) {
      res.statusCode = 403
      res.end('Forbidden')
      return
    }
    res.setHeader('content-type', 'image/svg+xml')
    res.end(svg)
    return
  }

  // A model request that answers 200 with its headers and then sends NOTHING, for the first N requests per key —
  // exactly what Cloudflare's Islamabad edge did on 2026-09-24 (issue #41; its analytics logged status 499, 0
  // bytes). Not a slow file and not a 5xx: both of those settle on their own, and this must not.
  //   /fixtures/stall/<key>/<n>/<file>
  // Request n+1 for a key falls through to the real file below, which is what lets TRY 3D AGAIN be shown to
  // recover. The held response is released when the browser aborts it (the viewer's retry does exactly that).
  // The FIRST request sends the file's first 64 KB before going silent, so the suite also covers a stall AFTER
  // bytes arrived — the case where the readout must reset to 0 for "TRYING AGAIN" to show. Later ones send nothing:
  // a prefix on every retry would satisfy "bytes arrived" and hide the retry line a moment after it appeared.
  const stallMatch = url.pathname.match(/^\/fixtures\/stall\/([\w-]+)\/(\d+)\/(.+)$/)
  if (stallMatch) {
    const [, key, n, rest] = stallMatch
    const seen = (STALL_COUNTS.get(key) ?? 0) + 1
    STALL_COUNTS.set(key, seen)
    if (seen <= Number(n)) {
      res.writeHead(200, { 'content-type': 'model/gltf-binary' })
      res.flushHeaders()
      if (seen === 1) {
        const file = path.join(ASSETS, rest)
        if (existsSync(file)) res.write(readFileSync(file).subarray(0, 64 * 1024))
      }
      return
    }
    url.pathname = `/fixtures/${rest}`
  }

  // HD studio renders: the seeded poster PNGs, served under a path of their own.
  // `-screen`: the screen-sized copy (D9 / F16) is the same seeded file under its own name.
  const renderMatch = url.pathname.match(/^\/fixtures\/renders\/(n001-[a-z]+)(?:-screen)?\.png$/)
  if (renderMatch) url.pathname = `/fixtures/placeholders/${renderMatch[1]}-poster.png`

  // Pipeline assets
  if (url.pathname.startsWith('/fixtures/')) {
    const file = path.join(ASSETS, url.pathname.replace('/fixtures/', ''))
    if (existsSync(file)) {
      res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream')
      /*
       * ⚠️ NO `content-length`, AS IN PRODUCTION SINCE 2026-10.
       *
       * Node streams chunked without it. Production sent the header once — measured on
       * the live model 2026-09-04, `content-length: 3883016` — and stopped: the media
       * hosts gzip models and send none (measured 2026-10-04), exactly as this server
       * does. Since polish F12 the total comes from the garment data's `glbBytes` (the
       * payload above carries the fixture's own size), so `bytesTotal` is no longer 0
       * here, and the `preparing` phase — `describeLoad` returns it for `bytesTotal > 0
       * && bytesLoaded >= bytesTotal`: its "PREPARING 3D MODEL…" title, its sweep and its
       * announcement — can occur in e2e, which it never could before.
       *
       * Re-measured 2026-10-04 with the total from the data: the full suite passed the
       * test the next paragraph is about (1,544 passed; the two failures were the known
       * WebKit noscript flake and stall-webgl's readout, which now shows the total).
       * Whether the HEADER itself would still trip it was not measured.
       *
       * ⚠️ IT WAS ADDED ON 2026-09-04 AND THEN REVERTED, and the reason is worth
       * more than the line was. With `res.setHeader('content-length', statSync(file)
       * .size)` here, `webgl.spec.ts` -> "3D model loads and switching colourway
       * changes the KHR material variant" fails in the FULL suite — `model-viewer`
       * never mounts inside its 5s wait — while passing when the webgl project runs
       * alone. Measured both ways, twice: 369 passed without the header, 368 passed
       * and 1 failed with it. `fetchWithProgress` does not validate the length, so
       * the mechanism is not that; it is some interaction with the other four
       * projects sharing this server, and it was not understood.
       *
       * A change that makes CI fail for a reason nobody can explain is worse than a
       * documented gap, so the gap is documented instead. If the `preparing` state
       * needs real coverage, find out WHY that test regresses first — the answer is
       * probably worth knowing on its own. The phase's decision logic is unit-tested
       * in the meantime: `showsIndeterminateSweep` in lib/loadProgress.ts.
       *
       * OPT-IN ONLY: `?with-length=1` sends the header for THAT request, so the one test
       * that needs a real percentage (`loading.spec.ts`, MO-20, which routes its own model
       * request here) gets it while every other request stays exactly as measured above.
       * A test-side `route.fulfill` with the header was tried first (2026-09-25): it
       * reached PREPARING, but a fulfilled body arrives in one piece, outside the
       * throttled network, so no percentage was ever on screen to read.
       */
      if (url.searchParams.get('with-length') === '1') {
        res.setHeader('content-length', String(statSync(file).size))
      }
      createReadStream(file).pipe(res)
      return
    }
    res.statusCode = 404
    res.end('missing fixture — run `pnpm seed:assets` first')
    return
  }

  // Static dist with SPA fallback (mirrors `not_found_handling: single-page-application`)
  const candidate = path.join(DIST, url.pathname === '/' ? 'index.html' : url.pathname)
  if (existsSync(candidate) && path.extname(candidate)) {
    res.setHeader('content-type', MIME[path.extname(candidate)] ?? 'application/octet-stream')
    // Mirror dist/_headers for /meshopt_decoder.js so model-viewer's script tag reuses the
    // warmed decoder from memory cache instead of issuing a second HTTP request.
    if (url.pathname === '/meshopt_decoder.js') {
      res.setHeader('cache-control', 'public, max-age=31536000, immutable')
    }
    // `/` resolves to index.html here, so the shell reaches the browser through
    // THIS branch as well as the SPA fallback below — both need the beacon gone.
    if (path.extname(candidate) === '.html') {
      sendBody(req, res, stripBeacon(readFileSync(candidate, 'utf8')), '.html')
      return
    }
    if (req.headers['x-e2e-compress'] === '1') {
      sendBody(req, res, readFileSync(candidate), path.extname(candidate))
      return
    }
    createReadStream(candidate).pipe(res)
    return
  }
  res.setHeader('content-type', 'text/html; charset=utf-8')
  sendBody(req, res, stripBeacon(readFileSync(path.join(DIST, 'index.html'), 'utf8')), '.html')
})

server.listen(PORT, () => {
  console.log(`viewer e2e server on http://localhost:${PORT}`)
})
