/**
 * Generate every raster icon of the site from `public/icon.svg`: `favicon.ico`, the search-result
 * and home-screen squares (`favicon-96x96.png`, `apple-touch-icon.png`, `logo-square.png`) and the
 * manifest's icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`). Copy the first three
 * into `apps/viewer/public` after a run (`node apps/viewer/scripts/gen-favicon.mjs --force` does),
 * because `viewerForward.test.ts` holds both apps' copies byte for byte.
 *
 * WHY THIS EXISTS. Measured live on 2026-09-16, before these files existed:
 *
 *     GET wear-run.help/favicon.ico          -> 404, text/html, 17,772 bytes
 *     GET wear-run.help/apple-touch-icon.png -> 404, text/html, 17,781 bytes
 *
 * Seventeen kilobytes of branded error page in answer to a request for an icon. Every
 * browser asks for `/favicon.ico` unbidden, whatever the document declares, so the only
 * cure is a real file that Next serves from `public/`. The viewer hit the identical fault
 * and fixed it on 2026-09-05 (`apps/viewer/scripts/gen-favicon.mjs`).
 *
 * ONE PICTURE SINCE 2026-12-11 (owner, option D1, decision D57). `icon.svg` is now itself a solid
 * square, the owner's full logo on the paper ground, so every file here is that one picture at
 * another size and nothing is composed. Until then the tab icon was see-through with a dark-theme
 * rule, and Google got a separate dark square with the word at 80% (D53, 4 Dec), whose thin volt
 * letters the owner found "barely visible" at Google's size.
 *
 * WHY sharp HERE AND PLAYWRIGHT IN gen-share-images.mjs. That script renders TEXT, and SVG
 * text comes out in whatever face the rasteriser can find, so it needs a real browser with
 * the woff2 embedded. This mark is pure polygons and bezier paths with no text, so a
 * rasteriser cannot substitute anything. sharp is the smaller tool for the smaller job.
 *
 * ⚠️ DO NOT PASS A `density`. sharp scales an SVG by density/72, and the mark of
 * 2026-09-24 had an 8671-unit viewBox, so `gen-favicon.mjs`'s density of 384 asked for a 46,245
 * pixel wide raster and sharp refused outright with "Input image exceeds pixel limit". The default
 * renders it at its natural size (890 px since 2026-12-11), which downsamples cleanly.
 *
 * ⚠️ NOT WIRED INTO ANY BUILD, deliberately, exactly as gen-share-images.mjs is not: the
 * outputs are committed and change only when the brand does. Run it by hand:
 *
 *     node apps/cms/scripts/gen-icons.mjs --force
 *
 * ⚠️ REFUSES TO OVERWRITE without `--force`, the same guard gen-favicon.mjs carries. These
 * are committed binaries; regenerating them silently on someone else's branch is how a
 * binary asset changes without anybody deciding to change it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { icoFromPng } from '../../viewer/scripts/ico.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CMS = join(HERE, '..')
const PUBLIC_DIR = join(CMS, 'public')
const REPO = join(CMS, '..', '..')

const force = process.argv.includes('--force')

/** sharp is the pipeline's dependency and deliberately not the CMS's: it is a native
 *  module, and this Worker cannot load one. Resolved from where it actually lives. */
const require = createRequire(join(REPO, 'tools', 'asset-pipeline', 'package.json'))
let sharp
try {
  sharp = require('sharp')
} catch (error) {
  console.error(
    'gen-icons: sharp could not be resolved from tools/asset-pipeline.\n' +
      '  Run `npx --yes pnpm@12.15.0 install --frozen-lockfile` first.\n' +
      `  ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(1)
}

/** The committed SVG is the source of truth, so the files cannot drift apart. */
function markup() {
  const svg = readFileSync(join(PUBLIC_DIR, 'icon.svg'), 'utf8')
  if (svg.includes('<!--') && /<!--[\s\S]*?--[\s\S]*?-->/.test(svg.replace(/-->/g, ''))) {
    throw new Error('gen-icons: icon.svg comment contains a double hyphen, which is invalid XML')
  }
  return svg
}

/** The logo's band in the owner's drawing: from x 102.4 to 921.6, centred at y 512. */
const LOGO_WIDTH = 819.2
const LOGO_CENTRE = 512

/**
 * How wide the logo is in the maskable icon. Android may cut a maskable icon to any shape, and only
 * a centred circle 80% of the icon wide is sure to stay (MDN "Define your app icons" and web.dev
 * "Adaptive icon support in PWAs with maskable icons", read 2026-12-11). The logo is 34% as tall as
 * it is wide, so at 74% its corners lie 39% of the icon from the centre, inside that 40% circle.
 */
const MASKABLE_LOGO_WIDTH = 0.74

/** The same picture with the view widened, so the logo is `share` of the square wide. */
function widened(svg, share) {
  const side = LOGO_WIDTH / share
  const origin = LOGO_CENTRE - side / 2
  const box = `${origin.toFixed(2)} ${origin.toFixed(2)} ${side.toFixed(2)} ${side.toFixed(2)}`
  const next = svg.replace(/viewBox="[^"]*"/, `viewBox="${box}"`)
  if (next === svg) throw new Error('gen-icons: icon.svg has no viewBox to widen')
  return next
}

async function main() {
  const svg = markup()
  /**
   * A solid square with no alpha channel at all, so nothing can be see-through:
   * `publicSite.test.ts` reads each PNG header and refuses one that carries alpha. Google draws
   * the icon in a circle on its light or dark page; a solid square looks the same on both.
   */
  const render = (size, picture = svg) =>
    sharp(Buffer.from(picture, 'utf8'))
      .resize(size, size)
      .flatten({ background: '#f1efea' })
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toBuffer()

  const targets = [
    { name: 'favicon.ico', build: async () => icoFromPng(await render(32), 32) },
    // Google reads an apple-touch-icon as a favicon too ("Define a favicon to show in search
    // results", updated 2026-10-27, read again 2026-12-11).
    { name: 'apple-touch-icon.png', build: () => render(180) },
    // Google Search reads no SVG favicon and recommends one larger than 48px (same page), so it
    // gets a 96px PNG (2026-11-15).
    { name: 'favicon-96x96.png', build: () => render(96) },
    // The company logo in the structured data (`organizationJsonLd`). Google asks for at least
    // 112x112 in a format Google Images reads.
    { name: 'logo-square.png', build: () => render(480) },
    // The web app manifest's icons (`manifest.webmanifest`, owner's yes 2026-12-11).
    { name: 'icon-192.png', build: () => render(192) },
    { name: 'icon-512.png', build: () => render(512) },
    { name: 'icon-maskable-512.png', build: () => render(512, widened(svg, MASKABLE_LOGO_WIDTH)) },
  ]

  for (const { name, build } of targets) {
    const target = join(PUBLIC_DIR, name)
    if (existsSync(target) && !force) {
      console.log(`gen-icons: ${name} exists, leaving it (pass --force to regenerate)`)
      continue
    }
    const bytes = await build()
    writeFileSync(target, bytes)
    console.log(`gen-icons: wrote public/${name} (${bytes.length} bytes)`)
  }
}

main().catch((error) => {
  console.error(`gen-icons: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
