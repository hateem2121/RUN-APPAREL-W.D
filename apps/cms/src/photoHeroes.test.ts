import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CompanyPhotoHero } from './components/site/CompanyParts'
import { FactoryPage } from './components/site/FactoryPage'
import {
  CAREERS_HERO_PHOTO,
  CAREERS_PAGE,
  COMMUNITY_HERO_PHOTO,
  COMMUNITY_PAGE,
  PRESS_PAGE,
} from './lib/companyPages'
import { HERO_PHOTO } from './lib/factoryPhotos'
import { PRESS_HERO_PHOTO } from './lib/press'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * The look-and-feel audit of 28 November 2026: /inside-the-factory opened on a 590 x 737 card that
 * covered 31% of its hero. The owner: "the image must always be in the full background like at
 * homepage". On the same day he chose that /careers, /press and /community follow (they wore the
 * same card). Each now opens as home, contact and about do: `.site-hero--photo`, the photo behind
 * the whole hero under the ink wash, the words over it.
 *
 * What would have to break for these to fail: a hero drawn as a card again (`split-hero`), the
 * photo outside the hero's photo layer, a photo that loses its eager / high-priority loading (it is
 * the page's largest paint) or its reserved size, or a hero with no alt text.
 */

const SITE_CSS = readFileSync(join(import.meta.dirname, 'app', '(frontend)', 'site.css'), 'utf8')

const heroOf = (html: string) =>
  html.match(/<section class="site-hero[^"]*">[\s\S]*?<\/section>/)?.[0] ?? ''

function expectPhotoHero(hero: string, alt: string) {
  expect(hero, 'not a photo hero').toMatch(/^<section class="site-hero site-hero--photo/)
  expect(hero, 'still a card').not.toContain('split-hero')
  expect(hero).toContain('<picture class="site-hero__photo">')
  const img = hero.match(/<img [^>]*>/)?.[0] ?? ''
  expect(img).toContain('class="site-hero__img"')
  expect(img).toContain('loading="eager"')
  expect(img).toMatch(/fetchPriority="high"/i)
  expect(img).toMatch(/ width="\d+"/)
  expect(img).toMatch(/ height="\d+"/)
  expect(img).toContain('sizes="100vw"')
  expect(img).toContain(`alt="${alt}"`)
  // The words come after the photo, inside the page's column, with the h1 among them.
  expect(hero.indexOf('<h1')).toBeGreaterThan(hero.indexOf('site-hero__photo'))
}

describe('the photo is the hero’s whole background (audit, 28 Nov 2026)', () => {
  it('/inside-the-factory: the home page’s own crops of the stitching floor', () => {
    const hero = heroOf(renderToStaticMarkup(createElement(FactoryPage)))
    expectPhotoHero(hero, HERO_PHOTO.alt)
    expect(hero).toContain('/factory/hero-wide-1280.webp')
    expect(hero).toContain('/factory/hero-tall-640.avif')
    // The card's own crop is gone with the card.
    expect(hero).not.toContain('factory-hero-card')
  })

  for (const [page, slug] of [
    [CAREERS_PAGE, CAREERS_HERO_PHOTO],
    [PRESS_PAGE, PRESS_HERO_PHOTO],
    [COMMUNITY_PAGE, COMMUNITY_HERO_PHOTO],
  ] as const) {
    it(`${page.path}: its own photo, ${slug}, across the hero`, () => {
      const hero = heroOf(
        renderToStaticMarkup(
          createElement(CompanyPhotoHero, {
            page,
            trail: [{ name: page.title, path: page.path }],
            photoSlug: slug,
          }),
        ),
      )
      expect(hero).toContain(`/factory/${slug}-`)
      // A phone gets the tall cut of the same photo the home page's order cards already use.
      expect(hero).toMatch(
        new RegExp(`media="\\(max-width: 700px\\)" srcSet="/factory/${slug}-phone-`),
      )
      expectPhotoHero(hero, (hero.match(/alt="([^"]*)"/)?.[1] ?? '') || 'missing')
      expect((hero.match(/alt="([^"]*)"/)?.[1] ?? '').length).toBeGreaterThan(10)
    })
  }

  it('the card-hero rules are gone from the stylesheet with the card', () => {
    expect(SITE_CSS).not.toMatch(/\.split-hero/)
  })
})
