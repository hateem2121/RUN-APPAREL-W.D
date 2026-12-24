import { IntentLink as Link } from './IntentLink'
import type { CSSProperties } from 'react'
import { cardImage, FAMILY_SIZES } from '../../lib/cardImage'
import type { Family, FamilyGarment, FamilyPicture } from '../../lib/families'
import type { FamilyColour } from '../../lib/familyColours'
import {
  FAMILY_LIST_RU,
  FAMILY_NAMES_RU,
  FAMILY_PHOTO_ALT_RU,
  FAMILY_TEXT_RU,
} from '../../lib/families.ru'
import { FAMILY_SOON, familyHref } from '../../lib/familyPages'
import { FAMILY_SOON_RU } from '../../lib/familyPages.ru'
import { RU_CARD_WORDS } from '../../lib/i18n/islandWords'
import { englishLangAttr, resolveLocalizedText } from '../../lib/i18n/langAttr'
import type { Locale } from '../../lib/locale'

const MODELS_RU: Record<string, string> = {
  one: 'модель',
  few: 'модели',
  many: 'моделей',
  other: 'модели',
}
const RU_PLURAL = new Intl.PluralRules('ru')

// How wide a family card draws: `lib/cardImage.ts`, beside the gallery card's, since polish D1.
export { FAMILY_SIZES }

/** How many of a family's list a card shows before "+ N more" (D44, owner, 2026-10-15). */
const LIST_SHOWN = 6

/**
 * One of the five family cards on the home page (polish D3, the owner's version 2 of 3 October 2026;
 * rebuilt as D44, the owner's option C2 of 15 October 2026).
 *
 * ⚠️ CLOSED, A PICTURE AND A LINE UNDER IT; OPEN, THE WORDS BESIDE IT. On a computer whose pointer can
 * hover, in a row of five, the card opens as the pointer rests on it or as the keyboard reaches it:
 * its words slide out beside the picture, the picture turns to ANOTHER COLOUR OF THE SAME GARMENT,
 * the line under it names the garment, and the other cards step back. Everywhere else (a phone, a
 * tablet, a touch screen) the card is open all the time, picture left and words right, so nothing
 * waits on a hover a finger cannot give; there it shows its first colour, and since 28 Nov 2026 its
 * dots too (owner: "Phones get tappable dots"), once `FamilyDye.tsx` has run. The opening is CSS
 * (site.css, "№02 the family cards"); `TicketDismiss` adds only Escape, `FamilyDye` the colours.
 *
 * ⚠️ NOTHING IS SAID TWICE (the owner's rule, 2026-10-15). The family's name is the title, so the
 * line under an opened picture names the garment instead, and the colour's name sits over the dots
 * alone. The minimum is the hero's to say, so the card no longer repeats it.
 *
 * ⚠️ ONE LINK, ITS NAME THE FAMILY'S. The title is the link and stretches over the whole card
 * (Inclusive Components, "Cards", as the guide cards since VA-47), so a click anywhere opens it and
 * a screen reader hears "Sportswear, link" rather than every word on the card. "+ N more" is part of
 * that card, not a second link to the same page. The line under the picture repeats the name and
 * count for the eye, so it is hidden from a screen reader, which reads the words in full whether or
 * not they are on show.
 *
 * ⚠️ A FAMILY WITH NOTHING TO SHOW GOES TO CONTACT (polish F8, the owner's answer Q21). Sports
 * Accessories has no garments and no page: its card says "[ ask us ]" and opens Contact as "Ask what
 * we make →". Its link's name carries those words too, or a screen reader would hear "Sports
 * Accessories" and land on Contact (WCAG 2.2, "Understanding Link Purpose (In Context)", updated 18
 * May 2026).
 *
 * The picture is a real product of that family (`familyPictures`), so a visitor sees what the
 * family holds. No picture → no `<img>` at all, never a broken one.
 *
 * ⚠️ A CARD-SIZED COPY, NOT THE STUDIO RENDER (2026-09-30). The renders are the ones /products
 * showed before PR #93, 365–791 KB each for a box at most 369 px wide. The same Cloudflare resize
 * serves them here (`cardImage`), and a picture from any other address is left as it is.
 */
export function FamilyCard({
  family,
  picture,
  garment = null,
  colours = [],
  list = [],
  index = 0,
  soon = false,
  count = 0,
  locale = 'en',
}: {
  family: Family
  picture: FamilyPicture | null
  /** The garment in the picture and the colour an opened card shows (`familyGarments`). */
  garment?: FamilyGarment | null
  /** The garment's colours, in row order, for the dots (`familyColours`); `garment.shown` is marked. */
  colours?: readonly FamilyColour[]
  /** The family's list from the CMS (D44), in order; the card shows the first six. */
  list?: readonly string[]
  /** The card's place in the row, from 0: an opened card moves the others by it (site.css). */
  index?: number
  /** No page and no garment yet (`familyIsSoon`): "[ ask us ]", and the card opens Contact. */
  soon?: boolean
  /** How many of the family's garments the site shows. */
  count?: number
  /** Russian section (2026-11-15): the card's words in Russian, its list too since 24 Dec 2026. */
  locale?: Locale
}) {
  const ru = locale === 'ru'
  const name = ru ? (FAMILY_NAMES_RU[family.name] ?? family.name) : family.name
  const text = ru ? FAMILY_TEXT_RU[family.slug] : undefined
  // `FAMILY_SOON.label` and `FAMILY_SOON.ask` (the one-list test reads them here), or their Russian.
  const soonWords = ru
    ? FAMILY_SOON_RU
    : { label: FAMILY_SOON.label, ask: FAMILY_SOON.ask, href: FAMILY_SOON.href }
  const alt =
    picture && ru && FAMILY_PHOTO_ALT_RU[family.slug] && picture.srcSet
      ? FAMILY_PHOTO_ALT_RU[family.slug]
      : picture?.alt
  // The site's own photos bring their widths; a product picture gets the resized card sizes.
  const image = picture
    ? picture.srcSet
      ? { src: picture.url, srcSet: picture.srcSet }
      : cardImage(picture.url)
    : null
  const second = garment ? cardImage(garment.open.url) : null
  // A family with a page but no garment on show (CI's database, a database wobble) shows no count.
  const counted = (short: boolean) =>
    soon
      ? soonWords.label
      : count > 0
        ? ru
          ? `${count} ${MODELS_RU[RU_PLURAL.select(count)] ?? 'моделей'}`
          : `${count} ${short ? 'ref' : 'reference'}${count === 1 ? '' : 's'}`
        : null
  const more = list.length - LIST_SHOWN
  return (
    <li
      className={soon ? 'family-card family-card--soon' : 'family-card'}
      style={{ '--card': index } as CSSProperties}
    >
      <span className="family-card__face">
        {picture ? (
          <span className="family-card__media">
            {/* biome-ignore lint/performance/noImgElement: no `sharp` on Workers, so next/image cannot resize (ProductPoster.tsx measures why). */}
            <img
              className="family-card__img"
              src={image?.src}
              srcSet={image?.srcSet}
              sizes={image?.srcSet ? FAMILY_SIZES : undefined}
              alt={alt}
              width={1200}
              height={1500}
              loading="lazy"
              decoding="async"
            />
            {garment && second ? (
              // The same garment in another colour, for the eye: the picture above already names it,
              // so this one is silent rather than said twice.
              // biome-ignore lint/performance/noImgElement: as above.
              <img
                className="family-card__img family-card__img--open"
                src={second.src}
                srcSet={second.srcSet}
                sizes={second.srcSet ? FAMILY_SIZES : undefined}
                alt=""
                width={1200}
                height={1500}
                loading="lazy"
                decoding="async"
              />
            ) : null}
            {garment && second ? (
              // The colour change's layer (FamilyDye.tsx): a copy of a picture already on screen.
              // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus (as LiveGarment.tsx's).
              <canvas className="dye-layer" aria-hidden="true" />
            ) : null}
          </span>
        ) : (
          /*
           * No picture at all: no product and no family photo (`FAMILY_PHOTOS`). The same box, drawn
           * in the blueprint grid, keeps the row even and says "reference to come" without a broken
           * image or a fake product.
           */
          <span className="family-card__media family-card__media--empty">
            <span className="product-card__placeholder">
              {ru ? '[ Фото скоро появится ]' : '[ Photo to come ]'}
            </span>
          </span>
        )}
        <span className="family-card__under" aria-hidden="true">
          <span className="family-card__stub">
            <span className="family-card__stub-name">{name}</span>
            {counted(true) ? (
              <span className="family-card__count">
                {soon ? counted(true) : `[ ${counted(true)} ]`}
              </span>
            ) : null}
          </span>
          {garment ? <span className="family-card__garment">{garment.name}</span> : null}
        </span>
      </span>
      <div className="family-card__more">
        {counted(false) ? <p className="family-card__meta">{counted(false)}</p> : null}
        <h3 className="family-card__title">
          <Link
            className="family-card__link"
            href={soon ? soonWords.href : familyHref(family)}
            // The opened card's colours change with the arrow keys (FamilyDye.tsx), said here.
            aria-keyshortcuts={garment && colours.length > 1 ? 'ArrowLeft ArrowRight' : undefined}
          >
            {name}
            {soon ? <span className="visually-hidden">. {soonWords.ask}</span> : null}
          </Link>
        </h3>
        <p className="family-card__desc">{text ? text.body : family.body}</p>
        {list.length > 0 ? (
          <>
            <p className="family-card__label">{text ? text.listLabel : family.listLabel}</p>
            <ul className="family-card__list">
              {list.slice(0, LIST_SHOWN).map((name) => {
                const { text, lang } = resolveLocalizedText(locale, name, FAMILY_LIST_RU[name])
                return (
                  <li key={name} lang={lang}>
                    {text}
                  </li>
                )
              })}
              {more > 0 ? (
                <li className="family-card__list-more">
                  {ru ? `+ ещё ${more}` : `+ ${more} more`}
                </li>
              ) : null}
            </ul>
          </>
        ) : null}
        {garment && colours.length > 1 ? (
          /*
           * ⚠️ THE DOTS CHANGE THE GARMENT'S COLOUR (audit of 28 Nov 2026; the owner: visitors "must
           * be able to change the colours of product"). They were silent decoration, and a click on one
           * followed the card's link. Each is now a toggle button (W3C APG "Button": `aria-pressed`, a
           * name that does not change) lifted over the stretched link (site.css), carrying its
           * colour's card-sized picture, which `FamilyDye.tsx` dyes the garment to. ONE TAB STOP STAYS
           * ONE (audit section 8): the dots are out of the Tab order and the arrow keys change the
           * colour from the card's link (W3C APG "Developing a Keyboard Interface": one stop for a
           * composite, arrows inside it). A colour with no picture is a dot that cannot be pressed,
           * never a wrong garment. The colour's name is announced as it changes.
           */
          <div
            className="family-card__colour"
            role="group"
            aria-label={ru ? RU_CARD_WORDS.colours(garment.name) : `${garment.name} colours`}
          >
            <p
              className="family-card__label family-card__colour-name"
              aria-live="polite"
              {...englishLangAttr(locale)}
            >
              {garment.open.colourName}
            </p>
            <span className="family-card__dots">
              {colours.map((colour, at) => {
                const picture = colour.picture ? cardImage(colour.picture.url) : null
                return (
                  <button
                    // Colours' names can repeat; their place in the row does not.
                    // biome-ignore lint/suspicious/noArrayIndexKey: the row's order is the key.
                    key={at}
                    type="button"
                    className="family-card__dot"
                    tabIndex={-1}
                    aria-label={ru ? RU_CARD_WORDS.show(colour.name) : `Show ${colour.name}`}
                    aria-pressed={at === garment.shown}
                    disabled={!picture}
                    data-name={colour.name}
                    data-src={picture?.src}
                    data-srcset={picture?.srcSet}
                    data-kind={colour.picture?.kind}
                    style={
                      colour.swatch ? ({ '--swatch': colour.swatch } as CSSProperties) : undefined
                    }
                  />
                )
              })}
            </span>
          </div>
        ) : null}
        <span className="family-card__cue" aria-hidden="true">
          {soon ? soonWords.ask : ru ? 'Смотреть ассортимент' : 'View the range'} <b>→</b>
        </span>
      </div>
    </li>
  )
}
