import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { FamilyLanding } from './components/site/FamilyLanding'
import { FAMILIES } from './lib/families'
import { FAMILY_PAGES, makesHref } from './lib/familyPages'
import { FAMILY_PAGES_RU } from './lib/familyPages.ru'
import { EMPTY_FOOTER, type ProductCard, type PublicSiteSettings } from './lib/projectPublic'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * The "What we make" lines open what they name (2026-10-29). PostHog, 26 and 27 Oct: one buyer on a
 * phone tapped "Sherpa fleece jackets." on the outerwear page three times over two visits; the words
 * were plain text, and the first visit reached the Pro-Pile Sherpa Jacket only by way of /products.
 * A line naming one garment now opens that garment; a line naming several jumps to the cards below.
 *
 * What would have to break for these to fail: a line goes back to plain text, a line links to a
 * garment the page does not list (unpublished, or moved family) instead of falling back, a link
 * opens a colour other than the garment's first one, or the list draws a jump to a `#garments`
 * section the page did not draw.
 */

const card = (slug: string, category: string, defaultColourSlug = 'first'): ProductCard => ({
  slug,
  productName: slug.toUpperCase(),
  productCode: slug.toUpperCase(),
  category,
  garmentType: '',
  shortDescription: '',
  posterUrl: null,
  posterAlt: '',
  defaultColourSlug,
  colourNames: [],
  colours: [],
  model: null,
  updatedAt: null,
})

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

const pageAt = (path: string) => {
  const page = FAMILY_PAGES.find((entry) => entry.path === path)
  if (!page) throw new Error(`no family page at ${path}`)
  return page
}
const OUTERWEAR = pageAt('/custom-outerwear-manufacturer')
const familyName = (slug: string) => FAMILIES.find((entry) => entry.slug === slug)?.name ?? ''

/** The "What we make" section of a rendered buyer page. */
const makesSection = (products: ProductCard[]) => {
  const html = renderToStaticMarkup(
    createElement(FamilyLanding, { page: OUTERWEAR, products, settings }),
  )
  return (
    html.match(/<section[^>]*>(?:(?!<\/section>)[\s\S])*What we make[\s\S]*?<\/section>/)?.[0] ?? ''
  )
}

describe('a line naming one garment opens that garment', () => {
  it('"Sherpa fleece jackets." opens the Pro-Pile Sherpa Jacket in its first colour', () => {
    const outerwear = familyName('outerwear')
    const html = makesSection([card('r-alj', outerwear), card('r-pps', outerwear, 'maroon')])
    expect(html).toMatch(
      /<a class="makes-link" href="https:\/\/wear-run\.com\/products\/r-pps\/maroon"><h3[^>]*>Fleece<\/h3><p>Sherpa fleece jackets\.<\/p><\/a>/,
    )
  })

  it('falls back to the cards below when the page does not list that garment', () => {
    const html = makesSection([card('r-alj', familyName('outerwear'))])
    expect(html).not.toContain('/products/r-pps/')
    expect(html).toMatch(/<a class="makes-link" href="#garments"><h3[^>]*>Fleece<\/h3>/)
  })
})

describe('a line naming several garments jumps to the cards below', () => {
  it('"Softshell" jumps to #garments', () => {
    const html = makesSection([card('r-alj', familyName('outerwear'))])
    expect(html).toMatch(/<a class="makes-link" href="#garments"><h3[^>]*>Softshell<\/h3>/)
  })

  it('draws no link at all when the page draws no garments, and uses distinct static classes', () => {
    const html = makesSection([])
    expect(html).toContain('Sherpa fleece jackets.')
    expect(html).not.toContain('makes-link')
    expect(html).not.toContain('#garments')
    expect(html).toContain('class="makes-static"')
    expect(html).toContain('class="makes-static__heading prose__heading"')
    expect(html).not.toContain('class="product-card__name prose__heading"')
  })

  it('renders plain non-linked rows with .makes-static beside .makes-link rows on mixed pages', () => {
    const kitPage = pageAt('/custom-football-kit-manufacturer')
    const jersey: ProductCard = {
      ...card('r-cvn', familyName('teamwear-uniforms')),
      garmentType: 'Soccer jersey',
    }
    const html = renderToStaticMarkup(
      createElement(FamilyLanding, { page: kitPage, products: [jersey], settings }),
    )
    const section =
      html.match(/<section[^>]*>(?:(?!<\/section>)[\s\S])*What we make[\s\S]*?<\/section>/)?.[0] ??
      ''
    expect(section).toMatch(
      /<a class="makes-link" href="#garments"><h3 class="product-card__name prose__heading">Match shirts<\/h3>/,
    )
    expect(section).toMatch(
      /<div class="makes-static"><h3 class="makes-static__heading prose__heading">Shorts<\/h3>/,
    )
  })
})

describe('every named garment belongs to its page’s family', () => {
  // A slug here is a promise the line names that garment; it must at least be a product code's
  // shape, and each line names one garment at most.
  for (const page of FAMILY_PAGES) {
    for (const entry of page.makes) {
      if (!entry.garment) continue
      it(`${page.path} "${entry.group}" names a garment slug`, () => {
        expect(entry.garment).toMatch(/^r-[a-z0-9-]+$/)
      })
    }
  }

  it('makesHref ignores a garment of another family', () => {
    const entry = { group: 'Fleece', garments: 'Sherpa fleece jackets.', garment: 'r-pps' }
    expect(
      makesHref(entry, [card('r-cch', familyName('casual-wear'))], 'https://wear-run.com/products'),
    ).toBe('#garments')
  })
})

/*
 * The accessory pages (2026-11-01). With the ball the only card, a jump from "Bags and backpacks"
 * would land on a ball, and "Your logo" names a choice, so those lines stay words.
 */
describe('a line with nothing on the page to open stays words', () => {
  const ball = card('kaizen', 'Sports Accessories')
  const lines = (path: string) =>
    pageAt(path).makes.map((entry) => [entry.group, makesHref(entry, [ball], '/products')])

  it('the accessories page links only its soccer ball line, to the ball page', () => {
    expect(lines('/custom-sports-accessories-manufacturer')).toEqual([
      ['Soccer balls', '/custom-soccer-ball-manufacturer'],
      ['Bags and backpacks', null],
      ['Caps and headwear', null],
      ['Socks and gloves', null],
    ])
  })

  // Its four choices stay words; since 2026-12-06 (owner's plan) a fifth line opens the football
  // kit page, a page of its own, never a card here.
  it('the ball page links none of its choices, and its football kit line to that page', () => {
    expect(lines('/custom-soccer-ball-manufacturer')).toEqual([
      ['Your logo', null],
      ['Colors', null],
      ['Full artwork', null],
      ['Materials and size', null],
      ['Football kits', '/custom-football-kit-manufacturer'],
    ])
  })

  /*
   * The football kit page (2026-12-06): its shirts and training lines jump to the cards, shorts,
   * socks and goalkeeper kit have no 3D reference yet and stay words, and its ball line opens the
   * ball page. The teamwear page's Soccer line opens the football page (owner, answer 5).
   */
  it('the football kit page jumps only where its cards are, and opens the ball page', () => {
    const jersey = card('r-cvn', 'Teamwear & Uniforms')
    expect(
      pageAt('/custom-football-kit-manufacturer').makes.map((entry) => [
        entry.group,
        makesHref(entry, [jersey], '/products'),
      ]),
    ).toEqual([
      ['Match shirts', '#garments'],
      ['Training', '#garments'],
      ['Shorts', null],
      ['Socks', null],
      ['Goalkeeper kit', null],
      ['Match balls', '/custom-soccer-ball-manufacturer'],
    ])
    const soccer = pageAt('/custom-teamwear-manufacturer').makes.find(
      (entry) => entry.group === 'Soccer',
    )
    expect(soccer && makesHref(soccer, [jersey], '/products')).toBe(
      '/custom-football-kit-manufacturer',
    )
  })

  // NEGATIVE CONTROL: without `plain`, the same line would jump to the ball's card.
  it('sees a line that loses its plain mark', () => {
    expect(makesHref({ group: 'Bags', garments: 'Bags.' }, [ball], '/products')).toBe('#garments')
  })
})

/*
 * On a Russian buyer page a line that opens another site page opens its Russian twin (the language
 * audit of 2026-11-15: /ru/custom-sports-accessories-manufacturer linked the ENGLISH ball page,
 * because the line is a plain <a>, not IntentLink). A garment page has no twin and stays as it is.
 */
describe('a line on a Russian page opens the Russian page', () => {
  it('the accessories page’s football line opens /ru/custom-soccer-ball-manufacturer', () => {
    const page = FAMILY_PAGES_RU.find(
      (entry) => entry.path === '/custom-sports-accessories-manufacturer',
    )
    if (!page) throw new Error('no Russian accessories page')
    const html = renderToStaticMarkup(
      createElement(FamilyLanding, { page, products: [], settings, locale: 'ru' }),
    )
    expect(html).toContain('href="/ru/custom-soccer-ball-manufacturer"')
    expect(html).not.toMatch(/class="makes-link" href="\/custom-soccer-ball-manufacturer"/)
  })

  it('the teamwear page’s football line opens /ru/custom-football-kit-manufacturer', () => {
    const page = FAMILY_PAGES_RU.find((entry) => entry.path === '/custom-teamwear-manufacturer')
    if (!page) throw new Error('no Russian teamwear page')
    const html = renderToStaticMarkup(
      createElement(FamilyLanding, { page, products: [], settings, locale: 'ru' }),
    )
    expect(html).toContain('class="makes-link" href="/ru/custom-football-kit-manufacturer"')
    expect(html).not.toMatch(/class="makes-link" href="\/custom-football-kit-manufacturer"/)
  })

  it('renders matching FAQ topic links alongside /faq on EN and RU buyer pages', () => {
    const enPage = pageAt('/custom-activewear-manufacturer')
    const enHtml = renderToStaticMarkup(
      createElement(FamilyLanding, { page: enPage, products: [], settings }),
    )
    expect(enHtml).toContain('href="/faq"')
    expect(enHtml).toContain('More questions by topic')
    expect(enHtml).toContain('href="/faq/orders-and-samples"')
    expect(enHtml).toContain('href="/faq/quality-and-certifications"')
    expect(enHtml).toContain('href="/faq/fabrics-and-printing"')
    expect(enHtml).toContain('href="/faq/working-with-us"')

    const ruPage = FAMILY_PAGES_RU.find((entry) => entry.path === '/custom-activewear-manufacturer')
    if (!ruPage) throw new Error('no Russian activewear page')
    const ruHtml = renderToStaticMarkup(
      createElement(FamilyLanding, { page: ruPage, products: [], settings, locale: 'ru' }),
    )
    expect(ruHtml).toContain('Вопросы по темам')
    expect(ruHtml).toContain('заказы и образцы')
    expect(ruHtml).toContain('качество и сертификаты')
  })
})
