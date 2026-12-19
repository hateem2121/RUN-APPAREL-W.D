'use client'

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
