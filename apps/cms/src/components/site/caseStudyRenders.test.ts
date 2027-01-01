import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseStudyView } from '../../lib/caseStudyPublic'
import { caseStudyRenders } from '../../lib/caseStudyRenders'
import type { CardColour, ProductCard } from '../../lib/projectPublic'
import { CASE_RENDERS_NOTE, CaseStudyIndex, CaseStudyPage } from './CaseStudyPage'
import { stripUntilStable } from '../../../../../scripts/strip-until-stable.mjs'

/*
 * The case studies show studio renders of their related garments, labelled as renders (owner,
 * 2026-12-10: no photos of the orders exist). A render is read from the garment's catalogue card:
 * the default colour's, else the first colour's that has one, and never a 3D poster.
 */
const colour = (slug: string, kind: 'render' | 'poster' | null): CardColour => ({
  slug,
  name: slug,
  swatch: null,
  image: kind
    ? { url: `https://media.wear-run.com/${slug}-${kind}.webp`, alt: `${kind} ${slug}`, kind }
    : null,
})

const card = (slug: string, colours: CardColour[]): ProductCard =>
  ({
    slug,
    productName: slug.toUpperCase(),
    defaultColourSlug: colours[0]?.slug ?? '',
    colours,
  }) as unknown as ProductCard

const study: CaseStudyView = {
  slug: 'club-kit',
  path: '/case-studies/club-kit',
  title: 'Team kit for a club',
  description: 'Jerseys for a club.',
  publishedAt: '2026-10-08T09:00:00.000Z',
  updatedAt: '2026-10-08T09:00:00.000Z',
  facts: [{ label: 'What was made', value: 'Jerseys' }],
  story: [{ label: 'The challenge', paragraphs: ['A tight date.'] }],
  clientName: null,
  quote: null,
  images: [],
  share: null,
  garments: [
    { name: 'JERSEY', href: '/products/r-vpj/blue', slug: 'r-vpj' },
    { name: 'JACKET', href: '/products/r-atw/turquoise', slug: 'r-atw' },
    { name: 'POSTER ONLY', href: '/products/r-x/red', slug: 'r-x' },
  ],
}

const cards = [
  card('r-vpj', [colour('blue', 'render'), colour('red', 'render')]),
  // The default colour has only a poster: the next colour's render is used.
  card('r-atw', [colour('turquoise', 'poster'), colour('citron', 'render')]),
  card('r-x', [colour('red', 'poster')]),
]

describe('a case study shows its garments as labelled studio renders (owner, 2026-12-10)', () => {
  it('takes the default colour’s render, else the first render, and never a poster', () => {
    expect(caseStudyRenders(study.garments, cards).map((r) => r.url)).toEqual([
      'https://media.wear-run.com/blue-render.webp',
      'https://media.wear-run.com/citron-render.webp',
    ])
  })

  it('draws each render linked to its garment, with the approved note', () => {
    const html = renderToStaticMarkup(createElement(CaseStudyPage, { study, cards }))
    expect(html).toContain('class="case-renders"')
    expect(html.match(/class="case-renders__link"/g)?.length).toBe(2)
    expect(html).toContain('href="/products/r-vpj/blue"')
    expect(html).not.toContain('poster-red')
    const note = /<figcaption class="case-renders__note">(.*?)<\/figcaption>/.exec(html)?.[1] ?? ''
    expect(stripUntilStable(note, /<[^>]+>/g, '').replace(/\u00a0/g, ' ')).toBe(CASE_RENDERS_NOTE)
    // Its first words open the post that says why (24 Dec 2026).
    expect(note).toMatch(
      /<a [^>]*href="\/journal\/why-our-case-studies-show-renders"[^>]*>Studio renders<\/a>/,
    )
    expect(CASE_RENDERS_NOTE).toBe(
      'Studio renders of similar garments from our catalogue, not the client’s order.',
    )
  })

  it('draws no block, and no note, when no garment has a render', () => {
    const none = renderToStaticMarkup(
      createElement(CaseStudyPage, { study, cards: [card('r-x', [colour('red', 'poster')])] }),
    )
    expect(none).not.toContain('case-renders')
    const noCards = renderToStaticMarkup(createElement(CaseStudyPage, { study }))
    expect(noCards).not.toContain('case-renders')
  })
})

/*
 * The hub's cards (visual audit, 17 Dec 2026): both cards showed the site-wide share card, "Proof,
 * not promises.", cropped. Each now shows its own study's first studio render, labelled in the
 * study page's approved words, and two studies sit side by side rather than one wide card and one
 * alone (owner's choice that day; the first card is wide only when the count is odd).
 */
describe('the case-study hub shows each study’s own render, labelled', () => {
  const share = {
    url: 'https://media.wear-run.com/case-studies-share.jpg',
    alt: 'Proof, not promises.',
    width: 1200,
    height: 630,
  }
  const club = { ...study, share }
  const brand: CaseStudyView = {
    ...study,
    slug: 'brand-casuals',
    path: '/case-studies/brand-casuals',
    title: 'Casual wear for a brand',
    share,
    garments: [{ name: 'CREW', href: '/products/r-cch/olive', slug: 'r-cch' }],
  }
  const hubCards = [...cards, card('r-cch', [colour('olive', 'render')])]
  const cardsOf = (html: string) => html.split('<li class="panel journal-card').slice(1)

  it('draws each card with its own first render and the note, never the share card', () => {
    const html = renderToStaticMarkup(
      createElement(CaseStudyIndex, { studies: [club, brand], cards: hubCards }),
    )
    const [first, second] = cardsOf(html)
    expect(first).toContain('blue-render.webp')
    expect(second).toContain('olive-render.webp')
    for (const one of [first, second]) {
      expect(one).not.toContain('case-studies-share.jpg')
      expect(one).toContain(
        `<figcaption class="journal-card__note">${CASE_RENDERS_NOTE}</figcaption>`,
      )
    }
  })

  it('sets two studies side by side, and makes the first wide only when the count is odd', () => {
    const two = renderToStaticMarkup(
      createElement(CaseStudyIndex, { studies: [club, brand], cards: hubCards }),
    )
    expect(two).toContain('journal-grid--pairs')
    expect(two).not.toContain('journal-card--lead')
    const three = renderToStaticMarkup(
      createElement(CaseStudyIndex, {
        studies: [club, brand, { ...brand, slug: 'third', path: '/case-studies/third' }],
        cards: hubCards,
      }),
    )
    expect(cardsOf(three).map((one) => one.startsWith(' journal-card--lead'))).toEqual([
      true,
      false,
      false,
    ])
  })

  it('shows the cases first, then the three questions (owner, 31 Dec 2026)', () => {
    const html = renderToStaticMarkup(createElement(CaseStudyIndex, { studies: [club], cards: [] }))
    expect(html.indexOf('journal-grid')).toBeGreaterThan(-1)
    expect(html.indexOf('case-questions')).toBeGreaterThan(html.indexOf('journal-grid'))
  })

  it('keeps the study’s own picture when none of its garments has a render', () => {
    const html = renderToStaticMarkup(createElement(CaseStudyIndex, { studies: [club], cards: [] }))
    expect(html).toContain('case-studies-share.jpg')
    expect(html).not.toContain('journal-card__note')
  })
})

/*
 * Both live case studies showed two or three renders and their four sitemap entries listed none
 * (24 Dec 2026): the sitemap read the list without its garments. Google's image sitemap guide: list
 * the pictures it "might not otherwise find".
 */
describe('the sitemap lists the renders a case study shows', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('../../lib/content')
  })

  it('on the study, the hub and the Russian hub, and none that is not shown', async () => {
    vi.stubEnv('SITE_INDEXING', 'visible')
    vi.doMock('../../lib/content', () => ({
      getProductCards: async () => cards,
      getJournalPosts: async () => [],
      // As the database answers: the plain list has no garments (`caseStudiesQuery`).
      getCaseStudies: async () => [{ ...study, garments: [] }],
      getCaseStudiesWithGarments: async () => [study],
    }))
    const { default: sitemap } = await import('../../app/sitemap')
    const shown = caseStudyRenders(study.garments, cards).map((render) => render.url)
    const entries = await sitemap()
    for (const path of ['/case-studies', '/ru/case-studies', '/case-studies/club-kit']) {
      const entry = entries.find((each) => each.url === `https://wear-run.com${path}`)
      expect(entry?.images, path).toEqual(shown)
    }
  })
})
