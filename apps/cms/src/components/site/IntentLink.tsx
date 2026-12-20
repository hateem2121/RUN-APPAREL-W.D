'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { type ComponentProps, startTransition, type SyntheticEvent, useState } from 'react'
import { localHref } from '../../lib/i18n/localHref'
import { intentPrefetchProp, shouldPrefetchOnIntent } from '../../lib/intentPrefetch'

type LinkProps = ComponentProps<typeof Link>

/** True on touch-primary devices where touchstart immediately precedes navigation or scroll. */
export function isTouchPrimary(win: Pick<Window, 'matchMedia'> = window): boolean {
  if (typeof win.matchMedia !== 'function') return false
  return (
    win.matchMedia('(pointer: coarse)').matches ||
    (win.matchMedia('(hover: none)').matches && win.matchMedia('(any-pointer: coarse)').matches)
  )
}

/**
 * `next/link`, fetching its whole page ahead once a visitor shows intent (faster-taps spec,
 * Part 2): the mouse entering it, keyboard focus, or the start of a touch. Before that it
 * prefetches exactly as Next does by default (a page drawn per request: the shared layout only).
 *
 * WHY. On 26 Oct a first tap waited 2.85–3.75 s while the page was drawn; Next's default had
 * fetched 2 KB ahead. `prefetch={true}` fetches the whole page (Next 16.4.3 docs, link.md), and
 * on intent only, as Next's own guide shows ("Hover-triggered prefetch") and Vercel's v0 found
 * necessary: prefetching every visible card multiplied requests 2.9× (nextjs.org/blog, 16 Oct 2026).
 * lib/intentPrefetch.ts decides which links may (never Save-Data, never the viewer's pages).
 */
export function IntentLink({
  prefetch,
  onPointerEnter,
  onFocus,
  onTouchStart,
  ...props
}: LinkProps) {
  const [intent, setIntent] = useState(false)
  // On a Russian page an internal link goes to its Russian twin (lib/i18n/localHref.ts, 2026-11-15).
  const pathname = usePathname()
  const href = typeof props.href === 'string' ? localHref(props.href, pathname) : props.href

  const shown = (event: SyntheticEvent<HTMLAnchorElement>) => {
    if (intent || prefetch === false) return
    const link = event.currentTarget
    const saveData = Boolean(
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
    )
    const allowed = shouldPrefetchOnIntent({
      href: link.href,
      here: new URL(window.location.href),
      saveData,
      download: link.hasAttribute('download'),
      target: link.getAttribute('target'),
    })
    if (allowed) {
      startTransition(() => {
        setIntent(true)
      })
    }
  }

  return (
    <Link
      {...props}
      href={href}
      prefetch={intentPrefetchProp(intent, prefetch)}
      onPointerEnter={(event) => {
        onPointerEnter?.(event)
        if (event.pointerType === 'mouse') shown(event)
      }}
      onFocus={(event) => {
        onFocus?.(event)
        shown(event)
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event)
        if (!isTouchPrimary()) shown(event)
      }}
    />
  )
}
