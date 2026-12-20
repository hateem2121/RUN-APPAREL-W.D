import { describe, expect, it, vi } from 'vitest'
import { buildStaticMarkdownAssets } from './generateMarkdownAssets'

const SITE = 'https://wear-run.com'
const STATIC_ASSETS = buildStaticMarkdownAssets(SITE)

vi.mock('./content', () => ({
  getCaseStudies: vi.fn(async () => []),
  getJournalPosts: vi.fn(async () => []),
}))
vi.mock('./staticMarkdownAsset', () => ({
  readStaticMarkdownAsset: vi.fn(async (path: string) => STATIC_ASSETS.get(path) ?? null),
}))

import { GET } from '../app/ru/llms.txt/route'
import { FAMILY_PAGES } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { GUIDES } from './guides'
import { buildRuLlmsTxt } from './llmsTxtRu'
import { ruPath } from './locale'
import { sitemapFor } from './searchVisibility'

describe('Russian-native /ru/llms.txt', () => {
  const ruText = buildRuLlmsTxt(SITE)

  it('uses native Russian Cyrillic throughout with zero English (Russian) suffixes', () => {
    expect(ruText).toMatch(/^# RUN APPAREL\b/)
    expect((ruText.match(/[\u0400-\u04FF]/g) ?? []).length).toBeGreaterThan(500)
    expect(ruText).not.toContain('(Russian)')
    expect(ruText).toContain('## Подтверждённые цифры')
    expect(ruText).toContain('## Что мы производим')
    expect(ruText).toContain('## Индексы и Markdown-версии')
  })

  it('cross-links English /llms.txt and /llms-full.txt', () => {
    expect(ruText).toContain(`${SITE}/llms.txt`)
    expect(ruText).toContain(`${SITE}/llms-full.txt`)
  })

  it('lists 100% of non-product Russian twin URLs present in sitemap.xml with Cyrillic labels', () => {
    const sitemap = sitemapFor('visible', SITE, [])
    const ruUrls = sitemap.map((entry) => entry.url).filter((url) => url.startsWith(`${SITE}/ru`))
    expect(ruUrls.length).toBeGreaterThanOrEqual(74)
    for (const url of ruUrls) {
      expect(ruText, `missing Russian URL ${url}`).toContain(`](${url})`)
    }
    const ruLines = ruText
      .split('\n')
      .filter((line) => line.startsWith('- [') && line.includes(`](${SITE}/ru`))
    for (const line of ruLines) {
      expect(line, `missing Cyrillic in ${line}`).toMatch(/[\u0400-\u04FF]/)
    }
  })

  it('includes all 12 commercial family pages and all 30 guides with Russian .md twin links', () => {
    expect(FAMILY_PAGES_RU).toHaveLength(FAMILY_PAGES.length)
    for (const page of FAMILY_PAGES) {
      expect(ruText, page.path).toContain(`${SITE}${ruPath(page.path)}.md`)
    }
    for (const guide of GUIDES) {
      expect(ruText, guide.path).toContain(`${SITE}${ruPath(guide.path)}.md`)
    }
    expect(ruText).toContain(`${SITE}/ru/about.md`)
    expect(ruText).toContain(`${SITE}/ru/products.md`)
    expect(ruText).toContain(`${SITE}/ru/inside-the-factory.md`)
  })

  it('never misstates the certificate holder or invents brand names', () => {
    expect(ruText).not.toMatch(/\b(Nike|Adidas|Puma|Under Armour)\b/i)
    expect(ruText).not.toMatch(/RUN APPAREL\s+(is|holds|has)\s+ISO\b/i)
  })

  it('route handler returns 200 with text/markdown; charset=utf-8', async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    const body = await response.text()
    expect(body).toContain('# RUN APPAREL')
    expect(body).toMatch(/[\u0400-\u04FF]/)
  })
})
