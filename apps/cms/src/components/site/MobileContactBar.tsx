'use client'

import {
  buildContextualWhatsAppUrl,
  CONSENT_VISIBILITY_EVENT,
  type FocusRect,
  liftClearOfBottomOverlay,
} from '@run-apparel/shared'
import { usePathname } from 'next/navigation'
import { type FocusEvent as ReactFocusEvent, useEffect, useRef, useState } from 'react'
import { contactInquiryHref, isContactPath } from '../../lib/inquiryForm'
import type { Locale } from '../../lib/locale'
import { ExternalContactLink } from './ExternalContactLink'
import { IntentLink as Link } from './IntentLink'

export { isContactPath }

/** The in-page primary CTAs the sticky bar steps aside for while they are on screen. */
const IN_PAGE_PRIMARY_CTA =
  'main .site-actions .btn--primary, main .works-ask__actions .btn--primary, main .guide-intro__action .btn--primary'

/** The site footer: the sticky bar steps aside while any of it is visible above the bar. */
const FOOTER_SELECTOR = '.site-footer'

/** The cookie consent banner: the sticky bar steps aside while it is open. */
const CONSENT_SELECTOR = '.consent'

/** Full-bleed stages that own the bottom edge of the viewport while on screen. */
// `.ball-film__screen`: YouTube refuses anything lying over its player (2 Jan 2027).
const FULL_BLEED_STAGE_SELECTOR = '.order-stages, .about-hero, .ball-film__screen'

/** How long after a focus move the returning bar still counts as brought back by it. */
const JUST_MOVED_MS = 500

/** How much of an in-page primary CTA counts as visible (matches viewer actionBarStepsAside). */
const CTA_VISIBLE_RATIO = 0.95

/**
 * Builds the `https://wa.me/<digits>?text=...` link with a concise page-context message so a buyer
 * tapping from any mobile page lands in WhatsApp with the current page already noted.
 */
export function buildMobileWhatsAppHref(
  whatsappNumber: string,
  pathname: string | null,
  locale: Locale = 'en',
): string {
  const path = pathname && pathname.length > 0 ? pathname : locale === 'ru' ? '/ru' : '/'
  return buildContextualWhatsAppUrl(whatsappNumber, locale, { kind: 'page', path })
}

/**
 * Computes `tabIndex` for the mobile contact bar's links.
 * Defers setting `tabIndex={-1}` while keyboard focus is inside the bar so focused links never
 * vanish or lose focusability while active (WCAG 2.2 SC 2.4.7, G149, F55, F78).
 */
export function resolveActionBarTabIndex(tucked: boolean, focusedWithin: boolean): -1 | undefined {
  return tucked && !focusedWithin ? -1 : undefined
}

/** Whether a `blur`/`focusout` event moves focus outside the bar container. */
export function isFocusLeavingContainer(
  container: { contains(other: Node | null): boolean },
  relatedTarget: EventTarget | null,
): boolean {
  if (!relatedTarget) return true
  return !container.contains(relatedTarget as Node)
}

export interface FocusClearanceElement {
  contains(other: Node | null): boolean
  getBoundingClientRect(): FocusRect & { readonly height: number }
}

export interface FocusClearanceDocument {
  addEventListener(
    type: 'focusin',
    listener: (event: { readonly target: EventTarget | null }) => void,
  ): void
  removeEventListener(
    type: 'focusin',
    listener: (event: { readonly target: EventTarget | null }) => void,
  ): void
  querySelector(
    selector: string,
  ): { getBoundingClientRect(): FocusRect & { readonly height: number } } | null
}

export interface FocusClearanceWindow {
  readonly innerHeight: number
  getComputedStyle(element: Element): {
    readonly display: string
    readonly visibility: string
  }
  scrollBy(options: { top: number; behavior: 'instant' }): void
}

function hasBoundingRect(target: EventTarget | null): target is Element {
  return (
    typeof target === 'object' &&
    target !== null &&
    'getBoundingClientRect' in target &&
    typeof (target as { getBoundingClientRect: unknown }).getBoundingClientRect === 'function'
  )
}

/**
 * Attaches a `focusin` listener that scrolls overlapping external focused controls clear of
 * `.site-action-bar` on WebKit and any browser that does not auto-scroll already-in-viewport
 * elements (WCAG 2.2 SC 2.4.11).
 */
export function attachMobileBarFocusClearance(
  barEl: FocusClearanceElement,
  doc: FocusClearanceDocument,
  win: FocusClearanceWindow,
  /** A control that took the focus just before the bar came: cleared at once, as if focused now. */
  alreadyFocused: EventTarget | null = null,
): () => void {
  const keepClear = (event: { readonly target: EventTarget | null }) => {
    const target = event.target
    if (!hasBoundingRect(target) || barEl.contains(target)) return
    const style = win.getComputedStyle(barEl as Element)
    if (style.display === 'none' || style.visibility === 'hidden') return
    const barBox = barEl.getBoundingClientRect()
    if (barBox.height <= 0) return
    const targetBox = target.getBoundingClientRect()
    const headerRect = doc.querySelector('.notch-shell')?.getBoundingClientRect()
    const topInset =
      headerRect && headerRect.height > 0 && headerRect.bottom > 0 ? headerRect.bottom : 0
    const lift = liftClearOfBottomOverlay(barBox, targetBox, win.innerHeight, { topInset })
    if (lift > 0) {
      win.scrollBy({ top: lift, behavior: 'instant' })
    }
  }
  if (alreadyFocused) keepClear({ target: alreadyFocused })
  doc.addEventListener('focusin', keepClear)
  return () => doc.removeEventListener('focusin', keepClear)
}

/**
 * Mobile-only sticky bottom contact bar (`max-width: 899px` in `site.css`), modeled on the 3D
 * viewer's `MobileActionBar`.
 *
 * Renders both links in server HTML so navigation works with JavaScript disabled. Automatically
 * sets `data-tucked` (non-interactive and removed from keyboard tab order) on `/contact` and
 * `/ru/contact`, whenever `SiteFooter` enters view, whenever an in-page `.site-actions` primary
 * CTA is visible, whenever a full-bleed stage (`.order-stages` or `.about-hero`)
 * occupies the viewport, or while `ConsentBanner` is open.
 */
export function MobileContactBar({
  whatsappNumber,
  locale = 'en',
}: {
  whatsappNumber: string
  locale?: Locale
}) {
  const pathname = usePathname()
  const bar = useRef<HTMLElement>(null)
  const onContact = isContactPath(pathname)
  const [tuckedByPage, setTuckedByPage] = useState(false)
  const [focusedWithin, setFocusedWithin] = useState(false)
  const tucked = onContact || tuckedByPage

  useEffect(() => {
    setFocusedWithin(false)
    if (isContactPath(pathname)) {
      setTuckedByPage(false)
      return
    }
    const barEl = bar.current
    if (!barEl) return
    const doc = barEl.ownerDocument

    let footerShows = false
    let consentOpen = Boolean(doc.querySelector(CONSENT_SELECTOR))
    const visibleCtas = new Set<Element>()
    const visibleStages = new Set<Element>()

    const stages = [...doc.querySelectorAll(FULL_BLEED_STAGE_SELECTOR)]
    const vh = doc.defaultView?.innerHeight ?? 0
    for (const stage of stages) {
      const rect = stage.getBoundingClientRect()
      if (rect.height > 0 && rect.bottom > 0 && rect.top < vh) {
        visibleStages.add(stage)
      }
    }

    const decide = () => {
      setTuckedByPage(consentOpen || footerShows || visibleCtas.size > 0 || visibleStages.size > 0)
    }
    decide()

    const onConsentVisibility = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail
      const nextConsent =
        typeof detail?.open === 'boolean'
          ? detail.open
          : Boolean(doc.querySelector(CONSENT_SELECTOR))
      if (nextConsent !== consentOpen) {
        consentOpen = nextConsent
        decide()
      }
    }
    doc.addEventListener(CONSENT_VISIBILITY_EVENT, onConsentVisibility)

    if (typeof IntersectionObserver === 'undefined') {
      return () => {
        doc.removeEventListener(CONSENT_VISIBILITY_EVENT, onConsentVisibility)
      }
    }

    const footer = doc.querySelector(FOOTER_SELECTOR)
    const ctas = [...doc.querySelectorAll(IN_PAGE_PRIMARY_CTA)]
    let observers: IntersectionObserver[] = []
    let inset = -1

    const watch = () => {
      const next = Math.ceil(barEl.getBoundingClientRect().height)
      if (next === inset) return
      inset = next
      for (const observer of observers) observer.disconnect()
      observers = []
      visibleCtas.clear()
      visibleStages.clear()
      const currentVh = doc.defaultView?.innerHeight ?? 0
      for (const stage of stages) {
        const rect = stage.getBoundingClientRect()
        if (rect.height > 0 && rect.bottom > 0 && rect.top < currentVh) {
          visibleStages.add(stage)
        }
      }
      footerShows = false

      if (ctas.length > 0) {
        const ctaObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.intersectionRatio >= CTA_VISIBLE_RATIO) {
                visibleCtas.add(entry.target)
              } else {
                visibleCtas.delete(entry.target)
              }
            }
            decide()
          },
          { rootMargin: '0px', threshold: CTA_VISIBLE_RATIO },
        )
        for (const cta of ctas) ctaObserver.observe(cta)
        observers.push(ctaObserver)
      }

      if (stages.length > 0) {
        const stageObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                visibleStages.add(entry.target)
              } else {
                visibleStages.delete(entry.target)
              }
            }
            decide()
          },
          { rootMargin: '0px', threshold: 0 },
        )
        for (const stage of stages) stageObserver.observe(stage)
        observers.push(stageObserver)
      }

      if (footer) {
        const footerObserver = new IntersectionObserver(
          (entries) => {
            const latest = entries.at(-1)
            if (!latest) return
            footerShows = latest.isIntersecting
            decide()
          },
          { rootMargin: `0px 0px -${inset}px 0px`, threshold: 0 },
        )
        footerObserver.observe(footer)
        observers.push(footerObserver)
      }
    }

    watch()
    const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(watch)
    resizes?.observe(barEl)

    return () => {
      for (const observer of observers) observer.disconnect()
      resizes?.disconnect()
      doc.removeEventListener(CONSENT_VISIBILITY_EVENT, onConsentVisibility)
    }
  }, [pathname])

  /*
   * A focus that moves the page a little can bring the bar back ON TOP of the control it just
   * reached: Safari's engine, /faq, 23 Dec 2026. So a move made while the bar is away is noted, and
   * its control cleared when the bar returns. Only a move just made: later, it would pull the page
   * back from someone who is scrolling away with a wheel.
   */
  const movedAt = useRef(Number.NEGATIVE_INFINITY)
  useEffect(() => {
    const barEl = bar.current
    const doc = barEl?.ownerDocument
    const win = doc?.defaultView
    if (!barEl || !doc || !win) return
    if (tucked) {
      const note = () => {
        movedAt.current = performance.now()
      }
      doc.addEventListener('focusin', note)
      return () => doc.removeEventListener('focusin', note)
    }
    const justMoved = performance.now() - movedAt.current < JUST_MOVED_MS
    return attachMobileBarFocusClearance(barEl, doc, win, justMoved ? doc.activeElement : null)
  }, [tucked])

  const ru = locale === 'ru'
  const whatsappHref = buildMobileWhatsAppHref(whatsappNumber, pathname, locale)
  const contactHref = contactInquiryHref(pathname)
  const tabIndex = resolveActionBarTabIndex(tucked, focusedWithin)

  const handleFocus = () => {
    setFocusedWithin(true)
  }

  const handleBlur = (event: ReactFocusEvent<HTMLElement>) => {
    if (isFocusLeavingContainer(event.currentTarget, event.relatedTarget)) {
      setFocusedWithin(false)
    }
  }

  return (
    <aside
      ref={bar}
      className="site-action-bar"
      aria-label={ru ? 'Контакты' : 'Contact'}
      data-tucked={tucked ? '' : undefined}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <ExternalContactLink
        className="btn site-action-bar__whatsapp"
        href={whatsappHref}
        place="mobile-bar"
        locale={locale}
        tabIndex={tabIndex}
      >
        <svg
          className="site-action-bar__icon"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3.5 10a6.5 6.5 0 1 1 2.2 4.88L3 16l.85-2.6A6.47 6.47 0 0 1 3.5 10Z" />
        </svg>
        <span>{ru ? 'Написать в WhatsApp' : 'WhatsApp us'}</span>
      </ExternalContactLink>
      <Link
        className="btn btn--ghost site-action-bar__contact"
        href={contactHref}
        tabIndex={tabIndex}
      >
        <svg
          className="site-action-bar__icon"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <rect x="2.5" y="4.5" width="15" height="11" rx="1.5" />
          <path d="m3.5 5.5 6.5 5 6.5-5" />
        </svg>
        <span>{ru ? 'Обсудить проект' : 'Start a conversation'}</span>
      </Link>
    </aside>
  )
}
