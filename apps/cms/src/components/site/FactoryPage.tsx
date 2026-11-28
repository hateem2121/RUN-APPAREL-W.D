import { IntentLink as Link } from './IntentLink'
import { SiteClosing } from './ArticleParts'
import { Byline } from './Byline'
import { Breadcrumb } from './Breadcrumb'
import { factoryPhoto } from './CompanyParts'
import { FactoryFigure, FULL_COLUMN_SIZES, HALF_COLUMN_SIZES } from './FactoryFigure'
import { FactoryPhotoViewer, type ViewerPhoto } from './FactoryPhotoViewer'
import { JsonLd } from './JsonLd'
import { Marquee } from './Marquee'
import { FACTORY_PAGE } from '../../lib/aboutPages'
import { FACTORY_PAGE_RU } from '../../lib/aboutPages.ru'
import { HERO_PHOTO_ALT_RU, ruPhoto } from '../../lib/factoryPhotos.ru'
import type { Locale } from '../../lib/locale'
import { POLICIES } from '../../lib/policies'
import { POLICIES_RU } from '../../lib/policies.ru'
import {
  FACTORY_PHOTO_ASPECT,
  factoryPhotoImage,
  factoryPhotoSrc,
  factoryPhotoWidths,
  FACTORY_HERO_CARD,
  factoryHeroCardSrc,
  HERO_PHOTO,
  heroPhotoSrc,
} from '../../lib/factoryPhotos'
import {
  breadcrumbTrailJsonLd,
  factoryPageJsonLd,
  type FactoryPagePhoto,
} from '../../lib/structuredData'
import { HeadlineFonts } from './HeadlineFonts'

/**
 * The /inside-the-factory page, still version (the about-factory build, 2026-10-09). Every word
 * is `FACTORY_PAGE`'s, approved by the owner on 2026-10-09; the photos are the factory photo
 * library, and stage 3 shows a drawn panel until the owner sends a cutting photo. The pinned
 * walkthrough and the gallery's wipes and viewer arrive with the motion phase, inside the site's
 * motion guards — this layout, stacked stages and a plain gallery of links to the largest files,
 * is what every visitor can read with scripting off.
 *
 * ⚠️ NO CAPTIONS (owner, 2026-10-05, confirmed 2026-10-09): the gallery's set labels are
 * headings, and the photo viewer will show only "3 / 9". Alt text stays.
 */

/** The two phone crops, named for `factoryPhotos.test.ts`'s AVIF-first check. */
const [tall640, tall1080] = HERO_PHOTO.widths.heroTall
/**
 * The 4:5 card's own crop from 900px (2026-11-11): the part of the floor the 16:9 file showed in
 * that card, cut at the card's shape, so a 2x laptop gets a file it need not stretch (it stretched
 * the 1,280 file 2.2-2.4x). Same pixels shown; `FACTORY_HERO_CARD` in lib/factoryPhotos.ts.
 */
const [card640, card1080, card1600] = FACTORY_HERO_CARD.widths
const CARD_SIZES = '(max-width: 899px) calc(100vw - 40px), min(40vw, 560px)'

/** The photos the gallery shows, as the page's structured data names them (largest file). */
function galleryJsonLdPhotos(gallery: typeof GALLERY): FactoryPagePhoto[] {
  return gallery.map(({ largest, photo }) => ({ ...largest, alt: photo.alt }))
}

/**
 * The gallery's photos in order across its sets, each with its largest file: the address its link
 * opens without JavaScript, the photo the viewer shows, and what the structured data names. One
 * list, so the link's index, the viewer's "3 / 9" and the structured data cannot disagree.
 */
const GALLERY = FACTORY_PAGE.gallery.sets.flatMap((set) =>
  set.photos.map((slug) => {
    const photo = factoryPhoto(slug)
    const width = factoryPhotoWidths(photo)[factoryPhotoWidths(photo).length - 1] ?? 0
    const largest = {
      src: factoryPhotoSrc(photo, width),
      width,
      height: Math.round(width / FACTORY_PHOTO_ASPECT[photo.shape]),
    }
    return { slug, photo, largest }
  }),
)

/** What the viewer needs of each: every width to choose from, the largest as its fallback. */
const VIEWER_PHOTOS: ViewerPhoto[] = GALLERY.map(({ photo, largest }) => ({
  ...largest,
  srcSet: factoryPhotoImage(photo).srcSet,
  alt: photo.alt,
}))

export function FactoryPage({ locale = 'en' }: { locale?: Locale } = {}) {
  // Russian section (2026-11-15): the same page, its words from aboutPages.ru.ts, and every photo's
  // Russian alt text (the same files).
  const ru = locale === 'ru'
  const page = ru ? FACTORY_PAGE_RU : FACTORY_PAGE
  const trail = [{ name: ru ? 'На производстве' : 'Inside the factory', path: page.path }]
  const gallery = ru ? GALLERY.map((entry) => ({ ...entry, photo: ruPhoto(entry.photo) })) : GALLERY
  const viewerPhotos = ru
    ? gallery.map(({ photo, largest }) => ({
        ...largest,
        srcSet: factoryPhotoImage(photo).srcSet,
        alt: photo.alt,
      }))
    : VIEWER_PHOTOS
  const localPhoto = (slug: string) => (ru ? ruPhoto(factoryPhoto(slug)) : factoryPhoto(slug))
  const policies = ru ? POLICIES_RU : POLICIES

  return (
    <>
      <JsonLd data={factoryPageJsonLd(page, galleryJsonLdPhotos(gallery), locale)} />
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />

      {/*
       * The editorial hero: the words in the column, the stitching floor beside them. The photo
       * is the page's largest paint, so it is eager with `fetchPriority="high"` on the `<img>`
       * (never a preload link: `e2e/perfBudgets.spec.ts` pins one preload per page).
       */}
      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container split-hero">
          <div className="split-hero__words">
            <Breadcrumb trail={trail} locale={locale} />
            <p className="label">{page.label}</p>
            <HeadlineFonts locale={locale} />
            <h1 className="display display--hero hero-legal">
              {page.hero.heading} <span className="serif-accent">{page.hero.accent}</span>
            </h1>
            <p className="site-lede">{page.hero.subtitle}</p>
            <Byline path={page.path} locale={locale} />
          </div>
          <figure className="split-hero__photo factory-hero">
            <picture>
              <source
                type="image/avif"
                media="(max-width: 899px)"
                srcSet={`${heroPhotoSrc('heroTall', tall640, 'avif')} ${tall640}w, ${heroPhotoSrc('heroTall', tall1080, 'avif')} ${tall1080}w`}
                sizes="(max-width: 899px) calc(100vw - 40px)"
                width={tall640}
                height={Math.round(tall640 / HERO_PHOTO.aspect.heroTall)}
              />
              <source
                media="(max-width: 899px)"
                srcSet={`${heroPhotoSrc('heroTall', tall640)} ${tall640}w, ${heroPhotoSrc('heroTall', tall1080)} ${tall1080}w`}
                sizes="(max-width: 899px) calc(100vw - 40px)"
                width={tall640}
                height={Math.round(tall640 / HERO_PHOTO.aspect.heroTall)}
              />
              <source
                type="image/avif"
                srcSet={`${factoryHeroCardSrc(card640, 'avif')} ${card640}w, ${factoryHeroCardSrc(card1080, 'avif')} ${card1080}w, ${factoryHeroCardSrc(card1600, 'avif')} ${card1600}w`}
                sizes={CARD_SIZES}
                width={card640}
                height={Math.round(card640 / FACTORY_HERO_CARD.aspect)}
              />
              {/* A plain <img>: pre-built crops picked by srcSet, as the home hero's note says. */}
              <img
                className="split-hero__img"
                src={factoryHeroCardSrc(card640)}
                srcSet={`${factoryHeroCardSrc(card640)} ${card640}w, ${factoryHeroCardSrc(card1080)} ${card1080}w, ${factoryHeroCardSrc(card1600)} ${card1600}w`}
                sizes={CARD_SIZES}
                width={card640}
                height={Math.round(card640 / FACTORY_HERO_CARD.aspect)}
                alt={ru ? HERO_PHOTO_ALT_RU : HERO_PHOTO.alt}
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            </picture>
            <span className="split-hero__corners" aria-hidden="true" />
          </figure>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <h2 className="display display--section">{page.walkthrough.heading}</h2>
          {/*
           * The walkthrough. An `<ol>` in order at every width. On a wide screen with
           * the site's motion allowed, each stage holds the screen while its photos stay pinned
           * and its words pass, the checkpoint lands like a stamp, and the rail beside the list
           * fills 01 to 05 (about-factory.css, "the walkthrough holds each stage"). The wrapper owns the
           * rail's timeline, which its descendants reach without `timeline-scope`.
           */}
          <div className="factory-walk">
            <span className="factory-walk__rail" aria-hidden="true" />
            <ol className="factory-stages">
              {page.walkthrough.stages.map((stage, index) => (
                <li className="factory-stage" key={stage.title}>
                  <div className="factory-stage__words">
                    <p className="section-number">0{index + 1}</p>
                    <h3 className="factory-stage__title">{stage.title}</h3>
                    <p>{stage.body}</p>
                    <p className="factory-stage__badge">{stage.badge}</p>
                  </div>
                  <div className="factory-stage__photos">
                    {stage.photos.length > 0 ? (
                      stage.photos.map((slug) => {
                        const photo = localPhoto(slug)
                        return (
                          <FactoryFigure
                            key={slug}
                            photo={photo}
                            {...factoryPhotoImage(photo)}
                            sizes={HALF_COLUMN_SIZES}
                          />
                        )
                      })
                    ) : (
                      // Stage 3 has no cutting photo yet (owner, 2026-10-09): a drawn panel, the
                      // blueprint grid with corner marks, until one arrives.
                      <span className="factory-panel" aria-hidden="true" />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <p className="site-lede factory-stages__close">
            {page.walkthrough.close.text}{' '}
            <Link href={page.walkthrough.close.href}>{page.walkthrough.close.linkName}</Link>.
          </p>
          <div className="site-actions">
            {page.walkthrough.policyLinks.map((path) => {
              const policy = policies.find((entry) => entry.path === path)
              if (!policy) return null
              return (
                <Link className="btn btn--ghost" href={policy.path} key={policy.path}>
                  {policy.title} <span aria-hidden="true">→</span>
                </Link>
              )
            })}
          </div>
        </div>
      </section>

      {/* FM1: the five stages, as a decorative row (the stage list above is the real text). */}
      <Marquee words={page.marquee} joiner="→" />

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <h2 className="display display--section">{page.gallery.heading}</h2>
          {/* The sets flow down two columns on wide screens (about-factory.css), so a set of
              one photo no longer leaves half the row empty (owner, 2026-10-26). */}
          <div className="factory-gallery__sets">
            {page.gallery.sets.map((set) => (
              <div
                className={
                  'full' in set
                    ? 'factory-gallery__set factory-gallery__set--full'
                    : 'factory-gallery__set'
                }
                key={set.label}
              >
                <h3 className="factory-gallery__label">{set.label}</h3>
                <div className="factory-gallery__photos">
                  {set.photos.map((slug) => {
                    const at = gallery.findIndex((entry) => entry.slug === slug)
                    const entry = gallery[at]
                    if (!entry) return null
                    return (
                      // Without JavaScript, a link to the largest file; with it, the viewer.
                      <a
                        className="factory-gallery__open"
                        href={entry.largest.src}
                        data-gallery-index={at}
                        data-shape={entry.photo.shape}
                        key={slug}
                      >
                        <FactoryFigure
                          photo={entry.photo}
                          {...factoryPhotoImage(entry.photo, { full: 'full' in set })}
                          sizes={'full' in set ? FULL_COLUMN_SIZES : HALF_COLUMN_SIZES}
                        />
                      </a>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          <FactoryPhotoViewer photos={viewerPhotos} />
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container factory-run">
          <div className="factory-run__words">
            <p className="label">{page.howWeRunIt.label}</p>
            <h2 className="display display--section">{page.howWeRunIt.heading}</h2>
            <p className="display display--section factory-run__stat">{page.howWeRunIt.stat}</p>
            <p className="site-lede">{page.howWeRunIt.statWords}</p>
            <ul className="factory-run__lines">
              {page.howWeRunIt.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {/* "Our story" closes this section; it was a band of its own, one button in about
                310px of paper (site check, impeccable I-04, 2026-10-26). */}
            <div className="site-actions">
              <Link className="btn btn--ghost" href={page.howWeRunIt.link.href}>
                {page.howWeRunIt.link.name} <span aria-hidden="true">→</span>
              </Link>
              <Link className="btn btn--ghost" href={page.crossLink.href}>
                {page.crossLink.name} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <div className="factory-run__photo">
            {(() => {
              const photo = localPhoto('solar-roof')
              return (
                <FactoryFigure
                  photo={photo}
                  {...factoryPhotoImage(photo)}
                  sizes={HALF_COLUMN_SIZES}
                />
              )
            })()}
          </div>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <SiteClosing locale={locale} />
        </div>
      </section>
    </>
  )
}
