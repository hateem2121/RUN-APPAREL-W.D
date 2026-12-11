/**
 * Generate the real favicon files from the same mark `index.html` carries inline.
 *
 * WHY THIS EXISTS. `index.html` declares the icon as a `data:image/svg+xml` URI and
 * ships no file, so `/favicon.ico` — which every browser requests unbidden, whatever
 * the document declares — fell through to the SPA fallback. Measured live
 * 2026-09-05:
 *
 *     GET /favicon.ico  ->  200, content-type: text/html, 10,046 bytes
 *
 * Ten kilobytes of HTML, labelled as a web page, in answer to a request for an
 * icon. Two costs beyond the bytes: it is a soft 404 to a crawler, and a crawler
 * requesting it took the Worker's preview branch, which burns a CMS service-binding
 * fetch that can only ever fail.
 *
 * ⚠️ GENERATED, NOT HAND-DRAWN, so the copies of this mark cannot drift.
 * `index.html`'s inline SVG is written out as `favicon.svg`; the raster icons are COPIED from
 * the website, whose `apps/cms/scripts/gen-icons.mjs` draws them from `apps/cms/public/icon.svg`
 * (since 2026-12-11, D57: this script no longer draws any picture, so it no longer needs
 * `sharp`). If the brand mark changes, change `icon.svg` and the inline SVG, then re-run both:
 *
 *     node apps/cms/scripts/gen-icons.mjs --force
 *     node apps/viewer/scripts/gen-favicon.mjs --force
 *
 * ⚠️ REFUSES TO OVERWRITE unless `--force`, same guard as gen-env-hdr.mjs. These
 * outputs are committed; regenerating them silently on someone else's branch is how
 * a binary asset changes without anybody deciding to change it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const VIEWER = join(HERE, '..')
const PUBLIC_DIR = join(VIEWER, 'public')
const REPO = join(VIEWER, '..', '..')
const CMS_PUBLIC = join(REPO, 'apps', 'cms', 'public')

const force = process.argv.includes('--force')

/**
 * Pull the mark out of index.html rather than restating it, so the file and the
 * inline data URI cannot disagree about what the logo is.
 */
function markFromIndexHtml() {
  const html = readFileSync(join(VIEWER, 'index.html'), 'utf8')
  const match = /href="data:image\/svg\+xml,([^"]+)"/.exec(html)
  if (!match?.[1]) {
    throw new Error(
      'gen-favicon: no data:image/svg+xml icon found in index.html. If the icon moved ' +
        'to a file, this script has nothing to generate from and should be deleted.',
    )
  }
  return decodeURIComponent(match[1])
}

async function main() {
  const svg = markFromIndexHtml()
  mkdirSync(PUBLIC_DIR, { recursive: true })

  const targets = [
    { name: 'favicon.svg', build: async () => Buffer.from(svg, 'utf8') },
    // The raster icons are drawn by the website's `apps/cms/scripts/gen-icons.mjs` and COPIED here,
    // never redrawn: the website answers these three addresses for garment pages too, and
    // `apps/cms/src/viewerForward.test.ts` holds both apps' copies byte for byte. Run gen-icons.mjs
    // first. favicon.ico joined the copies on 2026-12-11 (D57): the website now draws it solid,
    // with no alpha channel, and a second drawing here would differ from it by its bytes.
    { name: 'favicon.ico', build: () => readFileSync(join(CMS_PUBLIC, 'favicon.ico')) },
    {
      name: 'apple-touch-icon.png',
      build: () => readFileSync(join(CMS_PUBLIC, 'apple-touch-icon.png')),
    },
    { name: 'favicon-96x96.png', build: () => readFileSync(join(CMS_PUBLIC, 'favicon-96x96.png')) },
  ]

  for (const { name, build } of targets) {
    const target = join(PUBLIC_DIR, name)
    if (existsSync(target) && !force) {
      console.log(`gen-favicon: ${name} exists, leaving it (pass --force to regenerate)`)
      continue
    }
    const bytes = await build()
    writeFileSync(target, bytes)
    console.log(`gen-favicon: wrote public/${name} (${bytes.length} bytes)`)
  }
}

main().catch((error) => {
  console.error(`gen-favicon: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
