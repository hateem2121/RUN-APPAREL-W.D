'use client'

import { ruPath } from '@run-apparel/shared'
import { useEffect, useRef } from 'react'
import { RU_CARD_WORDS } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'
import { useQuoteList } from '../../lib/quoteList'
import { attachMobileBarFocusClearance } from './MobileContactBar'

/**
 * The button that opens the contact form with every garment picked on /products filled in
 * (`lib/quoteList.ts`). Drawn only once something is picked; the status box around it is always
 * there, so a screen reader hears the count change, and hears it when the last garment is taken out
 * (an emptied status says nothing by itself).
 */
export function QuoteBar() {
  const ru = useLocale() === 'ru'
  const list = useQuoteList() ?? []
  const bar = useRef<HTMLDivElement>(null)
  const shown = list.length > 0
  useEffect(() => {
    if (!shown || !bar.current) return
    return attachMobileBarFocusClearance(bar.current, document, window)
  }, [shown])
  const path = `/contact?garments=${list.join(',')}#inquiry`
  return (
    <div ref={bar} className="quote-bar" role="status">
      {shown ? (
        <a className="btn btn--primary" href={ru ? ruPath(path) : path}>
          {ru ? RU_CARD_WORDS.request(list.length) : `Request a quote (${list.length})`}
        </a>
      ) : (
        <span className="visually-hidden">{ru ? RU_CARD_WORDS.none : 'Nothing in your quote'}</span>
      )}
    </div>
  )
}
