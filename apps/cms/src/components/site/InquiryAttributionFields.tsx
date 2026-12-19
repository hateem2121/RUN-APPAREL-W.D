'use client'

import { CONSENT_ANSWERED_EVENT } from '@run-apparel/shared'
import { useEffect, useState } from 'react'
import {
  captureEntryAttribution,
  type EntryAttribution,
  readEntryAttribution,
  sanitizeAttributionPath,
  ATTRIBUTION_MAX_LENGTHS,
} from '../../lib/inquiryAttribution'
import type { Locale } from '../../lib/locale'

type FormAttributionState = EntryAttribution & { sourcePage: string }

/**
 * Hidden contact-form inputs carrying sanitized first-touch attribution from tab-scoped
 * `sessionStorage` plus the current page path. `acquisitionChannel` is never sent here —
 * the server derives it from normalized `utmSource`, `utmMedium`, and `referrerDomain`.
 */
export function InquiryAttributionFields({ locale }: { locale: Locale }) {
  const defaultSourcePage = locale === 'ru' ? '/ru/contact' : '/contact'
  const [values, setValues] = useState<FormAttributionState>({
    landingPage: '',
    sourcePage: defaultSourcePage,
    referrerDomain: '',
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
  })

  useEffect(() => {
    const fill = () => {
      const captured = captureEntryAttribution(window)
      const entry = readEntryAttribution(window) ?? captured
      const currentPath =
        sanitizeAttributionPath(window.location.pathname, ATTRIBUTION_MAX_LENGTHS.sourcePage) ||
        defaultSourcePage
      setValues({
        landingPage: entry.landingPage,
        sourcePage: currentPath,
        referrerDomain: entry.referrerDomain,
        utmSource: entry.utmSource,
        utmMedium: entry.utmMedium,
        utmCampaign: entry.utmCampaign,
      })
    }
    fill()
    // Filled again whenever the answer may have changed (owner, 19 Dec 2026): on this page
    // (CONSENT_ANSWERED_EVENT), in another tab (`storage`), or on a page Back brought back
    // (`pageshow`). An Accept brings the source in; a Decline empties the fields before they are sent.
    document.addEventListener(CONSENT_ANSWERED_EVENT, fill)
    window.addEventListener('storage', fill)
    window.addEventListener('pageshow', fill)
    return () => {
      document.removeEventListener(CONSENT_ANSWERED_EVENT, fill)
      window.removeEventListener('storage', fill)
      window.removeEventListener('pageshow', fill)
    }
  }, [defaultSourcePage])

  return (
    <>
      <input type="hidden" name="landingPage" value={values.landingPage} />
      <input type="hidden" name="sourcePage" value={values.sourcePage} />
      <input type="hidden" name="referrerDomain" value={values.referrerDomain} />
      <input type="hidden" name="utmSource" value={values.utmSource} />
      <input type="hidden" name="utmMedium" value={values.utmMedium} />
      <input type="hidden" name="utmCampaign" value={values.utmCampaign} />
    </>
  )
}
