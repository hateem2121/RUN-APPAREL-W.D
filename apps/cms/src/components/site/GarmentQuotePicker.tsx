'use client'

import { Popover } from '@base-ui/react/popover'
import {
  askAboutGarmentsMessage,
  askAboutGarmentsMessageRu,
  MAX_QUOTE_GARMENTS,
  type QuoteGarmentContext,
} from '@run-apparel/shared'
import { useEffect, useMemo, useRef, useState } from 'react'
import { GARMENT_PICKER_COPY } from '../../lib/inquiryForm'
import { GARMENT_PICKER_COPY_RU } from '../../lib/inquiryForm.ru'
import type { Locale } from '../../lib/locale'

export interface PickerCatalogColour {
  slug: string
  name: string
  swatch: string | null
}

export interface PickerCatalogItem {
  slug: string
  productName: string
  productCode: string
  colours: readonly PickerCatalogColour[]
}

export interface PickerInitialItem {
  productSlug: string
  colourSlug: string
  quantity?: number
}

interface SelectedRow {
  productSlug: string
  colourSlug: string
  quantity: string
}

/**
 * Inline multi-garment quote picker inside the single-step contact form.
 *
 * ⚠️ PROGRESSIVE ENHANCEMENT (matching FilePicker.tsx):
 * - Without JavaScript (and on SSR): renders a collapsible `<details>` with native checkboxes
 *   (`name="garments"`, value `slug:colourSlug`) and quantity number inputs
 *   (`name="garmentQty:slug:colourSlug"`) so buyers can select multiple garments and submit
 *   directly to `/contact/submit`.
 * - With JavaScript: enhances after mount into a Paper & Ink kit panel with `@base-ui/react`
 *   popovers (zero native `<select>` elements, honoring X6), per-row colourway switching,
 *   quantity inputs, remove buttons, and live search-and-add up to 10 unique pairs.
 * - Zero cookies, zero `localStorage`, zero `sessionStorage`.
 * - Never echoes raw user/URL strings: all names and codes come from published `catalog` props.
 */
function buildContexts(
  rows: readonly SelectedRow[],
  bySlug: ReadonlyMap<string, PickerCatalogItem>,
): QuoteGarmentContext[] {
  return rows.flatMap((row) => {
    const item = bySlug.get(row.productSlug)
    const colour = item?.colours.find((c) => c.slug === row.colourSlug)
    if (!item || !colour) return []
    const qtyNum = /^\d{1,7}$/.test(row.quantity.trim())
      ? Number.parseInt(row.quantity.trim(), 10)
      : undefined
    const quantity = qtyNum && qtyNum >= 1 && qtyNum <= 1_000_000 ? qtyNum : undefined
    return [
      {
        productName: item.productName,
        productCode: item.productCode,
        colourName: colour.name,
        ...(quantity !== undefined ? { quantity } : {}),
      },
    ]
  })
}

export function GarmentQuotePicker({
  catalog,
  initialItems,
  locale,
}: {
  catalog: readonly PickerCatalogItem[]
  initialItems: readonly PickerInitialItem[]
  locale: Locale
}) {
  const ru = locale === 'ru'
  const copy = ru ? GARMENT_PICKER_COPY_RU : GARMENT_PICKER_COPY
  const [enhanced, setEnhanced] = useState(false)
  const [selected, setSelected] = useState<SelectedRow[]>(() =>
    initialItems.slice(0, MAX_QUOTE_GARMENTS).map((item) => ({
      productSlug: item.productSlug,
      colourSlug: item.colourSlug,
      quantity: item.quantity ? String(item.quantity) : '',
    })),
  )
  const [query, setQuery] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [openColourKey, setOpenColourKey] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const userTouched = useRef(false)

  const bySlug = useMemo(() => new Map(catalog.map((item) => [item.slug, item])), [catalog])

  const lastAutoMessage = useRef<string>(
    initialItems.length > 0
      ? (ru ? askAboutGarmentsMessageRu : askAboutGarmentsMessage)(
          buildContexts(
            initialItems.slice(0, MAX_QUOTE_GARMENTS).map((item) => ({
              productSlug: item.productSlug,
              colourSlug: item.colourSlug,
              quantity: item.quantity ? String(item.quantity) : '',
            })),
            bySlug,
          ),
        )
      : '',
  )

  useEffect(() => {
    setEnhanced(true)
  }, [])

  // Clear selected garments when the buyer clicks "Send another inquiry".
  useEffect(() => {
    const form = document.getElementById('inquiry-form')
    if (!form) return
    const onReset = () => {
      userTouched.current = false
      lastAutoMessage.current = ''
      setSelected([])
      setQuery('')
      setPickerOpen(false)
      setOpenColourKey(null)
    }
    form.addEventListener('inquiry-reset', onReset)
    return () => form.removeEventListener('inquiry-reset', onReset)
  }, [])

  // Sync the message textarea only when the buyer has not edited away from our generated intro.
  useEffect(() => {
    if (!enhanced || !userTouched.current) return
    const messageEl = document.getElementById('inquiry-message') as HTMLTextAreaElement | null
    if (!messageEl) return
    const nextAuto = (ru ? askAboutGarmentsMessageRu : askAboutGarmentsMessage)(
      buildContexts(selected, bySlug),
    )
    if (messageEl.value === '' || messageEl.value === lastAutoMessage.current) {
      messageEl.value = nextAuto
      lastAutoMessage.current = nextAuto
      messageEl.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }, [bySlug, enhanced, ru, selected])

  const selectedKeys = useMemo(
    () => new Set(selected.map((row) => `${row.productSlug}:${row.colourSlug}`)),
    [selected],
  )

  const atLimit = selected.length >= MAX_QUOTE_GARMENTS

  const availableMatches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches: { item: PickerCatalogItem; nextColour: PickerCatalogColour }[] = []
    for (const item of catalog) {
      const nextColour = item.colours.find((c) => !selectedKeys.has(`${item.slug}:${c.slug}`))
      if (!nextColour) continue
      if (!q) {
        matches.push({ item, nextColour })
        continue
      }
      const haystack = `${item.productName} ${item.productCode} ${item.slug} ${item.colours
        .map((c) => c.name)
        .join(' ')}`.toLowerCase()
      if (haystack.includes(q)) {
        matches.push({ item, nextColour })
      }
    }
    return matches
  }, [catalog, query, selectedKeys])

  const addItem = (item: PickerCatalogItem, colour: PickerCatalogColour) => {
    if (atLimit) return
    const key = `${item.slug}:${colour.slug}`
    if (selectedKeys.has(key)) return
    userTouched.current = true
    setSelected((prev) => [
      ...prev,
      { productSlug: item.slug, colourSlug: colour.slug, quantity: '' },
    ])
    setQuery('')
    setPickerOpen(false)
  }

  const addFirstMatch = () => {
    const first = availableMatches[0]
    if (!first) return
    addItem(first.item, first.nextColour)
  }

  const removeRow = (index: number) => {
    userTouched.current = true
    setSelected((prev) => prev.filter((_, i) => i !== index))
    setOpenColourKey(null)
  }

  const changeColour = (index: number, nextColourSlug: string) => {
    userTouched.current = true
    setSelected((prev) =>
      prev.map((row, i) => (i === index ? { ...row, colourSlug: nextColourSlug } : row)),
    )
    setOpenColourKey(null)
  }

  const changeQuantity = (index: number, nextQuantity: string) => {
    userTouched.current = true
    setSelected((prev) =>
      prev.map((row, i) => (i === index ? { ...row, quantity: nextQuantity } : row)),
    )
  }

  if (catalog.length === 0) return null

  // Server-rendered no-script fallback: native checkboxes and quantity inputs inside <details>.
  if (!enhanced) {
    const initialSet = new Set(initialItems.map((item) => `${item.productSlug}:${item.colourSlug}`))
    return (
      <section className="garment-picker" aria-labelledby="garment-picker-heading">
        <div className="garment-picker__head">
          <h3 className="garment-picker__heading" id="garment-picker-heading">
            {copy.heading(initialItems.length, MAX_QUOTE_GARMENTS)}
          </h3>
        </div>
        <details className="garment-picker__noscript" open={initialItems.length > 0 || undefined}>
          <summary className="garment-picker__summary">{copy.noscriptSummary}</summary>
          <div className="garment-picker__noscript-list">
            {catalog.map((item) =>
              item.colours.map((colour) => {
                const pairKey = `${item.slug}:${colour.slug}`
                const checked = initialSet.has(pairKey)
                return (
                  <div className="garment-picker__noscript-row" key={pairKey}>
                    <label className="garment-picker__noscript-check">
                      <input
                        type="checkbox"
                        name="garments"
                        value={pairKey}
                        defaultChecked={checked}
                      />
                      <span translate="no">
                        {item.productName} ({item.productCode}) — {colour.name}
                      </span>
                    </label>
                    {/* A real <label>, not only aria-label: every form field has one (AC-12). */}
                    <label
                      className="visually-hidden"
                      htmlFor={`garment-qty-${item.slug}-${colour.slug}`}
                      id={`garment-qty-${item.slug}-${colour.slug}-name`}
                      aria-hidden="true"
                    >
                      {copy.quantityLabel(`${item.productCode} ${colour.name}`)}
                    </label>
                    <input
                      id={`garment-qty-${item.slug}-${colour.slug}`}
                      aria-labelledby={`garment-qty-${item.slug}-${colour.slug}-name`}
                      type="number"
                      className="inquiry-form__input garment-picker__qty"
                      name={`garmentQty:${pairKey}`}
                      min={1}
                      max={1000000}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={copy.quantityPlaceholder}
                    />
                  </div>
                )
              }),
            )}
          </div>
        </details>
      </section>
    )
  }

  return (
    <section
      className="garment-picker"
      aria-labelledby="garment-picker-heading"
      data-garment-picker="enhanced"
    >
      <div className="garment-picker__head">
        <h3 className="garment-picker__heading" id="garment-picker-heading">
          {copy.heading(selected.length, MAX_QUOTE_GARMENTS)}
        </h3>
      </div>

      {selected.length > 0 ? (
        <ul className="garment-picker__list">
          {selected.map((row, index) => {
            const item = bySlug.get(row.productSlug)
            const colour = item?.colours.find((c) => c.slug === row.colourSlug)
            if (!item || !colour) return null
            const pairKey = `${row.productSlug}:${row.colourSlug}`
            const trimmedQty = row.quantity.trim()
            return (
              <li className="garment-picker__row" key={pairKey}>
                <input type="hidden" name="garments" value={pairKey} />
                {trimmedQty ? (
                  <input type="hidden" name={`garmentQty:${pairKey}`} value={trimmedQty} />
                ) : null}
                <div className="garment-picker__name" translate="no">
                  {item.productName} ({item.productCode})
                </div>
                <div className="garment-picker__controls">
                  {item.colours.length > 1 ? (
                    <Popover.Root
                      open={openColourKey === pairKey}
                      onOpenChange={(open) => setOpenColourKey(open ? pairKey : null)}
                    >
                      <Popover.Trigger
                        className="garment-picker__colour-trigger"
                        aria-label={copy.colourLabel(item.productCode)}
                      >
                        <span className="garment-picker__colour-text" translate="no">
                          {colour.name}
                        </span>
                        <span className="garment-picker__chevron" aria-hidden="true">
                          ▾
                        </span>
                      </Popover.Trigger>
                      <Popover.Portal>
                        <Popover.Positioner
                          className="garment-picker__positioner"
                          sideOffset={6}
                          collisionPadding={12}
                        >
                          <Popover.Popup
                            className="garment-picker__popup"
                            role="listbox"
                            aria-label={copy.colourLabel(item.productCode)}
                          >
                            {item.colours.map((option) => {
                              const isCurrent = option.slug === row.colourSlug
                              const isTaken =
                                !isCurrent && selectedKeys.has(`${item.slug}:${option.slug}`)
                              return (
                                <button
                                  key={option.slug}
                                  type="button"
                                  role="option"
                                  aria-selected={isCurrent}
                                  disabled={isTaken}
                                  className="garment-picker__option"
                                  onClick={() => changeColour(index, option.slug)}
                                >
                                  <span translate="no">{option.name}</span>
                                </button>
                              )
                            })}
                          </Popover.Popup>
                        </Popover.Positioner>
                      </Popover.Portal>
                    </Popover.Root>
                  ) : (
                    <span className="garment-picker__colour-static" translate="no">
                      {colour.name}
                    </span>
                  )}

                  {/* A real <label>, as in the no-script list above (AC-12); it was only an
                      aria-label here until the combined batch's review, 16 Dec 2026. */}
                  <label
                    className="visually-hidden"
                    htmlFor={`garment-row-qty-${row.productSlug}-${row.colourSlug}`}
                    id={`garment-row-qty-${row.productSlug}-${row.colourSlug}-name`}
                    aria-hidden="true"
                  >
                    {/* With the colour, as in the no-script list: two colours of one garment
                        otherwise both read "Quantity for N001". */}
                    {copy.quantityLabel(`${item.productCode} ${colour.name}`)}
                  </label>
                  <input
                    id={`garment-row-qty-${row.productSlug}-${row.colourSlug}`}
                    aria-labelledby={`garment-row-qty-${row.productSlug}-${row.colourSlug}-name`}
                    type="number"
                    className="inquiry-form__input garment-picker__qty"
                    min={1}
                    max={1000000}
                    inputMode="numeric"
                    autoComplete="off"
                    value={row.quantity}
                    placeholder={copy.quantityPlaceholder}
                    onChange={(event) => changeQuantity(index, event.currentTarget.value)}
                  />

                  <button
                    type="button"
                    className="garment-picker__remove"
                    aria-label={copy.removeLabel(item.productCode)}
                    onClick={() => removeRow(index)}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}

      <div className="garment-picker__add-row">
        <Popover.Root open={pickerOpen && !atLimit} onOpenChange={setPickerOpen}>
          <div className="garment-picker__search-wrap">
            {/* A real <label>, not only aria-label: every form field has one (AC-12). Hidden from
                screen readers and named through `aria-labelledby`, so VoiceOver reads it once, on
                the field (visual audit, 17 Dec 2026; ContactPage.tsx says why). */}
            <label
              className="visually-hidden"
              htmlFor="garment-picker-search"
              id="garment-picker-search-name"
              aria-hidden="true"
            >
              {copy.searchLabel}
            </label>
            <input
              id="garment-picker-search"
              aria-labelledby="garment-picker-search-name"
              ref={searchRef}
              type="text"
              autoComplete="off"
              className="inquiry-form__input garment-picker__search"
              value={query}
              disabled={atLimit}
              role="combobox"
              aria-expanded={pickerOpen && !atLimit}
              aria-controls="garment-picker-listbox"
              aria-autocomplete="list"
              aria-label={copy.searchLabel}
              placeholder={
                selected.length > 0 ? copy.searchPlaceholderMore : copy.searchPlaceholder
              }
              onFocus={() => {
                if (!atLimit) setPickerOpen(true)
              }}
              onChange={(event) => {
                setQuery(event.currentTarget.value)
                if (!atLimit) setPickerOpen(true)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addFirstMatch()
                } else if (event.key === 'Escape') {
                  setPickerOpen(false)
                }
              }}
            />
          </div>
          <Popover.Portal>
            <Popover.Positioner
              anchor={searchRef}
              className="garment-picker__positioner"
              sideOffset={6}
              collisionPadding={12}
              align="start"
            >
              <Popover.Popup
                className="garment-picker__popup garment-picker__popup--search"
                id="garment-picker-listbox"
                role="listbox"
                aria-label={copy.searchLabel}
                initialFocus={false}
              >
                {availableMatches.length > 0 ? (
                  availableMatches.map(({ item, nextColour }) => (
                    <button
                      key={`${item.slug}:${nextColour.slug}`}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="garment-picker__option"
                      onClick={() => addItem(item, nextColour)}
                    >
                      <span className="garment-picker__option-name" translate="no">
                        {item.productName} ({item.productCode})
                      </span>
                      <span className="garment-picker__option-colour" translate="no">
                        {nextColour.name}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="garment-picker__empty">{copy.noMatches}</p>
                )}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>

        <button
          type="button"
          className="btn btn--ghost garment-picker__add-btn"
          disabled={atLimit || availableMatches.length === 0}
          onClick={addFirstMatch}
        >
          {copy.addButton}
        </button>
      </div>

      {atLimit ? <p className="garment-picker__note">{copy.limitReached}</p> : null}
    </section>
  )
}
