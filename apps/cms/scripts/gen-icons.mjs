/**
 * Generate `public/favicon.ico`, `public/apple-touch-icon.png`, `public/favicon-96x96.png` and
 * `public/logo-square.png` from `public/icon.svg`. The last three are the solid search-result
 * square (2026-12-04, `renderSolid` below); copy the first three into `apps/viewer/public` after
 * a run, because `viewerForward.test.ts` holds both apps' copies byte for byte.
 *
 * WHY THIS EXISTS. Measured live on 2026-09-16, before these files existed:
 *
 *     GET wear-run.help/favicon.ico          -> 404, text/html, 17,772 bytes
 *     GET wear-run.help/apple-touch-icon.png -> 404, text/html, 17,781 bytes
 *
 * Seventeen kilobytes of branded error page in answer to a request for an icon. Every
 * browser asks for `/favicon.ico` unbidden, whatever the document declares, so the only
 * cure is a real file that Next serves from `public/`. The viewer hit the identical fault
 * and fixed it on 2026-09-05 (`apps/viewer/scripts/gen-favicon.mjs`); the marketing site
 * never got the same treatment, and its `/icon.svg` was additionally unparseable, so the
 * site had no working tab icon at all.
 *
 * WHY sharp HERE AND PLAYWRIGHT IN gen-share-images.mjs. That script renders TEXT, and SVG
 * text comes out in whatever face the rasteriser can find, so it needs a real browser with
 * the woff2 embedded. (`gen-og-image.mjs`, which did the same for the old share picture,
 * was deleted in #221.) This mark is pure polygons and bezier paths with no text, so a
 * rasteriser cannot substitute anything. sharp is the smaller tool for the smaller job.
 *
 * ⚠️ DO NOT PASS A `density`. sharp scales an SVG by density/72, and the mark of
 * 2026-09-24 had an 8671-unit viewBox, so `gen-favicon.mjs`'s density of 384 asked for a 46,245
 * pixel wide raster and sharp refused outright with "Input image exceeds pixel limit". The default renders it at
 * its natural size, which downsamples cleanly.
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

/**
 * The committed SVG is the source of truth, so the three files cannot drift apart.
 *
 * ⚠️ The media query inside it is stripped for the raster outputs, and that is correct
 * rather than lazy: a PNG and an ICO hold pixels, not rules, so they cannot follow a
 * theme. They are rendered in the ink colour, which is the light-tab case; the SVG keeps
 * the query and is what a modern browser actually uses.
 */
function markup() {
  const svg = readFileSync(join(PUBLIC_DIR, 'icon.svg'), 'utf8')
  if (svg.includes('<!--') && /<!--[\s\S]*?--[\s\S]*?-->/.test(svg.replace(/-->/g, ''))) {
    throw new Error('gen-icons: icon.svg comment contains a double hyphen, which is invalid XML')
  }
  return svg
}

/** The light-tab picture: the dark-theme rules dropped. */
const lightOf = (svg) => svg.replace(/@media[^{]*\{[\s\S]*?\}\s*\}/, '')
/**
 * The dark picture: the dark-theme rules UNWRAPPED, so they follow and win (2026-11-15). For the
 * home-screen icon only: iOS fills a transparent touch icon with black, where the light picture's
 * ink letters would vanish (not checked on a device here; the dark picture is legible either way).
 */
const darkOf = (svg) => svg.replace(/@media[^{]*\{([\s\S]*?\})\s*\}/, '$1')

/**
 * The ground of the solid square: `--ink` in packages/ui/src/tokens.css. The dark picture's own
 * colours were chosen for a dark ground (owner, 2026-11-15, option 3), so they sit on it unchanged.
 */
const INK = { r: 0x1d, g: 0x1f, b: 0x1a, alpha: 1 }

/**
 * How wide the word is on the solid square. Google draws a result's favicon inside a CIRCLE, and
 * the word is 35% as tall as it is wide, so at the word's top and bottom edges the circle is only
 * about 94% of the square wide. 80% keeps every letter inside it with room to spare.
 */
const SOLID_MARK_WIDTH = 0.8

async function main() {
  const svg = markup()
  const render = (size, picture = lightOf(svg)) =>
    sharp(Buffer.from(picture, 'utf8'))
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9 })
      .toBuffer()

  /**
   * The search-result square (owner, 2026-12-04): the dark picture on a solid ink ground, nothing
   * see-through. On 4 Dec Google showed the old see-through icon as pale volt letters on its light
   * grey circle, and its favicon service drew `icon.svg` as a solid black block. Google asks for a
   * square, and for a logo that "looks how you intend it to look on a purely white background"
   * (Organization structured data guide, updated 2026-09-08); a solid square looks the same on
   * every ground. The browser tab keeps `icon.svg`, with no background, as the owner chose on
   * 2026-11-15: every current browser draws an SVG favicon (caniuse `link-icon-svg`, read
   * 2026-12-04), so this square reaches the tab only in a browser too old to read one.
   */
  const renderSolid = async (size) => {
    const markSize = Math.round(size * SOLID_MARK_WIDTH)
    const mark = await render(markSize, darkOf(svg))
    const offset = Math.round((size - markSize) / 2)
    return (
      sharp({ create: { width: size, height: size, channels: 4, background: INK } })
        .composite([{ input: mark, left: offset, top: offset }])
        .flatten({ background: INK })
        // No alpha channel at all, so nothing can be see-through: `publicSite.test.ts` reads
        // the PNG header and refuses a square that carries one.
        .removeAlpha()
        .png({ compressionLevel: 9 })
        .toBuffer()
    )
  }

  const targets = [
    { name: 'favicon.ico', build: async () => icoFromPng(await render(32), 32) },
    // Google reads an apple-touch-icon as a favicon too ("Define a favicon to show in search
    // results", updated 2026-10-27), and iOS fills a see-through one with black anyway.
    { name: 'apple-touch-icon.png', build: () => renderSolid(180) },
    // Google Search reads no SVG favicon and asks for one larger than 48px ("Define a favicon to
    // show in search results", updated 2026-10-27), so it gets a 96px PNG (2026-11-15).
    { name: 'favicon-96x96.png', build: () => renderSolid(96) },
    // The company logo in the structured data (`organizationJsonLd`). Google asks for at least
    // 112x112 in a format Google Images reads; it was `icon.svg` until 2026-12-04.
    { name: 'logo-square.png', build: () => renderSolid(480) },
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
