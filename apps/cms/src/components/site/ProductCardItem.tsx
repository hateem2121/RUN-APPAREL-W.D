import { nameSegments } from '../../lib/cardName'
import type { CatalogCardMeta } from '../../lib/catalogFilter'
import type { ProductCard } from '../../lib/content'
import { FAMILY_NAMES_RU } from '../../lib/families.ru'
import { garmentKind } from '../../lib/garmentKind'
import { resolveLocalizedText } from '../../lib/i18n/langAttr'
import type { Locale } from '../../lib/locale'
import { russianDescription } from '../../lib/productDescriptions.ru'
import { garmentPagesFor } from '../../lib/seo'
import type { SportPlace } from '../../lib/sports'
import { CardGallery } from './CardGallery'
import { ViewerCue } from './ViewerCue'

/**
 * One garment card: its pictures, its name, its code and where the link goes.
 *
 * Moved out of `(frontend)/products/page.tsx` on 2026-09-30, unchanged, when the buyer
 * pages began showing the same cards; a Next page file may export only the page, so a card
 * two pages share has to live here.
 *
 * The pictures, dots and link live in `CardGallery` (a client component, for the dots);
 * the text below is still rendered here and handed to it as children.
 *
 * ⚠️ EACH CARD IS A TICKET SINCE POLISH D3b (2026-10-05; the owner's D3, X9 and M1). The front is the
 * picture, the name and the dots; the code, the description and "Opens the 3D viewer" wait in
 * `.product-card__more` until a pointer rests on the card or the keyboard reaches it, from 560px.
 * A phone always shows the sideways ticket with only the name and the dots. site.css ("The product
 * tickets") has the geometry; `TicketDismiss.tsx` closes an open one on Escape.
 *
 * ⚠️ `index` DECIDES WHICH PICTURE LOADS FIRST: card 0 is fetched eagerly at high priority
 * (`e2e/composition.spec.ts`, IM-05). That is right for the gallery, whose first card is on
 * the first screen. A page whose cards start lower down passes `index + 1`, so none of them
 * competes with the headline.
 *
 * `heading` keeps the outline honest: `h2` where the cards hang off the page's `h1`, `h3`
 * where they sit under a section heading.
 *
 * The name's hyphenated words (V-NECK, ZIP-UP) are each held in one piece, so a two-up phone card
 * never ends a line on "V-" (`lib/cardName.ts`, owner's call 2026-10-02). The words read exactly as
 * before: the spans add no characters, and the heading's text is the name.
 *
 * `place`: on a page with sport buttons (polish S7), the card's sport and its place among that
 * sport's cards, which site.css reads while one sport is shown (`lib/sports.ts`).
 */
export function ProductCardItem({
  product,
  index,
  belowHero,
  heading: Heading = 'h2',
  place,
  catalogMeta,
  locale = 'en',
}: {
  product: ProductCard
  index: number
  /** Cards sit below a full-bleed hero, so every card poster loads lazily behind the hero still. */
  belowHero?: boolean
  heading?: 'h2' | 'h3'
  place?: SportPlace
  /** Normalized search + facet metadata emitted on `/products` for `CatalogFilterBar`. */
  catalogMeta?: CatalogCardMeta
  /** Russian section (2026-11-15): the family name and the cue in Russian; the CMS words stay. */
  locale?: Locale
}) {
  const category = resolveLocalizedText(
    locale,
    product.category ?? '',
    product.category ? FAMILY_NAMES_RU[product.category] : undefined,
  )
  // The approved Russian (2026-11-21), only while it still translates the CMS's English exactly.
  const description = resolveLocalizedText(
    locale,
    product.shortDescription ?? '',
    russianDescription(product.slug, product.shortDescription),
  )
  const kind = garmentKind(product, locale)
  return (
    <li
      className="product-card"
      data-sport={place?.sport ?? undefined}
      data-cut={place?.cut.length ? place.cut.join(' ') : undefined}
      data-lie={place?.lie ? '' : undefined}
      data-catalog-card={catalogMeta ? '' : undefined}
      data-catalog-search={catalogMeta?.searchText}
      data-catalog-sport={catalogMeta ? (catalogMeta.sport ?? '') : undefined}
      data-catalog-audience={catalogMeta?.audience}
    >
      <CardGallery
        productSlug={product.slug}
        productName={product.productName}
        garmentType={product.garmentType}
        garmentPages={garmentPagesFor(locale)}
        colours={product.colours}
        index={index}
        belowHero={belowHero}
        quotable={catalogMeta !== undefined}
      >
        <div className="product-card__body">
          <Heading className="product-card__name" translate="no">
            {nameSegments(product.productName).map((part) =>
              part.whole ? (
                <span key={part.at} className="product-card__word">
                  {part.text}
                </span>
              ) : (
                part.text
              ),
            )}
          </Heading>
          {/* What it is and what it is for, always in sight (owner, 31 Dec 2026): a name such as
              "MINECUT MOTION" does not say it is a tennis dress. */}
          {kind.text ? (
            <p className="product-card__type" lang={kind.lang}>
              {kind.text}
            </p>
          ) : null}
          {/* The ticket's opening part (polish D3b, X9): out of sight until the card opens, and
              on a phone always (M1), but a screen reader reads it in the link's name either way.
              What the garment is, then the way in, as the D3 demo ordered them. */}
          <div className="product-card__more">
            {/* No "· 5 colors": the dots already show how many (polish D6, 2026-10-04), and their
                group names every colour to a screen reader (CardGallery.tsx). */}
            <p className="product-card__meta">
              <span translate="no">{product.productCode}</span>
              {category.text && !kind.namesRange ? (
                <span lang={category.lang}>· {category.text}</span>
              ) : null}
            </p>
            {description.text ? (
              <p className="product-card__desc" lang={description.lang}>
                {description.text}
              </p>
            ) : null}
            <ViewerCue locale={locale} />
          </div>
        </div>
      </CardGallery>
    </li>
  )
}
