import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  findBritishSpellings,
  findBuzzwords,
  findEmoji,
  findPlaceholders,
} from '../../../scripts/copy-rules.mjs'
import { PUBLIC_PAGE_SOURCES } from '../publicViewerHeaders.mjs'
import {
  VIEWER_CUE_ARROW,
  VIEWER_CUE_WORDS,
  VIEWER_CUE_WORDS_RU,
  ViewerCue,
} from './components/site/ViewerCue'
import { isAddressableColourway } from './lib/colourwayAccess'
import { buildMetadata } from './lib/seo'

/**
 * Gates for the public marketing site (the `(frontend)` route group).
 *
 * This Worker served nothing public until 2026-09-04 — its root was a stub reading
 * "This service is private" and the layout carried `robots: { index: false }`. Opening
 * it up means three things that were previously true by accident now have to be true
 * on purpose, and each one below is a defect this repo or its sibling has already
 * shipped once.
 */

const CMS_ROOT = join(import.meta.dirname, '..')
const FRONTEND = join(CMS_ROOT, 'src', 'app', '(frontend)')
const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8')

/**
 * Blank out comment BODIES while preserving offsets and newlines.
 *
 * The assertions below scan source for patterns, and the source's own comments
 * DISCUSS those patterns — the first draft of this file failed because layout.tsx
 * explains why it no longer sets `index: false`. Same false positive tokens.test.ts
 * hit, same fix. Line comments are only stripped at the start of a line so a `//`
 * inside `https://…` survives.
 *
 * ⚠️ AND A `/*` RIGHT AFTER A `/` IS NOT A COMMENT EITHER (2026-09-30). The first wildcard
 * host in the page policy, `https://*.google-analytics.com`, contains `/*`; this function
 * took it for the start of a block comment and blanked every directive after it, so the
 * test reported `object-src 'none'` missing from a policy that carried it. The lookbehind
 * skips that one shape. A real block comment is never written `//*`.
 */
function stripComments(source: string): string {
  return source
    .replace(/(?<!\/)\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, (line) => ' '.repeat(line.length))
}

/** Source with comments blanked — use this for every "the code says X" assertion. */
const code = (...parts: string[]) => stripComments(read(...parts))

/**
 * The site stylesheet, comments blanked.
 *
 * Module scope, not inside one describe: this file's own comments discuss the very
 * techniques being asserted about, and the `interpolate-size` check once matched the
 * paragraph explaining why interpolate-size is NOT used. Third time that shape of
 * false positive appeared here — the fix is always to read the code, not the prose.
 */
// With the about-factory and section sheets (D35/D36): the site's rules hold across every one.
const css = () =>
  stripComments(read(FRONTEND, 'site.css')) +
  stripComments(read(FRONTEND, 'about-factory.css')) +
  stripComments(read(FRONTEND, 'products.css')) +
  stripComments(read(FRONTEND, 'family.css')) +
  stripComments(read(FRONTEND, 'samples.css')) +
  stripComments(read(FRONTEND, 'guides.css')) +
  stripComments(read(FRONTEND, 'shared-article-parts.css')) +
  stripComments(read(FRONTEND, 'shared-inquiry-form.css')) +
  stripComments(read(FRONTEND, 'shared-contact-blocks.css')) +
  stripComments(read(FRONTEND, 'shared-section-nav.css')) +
  stripComments(read(FRONTEND, 'shared-company-head.css')) +
  stripComments(read(FRONTEND, 'contact.css')) +
  stripComments(read(FRONTEND, 'editorial.css')) +
  stripComments(read(FRONTEND, 'faq.css')) +
  stripComments(read(FRONTEND, 'glossary.css')) +
  stripComments(read(FRONTEND, 'guide-table.css')) +
  stripComments(read(FRONTEND, 'photo-stage.css')) +
  stripComments(read(FRONTEND, 'company.css'))

/** The bar's stylesheet — shared with the 3D viewer since 2026-09-24 — comments blanked. */
const barCss = () =>
  stripComments(read(join(CMS_ROOT, '..', '..'), 'packages', 'ui', 'src', 'notch.css'))

/**
 * Rules that give the CLOSED menu list (`.notch__menu` as the subject, not `:popover-open`) a
 * `display` outside the wide-screen block — the shape of bug 1, designed out. `[data-closing]` is the
 * one other state that may: the script sets it for the half second the menu takes to go (D64).
 */
function closedMenuDisplays(source: string): string[] {
  const offenders: string[] = []
  const stack: string[] = []
  let start = 0
  for (let index = 0; index < source.length; index++) {
    const character = source[index]
    if (character === '{') {
      stack.push(source.slice(start, index).trim())
      start = index + 1
    } else if (character === '}') {
      const selector = stack.pop() ?? ''
      const body = source.slice(start, index)
      start = index + 1
      const closedList = selector.split(',').some((part) => {
        const subject =
          part
            .trim()
            .split(/[\s>+~]+/)
            .pop() ?? ''
        return (
          /^\.notch__menu(?![\w-])/.test(subject) && !/:popover-open|\[data-closing\]/.test(subject)
        )
      })
      const wide = stack.some(
        (prelude) => prelude.startsWith('@media') && prelude.includes('width >= 720px'),
      )
      if (closedList && /(?:^|;)\s*display\s*:/.test(body) && !wide) {
        offenders.push(selector.replace(/\s+/g, ' '))
      }
    }
  }
  return offenders
}

describe('the public site is indexable and the admin is not exposed by it', () => {
  it('the frontend layout derives robots from the switch and never hard-codes index', () => {
    // Until 2026-09-06 this asserted the ABSENCE of noindex: the pages exist to be
    // found. They still do — but the owner launches them as a hidden beta first, so the
    // layout now derives `robots` from SITE_INDEXING and must never state `index` itself
    // (declaring it broke the 404's own noindex after hydration, measured 2026-09-05).
    const layout = code(FRONTEND, 'layout.tsx')
    expect(layout).toMatch(/robots:\s*robotsFor\(visibility\)/)
    expect(layout).not.toMatch(/index:\s*true/)
    // and the 404 must still declare its own. It moved to the app root on 2026-09-07 —
    // `notFound()` does not server-render (vercel/next.js#62228), so the branded page had
    // to become Next's own unmatched handler rather than a catch-all's. See the test
    // below that pins that layout.
    expect(code(join(CMS_ROOT, 'src', 'app'), 'not-found.tsx')).toMatch(
      /robots:\s*\{\s*index:\s*false/,
    )
  })

  it('the switch ships VISIBLE in wrangler.jsonc (launched 2026-09-25), and the sitemap follows it', () => {
    // Hidden until the owner launched the site on 2026-09-25 (tracker L-21). A Worker
    // deployed with this var missing is STILL hidden (the parser fails closed, and
    // e2e/pages.spec.ts proves it on a server with no var), so the file must name the
    // value it means rather than rely on a default.
    expect(read(CMS_ROOT, 'wrangler.jsonc')).toMatch(/"SITE_INDEXING":\s*"visible"/)
    // The clients' quotes joined the call on 10 Dec 2026 (they date the pages that show them), the
    // case studies' renders on 24 Dec.
    expect(code(join(CMS_ROOT, 'src', 'app'), 'sitemap.ts')).toMatch(
      /sitemapFor\(await searchVisibility\(\), SITE_ORIGIN, garments, \{\s*posts,\s*caseStudies: caseStudies\.map\([\s\S]*?\),\s*quotes: clientQuotes\(caseStudies\),\s*materials: materialPictures\(SITE_ORIGIN, garments\),?\s*\}\)/,
    )
  })

  it('the admin and REST API stay in the (payload) group, which this layout never wraps', () => {
    // Payload's admin is protected by authentication, not by metadata. This asserts
    // the structural separation rather than the protection: if a future change moved
    // admin routes under (frontend), they would inherit `index: true` and start
    // advertising the login screen to crawlers.
    const adminPage = join(
      CMS_ROOT,
      'src',
      'app',
      '(payload)',
      'admin',
      '[[...segments]]',
      // `.cms.tsx`: read by the whole build only (next.config.mjs pageExtensions, 22 Nov 2026).
      'page.cms.tsx',
    )
    expect(() => readFileSync(adminPage, 'utf8')).not.toThrow()
    // Structural, not textual: nothing that serves the admin or the REST API may live
    // under the indexable group. A prose mention of "(payload)" in a comment is not a
    // finding, which is exactly what the first draft of this assertion got wrong.
    const frontendEntries = readdirSync(FRONTEND)
    expect(frontendEntries).not.toContain('admin')
    expect(frontendEntries).not.toContain('api')
  })
})

describe('media URLs', () => {
  /**
   * MEASURED 2026-09-04, and the reason this test exists. Under `next dev` with
   * PUBLIC_MEDIA_BASE_URL unset, the r2Storage plugin's `generateFileURL` does not
   * fire and Payload emits a relative `/api/media/file/<name>` URL. Correct locally.
   * In production that would route every gallery poster through the public origin's
   * uncached Payload API route instead of media.wear-run.help — a silent performance
   * regression with no error anywhere. Nothing asserted this var before.
   */
  it('wrangler.jsonc declares PUBLIC_MEDIA_BASE_URL', () => {
    const wrangler = read(CMS_ROOT, 'wrangler.jsonc')
    expect(wrangler).toMatch(/"PUBLIC_MEDIA_BASE_URL":\s*"https:\/\/[^"]+"/)
  })
})

describe('the gallery advertises only what the viewer can serve', () => {
  /**
   * `getProductCards` and `buildViewerResponse` share `isAddressableColourway`. If they
   * ever stopped sharing it, the gallery could list a garment whose viewer URL 404s,
   * and both sides would still be green — the only symptom would be a buyer clicking a
   * card and meeting "[ REFERENCE UNAVAILABLE ]". These cases pin the rule itself.
   */
  it('accepts a colourway with a slug and no explicit active:false', () => {
    expect(isAddressableColourway({ slug: 'wine' })).toBe(true)
    expect(isAddressableColourway({ slug: 'wine', active: true })).toBe(true)
  })

  it('rejects a retired colourway', () => {
    expect(isAddressableColourway({ slug: 'wine', active: false })).toBe(false)
  })

  it('rejects a row with no usable slug, which is what a blank imported row looks like', () => {
    expect(isAddressableColourway({ slug: '' })).toBe(false)
    expect(isAddressableColourway({ slug: '   ' })).toBe(false)
    expect(isAddressableColourway({})).toBe(false)
    expect(isAddressableColourway({ slug: null })).toBe(false)
  })

  it('does not require a poster — requiring one 404d a live garment on 2026-08-21', () => {
    expect(isAddressableColourway({ slug: 'wine', posterPreview: null })).toBe(true)
  })

  it('is the SAME function projectViewer.ts uses, not a copy of the rule', () => {
    const projection = code(CMS_ROOT, 'src', 'endpoints', 'projectViewer.ts')
    expect(projection).toContain("import { isAddressableColourway } from '../lib/colourwayAccess'")
    expect(projection).toContain('if (!isAddressableColourway(doc)) continue')
    // The old inline rule must be gone, or the two could drift again.
    expect(projection).not.toContain("if (!String(doc.slug ?? '').trim()) continue")
  })
})

describe('touch targets', () => {
  it('the contact page links clear the 44px floor', () => {
    // MEASURED 2026-09-05 across twelve viewports: both links were 19px tall at EVERY
    // size. Email and WhatsApp are the contact page's only two actions, so on a phone
    // the page's entire purpose was a thumb-sized miss. Nothing looked wrong at desktop
    // widths, which is why a sweep found it and reading the design did not.
    //
    // BOTH lines are required: min-height on a flex child is only a suggestion until
    // flex-shrink is pinned — the same pairing the notch wordmark needs.
    const rule = /a\.contact-block__value\s*\{[^}]*\}/.exec(css())?.[0] ?? ''
    expect(rule, 'a.contact-block__value rule is missing entirely').not.toBe('')
    expect(rule).toContain('min-height: var(--target-min)')
    expect(rule).toContain('flex-shrink: 0')
  })

  it('the notch wordmark and links clear it too', () => {
    for (const selector of ['.notch__wordmark', '.nav-link']) {
      const rule = new RegExp(`\\${selector}\\s*\\{[^}]*\\}`).exec(barCss())?.[0] ?? ''
      expect(rule, `${selector} rule is missing`).not.toBe('')
      expect(rule, `${selector} does not pin the touch floor`).toContain(
        'min-height: var(--target-min)',
      )
    }
  })
})

describe('the owner can replace the tab icon from the CMS', () => {
  it('the fallback mark is in public/, NOT app/', () => {
    // As app/icon.svg it was Next's file-based metadata convention, and file-based
    // metadata BEATS generateMetadata — so uploading a logo would have changed nothing
    // while the CMS field looked like it worked. Measured 2026-09-05.
    expect(existsSync(join(CMS_ROOT, 'public', 'icon.svg'))).toBe(true)
    expect(existsSync(join(CMS_ROOT, 'src', 'app', 'icon.svg'))).toBe(false)
  })

  /*
   * ⚠️ NOTHING PARSED THIS FILE UNTIL 2026-09-16, AND AN UNREADABLE ICON PASSED EVERY GATE.
   *
   * The icon shipped explaining itself by naming the three brand colour tokens, each of
   * which begins with two hyphens — and two hyphens are illegal inside an XML comment. A
   * standalone `.svg` is parsed as strict XML, so Chromium refused the whole document:
   * `parserError: true`, root element `html`, nothing drawn, while the server answered
   * `200, image/svg+xml, 2202 bytes`. `structuredData.ts` also points the Organization
   * JSON-LD `logo` at it, so a crawler was handed the same unreadable file.
   *
   * Every check that existed was blind to it by construction: this file asserted the icon
   * EXISTS, and `e2e/notfound.spec.ts` asserted it returns 200. Both pass on a file no
   * browser can read. The comment meant to prevent the icon drifting from the tokens is
   * what broke it.
   *
   * ⚠️ USE `read`, NOT `code`. `code()` blanks comment BODIES, so a comment check written
   * against it would pass on the very file that shipped broken — the failure this test
   * exists to catch, reintroduced by one identifier.
   */
  it('the fallback mark is valid XML, which is what a browser actually has to parse', () => {
    const svg = read(CMS_ROOT, 'public', 'icon.svg')
    const comments = [...svg.matchAll(/<!--([\s\S]*?)-->/g)]
    expect(comments.length, 'the icon should still explain itself').toBeGreaterThan(0)
    for (const match of comments) {
      /*
       * `?? ''` is for the type checker, not for behaviour: TypeScript types a capture
       * group as `string | undefined` because a group CAN fail to participate, but this
       * one is the only group and the match cannot succeed without it, so the fallback is
       * unreachable. Written this way rather than with a non-null assertion so that a
       * surprise would read as an empty comment rather than throw inside the loop.
       */
      const body = match[1] ?? ''
      expect(body, 'an XML comment body may not contain two hyphens').not.toContain('--')
      expect(body.endsWith('-'), 'an XML comment body may not end with a hyphen').toBe(false)
    }
    /*
     * One picture everywhere since 2026-12-11 (owner, option D1, decision D57): the owner's full
     * logo, ink letters on volt blocks, on a solid paper ground. Until then the tab icon was
     * see-through and followed the theme (2026-09-16, 2026-11-15), and Google got a separate dark
     * square whose thin volt letters the owner found "barely visible". A solid ground looks the
     * same on a light or a dark tab strip, so a theme rule would now only make the tab and Google
     * disagree: none may come back.
     */
    expect(svg).not.toContain('@media')
    expect(svg).toMatch(/<rect [^>]*fill="#f1efea"/)
    expect(svg).toContain('#1d1f1a')
    expect(svg).toContain('#cdf345')
  })

  it('the two icons a browser asks for without being told exist as real files', () => {
    /*
     * Measured live 2026-09-16, before they existed:
     *   GET /favicon.ico          -> 404, text/html, 17,772 bytes
     *   GET /apple-touch-icon.png -> 404, text/html, 17,781 bytes
     * `/favicon.ico` is requested by every browser whatever the document declares, so a
     * miss is 17 KB of branded error page in answer to a request for an icon. The viewer
     * fixed the identical fault on 2026-09-05; this site never got the same treatment.
     * Generated from icon.svg by `scripts/gen-icons.mjs`, so the three cannot drift.
     */
    expect(existsSync(join(CMS_ROOT, 'public', 'favicon.ico'))).toBe(true)
    expect(existsSync(join(CMS_ROOT, 'public', 'apple-touch-icon.png'))).toBe(true)
  })

  /**
   * The pictures Google may show for the company are solid squares (owner, 2026-12-04). On
   * 4 Dec Google showed the see-through icon as pale volt letters on its light grey circle, so
   * a square that can be see-through, or is not square, fails here. Read from the PNG header
   * (IHDR: width at byte 16, height at 20, colour type at 25; 2 is RGB with no alpha, 6 is
   * RGBA), with the file of before the change as the negative control in `isSolidSquare`'s
   * own test below.
   */
  const SEARCH_SQUARES = {
    'favicon-96x96.png': 96,
    'apple-touch-icon.png': 180,
    'logo-square.png': 480,
    // The web app manifest's icons (2026-12-11, D57): Android draws a maskable icon edge to edge.
    'icon-192.png': 192,
    'icon-512.png': 512,
    'icon-maskable-512.png': 512,
  }
  const pngHeader = (bytes: Buffer) => ({
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colourType: bytes[25],
  })
  const isSolidSquare = (bytes: Buffer, size: number) => {
    const { width, height, colourType } = pngHeader(bytes)
    return width === size && height === size && colourType === 2
  }

  it.each(Object.entries(SEARCH_SQUARES))(
    'public/%s is a solid square with nothing see-through',
    (name, size) => {
      const bytes = readFileSync(join(CMS_ROOT, 'public', name))
      expect(pngHeader(bytes), name).toEqual({ width: size, height: size, colourType: 2 })
    },
  )

  it('a see-through square, the icon of before 2026-12-04, fails that check', () => {
    // The old 96px icon: 96 x 96, RGBA. Built here rather than kept as a file, from the same
    // header bytes, so the control cannot drift with a regenerated icon.
    const old = Buffer.alloc(33)
    old.writeUInt32BE(96, 16)
    old.writeUInt32BE(96, 20)
    old[25] = 6
    expect(isSolidSquare(old, 96)).toBe(false)
    const wide = Buffer.from(old)
    wide.writeUInt32BE(288, 16)
    wide[25] = 2
    expect(isSolidSquare(wide, 96)).toBe(false)
  })

  /**
   * The web app manifest (owner's yes, 2026-12-11, D57). Android reads its icons for a home-screen
   * shortcut, and an icon it lists but the site does not hold, or holds at another size, is drawn
   * from whatever is left. So every listed picture must exist at the size it claims, and a maskable
   * one must be there: without it Android shrinks the icon onto a white disc (MDN, "Define your
   * app icons", read 2026-12-11).
   */
  type ManifestIcon = { src: string; sizes: string; type: string; purpose?: string }
  const manifestProblems = (manifest: { icons: ManifestIcon[] }) => {
    const problems: string[] = []
    for (const icon of manifest.icons) {
      const file = join(CMS_ROOT, 'public', icon.src.replace(/^\//, ''))
      if (!existsSync(file)) {
        problems.push(`${icon.src} is not in public/`)
        continue
      }
      if (icon.type !== 'image/png') continue
      const { width, height } = pngHeader(readFileSync(file))
      if (icon.sizes !== `${width}x${height}`) {
        problems.push(`${icon.src} says ${icon.sizes} and is ${width}x${height}`)
      }
    }
    if (!manifest.icons.some((icon) => icon.purpose === 'maskable'))
      problems.push('no maskable icon')
    return problems
  }
  const MANIFEST = JSON.parse(read(CMS_ROOT, 'public', 'manifest.webmanifest')) as {
    name: string
    start_url: string
    icons: ManifestIcon[]
  }

  it('the manifest lists only icons the site holds, each at the size it claims', () => {
    expect(MANIFEST.name).toBe('RUN APPAREL')
    expect(MANIFEST.start_url).toBe('/')
    expect(manifestProblems(MANIFEST)).toEqual([])
  })

  it('a manifest naming a missing icon, a wrong size, or no maskable icon fails that check', () => {
    const icons = MANIFEST.icons
    expect(
      manifestProblems({ icons: [...icons, { ...icons[0]!, src: '/icon-1024.png' }] }),
    ).toEqual(['/icon-1024.png is not in public/'])
    expect(manifestProblems({ icons: [{ ...icons[1]!, sizes: '192x192' }, icons[2]!] })).toEqual([
      '/icon-512.png says 192x192 and is 512x512',
    ])
    expect(
      manifestProblems({ icons: icons.filter((icon) => icon.purpose !== 'maskable') }),
    ).toEqual(['no maskable icon'])
  })

  it('both site layouts declare the manifest and the text/markdown alternate link for /llms.txt', () => {
    for (const group of ['(frontend)', '(ru)']) {
      const layout = code(CMS_ROOT, 'src', 'app', group, 'layout.tsx')
      expect(layout, group).toContain("manifest: '/manifest.webmanifest'")
      expect(layout, group).toContain('types: LLMS_TXT_ALTERNATE')
    }
  })

  it('the layout picks the CMS logo when set and the built-in mark when not', () => {
    const layout = code(FRONTEND, 'layout.tsx')
    expect(layout).toContain('export async function generateMetadata')
    expect(layout).toMatch(/settings\.logoUrl[\s\S]{0,200}DEFAULT_ICON/)
    // A static `metadata` export cannot read the database, so it must be gone.
    expect(layout).not.toMatch(/export const metadata:/)
  })

  it('Settings carries a logo field the owner can actually find', () => {
    const global = code(CMS_ROOT, 'src', 'globals', 'SiteSettings.ts')
    expect(global).toMatch(/name: 'logo'/)
    expect(global).toMatch(/type: 'upload'/)
    expect(global).toMatch(/relationTo: 'media'/)
    // Images only — the same allow-list every other image field uses, so a GLB
    // cannot be chosen as a tab icon.
    expect(global).toMatch(/IMAGE_MIME_TYPES/)
  })

  it('reads settings at depth 1, or the upload arrives as a bare row id', () => {
    expect(code(CMS_ROOT, 'src', 'lib', 'content.ts')).toMatch(
      /findGlobal\(\{ slug: 'site-settings', depth: 1 \}\)/,
    )
  })

  it('the migration adds the column without rebuilding the table', () => {
    // A rebuild is the most hazardous operation in this repo on D1: a DROP runs an
    // implicit DELETE that cascades, and it emptied two tables in production on
    // 2026-07-29. ADD COLUMN does none of that.
    const migration = code(CMS_ROOT, 'src', 'migrations', '20260905_090000_site_logo.ts')
    expect(migration).toMatch(/ALTER TABLE .{0,2}site_settings.{0,2} ADD COLUMN .{0,2}logo_id/)
    expect(migration).not.toMatch(/CREATE TABLE __new|DROP TABLE/)
    expect(code(CMS_ROOT, 'src', 'migrations', 'index.ts')).toContain('20260905_090000_site_logo')
  })
})

describe('copy rules', () => {
  /**
   * The viewer's e2e suite asserts the product page carries no retail language
   * (e2e/viewer.spec.ts). A marketing page is exactly where that rule gets broken —
   * it is the page most tempted to say "shop" or "add to cart". RUN APPAREL is a B2B
   * manufacturer: buyers place production orders, they do not check out.
   */
  const BANNED = [
    'add to cart',
    'add to basket',
    'buy now',
    'checkout',
    'shop now',
    'in stock',
    'free shipping',
    'sale',
  ]

  // The home, contact and products markup moved into components on 2026-11-15 (so /ru draws the
  // same pages); the words are read there.
  const PAGES = [
    ['home', join(CMS_ROOT, 'src', 'components', 'site', 'HomePage.tsx')],
    ['contact', join(CMS_ROOT, 'src', 'components', 'site', 'ContactPage.tsx')],
    ['products', join(CMS_ROOT, 'src', 'components', 'site', 'ProductsPage.tsx')],
    // The products page draws its groups and chips through FamilyGroup and FamilyChips since
    // 2026-10-11, so their words are there; reading page.tsx alone passed with "Shop now" planted.
    ['products groups', join(CMS_ROOT, 'src', 'components', 'site', 'FamilyGroup.tsx')],
    ['products chips', join(CMS_ROOT, 'src', 'components', 'site', 'FamilyChips.tsx')],
  ] as const

  for (const [name, path] of PAGES) {
    it(`${name} uses no retail or e-commerce language`, () => {
      const source = stripComments(readFileSync(path, 'utf8')).toLowerCase()
      const found = BANNED.filter((phrase) => source.includes(phrase))
      expect(found, `${name} page uses retail language: ${found.join(', ')}`).toEqual([])
    })
  }

  it('the products page links garments to their garment pages, never to a bare local path', () => {
    // `/{slug}/{colour}` on this host serves nothing: the garment pages live one folder
    // down, at `/products/<product>/<colour>` (the domain move, 2026-09-28; until then a
    // separate host, viewer.wear-run.help). Every link comes from `GARMENT_PAGES`, so a
    // hand-typed path cannot miss the folder.
    //
    // Since 2026-09-28 a card's links are built by `CardGallery` (one per colour, via
    // `colourHref`, whose URL shape has its own test in lib/cardGallery.test.ts), so what
    // is pinned here is that the page hands it the garment pages' base and the product slug,
    // and that the gallery builds every href through `colourHref` from what it was given.
    // The card moved to `ProductCardItem` on 2026-09-30, when the buyer pages began sharing
    // it; the page must still draw its cards through it.
    expect(code(CMS_ROOT, 'src', 'components', 'site', 'ProductsPage.tsx')).toContain(
      '<ProductCardItem',
    )
    const page = stripComments(
      readFileSync(join(CMS_ROOT, 'src', 'components', 'site', 'ProductCardItem.tsx'), 'utf8'),
    )
    // The folder follows the page's language since 2026-11-16: /ru cards link /ru/products/…
    expect(page).toContain('garmentPages={garmentPagesFor(locale)}')
    expect(page).toContain('productSlug={product.slug}')
    const gallery = stripComments(
      readFileSync(join(CMS_ROOT, 'src', 'components', 'site', 'CardGallery.tsx'), 'utf8'),
    )
    const hrefs = gallery.match(/href=\{[^}]*\}/g) ?? []
    expect(hrefs.length, 'the matcher found no hrefs in CardGallery').toBeGreaterThan(0)
    for (const href of hrefs)
      expect(href).toMatch(/^href=\{(href|askHref|colourHref\(garmentPages, productSlug, )/)
    expect(gallery).toContain('colourHref(garmentPages, productSlug, showing?.slug')
    expect(gallery).toContain('askAboutGarmentPath(productSlug, showing.slug)')
  })

  /**
   * XS-09 — the half of decision D2's guard that was written down and never built.
   * docs/DECISIONS-BETA-WEBSITE.md said the gallery's links are "marked as leaving the
   * site"; until 2026-09-17 only the host was checked, and measured live that day no card said
   * where it went. Counted per FILE, so a page that starts linking out without the caption
   * fails here rather than in a browser.
   */
  it('marks every link to the viewer host as opening the 3D viewer (XS-09)', () => {
    const tsxUnder = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) return tsxUnder(full)
        return entry.name.endsWith('.tsx') ? [full] : []
      })
    const files = [...tsxUnder(FRONTEND), ...tsxUnder(join(CMS_ROOT, 'src', 'components', 'site'))]
    const counted = files
      .map((file) => {
        const source = stripComments(readFileSync(file, 'utf8'))
        return {
          file: file.slice(CMS_ROOT.length + 1),
          // A card that hands the garment pages' base to `CardGallery` builds its link there
          // (2026-09-28), so that counts as a link to the viewer from this file.
          links:
            (source.match(/\$\{GARMENT_PAGES\}\//g) ?? []).length +
            (source.match(/garmentPages=\{(?:GARMENT_PAGES|garmentPagesFor\(locale\))\}/g) ?? [])
              .length +
            // ...and each picture link CardGallery builds is one more.
            (source.match(/href=\{colourHref\(/g) ?? []).length,
          cues: (source.match(/<ViewerCue(?: locale=\{[^}]*\})? \/>/g) ?? []).length,
        }
      })
      .filter((row) => row.links > 0 || row.cues > 0)

    // The control: the two pages that link out today are found, so a matcher that went
    // blind fails here instead of passing on nothing.
    expect(counted.map((row) => row.file).sort()).toEqual([
      'src/components/site/CardGallery.tsx',
      // The home page's markup since 2026-11-15, which /ru draws too.
      'src/components/site/HomePage.tsx',
      // The card both the gallery and the buyer pages draw (2026-09-30).
      'src/components/site/ProductCardItem.tsx',
    ])
    for (const row of counted) {
      expect(
        row.cues,
        `${row.file} builds ${row.links} link(s) to the viewer and renders ${row.cues} <ViewerCue />`,
      ).toBe(row.links)
    }
  })

  it("says it in the owner's words, with the arrow kept out of the spoken name (XS-09)", () => {
    // Chosen by the owner on 2026-09-17. U+FE0E asks for the text arrow, not an emoji.
    expect(`${VIEWER_CUE_WORDS} ${VIEWER_CUE_ARROW}`).toBe('Opens the 3D viewer \u{2197}\u{FE0E}')
    expect(renderToStaticMarkup(createElement(ViewerCue))).toBe(
      '<span class="viewer-cue">Opens the 3D viewer <span aria-hidden="true">\u{2197}\u{FE0E}</span></span>',
    )
    expect(findBritishSpellings(VIEWER_CUE_WORDS)).toEqual([])
    expect(findBuzzwords(VIEWER_CUE_WORDS)).toEqual([])
    expect(findEmoji(VIEWER_CUE_WORDS)).toEqual([])
    expect(findPlaceholders(VIEWER_CUE_WORDS)).toEqual([])
    // The copy rules read ↗ as a pictograph (U+2197 is Extended_Pictographic). That is why it
    // is decoration: aria-hidden, text presentation, and never inside a heading.
    expect(findEmoji(VIEWER_CUE_ARROW)).toEqual(['\u{2197}'])
  })

  it('on a Russian page says the same in Russian, and no longer that the 3D page is English (owner, 2026-11-16)', () => {
    // A Russian card opens the garment's Russian 3D page since PR #408, so «(на английском)» was
    // wrong on every 3D card of the Russian site.
    expect(VIEWER_CUE_WORDS_RU).toBe('Открывает 3D-просмотр')
    expect(renderToStaticMarkup(createElement(ViewerCue, { locale: 'ru' }))).toBe(
      '<span class="viewer-cue">Открывает 3D-просмотр <span aria-hidden="true">\u{2197}\u{FE0E}</span></span>',
    )
    expect(VIEWER_CUE_WORDS_RU).not.toMatch(/английск/)
  })

  it('sets the caption in the muted mono voice of the meta line (XS-09)', () => {
    expect(css()).toMatch(/\.viewer-cue\s*\{[^}]*font-family: var\(--font-mono\)/)
    expect(css()).toMatch(/\.viewer-cue\s*\{[^}]*color: var\(--muted\)/)
  })
})

describe('public pages are never pre-rendered', () => {
  /**
   * `resolveCloudflareEnv()` returns null during `next build` — there is no D1 binding
   * in the build phase — so a statically-generated public page would be built against
   * an absent database. The content helpers swallow that throw, which means the
   * failure mode is not a crash but a page permanently frozen with empty content.
   */
  for (const [name, ...parts] of [
    ['home', 'page.tsx'],
    ['contact', 'contact', 'page.tsx'],
    ['products', 'products', 'page.tsx'],
  ] as const) {
    it(`${name} declares force-dynamic`, () => {
      expect(code(FRONTEND, ...parts)).toContain("export const dynamic = 'force-dynamic'")
    })
  }
})

describe('the notch', () => {
  const header = () => code(CMS_ROOT, 'src', 'components', 'site', 'SiteHeader.tsx')

  it('draws its concave corners with a mask, so the blueprint grid shows through', () => {
    // A box-shadow fillet would paint a solid patch of page colour into the corner and
    // cut a visible hole in the hero's blueprint grid. The mask leaves the carved-away
    // quarter genuinely transparent. supaste.com uses two SVG data-URI divs for this;
    // one declaration replaces both.
    expect(barCss()).toMatch(/\.notch::before[\s\S]{0,400}mask: radial-gradient/)
    expect(barCss()).toMatch(/\.notch::after[\s\S]{0,400}mask: radial-gradient/)
  })

  it('never ships a corner-shape enhancement without a rendered check', () => {
    // `corner-shape: scoop` is the native property for this arc AND is live in Chrome,
    // so an @supports block using it runs in the majority browser. The first attempt
    // drew two white triangles either side of the bar. @supports proves a property
    // parses, never that the result looks right.
    expect(css() + barCss()).not.toMatch(/@supports\s*\(corner-shape/)
  })

  it('sends no visitor to the catalogue from any public page', () => {
    // Owner decision 2026-09-05: the notch CTA and both "Download the catalogue" ghost
    // buttons were removed. The 3D VIEWER keeps its own catalogue link deliberately —
    // that one is pinned by apps/viewer/e2e and a post-deploy CI assertion, and was
    // explicitly left in scope for the viewer, not this site.
    //
    // This asserts the DECISION rather than the absence of one class name: a link
    // re-added under any other class, or straight from the setting, still fails here.
    const surfaces = [
      [FRONTEND, 'layout.tsx'],
      [FRONTEND, 'page.tsx'],
      [FRONTEND, 'contact', 'page.tsx'],
      [FRONTEND, 'products', 'page.tsx'],
      // The products page's groups and chips, drawn by FamilyGroup and FamilyChips since 2026-10-11.
      [CMS_ROOT, 'src', 'components', 'site', 'FamilyGroup.tsx'],
      [CMS_ROOT, 'src', 'components', 'site', 'FamilyChips.tsx'],
      [CMS_ROOT, 'src', 'components', 'site', 'SiteHeader.tsx'],
      [CMS_ROOT, 'src', 'components', 'site', 'SiteFooter.tsx'],
    ]
    for (const parts of surfaces) {
      expect(code(...parts), parts.at(-1)).not.toMatch(/catalogueUrl|\/catalogue/)
    }
    // And the rule that styled it is gone too, rather than left behind as dead CSS —
    // which is the defect this audit found in the `aria-current` rule.
    expect(css() + barCss()).not.toMatch(/\.notch__cta\s*\{/)
  })

  it('never hands the settings object to the client component', () => {
    // Removing the links was not enough. SiteHeader is a client component, and Next
    // serialises every prop of one into the HTML — so passing the whole `settings`
    // global shipped `catalogueUrl` (plus email, whatsappNumber, footerLine and
    // legalLine) into the source of all three pages with no link pointing at it.
    // Measured 2026-09-05 by grepping the rendered HTML, not the source.
    //
    // The header renders one field. Anything wider than a string re-opens the leak.
    const header = code(CMS_ROOT, 'src', 'components', 'site', 'SiteHeader.tsx')
    // One string field, plus (Russian section, 2026-11-15) the static chrome words. SiteHeader is a
    // SERVER component, so neither is serialised; the leak this guards is `settings`, below.
    expect(header).toMatch(
      /export function SiteHeader\(\{\s*wordmark,\s*chrome = CHROME\.en,\s*\}: \{\s*wordmark: string\s*(?:\/\*\*[^*]*\*\/\s*)?chrome\?: ChromeWords\s*\}/,
    )
    expect(header).not.toMatch(/settings/)
  })

  it('gives the shared link class fallbacks, because the footer has no notch scope', () => {
    // `--notch-muted` is declared on `.notch`. In the footer it does not resolve, and a
    // bare var() would drop the declaration and fall back to `inherit` — how the skip
    // link once shipped at 1.00:1. tokens.test.ts cannot catch this: the property IS
    // defined, just not in scope here.
    expect(barCss()).toMatch(/color: var\(--notch-muted, var\(--muted\)\)/)
    expect(barCss()).toMatch(/color: var\(--notch-text, var\(--text\)\)/)
  })

  it('takes the small size in one step, and never under reduced motion (D64)', () => {
    // A scroll-driven animation tied the bar's size to the first 160px of the page until 24 Dec 2026,
    // so it changed with every turn of the wheel. It is decoration, so reduced motion opts out; the
    // resting bar is the design without script.
    expect(css()).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*\.notch-shell\[data-bar-small\] \{\s*--notch-small: 1;/,
    )
    expect(css()).not.toMatch(/notch-condense/)
  })

  it("keeps the phone menu free of JavaScript — the disclosure is the browser's own", () => {
    // THE DEFECT THIS REPLACES (2026-09-05): a menu whose open state lived in React, so
    // `.notch:not([data-open="true"]) .notch__nav` hid the links until hydration and 0 of
    // 2 were reachable with scripting off. `<details>` and the checkbox pattern were measured
    // and rejected the same day. The owner asked for a menu again on 2026-09-11: this one is
    // `<button popovertarget>` + `popover="auto"` in the server's HTML, measured to open,
    // close and navigate with scripting off in Chromium, WebKit and Firefox.
    const source = header()
    expect(source).not.toMatch(/'use client'/)
    expect(source).not.toMatch(/useState|useEffect|useRef/)
    expect(source).not.toMatch(/data-open/)
    expect(source).toMatch(/popoverTarget=\{SITE_MENU_ID\}/)
    expect(source).toMatch(/id=\{SITE_MENU_ID\} popover="auto"/)
    // The browser reports the open state itself; a hand-written one cannot follow it without
    // script, and `menu` roles promise arrow-key behaviour a list of links does not have.
    expect(source).not.toMatch(/aria-expanded|aria-haspopup|aria-controls|role="menu"/)
    expect(css() + barCss()).not.toMatch(/\.notch__nav\s*\{[^}]*visibility: hidden/)
    expect(css() + barCss()).not.toMatch(/data-open/)
  })

  it('gives the closed list no display of its own, except inline on a wide screen (bug 1)', () => {
    // An author `display` on a [popover] beats the browser's `[popover]:not(:popover-open)
    // { display: none }` whatever the specificity (measured three engines, 2026-09-23): the
    // old inherited `.notch__nav { display: flex }` showed a "closed" menu open.
    expect(closedMenuDisplays(barCss())).toEqual([])
    // the matcher is not passing on nothing
    expect(closedMenuDisplays('.notch__menu { display: flex; }')).toEqual(['.notch__menu'])
    expect(
      closedMenuDisplays('@media (width >= 720px) { .notch__menu { display: flex; } }'),
    ).toEqual([])
    expect(closedMenuDisplays('.notch__menu:popover-open { display: flex; }')).toEqual([])
    expect(closedMenuDisplays('.notch__menu[data-closing] { display: flex; }')).toEqual([])
    // and what is on screen while it closes is out of reach once it has closed
    expect(barCss()).toMatch(/\.notch__menu\s*\{[^}]*visibility: hidden/)
  })

  it('sizes the menu panel by the bar’s own insets, never by the viewport (bug 2, VA-51)', () => {
    // The browser styles [popover] `width: fit-content`; two insets alone gave 153-157px in
    // three engines. `width: auto` is the cure; `100vw` includes a classic scrollbar. Since
    // VA-51 the insets are the shell's padding, so the panel is exactly the open bar's width,
    // and they sit on the closed list too, so the panel keeps its shape while it fades out.
    // Since 18 Dec 2026 (D60) a computer opens it too, and the open bar stops at --notch-menu-w,
    // so the insets are the larger of the fillets' width and half of what that width leaves. Since
    // 24 Dec 2026 (D64) that is the shell's padding AT ALL TIMES, never a limit on the open rule
    // alone: one there ended the moment closing began, and the bar shot out to 1,404px at 1440.
    const rule = /\.notch__menu\s*\{[^}]*position: fixed[^}]*\}/.exec(barCss())?.[0] ?? ''
    expect(rule, 'the menu panel rule is missing').not.toBe('')
    expect(rule).toMatch(
      /inset-inline: max\(var\(--notch-r\), \(100% - var\(--notch-menu-w\)\) \/ 2\)/,
    )
    expect(barCss()).toMatch(
      /\.notch-shell \{\s*padding-inline: max\(var\(--notch-r\), \(100% - var\(--notch-menu-w\)\) \/ 2\)/,
    )
    expect(barCss(), 'a width limit is back on the open bar').not.toMatch(
      /:popover-open\)[^{]*\{[^}]*max-width/,
    )
    expect(rule).toMatch(/width: auto/)
    expect(barCss()).toMatch(/\.notch-shell\s*\{[\s\S]*?padding-inline: var\(--notch-r\)/)
    expect(barCss()).not.toMatch(/100vw/)
  })

  it('clears the fixed bar with a height derived from the bar, not a second guess', () => {
    // Measured 2026-09-05: the bar's bottom sat at 68px while the hero's first line
    // began at 64px, so it covered the opening line on EVERY phone width on all three
    // pages. Two independent numbers had to agree and nothing made them.
    //
    // A literal here would be the same bug with a different value, so the clearance is
    // computed from the tokens that produce the bar. e2e re-measures the real gap.
    //
    // ⚠️ THE HEIGHT GAINED A ROW COUNT ON 2026-09-07 (audit FA-E-03). At large browser
    // text the bar wraps to two rows, and the ONE thing that must stay true is that the
    // clearance is derived from the same `--notch-lines` the wrap sets — the failure the
    // `flex-wrap: nowrap` comment describes is a 120px bar against a 60px reservation.
    // Whitespace is collapsed first: the expression is long enough that the formatter
    // breaks it over seven lines.
    const flat = barCss().replace(/\s+/g, ' ')
    expect(flat).toContain(
      '--notch-h: calc( var(--target-min) * var(--notch-lines) + var(--notch-pad-y) * 2 + ' +
        '(var(--notch-lines) - 1) * var(--notch-row-gap) )',
    )
    expect(flat, 'the wrap no longer moves the row count the clearance is built from').toMatch(
      /--notch-lines: 2/,
    )
    expect(css()).toMatch(/--notch-clearance: calc\(var\(--notch-h\) \+ 24px\)/)
    expect(css()).toMatch(
      /padding-block-start: max\(clamp\(64px, 11vw, 160px\), var\(--notch-clearance\)\)/,
    )
    // the bar must use the same padding token the clearance is derived from
    expect(barCss()).toMatch(
      /\.notch\s*\{[\s\S]*?padding-block: calc\(var\(--notch-pad-y\) - var\(--notch-tight\)\)/,
    )
  })

  it('sizes the bar against the shell, not the viewport, so a scrollbar cannot overflow it', () => {
    // `100vw` includes a classic scrollbar; the fixed shell's width excludes it. On
    // Windows and Linux `calc(100vw - 24px)` therefore resolves wider than the space
    // the bar has. Invisible on macOS, where overlay scrollbars are zero-width.
    expect(barCss()).toMatch(/\.notch\s*\{[\s\S]*?max-width: 100%/)
    expect(css() + barCss()).not.toMatch(/max-width: calc\(100vw/)
  })

  it('reserves the fillets width on the shell, with a token BOTH scopes can read', () => {
    // The fillets are pseudo-elements outside the bar's box, so the shell reserves their
    // width. The first attempt wrote that reservation using `--notch-r` while the token
    // was still declared on `.notch` — out of scope for the shell, so the whole
    // declaration was silently dropped and the bar ran to the viewport edge.
    //
    // tokens.test.ts cannot catch this shape: the property IS defined, just not where it
    // is read. Same blind spot `--notch-muted` carries an explicit fallback for.
    expect(barCss()).toMatch(/:root\s*\{[\s\S]*?--notch-r: var\(--radius-panel\)/)
    // EXACTLY the fillet width. An earlier `calc(12px + var(--notch-r))` cost 36px of
    // bar width — enough that the default 11-character wordmark truncated at 320px.
    expect(barCss()).toMatch(/\.notch-shell\s*\{[\s\S]*?padding-inline: var\(--notch-r\)/)
    // and it must NOT be re-declared on .notch, which would reopen the scope trap
    expect(barCss()).not.toMatch(/\.notch\s*\{[^}]*--notch-r:/)
  })

  it('keeps the bar one line tall whatever the CMS wordmark says', () => {
    // The bar's height is what the page's top spacing is derived from. With `flex-wrap:
    // wrap` the nav dropped to a second line as the wordmark grew — 112px against an
    // 84px clearance, reintroducing the overlap from a CMS text field with nothing
    // failing. Measured at 320px: the fit broke at THIRTEEN characters and the default
    // wordmark is eleven.
    expect(barCss()).toMatch(/\.notch\s*\{[\s\S]*?flex-wrap: nowrap/)
    expect(barCss()).toMatch(/\.notch__wordmark\s*\{[^}]*text-overflow: ellipsis/)
    // min-width: 0 is required or the flex item refuses to shrink and overflows instead
    expect(barCss()).toMatch(/\.notch__wordmark\s*\{[^}]*min-width: 0/)
  })

  it('keeps the card placeholder on --bg, where its label has the most margin', () => {
    // axe, 2026-09-05: nine SERIOUS colour-contrast violations on /products, all the
    // same rule — the "[ 3D REFERENCE ]" label was --muted on --wash at 4.48:1 against
    // a 4.5:1 floor. Every other gate was green; only a live audit found it. Since
    // 2026-10-22 --muted clears --wash too (4.55:1), but by hundredths; on --bg it is
    // 5.17:1 light and 6.69:1 dark, and the card body being the lighter --surface
    // keeps the figure reading as recessed.
    expect(css()).toMatch(/\.product-card__figure\s*\{[^}]*background: var\(--bg\)/)
    expect(css()).not.toMatch(/\.product-card__figure\s*\{[^}]*background: var\(--wash\)/)
  })

  it('carries the elevation token, which is its ONLY separation in dark mode', () => {
    // Measured 2026-09-05: --raised (#363c2f) on --bg (#1c1f18) is 1.47:1, and --raised
    // is already the lightest surface the system has — there is no lighter bar to reach
    // for. --shadow-raised is the token that exists for this; tokens.css records the
    // floating colourway preview hitting the same wall over the same --bg. Drop the
    // shadow and the bar stops reading as a distinct object on dark.
    // Since VA-40 (2026-10-02) the list opens with the bar's hairline, so the token is asked for
    // anywhere in the declaration, not first; apps/viewer/src/styles/barEdge.test.ts holds the ring.
    expect(barCss()).toMatch(/\.notch\s*\{[^}]*box-shadow:[^;]*var\(--shadow-raised\)/)
  })

  it('renders exactly ONE set of links, from the one list both hosts share', () => {
    // A popover must not carry a second copy of the nav (a screen reader reads it twice).
    // Since 2026-09-24 the list lives in packages/shared, so the viewer's bar cannot drift.
    const shared = code(join(CMS_ROOT, '..', '..'), 'packages', 'shared', 'src', 'siteBar.ts')
    expect(shared.match(/href: '\/products'/g) ?? []).toHaveLength(1)
    expect(shared.match(/href: '\/contact#inquiry'/g) ?? []).toHaveLength(1)
    const headerFiles =
      code(CMS_ROOT, 'src', 'components', 'site', 'SiteHeader.tsx') +
      code(CMS_ROOT, 'src', 'components', 'site', 'NavLinks.tsx')
    // Since the Russian section (2026-11-15) NavLinks picks the list by language; English is still
    // the shared list itself, and the Russian one is built from it (lib/i18n/islandWords.ts).
    // Contact is the menu's last link (owner, 18 Dec 2026): the list less it, then it.
    expect(headerFiles).toMatch(/navLinks\.slice\(0, -1\)\.map/)
    expect(headerFiles).toMatch(/: \[SITE_NAV_LINKS, SITE_MENU_LINKS\]/)
    expect(headerFiles, 'a literal nav path in the header is a second copy').not.toMatch(
      /['"]\/(products|contact)['"]/,
    )
  })

  it('opens the same menu at every width, with a second row only when name + button do not fit', () => {
    // Owner, 18 Dec 2026 ("Everything goes in"): no inline bar any more, so no phone/wide split.
    // Name + button need 111.6px + 7.208rem (measured on the live site 2026-09-23), so the second
    // row's query is back to the fit it had before the phone's own Contact (#732) widened it.
    const flat = barCss().replace(/\s+/g, ' ')
    expect(flat).toContain('@media (width < calc(114px + 7.25rem))')
    expect(flat).not.toContain('234px + 16rem')
    expect(flat).not.toContain('12.5rem')
    expect(flat).not.toMatch(/\.notch__menu \{ display: contents;/)
    expect(flat).not.toContain('notch__contact')
  })
})

describe('findability', () => {
  const appDir = join(CMS_ROOT, 'src', 'app')

  it('robots and sitemap sit at the app root, not inside a route group', () => {
    // Route groups contribute nothing to the URL, but a text file served from inside
    // `(frontend)` would inherit that group's layout, which is a full HTML document —
    // and `sitemap.ts` is only honoured as a metadata convention at the app root, where
    // inside a group it would be a stray module serving nothing with no error to say so.
    //
    // ⚠️ ROBOTS IS A ROUTE HANDLER SINCE 2026-09-07, NOT `robots.ts`. Next's convention
    // can emit only User-agent/Allow/Disallow/Sitemap/Host, and the owner's reuse policy
    // needs a `Content-Signal` field it has no representation for. Both files answer
    // `/robots.txt`, so the old one is DELETED rather than left to race — that is what
    // the third assertion is for.
    expect(existsSync(join(appDir, 'robots.txt', 'route.ts'))).toBe(true)
    expect(existsSync(join(appDir, 'sitemap.ts'))).toBe(true)
    expect(existsSync(join(appDir, 'robots.ts'))).toBe(false)
    expect(existsSync(join(FRONTEND, 'robots.ts'))).toBe(false)
    expect(existsSync(join(FRONTEND, 'sitemap.ts'))).toBe(false)
  })

  it('keeps crawlers out of the admin and the API', () => {
    // Not their protection — both are behind authentication and a Disallow is a request,
    // never access control. Worth stating anyway: without it the login screen is a
    // candidate for indexing and /api/* is crawlable JSON that costs D1 reads.
    //
    // ⚠️ THIS ASSERTS THE SOURCE CARRIES ONE SHARED LIST, NOT THE LIST ITSELF, and it has
    // now been wrong twice for the same reason: it read the literal
    // `disallow: ['/admin', '/api/']` until the AI-crawler group arrived and the paths
    // moved into a constant, then read `robots.ts` until that file was replaced by a
    // route handler. A text scan cannot decide what a crawler receives. What the OUTPUT
    // contains, per group, is asserted properly in src/lib/robotsTxt.test.ts — including
    // that a NAMED group repeats the disallows rather than inheriting them, which is the
    // failure worth guarding.
    const robots = code(join(CMS_ROOT, 'src', 'lib'), 'robotsTxt.ts')
    expect(robots).toMatch(/const DISALLOW = \['\/admin', '\/api\/'\]/)
    expect(robots, 'the groups no longer share one builder').toMatch(/function group\(/)
    expect(robots).toMatch(/Sitemap:/)
  })

  it('the sitemap lists the garments, now pages of this host', () => {
    // Until the domain move (2026-09-28) cards linked to viewer.wear-run.help, a different
    // host with its own sitemap, so this file listed no garments. They are pages of this
    // host now, read from the catalogue through `getProductCards`, which never throws.
    const sitemap = code(appDir, 'sitemap.ts')
    expect(sitemap).toMatch(/getProductCards/)
    expect(sitemap).not.toMatch(/VIEWER_ORIGIN/)
    expect(sitemap).not.toMatch(/lastModified/)
  })

  it('supplies the large image it promises', () => {
    // `twitter.card = summary_large_image` is an undertaking to provide a picture.
    // Measured 2026-09-05: og:image and twitter:image were absent from all three pages,
    // so every shared link rendered as a bare grey box. Promising and omitting is worse
    // than declaring `summary`.
    // Since polish X14 each page type names its own picture (`lib/shareImages.ts`), so this asks
    // the builder for every public page instead of reading one constant out of seo.ts.
    for (const path of PUBLIC_PAGE_SOURCES) {
      const meta = buildMetadata({ title: 'x', description: 'y', path })
      expect(meta.twitter, path).toMatchObject({ card: 'summary_large_image' })
      const [image] = (meta.openGraph?.images ?? []) as { url: string; width: number }[]
      const [shared] = (meta.twitter?.images ?? []) as { url: string }[]
      expect(shared?.url, path).toBe(image?.url)
      // and the file it points at must actually exist, at the ratio platforms crop to
      const file = new URL(image?.url ?? 'https://x/missing').pathname
      expect(existsSync(join(CMS_ROOT, 'public', file)), `${path}: ${file}`).toBe(true)
      expect(image, path).toMatchObject({ width: 1200, height: 630 })
    }
  })

  it('escapes `<` in structured data so a value cannot close the script element', () => {
    // The HTML parser ends a <script> at the first literal `</script>`, inside a JSON
    // string or not. structuredData.test.ts proves the escape defeats a hostile value;
    // this pins that the renderer still applies it.
    expect(code(CMS_ROOT, 'src', 'components', 'site', 'JsonLd.tsx')).toMatch(
      /replace\(\/<\/g, '\\\\u003c'\)/,
    )
  })
})

describe('location and contrast cues', () => {
  const site = (...parts: string[]) => join(CMS_ROOT, 'src', 'components', 'site', ...parts)

  it('marks the current page in the HTML, before any script runs', () => {
    // The rule styling `.nav-link[aria-current="page"]` shipped from day one and had
    // NEVER applied — nothing set the attribute. Dead CSS that looked correct.
    //
    // NavLinks is a client component, but a client component is rendered on the server
    // for the initial response, so `usePathname` resolves there and the attribute is in
    // the delivered HTML. Verified with curl, which executes nothing: /products comes
    // back with aria-current on Products and nothing on Contact.
    const nav = code(site('NavLinks.tsx'))
    expect(nav).toMatch(/usePathname/)
    // `page`, not `true` — the value names what is current; `true` reads as a generic
    // "current item" with no context.
    expect(nav).toMatch(/aria-current=\{pathname === href \? 'page' : undefined\}/)
  })

  it('does not signal the current page by colour alone', () => {
    // Measured 2026-09-05 once the attribute was live: the ONLY difference between
    // current and non-current was alpha 0.7 → 1.0 on the same colour. That is a
    // colour-only distinction (WCAG 1.4.1) and barely perceptible at that.
    // Since VA-37 the same rule marks the current SECTION (`true`, the viewer's Products).
    const rule =
      /\.nav-link:is\(\[aria-current="page"\], \[aria-current="true"\]\)\s*\{[^}]*\}/.exec(
        barCss(),
      )?.[0] ?? ''
    expect(rule, 'the aria-current rule is missing').not.toBe('')
    expect(rule).toContain('text-decoration: underline')
  })

  it('survives Windows High Contrast, where colour carries nothing', () => {
    // Nothing handled forced-colors before. Two things break without help: the carved
    // fillets are pseudo-elements whose only content is a background, so they vanish
    // and the bar loses the shape it is named for; and the volt underline is stripped,
    // taking the current-page cue with it.
    const block = /@media \(forced-colors: active\)\s*\{[\s\S]*?\n\}/.exec(barCss())?.[0] ?? ''
    expect(block, 'no forced-colors block').not.toBe('')
    expect(block).toMatch(/text-decoration-color: LinkText/)
    expect(block).toMatch(/\.notch\s*\{[^}]*border: 1px solid CanvasText/)
    // and the brand palette must NOT be forced back over the user's chosen one. The one exception
    // is a colour swatch, whose only job is to show a garment's colour (28 Nov 2026, the product
    // cards' and home page's dots; 22 Dec 2026, the quote form's; 23 Dec 2026, the home page's category cards'; apps/viewer/src/styles/tokens.test.ts
    // holds that list): those four painted dots are taken out, and anything else still fails here.
    const swatchRule =
      /\n {2}\.(card-gallery__dot::before|family-card__dot::before|garment-picker__swatch|proof__pill i) \{[^}]*forced-color-adjust:\s*none[^}]*\}/g
    // And a chosen button in the system's own selection pair, which keeps the visitor's palette
    // (30 Dec 2026; tokens.test.ts says why and holds every one of them).
    const systemPair =
      /[^{}]+\{[^{}]*forced-color-adjust:\s*none;[^{}]*background: Highlight;[^{}]*\bcolor: HighlightText;[^{}]*\}/g
    const rest = (css() + barCss()).replace(swatchRule, '').replace(systemPair, '')
    expect(rest).not.toMatch(/forced-color-adjust:\s*none/)
    expect([...(css() + barCss()).matchAll(swatchRule)].map((m) => m[1]).sort()).toEqual([
      '.card-gallery__dot::before'.slice(1),
      '.family-card__dot::before'.slice(1),
      '.garment-picker__swatch'.slice(1),
      '.proof__pill i'.slice(1),
    ])
    // Negative control: the same check on a stylesheet with an opt-out on a button fails.
    expect(`${rest}\n.btn--primary { forced-color-adjust: none; }`.replace(swatchRule, '')).toMatch(
      /forced-color-adjust:\s*none/,
    )
  })

  it('gives the skip link a focusable target without ringing the whole page', () => {
    // Measured 2026-09-05: without tabindex the skip link set the hash and the next Tab
    // did land in the content — but activeElement stayed on BODY, which is what a
    // screen reader follows. Adding it then drew a 2px outline around the ENTIRE page,
    // which reads as a rendering fault. Safe to suppress because -1 keeps main out of
    // the tab order, so the skip link is the only way to focus it.
    expect(code(FRONTEND, 'layout.tsx')).toMatch(
      /<main id="main" className="site-main" tabIndex=\{-1\}>/,
    )
    expect(css()).toMatch(
      /\.site-main:focus,\s*\n\.site-main:focus-visible \{\s*\n\s*outline: none;/,
    )
  })

  it('keeps the client boundary to the links and the switch, neither taking a prop', () => {
    // SiteHeader must stay a server component: Next serialises every prop of a client
    // component into the HTML, which is how the whole settings global — catalogueUrl
    // included — reached the page source on 2026-09-05.
    expect(code(site('SiteHeader.tsx'))).not.toMatch(/'use client'/)
    expect(code(site('SiteFooter.tsx'))).not.toMatch(/'use client'/)
    for (const island of ['NavLinks', 'ThemeSwitch']) {
      expect(read(site(`${island}.tsx`)).startsWith("'use client'"), island).toBe(true)
      // no props at all, so there is nothing to serialise
      expect(code(site(`${island}.tsx`))).toMatch(new RegExp(`export function ${island}\\(\\)`))
    }
  })
})

describe('a poster that fails to load', () => {
  it('detects an ALREADY-failed image on mount, not only via onError', () => {
    // The markup is server-rendered, so the browser starts fetching the poster while
    // the HTML is still parsing. A 404 therefore fires `error` BEFORE React hydrates
    // and attaches the handler — the listener arrives after the event it was waiting
    // for. Measured 2026-09-05 against a forced 404: image broken (complete: true,
    // naturalWidth: 0), React hydrated, swap never happened.
    const src = code(CMS_ROOT, 'src', 'components', 'site', 'ProductPoster.tsx')
    expect(src).toMatch(/img\?\.complete && img\.naturalWidth === 0/)
    // and onError stays, for a poster that fails LATER — lazy-scrolled, or a dropped
    // connection. Both paths are needed; neither is sufficient.
    expect(src).toMatch(/onError=\{\(\) => setFailed\(true\)\}/)
  })

  it('keeps a no-JavaScript treatment in CSS as well', () => {
    // The component covers the case where scripting runs. The CSS layer covers the
    // window before hydration and every no-JS visitor, by styling the alt text the
    // browser lays out inside a broken <img>.
    const rule = /\.product-card__img\s*\{[^}]*\}/.exec(css())?.[0] ?? ''
    expect(rule, '.product-card__img rule is missing').not.toBe('')
    expect(rule).toContain('font-family: var(--font-mono)')
    expect(rule).toContain('text-transform: uppercase')
    // ⚠️ and NO padding: it insets the content box of a replaced element, so
    // object-fit fits the poster inside it — a 16px pad put a visible margin around
    // every poster that loaded correctly.
    expect(rule).not.toMatch(/\bpadding:/)
  })
})

describe('the 404, the policy, and analytics', () => {
  const site = (...parts: string[]) => join(CMS_ROOT, 'src', 'components', 'site', ...parts)

  /**
   * ⚠️ THE 404 LIVES AT THE APP ROOT, AND PUTTING IT BACK IN A ROUTE GROUP RE-BREAKS IT
   * FOR EVERY VISITOR WITHOUT JAVASCRIPT.
   *
   * The arrangement this replaced was a `[...unmatched]` catch-all inside (frontend)
   * calling `notFound()`, so the branded page rendered inside the site's own layout. It
   * looked right and measured as a blank white screen with scripting off — 0 characters
   * of body text on every wrong URL (FA-I-01, FA-P-01).
   *
   * The cause is an open upstream bug, vercel/next.js#62228: `notFound()` does not
   * server-render its page, delivering the markup only inside the Flight payload. Next's
   * OWN unmatched handling does render, which is why the catch-all had to go rather than
   * be repaired. Measured 2026-09-07 over raw HTTP:
   *
   *   catch-all + notFound()   404, 0 <h1>, 0 links,  28 chars
   *   root not-found.tsx       404, 1 <h1>, 6 links, 365 chars
   *
   * `e2e/notfound.spec.ts` proves the rendered output; this pins the file layout that
   * produces it, because the two files it forbids are the obvious "tidy-up".
   */
  it('the 404 is at the app root, where Next server-renders it', () => {
    expect(existsSync(join(CMS_ROOT, 'src', 'app', 'not-found.tsx'))).toBe(true)
    expect(
      existsSync(join(FRONTEND, 'not-found.tsx')),
      'a not-found.tsx inside (frontend) only answers notFound(), which does not render',
    ).toBe(false)
    expect(
      existsSync(join(FRONTEND, '[...unmatched]', 'page.tsx')),
      'the catch-all is what routed unmatched URLs through the broken notFound() path',
    ).toBe(false)
  })

  it('gives the public pages a CSP and leaves the admin alone', () => {
    // ⚠️ NO NONCE, AND NOT FOR WANT OF TRYING. A nonce needs per-request middleware, and
    // measured 2026-09-05: `proxy.ts` on the Node runtime fails the Cloudflare build
    // ("Node.js middleware is not currently supported"), and with `runtime: 'edge'` it
    // fails earlier ("Proxy does not support Edge runtime"). Both with pnpm build, the
    // typecheck and the whole suite GREEN — only `opennextjs-cloudflare build` fails.
    // ⚠️ `code`, NOT `read` — comments blanked. The first version read the raw file, and
    // that file's own comment explains why `object-src 'none'` matters, so deleting the
    // real directive still matched the prose. A negative control caught it: removing the
    // directive failed nothing. Fourth time this shape of false positive has appeared in
    // this repo's style tests, and the fix is always the same — assert against the code.
    const headers = code(CMS_ROOT, 'publicViewerHeaders.mjs')
    // The five site pages, then the buyer pages from their own list (2026-09-30), then the
    // policies hub and the approved policies from theirs (2026-10-07), then careers and
    // community from theirs, then the FAQ and the glossary from theirs, then the Journal's and
    // the case studies' hubs and pages, then the soccer balls' film watch pages (2026-12-11).
    expect(headers.replace(/\s+/g, ' ')).toMatch(
      /PUBLIC_PAGE_SOURCES = \[ '\/', '\/products', '\/contact', '\/privacy', '\/terms', \.\.\.FAMILY_PAGE_SOURCES, \.\.\.GUIDE_PAGE_SOURCES, \.\.\.POLICY_PAGE_SOURCES, \.\.\.COMPANY_PAGE_SOURCES, \.\.\.FAQ_PAGE_SOURCES, \.\.\.GLOSSARY_PAGE_SOURCES, \.\.\.JOURNAL_PAGE_SOURCES, \.\.\.CASE_STUDY_PAGE_SOURCES, \.\.\.VIDEO_PAGE_SOURCES, \.\.\.RU_PAGE_SOURCES, \]/,
    )
    expect(headers).toMatch(/FAMILY_PAGE_SOURCES = \[\s*'\/custom-teamwear-manufacturer',/)
    // The directives that are worth having regardless of the inline-script compromise:
    // each closes an attack class that has nothing to do with inline scripts.
    for (const directive of ["object-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
      expect(headers, `CSP is missing ${directive}`).toContain(directive)
    }
    // and it must be appended AFTER withPayload's blanket rule, or it never applies —
    // the exact way L1's Vary fix shipped green and inert in production.
    //
    // ⚠️ THIS ONLY CHECKS THAT THE RULES ARE APPENDED, NOT WHICH ONE WINS. It asserted
    // `publicViewerVaryRule, ...publicPageCspRules` as ADJACENT text until 2026-09-07,
    // when `notFoundCspRule` was inserted between them — and failed against a change
    // that made the headers strictly better. A text scan cannot decide precedence
    // anyway; src/notFoundCsp.test.ts does it properly, by reading the rules back out of
    // .next/routes-manifest.json in the order Next recorded them.
    // Whitespace-insensitive: the formatter reflows this call across lines, and an
    // assertion that depends on its layout fails for a reason that is not a defect.
    const appended = headers.replace(/\s+/g, ' ')
    expect(appended).toMatch(/publicViewerVaryRule,.*\.\.\.publicPageCspRules/)
    expect(appended).toMatch(/notFoundCspRule,\s*\.\.\.publicPageCspRules/)
  })

  /**
   * ⚠️ `GET /api/access` ANSWERS 200 TO ANYONE, AND THAT IS CORRECT — MEASURED, NOT
   * ASSUMED (audit FA-O-09, scored 6).
   *
   * Fetched live on 2026-09-07, the anonymous response is:
   *
   *     {"collections":{"users":{"fields":{"sessions":{"read":true,
   *       "fields":{"id":{"read":true},"createdAt":{"read":true},"expiresAt":{"read":true}}}}}}}
   *
   * One collection, three field names, and no `canAccessAdmin`. It does NOT enumerate the
   * collections, which is what the finding's severity assumed. Everything in it is already
   * implied by the existence of `/admin`.
   *
   * ⚠️ AND BLOCKING IT WOULD BREAK THE ADMIN. Payload's own admin calls this endpoint to
   * decide which screens a signed-in user may see; shadowing it with a 403 would take the
   * panel down for the owner while protecting three strings. That is the trade, and it is
   * a bad one.
   *
   * This test pins the ONE thing that would make the finding serious: that no other
   * collection ever appears in that response. If `products`, `media`, `raw-uploads` or
   * `inquiries` start showing up, an access rule has been loosened somewhere.
   * `e2e/notfound.spec.ts` fetches the live shape; this asserts the rule that produces it.
   */
  it('no collection but `users` is readable without authentication', () => {
    /*
     * ⚠️ ANY OF THE GATES, NOT `isAuthenticated` SPECIFICALLY. The first version of
     * this test demanded that exact helper and failed immediately — on three collections
     * that are STRICTER than it: `RawUploads` is `isAdminOrEditor` and `Events` is
     * `isAdmin`. Asserting the tightest rule would have made a future tightening fail the
     * build, which is the wrong direction for a security guard to point.
     */
    // `isSignedInPerson` (2026-09-26) is `isAuthenticated` minus API keys, so stricter still.
    // `isAdminPerson` (2026-10-26) is `isAdmin` minus API keys: Events moved to it that day.
    const GATED = [
      'isAuthenticated',
      'isSignedInPerson',
      'isAdminOrEditor',
      'isAdmin',
      'isAdminPerson',
    ]
    const roles = code(join(CMS_ROOT, 'src', 'access'), 'roles.ts')
    for (const helper of GATED) expect(roles).toContain(`export const ${helper}`)

    const submissionHelpers = code(join(CMS_ROOT, 'src', 'collections'), 'submissionHelpers.ts')
    const submissionAccess =
      submissionHelpers.match(/export const SUBMISSION_ACCESS\s*=\s*\{[\s\S]*?\}/)?.[0] ?? ''

    for (const collection of ['Products', 'Media', 'RawUploads', 'Events', 'Inquiries']) {
      const source = code(join(CMS_ROOT, 'src', 'collections'), `${collection}.ts`)
      const target = /access:\s*SUBMISSION_ACCESS\b/.test(source) ? submissionAccess : source
      const match = target.match(/read:\s*([A-Za-z]+)/)
      expect(match, `${collection} declares no read rule at all`).not.toBeNull()
      expect(
        GATED,
        `${collection}.read is "${match?.[1]}" — /api/access will now enumerate it to ` +
          'anyone, which is the exposure FA-O-09 was scored against',
      ).toContain(match?.[1])
    }
  })

  it('has no middleware or proxy file, because neither can be deployed', () => {
    // Keeping a dead one around would break `opennextjs-cloudflare build` again, and
    // `pnpm build` would stay green while it did.
    expect(existsSync(join(CMS_ROOT, 'src', 'proxy.ts'))).toBe(false)
    expect(existsSync(join(CMS_ROOT, 'src', 'middleware.ts'))).toBe(false)
  })

  it('never renders an analytics beacon without a token', () => {
    // A beacon carrying an empty token reports to Cloudflare from an unidentified site,
    // which is worse than not reporting.
    //
    // ⚠️ THIS COMMENT DEMANDED A NONCE UNTIL 2026-09-07, AND THE TEST DIRECTLY BELOW IT
    // FORBIDS ONE (audit FA-T-04). It read "it must carry the nonce, or the CSP refuses
    // it silently and analytics records nothing while everything looks green" — a
    // description of a stack this one is not. The nonce plumbing was removed once the
    // Cloudflare build proved a proxy cannot exist here, so a reader following this
    // instruction would have re-added dead code that the next assertion then rejects.
    //
    // What actually admits the beacon is the HOST:
    // `script-src … https://static.cloudflareinsights.com` in publicViewerHeaders.mjs.
    const analytics = code(site('Analytics.tsx'))
    expect(analytics).toMatch(/if \(!token\) return null/)
  })

  it('carries no leftover nonce plumbing', () => {
    // The nonce was threaded through the layout, both pages, JsonLd and Analytics before
    // the Cloudflare build proved a proxy cannot exist here. Leaving it would be exactly
    // the dead code this audit found in the `aria-current` rule: present, plausible, and
    // wired to nothing.
    for (const file of [site('JsonLd.tsx'), site('Analytics.tsx')]) {
      expect(code(file), file).not.toMatch(/nonce/)
    }
    for (const page of ['layout.tsx', join('products', 'page.tsx'), join('contact', 'page.tsx')]) {
      expect(code(FRONTEND, page), page).not.toMatch(/x-nonce|next\/headers/)
    }
  })
})

describe('FA-I-14 — the mono micro-label says which of its five jobs it is doing', () => {
  /**
   * ⚠️ ONE CLASS WAS DOING FIVE JOBS. Counted 2026-09-07 across the five public pages:
   * `.section-number` marked the numbered section headers (`№01 — What we make`), the
   * unnumbered section eyebrow on /contact, eleven sub-headings inside the two legal
   * pages, six labels naming the value under them, and the gallery's result count. They
   * look identical and they are not the same thing — and because `.section-number` is
   * declared in `packages/ui/src/base.css`, a change aimed at the numbered markers
   * reaches the 3D viewer's two uses as well.
   *
   * The rename is only worth anything if it stays done, and there is no visual signal
   * when it comes undone: a new `.section-number` on a legal page renders correctly and
   * silently rejoins the pile. Hence a gate rather than a convention.
   */
  const PAGES = [
    ['home', join(CMS_ROOT, 'src', 'components', 'site', 'HomePage.tsx')],
    ['products', join(CMS_ROOT, 'src', 'components', 'site', 'ProductsPage.tsx')],
    // The products page's groups and chips, drawn by FamilyGroup and FamilyChips since 2026-10-11.
    ['products groups', join(CMS_ROOT, 'src', 'components', 'site', 'FamilyGroup.tsx')],
    ['products chips', join(CMS_ROOT, 'src', 'components', 'site', 'FamilyChips.tsx')],
    ['contact', join(CMS_ROOT, 'src', 'components', 'site', 'ContactPage.tsx')],
    ['privacy', join(FRONTEND, 'privacy', 'page.tsx')],
    ['terms', join(FRONTEND, 'terms', 'page.tsx')],
  ] as const

  const MEANING_CLASSES = ['subhead', 'field-label']

  it('`.section-number` is only ever on a numbered marker', () => {
    const offenders: string[] = []
    let numbered = 0
    for (const [name, path] of PAGES) {
      const source = stripComments(readFileSync(path, 'utf8'))
      for (const match of source.matchAll(/className="section-number">([^<]*)</g)) {
        const text = (match[1] ?? '').trim()
        // `№` is written `&#8470;` in the viewer and literally here; accept both.
        if (/^(?:№|&#8470;)/.test(text)) {
          numbered += 1
          continue
        }
        offenders.push(`${name}: "${text.slice(0, 48)}"`)
      }
    }
    // The negative control: if the regex stopped matching, `offenders` would be empty
    // and this gate would pass while reading nothing at all.
    // Three in these files since the owner merged №06 into №05 (2026-10-16): №02, №03 and №05.
    expect(
      numbered,
      'no numbered section markers found — the matcher is broken',
    ).toBeGreaterThanOrEqual(3)
    expect(
      offenders,
      'these use `.section-number` for something that is not a section number. Use ' +
        `one of ${MEANING_CLASSES.join(', ')} — site.css explains which is which.`,
    ).toEqual([])
  })

  it('every meaning class is actually used, so none of them is a dead name', () => {
    const markup = PAGES.map(([, path]) => stripComments(readFileSync(path, 'utf8'))).join('\n')
    for (const name of MEANING_CLASSES) {
      expect(markup, `.${name} is declared in site.css and used nowhere`).toContain(
        `className="${name}"`,
      )
    }
  })

  it('and they look EXACTLY like the class they were split out of', () => {
    /*
     * ⚠️ THE DRIFT CONTROL, AND THE REASON THIS SPLIT IS SAFE. site.css restates the five
     * declarations because base.css belongs to both surfaces and is not this site's to
     * repurpose — so the appearance now exists twice. Two copies of a look is exactly the
     * shape that produced FA-Q-03 (two cursors that agreed only by luck), so the copies
     * are compared here rather than trusted. They cite the same tokens, so a token change
     * still moves both; what this catches is one of them being edited and not the other.
     */
    const declarations = (source: string, selector: RegExp) => {
      const match = selector.exec(stripComments(source))
      expect(match, `the rule ${selector} is gone`).not.toBeNull()
      return (match?.[1] ?? '')
        .split(';')
        .map((part) => part.trim().replace(/\s+/g, ' '))
        .filter(Boolean)
        .sort()
    }

    const base = readFileSync(
      join(CMS_ROOT, '..', '..', 'packages', 'ui', 'src', 'base.css'),
      'utf8',
    )
    const sectionNumber = declarations(base, /\.section-number\s*\{([^}]*)\}/)
    const meaning = declarations(
      read(FRONTEND, 'site.css'),
      /\.subhead,\s*\.field-label\s*\{([^}]*)\}/,
    )

    // Not `toHaveLength(0)` on a diff — name what moved, or the failure says nothing.
    expect(meaning, 'the site copy and base.css no longer describe the same label').toEqual(
      sectionNumber,
    )
    expect(sectionNumber.length, 'the base rule parsed empty').toBeGreaterThan(3)
  })

  it('the site never restyles `.section-number` itself', () => {
    // Restyling it here would reach the viewer's Contact and Customisation sections,
    // which render the same class on live product pages.
    const rules = [...css().matchAll(/([^{}]*)\{([^}]*)\}/g)]
      .filter(([, selector]) => /\.section-number\b/.test(selector ?? ''))
      .filter(([, selector]) => !/\+\s*\*/.test(selector ?? ''))
      .map(([, selector]) => (selector ?? '').trim().replace(/\s+/g, ' '))
    expect(
      rules,
      'site.css now styles .section-number. That class is declared in packages/ui and ' +
        'the 3D viewer renders it on every product page.',
    ).toEqual([])
  })
})

describe('FA-N-10 / D10 — the pages say in words why there is no price', () => {
  /**
   * The JSON-LD half is in `lib/structuredData.test.ts`. This is the other half of the
   * decision: Google reads structured data that contradicts the visible page as a spam
   * signal, and a buyer reads the page. Both have to say the same thing, and the page has
   * to say it at all — "no price" with no explanation reads as an omission.
   */
  it('/products states it is a reference set and not a shop', () => {
    const source = stripComments(read(CMS_ROOT, 'src', 'components', 'site', 'ProductsPage.tsx'))
    expect(source, 'the products page no longer says it is not a shop').toMatch(
      /development references, not a shop/i,
    )
  })

  it('/terms states that nothing on the site is an offer', () => {
    const source = stripComments(read(FRONTEND, 'terms', 'page.tsx'))
    expect(source).toMatch(/Nothing here is an offer/i)
    // and it explains what a price actually depends on, rather than only denying one
    expect(source.toLowerCase()).toMatch(/quot/)
  })

  it('/contact never says nothing is required above three required fields (CT-14)', () => {
    const source = stripComments(read(CMS_ROOT, 'src', 'components', 'site', 'ContactPage.tsx'))
    // The lede lists what HELPS a reply; the form under it requires a name, an email and a
    // message. "Nothing is required" read as a claim about the form (audit CT-14). The owner
    // chose this replacement wording on 2026-09-11.
    expect(source).not.toMatch(/Nothing is required/i)
    expect(source).toMatch(/None of it is required to start the conversation\./)
    // and the fields the sentence must not contradict are still required
    expect(source.match(/\brequired\b(?!\s*to start)/g)?.length ?? 0).toBeGreaterThanOrEqual(3)
  })
})
