import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { EMPTY_FOOTER, type PublicSiteSettings } from '../../lib/projectPublic'
import { hintAt, pickedWidth } from '../../sizesAt'
import { ContactPageView } from './ContactPage'
import { HomeHero } from './HomeHero'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}
vi.mock('../../lib/content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => [],
  getClientQuotes: async () => [],
}))

const PUBLIC = join(import.meta.dirname, '..', '..', '..', 'public')

/** The wide AVIF <source> (the one without a `media` condition) a computer's browser reads. */
const wideAvif = (html: string) => {
  const tag = [...html.matchAll(/<source [^>]*>/g)]
    .map((match) => match[0])
    .find((each) => each.includes('type="image/avif"') && !each.includes('media='))
  return /srcSet="([^"]*)"/.exec(tag ?? '')?.[1] ?? ''
}

/** The bytes of the wide AVIF a 1x screen `width` px wide downloads, as the browser picks it. */
const bytesAt = (srcset: string, width: number) => {
  const picked = pickedWidth(srcset, hintAt('100vw', width), 1)
  const file = srcset
    .split(', ')
    .find((candidate) => candidate.endsWith(` ${picked}w`))
    ?.split(' ')[0]
  return { picked, bytes: readFileSync(join(PUBLIC, file ?? '')).byteLength }
}

/*
 * THE COMPUTER'S HERO BYTE BUDGET (visual audit theme F, 18 Dec 2026). The hero photo is the
 * largest paint of home and contact; on a computer it lands about 0.4 s after the first paint for
 * real visitors (PostHog, 60 days to 17 Dec: Ahmedabad 2,208 -> 2,592 ms, Multan 1,348 -> 1,748).
 * A 1x laptop 1,281-1,600 px wide (Lighthouse's desktop is 1,350) took the 1,920 file: 114 KB on
 * home, 78 KB on contact. With the 1,440 and 1,600 files it takes 79-90 KB and 51-59 KB. The
 * budgets sit just above those, so dropping either width from the page, or a heavier encode, fails.
 */
describe('a 1x computer 1,281-1,600 px wide downloads a hero sized to its screen', () => {
  const WIDTHS = [1281, 1350, 1366, 1440, 1536, 1600]

  it('home: at most 1,600 px and 92 KB', () => {
    const srcset = wideAvif(renderToStaticMarkup(createElement(HomeHero)))
    for (const width of WIDTHS) {
      const { picked, bytes } = bytesAt(srcset, width)
      expect(picked, `${width}px`).toBeLessThanOrEqual(1600)
      expect(bytes, `${width}px takes the ${picked} file`).toBeLessThanOrEqual(92 * 1024)
    }
  })

  it('contact: at most 1,600 px and 60 KB', async () => {
    const html = renderToStaticMarkup(
      (await ContactPageView({ searchParams: Promise.resolve({}) })) as ReactElement,
    )
    const srcset = wideAvif(html)
    for (const width of WIDTHS) {
      const { picked, bytes } = bytesAt(srcset, width)
      expect(picked, `${width}px`).toBeLessThanOrEqual(1600)
      expect(bytes, `${width}px takes the ${picked} file`).toBeLessThanOrEqual(60 * 1024)
    }
  })
})
