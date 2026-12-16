'use client'

import { watchFooterGlow } from '@run-apparel/shared'
import { useEffect, useRef } from 'react'

/**
 * ONE light for the whole slab, positioned from the cursor ring's TRAILED point via
 * the cursor bus — never from the raw pointer. Three layers ride with it: a soft volt
 * halo on the ground (`screen`), a transfer disc in full volt through `multiply` — so
 * anything lighter than the slab under it takes the colour and the ground barely
 * changes — and the blueprint grid drawn again in volt, masked to the point and to the
 * base grid's own bottom fade. The wordmark's spotlight is driven from here too.
 *
 * Over content the halo drops to a third and the content carries the light. Entering
 * content is immediate; LEAVING it waits 300ms (watchFooterGlow in @run-apparel/shared),
 * so crossing the gap between two rows of the 2×2 does not dim-and-relight the halo —
 * measured 2026-09-05: four toggles per crossing without it, one with it.
 *
 * Attaches to its PARENT (the slab) so the footer stays server-rendered. Runs only
 * while the cursor publishes, which is only on fine pointers with motion allowed and
 * outside automation — so the glow is exactly as present as the cursor it belongs to.
 * The CSS hides the layers in the same cases.
 */
export function FooterGlow() {
  const first = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const slab = first.current?.parentElement
    if (!slab) return
    return watchFooterGlow(slab)
  }, [])

  return (
    <>
      <div className="footer-glow footer-glow--grid" aria-hidden="true" ref={first} />
      <div className="footer-glow footer-glow--transfer" aria-hidden="true" />
      <div className="footer-glow footer-glow--halo" aria-hidden="true" />
    </>
  )
}
