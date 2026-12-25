import { expect, test } from '@playwright/test'
import { RUSSIAN_ASSETS } from '../worker/russianAssets'

/**
 * THE RUSSIAN GARMENT PAGE (owner, 2026-11-16): `/ru/products/<product>/<colour>` is the same
 * garment with the page's own words and the garment's facts in Russian; its name and colours stay
 * as the team types them.
 * Each check here fails on the English page, which is the negative control at the bottom.
 */

const RU = '/ru/products/n001/wine'
const CYRILLIC = /[Ѐ-ӿ]/

test('the Russian page speaks Russian around an untranslated garment', async ({ page }) => {
  await page.goto(RU)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')

  // The page's own words.
  await expect(page.locator('#contact-heading')).toHaveText('Разработаем это вместе.')
  await expect(page.locator('.contact__buttons')).toContainText('Написать на почту')
  await expect(page.getByRole('navigation', { name: 'Навигационная цепочка' })).toBeAttached()
  await expect(page.locator('aside.action-bar')).toHaveAttribute('aria-label', 'Контакты')
  await expect(page.locator('.product-info__colour-note').first()).toHaveText(
    'Эти расцветки\u00a0— примеры. Мы воспроизведём ваши собственные цвета по\u00a0вашим требованиям.',
  )

  // The site's links lead to the Russian site; the bar's links too.
  const hrefs = await page
    .locator(
      'header a[href^="https://wear-run.com/"]:not([hreflang]), footer a[href^="https://wear-run.com/"]:not([hreflang])',
    )
    .evaluateAll((all) => all.map((a) => new URL(a.getAttribute('href') ?? '').pathname))
  expect(hrefs.length).toBeGreaterThan(5)
  for (const path of hrefs) expect(path, path).toMatch(/^\/ru(\/|$)/)
})

/**
 * THE ASK BUTTON OPENS THE RUSSIAN FORM (29 Nov 2026): «Спросить об этом изделии» opened the
 * English form while every header and footer link was Russian, because the check above reads only
 * the header and the footer. The Russian form fills in the same garment and colour (checked live
 * that day), so only the address was wrong.
 */
test('«Спросить об этом изделии» opens the Russian form with the garment in it', async ({
  page,
}) => {
  const askAddresses = async () => {
    const asks = page.locator('.contact__ask')
    await expect(asks.first()).toBeAttached()
    const hrefs = await asks.evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''))
    expect(hrefs.length).toBeGreaterThanOrEqual(3)
    return hrefs.map((href) => new URL(href))
  }
  await page.goto(RU)
  for (const russian of await askAddresses()) {
    expect(russian.pathname).toBe('/ru/contact')
    expect(russian.searchParams.get('garment')).toBe('n001')
    expect(russian.searchParams.get('colour')).toBe('wine')
  }

  // NEGATIVE CONTROL: the English page's buttons still open the English form.
  await page.goto('/products/n001/wine')
  for (const english of await askAddresses()) {
    expect(english.pathname).toBe('/contact')
  }
})

test('a colour change keeps the visitor on the Russian page', async ({ page }) => {
  await page.goto(RU)
  const tabs = page.getByRole('tab')
  await expect(tabs.first()).toBeVisible()
  await tabs.nth(1).click()
  await expect(page).toHaveURL(/\/ru\/products\/n001\/[a-z0-9-]+$/)
  expect(new URL(page.url()).pathname).not.toBe(RU)
})

for (const width of [320, 375, 768, 1280]) {
  test(`at ${width}px the longer Russian words fit: no sideways scroll, bar one row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/products/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const englishBar = await page
      .locator('header')
      .evaluate((el) => el.getBoundingClientRect().height)

    await page.goto(RU)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)
    const russianBar = await page
      .locator('header')
      .evaluate((el) => el.getBoundingClientRect().height)
    expect(russianBar, 'the Russian bar wrapped to a second row').toBeLessThanOrEqual(
      englishBar + 1,
    )

    // Every button's words stay inside it.
    const spilled = await page
      .locator('main button:visible, main a.btn:visible')
      .evaluateAll((all) =>
        all
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => (el.textContent ?? '').trim()),
      )
    expect(spilled, 'a button cuts its Russian words').toEqual([])
  })
}

/**
 * WHAT A SCREEN READER HEARS ON A RUSSIAN PAGE IS RUSSIAN (29 Nov 2026, AI-mistake audit): the
 * preloader's sentence and label were typed in English into Preloader.tsx and index.html, and the
 * HD picture's title typed its own English, on all 240 Russian garment pages. Read: every hidden
 * sentence, every aria-label, every alt and title. A text with no Cyrillic that holds a lowercase
 * English word is English — unless the garment's own CMS answer holds it, since the garment's name
 * and colours stay as the team types them (owner, 2026-11-16). The English page must show such texts, or the
 * reader proves nothing.
 */
const ENGLISH_WORD = /(^|[^a-z])(in|the|of|and|with|loading|your|for)([^a-z]|$)/
async function englishHeard(page: import('@playwright/test').Page): Promise<string[]> {
  const answer = await page.request.get('/api/public/viewer/n001/wine')
  expect(answer.ok()).toBe(true)
  const typed = JSON.stringify(await answer.json())
  const fromCms = (text: string) => typed.includes(JSON.stringify(text).slice(1, -1))
  const heard = await page.evaluate(() => {
    const texts: string[] = []
    for (const el of document.querySelectorAll('.visually-hidden')) texts.push(el.textContent ?? '')
    for (const attr of ['aria-label', 'alt', 'title']) {
      for (const el of document.querySelectorAll(`[${attr}]`))
        texts.push(el.getAttribute(attr) ?? '')
    }
    return texts.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean)
  })
  return heard.filter((t) => !CYRILLIC.test(t) && ENGLISH_WORD.test(t) && !fromCms(t))
}

test('what a screen reader hears on the Russian page is Russian', async ({ page }) => {
  await page.goto(RU)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await englishHeard(page)).toEqual([])
})

test('NEGATIVE CONTROL: the same reader hears English on the English page', async ({ page }) => {
  await page.goto('/products/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect((await englishHeard(page)).length).toBeGreaterThan(0)
})

test('the English page is untouched: no Russian word, lang="en"', async ({ page }) => {
  // Every script and font it downloads, read as text: none may hold Cyrillic. The Russian words
  // are a chunk of their own (src/lib/locale.ts) and the Cyrillic faces load by unicode-range, so
  // an English visitor pays for neither (scripts/check-bundle-budget.mjs, 2026-11-16).
  const downloaded: string[] = []
  const stylesheets: string[] = []
  page.on('response', (response) => {
    const type = response.request().resourceType()
    if (type === 'script' || type === 'font') downloaded.push(response.url())
    if (type === 'stylesheet') stylesheets.push(response.url())
  })
  await page.goto('/products/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  // Every word: the menu's «Русский» link, the one exception, left on 2026-11-18 (owner).
  const text = (await page.locator('body').textContent()) ?? ''
  expect(text).not.toMatch(CYRILLIC)
  await page.waitForLoadState('networkidle')
  expect(downloaded.some((url) => /\/assets\/index-/.test(url))).toBe(true)
  expect(
    stylesheets.some((url) => /\/assets\/ru-[^/]+\.css/.test(url)),
    'an English page requested the Russian stylesheet chunk',
  ).toBe(false)
  for (const url of downloaded) {
    expect(url, 'a Cyrillic font on an English page').not.toMatch(/(roboto-flex|cormorant)/)
    if (!/\.m?js(\?|$)/.test(url)) continue
    // Allowed: the website's language link, «Русский» / «Читать по-русски», part of the shared
    // English chrome (packages/shared/src/siteChrome.ts, CHROME_EN.otherLanguage): 21 letters.
    // ⚠️ WIDENED ON PURPOSE, 2026-11-16, for the language note (packages/shared/src/languageNote.ts):
    // a visitor whose browser asks for Russian first is told, IN RUSSIAN, that this English page
    // has a Russian twin, so the English script must carry that sentence, the note's name and its
    // × button's name: 44 more letters. They are named one by one, so any OTHER Russian word that
    // reaches the English script still fails here. Nothing else changed: the page shows none of
    // them (the body check above ran with no note, as every automated and every non-Russian
    // visit does), and no Cyrillic font is fetched.
    const body = (await (await page.request.get(url)).text())
      .replaceAll('Читать по-русски', '')
      .replaceAll('Русский', '')
      .replaceAll('Эта страница есть на русском.', '')
      .replaceAll('Язык страницы', '')
      .replaceAll('Закрыть', '')
    expect(body, `${url} holds Russian`).not.toMatch(CYRILLIC)
  }
})

test('the Russian page fetches its words chunk before it draws', async ({ page }) => {
  const chunks: string[] = []
  const cssChunks: string[] = []
  const cyrillicFonts: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (/\/assets\/ru-[^/]+\.js/.test(url)) chunks.push(url)
    if (/\/assets\/ru-[^/]+\.css/.test(url)) cssChunks.push(url)
    if (/\/assets\/(roboto-flex|cormorant)[^/]+\.woff2/.test(url)) cyrillicFonts.push(url)
  })
  await page.goto(RU)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(chunks).toHaveLength(1)
  expect(cssChunks).toHaveLength(1)
  // Drawn in Russian from the first frame: the trail exists only after the app has rendered.
  await expect(page.getByRole('navigation', { name: 'Навигационная цепочка' })).toBeAttached()
  // The lazy ru-*.css stylesheet is already attached before first render, and its Cyrillic fonts load.
  await page.evaluate(() => document.fonts.ready)
  expect(cyrillicFonts.some((url) => /roboto-flex/.test(url))).toBe(true)
  expect(cyrillicFonts.some((url) => /cormorant/.test(url))).toBe(true)
})

test('the specification is Russian: headings, notes and values, and a value still in English says so', async ({
  page,
}) => {
  await page.goto(RU)
  const headings = page.locator('.spec-group__heading')
  await expect(headings.first()).toBeVisible()
  for (const text of await headings.allInnerTexts()) expect(text).toMatch(CYRILLIC)
  const notes = await page.locator('.spec-item__note').allTextContents()
  expect(notes.length).toBeGreaterThan(0)
  for (const note of notes) expect(note).toMatch(CYRILLIC)
  // The values joined on 23 Dec 2026: a robot read «г/м²» and a buyer "GSM".
  const values = page.locator('.spec-item__text')
  expect(await values.count()).toBeGreaterThan(3)
  for (const value of await values.all()) {
    if (!CYRILLIC.test((await value.textContent()) ?? ''))
      await expect(value).toHaveAttribute('lang', 'en')
  }
  await expect(page.locator('.spec-group--weight .spec-item__text')).toContainText('г/м²')
})

// The CMS holds the notice in English only, and a Russian tag scan read it (live, 23 Dec 2026).
test('a colour that is not shown any more is said in Russian', async ({ page }) => {
  await page.goto('/ru/products/n001/navy')
  await expect(page.locator('.notice')).toContainText('Этой расцветки нет на нашем сайте')
  await expect(page.locator('.notice')).not.toContainText('no longer active')
})

test('no bar or phone menu offers the other language; the Russian footer offers English', async ({
  page,
}) => {
  // The owner took the language link out of the wide bar and then the phone menu (2026-11-18).
  // The Russian footer links to the English home; the English footer has no language link (its
  // bottom row has no room for one at 768px, site.css). The language note is tested on its own.
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/products/n001/wine')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('header a[hreflang]'), `${width}px, English`).toHaveCount(0)
    await expect(page.locator('footer a[hreflang]')).toHaveCount(0)

    await page.goto(RU)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('header a[hreflang]'), `${width}px, Russian`).toHaveCount(0)
    await expect(page.locator('footer a[hreflang="en"]')).toHaveAttribute(
      'href',
      'https://wear-run.com/',
    )
  }
})

/**
 * RUSSIAN ASSET PRELOADS: `worker/pageLanguage.ts` injects `<link rel="modulepreload" crossorigin>`
 * for `ru-*.js` and `<link rel="preload" as="style" crossorigin>` for `ru-*.css` on `/ru/products/*`
 * so the browser fetches them in the same initial request burst as `index-*.js`, rather than
 * waiting for `index-*.js` to download and execute `loadRussian()`.
 *
 * Delaying `index-*.js` creates an unmistakable causal barrier: with the preload hints, `ru-*.js`
 * and `ru-*.css` are requested BEFORE `index-*.js` finishes arriving (and each is fetched once,
 * proving the browser reused the preloads); without the hints (negative control), `ru-*.js` cannot
 * start until AFTER `index-*.js` finishes.
 */
test.describe('Russian asset preloads start concurrently with index-*.js', () => {
  test.use({ serviceWorkers: 'block' })

  const INDEX_DELAY_MS = 300
  const PRELOAD_TAGS =
    `<link rel="modulepreload" crossorigin href="${RUSSIAN_ASSETS.js}" />` +
    `<link rel="preload" as="style" crossorigin href="${RUSSIAN_ASSETS.css}" />`

  test('with Worker preload hints, ru-*.js and ru-*.css start before index-*.js finishes and are fetched once', async ({
    page,
  }) => {
    let indexFulfilledAt = 0
    const ruJsTimes: number[] = []
    const ruCssTimes: number[] = []

    await page.route(`**${RU}`, async (route) => {
      const res = await route.fetch()
      const html = (await res.text()).replace('</head>', `${PRELOAD_TAGS}</head>`)
      await route.fulfill({ response: res, body: html })
    })
    await page.route('**/assets/index-*.js', async (route) => {
      const res = await route.fetch()
      await new Promise((resolve) => setTimeout(resolve, INDEX_DELAY_MS))
      indexFulfilledAt = Date.now()
      await route.fulfill({ response: res })
    })
    page.on('request', (req) => {
      const url = req.url()
      if (/\/assets\/ru-[^/]+\.js(\?|$)/.test(url)) ruJsTimes.push(Date.now())
      if (/\/assets\/ru-[^/]+\.css(\?|$)/.test(url)) ruCssTimes.push(Date.now())
    })

    await page.goto(RU)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Навигационная цепочка' })).toBeAttached()
    await page.waitForLoadState('networkidle')

    expect(indexFulfilledAt).toBeGreaterThan(0)
    expect(
      ruJsTimes,
      'ru-*.js should be fetched exactly once (reusing modulepreload)',
    ).toHaveLength(1)
    expect(
      ruCssTimes,
      'ru-*.css should be fetched exactly once (reusing style preload)',
    ).toHaveLength(1)
    expect(
      ruJsTimes[0],
      'ru-*.js did not start downloading concurrently while index-*.js was in flight',
    ).toBeLessThan(indexFulfilledAt)
    expect(
      ruCssTimes[0],
      'ru-*.css did not start downloading concurrently while index-*.js was in flight',
    ).toBeLessThan(indexFulfilledAt)
  })

  test('NEGATIVE CONTROL: without the preload hints, ru-*.js waits until after index-*.js finishes', async ({
    page,
  }) => {
    let indexFulfilledAt = 0
    const ruJsTimes: number[] = []

    await page.route('**/assets/index-*.js', async (route) => {
      const res = await route.fetch()
      await new Promise((resolve) => setTimeout(resolve, INDEX_DELAY_MS))
      indexFulfilledAt = Date.now()
      await route.fulfill({ response: res })
    })
    page.on('request', (req) => {
      if (/\/assets\/ru-[^/]+\.js(\?|$)/.test(req.url())) ruJsTimes.push(Date.now())
    })

    await page.goto(RU)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Навигационная цепочка' })).toBeAttached()

    expect(indexFulfilledAt).toBeGreaterThan(0)
    expect(ruJsTimes).toHaveLength(1)
    expect(
      ruJsTimes[0],
      'without preload hints, ru-*.js should not start until after index-*.js finishes',
    ).toBeGreaterThanOrEqual(indexFulfilledAt)
  })
})

test('Russian garment page localizes ConsentBanner landmark and model-viewer alt', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
  })
  await page.goto(RU)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('section.consent')).toHaveAttribute('aria-label', 'Выбор файлов cookie')
  const model = page.locator('model-viewer')
  if ((await model.count()) > 0) {
    const alt = await model.evaluate(
      (el) => (el as HTMLElement & { alt?: string }).alt ?? el.getAttribute('alt') ?? '',
    )
    expect(alt).toMatch(/расцветка/)
  }
})

test('Russian garment page localizes mailto, WhatsApp, and error-state fallback links', async ({
  page,
}) => {
  await page.goto(RU)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const mailtoHref = await page.locator('a[href^="mailto:"]').first().getAttribute('href')
  expect(decodeURIComponent(mailtoHref ?? '')).toContain('Запрос по изделию:')
  expect(decodeURIComponent(mailtoHref ?? '')).toContain('Здравствуйте, команда RUN APPAREL!')
  expect(decodeURIComponent(mailtoHref ?? '')).toContain('расцветка')

  const waHref = await page.locator('a[href*="wa.me"]').first().getAttribute('href')
  expect(decodeURIComponent(waHref ?? '')).toContain('Здравствуйте, команда RUN APPAREL!')
  expect(decodeURIComponent(waHref ?? '')).toContain('расцветка')

  // Error state on a retired/unknown Russian garment route.
  await page.goto('/ru/products/no-such-garment/wine')
  await expect(page.locator('main.unavailable')).toBeVisible()
  const errMailto = await page
    .locator('main.unavailable a[href^="mailto:"]')
    .first()
    .getAttribute('href')
  const errWa = await page.locator('main.unavailable a[href*="wa.me"]').first().getAttribute('href')
  expect(decodeURIComponent(errMailto ?? '')).toContain('QR-ссылка недоступна')
  expect(decodeURIComponent(errWa ?? '')).toContain('QR-ссылка недоступна')
})
