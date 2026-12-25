import { buildViewerPath, GARMENT_PATH_PREFIX, RU_GARMENT_PATH_PREFIX } from '@run-apparel/shared'
import { cardImage } from '../../lib/cardImage'
import { GARMENT_TYPE_RU } from '../../lib/garmentTypes.ru'
import type { GuideLive } from '../../lib/guides'
import { garmentColour, productPictureAltRu } from '../../lib/i18n/garmentColour'
import type { Locale } from '../../lib/locale'
import type { ProductCard } from '../../lib/projectPublic'
import { HERO_PICTURE_SIZES } from './FamilyHeroPicture'
import { HeroGarment } from './HeroGarment'
import { ProductPoster } from './ProductPoster'

/**
 * A reference garment turning in live 3D inside a guide, under the heading of the section whose
 * words name what it shows (owner, 10 Dec 2026: the site's live 3D garment in the fabrics guide and
 * the 3D reference guide). `GuideSection.live` in guides.ts picks the garment.
 *
 * ⚠️ IT IS THE BUYER PAGES' GARMENT, NOT A NEW VIEWER. The still is the garment's own picture,
 * drawn by the server (`ProductPoster`, lazy: a guide's sections start below the first screen), and
 * the 3D is `HeroGarment` laid over it, exactly as `FamilyHeroPicture` lays it. So everything
 * `HeroGarment.tsx` and `LiveGarment.tsx` promise holds here too, unchanged:
 *   - NOT ONE BYTE OF 3D BEFORE THE VISITOR MOVES. `HeroGarment` loads `LiveGarment` with `lazy`
 *     only after a pointer, wheel, scroll, key or touch; `LiveGarment` then waits until the frame is
 *     within a screen of view, and a data-saving or 2G connection gets "Turn it in 3D" instead.
 *     This file must never import `LiveGarment` itself: a static import puts model-viewer's loader
 *     in the guide's own script (`GuideLiveGarment.test.ts` walks the imports and fails it).
 *   - Every way the 3D can fail (no WebGL, a 404, no JavaScript, automation, reduced data) leaves
 *     the still, which is what a guide showed before.
 *
 * A garment the catalogue no longer holds, or one with no picture, draws nothing, as the guides'
 * garment links leave out a garment they cannot find (`GuideGarmentsSection`); one with no model
 * keeps its still. The caption names the garment,
 * linked to its default colour's page (a plain anchor: the viewer Worker draws garment pages, not
 * Next), then its type and the section's `shows`, as the garment links at a guide's end read.
 */
/**
 * The catalogue card a guide's live garment draws from, or null when there is nothing to draw. No
 * still, no figure: the still is the fallback for every way the 3D can fail, so a garment without
 * one would leave an empty box. `GuidePage` asks this too, so a section whose garment is missing is
 * laid out as a plain section, not as a heading column with nothing in it (CI's database has no
 * r-afp: the empty column read as a photo in `e2e/guides.spec.ts`, 10 Dec 2026).
 */
export function liveGarmentCard(
  live: GuideLive,
  cards: readonly ProductCard[],
): (ProductCard & { defaultColourSlug: string; posterUrl: string }) | null {
  const card = cards.find((entry) => entry.slug === live.slug)
  return card?.defaultColourSlug && card.posterUrl
    ? (card as ProductCard & { defaultColourSlug: string; posterUrl: string })
    : null
}

export function GuideLiveGarment({
  live,
  cards,
  locale = 'en',
}: {
  live: GuideLive
  cards: readonly ProductCard[]
  locale?: Locale
}) {
  const card = liveGarmentCard(live, cards)
  if (!card) return null
  const image = cardImage(card.posterUrl)
  const type =
    locale === 'ru' && card.garmentType
      ? (GARMENT_TYPE_RU[card.garmentType] ?? card.garmentType)
      : card.garmentType
  const detail = [type, live.shows].filter(Boolean).join(' · ')
  const defaultColour =
    card.colours.find((entry) => entry.slug === card.defaultColourSlug) ?? card.colours[0]
  const colourName = defaultColour?.name.trim() || card.colourNames[0]?.trim() || ''
  const posterAlt =
    locale === 'ru'
      ? colourName
        ? defaultColour?.image
          ? productPictureAltRu(
              card.productName,
              colourName,
              defaultColour.image.kind,
              card.garmentType,
            )
          : garmentColour(card.productName, colourName, true, card.garmentType)
        : card.productName
      : card.posterAlt
  return (
    <figure className="photo-figure guide-live" data-guide-live={card.slug}>
      {/* The frame is 4:5 and holds its size before a byte arrives (site.css, `.guide-live__frame`),
          so nothing moves when the still or the 3D lands. */}
      <span className="guide-live__frame">
        <ProductPoster
          src={image.src}
          srcSet={image.srcSet}
          sizes={image.srcSet ? HERO_PICTURE_SIZES : undefined}
          alt={posterAlt}
        />
        {card.model ? <HeroGarment model={card.model} label={card.productName} /> : null}
      </span>
      <figcaption className="guide-live__caption">
        <a
          className="guide-live__link"
          href={buildViewerPath(
            card.slug,
            card.defaultColourSlug,
            locale === 'ru' ? RU_GARMENT_PATH_PREFIX : GARMENT_PATH_PREFIX,
          )}
        >
          {card.productName}
        </a>
        {detail ? <span className="guide-live__detail">{detail}</span> : null}
      </figcaption>
    </figure>
  )
}
