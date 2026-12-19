import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import { LinkList, SiteClosing } from './ArticleParts'
import { Byline } from './Byline'
import { Breadcrumb } from './Breadcrumb'
import { factoryPhoto } from './CompanyParts'
import { FactoryFigure, FULL_COLUMN_SIZES, HALF_COLUMN_SIZES } from './FactoryFigure'
import { FactoryPhotoViewer, type ViewerPhoto } from './FactoryPhotoViewer'
import { JsonLd } from './JsonLd'
import { Marquee } from './Marquee'
import { PhotoHero } from './PhotoHero'
import { FACTORY_PAGE } from '../../lib/aboutPages'
import { FACTORY_PAGE_RU } from '../../lib/aboutPages.ru'
import { HERO_PHOTO_ALT_RU, ruPhoto } from '../../lib/factoryPhotos.ru'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import { POLICIES } from '../../lib/policies'
import { POLICIES_RU } from '../../lib/policies.ru'
import { STAGE_FILM, STAGE_FILM_SLOT } from '../../lib/productsFilm'
import {
  FACTORY_PHOTO_ASPECT,
  factoryPhotoImage,
  factoryPhotoSrc,
  factoryPhotoWidths,
  HERO_PHOTO,
  heroPhotoSrc,
} from '../../lib/factoryPhotos'
import {
  breadcrumbTrailJsonLd,
  factoryPageJsonLd,
  type FactoryPagePhoto,
} from '../../lib/structuredData'
import { FloorCall } from './FloorCall'
import { HeadlineFonts } from './HeadlineFonts'
import { StageFilm } from './StageFilm'
import { trustLinksFor } from '../../lib/trustLinks'

/**
 * The /inside-the-factory page, still version (the about-factory build, 2026-10-09). Every word
 * is `FACTORY_PAGE`'s, approved by the owner on 2026-10-09; the photos are the factory photo
 * library; a stage with no photo would show a drawn panel (stage 3's until 2026-12-09). The pinned
 * walkthrough and the gallery's wipes and viewer arrive with the motion phase, inside the site's
 * motion guards — this layout, stacked stages and a plain gallery of links to the largest files,
 * is what every visitor can read with scripting off.
 *
 * ⚠️ NO CAPTIONS (owner, 2026-10-05, confirmed 2026-10-09): the gallery's set labels are
 * headings, and the photo viewer will show only "3 / 9". Alt text stays.
 */

/** The home hero's crops (`HERO_PHOTO`), named for `factoryPhotos.test.ts`'s AVIF-first check. */
const [tall640, tall1080] = HERO_PHOTO.widths.heroTall
const [wide1280] = HERO_PHOTO.widths.heroWide
// Every wide width, read as a list (18 Dec 2026, theme F): the home hero gained 1,440 and 1,600, and
// picking three by position handed a 1,920 px screen the 1,600 file (aboutFactory.spec.ts caught it).
const wide = (format: 'webp' | 'avif') =>
  HERO_PHOTO.widths.heroWide.map((w) => `${heroPhotoSrc('heroWide', w, format)} ${w}w`).join(', ')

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

export function FactoryPage({
  locale = 'en',
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  locale?: Locale
  whatsappNumber?: string
} = {}) {
  // Russian section (2026-11-15): the same page, its words from aboutPages.ru.ts, and every photo's
  // Russian alt text (the same files).
  const ru = locale === 'ru'
  const page = ru ? FACTORY_PAGE_RU : FACTORY_PAGE
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, locale, {
    kind: 'page',
    path: ru ? `/ru${page.path}` : page.path,
  })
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
       * The stitching floor behind the whole hero, as the home page opens (the audit of 28 Nov 2026;
       * the owner: "the image must always be in the full background like at homepage", and keep this
       * photo). The home page's own two crops and their AVIF twins, so a visitor who came from home
       * has the files already. `PhotoHero.tsx` says why it is eager and needs no preload.
       */}
      <PhotoHero
        sources={[
          {
            type: 'image/avif',
            media: '(max-width: 700px)',
            srcSet: `${heroPhotoSrc('heroTall', tall640, 'avif')} ${tall640}w, ${heroPhotoSrc('heroTall', tall1080, 'avif')} ${tall1080}w`,
            width: tall640,
            height: Math.round(tall640 / HERO_PHOTO.aspect.heroTall),
          },
          {
            media: '(max-width: 700px)',
            srcSet: `${heroPhotoSrc('heroTall', tall640)} ${tall640}w, ${heroPhotoSrc('heroTall', tall1080)} ${tall1080}w`,
            width: tall640,
            height: Math.round(tall640 / HERO_PHOTO.aspect.heroTall),
          },
          {
            type: 'image/avif',
            srcSet: wide('avif'),
            width: wide1280,
            height: Math.round(wide1280 / HERO_PHOTO.aspect.heroWide),
          },
        ]}
        image={{
          src: heroPhotoSrc('heroWide', wide1280),
          srcSet: wide('webp'),
          width: wide1280,
          height: Math.round(wide1280 / HERO_PHOTO.aspect.heroWide),
          alt: ru ? HERO_PHOTO_ALT_RU : HERO_PHOTO.alt,
        }}
      >
        <Breadcrumb trail={trail} locale={locale} />
        <p className="label">{page.label}</p>
        <HeadlineFonts locale={locale} />
        <h1 className="display display--hero hero-legal">
          {page.hero.heading} <span className="serif-accent">{page.hero.accent}</span>
        </h1>
        <p className="site-lede">{page.hero.subtitle}</p>
        <Byline path={page.path} locale={locale} />
      </PhotoHero>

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
              {page.walkthrough.stages.map((stage, index) => {
                const isMulti = stage.photos.length > 1
                const photoItems =
                  stage.photos.length > 0 ? (
                    stage.photos.map((slug) => {
                      const photo = localPhoto(slug)
                      // The embroidery film plays in stage 4 in place of its photo (2026-12-09).
                      if (slug === STAGE_FILM_SLOT)
                        return (
                          <StageFilm
                            key={slug}
                            name={STAGE_FILM}
                            photo={photo}
                            sizes={HALF_COLUMN_SIZES}
                          />
                        )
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
                    // A stage with no photo: a drawn panel, the blueprint grid with corner marks
                    // (stage 3's from 2026-10-09 until the owner's cutting photo, 2026-12-09).
                    <span className="factory-panel" aria-hidden="true" />
                  )

                return (
                  <li className="factory-stage" key={stage.title}>
                    <div className="factory-stage__words">
                      <p className="section-number">0{index + 1}</p>
                      <h3 className="factory-stage__title">{stage.title}</h3>
                      <p>{stage.body}</p>
                      <p className="factory-stage__badge">{stage.badge}</p>
                    </div>
                    <div className="factory-stage__media">
                      {isMulti ? (
                        <p className="factory-stage__swipe-cue" aria-hidden="true">
                          {ru
                            ? `${stage.photos.length} фото · листайте →`
                            : `${stage.photos.length} photos · swipe →`}
                        </p>
                      ) : null}
                      {isMulti ? (
                        /* A scroll strip on narrow viewports (about-factory.css) must take keyboard
                           focus and carry a group name (WCAG 2.1.1 / axe scrollable-region-focusable). */
                        <div
                          className="factory-stage__photos"
                          data-multi=""
                          role="group"
                          aria-label={ru ? `Фото: ${stage.title}` : `${stage.title} photos`}
                          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must take focus so a keyboard can scroll it (WCAG 2.1.1)
                          tabIndex={0}
                        >
                          {photoItems}
                        </div>
                      ) : (
                        <div className="factory-stage__photos">{photoItems}</div>
                      )}
                    </div>
                  </li>
                )
              })}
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

      <section className="site-section" id="verification" data-site-reveal>
        <div className="site-container factory-verify" data-facts>
          <p className="label">{page.verification.label}</p>
          <h2 className="display display--section">{page.verification.heading}</h2>
          <p className="site-lede">{page.verification.lead}</p>
          <ol className="factory-verify__checks">
            {page.verification.checks.map((check) => (
              <li className="factory-verify__check" key={check.title}>
                <h3 className="factory-verify__check-title">{check.title}</h3>
                <p>{check.body}</p>
              </li>
            ))}
          </ol>
          <div className="factory-verify__aql">
            <h3 className="factory-verify__aql-heading">{page.verification.sampleAql.heading}</h3>
            <p className="factory-verify__aql-note">{page.verification.sampleAql.note}</p>
            <div
              className="factory-verify__table-wrap"
              role="region"
              aria-label={page.verification.sampleAql.heading}
              // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must take focus so a keyboard can scroll it (WCAG 2.1.1)
              tabIndex={0}
            >
              <table className="factory-verify__table">
                <thead>
                  <tr>
                    <th scope="col">{page.verification.sampleAql.columns.checkpoint}</th>
                    <th scope="col">{page.verification.sampleAql.columns.standard}</th>
                    <th scope="col">{page.verification.sampleAql.columns.outcome}</th>
                  </tr>
                </thead>
                <tbody>
                  {page.verification.sampleAql.rows.map((row) => (
                    <tr key={row.checkpoint}>
                      <th scope="row">{row.checkpoint}</th>
                      <td>{row.standard}</td>
                      <td>{row.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="site-actions">
            {page.verification.links.map((link) => (
              <Link className="btn btn--ghost" href={link.href} key={link.href}>
                {link.name} <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          {/* The floor, offered live before the closing ask (owner, 2026-12-10; `FloorCall.tsx`). */}
          <div className="prose">
            <FloorCall locale={locale} />
          </div>
          <SiteClosing locale={locale} whatsappHref={whatsappHref}>
            <LinkList
              id="more-to-read"
              title={t(locale, 'More to read')}
              links={trustLinksFor(locale)}
            />
          </SiteClosing>
        </div>
      </section>
    </>
  )
}
