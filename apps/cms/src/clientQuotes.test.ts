import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ClientQuotes } from './components/site/ClientQuotes'
import { FamilyLanding } from './components/site/FamilyLanding'
import { type ClientQuote, clientQuotes, toCaseStudy } from './lib/caseStudyPublic'
import { FAMILY_PAGES } from './lib/familyPages'
import { FAMILY_PAGES_RU } from './lib/familyPages.ru'
import { EMPTY_FOOTER, type PublicSiteSettings } from './lib/projectPublic'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * The clients' words from the case studies on the home page and the seven buyer pages (owner's
 * choice, 10 Dec 2026), each linking to its case study, anonymous only, English only.
 *
 * The quotes are the two the owner approved and published (`scripts/case-studies/*.json`, read
 * by the page's own `toCaseStudy` as `caseStudyFiles.test.ts` does), so the block is tested with
 * the words production shows, and with none, which is what a database wobble gives.
 *
 * What would have to break for these to fail: a buyer page or the home page that stops passing
 * the quotes or drawing the block, a block that draws an empty box with none, a quote that loses
 * its link or its signature, a client's name on the page, or a Russian page that shows English
 * quotes the owner has not decided on.
 */

const CMS = join(import.meta.dirname, '..')
const DIR = join(CMS, '..', '..', 'scripts', 'case-studies')

/** The approved case studies as the database serves them once published. */
const STUDIES = readdirSync(DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(DIR, name), 'utf8')).study)
  .map((study) =>
    toCaseStudy({
      ...study,
      _status: 'published',
      firstPublishedAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
    }),
  )
  .filter((study) => study !== null)

const QUOTES: ClientQuote[] = clientQuotes(STUDIES)

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

const drawPage = (
  page: (typeof FAMILY_PAGES)[number],
  quotes: readonly ClientQuote[],
  locale: 'en' | 'ru' = 'en',
) =>
  renderToStaticMarkup(
    createElement(FamilyLanding, { page, products: [], settings, quotes, locale }),
  )

/** The quote block of a drawn page, from its list to the end of its section; '' when none. */
const block = (html: string) => {
  const at = html.indexOf('class="client-quotes"')
  return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at))
}

describe('the approved quotes', () => {
  it('both published case studies give one anonymous quote each, with a signature', () => {
    expect(QUOTES.map((quote) => quote.attribution).sort()).toEqual([
      'Independent sportswear brand, USA',
      'Sports club, Netherlands',
    ])
    expect(QUOTES.map((quote) => quote.path).sort()).toEqual([
      '/case-studies/dutch-sports-club-team-kits-and-windbreakers',
      '/case-studies/us-activewear-brand-hoodies-and-t-shirts',
    ])
  })
})

describe('the quote block', () => {
  const html = renderToStaticMarkup(createElement(ClientQuotes, { quotes: QUOTES }))

  it('draws every quote whole, with its signature and a link to its case study named by its title', () => {
    for (const quote of QUOTES) {
      const words = quote.text.replace(/'/g, '&#x27;')
      expect(html).toContain(
        `<blockquote><p class="client-quotes__words">${words}</p></blockquote>`,
      )
      expect(html).toContain(`<figcaption>${quote.attribution}</figcaption>`)
      expect(html).toContain(
        `<a class="client-quotes__link" href="${quote.path}">${quote.title} <span aria-hidden="true">→</span></a>`,
      )
    }
    expect(html.match(/<figure class="case-quote">/g)).toHaveLength(QUOTES.length)
    expect(html).toContain('<p class="subhead">Case studies</p>')
  })

  it('draws nothing at all with no quote: no heading, no empty box', () => {
    expect(renderToStaticMarkup(createElement(ClientQuotes, { quotes: [] }))).toBe('')
  })

  it('draws nothing on a Russian page: the quotes are English and Russian is the owner’s call', () => {
    expect(
      renderToStaticMarkup(createElement(ClientQuotes, { quotes: QUOTES, locale: 'ru' })),
    ).toBe('')
  })

  it('leaves out an empty signature rather than drawing an empty caption', () => {
    const unsigned = [{ ...(QUOTES[0] as ClientQuote), attribution: '' }]
    expect(renderToStaticMarkup(createElement(ClientQuotes, { quotes: unsigned }))).not.toContain(
      '<figcaption',
    )
  })
})

describe('the seven buyer pages', () => {
  it('there are seven, as the owner listed them', () => {
    expect(FAMILY_PAGES.map((page) => page.path).sort()).toEqual([
      '/custom-activewear-manufacturer',
      '/custom-football-kit-manufacturer',
      '/custom-outerwear-manufacturer',
      '/custom-soccer-ball-manufacturer',
      '/custom-sports-accessories-manufacturer',
      '/custom-teamwear-manufacturer',
      '/private-label-casual-wear-manufacturer',
    ])
  })

  for (const page of FAMILY_PAGES) {
    describe(page.path, () => {
      const html = drawPage(page, QUOTES)

      it('shows every quote once, after how an order works and before the questions', () => {
        const quotes = block(html)
        for (const quote of QUOTES) expect(quotes).toContain(`href="${quote.path}"`)
        expect(html.match(/class="client-quotes"/g)).toHaveLength(1)
        // The order block ends on its list of guides (`orderList`), on paper or under the photo.
        const at = html.indexOf('class="client-quotes"')
        const orderEnds = html.indexOf('class="see-also__list"')
        const questions = html.indexOf('Questions buyers ask')
        expect(orderEnds).toBeGreaterThan(0)
        expect(questions).toBeGreaterThan(0)
        expect(at).toBeGreaterThan(orderEnds)
        expect(at).toBeLessThan(questions)
      })

      it('shows no block without quotes (none published, or the database busy)', () => {
        expect(drawPage(page, [])).not.toContain('client-quotes')
        expect(
          renderToStaticMarkup(createElement(FamilyLanding, { page, products: [], settings })),
        ).not.toContain('client-quotes')
      })
    })
  }

  it('the Russian twins show none, even when handed the quotes', () => {
    for (const page of FAMILY_PAGES_RU) {
      const html = drawPage(page, QUOTES, 'ru')
      expect(html, page.path).not.toContain('client-quotes')
      for (const quote of QUOTES) expect(html).not.toContain(quote.attribution)
    }
  })
})

/**
 * The pages' own files: each English buyer page and the home page read the quotes and hand them
 * on; the Russian twins read none (no database read for a block they do not draw).
 */
describe('the pages read the quotes', () => {
  const APP = join(CMS, 'src', 'app')
  const source = (...parts: string[]) => readFileSync(join(...parts), 'utf8')

  for (const page of FAMILY_PAGES) {
    it(`${page.path} reads them and passes them on; its Russian twin does not`, () => {
      const en = source(APP, '(frontend)', page.path.slice(1), 'page.tsx')
      expect(en).toMatch(/getClientQuotes\(\),?\s*\]\)/)
      expect(en).toContain('quotes={quotes}')
      const ru = source(APP, '(ru)', 'ru', page.path.slice(1), 'page.tsx')
      expect(ru).not.toContain('getClientQuotes')
      expect(ru).toContain('locale="ru"')
    })
  }

  it('the home page reads them in English only and draws them between №04 and №05', () => {
    const home = source(CMS, 'src', 'components', 'site', 'HomePage.tsx')
    expect(home).toContain('ru ? [] : getClientQuotes()')
    const at = home.indexOf('<ClientQuotes quotes={quotes} locale={locale} />')
    expect(at).toBeGreaterThan(home.indexOf('<OrderTimeline locale={locale} />'))
    expect(at).toBeLessThan(home.indexOf('№05 · The works'))
  })
})

describe('the link is a real touch target', () => {
  it('its row is at least 44px tall (`--target-min`)', () => {
    const css = readFileSync(join(CMS, 'src', 'app', '(frontend)', 'site.css'), 'utf8')
    const rule = css.match(/\n\.client-quotes__link \{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toContain('min-height: var(--target-min)')
    expect(rule).toMatch(/display: inline-flex/)
  })
})
