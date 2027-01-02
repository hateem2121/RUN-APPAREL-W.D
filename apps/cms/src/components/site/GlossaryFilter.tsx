'use client'

import { useEffect, useId, useState } from 'react'
import { normalizeCatalogText } from '../../lib/garmentSearch'
import { RU_CATALOG_FILTER, RU_GLOSSARY_FILTER } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'

/**
 * The glossary's "Filter terms" box (PLAN.md D6). The page is complete without it: every term is
 * server-rendered. With it, each keystroke hides the terms whose name and definition do not
 * contain the words, and a category with none left. It moves no focus and reloads nothing.
 *
 * ⚠️ IN THE SERVER'S PAGE, HELD INVISIBLE UNTIL ITS SCRIPT RUNS (look-and-feel audit, 28 Nov 2026).
 * It used to appear only once the script ran, 138px tall above every term, and at 390px the page
 * jumped 0.063 on every load (4 of 4). Now it holds its room from the first paint, and until it
 * works it is `visibility: hidden` and its input disabled, so nothing can see, reach or type into a
 * box that would do nothing; with scripting off, `@media (scripting: none)` removes it (site.css).
 */
export function GlossaryFilter({ total }: { total: number }) {
  const id = useId()
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const [ready, setReady] = useState(false)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(total)

  useEffect(() => setReady(true), [])

  useEffect(() => {
    // Russian is typed with «е» for «ё»: 19 of the glossary's words found nothing (live, 23 Dec 2026).
    const words = normalizeCatalogText(query)
    let count = 0
    const firstVisible = new Map<string, string>()
    for (const term of document.querySelectorAll<HTMLElement>('[data-glossary-term]')) {
      const match = !words || normalizeCatalogText(term.textContent ?? '').includes(words)
      term.hidden = !match
      if (match) {
        count++
        const letter = term.dataset.glossaryLetter
        if (letter && term.id && !firstVisible.has(letter)) {
          firstVisible.set(letter, term.id)
        }
      }
    }
    for (const group of document.querySelectorAll<HTMLElement>('[data-glossary-group]')) {
      group.hidden = !group.querySelector('[data-glossary-term]:not([hidden])')
    }
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      '.glossary-letters__row [data-glossary-letter-link]',
    )) {
      const letter = link.dataset.glossaryLetterLink
      const targetId = letter ? firstVisible.get(letter) : undefined
      if (targetId) {
        link.setAttribute('href', `#${targetId}`)
        link.removeAttribute('aria-hidden')
      } else {
        link.removeAttribute('href')
        link.setAttribute('aria-hidden', 'true')
      }
    }
    setShown(count)
  }, [query])

  return (
    <div className="glossary-filter" data-ready={ready ? '' : undefined}>
      <label className="inquiry-form__label" htmlFor={id}>
        {ru ? RU_GLOSSARY_FILTER.label : 'Filter terms'}
      </label>
      <input
        className="inquiry-form__input glossary-filter__input"
        id={id}
        type="search"
        autoComplete="off"
        spellCheck={false}
        disabled={!ready}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      <p className="glossary-filter__count" aria-live="polite">
        {ru ? RU_GLOSSARY_FILTER.count(shown, total) : `${shown} of ${total} terms`}
      </p>
      {ready && shown === 0 ? (
        <div className="glossary-filter__empty">
          {/* Not a live line: the count above is always here and already says 0 (D77). */}
          <p>{ru ? RU_GLOSSARY_FILTER.empty : 'No terms match this search.'}</p>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setQuery('')
              document.getElementById(id)?.focus()
            }}
          >
            {ru ? RU_CATALOG_FILTER.clearSearch : 'Clear search'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
