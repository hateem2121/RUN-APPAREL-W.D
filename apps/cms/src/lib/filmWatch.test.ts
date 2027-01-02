import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  PRODUCT_FILM_ORIGIN,
  PRODUCT_FILM_TYPES,
  PRODUCT_FILMS,
  productFilmFor,
} from '@run-apparel/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DESCRIPTION_MAX, DESCRIPTION_MIN } from '../../../../scripts/seo-page-rules.mjs'
import { VIDEO_PAGE_SOURCES } from '../../publicViewerHeaders.mjs'
import { BALL_FILM_PATH } from './ballFilm'
import { FilmWatchPage } from '../components/site/FilmWatchPage'
import {
  FILM_DURATION,
  FILM_UPLOAD_DATE,
  FILM_WATCH_PAGES,
  FILM_WATCH_PATHS,
  type FilmWatch,
  filmWatchAt,
  filmWatchMetadata,
  filmWatchWords,
} from './filmWatch'
import { FAMILY_PAGES } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { guideAt } from './guides'
import { GUIDES_RU } from './guides.ru'
import { buildLlmsTxt } from './llmsTxt'
import { PRODUCT_DESCRIPTIONS_RU } from './productDescriptions.ru'
import type { ProductCard } from './projectPublic'
import { sitemapFor } from './sitemapEntries'

const route = { path: '/videos/kaizen-360' }
vi.mock('next/navigation', () => ({ usePathname: () => route.path }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * The soccer balls' film watch pages (owner, 11 Dec 2026; `filmWatch.ts`). What would have to break
 * for Google to stop finding each film, and the test that sees it:
 *  - the page drawing its <video> without a fetchable file in the server's HTML → "the film";
 *  - the VideoObject losing a required field or carrying a wrong value → "the VideoObject";
 *  - the sitemap dropping a page or its video entry → "the sitemap";
 *  - a ball missing from the CMS breaking the page → "with no ball in the catalogue";
 *  - the CSP refusing media.wear-run.com → `filmWatchCsp.test.ts`, read out of the build.
 * Each carries a negative control: the fault planted, seen, then not.
 */

const CMS_SRC = join(import.meta.dirname, '..')
const KAIZEN = filmWatchAt('/videos/kaizen-360')

const draw = (
  page: FilmWatch,
  locale: 'en' | 'ru' = 'en',
  cards: readonly ProductCard[] = [],
  whatsappHref?: string,
) => {
  route.path = locale === 'ru' ? `/ru${page.path}` : page.path
  return renderToStaticMarkup(createElement(FilmWatchPage, { page, cards, locale, whatsappHref }))
}

const card = (slug: string, shortDescription: string) =>
  ({ slug, shortDescription, updatedAt: null, colours: [] }) as unknown as ProductCard

/** The `<source>`s inside the page's one `<video>`, as the server sends them. */
function videoSources(html: string): { src: string; type: string }[] {
  const video = /<video\b[^>]*>([\s\S]*?)<\/video>/.exec(html)?.[1] ?? ''
  return [...video.matchAll(/<source src="([^"]+)" type="([^"]+)"\/?>/g)].map((m) => ({
    src: m[1] ?? '',
    type: (m[2] ?? '').replace(/&quot;/g, '"'),
  }))
}

/** Every JSON-LD block the page carries, parsed. */
function jsonLd(html: string): Record<string, unknown>[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1] ?? '{}') as Record<string, unknown>,
  )
}

const videoObject = (html: string) => jsonLd(html).find((data) => data['@type'] === 'VideoObject')

describe('the four watch pages and the films they show', () => {
  it('one page per film in PRODUCT_FILMS, each on its own permanent address', () => {
    expect(FILM_WATCH_PAGES.map((page) => page.slug).sort()).toEqual(
      Object.keys(PRODUCT_FILMS).sort(),
    )
    expect(FILM_WATCH_PATHS).toEqual([
      '/videos/kaizen-360',
      '/videos/maxfly-360',
      '/videos/kura-360',
      '/videos/orbx-360',
      '/videos/toro-360',
    ])
    for (const page of FILM_WATCH_PAGES) {
      expect(page.film).toEqual(productFilmFor(page.slug))
      expect(page.garmentPath).toBe(`/products/${page.slug}/${PRODUCT_FILMS[page.slug]}`)
    }
  })

  it('each address is a route folder in both languages and on the header list', () => {
    // The long ORBX film is a page of its own kind (`ballFilm.ts`, 2 Jan 2027).
    expect([...FILM_WATCH_PATHS, BALL_FILM_PATH]).toEqual(VIDEO_PAGE_SOURCES)
    for (const path of FILM_WATCH_PATHS) {
      expect(existsSync(join(CMS_SRC, 'app', '(frontend)', path.slice(1), 'page.tsx')), path).toBe(
        true,
      )
      expect(existsSync(join(CMS_SRC, 'app', '(ru)', 'ru', path.slice(1), 'page.tsx')), path).toBe(
        true,
      )
    }
    // No hub (owner): no /videos page, and these are the only folders under it.
    expect(existsSync(join(CMS_SRC, 'app', '(frontend)', 'videos', 'page.tsx'))).toBe(false)
    expect(readdirSync(join(CMS_SRC, 'app', '(frontend)', 'videos')).sort()).toEqual(
      VIDEO_PAGE_SOURCES.map((path) => path.slice('/videos/'.length)).sort(),
    )
  })

  it('says the approved words, word for word (KAIZEN, both languages)', () => {
    expect(filmWatchWords(KAIZEN)).toEqual({
      title: 'KAIZEN Soccer Ball, 360° Studio Render',
      heading: 'KAIZEN, turning 360°',
      caption:
        'KAIZEN in Orange. A 360° studio render, made by our designer from the ball’s 3D model. 10 seconds, no sound.',
      description:
        'Watch the KAIZEN, a 16-panel match soccer ball in size 5, turn 360° in Orange. A 10-second studio render from its 3D model.',
      crumbProducts: 'Products',
      crumbFilm: '360° film',
      ballHeading: 'The ball',
      turnLink: 'Turn the KAIZEN yourself in 3D',
      ballsLink: 'Custom soccer balls',
      guideLink: 'How soccer balls are made',
      sampleLink: 'Request a sample',
      moreFilmsHeading: 'Other 360° ball films',
    })
    expect(filmWatchWords(KAIZEN, 'ru')).toEqual({
      title: 'Мяч KAIZEN: студийный рендер 360°',
      heading: 'KAIZEN: обзор 360°',
      caption:
        'KAIZEN, расцветка «оранжевый». Студийный рендер 360°, сделанный нашим дизайнером по 3D-модели мяча. 10 секунд, без звука.',
      description:
        'KAIZEN — матчевый мяч из 16 панелей, размер 5 — расцветка «оранжевый». Студийный рендер 360° по 3D-модели, 10 секунд.',
      crumbProducts: 'Продукция',
      crumbFilm: 'Видео 360°',
      ballHeading: 'О мяче',
      turnLink: 'Поверните KAIZEN сами в 3D',
      ballsLink: 'Футбольные мячи на заказ',
      guideLink: 'Как делают футбольные мячи',
      sampleLink: 'Запросить образец',
      moreFilmsHeading: 'Другие видео мячей 360°',
    })
  })

  it('names no 3D software and no AI on any page, in either language', () => {
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        const html = draw(page, locale)
        expect(html, `${page.path} ${locale}`).not.toMatch(/\bCLO\b|\bAI\b|\bИИ\b/)
      }
    }
  })

  it('every watch page description fits the search-result bounds, in both languages', () => {
    const fits = (text: string) => text.length >= DESCRIPTION_MIN && text.length <= DESCRIPTION_MAX
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        const { description } = filmWatchWords(page, locale)
        expect(description.length, `${page.path} ${locale}`).toBeGreaterThanOrEqual(DESCRIPTION_MIN)
        expect(description.length, `${page.path} ${locale}`).toBeLessThanOrEqual(DESCRIPTION_MAX)
      }
    }
    // Negative control: a 161-character description fails the upper bound.
    expect(fits('a'.repeat(DESCRIPTION_MAX + 1))).toBe(false)
    expect(fits('a'.repeat(DESCRIPTION_MIN - 1))).toBe(false)
    expect(fits('a'.repeat(DESCRIPTION_MAX))).toBe(true)
  })
})

describe('the film: a real <video> whose files are in the server’s HTML', () => {
  it('every page, both languages: the AV1 then the H.264 file from media.wear-run.com', () => {
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        expect(videoSources(draw(page, locale)), `${page.path} ${locale}`).toEqual([
          {
            src: `${PRODUCT_FILM_ORIGIN}/${page.slug}-2026-12-24-360-av1.mp4`,
            type: PRODUCT_FILM_TYPES.av1,
          },
          {
            src: `${PRODUCT_FILM_ORIGIN}/${page.slug}-2026-12-24-360-h264.mp4`,
            type: PRODUCT_FILM_TYPES.h264,
          },
        ])
      }
    }
  })

  it('reads its first bytes at once, shows the still, and has the browser’s controls (a pause)', () => {
    const tag = /<video\b[^>]*>/.exec(draw(KAIZEN))?.[0] ?? ''
    expect(tag).toContain('preload="metadata"')
    expect(tag).toContain(`poster="${KAIZEN.film.still}"`)
    expect(tag).toContain('controls=""')
    expect(tag).toContain('loop=""')
    expect(tag).toContain('playsInline=""')
    expect(tag).toContain('width="1080"')
    expect(tag).toContain('height="1080"')
    // No autoplay attribute: the script decides, under the site's rule (filmMayAutoplay).
    expect(tag).not.toContain('autoplay')
  })

  it('negative control: the reader sees a film whose sources wait for a script', () => {
    const html = draw(KAIZEN)
    const late = html.replace(/<source [^>]*>/g, '')
    expect(videoSources(html)).toHaveLength(2)
    expect(videoSources(late)).toEqual([])
  })

  it('captions the film with the approved sentence, beside it', () => {
    expect(draw(KAIZEN)).toContain(
      '<figcaption class="film-watch__caption">KAIZEN in Orange. A 360° studio render, made by our designer from the ball’s 3D model. 10 seconds, no sound.</figcaption>',
    )
  })
})

describe('the VideoObject', () => {
  it('carries name, description, thumbnail, upload date, duration and the H.264 file', () => {
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        const words = filmWatchWords(page, locale)
        const address = `https://wear-run.com${locale === 'ru' ? '/ru' : ''}${page.path}`
        expect(videoObject(draw(page, locale)), `${page.path} ${locale}`).toEqual({
          '@context': 'https://schema.org',
          '@type': 'VideoObject',
          '@id': `${address}#video`,
          name: words.title,
          description: words.description,
          thumbnailUrl: [`https://media.wear-run.com/${page.slug}-2026-12-24-360-still.webp`],
          uploadDate: '2026-12-25T08:58:20+05:00',
          duration: 'PT10S',
          contentUrl: `https://media.wear-run.com/${page.slug}-2026-12-24-360-h264.mp4`,
          url: address,
          inLanguage: locale,
          publisher: { '@id': 'https://wear-run.com/#organization' },
        })
      }
    }
    expect(FILM_UPLOAD_DATE).toBe('2026-12-25T08:58:20+05:00')
    expect(FILM_DURATION).toBe('PT10S')
  })

  it('the name is the page title without the brand', () => {
    const html = draw(KAIZEN)
    expect(videoObject(html)?.name).toBe('KAIZEN Soccer Ball, 360° Studio Render')
    expect(videoObject(html)?.name).not.toContain('RUN APPAREL')
  })

  it('negative control: a block missing a required field fails the check above', () => {
    const html = draw(KAIZEN)
    const planted = html.replace(/"uploadDate":"[^"]*",/, '')
    expect(videoObject(planted)).not.toHaveProperty('uploadDate')
    expect(videoObject(html)).toHaveProperty('uploadDate', FILM_UPLOAD_DATE)
  })

  it('a breadcrumb trail beside it: Home › Products › the ball’s 3D page › 360° film', () => {
    type Step = { name: string; item: string }
    const steps = (locale: 'en' | 'ru'): Step[] =>
      (jsonLd(draw(KAIZEN, locale)).find((data) => data['@type'] === 'BreadcrumbList')
        ?.itemListElement ?? []) as Step[]
    expect(steps('en').map(({ name, item }) => [name, item])).toEqual([
      ['Home', 'https://wear-run.com/'],
      ['Products', 'https://wear-run.com/products'],
      ['KAIZEN', 'https://wear-run.com/products/kaizen/orange'],
      ['360° film', 'https://wear-run.com/videos/kaizen-360'],
    ])
    expect(steps('ru').map((step) => step.item)).toEqual([
      'https://wear-run.com/ru',
      'https://wear-run.com/ru/products',
      'https://wear-run.com/ru/products/kaizen/orange',
      'https://wear-run.com/ru/videos/kaizen-360',
    ])
  })
})

describe('with no ball in the catalogue (CI’s seeded database has none)', () => {
  it('still draws the film, its caption and its links, and leaves out "The ball"', () => {
    for (const locale of ['en', 'ru'] as const) {
      const html = draw(KAIZEN, locale, [])
      expect(videoSources(html)).toHaveLength(2)
      expect(html).toContain('film-watch__caption')
      expect(html).not.toContain(filmWatchWords(KAIZEN, locale).ballHeading)
      expect(html).toContain(filmWatchWords(KAIZEN, locale).turnLink)
    }
  })

  it('control: with the ball, "The ball" is its short description, Russian on the Russian page', () => {
    const english = PRODUCT_DESCRIPTIONS_RU.kaizen?.en ?? ''
    const cards = [card('kaizen', english)]
    const en = draw(KAIZEN, 'en', cards)
    expect(en).toContain('>The ball</h2>')
    expect(en).toContain(english)
    const ru = draw(KAIZEN, 'ru', cards)
    expect(ru).toContain('>О мяче</h2>')
    expect(ru).toContain(PRODUCT_DESCRIPTIONS_RU.kaizen?.ru ?? 'missing')
  })

  // Owner, 11 Dec 2026 ("Smaller label, with space"): beside the film, a display-size "The ball" read
  // as part of the page's headline. It is a small mono <h2>, never a display one.
  it('"The ball" is a small mono heading, not a second display heading', () => {
    const cards = [card('kaizen', PRODUCT_DESCRIPTIONS_RU.kaizen?.en ?? '')]
    for (const [locale, name] of [
      ['en', 'The ball'],
      ['ru', 'О мяче'],
    ] as const) {
      const heading = draw(KAIZEN, locale, cards).match(/<h2 class="([^"]*)">([^<]*)<\/h2>/)
      expect(heading?.[2]).toBe(name)
      const classes = heading?.[1] ?? ''
      expect(classes.split(' ')).toContain('mono')
      expect(classes).not.toMatch(/\bdisplay\b/)
    }
  })

  it('another ball’s card does not fill this ball’s section', () => {
    expect(draw(KAIZEN, 'en', [card('orbx', 'An ORBX line.')])).not.toContain('An ORBX line.')
  })
})

describe('the links', () => {
  it('to the 3D page, the soccer-ball hub, the guide, the sample request and sibling films, in the page’s language', () => {
    const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
    const enHtml = draw(KAIZEN, 'en', [], 'https://wa.me/923361777313')
    const en = hrefs(enHtml)
    expect(en).toEqual(
      expect.arrayContaining([
        '/products',
        '/products/kaizen/orange',
        '/custom-soccer-ball-manufacturer',
        '/guides/how-soccer-balls-are-made',
        '/contact?garment=kaizen&amp;colour=orange#inquiry',
        '/contact#inquiry',
        'https://wa.me/923361777313',
        '/videos/maxfly-360',
        '/videos/kura-360',
        '/videos/orbx-360',
      ]),
    )
    expect(en).not.toContain('/videos/kaizen-360')
    expect(enHtml).toContain(
      'class="btn btn--primary" href="/contact?garment=kaizen&amp;colour=orange#inquiry"',
    )
    const ruHtml = draw(KAIZEN, 'ru', [], 'https://wa.me/923361777313')
    const ru = hrefs(ruHtml)
    expect(ru).toEqual(
      expect.arrayContaining([
        '/ru/products',
        '/ru/products/kaizen/orange',
        '/ru/custom-soccer-ball-manufacturer',
        '/ru/guides/how-soccer-balls-are-made',
        '/ru/contact?garment=kaizen&amp;colour=orange#inquiry',
        '/ru/contact#inquiry',
        'https://wa.me/923361777313',
        '/ru/videos/maxfly-360',
        '/ru/videos/kura-360',
        '/ru/videos/orbx-360',
      ]),
    )
    expect(ru).not.toContain('/ru/videos/kaizen-360')
    expect(ruHtml).toContain(
      'class="btn btn--primary" href="/ru/contact?garment=kaizen&amp;colour=orange#inquiry"',
    )
  })

  it('every watch page links its three siblings and never its own URL (both languages)', () => {
    const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        const prefix = locale === 'ru' ? '/ru' : ''
        const found = hrefs(draw(page, locale))
        const self = `${prefix}${page.path}`
        expect(found, `${self} must not link to itself`).not.toContain(self)
        const expectedSiblings = FILM_WATCH_PAGES.filter((each) => each.path !== page.path).map(
          (each) => `${prefix}${each.path}`,
        )
        expect(found, self).toEqual(expect.arrayContaining(expectedSiblings))
      }
    }
    // Negative control: the self-link check sees a list that includes the page itself.
    const withSelf = ['/videos/kaizen-360', '/videos/maxfly-360']
    expect(withSelf).toContain('/videos/kaizen-360')
  })

  it('both /custom-soccer-ball-manufacturer and /guides/how-soccer-balls-are-made link all four watch pages in EN and RU', () => {
    for (const pages of [FAMILY_PAGES, FAMILY_PAGES_RU] as const) {
      const ballPage = pages.find((entry) => entry.path === '/custom-soccer-ball-manufacturer')
      expect(ballPage?.films?.items.map((item) => item.path)).toEqual(FILM_WATCH_PATHS)
    }
    const ruBallGuide = GUIDES_RU.find(
      (entry) => entry.path === '/guides/how-soccer-balls-are-made',
    )
    expect(ruBallGuide).toBeDefined()
    for (const guide of [guideAt('/guides/how-soccer-balls-are-made'), ruBallGuide!]) {
      const hrefs = guide.sections.flatMap((section) =>
        section.blocks.flatMap((block) =>
          'links' in block && block.links ? block.links.map((link) => link.href) : [],
        ),
      )
      expect(hrefs).toEqual(expect.arrayContaining([...FILM_WATCH_PATHS]))
    }
  })

  it('nothing in the site’s code links to a bare /videos (there is no such page)', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) return files(path)
        return /\.(tsx?|mjs)$/.test(name) && !name.includes('.test.') ? [path] : []
      })
    const bare = /['"`]\/videos\/?['"`#?]|\/videos['"`]/
    const offenders = files(CMS_SRC)
      .filter((path) => bare.test(readFileSync(path, 'utf8')))
      .map((path) => relative(CMS_SRC, path))
    expect(offenders).toEqual([])
    // Control: the pattern sees a bare link.
    expect(bare.test(`href="/videos"`)).toBe(true)
    expect(bare.test(`'/videos/kaizen-360'`)).toBe(false)
  })
})

describe('the sitemap and llms.txt', () => {
  const ORIGIN = 'https://wear-run.com'
  const entries = sitemapFor('visible', ORIGIN)

  it('lists all ten pages, each with its video entry in its own language', () => {
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        const url = `${ORIGIN}${locale === 'ru' ? '/ru' : ''}${page.path}`
        const entry = entries.find((each) => each.url === url)
        const words = filmWatchWords(page, locale)
        expect(entry, url).toBeDefined()
        expect(entry?.videos, url).toEqual([
          {
            title: words.title,
            description: words.description,
            thumbnail_loc: page.film.still,
            content_loc: page.film.h264,
            duration: 10,
            publication_date: FILM_UPLOAD_DATE,
          },
        ])
        expect(entry?.alternates?.languages).toEqual({
          en: `${ORIGIN}${page.path}`,
          ru: `${ORIGIN}/ru${page.path}`,
          'x-default': `${ORIGIN}${page.path}`,
        })
        expect(entry?.lastModified, url).toBeInstanceOf(Date)
      }
    }
  })

  it('negative control: the check sees a page dropped from the sitemap', () => {
    const dropped = entries.filter((entry) => !entry.url.endsWith('/videos/orbx-360'))
    expect(dropped.some((entry) => entry.url === `${ORIGIN}/videos/orbx-360`)).toBe(false)
    expect(entries.some((entry) => entry.url === `${ORIGIN}/videos/orbx-360`)).toBe(true)
  })

  it('a later save of the ball dates its page, as a garment dates its family page', () => {
    const later = '2027-01-05T10:00:00.000Z'
    const withBall = sitemapFor('visible', ORIGIN, [
      { slug: 'kaizen', updatedAt: later, colours: [{ slug: 'orange' }] },
    ])
    const at = (list: typeof entries, path: string) =>
      list.find((entry) => entry.url === `${ORIGIN}${path}`)?.lastModified
    expect(at(withBall, '/videos/kaizen-360')).toEqual(new Date(later))
    expect(at(withBall, '/videos/orbx-360')).not.toEqual(new Date(later))
  })

  it('holds every video field free of the characters XML reserves (Next writes them unescaped)', () => {
    for (const entry of entries) {
      for (const video of entry.videos ?? []) {
        for (const value of Object.values(video)) {
          expect(String(value), entry.url).not.toMatch(/[&<>"']/)
        }
      }
    }
  })

  it('names each page in llms.txt with its description', () => {
    const text = buildLlmsTxt(ORIGIN)
    for (const page of FILM_WATCH_PAGES) {
      const words = filmWatchWords(page)
      expect(text).toContain(`- [${words.title}](${ORIGIN}${page.path}) — ${words.description}`)
    }
  })
})

describe('video watch page social metadata uses dedicated 1200×630 JPEG share cards', () => {
  it('sets OpenGraph and Twitter images to each ball’s JPEG share card in both languages', () => {
    for (const page of FILM_WATCH_PAGES) {
      for (const locale of ['en', 'ru'] as const) {
        const meta = filmWatchMetadata(page, locale)
        const expectedFile =
          locale === 'ru'
            ? `https://wear-run.com/share/ru/videos-${page.slug}-360.jpg?v=2`
            : `https://wear-run.com/share/videos-${page.slug}-360.jpg?v=2`
        expect(meta.openGraph?.images, `${page.path} ${locale}`).toEqual([
          expect.objectContaining({
            url: expectedFile,
            width: 1200,
            height: 630,
            type: 'image/jpeg',
          }),
        ])
        expect(meta.twitter?.images, `${page.path} ${locale}`).toEqual([
          expect.objectContaining({ url: expectedFile }),
        ])
        expect(JSON.stringify(meta.openGraph?.images)).not.toContain('.webp')
      }
    }
  })

  it('wires all eight English and Russian route files to filmWatchMetadata', () => {
    for (const path of FILM_WATCH_PATHS) {
      const enRoute = readFileSync(
        join(CMS_SRC, 'app', '(frontend)', path.slice(1), 'page.tsx'),
        'utf8',
      )
      const ruRoute = readFileSync(
        join(CMS_SRC, 'app', '(ru)', 'ru', path.slice(1), 'page.tsx'),
        'utf8',
      )
      expect(enRoute, path).toContain('filmWatchMetadata(filmWatchAt(PATH))')
      expect(enRoute, path).not.toContain('buildMetadata(')
      expect(ruRoute, `/ru${path}`).toContain("filmWatchMetadata(filmWatchAt(PATH), 'ru')")
      expect(ruRoute, `/ru${path}`).not.toContain('buildMetadata(')
    }
  })

  it('keeps .webp stills for <video poster> and VideoObject while og:image uses .jpg', () => {
    const html = draw(KAIZEN)
    expect(html).toContain(`poster="${KAIZEN.film.still}"`)
    expect(videoObject(html)?.thumbnailUrl).toEqual([KAIZEN.film.still])
    expect(JSON.stringify(filmWatchMetadata(KAIZEN).openGraph?.images)).toContain(
      '/share/videos-kaizen-360.jpg',
    )
  })
})
