'use client'

import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { useEffect, useId, useRef, useState } from 'react'
import { type AudienceKey, CATALOG_AUDIENCES, evaluateCatalogFilter } from '../../lib/catalogFilter'
import { RU_CATALOG_FILTER } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'
import { TEAMWEAR_SPORTS } from '../../lib/sports'
import { SPORT_NAMES_RU } from '../../lib/sports.ru'

type CatalogFilterBarProps = {
  /** Total published garments in the server-rendered catalogue. */
  total: number
  /** Server-computed initial sport counts so SSR and hydrated markup match with zero CLS. */
  initialSportCounts: Readonly<Record<string, number>>
  /** Server-computed initial audience counts so SSR and hydrated markup match with zero CLS. */
  initialAudienceCounts: Readonly<Record<AudienceKey, number>>
}

type FamilyChipSnapshot = {
  slug: string
  countEl: HTMLElement | null
  initialCount: string
  initialEmpty: string | null
  linkEl: HTMLAnchorElement
}

/**
 * Inline keyword search and quick facet filter bar for `/products` and `/ru/products`.
 *
 * Follows `GlossaryFilter.tsx`: every garment stays in the single server-rendered HTML document
 * (D1). Until hydration completes, the bar reserves its height with `visibility: hidden` and
 * disabled controls so layout shift stays zero; under `@media (scripting: none)` it is removed
 * completely (`products.css`) and `FamilyChips` jump links remain the navigation.
 */
export function CatalogFilterBar({
  total,
  initialSportCounts,
  initialAudienceCounts,
}: CatalogFilterBarProps) {
  const searchId = useId()
  const ru = useLocale() === 'ru'
  const searchInputRef = useRef<HTMLInputElement>(null)
  const familyChipsRef = useRef<FamilyChipSnapshot[] | null>(null)

  const [ready, setReady] = useState(false)
  /*
   * On a phone the bar folds behind one button (owner, 2026-12-16): open, its search and two chip
   * rows pushed the first garment picture down to 931px of an 844px screen (productsGrid.spec.ts,
   * M1). CSS shows the button and hides the closed bar under 560px only; computers keep the bar.
   */
  const [open, setOpen] = useState(false)
  const barId = useId()
  const [query, setQuery] = useState('')
  const [selectedSports, setSelectedSports] = useState<string[]>([])
  const [selectedAudiences, setSelectedAudiences] = useState<AudienceKey[]>([])
  const [shown, setShown] = useState(total)
  const [sportCounts, setSportCounts] =
    useState<Readonly<Record<string, number>>>(initialSportCounts)
  const [audienceCounts, setAudienceCounts] =
    useState<Readonly<Record<AudienceKey, number>>>(initialAudienceCounts)

  const activeSport = selectedSports[0] ?? null
  const activeAudience = selectedAudiences[0] ?? null
  const hasActiveFilter = query.trim().length > 0 || activeSport !== null || activeAudience !== null

  useEffect(() => {
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return

    // Snapshot initial FamilyChips counts once so clearing all filters restores server state.
    if (familyChipsRef.current === null) {
      familyChipsRef.current = [
        ...document.querySelectorAll<HTMLAnchorElement>('nav.filter-bar a.filter-chip[href^="#"]'),
      ].map((linkEl) => {
        const countEl = linkEl.querySelector<HTMLElement>('.filter-chip__count')
        return {
          slug: (linkEl.getAttribute('href') ?? '').slice(1),
          countEl,
          initialCount: countEl?.textContent ?? '',
          initialEmpty: linkEl.getAttribute('data-empty'),
          linkEl,
        }
      })
    }

    const cards = [...document.querySelectorAll<HTMLLIElement>('li[data-catalog-card]')]
    const items = cards.map((card) => ({
      searchText: card.dataset.catalogSearch ?? '',
      sport: card.dataset.catalogSport || null,
      audience: (card.dataset.catalogAudience as AudienceKey) || 'unisex',
    }))

    const result = evaluateCatalogFilter(items, {
      query,
      sport: activeSport,
      audience: activeAudience,
    })

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]
      if (card) card.hidden = hasActiveFilter ? !result.matched[i] : false
    }

    for (const group of document.querySelectorAll<HTMLElement>('section.gallery-group')) {
      group.hidden = hasActiveFilter
        ? !group.querySelector('li[data-catalog-card]:not([hidden])')
        : false
    }

    for (const unnamed of document.querySelectorAll<HTMLElement>('ul[data-catalog-unnamed]')) {
      unnamed.hidden = hasActiveFilter
        ? !unnamed.querySelector('li[data-catalog-card]:not([hidden])')
        : false
    }

    for (const snapshot of familyChipsRef.current) {
      if (!hasActiveFilter) {
        if (snapshot.countEl) snapshot.countEl.textContent = snapshot.initialCount
        if (snapshot.initialEmpty === null) {
          snapshot.linkEl.removeAttribute('data-empty')
        } else {
          snapshot.linkEl.setAttribute('data-empty', snapshot.initialEmpty)
        }
        continue
      }
      const group = document.getElementById(snapshot.slug)
      const visible = group
        ? group.querySelectorAll('li[data-catalog-card]:not([hidden])').length
        : 0
      if (snapshot.countEl) snapshot.countEl.textContent = String(visible)
      if (visible === 0) {
        snapshot.linkEl.setAttribute('data-empty', 'true')
      } else {
        snapshot.linkEl.removeAttribute('data-empty')
      }
    }

    setShown(hasActiveFilter ? result.shown : cards.length)
    setSportCounts(result.sportCounts)
    setAudienceCounts(result.audienceCounts)
  }, [ready, query, activeSport, activeAudience, hasActiveFilter])

  const clearAll = () => {
    setQuery('')
    setSelectedSports([])
    setSelectedAudiences([])
  }

  const clearSearch = () => {
    setQuery('')
    searchInputRef.current?.focus()
  }

  const countText = ru
    ? RU_CATALOG_FILTER.count(shown, total)
    : `${shown} of ${total} ${total === 1 ? 'garment' : 'garments'}`

  return (
    <div className="catalog-filter" data-ready={ready ? '' : undefined}>
      <button
        type="button"
        className="filter-chip catalog-filter__toggle"
        aria-expanded={open}
        aria-controls={barId}
        onClick={() => setOpen((was) => !was)}
      >
        {ru ? RU_CATALOG_FILTER.toggle : 'Search & filter'}
      </button>
      <section
        id={barId}
        className="catalog-filter__bar"
        data-shown={open ? '' : undefined}
        aria-label={ru ? RU_CATALOG_FILTER.barLabel : 'Catalog filters'}
      >
        <div className="catalog-filter__top">
          <div className="catalog-filter__search">
            <label className="visually-hidden" htmlFor={searchId}>
              {ru ? RU_CATALOG_FILTER.label : 'Search garments'}
            </label>
            <svg
              className="catalog-filter__search-icon"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M10.5 10.5L14 14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <input
              ref={searchInputRef}
              id={searchId}
              className="catalog-filter__input"
              type="search"
              autoComplete="off"
              spellCheck={false}
              disabled={!ready}
              placeholder={ru ? RU_CATALOG_FILTER.placeholder : 'Search garments, codes, fabric…'}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            {query.length > 0 ? (
              <button
                type="button"
                className="catalog-filter__clear-search"
                aria-label={ru ? RU_CATALOG_FILTER.clearSearch : 'Clear search'}
                disabled={!ready}
                onClick={clearSearch}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path
                    d="M3 3L11 11M11 3L3 11"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            ) : null}
          </div>

          <div className="catalog-filter__status">
            <p className="catalog-filter__count" aria-live="polite">
              {countText}
            </p>
            {hasActiveFilter ? (
              <button
                type="button"
                className="catalog-filter__clear"
                disabled={!ready}
                onClick={clearAll}
              >
                {ru ? RU_CATALOG_FILTER.clearAll : 'Clear filters'}
              </button>
            ) : null}
          </div>
        </div>

        <div className="catalog-filter__facets">
          <ToggleGroup
            className="catalog-filter__group"
            aria-label={ru ? RU_CATALOG_FILTER.sportGroup : 'Filter by sport'}
            value={selectedSports}
            onValueChange={(next) => setSelectedSports(next)}
            disabled={!ready}
          >
            {TEAMWEAR_SPORTS.map((sport) => {
              const count = sportCounts[sport.key] ?? 0
              const label = ru ? (SPORT_NAMES_RU[sport.label] ?? sport.label) : sport.label
              return (
                <Toggle
                  key={sport.key}
                  value={sport.key}
                  className="filter-chip catalog-filter__chip"
                  data-empty={count === 0 ? 'true' : undefined}
                >
                  {label} <span className="filter-chip__count">{count}</span>
                </Toggle>
              )
            })}
          </ToggleGroup>

          <ToggleGroup
            className="catalog-filter__group"
            aria-label={ru ? RU_CATALOG_FILTER.audienceGroup : 'Filter by audience'}
            value={selectedAudiences}
            onValueChange={(next) => setSelectedAudiences(next as AudienceKey[])}
            disabled={!ready}
          >
            {CATALOG_AUDIENCES.map((audience) => {
              const count = audienceCounts[audience.key] ?? 0
              const label = ru ? RU_CATALOG_FILTER.audiences[audience.key] : audience.label
              return (
                <Toggle
                  key={audience.key}
                  value={audience.key}
                  className="filter-chip catalog-filter__chip"
                  data-empty={count === 0 ? 'true' : undefined}
                >
                  {label} <span className="filter-chip__count">{count}</span>
                </Toggle>
              )
            })}
          </ToggleGroup>
        </div>
      </section>

      {ready && hasActiveFilter && shown === 0 ? (
        <div className="catalog-filter__empty" role="status">
          <p className="catalog-filter__empty-title">
            {ru ? RU_CATALOG_FILTER.emptyTitle : 'No garments match these filters.'}
          </p>
          <p className="catalog-filter__empty-hint">
            {ru
              ? RU_CATALOG_FILTER.emptyHint
              : 'Try clearing a filter chip or broadening your search term.'}
          </p>
          <button type="button" className="btn btn--ghost catalog-filter__reset" onClick={clearAll}>
            {ru ? RU_CATALOG_FILTER.resetEmpty : 'Show all garments'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
