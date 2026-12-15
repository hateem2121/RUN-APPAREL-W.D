'use client'

import { useEffect, useId, useState } from 'react'
import { CATALOG_FILTER_CHIPS, matchesCatalogFilter } from '../../lib/catalogFilter'
import { RU_CATALOG_FILTER } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'

const CHIP_LABEL_BY_KEY: Readonly<Record<string, string>> = Object.fromEntries(
  CATALOG_FILTER_CHIPS.map((chip) => [chip.key, chip.label]),
)

/**
 * Progressive search and quick-type filter bar for `/products` and `/ru/products`.
 *
 * Follows the zero-CLS pattern of `GlossaryFilter.tsx`: rendered in SSR HTML so its vertical room
 * is reserved from first paint, kept `visibility: hidden` with disabled controls until `data-ready`
 * mounts, and removed completely under `@media (scripting: none)` (`products.css`).
 *
 * Filters server-rendered `.product-card[data-search]` items and empty `.gallery-group` sections in
 * place without changing the URL or removing server-rendered HTML.
 */
export function CatalogFilter({ total, chips }: { total: number; chips: readonly string[] }) {
  const id = useId()
  const ru = useLocale() === 'ru'
  const [ready, setReady] = useState(false)
  const [query, setQuery] = useState('')
  const [activeChip, setActiveChip] = useState('all')
  const [shown, setShown] = useState(total)

  useEffect(() => setReady(true), [])

  useEffect(() => {
    if (!ready) return
    const filtering = query.trim().length > 0 || activeChip !== 'all'
    let count = 0
    for (const card of document.querySelectorAll<HTMLElement>('.product-card[data-search]')) {
      const match =
        !filtering ||
        matchesCatalogFilter(
          card.dataset.search ?? '',
          card.dataset.filterTags ?? '',
          query,
          activeChip,
        )
      card.hidden = !match
      if (match) count++
    }
    for (const group of document.querySelectorAll<HTMLElement>('.gallery-group')) {
      group.hidden = filtering ? !group.querySelector('.product-card:not([hidden])') : false
    }
    setShown(count)
  }, [ready, query, activeChip])

  const reset = () => {
    setQuery('')
    setActiveChip('all')
  }

  const countText = ru
    ? RU_CATALOG_FILTER.count(shown, total)
    : `${shown} of ${total} ${total === 1 ? 'garment' : 'garments'}`

  return (
    <div className="catalog-filter" data-ready={ready ? '' : undefined}>
      <div className="catalog-filter__top">
        <label className="catalog-filter__label" htmlFor={id}>
          {ru ? RU_CATALOG_FILTER.label : 'Filter garments'}
        </label>
        <p className="catalog-filter__count" aria-live="polite">
          {countText}
        </p>
      </div>
      <div className="catalog-filter__search">
        <input
          className="catalog-filter__input"
          id={id}
          type="search"
          autoComplete="off"
          spellCheck={false}
          disabled={!ready}
          placeholder={ru ? RU_CATALOG_FILTER.placeholder : 'Search name, code, or fabric'}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        {query ? (
          <button
            type="button"
            className="catalog-filter__clear"
            disabled={!ready}
            aria-label={ru ? RU_CATALOG_FILTER.clear : 'Clear search'}
            onClick={() => setQuery('')}
          >
            ×
          </button>
        ) : null}
      </div>
      {chips.length > 0 ? (
        <div
          className="catalog-filter__chips"
          role="group"
          aria-label={ru ? RU_CATALOG_FILTER.chipsLabel : 'Filter by garment type'}
        >
          <button
            type="button"
            className="filter-chip catalog-filter__chip"
            disabled={!ready}
            aria-pressed={activeChip === 'all'}
            onClick={() => setActiveChip('all')}
          >
            {ru ? RU_CATALOG_FILTER.all : 'All'}
          </button>
          {chips.map((key) => {
            const label = ru
              ? (RU_CATALOG_FILTER.chips[key] ?? key)
              : (CHIP_LABEL_BY_KEY[key] ?? key)
            return (
              <button
                key={key}
                type="button"
                className="filter-chip catalog-filter__chip"
                disabled={!ready}
                aria-pressed={activeChip === key}
                onClick={() => setActiveChip((current) => (current === key ? 'all' : key))}
              >
                {label}
              </button>
            )
          })}
        </div>
      ) : null}
      {ready && shown === 0 ? (
        <div className="catalog-filter__empty" role="status">
          <p>{ru ? RU_CATALOG_FILTER.empty : 'No garments match this filter.'}</p>
          <button type="button" className="btn btn--ghost" onClick={reset}>
            {ru ? RU_CATALOG_FILTER.reset : 'Reset filters'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
