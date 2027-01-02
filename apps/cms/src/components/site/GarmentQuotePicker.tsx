'use client'

import { Popover } from '@base-ui/react/popover'
import {
  askAboutGarmentsMessage,
  askAboutGarmentsMessageRu,
  buildViewerPath,
  GARMENT_PATH_PREFIX,
  MAX_QUOTE_GARMENTS,
  type QuoteGarmentContext,
  RU_GARMENT_PATH_PREFIX,
} from '@run-apparel/shared'
import { type CSSProperties, type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { colourForSearch } from '../../lib/garmentSearch'
import { GARMENT_PICKER_COPY } from '../../lib/inquiryForm'
import { GARMENT_PICKER_COPY_RU } from '../../lib/inquiryForm.ru'
import { kitMailtoUrl, kitWhatsAppUrl } from '../../lib/kitWhatsApp'
import type { Locale } from '../../lib/locale'
import { EXTERNAL_LINK_NEW_TAB_HINT } from './ExternalContactLink'

export interface PickerCatalogColour {
  slug: string
  name: string
  /** Where `name` is Russian: an English search still finds it. */
  nameEn?: string
  swatch: string | null
}

export interface PickerCatalogItem {
  slug: string
  productName: string
  productCode: string
  /** More words the search finds it by: its type and family, in the page's language. */
  searchWords?: string
  colours: readonly PickerCatalogColour[]
}

export interface PickerInitialItem {
  productSlug: string
  colourSlug: string
  quantity?: number
}

interface SelectedRow {
  /** Stays with the row when its colour changes, so the colour button keeps the focus. */
  id: number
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
  rows: readonly Omit<SelectedRow, 'id'>[],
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

/** The colour beside its name, drawn as the product cards draw theirs. */
function Swatch({ colour }: { colour: PickerCatalogColour }) {
  if (!colour.swatch) return null
  return (
    <span
      className="garment-picker__swatch"
      style={{ '--swatch': colour.swatch } as CSSProperties}
      aria-hidden="true"
    />
  )
}

/** Arrow keys, Home and End move between the options of an open colour menu. */
function moveInMenu(event: KeyboardEvent<HTMLElement>) {
  const options = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]:not(:disabled)'),
  ]
  const at = options.indexOf(document.activeElement as HTMLElement)
  const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[event.key]
  if (to === undefined || options.length === 0) return
  event.preventDefault()
  options.at(to % options.length)?.focus()
}

export function GarmentQuotePicker({
  catalog,
  initialItems,
  locale,
  whatsappNumber,
  email,
}: {
  catalog: readonly PickerCatalogItem[]
  initialItems: readonly PickerInitialItem[]
  locale: Locale
  whatsappNumber: string
  email: string
}) {
  const ru = locale === 'ru'
  const copy = ru ? GARMENT_PICKER_COPY_RU : GARMENT_PICKER_COPY
  const [enhanced, setEnhanced] = useState(false)
  const [selected, setSelected] = useState<SelectedRow[]>(() =>
    initialItems.slice(0, MAX_QUOTE_GARMENTS).map((item, id) => ({
      id,
      productSlug: item.productSlug,
      colourSlug: item.colourSlug,
      quantity: item.quantity ? String(item.quantity) : '',
    })),
  )
  const nextId = useRef(MAX_QUOTE_GARMENTS)
  const [query, setQuery] = useState('')
  /** The option the arrow keys are on; the focus itself stays in the search box. */
  const [active, setActive] = useState(-1)
  const [said, setSaid] = useState('')
  const list = useRef<HTMLUListElement>(null)
  const pendingFocus = useRef<number | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [openColourRow, setOpenColourRow] = useState<number | null>(null)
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
      setOpenColourRow(null)
      setSaid('')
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

  // A quote link's subject and "Asking about" line name the garments it came with. Once the list holds
  // others (25 Dec 2026), the subject is left to the server, which names what is sent.
  const opened = useRef(initialItems.map((item) => `${item.productSlug}:${item.colourSlug}`).join())
  useEffect(() => {
    const form = document.getElementById('inquiry-form')
    const subject = form?.querySelector<HTMLInputElement>('input[type="hidden"][name="subject"]')
    const now = selected.map((row) => `${row.productSlug}:${row.colourSlug}`).join()
    if (!subject || now === opened.current) return
    subject.value = ''
    const about = form?.querySelector<HTMLElement>('.inquiry-form__about')
    if (about) about.hidden = true
  }, [selected])

  // Every WhatsApp and email link in the page's content opens with the list as it stands; the
  // footer's stay.
  useEffect(() => {
    if (!enhanced || !userTouched.current) return
    const garments = buildContexts(selected, bySlug)
    for (const [start, href] of [
      ['https://wa.me/', kitWhatsAppUrl(whatsappNumber, locale, garments)],
      [`mailto:${email}`, kitMailtoUrl(email, locale, garments)],
    ] as const)
      for (const link of document.querySelectorAll<HTMLAnchorElement>(`main a[href^="${start}"]`))
        link.href = href
  }, [bySlug, email, enhanced, locale, selected, whatsappNumber])

  // Removing a row takes its focused button away: the focus goes to the next row's, or to the search.
  useEffect(() => {
    const index = pendingFocus.current
    if (index === null) return
    pendingFocus.current = null
    const buttons = list.current?.querySelectorAll<HTMLElement>('.garment-picker__remove')
    const next = buttons?.[Math.min(index, selected.length - 1)] ?? searchRef.current
    next?.focus()
  }, [selected])

  const selectedKeys = useMemo(
    () => new Set(selected.map((row) => `${row.productSlug}:${row.colourSlug}`)),
    [selected],
  )

  const atLimit = selected.length >= MAX_QUOTE_GARMENTS

  const availableMatches = useMemo(() => {
    return catalog.flatMap((item) => {
      const free = item.colours.filter((c) => !selectedKeys.has(`${item.slug}:${c.slug}`))
      const names = `${item.productName} ${item.productCode} ${item.slug} ${item.searchWords ?? ''}`
      const nextColour = colourForSearch(names, free, query)
      return nextColour ? [{ item, nextColour }] : []
    })
  }, [catalog, query, selectedKeys])

  // A combobox may point only at a list that is on the page, and a list holds only options: closed,
  // the popup is not drawn, and with no match it holds words alone (Loop, 2 Jan 2027).
  const hasMatches = availableMatches.length > 0
  const listShown = pickerOpen && !atLimit && hasMatches

  const addItem = (item: PickerCatalogItem, colour: PickerCatalogColour) => {
    if (atLimit) return
    const key = `${item.slug}:${colour.slug}`
    if (selectedKeys.has(key)) return
    userTouched.current = true
    setSelected((prev) => [
      ...prev,
      { id: nextId.current++, productSlug: item.slug, colourSlug: colour.slug, quantity: '' },
    ])
    setSaid(
      selected.length + 1 >= MAX_QUOTE_GARMENTS
        ? copy.limitReached
        : copy.addedStatus(`${item.productCode} ${colour.name}`),
    )
    setActive(-1)
    setQuery('')
    setPickerOpen(false)
  }

  /** The option the arrow keys are on, or the first one. */
  const addMatch = () => {
    const match = availableMatches[active] ?? availableMatches[0]
    if (match) addItem(match.item, match.nextColour)
  }

  const moveInSearch = (step: number) => {
    if (atLimit || availableMatches.length === 0) return
    setPickerOpen(true)
    const count = availableMatches.length
    const to = active < 0 ? (step > 0 ? 0 : count - 1) : (active + step + count) % count
    setActive(to)
    document.getElementById(`garment-option-${to}`)?.scrollIntoView({ block: 'nearest' })
  }

  const removeRow = (index: number) => {
    userTouched.current = true
    pendingFocus.current = index
    const row = selected[index]
    const item = bySlug.get(row?.productSlug ?? '')
    const colour = item?.colours.find((each) => each.slug === row?.colourSlug)
    if (item && colour) setSaid(copy.removedStatus(`${item.productCode} ${colour.name}`))
    setSelected((prev) => prev.filter((_, i) => i !== index))
    setOpenColourRow(null)
  }

  const changeColour = (index: number, nextColourSlug: string) => {
    userTouched.current = true
    setSelected((prev) =>
      prev.map((row, i) => (i === index ? { ...row, colourSlug: nextColourSlug } : row)),
    )
    setOpenColourRow(null)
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
        <ul className="garment-picker__list" ref={list}>
          {selected.map((row, index) => {
            const item = bySlug.get(row.productSlug)
            const colour = item?.colours.find((c) => c.slug === row.colourSlug)
            if (!item || !colour) return null
            const pairKey = `${row.productSlug}:${row.colourSlug}`
            const trimmedQty = row.quantity.trim()
            return (
              <li className="garment-picker__row" key={row.id}>
                <input type="hidden" name="garments" value={pairKey} />
                {trimmedQty ? (
                  <input type="hidden" name={`garmentQty:${pairKey}`} value={trimmedQty} />
                ) : null}
                <div className="garment-picker__name">
                  {/* A new tab, so a look at the garment never costs the buyer what they have typed. */}
                  <a
                    href={buildViewerPath(
                      item.slug,
                      colour.slug,
                      ru ? RU_GARMENT_PATH_PREFIX : GARMENT_PATH_PREFIX,
                    )}
                    target="_blank"
                    rel="noopener"
                  >
                    <span translate="no">
                      {item.productName} ({item.productCode})
                      <span className="visually-hidden"> {colour.name}</span>
                    </span>
                    <span className="visually-hidden"> {EXTERNAL_LINK_NEW_TAB_HINT[locale]}</span>
                  </a>
                </div>
                <div className="garment-picker__controls">
                  {item.colours.length > 1 ? (
                    <Popover.Root
                      open={openColourRow === row.id}
                      onOpenChange={(open) => setOpenColourRow(open ? row.id : null)}
                    >
                      <Popover.Trigger
                        className="garment-picker__colour-trigger"
                        aria-label={`${copy.colourLabel(item.productCode)}: ${colour.name}`}
                      >
                        <Swatch colour={colour} />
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
                            onKeyDown={moveInMenu}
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
                                  <span className="garment-picker__option-colour" translate="no">
                                    <Swatch colour={option} />
                                    {option.name}
                                  </span>
                                </button>
                              )
                            })}
                          </Popover.Popup>
                        </Popover.Positioner>
                      </Popover.Portal>
                    </Popover.Root>
                  ) : (
                    <span className="garment-picker__colour-static" translate="no">
                      <Swatch colour={colour} />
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
                    aria-label={copy.removeLabel(`${item.productCode} ${colour.name}`)}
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
              // Never `disabled`: it drops the focus of the keyboard that just added the tenth (1 Jan 2027).
              readOnly={atLimit}
              aria-disabled={atLimit || undefined}
              role="combobox"
              aria-expanded={listShown}
              aria-controls={listShown ? 'garment-picker-listbox' : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                pickerOpen && availableMatches[active] ? `garment-option-${active}` : undefined
              }
              aria-label={copy.searchLabel}
              placeholder={
                selected.length > 0 ? copy.searchPlaceholderMore : copy.searchPlaceholder
              }
              onFocus={() => {
                if (!atLimit) setPickerOpen(true)
              }}
              onChange={(event) => {
                setQuery(event.currentTarget.value)
                setActive(-1)
                if (!atLimit) setPickerOpen(true)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addMatch()
                } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  moveInSearch(event.key === 'ArrowDown' ? 1 : -1)
                } else if (event.key === 'Escape' || event.key === 'Tab') {
                  // Tab too: going back with Shift+Tab, the popover stayed open behind the focus.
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
                role={hasMatches ? 'listbox' : 'presentation'}
                aria-label={hasMatches ? copy.searchLabel : undefined}
                initialFocus={false}
              >
                {hasMatches ? (
                  availableMatches.map(({ item, nextColour }, index) => (
                    <button
                      key={`${item.slug}:${nextColour.slug}`}
                      id={`garment-option-${index}`}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={index === active}
                      className="garment-picker__option"
                      onClick={() => addItem(item, nextColour)}
                    >
                      <span className="garment-picker__option-name" translate="no">
                        {item.productName} ({item.productCode})
                      </span>
                      <span className="garment-picker__option-colour" translate="no">
                        <Swatch colour={nextColour} />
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
          aria-disabled={atLimit || availableMatches.length === 0 || undefined}
          onClick={addMatch}
        >
          {copy.addButton}
        </button>
      </div>

      {atLimit ? <p className="garment-picker__note">{copy.limitReached}</p> : null}
      <p className="visually-hidden" role="status">
        {pickerOpen && query && availableMatches.length === 0 ? copy.noMatches : said}
      </p>
    </section>
  )
}
