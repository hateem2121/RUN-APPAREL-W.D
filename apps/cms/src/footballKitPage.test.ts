import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { LIVE_TEAMWEAR } from '../e2e/fixtures/teamwear'
import { FamilyLanding } from './components/site/FamilyLanding'
import { FAMILY_PAGES } from './lib/familyPages'
import { FAMILY_PAGES_RU } from './lib/familyPages.ru'
import { EMPTY_FOOTER, type ProductCard, type PublicSiteSettings } from './lib/projectPublic'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * The football kit page drawn with the real catalogue (owner's plan, approved 2026-12-06).
 *
 * CI's database holds no Teamwear garment (`e2e/fixtures/teamwear.ts`), so the browser suite sees
 * this page without cards. Here it is drawn with the 19 live teamwear garments in the CMS's order,
 * a cycling bib first, which is what production gives it.
 *
 * What would have to break for these to fail: the page listing a tennis or American football
 * garment, the sport buttons splitting its five tops into "Soccer" and "Training", the hero opening
 * on the family's first garment (the cycling bib) instead of a soccer top, or the case study link
 * sent to a Russian address that does not exist.
 */

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')

/** The 19 live teamwear garments as cards, each with a render named after it. */
const CARDS: ProductCard[] = LIVE_TEAMWEAR.map(([name, garmentType]) => ({
  slug: slugOf(name),
  productName: name,
  productCode: `R-${slugOf(name).slice(0, 3).toUpperCase()}`,
  category: 'Teamwear & Uniforms',
  garmentType,
  shortDescription: '',
  posterUrl: `https://media.wear-run.com/${slugOf(name)}-poster.webp`,
  posterAlt: `${name} poster`,
  defaultColourSlug: 'c',
  colourNames: ['C'],
  colours: [
    {
      slug: 'c',
      name: 'C',
      swatch: null,
      image: {
        url: `https://media.wear-run.com/${slugOf(name)}-render.webp`,
        alt: `${name} render`,
        kind: 'render',
      },
    },
  ],
  model: null,
  updatedAt: null,
}))

const pageAt = (pages: typeof FAMILY_PAGES, path: string) => {
  const found = pages.find((page) => page.path === path)
  if (!found) throw new Error(`no page at ${path}`)
  return found
}

const FOOTBALL = pageAt(FAMILY_PAGES, '/custom-football-kit-manufacturer')
const TEAMWEAR = pageAt(FAMILY_PAGES, '/custom-teamwear-manufacturer')

const draw = (page: (typeof FAMILY_PAGES)[number], locale: 'en' | 'ru' = 'en') =>
  renderToStaticMarkup(createElement(FamilyLanding, { page, products: CARDS, settings, locale }))

/** The names of the garments the page's card grid lists, in order. */
const gridNames = (html: string) => {
  const grid = html.match(
    /<section class="[^"]*family-garments" id="garments"[\s\S]*?<\/section>/,
  )?.[0]
  return LIVE_TEAMWEAR.map(([name]) => name).filter((name) => grid?.includes(name))
}

const heroImg = (html: string) =>
  (html.match(/<section class="site-hero">[\s\S]*?<\/section>/)?.[0] ?? '').match(
    /<img [^>]*>/,
  )?.[0] ?? ''

describe('the football kit page, drawn with the live teamwear catalogue', () => {
  const html = draw(FOOTBALL)

  it('lists the five soccer tops and nothing else', () => {
    expect(gridNames(html).sort()).toEqual([
      'CHEVRON V-NECK SOCCER JERSEY',
      'CLASSIC SOCCER SHIRT',
      'FLEX FITTED TRAINING VEST',
      'SHORT RAGLAN SLEEVE',
      'VELOCITY PERFORMANCE JERSEY',
    ])
    // NEGATIVE CONTROL: the teamwear page, given the same cards, lists all 19.
    expect(gridNames(draw(TEAMWEAR))).toHaveLength(19)
  })

  it('draws no sport buttons: the line is one sport', () => {
    expect(html).not.toContain('sport-filter')
    // NEGATIVE CONTROL: the teamwear page with the same cards does draw them.
    expect(draw(TEAMWEAR)).toContain('sport-filter')
  })

  it('opens on its own first garment, not the family’s cycling bib', () => {
    const first = CARDS.find((card) => /\b(?:soccer|scrimmage)\b/i.test(card.garmentType ?? ''))
    expect(first?.productName).toBe('SHORT RAGLAN SLEEVE')
    expect(heroImg(html)).toContain('short-raglan-sleeve-render.webp')
    // NEGATIVE CONTROL: the family's first garment is the bib, which the teamwear page opens on.
    expect(CARDS[0]?.productName).toBe('X-MILO PRO BIB')
    expect(heroImg(draw(TEAMWEAR))).toContain('x-milo-pro-bib-render.webp')
  })

  it('links the case study, the team kits guide and the ball page', () => {
    expect(html).toContain('href="/case-studies/dutch-sports-club-team-kits-and-windbreakers"')
    expect(html).toContain('Team kits and windbreakers for a Dutch sports club')
    expect(html).toContain('href="/guides/how-to-order-team-kits"')
    expect(html).toContain('class="makes-link" href="/custom-soccer-ball-manufacturer"')
  })

  it('the Russian page links the same English case study, which has no Russian twin', () => {
    const ru = draw(pageAt(FAMILY_PAGES_RU, '/custom-football-kit-manufacturer'), 'ru')
    expect(ru).toContain('href="/case-studies/dutch-sports-club-team-kits-and-windbreakers"')
    expect(ru).not.toContain('href="/ru/case-studies/dutch-sports-club')
    expect(ru).toContain('class="makes-link" href="/ru/custom-soccer-ball-manufacturer"')
  })
})
