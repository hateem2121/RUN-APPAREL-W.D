import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { ExternalContactLink } from './ExternalContactLink'
import { HeadlineFonts } from './HeadlineFonts'
import { IntentLink as Link } from './IntentLink'
import { FACTS, WHAT_WE_ARE, WHAT_WE_MAKE } from '../../lib/companyFacts'
import { WHAT_WE_ARE_RU, WHAT_WE_MAKE_RU } from '../../lib/companyFacts.ru'
import { HERO_PHOTO, heroPhotoSrc } from '../../lib/factoryPhotos'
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
 * The label is the owner's choice of 2026-09-29, researched: a founding year signals quality,
 * and a low first order lowers the risk of asking — "since 1889" plus "start from 50".
 *
 * ⚠️ 1889 IS THE FAMILY'S YEAR, NOT THE COMPANY'S. "Private label manufacturer since 1889" until
 * 2026-10-17 said the company itself was that old; the site's own records say the family began
 * then and company names have changed (`LINEAGE`, `llmsTxt.ts`, and `structuredData.ts`, which
 * leaves out a founding date for exactly this reason). Four of five first-glance readers that day
 * found it odd, and it repeated "private label … manufacturer" from the sentence below. The owner
 * chose "Family-run since 1889" (D45).
 */
const minimum = FACTS.find((fact) => fact.label.startsWith('Minimum'))?.value ?? ''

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
  const [wide1280, wide1920, wide2560] = HERO_PHOTO.widths.heroWide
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
          srcSet={`${heroPhotoSrc('heroWide', wide1280, 'avif')} ${wide1280}w, ${heroPhotoSrc('heroWide', wide1920, 'avif')} ${wide1920}w, ${heroPhotoSrc('heroWide', wide2560, 'avif')} ${wide2560}w`}
          sizes="100vw"
          width={wide1280}
          height={Math.round(wide1280 / HERO_PHOTO.aspect.heroWide)}
        />
        {/* A plain <img>: no `sharp` on Workers, so next/image cannot resize (ProductPoster.tsx measures why); the crops are pre-built files, picked by srcSet. */}
        <img
          className="site-hero__img"
          src={heroPhotoSrc('heroWide', wide1280)}
          srcSet={`${heroPhotoSrc('heroWide', wide1280)} ${wide1280}w, ${heroPhotoSrc('heroWide', wide1920)} ${wide1920}w, ${heroPhotoSrc('heroWide', wide2560)} ${wide2560}w`}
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
        {/*
          ONE SENTENCE IN TWO HALVES (VA-43, 2026-10-02): the dot between them is its own span so
          a phone can drop it and give the second half a line (site.css). The text, spaces
          included, is exactly what it was: `HomeHero.test.ts` holds it.
        */}
        {ru ? (
          <p className="label">
            [ Семейное производство с 1889 года<span className="label__dot"> · </span>
            <span className="label__tail">Заказ от {minimum} шт. на модель ]</span>
          </p>
        ) : (
          <p className="label">
            [ Family-run since 1889<span className="label__dot"> · </span>
            <span className="label__tail">Start from {minimum} pieces per style ]</span>
          </p>
        )}
        {/* `hero-home`: preloaded no-swap optional headline fonts, so mobile never shifts (site.css, HeadlineFonts.tsx). */}
        <HeadlineFonts locale={locale} />
        {ru ? (
          <h1 className="display display--hero hero-home">
            Шьём на заказ. <span className="serif-accent">Шьём на совесть.</span>
          </h1>
        ) : (
          <h1 className="display display--hero hero-home">
            Made to order. <span className="serif-accent">Made&nbsp;properly.</span>
          </h1>
        )}
        {/* The definition every profile opens with (owner, 2026-10-11); `HomeHero.test.ts` holds it. */}
        {ru ? (
          <p className="site-lede">
            RUN APPAREL — {WHAT_WE_ARE_RU}: {WHAT_WE_MAKE_RU} — на заказ для брендов, команд и
            организаций, которые идут только вперёд.
          </p>
        ) : (
          <p className="site-lede">
            RUN APPAREL is a {WHAT_WE_ARE}: {WHAT_WE_MAKE}, made to order for the brands, teams and
            organizations that never look back.
          </p>
        )}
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
      </div>
    </section>
  )
}
