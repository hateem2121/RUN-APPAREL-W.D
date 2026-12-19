import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AboutPage } from './AboutPage'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

type BreadcrumbListJsonLd = {
  '@context': string
  '@type': 'BreadcrumbList'
  itemListElement: Array<{
    '@type': 'ListItem'
    position: number
    name: string
    item: string
  }>
}

/**
 * Extract every JSON-LD payload emitted by `<JsonLd />`. Because `JsonLd.tsx` escapes `<` to
 * `\u003c`, no literal `<` appears inside the serialized script body.
 */
function jsonLdBlocks(html: string): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = []
  for (const match of html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)) {
    const raw = match[1]
    if (raw) {
      blocks.push(JSON.parse(raw) as Record<string, unknown>)
    }
  }
  return blocks
}

function breadcrumbJsonLd(html: string): BreadcrumbListJsonLd | undefined {
  return jsonLdBlocks(html).find((block) => block['@type'] === 'BreadcrumbList') as
    | BreadcrumbListJsonLd
    | undefined
}

describe('AboutPage BreadcrumbList JSON-LD', () => {
  it('emits Russian names and /ru URLs when locale is "ru"', () => {
    const html = renderToStaticMarkup(AboutPage({ locale: 'ru' }))
    const breadcrumb = breadcrumbJsonLd(html)

    expect(breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Главная',
          item: 'https://wear-run.com/ru',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'О компании',
          item: 'https://wear-run.com/ru/about',
        },
      ],
    })
  })

  it('emits English names and root URLs when locale is "en"', () => {
    const html = renderToStaticMarkup(AboutPage({ locale: 'en' }))
    const breadcrumb = breadcrumbJsonLd(html)

    expect(breadcrumb).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://wear-run.com/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'About',
          item: 'https://wear-run.com/about',
        },
      ],
    })
  })

  it('defaults to English when locale is omitted', () => {
    const html = renderToStaticMarkup(AboutPage())
    const breadcrumb = breadcrumbJsonLd(html)

    expect(breadcrumb?.itemListElement).toEqual([
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://wear-run.com/',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'About',
        item: 'https://wear-run.com/about',
      },
    ])
  })

  it('renders the #m-hateem-jamshaid leadership anchor and aligned Person JSON-LD in EN and RU', () => {
    const enHtml = renderToStaticMarkup(AboutPage({ locale: 'en' }))
    expect(enHtml).toContain('id="m-hateem-jamshaid"')
    expect(enHtml).toContain('class="about-family__bio"')
    const enPerson = jsonLdBlocks(enHtml).find((block) => block['@type'] === 'Person')
    expect(enPerson).toMatchObject({
      '@type': 'Person',
      name: 'M. Hateem Jamshaid',
      url: 'https://wear-run.com/about#m-hateem-jamshaid',
    })

    const ruHtml = renderToStaticMarkup(AboutPage({ locale: 'ru' }))
    expect(ruHtml).toContain('id="m-hateem-jamshaid"')
    const ruPerson = jsonLdBlocks(ruHtml).find((block) => block['@type'] === 'Person')
    expect(ruPerson).toMatchObject({
      '@type': 'Person',
      name: 'M. Hateem Jamshaid',
      url: 'https://wear-run.com/ru/about#m-hateem-jamshaid',
    })
  })
})
