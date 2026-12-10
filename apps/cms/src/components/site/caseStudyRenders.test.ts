import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CaseStudyView } from '../../lib/caseStudyPublic'
import type { CardColour, ProductCard } from '../../lib/projectPublic'
import { CASE_RENDERS_NOTE, CaseStudyPage, caseStudyRenders } from './CaseStudyPage'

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
    expect(html).toContain(
      `<figcaption class="case-renders__note">${CASE_RENDERS_NOTE}</figcaption>`,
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
