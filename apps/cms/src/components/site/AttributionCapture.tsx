'use client'

import { CONSENT_ANSWERED_EVENT } from '@run-apparel/shared'
import { useEffect } from 'react'
import { captureEntryAttribution } from '../../lib/inquiryAttribution'

/**
 * Records first-touch landing path, external referrer host, and UTM parameters in
 * tab-scoped `sessionStorage`, only once the visitor has accepted the cookie question
 * (owner, 19 Dec 2026). Tried on load (an earlier Accept) and again when the question is
 * answered, so an Accept on the first page still keeps that page's own referrer.
 * Sets no cookies, only reads the cookie answer from `localStorage`, and renders nothing.
 */
export function AttributionCapture() {
  useEffect(() => {
    const capture = () => captureEntryAttribution(window)
    capture()
    document.addEventListener(CONSENT_ANSWERED_EVENT, capture)
    return () => document.removeEventListener(CONSENT_ANSWERED_EVENT, capture)
  }, [])
  return null
}
