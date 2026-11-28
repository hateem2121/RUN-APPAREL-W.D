'use client'

import { useEffect } from 'react'

/**
 * The home page's shipping map plays ONCE, as it comes into view (audit of 28 Nov 2026). The lines
 * draw out from the works one after another, the names arrive as they land, and the works' ring
 * pulses twice and stops: 4.0 seconds in all, under WCAG 2.2.2's five (Understanding "Pause,
 * Stop, Hide", updated 4 Oct 2026: movement that stops within five seconds needs no pause button).
 * Until 28 Nov the ring breathed for ever (`ship-map-breathe`, the audit's section 8).
 *
 * The server's map is already whole: without this, or under reduced motion, or under automation, the
 * lines, names and pin are simply there and nothing moves. This only marks the map `data-ready` (the
 * lines wait, undrawn) and then `data-seen` once a third of it is on screen (site.css plays it).
 */
export function ShipMapPlay() {
  useEffect(() => {
    if (navigator.webdriver || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const map = document.querySelector<HTMLElement>('.ship-map')
    if (!map) return
    map.dataset.ready = ''
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        seen.disconnect()
        map.dataset.seen = ''
      },
      { threshold: 0.35 },
    )
    seen.observe(map)
    return () => seen.disconnect()
  }, [])
  return null
}
