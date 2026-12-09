'use client'

import {
  CONSENT_ANSWERED_EVENT,
  CONSENT_OPEN_EVENT,
  questionAvailable,
  safeStorage,
} from '@run-apparel/shared'
import { useEffect, useState } from 'react'
import { useLocale } from '../../lib/i18n/uiClient'

/**
 * The privacy page's "change your cookie choice" button.
 *
 * Withdrawing a choice has to be as easy as making it. Both footers carry a "Cookies" link
 * that does the same from any page (`ConsentLink.tsx`); this one is for the visitor already
 * reading the notice. It only asks `ConsentBanner` (mounted in the layout) to show itself.
 *
 * ⚠️ HIDDEN UNDER GLOBAL PRIVACY CONTROL WITHOUT A STORED ACCEPT (owner, 9 Dec 2026). That visitor
 * is treated as declining and the banner will not open, so the button would do nothing: the worst
 * way to fail (`CONSENT_COPY.change`). The sentence above it says how to accept instead. It is
 * drawn on the server and on first paint, and hidden only once the browser has been asked, so the
 * page's HTML stays the same for everyone.
 */
export function ConsentChange() {
  // Russian section (2026-11-15): the page's language from its address, no props.
  const ru = useLocale() === 'ru'
  const [available, setAvailable] = useState(true)
  useEffect(() => {
    // Asked again after every answer: on this page (the question's own event), in another tab
    // (`storage`) and on a Back restore (`pageshow`). A Decline made before the trackers started
    // does not reload the page, so asking once on load left a button that did nothing (fresh
    // review, 9 Dec 2026).
    const check = () =>
      setAvailable(
        questionAvailable(
          safeStorage(() => window.localStorage),
          navigator,
        ),
      )
    check()
    document.addEventListener(CONSENT_ANSWERED_EVENT, check)
    window.addEventListener('storage', check)
    window.addEventListener('pageshow', check)
    return () => {
      document.removeEventListener(CONSENT_ANSWERED_EVENT, check)
      window.removeEventListener('storage', check)
      window.removeEventListener('pageshow', check)
    }
  }, [])
  if (!available) return null
  return (
    <button
      type="button"
      className="btn btn--ghost"
      onClick={() => document.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
    >
      {ru ? 'Изменить выбор файлов cookie' : 'Change your cookie choice'}
    </button>
  )
}
