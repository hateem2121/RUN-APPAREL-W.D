import { type TrackerWindow, trackerEvent } from './consent.ts'

/**
 * How a buyer reached out without the form: a tap on the WhatsApp, phone or email link.
 *
 * Checked 2026-10-29: Google Analytics counted the form's `inquiry_sent` but recorded no tap on
 * WhatsApp, the phone number or the mailbox, so nobody could tell how a visitor who skipped the
 * form reached out, or from which channel. Those links are on every page (footer), on the buyer
 * pages, on /contact and on the garment pages.
 *
 * ⚠️ NOT THE SAME COUNT AS THE GARMENT PAGES' `email_clicked` AND `whatsapp_clicked`
 * (`VIEWER_ANALYTICS_EVENTS`, sent by the viewer's footer to the site's own store with
 * `sendBeacon`, no consent needed because no third party is involved). Those cover the garment
 * pages only, never the phone number, and carry no Google traffic source. This one goes to Google
 * Analytics, so a tap can be laid beside the visit's channel, on every page, once the visitor
 * accepted.
 */
export const CONTACT_CLICK_EVENT = 'contact_click'

/** HTML attribute naming which button or section a contact link sits in (`hero`, `footer`, …). */
export const CONTACT_PLACE_ATTR = 'data-contact-place'

export type ContactMethod = 'whatsapp' | 'phone' | 'email' | 'booking'

/**
 * The owner's booking page, linked through the site's `/meeting` forward so the calendar can move
 * without a code change (`HANDED_BACK_TO_HELP` in `siteHostRules.mjs` hands `/meeting` to
 * wear-run.help).
 */
export const BOOKING_URL = 'https://wear-run.com/meeting'

export const CONTACT_PLACES = [
  'hero',
  'form',
  'details',
  'inquiry-done',
  'closing',
  'footer-tab',
  'footer',
  'garment-top',
  'garment-bar',
  'garment-section',
  'garment-error',
  'mobile-bar',
  'template',
  'works-ask',
  'floor-call',
  'mid-guide',
] as const

export type ContactPlace = (typeof CONTACT_PLACES)[number]

export const ALLOWED_PLACES: ReadonlySet<string> = new Set(CONTACT_PLACES)

/**
 * Attributes for every external contact or booking link so it opens in a new tab without exposing
 * `window.opener` and carries a typed, allow-listed `data-contact-place` slug.
 */
export function externalContactLinkProps(place: ContactPlace): {
  target: '_blank'
  rel: 'noopener noreferrer'
  [CONTACT_PLACE_ATTR]: ContactPlace
} {
  return {
    target: '_blank',
    rel: 'noopener noreferrer',
    [CONTACT_PLACE_ATTR]: place,
  }
}

/**
 * Normalise a `data-contact-place` value against the fixed allow-list of known contact surfaces
 * (`CONTACT_PLACES`), returning null for anything else so no phone number, email address, URL, or
 * unlisted word can ever be sent as `place`.
 */
export function contactPlace(raw: string | null | undefined): ContactPlace | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  return ALLOWED_PLACES.has(value) ? (value as ContactPlace) : null
}

/**
 * Which kind of contact a link is, or null when it is not one.
 *
 * ⚠️ ONLY THE BUYERS' MAILBOX COUNTS. The site also links the jobs (hr@) and press mailboxes, and a
 * tap on those is not a buyer reaching out. The address is passed in (the site settings hold it,
 * and the owner can change it in the CMS) rather than written here.
 *
 * ⚠️ WHATSAPP AND BOOKING ARE MATCHED BY EXACT HOST (AND PATH FOR `/meeting`), NOT BY SUBSTRING:
 * `wa.me.example.com`, `notwa.me`, `wear-run.com.example/meeting` and `wear-run.com/meetings` must
 * not count.
 */
export function contactMethod(href: string, inquiryEmail: string): ContactMethod | null {
  const value = href.trim()
  const lower = value.toLowerCase()
  if (lower.startsWith('tel:')) return 'phone'
  if (lower.startsWith('mailto:')) {
    try {
      const address = decodeURIComponent(lower.slice('mailto:'.length).split('?')[0] ?? '')
      return address.trim() === inquiryEmail.trim().toLowerCase() ? 'email' : null
    } catch {
      return null
    }
  }
  // Exact host match (and exact `/meeting` path for booking): this package has no `URL` type, and
  // patterns this small need none.
  if (WHATSAPP_LINK.test(value)) return 'whatsapp'
  if (BOOKING_LINK.test(value)) return 'booking'
  return null
}

const WHATSAPP_LINK = /^https?:\/\/wa\.me(?=[/?#]|$)/i
const BOOKING_LINK = /^https?:\/\/wear-run\.com\/meeting\/?(?=[?#]|$)/i

/** The part of `window` a click listener needs, on top of what the trackers touch. */
export interface ClickWindow extends TrackerWindow {
  document: TrackerWindow['document'] & {
    addEventListener(
      type: 'click',
      listener: (event: { target: unknown }) => void,
      capture?: boolean,
    ): void
    removeEventListener(
      type: 'click',
      listener: (event: { target: unknown }) => void,
      capture?: boolean,
    ): void
  }
}

/**
 * Send one `contact_click` to Google Analytics (and PostHog/Meta) for each tap on a contact link.
 * Returns the call that stops listening.
 *
 * ⚠️ IT LISTENS FROM THE START, NOT FROM `startTrackers`. `trackerEvent` checks, at the moment of
 * the tap, whether the visitor accepted, so a tap before Accept or after Decline queues nothing
 * and an Accept given later on the same page starts counting without a reload. Listening
 * unconditionally also keeps the browser tests honest: they run under webdriver, where the
 * banner starts nothing, and mark the trackers started themselves (`e2e/keyEvents.spec.ts`).
 *
 * ⚠️ CAPTURE PHASE, so a link whose own handler stops the click still counts.
 *
 * ⚠️ THE EVENT CARRIES ONLY THE METHOD AND (WHEN MARKED) THE PLACE SLUG. Never the number or the
 * address: Analytics already records the page, and a contact detail is not something to send to a
 * third party.
 *
 * `earlier`: what was tapped on the garment page's first screen before this code arrived (index.html
 * notes a tap there only after a stored Accept; owner, 18 Dec 2026, "Yes, count them"), counted now
 * by the same rules, so it reaches PostHog as the same `contact_click` a later tap sends.
 */
export function watchContactClicks(
  win: ClickWindow,
  inquiryEmail: string,
  beforeTrack?: () => void,
  earlier: readonly unknown[] = [],
): () => void {
  const onClick = (event: { target: unknown }) => {
    const target = event.target as {
      closest?: (selector: string) => { getAttribute(name: string): string | null } | null
    } | null
    if (!target || typeof target.closest !== 'function') return
    const link = target.closest('a[href]')
    const href = link?.getAttribute('href')
    if (!href) return
    const method = contactMethod(href, inquiryEmail)
    if (!method) return
    const place = contactPlace(
      link?.getAttribute(CONTACT_PLACE_ATTR) ??
        target.closest(`[${CONTACT_PLACE_ATTR}]`)?.getAttribute(CONTACT_PLACE_ATTR),
    )
    if (beforeTrack) {
      try {
        beforeTrack()
      } catch {
        /* never let a pre-track hook break click handling or leak errors */
      }
    }
    trackerEvent(win, CONTACT_CLICK_EVENT, place ? { method, place } : { method })
  }
  win.document.addEventListener('click', onClick, true)
  for (const target of earlier) onClick({ target })
  return () => win.document.removeEventListener('click', onClick, true)
}
