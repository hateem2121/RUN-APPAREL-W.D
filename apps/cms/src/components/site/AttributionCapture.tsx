'use client'

import { useEffect } from 'react'
import { captureEntryAttribution } from '../../lib/inquiryAttribution'

/**
 * Records first-touch landing path, external referrer host, and UTM parameters in
 * tab-scoped `sessionStorage` on initial page load. Uses no cookies or `localStorage`
 * and renders nothing.
 */
export function AttributionCapture() {
  useEffect(() => {
    captureEntryAttribution(window)
  }, [])
  return null
}
