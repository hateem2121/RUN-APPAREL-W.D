import { describe, expect, it, vi } from 'vitest'
import { buildStaticMarkdownAssets } from './generateMarkdownAssets'

const SITE = 'https://wear-run.com'
const STATIC_ASSETS = buildStaticMarkdownAssets(SITE)

vi.mock('./content', () => ({
  getProductCards: vi.fn(async () => []),
}))
vi.mock('./staticMarkdownAsset', () => ({
  readStaticMarkdownAsset: vi.fn(async (path: string) => STATIC_ASSETS.get(path) ?? null),
}))

import { GET } from '../app/md/[...segments]/route'
import type { CaseStudyView } from './caseStudyPublic'
import { FAMILY_PAGES } from './familyPages'
import { GUIDES } from './guides'
import type { JournalPostView } from './journalPublic'
import {
  type LlmsFullTemplate,
  type LlmsTemplate,
  type ProductsTwinTemplate,
  type RuLlmsTemplate,
  renderLlmsFromTemplate,
  renderLlmsFullFromTemplate,
  renderProductsTwinFromTemplate,
  renderRuLlmsFromTemplate,
} from './llmsDynamic'
import { buildLlmsFullTxt } from './llmsFullTxt'
import { buildLlmsTxt } from './llmsTxt'
import { buildRuLlmsTxt } from './llmsTxtRu'
import { resolveMarkdownTwin } from './markdownTwins'
import type { ProductCard } from './projectPublic'

function callMd(segments: string[]) {
  return GET(new Request(`${SITE}/md/${segments.join('/')}`), {
    params: Promise.resolve({ segments }),
  })
}

describe('explicit Markdown twin routes (.md)', () => {
  it('serves English core pages, commercial family pages, and guides as text/markdown', async () => {
    const cases: Array<{ segments: string[]; expectedFragment: string }> = [
      { segments: ['en', 'about'], expectedFragment: '1889' },
      { segments: ['en', 'products'], expectedFragment: `${SITE}/products` },
      { segments: ['en', 'inside-the-factory'], expectedFragment: `${SITE}/inside-the-factory` },
      {
        segments: ['en', 'custom-teamwear-manufacturer'],
        expectedFragment: `${SITE}/custom-teamwear-manufacturer`,
      },
      {
        segments: ['en', 'guides', 'how-a-private-label-order-works'],
        expectedFragment: `${SITE}/guides/how-a-private-label-order-works`,
      },
    ]

    for (const { segments, expectedFragment } of cases) {
      const response = await callMd(segments)
      expect(response.status, segments.join('/')).toBe(200)
      expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
      const body = await response.text()
      expect(body).toMatch(/^# /)
      expect(body).toContain(expectedFragment)
    }
  })

  it('serves Russian core pages, commercial family pages, and guides in Cyrillic', async () => {
    const cases: Array<{ segments: string[]; expectedUrl: string }> = [
      { segments: ['ru', 'about'], expectedUrl: `${SITE}/ru/about` },
      { segments: ['ru', 'products'], expectedUrl: `${SITE}/ru/products` },
      { segments: ['ru', 'inside-the-factory'], expectedUrl: `${SITE}/ru/inside-the-factory` },
      {
        segments: ['ru', 'custom-teamwear-manufacturer'],
        expectedUrl: `${SITE}/ru/custom-teamwear-manufacturer`,
      },
      {
        segments: ['ru', 'guides', 'how-a-private-label-order-works'],
        expectedUrl: `${SITE}/ru/guides/how-a-private-label-order-works`,
      },
    ]

    for (const { segments, expectedUrl } of cases) {
      const response = await callMd(segments)
      expect(response.status, segments.join('/')).toBe(200)
      expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
      const body = await response.text()
      expect(body).toMatch(/^# /)
      expect((body.match(/[\u0400-\u04FF]/g) ?? []).length).toBeGreaterThan(50)
      expect(body).toContain(expectedUrl)
    }
  })

  it('resolves every EN and RU commercial family page and all 30 EN and RU guides', () => {
    for (const page of FAMILY_PAGES) {
      const slug = page.path.slice(1)
      expect(resolveMarkdownTwin('en', [slug], SITE, []), `en/${slug}`).toContain(page.title)
      expect(resolveMarkdownTwin('ru', [slug], SITE, []), `ru/${slug}`).toMatch(/[\u0400-\u04FF]/)
    }
    for (const guide of GUIDES) {
      const slug = guide.path.replace('/guides/', '')
      expect(resolveMarkdownTwin('en', ['guides', slug], SITE, []), `en/${slug}`).toContain(
        guide.title,
      )
      expect(resolveMarkdownTwin('ru', ['guides', slug], SITE, []), `ru/${slug}`).toMatch(
        /[\u0400-\u04FF]/,
      )
    }
  })

  it('returns 404 for unknown locales or slugs', async () => {
    for (const bad of [
      ['en', 'does-not-exist'],
      ['ru', 'guides', 'nonexistent-guide'],
      ['fr', 'about'],
      ['en'],
    ]) {
      const response = await callMd(bad)
      expect(response.status, bad.join('/')).toBe(404)
    }
  })

  it('splices pre-rendered templates identically to the canonical builders (empty and populated)', () => {
    const sampleProducts: ProductCard[] = [
      {
        slug: 'rxps',
        productCode: 'RXPS',
        productName: 'Sublimated Pro Jersey',
        category: 'Teamwear',
        garmentType: 'Jersey',
        defaultColourSlug: 'wine',
        model: true,
        shortDescription: 'Lightweight breathable match jersey.',
        fabricComposition: '100% polyester',
        gsm: '160 GSM',
        garmentFit: 'Athletic',
        colourNames: ['Wine', 'Navy'],
      } as unknown as ProductCard,
    ]
    const sampleCaseStudies: CaseStudyView[] = [
      {
        slug: 'dutch-club',
        path: '/case-studies/dutch-club',
        title: 'Dutch Sports Club Kits',
        description: 'Custom sublimated kits for a club.',
        publishedAt: '2026-11-28T00:00:00Z',
        facts: [{ label: 'Quantity', value: '500 pieces' }],
        clientName: null,
        quote: null,
      } as unknown as CaseStudyView,
    ]
    const samplePosts: JournalPostView[] = [
      {
        slug: 'why-we-started',
        path: '/journal/why-we-started',
        title: 'Why we started RUN APPAREL',
        description: 'Our story in Sialkot.',
        publishedAt: '2026-11-28T00:00:00Z',
        cluster: { slug: 'factory', label: 'Factory' },
      } as unknown as JournalPostView,
    ]

    const llmsTemplate = JSON.parse(STATIC_ASSETS.get('_templates/llms.json') ?? '') as LlmsTemplate
    expect(renderLlmsFromTemplate(llmsTemplate, SITE, {})).toBe(buildLlmsTxt(SITE, {}))
    expect(
      renderLlmsFromTemplate(llmsTemplate, SITE, {
        caseStudies: sampleCaseStudies,
        posts: samplePosts,
      }),
    ).toBe(buildLlmsTxt(SITE, { caseStudies: sampleCaseStudies, posts: samplePosts }))

    const ruLlmsTemplate = JSON.parse(
      STATIC_ASSETS.get('_templates/ru-llms.json') ?? '',
    ) as RuLlmsTemplate
    expect(renderRuLlmsFromTemplate(ruLlmsTemplate, SITE, {})).toBe(buildRuLlmsTxt(SITE, {}))
    expect(
      renderRuLlmsFromTemplate(ruLlmsTemplate, SITE, {
        caseStudies: sampleCaseStudies,
        posts: samplePosts,
      }),
    ).toBe(buildRuLlmsTxt(SITE, { caseStudies: sampleCaseStudies, posts: samplePosts }))

    const llmsFullTemplate = JSON.parse(
      STATIC_ASSETS.get('_templates/llms-full.json') ?? '',
    ) as LlmsFullTemplate
    expect(renderLlmsFullFromTemplate(llmsFullTemplate, SITE, [], {})).toBe(
      buildLlmsFullTxt(SITE, [], {}),
    )
    expect(
      renderLlmsFullFromTemplate(llmsFullTemplate, SITE, sampleProducts, {
        caseStudies: sampleCaseStudies,
        posts: samplePosts,
      }),
    ).toBe(
      buildLlmsFullTxt(SITE, sampleProducts, {
        caseStudies: sampleCaseStudies,
        posts: samplePosts,
      }),
    )

    for (const locale of ['en', 'ru'] as const) {
      const productsTemplate = JSON.parse(
        STATIC_ASSETS.get(`_templates/products-${locale}.json`) ?? '',
      ) as ProductsTwinTemplate
      expect(renderProductsTwinFromTemplate(productsTemplate, SITE, locale, [])).toBe(
        resolveMarkdownTwin(locale, ['products'], SITE, []),
      )
      expect(renderProductsTwinFromTemplate(productsTemplate, SITE, locale, sampleProducts)).toBe(
        resolveMarkdownTwin(locale, ['products'], SITE, sampleProducts),
      )
    }
  })
})
