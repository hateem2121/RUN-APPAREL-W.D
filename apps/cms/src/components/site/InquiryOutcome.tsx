'use client'

import { type TrackerWindow, trackerEvent } from '@run-apparel/shared'
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { useLocale } from '../../lib/i18n/uiClient'
import {
  HELD_DIRECT_CONTACT,
  HELD_HEADING,
  NEED_US_SOONER,
  RECEIVED_HEADING,
  REFERENCE_LABEL,
  SEND_ANOTHER,
} from '../../lib/inquiryForm'
import {
  HELD_DIRECT_CONTACT_RU,
  HELD_HEADING_RU,
  NEED_US_SOONER_RU,
  RECEIVED_HEADING_RU,
  REFERENCE_LABEL_RU,
  SEND_ANOTHER_RU,
} from '../../lib/inquiryForm.ru'

/**
 * Where a visitor lands after Send: focus on the result, and the result's code out of the address.
 *
 * ⚠️ FOCUS, BECAUSE A MESSAGE THAT IS ALREADY ON THE PAGE WHEN IT LOADS IS NOT ANNOUNCED. Live
 * regions speak about CHANGES; after the redirect nothing changes, so the panel takes focus and a
 * screen reader reads it (visual audit VA-01). It also brings it into view on any screen.
 *
 * ⚠️ AND THE CODE LEAVES THE ADDRESS (owner, 2026-10-01: "a refresh shows the form again").
 * `?sent=1` or `?error=…` would otherwise bring the same panel back on every reload. Next's router
 * syncs with a native `history.replaceState` (Next docs, "Native History API"). Without scripting
 * the code stays and a reload shows the panel again, which the report accepted.
 *
 * ⚠️ THE ADDRESS IS TIDIED ONLY AFTER `load`. This effect runs while the streamed page is still
 * loading, and Chromium applies the address's anchor later, at DOMContentLoaded. The anchor names
 * this panel (`#inquiry-done` / `#inquiry-problem`, contact/submit/route.ts), so the browser keeps
 * focus on it; rewritten to `#inquiry` too early, the anchor named a section that cannot take focus
 * and Chromium dropped focus to <body> — every run, measured 2026-10-01. A reload of the tidied
 * address lands on the form's section.
 *
 * ⚠️ THE KEY EVENT IS A NAMED EVENT, SENT HERE, NOT A RULE ON THE ADDRESS (2026-10-07). Analytics
 * matched `inquiry_sent` to a page_view whose address contains `?sent=1`, and it counted nothing in
 * 90 days: measured on the live site, Google's script read the address 9.3 s after the page
 * started, long after the tidy below. Queued by `trackerEvent` at the tidy, when every effect on
 * the page has run (the consent banner's start included), the event keeps its name however late
 * the script arrives; `trackerEvent` queues nothing for a visitor who has not accepted.
 * `e2e/keyEvents.spec.ts` holds both forms to it.
 */
function useArrival(target: RefObject<HTMLDivElement | null>, keyEvent?: string) {
  useEffect(() => {
    target.current?.focus()
    if (keyEvent) trackerEvent(window as unknown as TrackerWindow, keyEvent)
    const tidy = () => {
      window.history.replaceState(null, '', `${window.location.pathname}#inquiry`)
    }
    if (document.readyState === 'complete') {
      tidy()
      return
    }
    window.addEventListener('load', tidy, { once: true })
    return () => window.removeEventListener('load', tidy)
  }, [target, keyEvent])
}

/** The form's place after a successful Send: the form is gone, this is all that shows (VA-27). */
export function InquiryReceived({
  thanks,
  email,
  whatsappHref,
  whatsappLabel,
  held = false,
  reference,
}: {
  thanks: string
  email: string
  whatsappHref: string
  whatsappLabel: string
  held?: boolean
  reference?: string
}) {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const panel = useRef<HTMLDivElement>(null)
  const again = useRef<HTMLAnchorElement>(null)
  const [shown, setShown] = useState(true)
  // Fire `inquiry_sent` only on verified submissions (`sent=1`), never on Turnstile holds (`sent=held`).
  useArrival(panel, held ? undefined : 'inquiry_sent')

  /*
   * ⚠️ "SEND ANOTHER INQUIRY" IS A REAL LINK, AND THE SCRIPT ONLY SHORTENS ITS TRIP. Without
   * scripting it loads /contact, whose form is empty. With scripting the address no longer carries
   * `?sent=1`, so following the same link would only jump to the anchor and leave this panel up —
   * the click therefore shows the hidden form in place. Attached here rather than as `onClick`
   * because the element stays a link to a place, which is what it is (Biome's useValidAnchor).
   */
  useEffect(() => {
    const link = again.current
    if (!link) return
    const onClick = (event: MouseEvent) => {
      const form = document.getElementById('inquiry-form') as HTMLFormElement | null
      if (!form) return
      event.preventDefault()
      form.reset()
      form.hidden = false
      form.dispatchEvent(new CustomEvent('inquiry-reset'))
      setShown(false)
      form.querySelector<HTMLElement>('input:not([type="hidden"]):not([tabindex="-1"])')?.focus()
    }
    link.addEventListener('click', onClick)
    return () => link.removeEventListener('click', onClick)
  }, [])

  if (!shown) return null
  const heading = held
    ? ru
      ? HELD_HEADING_RU
      : HELD_HEADING
    : ru
      ? RECEIVED_HEADING_RU
      : RECEIVED_HEADING
  const contactPrompt = held
    ? ru
      ? HELD_DIRECT_CONTACT_RU
      : HELD_DIRECT_CONTACT
    : ru
      ? NEED_US_SOONER_RU
      : NEED_US_SOONER

  return (
    <div
      ref={panel}
      id="inquiry-done"
      className={
        held
          ? 'form-notice form-notice--ok inquiry-done inquiry-done--held'
          : 'form-notice form-notice--ok inquiry-done'
      }
      tabIndex={-1}
      aria-labelledby="inquiry-done-title"
      role="region"
    >
      {/*
       * The tick that draws itself (polish MO5, as the owner tried it in the report's D7 v2):
       * `pathLength="1"` lets one dash the length of the stroke run from hidden to drawn
       * (site.css), whatever the path's real length. Decoration: the heading says it in words.
       * Omitted on Turnstile-held submissions so manual-review holds do not mimic verified checks.
       */}
      {held ? null : (
        <svg
          className="inquiry-done__tick"
          viewBox="0 0 54 54"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="27" cy="27" r="25" />
          <path d="M15 28l8 8 16-17" pathLength={1} />
        </svg>
      )}
      <h3 className="inquiry-done__title" id="inquiry-done-title">
        {heading}
      </h3>
      {reference ? (
        <p className="inquiry-done__ref">
          <span>{ru ? REFERENCE_LABEL_RU : REFERENCE_LABEL}:</span>{' '}
          <strong translate="no">{reference}</strong>
        </p>
      ) : null}
      <p className="inquiry-done__text">{thanks}</p>
      <p className="inquiry-done__line" data-contact-place="inquiry-done">
        {contactPrompt} <a href={`mailto:${email}`}>{email}</a> ·{' '}
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
          WhatsApp {whatsappLabel}
          <span aria-hidden="true"> ↗</span>
          <span className="visually-hidden">
            {' '}
            {ru ? '(откроется в новой вкладке)' : '(opens in a new tab)'}
          </span>
        </a>
      </p>
      <a
        ref={again}
        className="btn btn--ghost"
        href={ru ? '/ru/contact#inquiry' : '/contact#inquiry'}
      >
        {ru ? SEND_ANOTHER_RU : SEND_ANOTHER}
      </a>
    </div>
  )
}

/** A refused Send: the reason, focused and announced; the form stays below it to try again. */
export function InquiryProblem({ children }: { children: ReactNode }) {
  const notice = useRef<HTMLDivElement>(null)
  useArrival(notice)
  return (
    <div
      ref={notice}
      id="inquiry-problem"
      className="form-notice form-notice--bad"
      role="alert"
      tabIndex={-1}
    >
      {children}
    </div>
  )
}
