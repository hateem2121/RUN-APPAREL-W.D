'use client'

import { mountSharedCursor } from '@run-apparel/shared'
import { useEffect } from 'react'

/**
 * The viewer's precision cursor — a dot that tracks the pointer exactly and a ring that
 * trails it — on the public site, without Motion. The CSS is the shared one in
 * packages/ui/src/base.css (`.cursor-dot`, `.cursor-ring`, `.has-custom-cursor`), and the
 * plain-DOM controller lives in packages/shared/src/cursorController.ts alongside the
 * viewer's caller. Fine pointers only; never under reduced motion or automation.
 */
export function Cursor() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!fine || navigator.webdriver) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    /*
     * ⚠️ REDUCED MOTION IS FOLLOWED LIVE, NOT READ ONCE (site check-up, 2026-10-22). It was read at
     * mount, so switching "Reduce motion" on mid-visit left the trailing ring running until a
     * reload; `OrderStagesList` and `ProductsFilm` already listen for `change`. `mountSharedCursor`
     * returns its teardown, so it is removed and put back as the preference flips.
     */
    let stop: (() => void) | null = reduced.matches ? null : mountSharedCursor()
    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        stop?.()
        stop = null
      } else if (!stop) {
        stop = mountSharedCursor()
      }
    }
    reduced.addEventListener('change', onMotionChange)
    return () => {
      reduced.removeEventListener('change', onMotionChange)
      stop?.()
    }
  }, [])

  return null
}
