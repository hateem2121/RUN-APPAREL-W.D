import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stripUntilStable } from '../../../../../../scripts/strip-until-stable.mjs'
import { describe, expect, it } from 'vitest'
import { FAMILY_PAGES } from '../../../lib/familyPages'
import { GUIDES, GUIDES_INDEX } from '../../../lib/guides'
import { GUIDES_INDEX_RU } from '../../../lib/i18n/ruNames'
import { SITE_ORIGIN, metaTitleOf } from '../../../lib/seo'
import { TEMPLATE_CATALOG, TEMPLATE_IDS } from '../../../lib/templateCatalog'
import RussianGuidesPage from '../../(ru)/ru/guides/page'
import GuidesPage from './page'

/**
 * VA-47 (visual audit 2026-10-02): the guides index listed every guide twice, as a card with its
 * own "Read this guide" button and again as a chip in the list at the foot of the same page. Each
 * guide is now ONE link: on its card's heading, named by the guide's title, with nothing
 * interactive inside it. This reads the page a visitor is given, as HTML.
 *
 * The drawn half (the click anywhere on a card, the lift on a mouse) is `e2e/pages.spec.ts`.
 */

interface Anchor {
  href: string
  /** The accessible name of a plain text link: its text, tags removed. */
  name: string
  /** Anything interactive inside it, which a link must not hold. */
  nested: boolean
}

/** Markup text as a reader gets it: React escapes "&" in a title ("Minimum Order &amp; Samples"). */
const decoded = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')

const anchorsIn = (html: string): Anchor[] =>
  [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((match) => ({
    href: /href="([^"]*)"/.exec(match[1] ?? '')?.[1] ?? '',
    name: decoded(stripUntilStable(match[2] ?? '', /<[^>]*>/g, '').trim()),
    nested: /<(a|button|input|select|textarea)\b/.test(match[2] ?? ''),
  }))

const cardsIn = (html: string): string[] =>
  [...html.matchAll(/<li class="panel guide-card">([\s\S]*?)<\/li>/g)].map(
    (match) => match[1] ?? '',
  )

/** Everything wrong with an index page's links, as sentences. */
function problemsWith(html: string): string[] {
  const problems: string[] = []
  const anchors = anchorsIn(html)
  for (const guide of GUIDES) {
    const toIt = anchors.filter((anchor) => anchor.href === guide.path)
    if (toIt.length !== 1) {
      problems.push(`${guide.path} is linked ${toIt.length} times, not once`)
    } else if (toIt[0]?.name !== guide.title) {
      problems.push(`${guide.path} is named "${toIt[0]?.name}", not its title`)
    }
  }
  for (const anchor of anchors) {
    if (anchor.nested) problems.push(`the link to ${anchor.href} holds something interactive`)
  }
  const cards = cardsIn(html)
  if (cards.length !== GUIDES.length) {
    problems.push(`${cards.length} cards for ${GUIDES.length} guides`)
  }
  for (const [index, card] of cards.entries()) {
    const links = anchorsIn(card).length
    if (links !== 1) problems.push(`card ${index + 1} holds ${links} links, not one`)
    if (/<button\b|class="[^"]*\bbtn\b/.test(card)) {
      problems.push(`card ${index + 1} still carries a button`)
    }
  }
  return problems
}

describe('the guides index lists each guide once (VA-47)', () => {
  const html = renderToStaticMarkup(createElement(GuidesPage))

  it('shows each guide as one card with one link, named by its title, and nothing nested', () => {
    expect(GUIDES.length, 'no guides, so nothing was measured').toBeGreaterThan(1)
    expect(problemsWith(html)).toEqual([])
  })

  it('keeps all seven buyer pages linked at the foot, which the cards do not repeat', () => {
    const wanted = FAMILY_PAGES.map((page) => page.path)
    expect(wanted.length, 'no buyer pages to look for').toBeGreaterThan(0)
    const hrefs = anchorsIn(html).map((anchor) => anchor.href)
    for (const path of wanted) expect(hrefs, `${path} is no longer linked`).toContain(path)
  })

  /*
   * Polish X22 (audit of 3 October 2026): "followed by 4 family buttons with no heading". The foot
   * is now a navigation named by its own heading, "What we make" (the home page's №02 and the
   * footer's group for the same four pages), holding all seven buyer pages (expanded 2026-12-12 to
   * include the two product-line pages) and no guide, and no chips.
   */
  it('names the foot "What we make", with all seven buyer pages, no guide and no chip', () => {
    const nav = /<nav\b[^>]*aria-labelledby="([^"]+)"[^>]*>([\s\S]*?)<\/nav>/.exec(html)
    expect(nav, 'the foot is no navigation').not.toBeNull()
    const [, labelledBy, inside = ''] = nav ?? []
    const heading = new RegExp(`<h2\\b[^>]*id="${labelledBy}"[^>]*>([^<]*)</h2>`).exec(inside)
    expect(heading?.[1], 'the navigation is not named by a heading of its own').toBe('What we make')
    const hrefs = [...inside.matchAll(/href="([^"]*)"/g)].map((match) => match[1])
    const wanted = FAMILY_PAGES.map((page) => page.path)
    expect(hrefs).toEqual(wanted)
    for (const guide of GUIDES) expect(hrefs).not.toContain(guide.path)
    expect(inside).not.toMatch(/filter-chip/)
  })

  it('hides the cue from assistive technology, so a card is announced by its title alone', () => {
    const cues = [...html.matchAll(/<span class="guide-card__cue"([^>]*)>(.*?)<\/span>/g)]
    expect(cues).toHaveLength(GUIDES.length)
    for (const cue of cues) {
      expect(cue[1]).toContain('aria-hidden="true"')
      // The arrow that slides on hover (polish MO1), as the family cards' "View the range".
      expect(cue[2]).toBe('Read this guide <b>→</b>')
    }
  })

  // NEGATIVE CONTROLS, run both ways: the OLD page (a button per card, then a chip per guide), a
  // link that holds a button, and a card with two links are each caught.
  it('sees the fault: the old page, a nested control, a second link in a card', () => {
    const old = `<section>${GUIDES.map(
      (guide) =>
        `<div><h2>${guide.title}</h2><p>${guide.description}</p><div><a class="btn btn--ghost" href="${guide.path}">Read this guide</a></div></div>`,
    ).join('')}</section><nav>${GUIDES.map(
      (guide) => `<a class="filter-chip" href="${guide.path}">${guide.title}</a>`,
    ).join('')}</nav>`
    const first = GUIDES[0]
    if (!first) throw new Error('no guide to plant a fault in')
    const problems = problemsWith(old)
    expect(problems).toContain(`${first.path} is linked 2 times, not once`)
    expect(problems).toContain(`0 cards for ${GUIDES.length} guides`)

    const nested = `<ul><li class="panel guide-card"><a href="${first.path}"><button>${first.title}</button></a></li></ul>`
    expect(problemsWith(nested)).toContain(`the link to ${first.path} holds something interactive`)
    const two = `<ul><li class="panel guide-card"><a href="${first.path}">${first.title}</a><a href="/x">x</a></li></ul>`
    expect(problemsWith(two)).toContain('card 1 holds 2 links, not one')
  })
})

const jsonLdBlocksIn = (html: string): Record<string, unknown>[] =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1] ?? '{}') as Record<string, unknown>,
  )

describe('the guides hub emits BreadcrumbList and CollectionPage JSON-LD in both languages', () => {
  it('emits BreadcrumbList (Home › Guides) and CollectionPage (30 guides) on /guides', () => {
    const blocks = jsonLdBlocksIn(renderToStaticMarkup(createElement(GuidesPage)))
    const breadcrumb = blocks.find((block) => block['@type'] === 'BreadcrumbList')
    expect(breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_ORIGIN}/guides` },
      ],
    })
    const collection = blocks.find((block) => block['@type'] === 'CollectionPage')
    expect(collection).toMatchObject({
      '@type': 'CollectionPage',
      '@id': `${SITE_ORIGIN}/guides#page`,
      url: `${SITE_ORIGIN}/guides`,
      name: metaTitleOf(GUIDES_INDEX),
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      mainEntity: { '@type': 'ItemList', numberOfItems: GUIDES.length },
    })
  })

  it('emits Russian BreadcrumbList (Главная › Руководства) and CollectionPage on /ru/guides', () => {
    const blocks = jsonLdBlocksIn(renderToStaticMarkup(createElement(RussianGuidesPage)))
    const breadcrumb = blocks.find((block) => block['@type'] === 'BreadcrumbList')
    expect(breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Главная', item: `${SITE_ORIGIN}/ru` },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Руководства',
          item: `${SITE_ORIGIN}/ru/guides`,
        },
      ],
    })
    const collection = blocks.find((block) => block['@type'] === 'CollectionPage')
    expect(collection).toMatchObject({
      '@type': 'CollectionPage',
      '@id': `${SITE_ORIGIN}/ru/guides#page`,
      url: `${SITE_ORIGIN}/ru/guides`,
      name: metaTitleOf(GUIDES_INDEX_RU),
      inLanguage: 'ru',
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      mainEntity: { '@type': 'ItemList', numberOfItems: GUIDES.length },
    })
  })

  // NEGATIVE CONTROL: stripping JSON-LD scripts from the rendered HTML is caught.
  it('negative control: detects when BreadcrumbList or CollectionPage is omitted', () => {
    const html = renderToStaticMarkup(createElement(GuidesPage))
    const stripped = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
    expect(jsonLdBlocksIn(html).map((block) => block['@type'])).toEqual([
      'BreadcrumbList',
      'CollectionPage',
    ])
    expect(jsonLdBlocksIn(stripped)).toEqual([])
  })
})

describe('guides index template shelf, card tags, and SiteClosing (EN and RU)', () => {
  const enHtml = renderToStaticMarkup(createElement(GuidesPage))
  const ruHtml = renderToStaticMarkup(createElement(RussianGuidesPage))

  it('renders the 4-item Free templates shelf above the topic groups on /guides and /ru/guides', () => {
    expect(enHtml).toContain('id="free-templates"')
    expect(enHtml).toContain('Free templates')
    expect(enHtml.indexOf('template-shelf')).toBeLessThan(enHtml.indexOf('guide-topics'))

    expect(ruHtml).toContain('id="free-templates"')
    expect(ruHtml).toContain('Бесплатные шаблоны')
    expect(ruHtml.indexOf('template-shelf')).toBeLessThan(ruHtml.indexOf('guide-topics'))

    for (const id of TEMPLATE_IDS) {
      const entry = TEMPLATE_CATALOG[id]
      expect(enHtml).toContain(entry.title)
      expect(enHtml).toContain(`href="${entry.page}#template-download"`)
      expect(ruHtml).toContain(entry.titleRu)
      expect(ruHtml).toContain(`href="${entry.page}#template-download"`)
    }
  })

  it('shows quiet aria-hidden [ Free template ] tags on exactly the four template GuideCards', () => {
    const enTags = [
      ...enHtml.matchAll(/<span class="label guide-card__tag"([^>]*)>([^<]*)<\/span>/g),
    ]
    expect(enTags).toHaveLength(TEMPLATE_IDS.length)
    for (const tag of enTags) {
      expect(tag[1]).toContain('aria-hidden="true"')
      expect(tag[2]).toBe('[ Free template ]')
    }

    const ruTags = [
      ...ruHtml.matchAll(/<span class="label guide-card__tag"([^>]*)>([^<]*)<\/span>/g),
    ]
    expect(ruTags).toHaveLength(TEMPLATE_IDS.length)
    for (const tag of ruTags) {
      expect(tag[1]).toContain('aria-hidden="true"')
      expect(tag[2]).toBe('[ Бесплатный шаблон ]')
    }
  })

  it('renders SiteClosing with Start a conversation and Request a sample before GuideLinks', () => {
    expect(enHtml).toContain(
      'class="btn btn--primary" href="/contact#inquiry">Start a conversation</a>',
    )
    expect(enHtml).toContain(
      'class="btn btn--ghost" href="/contact#inquiry-subject-samples">Request a sample</a>',
    )
    expect(enHtml.indexOf('Start a conversation')).toBeLessThan(enHtml.indexOf('id="what-we-make"'))

    expect(ruHtml).toContain('class="btn btn--primary" href="/contact#inquiry">Обсудить проект</a>')
    expect(ruHtml).toContain(
      'class="btn btn--ghost" href="/contact#inquiry-subject-samples">Запросить образец</a>',
    )
    expect(ruHtml.indexOf('Обсудить проект')).toBeLessThan(ruHtml.indexOf('id="what-we-make"'))
  })
})
