'use client'

import {
  isMotionReduced,
  MOTION_SWITCH_NAMES,
  MOTION_SWITCH_WORDS,
  subscribeMotion,
  toggleMotion,
} from '@run-apparel/shared'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { isRussianPath, RU_MOTION_NAMES, RU_MOTION_WORDS } from '../../lib/i18n/islandWords'

/**
 * The global reduced-motion switch, in the shared notch bar (WCAG 2.2 SC 2.2.2, G186 / G4).
 *
 * Mirrors `ThemeSwitch.tsx`:
 * - Zero props so `SiteHeader` stays a Server Component and nothing is serialised into HTML.
 * - Both faces are always rendered and `packages/ui/src/notch.css` shows the active face via
 *   `data-motion="reduced"` or `@media (prefers-reduced-motion: reduce)`, so the accessible name
 *   and icon are right before hydration.
 * - Writes `localStorage` only when pressed; plain visits write nothing.
 */
export function MotionSwitch() {
  const russian = isRussianPath(usePathname())
  const names = russian ? RU_MOTION_NAMES : MOTION_SWITCH_NAMES
  const words = russian ? RU_MOTION_WORDS : MOTION_SWITCH_WORDS
  const [title, setTitle] = useState<string | undefined>(undefined)

  useEffect(() => {
    const sync = (reduced: boolean) => setTitle(reduced ? names.toResume : names.toReduce)
    sync(isMotionReduced())
    return subscribeMotion(sync)
  }, [names])

  const onClick = () => {
    const reduced = toggleMotion()
    setTitle(reduced ? names.toResume : names.toReduce)
  }

  return (
    <button type="button" className="motion-toggle" title={title} onClick={onClick}>
      <span className="motion-toggle__face motion-toggle__face--to-reduce">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" />
          <rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor" />
        </svg>
        <span className="motion-toggle__words" aria-hidden="true">
          {words.toReduce}
        </span>
        <span className="visually-hidden">{names.toReduce}</span>
      </span>
      <span className="motion-toggle__face motion-toggle__face--to-resume">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M8 5.5v13l10.5-6.5L8 5.5Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
        <span className="motion-toggle__words" aria-hidden="true">
          {words.toResume}
        </span>
        <span className="visually-hidden">{names.toResume}</span>
      </span>
    </button>
  )
}
