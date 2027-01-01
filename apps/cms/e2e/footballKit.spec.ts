import { FAMILY_PAGES } from '../src/lib/familyPages'
import { FAMILY_PAGES_RU } from '../src/lib/familyPages.ru'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The football kit page (owner's plan, approved 2026-12-06), loaded in a real browser at the phone
 * and desktop sizes the other buyer-page specs use (390 x 844 and 1440 x 900, `familyHero.spec.ts`).
 *
 * The page also joins every check that walks `FAMILY_PAGE_SOURCES` (fonts, contrast, layout, links,
 * the script guard); this file holds what is the football page's own. CI's database holds no
 * Teamwear garment, so the cards are not drawn here: `src/footballKitPage.test.ts` draws the page
 * with the 19 live teamwear garments instead.
 *
 * What would have to break for these to fail: the page missing or blank, its search title, minimum
 * or canonical wrong, a line with no 3D reference drawn as a link, the ball, guide or case study
 * link gone, the page wider than a phone, the teamwear or ball page no longer leading to it, or the
 * Russian twin drawn in English or linking an English page.
 */

const PATH = '/custom-football-kit-manufacturer'
const PAGE = FAMILY_PAGES.find((page) => page.path === PATH)
const PAGE_RU = FAMILY_PAGES_RU.find((page) => page.path === PATH)

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
] as const

/** A "What we make" line: its link, or null when it is words. */
async function makesLine(page: Page, group: string): Promise<string | null> {
  const heading = page.locator('.makes h4', { hasText: new RegExp(`^${group}$`) })
  await expect(heading, `no "${group}" line`).toHaveCount(1)
  return heading.evaluate((element) => element.closest('a')?.getAttribute('href') ?? null)
}

test('the words come from the approved list', () => {
  expect(PAGE?.title).toBe('Custom Football Kit Manufacturer Pakistan')
  expect(PAGE_RU?.title).toBe('Пошив футбольной формы оптом в Пакистане')
})

test.describe('the football kit page, as a search engine receives it', () => {
  test('the raw HTML carries its title, its kit minimum, its canonical and one h1', async ({
    request,
  }) => {
    const response = await request.get(PATH)
    expect(response.status()).toBe(200)
    const html = await response.text()
    expect(html).toContain('<title>Custom Football Kit Manufacturer Pakistan | RUN APPAREL</title>')
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1)
    expect(html).toMatch(/<link rel="canonical" href="[^"]*\/custom-football-kit-manufacturer"/)
    const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ''
    expect(description).toContain('from 20 kits')
    expect(description).not.toContain('pieces per style')
    expect(description.length).toBeLessThanOrEqual(160)
  })

  test('the question data is the questions on the page, word for word', async ({ page }) => {
    await page.goto(PATH)
    const blocks = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((tags) => tags.map((tag) => JSON.parse(tag.textContent ?? '{}')))
    const faq = blocks.find((block) => block['@type'] === 'FAQPage')
    expect(faq?.mainEntity.length).toBe(PAGE?.questions.length)
    const visible = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ')
    for (const entry of faq.mainEntity) {
      expect(visible, `not shown: "${entry.name}"`).toContain(entry.name)
      expect(visible, `not shown: the answer to "${entry.name}"`).toContain(
        entry.acceptedAnswer.text,
      )
    }
  })
})

for (const size of SIZES) {
  test.describe(`at ${size.width}px (${size.name})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await page.goto(PATH)
      await scriptsHaveRun(page)
    })

    test('opens on the label, the headline and the one way in', async ({ page }) => {
      await expect(page.locator('.site-hero .label')).toHaveText('[ Football Kit ]')
      await expect(page.locator('h1')).toHaveText('Custom football kits, made in Pakistan.')
      await expect(page.locator('.site-hero .btn--primary')).toHaveText('Start a conversation')
      await expect(page.locator('.site-hero .btn--primary')).toHaveAttribute(
        'href',
        '/contact#inquiry-family-teamwear-uniforms',
      )
      await expect(page.locator('.site-hero .site-lede')).toContainText('soccer kits')
      // The minimum left the label (D75) because the first sentence and the table both say it.
      await expect(page.locator('.site-hero .guide-table')).toContainText('20 kits')
    })

    /*
     * ⚠️ NOT HERE: that Shorts, Socks and Goalkeeper kit stay words. With no teamwear card in CI's
     * database a line that lost its `plain` mark has nothing to jump to and is drawn as words anyway,
     * so a check here passed with the defect planted (2026-12-06, rebuilt with CI=1). It is held by
     * `src/familyMakesLinks.test.ts`, which draws the lines beside a jersey card and failed on it.
     */
    test('opens the ball page, and says the socks come from partner makers', async ({ page }) => {
      expect(await makesLine(page, 'Match balls')).toBe('/custom-soccer-ball-manufacturer')
      await expect(page.locator('.makes')).toContainText('partner makers')
    })

    test('lists the team kits guide and the Dutch club case study, each with its reason', async ({
      page,
    }) => {
      const guide = page.locator('.see-also__list a[href="/guides/how-to-order-team-kits"]')
      await expect(guide).toHaveCount(1)
      const study = page.locator(
        '.see-also__list a[href="/case-studies/dutch-sports-club-team-kits-and-windbreakers"]',
      )
      await expect(study).toHaveText('Team kits and windbreakers for a Dutch sports club')
      await expect(study.locator('xpath=following-sibling::p')).toContainText('Netherlands')
      // The ball guide is the ball page's, not this one's.
      await expect(page.locator('a[href="/guides/how-soccer-balls-are-made"]')).toHaveCount(0)
    })

    test('is no wider than the screen', async ({ page }) => {
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)
    })
  })
}

test.describe('the pages that lead to it', () => {
  test('the teamwear page’s Soccer line opens it', async ({ page }) => {
    await page.goto('/custom-teamwear-manufacturer')
    await scriptsHaveRun(page)
    expect(await makesLine(page, 'Soccer')).toBe(PATH)
    // The range's words are the first fold (D75).
    await page.getByText('What we make for teams').click()
    await page.locator('.makes a.makes-link', { hasText: 'Soccer' }).click()
    await expect(page).toHaveURL(new RegExp(`${PATH}$`))
    await expect(page.locator('h1')).toContainText('Custom football kits')
  })

  test('the teamwear page says "American football" where it means the American game', async ({
    page,
  }) => {
    await page.goto('/custom-teamwear-manufacturer')
    const words = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ')
    expect(words).toContain('What should an American football program send first?')
    expect(words).not.toContain('What are the soccer jerseys made from?')
  })

  test('the soccer ball page’s Football kits line opens it', async ({ page }) => {
    await page.goto('/custom-soccer-ball-manufacturer')
    expect(await makesLine(page, 'Football kits')).toBe(PATH)
  })

  test('the team kits guide links it', async ({ page }) => {
    await page.goto('/guides/how-to-order-team-kits')
    await expect(page.locator(`main a[href="${PATH}"]`).first()).toBeVisible()
  })
})

test.describe('the Russian twin', () => {
  test('answers in Russian on its own address and links Russian pages', async ({ page }) => {
    const response = await page.goto(`/ru${PATH}`)
    expect(response?.status()).toBe(200)
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
    await expect(page.locator('h1')).toHaveText('Футбольная форма на заказ, пошив в Пакистане.')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`/ru${PATH}$`),
    )
    expect(await makesLine(page, 'Мячи')).toBe('/ru/custom-soccer-ball-manufacturer')
    // The case study has no Russian twin: the one English link, said to be in English.
    const study = page.locator(
      'a[href="/case-studies/dutch-sports-club-team-kits-and-windbreakers"]',
    )
    await expect(study).toHaveCount(1)
    await expect(page.locator('.see-also__list li', { has: study })).toContainText(
      'Кейс на английском',
    )
  })
})
