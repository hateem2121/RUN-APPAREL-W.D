import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ClientQuotes } from './components/site/ClientQuotes'
import { FamilyLanding } from './components/site/FamilyLanding'
import { CASE_STUDIES_HUB_RU } from './lib/caseStudies.ru'
import { type ClientQuote, clientQuotes, toCaseStudy } from './lib/caseStudyPublic'
import { FAMILY_PAGES } from './lib/familyPages'
import { FAMILY_PAGES_RU } from './lib/familyPages.ru'
import { localHref } from './lib/i18n/localHref'
import { t } from './lib/i18n/ui'
import { IN_ENGLISH_RU } from './lib/journal.ru'
import { EMPTY_FOOTER, type PublicSiteSettings } from './lib/projectPublic'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * The clients' words from the case studies on the home page and the seven buyer pages (owner's
 * choice, 10 Dec 2026), each linking to its case study, anonymous only, in English. The Russian twins
 * show the same English quotes, marked as English (owner's decision, 10 Dec 2026), as the Russian
 * case-study hub marks its English cards: «на английском», `lang="en"`, the link `hrefLang="en"`.
 *
 * The quotes are the two the owner approved and published (`scripts/case-studies/*.json`, read
 * by the page's own `toCaseStudy` as `caseStudyFiles.test.ts` does), so the block is tested with
 * the words production shows, and with none, which is what a database wobble gives.
 *
 * What would have to break for these to fail: a buyer page or the home page that stops passing
 * the quotes or drawing the block, a block that draws an empty box with none, a quote that loses
 * its link or its signature, a client's name on the page, or a Russian page that drops the quotes,
 * shows them without saying they are English, or sends the link to a Russian address that has no
 * page.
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

  it('says nothing about language on an English page', () => {
    expect(html).not.toContain('lang=')
    expect(html).not.toContain(IN_ENGLISH_RU)
  })

  it('leaves out an empty signature rather than drawing an empty caption', () => {
    const unsigned = [{ ...(QUOTES[0] as ClientQuote), attribution: '' }]
    expect(renderToStaticMarkup(createElement(ClientQuotes, { quotes: unsigned }))).not.toContain(
      '<figcaption',
    )
  })
})

/**
 * The Russian twins (owner's decision, 10 Dec 2026): the same English quotes under the Russian hub's
 * name, each marked as English the way the Russian case-study hub marks its English cards
 * (`CaseStudyPage.tsx`: «на английском», the title `lang="en"` and `hrefLang="en"`).
 */
describe('the quote block on a Russian page', () => {
  const html = renderToStaticMarkup(createElement(ClientQuotes, { quotes: QUOTES, locale: 'ru' }))

  it('is labelled with the Russian hub’s own name, never the English one', () => {
    expect(CASE_STUDIES_HUB_RU.title).toBe('Кейсы')
    expect(html).toContain(`<p class="subhead">${CASE_STUDIES_HUB_RU.title}</p>`)
    expect(html).not.toContain('Case studies')
  })

  it('draws every quote whole in English, says so in Russian, and links the English case study', () => {
    expect(IN_ENGLISH_RU).toBe('на английском')
    for (const quote of QUOTES) {
      const words = quote.text.replace(/'/g, '&#x27;')
      expect(html).toContain(
        `<blockquote lang="en"><p class="client-quotes__words">${words}</p></blockquote>`,
      )
      expect(html).toContain(
        `<figcaption><span lang="en">${quote.attribution}</span> · ${IN_ENGLISH_RU}</figcaption>`,
      )
      expect(html).toContain(
        `<a class="client-quotes__link" hrefLang="en" lang="en" href="${quote.path}">${quote.title} <span aria-hidden="true">→</span></a>`,
      )
      // On a Russian page `IntentLink` turns a path into its /ru twin; a case study has none, so the
      // link must stay on the English page (a /ru/case-studies/<slug> address would be a 404).
      expect(localHref(quote.path, '/ru/custom-teamwear-manufacturer')).toBe(quote.path)
    }
    expect(html.match(/<figure class="case-quote">/g)).toHaveLength(QUOTES.length)
    expect(html.match(new RegExp(IN_ENGLISH_RU, 'g'))).toHaveLength(QUOTES.length)
  })

  it('still says the words are English when a quote has no signature', () => {
    const unsigned = [{ ...(QUOTES[0] as ClientQuote), attribution: '' }]
    expect(
      renderToStaticMarkup(createElement(ClientQuotes, { quotes: unsigned, locale: 'ru' })),
    ).toContain(`<figcaption>${IN_ENGLISH_RU}</figcaption>`)
  })

  it('draws nothing at all with no quote: no label, no empty box', () => {
    expect(renderToStaticMarkup(createElement(ClientQuotes, { quotes: [], locale: 'ru' }))).toBe('')
  })
})

describe('the commercial buyer pages', () => {
  it('there are twelve, as the owner listed them', () => {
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

  it('the Russian twins are the same seven', () => {
    expect(FAMILY_PAGES_RU.map((page) => page.path).sort()).toEqual(
      FAMILY_PAGES.map((page) => page.path).sort(),
    )
  })

  for (const page of FAMILY_PAGES_RU) {
    describe(`${page.path} in Russian`, () => {
      const html = drawPage(page, QUOTES, 'ru')

      it('shows every quote once, marked as English, in the same place as the English page', () => {
        const quotes = block(html)
        for (const quote of QUOTES) {
          expect(quotes).toContain(`hrefLang="en" lang="en" href="${quote.path}"`)
          expect(quotes).toContain(`<span lang="en">${quote.attribution}</span> · ${IN_ENGLISH_RU}`)
        }
        expect(quotes.match(/<blockquote lang="en">/g)).toHaveLength(QUOTES.length)
        expect(html.match(/class="client-quotes"/g)).toHaveLength(1)
        expect(html).toContain(`<p class="subhead">${CASE_STUDIES_HUB_RU.title}</p>`)
        const at = html.indexOf('class="client-quotes"')
        const orderEnds = html.indexOf('class="see-also__list"')
        const questions = html.indexOf(t('ru', 'Questions buyers ask'))
        expect(orderEnds).toBeGreaterThan(0)
        expect(questions).toBeGreaterThan(0)
        expect(at).toBeGreaterThan(orderEnds)
        expect(at).toBeLessThan(questions)
      })

      it('shows no block without quotes (none published, or the database busy)', () => {
        expect(drawPage(page, [], 'ru')).not.toContain('client-quotes')
        expect(
          renderToStaticMarkup(
            createElement(FamilyLanding, { page, products: [], settings, locale: 'ru' }),
          ),
        ).not.toContain('client-quotes')
      })
    })
  }
})

/**
 * The pages' own files: each buyer page, English and Russian, and the home page in both languages
 * read the quotes through the same reader (`getClientQuotes`: the same memory, failure report and
 * kept-copy spoiling) and hand them on.
 */
describe('the pages read the quotes', () => {
  const APP = join(CMS, 'src', 'app')
  const source = (...parts: string[]) => readFileSync(join(...parts), 'utf8')

  const shellReadsAndPassesQuotes = (shellSource: string) =>
    /getClientQuotes\(\),?\s*\]\)/.test(shellSource) && shellSource.includes('quotes={quotes}')

  const routeInvokesFamilyShell = (routeSource: string, locale: 'en' | 'ru') => {
    if (!routeSource.includes('<FamilyPageRoute')) return false
    return locale === 'ru'
      ? routeSource.includes('locale="ru"')
      : !routeSource.includes('locale="ru"')
  }

  it('the shared family page shell reads quotes and passes them on', () => {
    const shell = source(CMS, 'src', 'components', 'site', 'FamilyPageRoute.tsx')
    expect(shellReadsAndPassesQuotes(shell)).toBe(true)
    // NEGATIVE CONTROLS: dropping getClientQuotes() or quotes={quotes} from the shell fails.
    expect(shellReadsAndPassesQuotes(shell.replace('getClientQuotes(),', ''))).toBe(false)
    expect(shellReadsAndPassesQuotes(shell.replace('quotes={quotes}', ''))).toBe(false)
  })

  for (const page of FAMILY_PAGES) {
    it(`${page.path} and its Russian twin invoke FamilyPageRoute with the right locale`, () => {
      const en = source(APP, '(frontend)', page.path.slice(1), 'page.tsx')
      expect(routeInvokesFamilyShell(en, 'en')).toBe(true)
      const ru = source(APP, '(ru)', 'ru', page.path.slice(1), 'page.tsx')
      expect(routeInvokesFamilyShell(ru, 'ru')).toBe(true)
      // NEGATIVE CONTROLS: missing shell or missing locale="ru" fails.
      expect(routeInvokesFamilyShell(en.replace('<FamilyPageRoute', '<FamilyLanding'), 'en')).toBe(
        false,
      )
      expect(routeInvokesFamilyShell(ru.replace('locale="ru"', ''), 'ru')).toBe(false)
    })
  }

  it('the home page reads them in both languages and draws them between №04 and №05', () => {
    const home = source(CMS, 'src', 'components', 'site', 'HomePage.tsx')
    expect(home).toMatch(/getProductCards\(locale\),\s*getClientQuotes\(\),?\s*\]\)/)
    expect(home).not.toContain('ru ? [] : getClientQuotes()')
    expect(source(APP, '(ru)', 'ru', 'page.tsx')).toContain('<HomePageView locale="ru" />')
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
