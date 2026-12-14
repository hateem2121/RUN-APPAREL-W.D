import { expect, type Page, test } from './offlineMedia'

/**
 * The no-swap headlines' fonts are asked for in the <head> (look-and-feel audit, 2026-11-28;
 * `src/components/site/HeadlineFonts.tsx` has the measurements and the why).
 *
 * The audit's own check asks Chromium which font drew each `h1` at first paint on a slowed
 * connection (`CSS.getPlatformFontsForNode`). That is a timing measurement, and CI's machines are
 * no fixed speed (cyrillic.css records five reloads in CI's image never getting a font in time),
 * so it is not repeated here. This file holds what makes that measurement come out right, and
 * fails the way production would fail:
 * - a no-swap page that stops asking for its headline files, or asks for a file its faces do not
 *   use (a renamed cut, the 62 KB variable file back in the face) — the preload list is compared
 *   with the URL each face loaded;
 * - a preload the page then downloads AGAIN (a `crossorigin` that does not match the font's own
 *   CORS fetch makes the browser fetch twice) — every font file is counted;
 * - a swap page that starts paying for files it does not draw (the root not-found page's
 *   preload reached every page that way once: HeadlineFonts.tsx).
 */

const fontPreloads = () =>
  [...document.querySelectorAll<HTMLLinkElement>('head link[rel="preload"][as="font"]')].map(
    (link) => ({
      file: new URL(link.href).pathname.split('/').pop() ?? '',
      crossOrigin: link.crossOrigin,
      type: link.type,
    }),
  )

/** Every @font-face rule on the page, as `family|file`. */
const faceFiles = () => {
  const out: string[] = []
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      const family = rule.style.getPropertyValue('font-family').replaceAll('"', '')
      const src = rule.style.getPropertyValue('src').match(/url\("?([^")]+)"?\)/)?.[1]
      if (src) out.push(`${family}|${src.split('/').pop()}`)
    }
  }
  return out
}

/**
 * How many times each font file was requested. ⚠️ Firefox asks once per @font-face RULE that names a
 * file, Chromium once per file (28 Nov 2026: the Instrument Serif file, named by the swapping and the
 * no-swap face, was requested twice by Firefox on /privacy AND on the 404 page, which preloads
 * nothing; once by Chromium on both). So "the preload added no download" is: once in Chromium, and
 * in Firefox no more than the rules naming it. A preload in the wrong CORS mode adds one in both.
 */
const countRequests = (page: Page) => {
  const counts = new Map<string, number>()
  page.on('requestfinished', (request) => {
    const file = new URL(request.url()).pathname.split('/').pop() ?? ''
    if (file.endsWith('.woff2')) counts.set(file, (counts.get(file) ?? 0) + 1)
  })
  return counts
}

const PAGES = {
  en: [
    '/',
    '/guides/garment-printing-methods',
    '/custom-teamwear-manufacturer',
    '/privacy',
    '/faq',
    '/inside-the-factory',
    '/careers',
  ],
  ru: [
    '/ru',
    '/ru/guides/garment-printing-methods',
    '/ru/custom-teamwear-manufacturer',
    '/ru/privacy',
  ],
} as const

// The built names carry a content hash: archivo-latin-860-122.07v_jk65b623m.woff2.
const stem = (file: string) => file.replace(/\.[a-z0-9_-]+\.woff2$/, '')
const EXPECTED = {
  en: ['archivo-latin-860-122', 'instrument-serif-latin-400-italic'],
  ru: [
    'roboto-flex-cyrillic-860-122',
    'cormorant-italic-500-cyrillic',
    'archivo-latin-860-122-caps',
    'instrument-serif-italic-punctuation',
  ],
} as const

for (const locale of ['en', 'ru'] as const) {
  for (const path of PAGES[locale]) {
    test(`${path}: the headline's files are preloaded, used, and downloaded no extra time`, async ({
      page,
      browserName,
    }) => {
      const requests = countRequests(page)
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(300)
      const preloads = await page.evaluate(fontPreloads)
      expect(preloads.map((p) => stem(p.file))).toEqual([...EXPECTED[locale]])
      for (const p of preloads) {
        expect(p.crossOrigin, p.file).toBe('anonymous')
        expect(p.type, p.file).toBe('font/woff2')
      }
      const faces = await page.evaluate(faceFiles)
      for (const p of preloads) {
        // Each preloaded file is a file a no-swap face of this page names...
        const naming = faces.filter((face) => face.endsWith(`|${p.file}`))
        expect(
          naming.some((face) => face.split('|')[0]?.endsWith(' Optional')),
          `${p.file} is no no-swap face's file`,
        ).toBe(true)
        // ...and the preload was the face's own download, not one more.
        const allowed = browserName === 'firefox' ? naming.length : 1
        expect(requests.get(p.file) ?? 0, `${p.file} requests`).toBeGreaterThanOrEqual(1)
        expect(requests.get(p.file) ?? 0, `${p.file} requests`).toBeLessThanOrEqual(allowed)
      }
      // The headline's no-swap faces are loaded (on a fast machine, from the preload).
      const loaded = await page.evaluate(
        () =>
          [...document.fonts].filter(
            (face) =>
              face.family.replaceAll('"', '').endsWith(' Optional') && face.status === 'loaded',
          ).length,
      )
      expect(loaded).toBeGreaterThan(0)
    })
  }
}

for (const path of ['/products', '/contact', '/about', '/guides', '/ru/products']) {
  test(`${path}: a swapping headline preloads no font`, async ({ page }) => {
    await page.goto(path)
    expect(await page.evaluate(fontPreloads)).toEqual([])
  })
}

// NEGATIVE CONTROL: the count sees a preload in the wrong CORS mode, which downloads the file again.
test('the count sees a preload that downloads its file again (negative control)', async ({
  page,
}) => {
  const requests = countRequests(page)
  await page.goto('/privacy')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  const file = (await page.evaluate(fontPreloads))[0]?.file ?? ''
  const before = requests.get(file) ?? 0
  await page.evaluate(async () => {
    const own = document.querySelector<HTMLLinkElement>('head link[rel="preload"][as="font"]')
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'font'
    link.type = 'font/woff2'
    link.href = own?.href ?? '' // no crossorigin: a different mode from the face's own fetch
    document.head.append(link)
    await new Promise((resolve) => setTimeout(resolve, 800))
  })
  expect(before, 'the instrument saw no first download').toBeGreaterThanOrEqual(1)
  expect(requests.get(file) ?? 0, 'the second download went unseen').toBe(before + 1)
})
