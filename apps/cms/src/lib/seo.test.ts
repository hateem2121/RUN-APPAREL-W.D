import { describe, expect, it } from 'vitest'
import { hasRussianTwin, ruPath } from './locale'
import {
  GARMENT_PAGES,
  LLMS_TXT_ALTERNATE,
  SITE_ORIGIN,
  buildArticleMetadata,
  buildMetadata,
  isSocialPreviewImage,
  withFeed,
} from './seo'
import { shareCardFor, shareImageUrl } from './shareImages'

describe('origins', () => {
  /**
   * ONE SITE ON ONE DOMAIN SINCE 2026-09-28 (owner decision). The garment pages moved
   * from viewer.wear-run.help into the site's own /products folder, so the listing at
   * /products and each garment page below it are parts of one address structure.
   */
  it('the garment pages live on the site itself, in its /products folder', () => {
    expect(SITE_ORIGIN).toBe('https://wear-run.com')
    expect(GARMENT_PAGES).toBe(`${SITE_ORIGIN}/products`)
    expect(GARMENT_PAGES).not.toContain('viewer.')
  })

  it('neither carries a trailing slash, so joins never double up', () => {
    expect(SITE_ORIGIN.endsWith('/')).toBe(false)
    expect(GARMENT_PAGES.endsWith('/')).toBe(false)
  })
})

describe('buildMetadata', () => {
  const meta = buildMetadata({
    title: 'Products',
    description: 'Every garment.',
    path: '/products',
  })

  it('sets a canonical URL on the public origin and a text/markdown alternate link for /llms.txt', () => {
    expect(meta.alternates?.canonical).toBe(`${SITE_ORIGIN}/products`)
    expect(meta.alternates?.types).toEqual(LLMS_TXT_ALTERNATE)
    expect(meta.alternates?.types).toEqual({
      'text/markdown': [{ url: `${SITE_ORIGIN}/llms.txt`, title: 'LLM Site Index' }],
    })
  })

  /*
   * Look-and-feel audit, 28 Nov 2026: 13 website pages' titles were over 60 characters with the
   * layout's " | RUN APPAREL" (10 Russian guides and policies, two case studies, a journal post), so a
   * search result cut them. The owner's rule for garment titles (15 Nov 2026) is "lose the brand"
   * when the whole would not fit; the website now does the same. `absolute` is Next's way past the
   * layout's `%s | RUN APPAREL` template.
   */
  it('keeps the brand while the title fits in 60 characters, and drops it when it would not', () => {
    expect(meta.title).toBe('Products')
    const exact = 'x'.repeat(60 - ' | RUN APPAREL'.length)
    expect(buildMetadata({ title: exact, description: 'x', path: '/faq' }).title).toBe(exact)
    const long = 'Минимальная партия и образцы при пошиве одежды на заказ'
    const russian = buildMetadata({ title: long, description: 'x', path: '/faq', locale: 'ru' })
    expect(russian.title).toEqual({ absolute: long })
    // The share card never carried the brand, so it is the bare title either way.
    expect(russian.openGraph?.title).toBe(long)
  })

  it('keeps the canonical clean for the homepage rather than emitting a bare slash', () => {
    // `${ORIGIN}${'/'}` would produce "https://host/" while every other page has no
    // trailing slash — two spellings of one site, which is what canonical exists to
    // prevent.
    const home = buildMetadata({ title: 'Home', description: 'x', path: '/' })
    expect(home.alternates?.canonical).toBe(SITE_ORIGIN)
  })

  it('gives OpenGraph and Twitter the SAME title, description and URL as the page', () => {
    // The viewer learned this one: tags that exist on some pages and not others
    // produce link previews that are right sometimes and generic otherwise, and
    // nothing fails. One builder means a new page cannot forget them.
    expect(meta.openGraph?.title).toBe('Products')
    expect(meta.openGraph?.description).toBe('Every garment.')
    expect(meta.openGraph).toMatchObject({
      url: `${SITE_ORIGIN}/products`,
      siteName: 'RUN APPAREL',
    })
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'Products',
      description: 'Every garment.',
    })
  })

  /*
   * Polish X14 (the owner's answer Q11): each page type shares its own picture, with its size, its
   * type and words that say what is in it, the same for Open Graph and for X. Until then every page
   * named `og-default.png`, which showed the old address.
   */
  it('names the page type’s own picture, sized and described, for Open Graph and X alike', () => {
    const path = '/guides/garment-printing-methods'
    const card = shareCardFor(path)
    const image = {
      url: `${SITE_ORIGIN}/share/guides-garment-printing-methods.jpg?v=2`,
      width: 1200,
      height: 630,
      alt: card.alt,
      type: 'image/jpeg',
    }
    const guide = buildMetadata({ title: 'x', description: 'y', path })
    expect(guide.openGraph?.images).toEqual([image])
    expect(guide.twitter?.images).toEqual([{ url: image.url, alt: card.alt }])
  })

  it('gives privacy the home page’s picture, and no page the old one', () => {
    const privacy = buildMetadata({ title: 'x', description: 'y', path: '/privacy' })
    expect(privacy.openGraph?.images).toEqual([
      expect.objectContaining({ url: `${SITE_ORIGIN}/share/home.jpg?v=3` }),
    ])
    expect(JSON.stringify(meta)).not.toContain('og-default')
  })

  it('uses an explicit image override for OpenGraph and Twitter without altering default fallback', () => {
    const override = {
      url: 'https://media.wear-run.com/kaizen-360-still.webp',
      width: 1080,
      height: 1080,
      alt: 'KAIZEN Soccer Ball, 360° Studio Render',
    }
    const video = buildMetadata({
      title: override.alt,
      description: 'Watch the KAIZEN turn 360°.',
      path: '/videos/kaizen-360',
      image: override,
    })
    expect(video.openGraph?.images).toEqual([override])
    expect(video.twitter?.images).toEqual([{ url: override.url, alt: override.alt }])
    // NEGATIVE CONTROL: omitting `image` still falls back to the home share card.
    const fallback = buildMetadata({
      title: 'Terms',
      description: 'Terms of use.',
      path: '/terms',
    })
    expect(fallback.openGraph?.images).toEqual([
      expect.objectContaining({ url: `${SITE_ORIGIN}/share/home.jpg?v=3` }),
    ])
    expect(fallback.openGraph?.images).not.toEqual([override])
  })
})

/**
 * T8 (PLAN.md): a Journal post shares as an article: og:type article with its published and
 * modified times and author (Next's generateMetadata docs, 16.4.0, updated 2026-08-19), its own
 * share picture of at least 1200 × 630, and X's large card. Pinterest, LinkedIn and X read these.
 */
describe('buildMetadata in two languages (Russian section, 2026-11-15)', () => {
  const ru = buildMetadata({
    title: 'Контакты',
    description: 'Описание',
    path: '/contact',
    locale: 'ru',
  })
  const en = buildMetadata({ title: 'Contact', description: 'About', path: '/contact' })

  it('gives a Russian page its own canonical under /ru and the ru_RU locale', () => {
    expect(ru.alternates?.canonical).toBe(`${SITE_ORIGIN}/ru/contact`)
    expect(ru.openGraph && 'locale' in ru.openGraph && ru.openGraph.locale).toBe('ru_RU')
    expect(ru.openGraph && 'url' in ru.openGraph && ru.openGraph.url).toBe(
      `${SITE_ORIGIN}/ru/contact`,
    )
  })

  it('pairs both twins with hreflang, x-default pointing at English', () => {
    const pair = {
      en: `${SITE_ORIGIN}/contact`,
      ru: `${SITE_ORIGIN}/ru/contact`,
      'x-default': `${SITE_ORIGIN}/contact`,
    }
    expect(ru.alternates?.languages).toEqual(pair)
    expect(en.alternates?.languages).toEqual(pair)
  })

  it('leaves the English page otherwise as it was', () => {
    expect(en.alternates?.canonical).toBe(`${SITE_ORIGIN}/contact`)
    expect(en.openGraph && 'locale' in en.openGraph && en.openGraph.locale).toBe('en_US')
  })

  it('names the other language for link previews, only where there is one (og:locale:alternate)', () => {
    const alternate = (m: typeof en) =>
      m.openGraph && 'alternateLocale' in m.openGraph ? m.openGraph.alternateLocale : undefined
    expect(alternate(ru)).toBe('en_US')
    expect(alternate(en)).toBe('ru_RU')
    // A single journal post has no Russian twin, so it claims none.
    const post = buildMetadata({ title: 't', description: 'd', path: '/journal/made-properly' })
    expect(alternate(post)).toBeUndefined()
  })

  it('the Russian home is /ru, and its English twin the bare origin', () => {
    const home = buildMetadata({ title: 't', description: 'd', path: '/', locale: 'ru' })
    expect(home.alternates?.canonical).toBe(`${SITE_ORIGIN}/ru`)
    expect(home.alternates?.languages).toMatchObject({ en: SITE_ORIGIN, ru: `${SITE_ORIGIN}/ru` })
  })

  it('emits en and x-default hreflang (without ru) for an English-only editorial page', () => {
    const post = buildMetadata({ title: 't', description: 'd', path: '/journal/a-post' })
    expect(post.alternates?.languages).toEqual({
      en: `${SITE_ORIGIN}/journal/a-post`,
      'x-default': `${SITE_ORIGIN}/journal/a-post`,
    })
    const study = buildMetadata({
      title: 't',
      description: 'd',
      path: '/case-studies/dutch-sports-club-team-kits-and-windbreakers',
    })
    expect(study.alternates?.languages).toEqual({
      en: `${SITE_ORIGIN}/case-studies/dutch-sports-club-team-kits-and-windbreakers`,
      'x-default': `${SITE_ORIGIN}/case-studies/dutch-sports-club-team-kits-and-windbreakers`,
    })
  })

  it('serves Russian /share/ru/ social cards and Russian alt text for every /ru route', () => {
    for (const path of [
      '/',
      '/products',
      '/contact',
      '/custom-teamwear-manufacturer',
      '/guides/how-soccer-balls-are-made',
      '/privacy',
      '/videos/kaizen-360',
    ]) {
      const card = shareCardFor(path, 'ru')
      const meta = buildMetadata({
        title: 'Заголовок',
        description: 'Описание',
        path,
        locale: 'ru',
      })
      expect(card.file.startsWith('ru/'), path).toBe(true)
      expect(card.alt, path).toMatch(/[Ѐ-ӿ]/)
      expect(meta.openGraph?.images).toEqual([
        {
          url: shareImageUrl(card, SITE_ORIGIN),
          width: 1200,
          height: 630,
          alt: card.alt,
          type: 'image/jpeg',
        },
      ])
      expect(meta.twitter?.images).toEqual([
        { url: shareImageUrl(card, SITE_ORIGIN), alt: card.alt },
      ])
    }
  })
})

describe('buildArticleMetadata', () => {
  const image = {
    url: 'https://media.wear-run.com/share.jpg',
    width: 1200,
    height: 630,
    alt: 'Stitching a collar',
  }
  const article = buildArticleMetadata({
    title: 'What made properly means',
    description: 'How a garment is checked.',
    path: '/journal/made-properly',
    image,
    publishedTime: '2026-10-08T09:00:00.000Z',
    modifiedTime: '2026-10-09T10:00:00.000Z',
    authors: ['RUN APPAREL'],
  })

  it('is an article with its times and author, on its canonical address', () => {
    expect(article.alternates?.canonical).toBe(`${SITE_ORIGIN}/journal/made-properly`)
    expect(article.openGraph).toMatchObject({
      type: 'article',
      url: `${SITE_ORIGIN}/journal/made-properly`,
      publishedTime: '2026-10-08T09:00:00.000Z',
      modifiedTime: '2026-10-09T10:00:00.000Z',
      authors: ['RUN APPAREL'],
      locale: 'en_US',
    })
  })

  it('shares the post’s own picture, with its size and words, on a large card', () => {
    expect(article.openGraph?.images).toEqual([image])
    expect(article.twitter).toMatchObject({
      card: 'summary_large_image',
      images: [{ url: image.url, alt: image.alt }],
    })
  })

  it('falls back to the hub’s JPEG share card when the post has no usable picture or only a .webp image', () => {
    const bare = buildArticleMetadata({
      title: 'x',
      description: 'y',
      path: '/journal/x',
      image: null,
      publishedTime: '2026-10-08T09:00:00.000Z',
      modifiedTime: '2026-10-08T09:00:00.000Z',
      authors: [],
    })
    expect(bare.openGraph?.images).toEqual([
      expect.objectContaining({
        url: `${SITE_ORIGIN}/share/journal.jpg?v=2`,
        width: 1200,
        height: 630,
        type: 'image/jpeg',
      }),
    ])
    expect(bare.twitter?.images).toEqual([
      expect.objectContaining({ url: `${SITE_ORIGIN}/share/journal.jpg?v=2` }),
    ])

    const webp = buildArticleMetadata({
      title: 'Factory video call',
      description: 'See our floor live.',
      path: '/journal/see-our-factory-floor-on-a-video-call',
      image: {
        url: 'https://media.wear-run.com/journal-see-our-factory-floor-on-a-video-call.webp',
        width: 1200,
        height: 630,
        alt: 'Factory floor',
      },
      publishedTime: '2026-10-08T09:00:00.000Z',
      modifiedTime: '2026-10-08T09:00:00.000Z',
      authors: ['RUN APPAREL'],
    })
    expect(webp.openGraph?.images).toEqual([
      expect.objectContaining({
        url: `${SITE_ORIGIN}/share/journal.jpg?v=2`,
        width: 1200,
        height: 630,
        type: 'image/jpeg',
      }),
    ])
    expect(webp.twitter?.images).toEqual([
      expect.objectContaining({ url: `${SITE_ORIGIN}/share/journal.jpg?v=2` }),
    ])

    const studyWebp = buildArticleMetadata({
      title: 'Club kit',
      description: 'Delivered on time.',
      path: '/case-studies/club-kit',
      image: {
        url: 'https://media.wear-run.com/club-kit.WEBP?v=1',
        width: 1200,
        height: 630,
        alt: 'Club kit',
      },
      publishedTime: '2026-10-08T09:00:00.000Z',
      modifiedTime: '2026-10-08T09:00:00.000Z',
      authors: ['RUN APPAREL'],
    })
    expect(studyWebp.openGraph?.images).toEqual([
      expect.objectContaining({
        url: `${SITE_ORIGIN}/share/case-studies.jpg?v=2`,
        width: 1200,
        height: 630,
        type: 'image/jpeg',
      }),
    ])

    expect(isSocialPreviewImage('https://media.wear-run.com/card.jpg')).toBe(true)
    expect(isSocialPreviewImage('https://media.wear-run.com/card.webp')).toBe(false)
    expect(isSocialPreviewImage('https://media.wear-run.com/card.WEBP?v=2')).toBe(false)
  })

  it('carries the feed link when asked, for the Journal pages (T9)', () => {
    const withFeed = buildArticleMetadata({
      title: 'x',
      description: 'y',
      path: '/journal/x',
      image,
      publishedTime: '2026-10-08T09:00:00.000Z',
      modifiedTime: '2026-10-08T09:00:00.000Z',
      authors: [],
      feed: { title: 'RUN APPAREL Journal', path: '/journal/rss.xml' },
    })
    expect(withFeed.alternates?.types).toEqual({
      ...LLMS_TXT_ALTERNATE,
      'application/rss+xml': [
        { url: `${SITE_ORIGIN}/journal/rss.xml`, title: 'RUN APPAREL Journal' },
      ],
    })
  })

  it('preserves text/markdown alternate link when withFeed attaches an RSS feed', () => {
    const hub = withFeed(
      buildMetadata({ title: 'Journal', description: 'Notes.', path: '/journal' }),
      { title: 'RUN APPAREL Journal', path: '/journal/rss.xml' },
    )
    expect(hub.alternates?.types).toEqual({
      ...LLMS_TXT_ALTERNATE,
      'application/rss+xml': [
        { url: `${SITE_ORIGIN}/journal/rss.xml`, title: 'RUN APPAREL Journal' },
      ],
    })
  })
})

describe('a buyer guide is shared as an article (guides audit, 2026-11-24)', () => {
  it('marks every guide, in both languages, with its byline’s locale-specific dates', async () => {
    const { GUIDES } = await import('./guides')
    const { bylineFor } = await import('./bylines')
    expect(GUIDES.length).toBeGreaterThanOrEqual(30)
    let distinctCount = 0
    for (const guide of GUIDES) {
      for (const locale of ['en', 'ru'] as const) {
        const byline = bylineFor(guide.path, locale)
        if (!byline) throw new Error(`${guide.path} has no byline`)
        const meta = buildMetadata({ title: 't', description: 'd', path: guide.path, locale })
        expect(meta.openGraph).toMatchObject({
          type: 'article',
          publishedTime: byline.published,
          modifiedTime: byline.changed.on,
        })
        const authors = (meta.openGraph as { authors?: string[] }).authors
        if (byline.author.kind === 'person') {
          const expectedAuthorPath =
            locale === 'ru' && hasRussianTwin(byline.author.path)
              ? ruPath(byline.author.path)
              : byline.author.path
          expect(authors).toEqual([`${SITE_ORIGIN}${expectedAuthorPath}`])
        } else {
          expect(authors).toBeUndefined()
        }
      }
      const enMeta = buildMetadata({ title: 't', description: 'd', path: guide.path, locale: 'en' })
      const ruMeta = buildMetadata({ title: 't', description: 'd', path: guide.path, locale: 'ru' })
      if (
        enMeta.openGraph &&
        'modifiedTime' in enMeta.openGraph &&
        ruMeta.openGraph &&
        'modifiedTime' in ruMeta.openGraph &&
        enMeta.openGraph.modifiedTime !== ruMeta.openGraph.modifiedTime
      ) {
        distinctCount += 1
      }
    }
    expect(distinctCount).toBeGreaterThan(0)
  })

  it('NEGATIVE CONTROL: the guides list and every other page stay a website, with no dates', () => {
    for (const path of ['/guides', '/products', '/policies/quality', '/about', '/']) {
      const og = buildMetadata({ title: 't', description: 'd', path }).openGraph
      expect(og).toMatchObject({ type: 'website' })
      expect(og).not.toHaveProperty('publishedTime')
      expect(og).not.toHaveProperty('modifiedTime')
    }
  })
})
