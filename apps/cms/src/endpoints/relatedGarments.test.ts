import type { Payload } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProductCard } from '../lib/projectPublic'
import {
  __clearRelatedCache,
  contentVersionFromCopyKey,
  pickRelated,
  publishedCards,
  RELATED_COUNT,
  RELATED_SELECT,
  toRelatedCard,
} from './relatedGarments'

/**
 * Which garments "More from <category>" shows (polish S6): the ones after this garment in its
 * category, in the website's order, wrapping round, so every garment is linked from its
 * neighbours rather than the first four being linked from everywhere.
 */

const card = (slug: string, category: string, picture: string | null = null): ProductCard => ({
  slug,
  productName: `Garment ${slug}`,
  productCode: slug.toUpperCase(),
  category,
  garmentType: '',
  shortDescription: '',
  posterUrl: `https://media.wear-run.com/${slug}-poster.webp`,
  posterAlt: '',
  defaultColourSlug: `${slug}-default`,
  colourNames: [],
  colours: [
    {
      slug: `${slug}-default`,
      name: 'Default',
      swatch: null,
      image: picture ? { url: picture, alt: '', kind: 'render' } : null,
    },
  ],
  updatedAt: null,
  model: null,
})

const slugs = (cards: { slug: string }[]) => cards.map((entry) => entry.slug)

describe('pickRelated', () => {
  const TEAMWEAR = ['t1', 't2', 't3', 't4', 't5', 't6'].map((slug) =>
    card(slug, 'Teamwear & Uniforms'),
  )

  it('takes the four after this garment, wrapping round to the start', () => {
    expect(slugs(pickRelated(TEAMWEAR, 't4', 'Teamwear & Uniforms'))).toEqual([
      't5',
      't6',
      't1',
      't2',
    ])
  })

  it('never shows the garment itself, nor another category', () => {
    const mixed = [card('o1', 'Outerwear'), ...TEAMWEAR, card('o2', 'Outerwear')]
    const picked = slugs(pickRelated(mixed, 't1', 'Teamwear & Uniforms'))
    expect(picked).toEqual(['t2', 't3', 't4', 't5'])
    expect(picked).not.toContain('t1')
  })

  it('shows fewer when the category has fewer, and none when it has only this garment', () => {
    const small = [card('s1', 'Casual Wear'), card('s2', 'Casual Wear')]
    expect(slugs(pickRelated(small, 's1', 'Casual Wear'))).toEqual(['s2'])
    expect(pickRelated([card('s1', 'Casual Wear')], 's1', 'Casual Wear')).toEqual([])
  })

  it('counts four by default, the owner’s number', () => {
    expect(RELATED_COUNT).toBe(4)
    expect(pickRelated(TEAMWEAR, 't1', 'Teamwear & Uniforms')).toHaveLength(4)
  })

  it('uses the studio render where the default colour has one, else the poster', () => {
    const withRender = card('r1', 'Outerwear', 'https://media.wear-run.com/r1-render.webp')
    const withoutRender = card('r2', 'Outerwear')
    const picked = pickRelated(
      [card('x', 'Outerwear'), withRender, withoutRender],
      'x',
      'Outerwear',
    )
    expect(picked.map((entry) => entry.imageUrl)).toEqual([
      'https://media.wear-run.com/r1-render.webp',
      'https://media.wear-run.com/r2-poster.webp',
    ])
    expect(picked[0]).toMatchObject({ colourSlug: 'r1-default', productCode: 'R1' })
  })
})

describe('publishedCards', () => {
  afterEach(() => {
    __clearRelatedCache()
  })

  it('passes an explicit select projection and excludes unused fields, child tables and uploads', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    const payload = { find } as unknown as Payload

    await publishedCards(payload, { fresh: true })

    expect(find).toHaveBeenCalledTimes(1)
    const [args] = find.mock.calls[0] as [Record<string, unknown>]
    expect(args).toEqual({
      collection: 'products',
      where: { status: { equals: 'published' } },
      sort: 'sortOrder',
      limit: 200,
      depth: 1,
      pagination: false,
      joins: false,
      select: RELATED_SELECT,
    })

    const select = args.select as Record<string, unknown>
    for (const excluded of [
      'glbAsset',
      'performanceFeatures',
      'customisationIntro',
      'customisationSteps',
      'fileColours',
      'fileColourDetails',
      'shortDescription',
      'rawUploads',
    ]) {
      expect(select).not.toHaveProperty(excluded)
    }

    const colourwaySelect = select.colourways as Record<string, unknown>
    for (const excluded of ['glbAsset', 'renderScreen']) {
      expect(colourwaySelect).not.toHaveProperty(excluded)
    }
  })

  it('preserves media fallbacks and addressability filtering on projected docs', async () => {
    const media = (url: string) => ({ url, alt: 'garment' })
    const docs = [
      {
        slug: 'with-render',
        productName: 'Render Tee',
        productCode: 'RT1',
        category: 'Sportswear',
        posterFallback: media('https://media.wear-run.com/fallback.webp'),
        colourways: [
          {
            active: true,
            slug: 'navy',
            displayName: 'Navy',
            renderImage: media('https://media.wear-run.com/navy-render.webp'),
            posterPreview: media('https://media.wear-run.com/navy-poster.webp'),
          },
        ],
      },
      {
        slug: 'poster-only',
        productName: 'Poster Tee',
        productCode: 'PT1',
        category: 'Sportswear',
        posterFallback: media('https://media.wear-run.com/pt-fallback.webp'),
        colourways: [
          {
            active: false,
            slug: 'retired',
            displayName: 'Retired',
            renderImage: media('https://media.wear-run.com/retired.webp'),
            posterPreview: null,
          },
          {
            active: true,
            slug: 'wine',
            displayName: 'Wine',
            renderImage: null,
            posterPreview: media('https://media.wear-run.com/wine-poster.webp'),
          },
        ],
      },
      {
        slug: 'fallback-only',
        productName: 'Fallback Tee',
        productCode: 'FT1',
        category: 'Sportswear',
        posterFallback: media('https://media.wear-run.com/ft-fallback.webp'),
        colourways: [
          {
            active: true,
            slug: 'black',
            displayName: 'Black',
            renderImage: null,
            posterPreview: null,
          },
        ],
      },
      {
        slug: 'unaddressable',
        productName: 'Hidden Tee',
        productCode: 'HT1',
        category: 'Sportswear',
        posterFallback: media('https://media.wear-run.com/ht-fallback.webp'),
        colourways: [
          {
            active: false,
            slug: 'off',
            displayName: 'Off',
            renderImage: null,
            posterPreview: null,
          },
          {
            active: true,
            slug: '   ',
            displayName: 'Blank',
            renderImage: null,
            posterPreview: null,
          },
        ],
      },
    ]

    const find = vi.fn().mockResolvedValue({ docs })
    const cards = await publishedCards({ find } as unknown as Payload, { fresh: true })

    expect(cards.map((c) => c.slug)).toEqual(['with-render', 'poster-only', 'fallback-only'])
    const related = pickRelated(cards, 'current', 'Sportswear')
    expect(related).toEqual([
      {
        slug: 'with-render',
        colourSlug: 'navy',
        productName: 'Render Tee',
        productCode: 'RT1',
        imageUrl: 'https://media.wear-run.com/navy-render.webp',
      },
      {
        slug: 'poster-only',
        colourSlug: 'wine',
        productName: 'Poster Tee',
        productCode: 'PT1',
        imageUrl: 'https://media.wear-run.com/wine-poster.webp',
      },
      {
        slug: 'fallback-only',
        colourSlug: 'black',
        productName: 'Fallback Tee',
        productCode: 'FT1',
        imageUrl: 'https://media.wear-run.com/ft-fallback.webp',
      },
    ])
  })
})

describe('toRelatedCard', () => {
  it('projects only the minimal fields and preserves colourway order and image fallback', () => {
    const projected = toRelatedCard({
      slug: 'rxps',
      productName: 'Pro Jersey',
      productCode: 'RXPS',
      category: 'Sportswear',
      posterFallback: { url: 'https://media.wear-run.com/fallback.webp' },
      colourways: [
        {
          slug: 'retired',
          active: false,
          renderImage: { url: 'https://media.wear-run.com/retired.webp' },
        },
        {
          slug: 'wine',
          active: true,
          posterPreview: { url: 'https://media.wear-run.com/wine.webp' },
        },
        {
          slug: 'navy',
          active: true,
          renderImage: { url: 'https://media.wear-run.com/navy.webp' },
        },
      ],
    })
    expect(projected).toEqual({
      slug: 'rxps',
      productName: 'Pro Jersey',
      productCode: 'RXPS',
      category: 'Sportswear',
      defaultColourSlug: 'wine',
      imageUrl: 'https://media.wear-run.com/wine.webp',
    })
  })

  it('prefers renderImage over posterPreview over posterFallback and drops unfetchable URLs', () => {
    expect(
      toRelatedCard({
        slug: 'a',
        productName: 'A',
        productCode: 'A',
        category: 'Outerwear',
        posterFallback: { url: 'https://media.wear-run.com/fb.webp' },
        colourways: [
          {
            slug: 'black',
            active: true,
            renderImage: { url: '/api/media/file/private.webp' },
            posterPreview: { url: 'https://media.wear-run.com/poster.webp' },
          },
        ],
      })?.imageUrl,
    ).toBe('https://media.wear-run.com/poster.webp')

    expect(
      toRelatedCard({
        slug: 'b',
        colourways: [{ slug: 'black', active: true }],
        posterFallback: { url: 'https://media.wear-run.com/fb.webp' },
      }),
    ).toMatchObject({ productName: 'b', imageUrl: 'https://media.wear-run.com/fb.webp' })
  })

  it('returns null when product has no slug or no addressable colourway', () => {
    expect(toRelatedCard(null)).toBeNull()
    expect(toRelatedCard({ slug: '', colourways: [{ slug: 'wine', active: true }] })).toBeNull()
    expect(toRelatedCard({ slug: 'x', colourways: [{ slug: 'wine', active: false }] })).toBeNull()
  })
})

describe('contentVersionFromCopyKey', () => {
  it('extracts the content version segment and returns null for none or malformed keys', () => {
    expect(
      contentVersionFromCopyKey('pages/cms.wear-run.help/shape-abc/42/api/public/viewer/rxps/wine'),
    ).toBe('42')
    expect(
      contentVersionFromCopyKey(
        'pages/cms.wear-run.help/shape-abc/none/api/public/viewer/rxps/wine',
      ),
    ).toBeNull()
    expect(contentVersionFromCopyKey(null)).toBeNull()
    expect(contentVersionFromCopyKey('invalid')).toBeNull()
  })
})
