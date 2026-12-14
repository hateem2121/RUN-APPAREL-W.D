'use client'

import { CONSENT_VISIBILITY_EVENT, normalizeWhatsAppNumber } from '@run-apparel/shared'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import type { Locale } from '../../lib/locale'
import { IntentLink as Link } from './IntentLink'

/** The in-page primary CTAs the sticky bar steps aside for while they are on screen. */
const IN_PAGE_PRIMARY_CTA =
  'main .site-actions .btn--primary, main .works-ask__actions .btn--primary'

/** The site footer: the sticky bar steps aside while any of it is visible above the bar. */
const FOOTER_SELECTOR = '.site-footer'

/** The cookie consent banner: the sticky bar steps aside while it is open. */
const CONSENT_SELECTOR = '.consent'

/** Full-bleed sticky stages that own the bottom edge of the viewport while on screen. */
const FULL_BLEED_STAGE_SELECTOR = '.order-stages, .about-hero'

/** How much of an in-page primary CTA counts as visible (matches viewer actionBarStepsAside). */
const CTA_VISIBLE_RATIO = 0.95

/** Whether the current pathname is the contact page (English or Russian). */
export function isContactPath(pathname: string | null): boolean {
  return pathname === '/contact' || pathname === '/ru/contact'
}

/**
 * Builds the `https://wa.me/<digits>?text=...` link with a concise page-context message so a buyer
 * tapping from any mobile page lands in WhatsApp with the current page already noted.
 */
export function buildMobileWhatsAppHref(
  whatsappNumber: string,
  pathname: string | null,
  locale: Locale = 'en',
): string {
  const digits = normalizeWhatsAppNumber(whatsappNumber)
  const path = pathname && pathname.length > 0 ? pathname : locale === 'ru' ? '/ru' : '/'
  const message =
    locale === 'ru'
      ? path === '/ru'
        ? 'Здравствуйте, RUN APPAREL! Смотрю сайт wear-run.com и хочу обсудить заказ.'
        : `Здравствуйте, RUN APPAREL! Смотрю страницу ${path} на wear-run.com и хочу обсудить заказ.`
      : path === '/'
        ? 'Hi RUN APPAREL, I am visiting wear-run.com and would like to discuss a custom order.'
        : `Hi RUN APPAREL, I am looking at ${path} on wear-run.com and would like to discuss a custom order.`
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

/**
 * Mobile-only sticky bottom contact bar (`max-width: 899px` in `site.css`), modeled on the 3D
 * viewer's `MobileActionBar`.
 *
 * Renders both links in server HTML so navigation works with JavaScript disabled. Automatically
 * sets `data-tucked` (non-interactive and removed from keyboard tab order) on `/contact` and
 * `/ru/contact`, whenever `SiteFooter` enters view, whenever an in-page `.site-actions` primary
 * CTA is visible, whenever a full-bleed sticky stage (`.order-stages` or `.about-hero`)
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
  const tucked = onContact || tuckedByPage

  useEffect(() => {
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

  const ru = locale === 'ru'
  const whatsappHref = buildMobileWhatsAppHref(whatsappNumber, pathname, locale)
  const contactHref = ru ? '/ru/contact' : '/contact'
  const tabIndex = tucked ? -1 : undefined

  return (
    <aside
      ref={bar}
      className="site-action-bar"
      aria-label={ru ? 'Контакты' : 'Contact'}
      data-tucked={tucked ? '' : undefined}
    >
      <a
        className="btn site-action-bar__whatsapp"
        href={whatsappHref}
        rel="noopener"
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
      </a>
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
