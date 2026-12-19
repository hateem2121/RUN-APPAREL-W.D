import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { ExternalContactLink } from './ExternalContactLink'
import { HeadlineFonts } from './HeadlineFonts'
import { IntentLink as Link } from './IntentLink'
import { WHAT_WE_ARE, WHAT_WE_MAKE } from '../../lib/companyFacts'
import { WHAT_WE_ARE_RU, WHAT_WE_MAKE_RU } from '../../lib/companyFacts.ru'
import { HERO_PHOTO, heroPhotoSrc } from '../../lib/factoryPhotos'
import { heroFacts } from '../../lib/heroFacts'
import { HERO_PHOTO_ALT_RU } from '../../lib/factoryPhotos.ru'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'

/**
 * The home page's first screen, over the stitching floor (owner, 2026-09-29: "Factory photo").
 *
 * ⚠️ THE HERO IS SET IN THE DARK SCHEME, WHATEVER THE PAGE'S THEME. `.site-hero--photo` carries
 * `color-scheme: dark`, so every `light-dark()` token inside it resolves to its dark value —
 * paper-white text and the volt headline over an ink wash — in both themes, with no colour
 * the palette does not already have. Light-theme ink text over a photograph would need its own
 * contrast work per photo; this needs none.
 *
 * ⚠️ THE PHOTO IS THE PAGE'S LARGEST PAINT, so it is eager with `fetchPriority="high"` on the
 * `<img>` (never a `<link rel=preload>`: `e2e/perfBudgets.spec.ts` pins one preload per page).
 * Two crops: 4:5 for phones, 16:9 for everything wider (`lib/factoryPhotos.ts`).
 *
 * ⚠️ THE FIRST SCREEN SAYS WHAT THE COMPANY IS, IN PLAIN WORDS, AND FOUR FACTS (owner, 2026-12-17,
 * visual audit theme I). In 10 buyer searches that day wear-run.com did not appear, while the
 * Sialkot makers that did put "manufacturer" with the product and the place in their headline and
 * showed three or four numbers on their first screen. The slogan stays the headline; under it a
 * plain line says the definition every profile opens with (`WHAT_WE_ARE`), the paragraph no longer
 * repeats it, and the four facts follow (`heroFacts.ts`). Until then a 10px bracket label above the
 * headline said "Family-run since 1889 · Start from 50 pieces per style" (D45, VA-43); the owner
 * took it off the home page that day, because the facts row says both, each once.
 *
 * Their look (`.hero-plain`, `.hero-facts` in site-home-hero.css): readable sizes from the scale, the line and
 * each figure at 18px (`--text-card-title`) and the words at 15px (`--text-sm`), against the label's
 * 10px; Apple's HIG puts 11pt as the least on a phone. `--text`, never `--muted`: over the photo's
 * wash `--muted` is about 3.4:1, under AA. The words keep 1.3 lines, not the body's 1.55, because at
 * 1.55 the Russian row ran under the cookie card on a 360 x 640 phone. Two by two on a phone, one row
 * from 48rem (`e2e/homeFirstScreen.spec.ts` measures both, from 360 x 640 to 1440 x 900).
 */
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function HomeHero({
  locale = 'en',
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  locale?: Locale
  whatsappNumber?: string
} = {}) {
  // Russian section (2026-11-15): the same hero, the same figures, in Russian.
  const ru = locale === 'ru'
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, locale, { kind: 'general' })
  const [tall640, tall1080] = HERO_PHOTO.widths.heroTall
  const [wide1280] = HERO_PHOTO.widths.heroWide
  // Every wide width the page has, 1,440 and 1,600 among them since 18 Dec 2026 (theme F): a laptop
  // 1,281-1,600 px wide at 1x took the 1,920 file, 114 KB where 79 KB covers 1,440 px.
  const wide = (format: 'webp' | 'avif') =>
    HERO_PHOTO.widths.heroWide.map((w) => `${heroPhotoSrc('heroWide', w, format)} ${w}w`).join(', ')
  return (
    <section className="site-hero site-hero--photo">
      <picture className="site-hero__photo">
        <source
          type="image/avif"
          media="(max-width: 700px)"
          srcSet={`${heroPhotoSrc('heroTall', tall640, 'avif')} ${tall640}w, ${heroPhotoSrc('heroTall', tall1080, 'avif')} ${tall1080}w`}
          sizes="100vw"
          width={tall640}
          height={Math.round(tall640 / HERO_PHOTO.aspect.heroTall)}
        />
        <source
          media="(max-width: 700px)"
          srcSet={`${heroPhotoSrc('heroTall', tall640)} ${tall640}w, ${heroPhotoSrc('heroTall', tall1080)} ${tall1080}w`}
          sizes="100vw"
          width={tall640}
          height={Math.round(tall640 / HERO_PHOTO.aspect.heroTall)}
        />
        {/* The wide crops in AVIF too (4 Nov 2026): 13-35% lighter than the WebP at the same SSIM. */}
        <source
          type="image/avif"
          srcSet={wide('avif')}
          sizes="100vw"
          width={wide1280}
          height={Math.round(wide1280 / HERO_PHOTO.aspect.heroWide)}
        />
        {/* A plain <img>: no `sharp` on Workers, so next/image cannot resize (ProductPoster.tsx measures why); the crops are pre-built files, picked by srcSet. */}
        <img
          className="site-hero__img"
          src={heroPhotoSrc('heroWide', wide1280)}
          srcSet={wide('webp')}
          sizes="100vw"
          width={wide1280}
          height={Math.round(wide1280 / HERO_PHOTO.aspect.heroWide)}
          alt={ru ? HERO_PHOTO_ALT_RU : HERO_PHOTO.alt}
          loading="eager"
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      <div className="blueprint site-hero__grid" aria-hidden="true" />
      <div className="site-container">
        {/* `hero-home`: preloaded no-swap optional headline fonts, so mobile never shifts (site.css, HeadlineFonts.tsx). */}
        <HeadlineFonts locale={locale} />
        {ru ? (
          <h1 className="display display--hero hero-home">
            Шьём на заказ. <span className="serif-accent">шьём на совесть.</span>
          </h1>
        ) : (
          <h1 className="display display--hero hero-home">
            Made to order. <span className="serif-accent">made&nbsp;properly.</span>
          </h1>
        )}
        {/* The definition every profile opens with (owner, 2026-10-11), as its own plain line since 2026-12-17. */}
        <p className="hero-plain">
          {ru ? `${capitalized(WHAT_WE_ARE_RU)}.` : `${capitalized(WHAT_WE_ARE)}.`}
        </p>
        <ul className="hero-facts">
          {heroFacts(locale).map((fact) => (
            <li className="hero-facts__item" key={fact.value}>
              <span className="hero-facts__value">{fact.value}</span>{' '}
              <span className="hero-facts__label">{fact.label}</span>
            </li>
          ))}
        </ul>
        {/* The buttons before the paragraph (owner, 18 Dec 2026): after it, on a phone they sat behind the cookie card. */}
        <div className="site-actions">
          <Link className="btn btn--primary" href="/contact#inquiry">
            {ru ? t('ru', 'Start a conversation') : 'Start a conversation'}
          </Link>
          <Link className="btn btn--ghost" href="/products">
            {ru ? t('ru', 'See products in 3D') : 'See products in 3D'}
          </Link>
          <ExternalContactLink
            className="btn btn--ghost"
            href={whatsappHref}
            place="hero"
            locale={locale}
          >
            {t(locale, 'WhatsApp us')}
          </ExternalContactLink>
        </div>
        {ru ? (
          <p className="site-lede">
            {capitalized(WHAT_WE_MAKE_RU)} — на заказ для брендов, команд и организаций, которые
            идут только вперёд.
          </p>
        ) : (
          <p className="site-lede">
            {capitalized(WHAT_WE_MAKE)}, made to order for the brands, teams and organizations that
            never look back.
          </p>
        )}
      </div>
    </section>
  )
}
