import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { FAMILY_PAGES, familyOf } from '../../lib/familyPages'
import { FAMILY_PAGES_RU } from '../../lib/familyPages.ru'
import { GUIDES, guideAt } from '../../lib/guides'
import { localHref } from '../../lib/i18n/localHref'
import { guideAtRu } from '../../lib/i18n/ruNames'
import { SUBJECT_IDS, SUBJECTS, familyInquiryHref, subjectHref } from '../../lib/inquiryForm'
import { EMPTY_FOOTER, type PublicSiteSettings } from '../../lib/projectPublic'
import { AboutPage } from './AboutPage'
import { ContactPageView } from './ContactPage'
import { FamilyLanding } from './FamilyLanding'
import { GuidePage, guideClosingContext, MID_GUIDE_MIN_SECTIONS } from './GuidePage'
import { ProductsPageView } from './ProductsPage'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

// The contact page reads the database for its settings and garments; here, the shipped defaults.
vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => [],
  getClientQuotes: async () => [],
}))

/**
 * "Request a sample" (owner, 10 Dec 2026): the seven buyer pages and the samples guide, in English
 * and Russian, link to the contact form with "Samples" already chosen. The link's `#` is the id of
 * the form's "Samples" radio (`SUBJECT_IDS`), so the browser lands on that answer and the form
 * helper chooses it (`InquiryFormEnhancer`, `linkedSubjectId`, tested in `inquiryForm.test.ts`).
 *
 * What would have to break for these to fail: a page losing its link, the link losing its `#`, or
 * the form's radio losing (or changing) the id the link names, which would leave the link landing
 * nowhere and choosing nothing. The scroll and the choice in a real browser are the browser suites'.
 */

const SAMPLE_HREF = '/contact#inquiry-subject-samples'
const WORDS = { en: 'Request a sample', ru: 'Запросить образец' } as const

const countOf = (html: string, needle: string) => html.split(needle).length - 1
/** The `<a>` that carries the samples link, as drawn. */
const sampleLinks = (html: string) =>
  [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].filter(
    (match) => match[1] === SAMPLE_HREF,
  )

const contactForm = async (locale: 'en' | 'ru') =>
  renderToStaticMarkup(
    (await ContactPageView({ searchParams: Promise.resolve({}), locale })) as ReactElement,
  )

/** The id on the radio whose value is `subject`, or null. */
const radioIdFor = (html: string, subject: string) => {
  const escaped = subject.replace(/&/g, '&amp;')
  for (const match of html.matchAll(/<input [^>]*>/g)) {
    const tag = match[0]
    if (tag.includes('type="radio"') && tag.includes(`value="${escaped}"`)) {
      return /\bid="([^"]*)"/.exec(tag)?.[1] ?? null
    }
  }
  return null
}

describe('the contact form can be opened on an answer by its id', () => {
  for (const locale of ['en', 'ru'] as const) {
    it(`${locale}: every subject's radio carries its own id, and "Samples" the samples link's`, async () => {
      const html = await contactForm(locale)
      for (const subject of SUBJECTS) {
        expect(radioIdFor(html, subject), subject).toBe(SUBJECT_IDS[subject])
      }
      expect(`/contact#${radioIdFor(html, 'Samples')}`).toBe(SAMPLE_HREF)
      expect(countOf(html, 'id="inquiry-subject-samples"')).toBe(1)
    })
  }

  // NEGATIVE CONTROL: a form whose radio lost its id is seen, so the check above can fail.
  it('sees a "Samples" radio with no id', async () => {
    const html = await contactForm('en')
    const planted = html.replace(' id="inquiry-subject-samples"', '')
    expect(planted, 'the planted fault did not land').not.toBe(html)
    expect(radioIdFor(planted, 'Samples')).toBeNull()
  })
})

describe('the commercial buyer pages offer "Request a sample" in their closing block', () => {
  it('are the twelve commercial buyer pages', () => {
    expect(FAMILY_PAGES.map((page) => page.path).sort()).toEqual([
      '/custom-activewear-manufacturer',
      '/custom-american-football-uniform-manufacturer',
      '/custom-football-kit-manufacturer',
      '/custom-hoodie-and-tracksuit-manufacturer',
      '/custom-leggings-and-sports-bra-manufacturer',
      '/custom-outerwear-manufacturer',
      '/custom-soccer-ball-manufacturer',
      '/custom-sports-accessories-manufacturer',
      '/custom-sublimation-sportswear-manufacturer',
      '/custom-teamwear-manufacturer',
      '/low-moq-sportswear-manufacturer',
      '/private-label-casual-wear-manufacturer',
    ])
    expect(FAMILY_PAGES_RU.map((page) => page.path).sort()).toEqual(
      FAMILY_PAGES.map((page) => page.path).sort(),
    )
  })

  const cases = [
    ...FAMILY_PAGES.map((page) => ({ page, locale: 'en' as const })),
    ...FAMILY_PAGES_RU.map((page) => ({ page, locale: 'ru' as const })),
  ]
  for (const { page, locale } of cases) {
    it(`${locale} ${page.path}: once, beside the primary button, not in the hero`, () => {
      const html = renderToStaticMarkup(
        createElement(FamilyLanding, { page, products: [], settings, locale }),
      )
      const links = sampleLinks(html)
      expect(links.map((link) => link[2])).toEqual([WORDS[locale]])
      expect(links[0]?.[0]).toContain('class="btn btn--ghost"')
      // In the closing block's row of buttons, after the family-context link to the form, before the email.
      const familyHref = familyInquiryHref(familyOf(page).slug)
      const closing = html.slice(html.lastIndexOf('<div class="site-actions">'))
      const at = closing.indexOf(SAMPLE_HREF)
      expect(closing).toContain(`href="${familyHref}"`)
      expect(at).toBeGreaterThan(closing.indexOf(`href="${familyHref}"`))
      expect(at).toBeLessThan(closing.indexOf('href="mailto:'))
      const hero = /<section class="site-hero">[\s\S]*?<\/section>/.exec(html)?.[0] ?? ''
      expect(hero).not.toContain(SAMPLE_HREF)
      expect(hero).toContain(`href="${familyHref}"`)
      expect(hero).toContain('href="https://wa.me/923361777313?text=')
      expect(hero).toContain('class="btn btn--ghost"')
    })
  }
})

describe('ProductsPage and AboutPage offer in-page inquiry CTAs in EN and RU', () => {
  for (const locale of ['en', 'ru'] as const) {
    const startWords = locale === 'ru' ? 'Обсудить проект' : 'Start a conversation'

    it(`${locale} /products: hero has Start a conversation + WhatsApp, closing has SiteClosing with Request a sample`, async () => {
      const html = renderToStaticMarkup(
        (await ProductsPageView({ searchParams: Promise.resolve({}), locale })) as ReactElement,
      )
      const hero = /<section class="site-hero[^"]*">[\s\S]*?<\/section>/.exec(html)?.[0] ?? ''
      expect(hero).toContain('href="/contact#inquiry"')
      expect(hero).toContain(startWords)
      expect(hero).toContain('href="https://wa.me/923361777313?text=')
      expect(hero).toContain('WhatsApp')
      const closing = html.slice(html.lastIndexOf('<div class="site-actions">'))
      expect(closing).toContain('href="/contact#inquiry"')
      expect(closing).toContain(`href="${SAMPLE_HREF}"`)
      expect(closing).toContain('href="https://wa.me/923361777313?text=')
      expect(closing).toContain(WORDS[locale])
    })

    // The way into the factory stands beside the first button since version A (owner, 2026-12-24).
    it(`${locale} /about: hero and closing both offer Start a conversation`, async () => {
      const html = renderToStaticMarkup((await AboutPage({ locale })) as ReactElement)
      const hero = /<section class="site-hero[^"]*">[\s\S]*?<\/section>/.exec(html)?.[0] ?? ''
      expect(hero).toContain('href="/contact#inquiry"')
      expect(hero).toContain(startWords)
      expect(hero).toContain('href="/inside-the-factory"')
      const closing = html.slice(html.lastIndexOf('<div class="site-actions">'))
      expect(closing).toContain('href="/contact#inquiry"')
      expect(closing).toContain(startWords)
    })
  }

  it('marks the buyer page closing Email and WhatsApp links with data-contact-place="closing"', () => {
    const [firstPage] = FAMILY_PAGES
    expect(firstPage).toBeDefined()
    if (!firstPage) return
    const html = renderToStaticMarkup(
      createElement(FamilyLanding, { page: firstPage, products: [], settings, locale: 'en' }),
    )
    const closing = html.slice(html.lastIndexOf('<div class="site-actions">'))
    const contactLinks = [...closing.matchAll(/<a [^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes('href="mailto:') || tag.includes('href="https://wa.me/'))
    expect(contactLinks).toHaveLength(2)
    for (const tag of contactLinks) {
      expect(tag).toContain('data-contact-place="closing"')
    }
  })
})

describe('every buyer guide offers "Request a sample" in its closing block (and mid-guide CTA on 4+ section guides)', () => {
  const drawn = (path: string, locale: 'en' | 'ru') =>
    renderToStaticMarkup(
      createElement(GuidePage, {
        guide: locale === 'ru' ? guideAtRu(path) : guideAt(path),
        locale,
      }),
    )

  for (const guide of GUIDES) {
    for (const locale of ['en', 'ru'] as const) {
      it(`${locale} ${guide.path}: after the primary button in SiteClosing (and mid-guide CTA when 4+ sections)`, () => {
        const html = drawn(guide.path, locale)
        const expectedSampleCount = guide.sections.length >= MID_GUIDE_MIN_SECTIONS ? 2 : 1
        const expectedPrimaryCount = expectedSampleCount + 1
        const { inquiryHref } = guideClosingContext(guide.path, locale)
        expect(sampleLinks(html).map((link) => link[2])).toEqual(
          Array(expectedSampleCount).fill(WORDS[locale]),
        )
        const closing = html.slice(html.lastIndexOf('<div class="site-actions">'))
        expect(closing.indexOf(SAMPLE_HREF)).toBeGreaterThan(
          closing.indexOf(`href="${inquiryHref}"`),
        )
        expect(countOf(html, `class="btn btn--primary" href="${inquiryHref}"`)).toBe(
          expectedPrimaryCount,
        )
      })
    }
  }
})

describe('on a Russian page the link goes to the Russian form', () => {
  it('keeps the `#` when the address becomes /ru/contact', () => {
    expect(subjectHref('Samples')).toBe(SAMPLE_HREF)
    expect(localHref(SAMPLE_HREF, '/ru/custom-teamwear-manufacturer')).toBe(
      '/ru/contact#inquiry-subject-samples',
    )
    expect(localHref(SAMPLE_HREF, '/ru/guides/minimum-order-and-samples')).toBe(
      '/ru/contact#inquiry-subject-samples',
    )
  })
})
