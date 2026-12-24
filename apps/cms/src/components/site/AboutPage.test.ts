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
  // The drawn page, because the hero's five sources are lists made in the component. The browser takes
  // the first source it can draw, so an AVIF after its WebP is never downloaded.
  it('offers the hero to phones first, and the AVIF before the WebP', () => {
    const hero =
      renderToStaticMarkup(AboutPage()).match(
        /<picture class="about-hero__photo">.*?<\/picture>/s,
      )?.[0] ?? ''
    const files = [
      ...hero.matchAll(/srcSet="\/factory\/(works-front-(?:tall|wide))-\d+\.(\w+)/g),
    ].map(([, crop, format]) => `${crop}.${format}`)
    expect(files).toEqual([
      'works-front-tall.avif',
      'works-front-tall.webp',
      'works-front-wide.avif',
      'works-front-wide.webp',
    ])
    expect(hero).toContain('fetchPriority="high"')
  })

  it('draws every picture below the hero lazily, sized, and names each one but the garments', () => {
    for (const locale of ['en', 'ru'] as const) {
      const html = renderToStaticMarkup(AboutPage({ locale }))
      const images = (html.match(/<img\b[^>]*>/g) ?? []).filter(
        (img) => !img.includes('fetchPriority'),
      )
      expect(images.length).toBeGreaterThan(15)
      for (const img of images) {
        expect(img).toContain('loading="lazy"')
        expect(img).toMatch(/ width="\d+" height="\d+"/)
        // A garment is decoration: its link's words name it.
        expect(/ alt=""/.test(img), img).toBe(img.includes('/factory/make-'))
      }
    }
  })
})
