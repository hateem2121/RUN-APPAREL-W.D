import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FAQ_TOPICS } from '../../lib/faqs'
import { guideAt } from '../../lib/guides'
import { localHref } from '../../lib/i18n/localHref'
import { familyInquiryHref, subjectHref } from '../../lib/inquiryForm'
import type { CaseStudyView } from '../../lib/caseStudyPublic'
import type { ProductCard } from '../../lib/projectPublic'
import { SiteClosing } from './ArticleParts'
import { CaseStudyIndex, CaseStudyPage, caseStudyInquiryHref } from './CaseStudyPage'
import { CompanyClosing } from './CompanyPage'
import { FaqHubPage, FaqTopicPage, faqInquiryHref } from './FaqPages'
import { GlossaryPage } from './GlossaryPage'
import { GuidePage, guideClosingContext } from './GuidePage'

/**
 * "Tell us what you're making." is written ONCE, in `SiteClosing` (ArticleParts.tsx). The company
 * pages, the FAQ pages, the glossary and the guides each typed their own copy until 2026-10-24,
 * so a reword needed five edits and one missed would have left a page saying the old words.
 *
 * The drawn half (nothing about these pages looks different) is held by the browser suites; the
 * markup was compared byte for byte before and after the change for every guide, FAQ page, the
 * glossary and the company closing.
 */

/** The heading as a reader gets it: a right quote and a no-break space. */
const HEADING = 'Tell us what you’re making.'

const SITE_DIR = import.meta.dirname

const countOf = (html: string, needle: string) => html.split(needle).length - 1

const closing = (props?: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(SiteClosing, props as never))

describe('SiteClosing draws the heading, the lede and one primary button', () => {
  it('has the heading once, then the lede, then the one button to the enquiry form', () => {
    const html = closing()
    expect(countOf(html, HEADING)).toBe(1)
    expect(html.indexOf(HEADING)).toBeLessThan(html.indexOf('Send the styles'))
    expect(html.indexOf('Send the styles')).toBeLessThan(html.indexOf('btn btn--primary'))
    expect(countOf(html, 'btn--primary')).toBe(1)
    expect(html).toContain('href="/contact#inquiry"')
  })

  it('renders provided inquiryHref and categoryLink for EN and RU while keeping one primary button', () => {
    const enHtml = closing({
      inquiryHref: '/contact#inquiry-family-sports-accessories',
      categoryLink: { href: '/custom-soccer-ball-manufacturer', label: 'Custom soccer balls' },
      requestSample: true,
    })
    expect(countOf(enHtml, 'btn--primary')).toBe(1)
    expect(enHtml).toContain(
      'class="btn btn--primary" href="/contact#inquiry-family-sports-accessories"',
    )
    expect(enHtml).toContain(
      'class="btn btn--ghost" href="/custom-soccer-ball-manufacturer">Custom soccer balls</a>',
    )

    const ruHtml = closing({
      locale: 'ru',
      inquiryHref: '/contact#inquiry-family-sports-accessories',
      categoryLink: { href: '/custom-soccer-ball-manufacturer', label: 'Футбольные мячи на заказ' },
      requestSample: true,
    })
    expect(countOf(ruHtml, 'btn--primary')).toBe(1)
    expect(ruHtml).toContain(
      'class="btn btn--primary" href="/contact#inquiry-family-sports-accessories"',
    )
    expect(ruHtml).toContain(
      'class="btn btn--ghost" href="/custom-soccer-ball-manufacturer">Футбольные мячи на заказ</a>',
    )
    expect(
      localHref(
        '/contact#inquiry-family-sports-accessories',
        '/ru/guides/how-soccer-balls-are-made',
      ),
    ).toBe('/ru/contact#inquiry-family-sports-accessories')
    expect(
      localHref('/custom-soccer-ball-manufacturer', '/ru/guides/how-soccer-balls-are-made'),
    ).toBe('/ru/custom-soccer-ball-manufacturer')
  })

  it('falls back to /contact#inquiry for RU when inquiryHref is omitted', () => {
    const ruHtml = closing({ locale: 'ru' })
    expect(ruHtml).toContain('class="btn btn--primary" href="/contact#inquiry"')
  })

  it('draws its children inside the column of words, after the button', () => {
    const html = closing({ children: createElement('nav', { id: 'extra' }, 'More') })
    const words = /<div class="section-head__words">([\s\S]*)<\/div><\/div>$/.exec(html)?.[1]
    expect(words, 'the children are not inside .section-head__words').toBeDefined()
    expect(words?.indexOf('btn btn--primary')).toBeGreaterThan(-1)
    expect(words?.indexOf('<nav id="extra">')).toBeGreaterThan(words?.indexOf('</a>') ?? Infinity)
    expect(html.endsWith('<nav id="extra">More</nav></div></div>')).toBe(true)
  })

  // NEGATIVE CONTROL, both ways: children before the button, or none drawn, are caught by the
  // same check the real markup passes.
  it('sees children drawn before the button, or left out', () => {
    const real = closing({ children: createElement('nav', { id: 'extra' }, 'More') })
    const extraAfterButton = (html: string) =>
      html.indexOf('<nav id="extra">') > html.indexOf('btn btn--primary')
    expect(extraAfterButton(real)).toBe(true)
    const planted = real
      .replace('<nav id="extra">More</nav>', '')
      .replace('<div class="site-actions">', '<nav id="extra">More</nav><div class="site-actions">')
    expect(planted, 'the planted move did not land').not.toBe(real)
    expect(extraAfterButton(planted)).toBe(false)
    expect(extraAfterButton(closing())).toBe(false)
  })
})

describe('a company page’s closing repeats nothing the footer lists (owner, 31 Dec 2026)', () => {
  const page = (links: { href: string; name: string }[]) =>
    renderToStaticMarkup(createElement(CompanyClosing, { links }))

  it('keeps a link the footer lacks and drops one it repeats', () => {
    const html = page([
      { href: '/community', name: 'Community' },
      { href: '/policies/equal-opportunity', name: 'Equal opportunity' },
      { href: '/', name: 'Who we are' },
    ])
    expect(html).toContain('href="/policies/equal-opportunity"')
    expect(html).toContain('href="/"')
    expect(html).not.toContain('href="/community"')
  })

  it('draws no empty group when the footer lists them all', () => {
    expect(page([{ href: '/journal', name: 'Journal' }])).not.toContain('More about us')
  })
})

describe('every page that ends on the closing block draws its heading', () => {
  const pages: [string, () => string, number, string, number?][] = [
    [
      'a company page (CompanyClosing)',
      () =>
        renderToStaticMarkup(
          createElement(CompanyClosing, {
            links: [{ href: '/policies/equal-opportunity', name: 'Equal opportunity' }],
          } as never),
        ),
      1,
      '/contact#inquiry',
    ],
    [
      'an FAQ topic page',
      () => renderToStaticMarkup(createElement(FaqTopicPage, { topic: FAQ_TOPICS[0] as never })),
      1,
      faqInquiryHref(FAQ_TOPICS[0]?.path),
    ],
    ['the FAQ hub', () => renderToStaticMarkup(createElement(FaqHubPage)), 1, faqInquiryHref()],
    [
      'the glossary',
      () => renderToStaticMarkup(createElement(GlossaryPage)),
      1,
      '/contact#inquiry',
    ],
    [
      'a guide (hero CTA + bottom closing)',
      () =>
        renderToStaticMarkup(
          createElement(GuidePage, { guide: guideAt('/guides/minimum-order-and-samples') }),
        ),
      1,
      guideClosingContext('/guides/minimum-order-and-samples').inquiryHref,
      2,
    ],
  ]

  for (const [
    name,
    render,
    expectedCount,
    expectedHref,
    expectedPrimaryCount = expectedCount,
  ] of pages) {
    it(`${name}: the heading and contextual WhatsApp button appear ${expectedCount} time(s) in SiteClosing`, () => {
      const html = render()
      expect(countOf(html, HEADING)).toBe(expectedCount)
      expect(countOf(html, `href="${expectedHref}"`)).toBeGreaterThanOrEqual(expectedPrimaryCount)
      expect(countOf(html, `class="btn btn--primary" href="${expectedHref}"`)).toBe(
        expectedPrimaryCount,
      )
      expect(countOf(html, 'href="https://wa.me/923361777313?text=')).toBe(expectedCount)
      expect(html).toContain(
        '<div class="section-head"><h2 class="display display--section fit-heading">',
      )
    })
  }

  it('passes allowlisted subject hashes for every FAQ topic and Russian rewrite preserves them', () => {
    for (const topic of FAQ_TOPICS) {
      const expected = faqInquiryHref(topic.path)
      expect(expected).toMatch(/^\/contact#inquiry-subject-[a-z-]+$/)
      const html = renderToStaticMarkup(createElement(FaqTopicPage, { topic }))
      expect(html).toContain(`class="btn btn--primary" href="${expected}"`)
      expect(localHref(expected, `/ru${topic.path}`)).toBe(`/ru${expected}`)
    }
  })

  it('passes allowlisted family or subject hashes on CaseStudyIndex and CaseStudyPage', () => {
    const emptyHub = renderToStaticMarkup(createElement(CaseStudyIndex, { studies: [] }))
    expect(emptyHub).toContain(`class="btn btn--primary" href="${subjectHref('Request a quote')}"`)

    const study: CaseStudyView = {
      slug: 'dutch-club',
      path: '/case-studies/dutch-club',
      title: 'Dutch club team kits',
      description: 'Match shirts and training kit.',
      publishedAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      facts: [{ label: 'What was made', value: 'Team kits' }],
      story: [{ label: 'The challenge', paragraphs: ['Tight match schedule.'] }],
      clientName: null,
      quote: null,
      images: [],
      share: null,
      garments: [{ name: 'Jersey', href: '/products/r-cvn/navy', slug: 'r-cvn' }],
    }
    const populatedHub = renderToStaticMarkup(createElement(CaseStudyIndex, { studies: [study] }))
    expect(populatedHub).toContain(
      `class="btn btn--primary" href="${subjectHref('Request a quote')}"`,
    )

    const teamwearCard: ProductCard = {
      slug: 'r-cvn',
      productName: 'Jersey',
      productCode: 'R-CVN',
      category: 'Teamwear & Uniforms',
      garmentType: 'Jersey',
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug: 'navy',
      colourNames: [],
      colours: [],
      model: null,
      updatedAt: null,
    }
    expect(caseStudyInquiryHref(study, [teamwearCard])).toBe(familyInquiryHref('teamwear-uniforms'))
    expect(caseStudyInquiryHref(study, [])).toBe(subjectHref('Request a quote'))

    const detailHtml = renderToStaticMarkup(
      createElement(CaseStudyPage, { study, cards: [teamwearCard] }),
    )
    expect(detailHtml).toContain(
      `class="btn btn--primary" href="${familyInquiryHref('teamwear-uniforms')}"`,
    )
  })

  it('marks the guide’s one WhatsApp link as the closing’s', () => {
    const guide = pages[4]?.[1]() ?? ''
    expect(guide).toContain('data-contact-place="closing"')
    expect(guide).not.toContain('data-contact-place="mid-guide"')
  })

  it('keeps the links where each page had them: under the button, or under the whole block', () => {
    const company = pages[0]?.[1]() ?? ''
    expect(company).toMatch(
      /<div class="site-actions">[\s\S]*<\/div><nav class="see-also company-closing__more" aria-label="More about us">/,
    )
    const faq = pages[1]?.[1]() ?? ''
    expect(faq).toMatch(
      /<\/div><\/div><\/div><nav class="see-also faq-more" aria-labelledby="more-to-read">/,
    )
    // The FAQ's and the guides' links come after the whole block, not inside its column of words.
    const guide = pages[4]?.[1]() ?? ''
    expect(guide).toMatch(
      /<\/div><\/div><\/div><nav class="see-also" aria-labelledby="more-to-read">/,
    )
    expect(guide.indexOf(HEADING)).toBeLessThan(guide.indexOf('aria-labelledby="more-to-read"'))
  })
})

describe('no page types the closing words itself (the fault this change removes)', () => {
  // The words live in SiteClosing alone. `FactsBento.tsx`'s own ask ("Tell us what you’re
  // making." with a clock and a call button) is a different block and uses a plain apostrophe in
  // a constant, not this markup; `FamilyLanding.tsx`'s lede is a different sentence.
  const WORDS = 're&nbsp;making'
  const LEDE = 'Send the styles, quantities and specs you have — a sketch is enough to start'

  const sources = Object.fromEntries(
    readdirSync(SITE_DIR)
      .filter((file) => file.endsWith('.tsx'))
      .map((file) => [file, readFileSync(join(SITE_DIR, file), 'utf8').replace(/\s+/g, ' ')]),
  )

  /** The files that write the words themselves. */
  const holdersIn = (files: Record<string, string>) =>
    Object.entries(files)
      .filter(([, source]) => source.includes(WORDS) || source.includes(LEDE))
      .map(([file]) => file)

  it('finds the heading and the lede in ArticleParts.tsx and nowhere else', () => {
    expect(Object.keys(sources).length, 'no components were read').toBeGreaterThan(20)
    expect(holdersIn(sources)).toEqual(['ArticleParts.tsx'])
  })

  // NEGATIVE CONTROL, both ways: the real tree is clean, then a page given its own copy of the
  // heading, and one given its own copy of the lede, are each named.
  it('sees a page with a hand-typed copy', () => {
    const glossary = sources['GlossaryPage.tsx'] ?? ''
    const withHeading = {
      ...sources,
      'GlossaryPage.tsx': `${glossary} <h2>Tell us what you&rsquo;re&nbsp;making.</h2>`,
    }
    expect(holdersIn(withHeading)).toEqual(['ArticleParts.tsx', 'GlossaryPage.tsx'])
    const withLede = {
      ...sources,
      'FaqPages.tsx': `${sources['FaqPages.tsx'] ?? ''} <p>${LEDE}. We reply within 24 hours.</p>`,
    }
    expect(holdersIn(withLede)).toEqual(['ArticleParts.tsx', 'FaqPages.tsx'])
  })
})
