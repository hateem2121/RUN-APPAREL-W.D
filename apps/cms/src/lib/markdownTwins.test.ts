import { describe, expect, it, vi } from 'vitest'

vi.mock('./content', () => ({
  getProductCards: vi.fn(async () => []),
}))

import { GET } from '../app/md/[...segments]/route'
import { FAMILY_PAGES } from './familyPages'
import { GUIDES } from './guides'
import { resolveMarkdownTwin } from './markdownTwins'

const SITE = 'https://wear-run.com'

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
})
