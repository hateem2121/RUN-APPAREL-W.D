import type { CSSProperties, ReactNode } from 'react'
import type { ProductCard } from '../../lib/content'
import type { Family } from '../../lib/families'
import type { Locale } from '../../lib/locale'
import { type Sport, sportCounts, sportPlaces, sportsFor } from '../../lib/sports'
import { SPORT_NAMES_RU } from '../../lib/sports.ru'
import { t } from '../../lib/i18n/ui'
import { ProductCardItem } from './ProductCardItem'
import { TicketDismiss } from './TicketDismiss'

/**
 * A family's garments on its buyer page; on the Teamwear page, a button for each sport above them
 * (polish S7; the six groups are the owner's, Q44, 2026-10-04).
 *
 * ⚠️ NO SCRIPT. The buttons are radios, and site.css shows the chosen sport's cards (products.css,
 * "One sport at a time"), so the page filters with scripting off, draws nothing late and moves
 * nothing as it loads. Every garment is in the HTML whichever sport is chosen (D1). "All" is chosen
 * first, and the choice is kept in no address (the owner's answer Q27).
 *
 * Buttons only where they divide the list: two sports or more with garments on the page. A garment
 * of no sport (its type names none) is under "All" only.
 *
 * FIVE ACROSS FROM 1440px WHERE THAT SAVES A ROW (D75, owner, 31 Dec 2026): the five balls stand in one
 * row, not three and two. Every other list keeps four there, as /products does (`gridColumns`).
 *
 * `note` closes an unfinished last row with words of use to a buyer (`.garment-note`, family.css); it
 * steps aside while one sport is shown, and a full row draws none (`lastRowHasRoom`).
 */
/** Columns from 1440px: five when that saves a row, else four. */
export const gridColumns = (count: number): 4 | 5 =>
  Math.ceil(count / 5) < Math.ceil(count / 4) ? 5 : 4

/** Whether the last row at 1440px has an empty place for a note. */
export const lastRowHasRoom = (count: number): boolean => count % gridColumns(count) !== 0

/** The places left on the last row of `columns`; a full row gives the note a row of its own. */
const placesLeft = (count: number, columns: number): number => columns - (count % columns)

export function GarmentGrid({
  family,
  garments,
  locale = 'en',
  divide = true,
  note,
}: {
  family: Family
  garments: readonly ProductCard[]
  locale?: Locale
  /** False on a product line page (the football kit page, 2026-12-06): one sport, no buttons. */
  divide?: boolean
  note?: ReactNode
}) {
  const sports = divide ? sportsFor(family) : []
  const places = sportPlaces(garments, sports)
  const counts = sportCounts(places, sports)
  const divided = counts.length >= 2
  const total = garments.length
  const grid = (
    <ul
      className={[
        'product-grid product-grid--family',
        gridColumns(total) === 5 ? 'product-grid--five' : '',
        total === 4 ? 'product-grid--four' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {garments.map((product, index) => (
        // `index + 1`: these cards start below the first screen, so none loads eagerly.
        <ProductCardItem
          key={product.slug}
          product={product}
          index={index + 1}
          heading="h3"
          place={divided ? places[index] : undefined}
          locale={locale}
        />
      ))}
      {note && lastRowHasRoom(total) ? (
        <li
          className="garment-note"
          style={
            {
              '--places-2': placesLeft(total, 2),
              '--places-3': placesLeft(total, 3),
              '--places-wide': placesLeft(total, gridColumns(total)),
              '--places-5': placesLeft(total, 5),
            } as CSSProperties
          }
        >
          {note}
        </li>
      ) : null}
    </ul>
  )
  // Escape closes an open product ticket (polish D3b); this is a buyer page's one list.
  if (!divided)
    return (
      <>
        {grid}
        <TicketDismiss />
      </>
    )
  return (
    <div className="sport-scope">
      <SportFilter counts={counts} total={garments.length} locale={locale} />
      {grid}
      <TicketDismiss />
    </div>
  )
}

/** The sport buttons: one radio group, "All" first, then the owner's order (`TEAMWEAR_SPORTS`). */
function SportFilter({
  counts,
  total,
  locale,
}: {
  counts: ReadonlyArray<{ sport: Sport; count: number }>
  total: number
  locale: Locale
}) {
  const chip = (value: string, label: string, count: number) => (
    <label key={value} className="filter-chip sport-filter__chip">
      <input
        className="sport-filter__input visually-hidden"
        type="radio"
        name="sport"
        value={value}
        defaultChecked={value === 'all'}
      />
      {/* The space makes the radio's name "Soccer 4", not "Soccer4"; the chip's gap draws it. */}
      {label} <span className="filter-chip__count">{count}</span>
    </label>
  )
  return (
    <fieldset className="sport-filter">
      <legend className="visually-hidden">{t(locale, 'Sport')}</legend>
      <div className="filter-bar filter-bar--scroll">
        {chip('all', t(locale, 'All'), total)}
        {counts.map(({ sport, count }) =>
          chip(
            sport.key,
            locale === 'ru' ? (SPORT_NAMES_RU[sport.label] ?? sport.label) : sport.label,
            count,
          ),
        )}
      </div>
    </fieldset>
  )
}
