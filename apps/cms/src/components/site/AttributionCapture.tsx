'use client'

import { CONSENT_ANSWERED_EVENT } from '@run-apparel/shared'
import { useEffect } from 'react'
import { captureEntryAttribution, rememberEntryAttribution } from '../../lib/inquiryAttribution'

/**
 * Records first-touch landing path, external referrer host, and UTM parameters in
 * tab-scoped `sessionStorage`, only once the visitor has accepted the cookie question
 * (owner, 19 Dec 2026). Holds a volatile in-memory snapshot on initial mount so client-side
 * navigation before Accept preserves landing attribution without writing any storage.
 * Sets no cookies, only reads the cookie answer from `localStorage`, and renders nothing.
 */
export function AttributionCapture() {
  useEffect(() => {
    const capture = () => captureEntryAttribution(window)
    rememberEntryAttribution(window)
    capture()
    document.addEventListener(CONSENT_ANSWERED_EVENT, capture)
    window.addEventListener('storage', capture)
    window.addEventListener('pageshow', capture)
    return () => {
      document.removeEventListener(CONSENT_ANSWERED_EVENT, capture)
      window.removeEventListener('storage', capture)
      window.removeEventListener('pageshow', capture)
    }
  }, [])
  return null
}
