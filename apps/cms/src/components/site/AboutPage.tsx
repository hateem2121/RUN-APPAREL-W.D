import { logosFor, markBox } from '@run-apparel/shared'
import { LinkList } from './ArticleParts'
import { Breadcrumb } from './Breadcrumb'
import { Byline } from './Byline'
import { IntentLink as Link } from './IntentLink'
import { JsonLd } from './JsonLd'
import { ABOUT_PAGE } from '../../lib/aboutPages'
import { ABOUT_PAGE_RU } from '../../lib/aboutPages.ru'
import { CERTIFICATION_LINES, CERTIFICATION_PROMISE } from '../../lib/companyFacts'
import { CERTIFICATION_LINES_RU, CERTIFICATION_PROMISE_RU } from '../../lib/companyFacts.ru'
import {
  ABOUT_HERO_PHOTO,
  aboutHeroSrc,
  FACTORY_PHOTOS,
  factoryPhotoImage,
  type HeroShape,
  MAKE_PICTURE_ASPECT,
  MAKE_PICTURE_WIDTHS,
  WHOLE_PHOTOS,
  wholePhotoImage,
} from '../../lib/factoryPhotos'
import { ABOUT_HERO_PHOTO_ALT_RU, ruPhoto } from '../../lib/factoryPhotos.ru'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import { aboutPageJsonLd, aboutPersonJsonLd, breadcrumbTrailJsonLd } from '../../lib/structuredData'
import { trustLinksFor } from '../../lib/trustLinks'

/**
 * The /about page, version A (owner, 2026-12-24, picked from a demo of three beside the page of that
 * day; DECISIONS-BETA-WEBSITE D66). Every word is `ABOUT_PAGE`'s, each shown to him old beside new.
 *
 * ⚠️ NOTHING HERE HOLDS THE SCREEN STILL OR SLIDES WORDS SIDEWAYS. Until that day the hero stuck for
 * 150svh while its headline, its lede and its only button slid off the screen, and the timeline stuck
 * for 200svh while its text ran past both edges: at 1440x900, 11 lines of text were cut off and 7 of 18
 * screens were more than half empty (measured on the live page). The owner called it "broken while
 * scrolling". `e2e/aboutScroll.spec.ts` scrolls the page at five sizes and fails on either.
 *
 * ⚠️ EACH NUMBER STANDS UNDER THE PHOTO OF THE THING IT COUNTS, and the family is told once, a person at
 * a time. A server component: complete without scripting.
 */

/**
 * HOW WIDE EACH PICTURE IS PAINTED, not how wide its box is: a picture that covers a box flatter than
 * itself is painted at the box's width, one that covers a taller box at the box's height times its own
 * shape. The heights are about-factory.css's. `e2e/aboutScroll.spec.ts` measures every picture at 1x
 * and 2x and fails on one that is stretched while a wider file exists.
 */
const HERO_SIZES = {
  heroWide:
    '(min-width: 900px) max(100vw, min(250vh - 825px, 1900px)), max(100vw, min(250vh - 1075px, 1050px))',
  heroTall: 'max(100vw, min(100vh - 430px, 420px))',
} as const satisfies Record<HeroShape, string>

const FLOOR_SIZES: Readonly<Record<string, string>> = {
  'whole-stitching': '(min-width: 900px) clamp(650px, 65vw, 1015px), 122vw',
  'sewing-machine': '(min-width: 900px) clamp(512px, 51.2vw, 800px), 72vw',
  cutting: '(min-width: 900px) clamp(352px, 32vw, 528px), 72vw',
  packing: '(min-width: 900px) clamp(270px, 30vw, 480px), 45vw',
  'solar-roof': '(min-width: 900px) clamp(352px, 32vw, 528px), 72vw',
}

const GENERATION_SIZES: Readonly<Record<string, string>> = {
  'portrait-ghafuree':
    '(min-width: 1920px) 350px, (min-width: 1000px) 23vw, (min-width: 720px) 45vw, 90vw',
  'portrait-sandal':
    '(min-width: 1920px) 584px, (min-width: 1000px) 37vw, (min-width: 720px) 74vw, 120vw',
  'works-front-tall':
    '(min-width: 1920px) 438px, (min-width: 1000px) 28vw, (min-width: 720px) 56vw, 90vw',
  showroom: '(min-width: 1920px) 700px, (min-width: 1000px) 44vw, (min-width: 720px) 88vw, 144vw',
}

/** The area each certificate mark is drawn at: a 44px square's, as on the home page's slab. */
const MARK_AREA_HERE = 44 * 44

type Picture = {
  src: string
  srcSet: string
  width: number
  height: number
  alt: string
  caption?: string
}

/** A register photo by its slug, whole or cut, with its words in the page's language. */
function pictureOf(slug: string, ru: boolean): Picture {
  // The hero's square crop again, over the third generation: there its words name the building.
  if (slug === 'works-front-tall') {
    const [width] = ABOUT_HERO_PHOTO.widths.heroTall
    return {
      src: aboutHeroSrc('heroTall', width),
      srcSet: ABOUT_HERO_PHOTO.widths.heroTall
        .map((w) => `${aboutHeroSrc('heroTall', w)} ${w}w`)
        .join(', '),
      width,
      height: Math.round(width / ABOUT_HERO_PHOTO.aspect.heroTall),
      alt: pictureOf('exterior', ru).caption ?? '',
    }
  }
  const whole = WHOLE_PHOTOS.find((photo) => photo.slug === slug)
  if (whole) {
    const { sizes: _stage, ...image } = wholePhotoImage(whole)
    return { ...image, alt: (ru ? ruPhoto(whole) : whole).alt }
  }
  const cut = FACTORY_PHOTOS.find((photo) => photo.slug === slug)
  if (!cut) throw new Error(`AboutPage: no photo "${slug}" in factoryPhotos.ts`)
  const { alt, caption } = ru ? ruPhoto(cut) : cut
  return { ...factoryPhotoImage(cut), alt, caption }
}

/** One photo below the first screen: lazy, sized, on a ground of its own until it arrives. */
function Photo({
  picture: { src, srcSet, width, height, alt },
  sizes,
}: {
  picture: Picture
  sizes: string
}) {
  return (
    <picture className="about-picture">
      {/* Every photo of this page has an AVIF twin of each file (`ABOUT_AVIF` in the build script). */}
      <source type="image/avif" srcSet={srcSet.replaceAll('.webp', '.avif')} sizes={sizes} />
      {/* A plain <img>: pre-built files picked by srcSet, as the hero's note says. */}
      <img
        className="about-photo"
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        width={width}
        height={height}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
    </picture>
  )
}

/** "Lead a, b and c." with each name a link. */
function LinkedList({
  words: { lead, links, close },
  ru,
}: {
  words: {
    readonly lead: string
    readonly links: readonly { readonly name: string; readonly href: string }[]
    readonly close: string
  }
  ru: boolean
}) {
  const linked = links.slice(0, -1)
  const last = links[links.length - 1]
  return (
    <>
      {lead}{' '}
      {linked.map((link, i) => (
        <span key={link.href}>
          <Link href={link.href}>{link.name}</Link>
          {i < linked.length - 1 || !ru ? ', ' : ' '}
        </span>
      ))}
      {last ? (
        <>
          {ru ? 'и' : 'and'} <Link href={last.href}>{last.name}</Link>
        </>
      ) : null}
      {close}
    </>
  )
}

export function AboutPage({ locale = 'en' }: { locale?: Locale } = {}) {
  // Russian section (2026-11-15): the same page, its words from aboutPages.ru.ts.
  const ru = locale === 'ru'
  const page = ru ? ABOUT_PAGE_RU : ABOUT_PAGE
  const trail = [{ name: ru ? 'О компании' : 'About', path: page.path }]
  const heroSet = (shape: HeroShape, format: 'webp' | 'avif') =>
    ABOUT_HERO_PHOTO.widths[shape].map((w) => `${aboutHeroSrc(shape, w, format)} ${w}w`).join(', ')
  const heroSize = (shape: HeroShape) => {
    const [width] = ABOUT_HERO_PHOTO.widths[shape]
    return { width, height: Math.round(width / ABOUT_HERO_PHOTO.aspect[shape]) }
  }
  const { run, balls } = page.people

  return (
    <>
      <JsonLd data={aboutPageJsonLd(page, locale)} />
      <JsonLd data={aboutPersonJsonLd(locale)} />
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />

      {/* The words on paper, the works under them (on a phone, between them): no word lies on a picture. */}
      <section className="site-hero about-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="about-hero__words">
          <Breadcrumb trail={trail} locale={locale} />
          <h1 className="display display--hero about-hero__heading">
            <span className="about-hero__part">{page.hero.partLeft}</span>{' '}
            <span className="about-hero__part">
              {page.hero.partRight} <span className="serif-accent">{page.hero.accent}</span>
            </span>
          </h1>
        </div>
        <div className="about-hero__side">
          <p className="site-lede">{page.hero.subtitle}</p>
          <div className="site-actions">
            <Link className="btn btn--primary" href="/contact#inquiry">
              {t(locale, 'Start a conversation')}
            </Link>
            <Link className="btn btn--ghost" href={page.crossLink.href}>
              {page.crossLink.name} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <picture className="about-hero__photo">
          <source
            type="image/avif"
            media="(max-width: 700px)"
            srcSet={heroSet('heroTall', 'avif')}
            sizes={HERO_SIZES.heroTall}
            {...heroSize('heroTall')}
          />
          <source
            media="(max-width: 700px)"
            srcSet={heroSet('heroTall', 'webp')}
            sizes={HERO_SIZES.heroTall}
            {...heroSize('heroTall')}
          />
          <source
            type="image/avif"
            srcSet={heroSet('heroWide', 'avif')}
            sizes={HERO_SIZES.heroWide}
          />
          {/* A plain <img>: pre-built crops picked by srcSet, as the home hero's note says. */}
          <img
            className="about-photo"
            src={aboutHeroSrc('heroWide', heroSize('heroWide').width)}
            srcSet={heroSet('heroWide', 'webp')}
            sizes={HERO_SIZES.heroWide}
            {...heroSize('heroWide')}
            alt={ru ? ABOUT_HERO_PHOTO_ALT_RU : ABOUT_HERO_PHOTO.alt}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        </picture>
      </section>

      {/* The answer, large, with its byline beside it, as on the guides, policies and careers. */}
      <section className="site-section" data-site-reveal>
        <div className="site-container about-intro">
          <p className="about-lead">{page.quickAnswer}</p>
          <Byline path={page.path} locale={locale} />
        </div>
      </section>

      <section className="site-section about-section--joined" data-site-reveal>
        <div className="site-container">
          <div className="section-head">
            <h2 className="display display--section">{page.floor.heading}</h2>
            <p className="site-lede">{page.floor.body}</p>
          </div>
          <div className="about-floor">
            {page.floor.figures.map(({ photo, value, words }) => (
              <figure className="about-floor__item" key={photo}>
                <Photo picture={pictureOf(photo, ru)} sizes={FLOOR_SIZES[photo] ?? '100vw'} />
                <figcaption className="about-floor__fact">
                  <strong className="display display--section">{value}</strong> <span>{words}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <div className="section-head">
            <h2 className="display display--section">{page.people.heading}</h2>
            <p className="site-lede">{page.people.lead}</p>
          </div>
          <ol className="about-family">
            {page.people.generations.map((step) => {
              const picture = pictureOf(step.photo, ru)
              const note = 'note' in step ? step.note : undefined
              return (
                <li
                  className="about-family__step"
                  key={step.generation}
                  id={'id' in step ? step.id : undefined}
                >
                  <div className="about-family__photo" data-photo={step.photo}>
                    <Photo picture={picture} sizes={GENERATION_SIZES[step.photo] ?? '100vw'} />
                    {note ? <p className="about-note">{note}</p> : null}
                  </div>
                  <p className="about-family__generation">{step.generation}</p>
                  <h3 className="about-family__name">{step.name}</h3>
                  <dl className="about-years">
                    {step.years.map(({ year, body }) => (
                      <div key={year}>
                        <dt>{year}</dt>
                        <dd>{body}</dd>
                      </div>
                    ))}
                  </dl>
                  {'scope' in step && step.scope ? (
                    <p className="about-family__scope">{step.scope}</p>
                  ) : null}
                </li>
              )
            })}
          </ol>
          <p className="about-run">
            {run.before} <Link href={run.link.href}>{run.link.name}</Link>
            {run.after.startsWith(',') ? run.after : ` ${run.after}`}
          </p>
          <div className="about-balls">
            <div className="about-balls__old">
              <Photo
                picture={pictureOf('whole-old-ball', ru)}
                sizes="(min-width: 900px) clamp(270px, 26vw, 390px), 49vw"
              />
              <p className="about-note">{balls.note}</p>
            </div>
            <Photo
              picture={pictureOf('whole-ball-stitching', ru)}
              sizes="(min-width: 1920px) 728px, (min-width: 900px) 46vw, 62vw"
            />
            <p className="about-balls__words">{balls.body}</p>
          </div>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <div className="section-head">
            <h2 className="display display--section">{page.whatWeMake.heading}</h2>
            <p className="site-lede">{page.whatWeMake.lead}</p>
          </div>
          <ul className="about-makes">
            {page.whatWeMake.links.map(({ name, href, id }) => {
              const file = (width: number, format: string) =>
                `/factory/make-${id}-${width}.${format} ${width}w`
              const [small] = MAKE_PICTURE_WIDTHS
              return (
                <li key={href}>
                  <Link className="about-makes__link" href={href}>
                    <picture>
                      <source
                        type="image/avif"
                        srcSet={MAKE_PICTURE_WIDTHS.map((w) => file(w, 'avif')).join(', ')}
                        sizes="200px"
                      />
                      {/* The link's words name it, so the garment is decoration to a screen reader. */}
                      <img
                        src={`/factory/make-${id}-${small}.webp`}
                        srcSet={MAKE_PICTURE_WIDTHS.map((w) => file(w, 'webp')).join(', ')}
                        sizes="200px"
                        width={small}
                        height={small / MAKE_PICTURE_ASPECT}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    </picture>
                    {name}
                  </Link>
                </li>
              )
            })}
          </ul>
          <p className="about-makes__more">
            {page.whatWeMake.also.lead}{' '}
            <Link href={page.whatWeMake.also.link.href}>{page.whatWeMake.also.link.name}</Link>.{' '}
            <LinkedList words={page.linePages} ru={ru} />
          </p>
        </div>
      </section>

      {/*
       * On ink in both themes, because the bodies' marks are drawn for a dark ground (the home page's
       * slab). `[data-facts]`: the lines are names (SEDEX, OEKO-TEX, the SECP), so the readability
       * test skips them; they are the `companyFacts.ts` constants every page draws.
       */}
      <section className="about-check">
        <div className="about-check__words">
          <h2 className="display display--section">{page.certificates.heading}</h2>
          <div data-facts>
            <ul className="about-cert">
              {(ru ? CERTIFICATION_LINES_RU : CERTIFICATION_LINES).map((line) => {
                const marks = logosFor(line)
                return (
                  <li key={line}>
                    <div className="about-cert__marks">
                      {marks.map((logo) => (
                        // biome-ignore lint/performance/noImgElement: a small SVG served as it is.
                        <img
                          key={logo.slug}
                          src={logo.src}
                          alt={logo.alt}
                          {...markBox(logo, MARK_AREA_HERE)}
                          loading="lazy"
                          decoding="async"
                        />
                      ))}
                      {/* A regulator, so its name and never its emblem (standardsLogos.ts). */}
                      {marks.length === 0 ? <span className="about-cert__name">SECP</span> : null}
                    </div>
                    <p>{line}</p>
                  </li>
                )
              })}
            </ul>
            <p className="about-cert__promise">
              {ru ? CERTIFICATION_PROMISE_RU : CERTIFICATION_PROMISE}
            </p>
          </div>
        </div>
        <Photo
          picture={pictureOf('whole-lab', ru)}
          sizes="(min-width: 1280px) max(50vw, 1200px), (min-width: 900px) 1500px, 119vw"
        />
      </section>

      {/* Our days drawn solid, the buyer's dotted, and the lighter half the weeks an order can vary. */}
      <section className="site-section about-close" data-site-reveal>
        <div className="site-container">
          <div className="section-head">
            <h2 className="display display--section">{page.order.heading}</h2>
            <p className="site-lede">{page.order.lead}</p>
          </div>
          <ol className="about-order">
            {page.order.steps.map(({ title, body }) => (
              <li className="about-order__step" key={title}>
                <h3 className="about-order__title">{title}</h3>
                {body ? <p>{body}</p> : null}
              </li>
            ))}
          </ol>
          <div className="site-actions">
            <Link className="btn btn--primary" href="/contact#inquiry">
              {t(locale, 'Start a conversation')}
            </Link>
          </div>
          <LinkList
            id="more-to-read"
            title={t(locale, 'More to read')}
            links={trustLinksFor(locale)}
          />
        </div>
      </section>
    </>
  )
}
