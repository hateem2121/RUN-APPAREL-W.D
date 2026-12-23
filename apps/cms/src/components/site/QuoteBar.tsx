'use client'

import { ruPath } from '@run-apparel/shared'
import { RU_CARD_WORDS } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'
import { useQuoteList } from '../../lib/quoteList'

/**
 * The button that opens the contact form with every garment picked on /products filled in
 * (`lib/quoteList.ts`). Drawn only once something is picked; the status box around it is always
 * there, so a screen reader hears the count change.
 */
export function QuoteBar() {
  const ru = useLocale() === 'ru'
  const list = useQuoteList() ?? []
  const path = `/contact?garments=${list.join(',')}#inquiry`
  return (
    <div className="quote-bar" role="status">
      {list.length > 0 ? (
        <a className="btn btn--primary" href={ru ? ruPath(path) : path}>
          {ru ? RU_CARD_WORDS.request(list.length) : `Request a quote (${list.length})`}
        </a>
      ) : null}
    </div>
  )
}
