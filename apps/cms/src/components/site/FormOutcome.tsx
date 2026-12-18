'use client'

import { type TrackerWindow, trackerEvent } from '@run-apparel/shared'
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { useLocale } from '../../lib/i18n/uiClient'
import { RECEIVED_HEADING } from '../../lib/inquiryForm'
import { RECEIVED_HEADING_RU } from '../../lib/inquiryForm.ru'

const DEFAULT_FOCUS_SELECTOR = 'input:not([type="hidden"]):not([tabindex="-1"])'

/**
 * Pure arrival setup used by `useArrival`: focus the result panel, queue any key event once on
 * mount, and tidy the result query parameters out of the address once the page finishes loading.
 */
export function setupArrival(
  target: { focus: () => void } | null,
  sectionAnchor: string,
  keyEvent: string | undefined,
  tracked: { current: boolean },
  win: Pick<Window, 'history' | 'location' | 'addEventListener' | 'removeEventListener'> = window,
  doc: Pick<Document, 'readyState'> = document,
): (() => void) | undefined {
  target?.focus()
  if (keyEvent && !tracked.current) {
    tracked.current = true
    trackerEvent(win as unknown as TrackerWindow, keyEvent)
  }
  const tidy = () => {
    win.history.replaceState(null, '', `${win.location.pathname}#${sectionAnchor}`)
  }
  if (doc.readyState === 'complete') {
    tidy()
    return undefined
  }
  win.addEventListener('load', tidy, { once: true })
  return () => win.removeEventListener('load', tidy)
}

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
 * this panel (`#inquiry-done` / `#inquiry-problem` / `#application-done` / `#application-problem`),
 * so the browser keeps focus on it; rewritten to `#inquiry` or `#apply` too early, the anchor
 * named a section that cannot take focus and Chromium dropped focus to <body> — every run,
 * measured 2026-10-01. A reload of the tidied address lands on the form's section.
 *
 * ⚠️ THE KEY EVENT IS A NAMED EVENT, SENT HERE, NOT A RULE ON THE ADDRESS (2026-10-07). Analytics
 * matched `inquiry_sent` to a page_view whose address contains `?sent=1`, and it counted nothing in
 * 90 days: measured on the live site, Google's script read the address 9.3 s after the page
 * started, long after the tidy below. Queued once on mount via a ref guard, the event keeps its
 * name however late the script arrives; `trackerEvent` queues nothing for a visitor who has not
 * accepted. `e2e/keyEvents.spec.ts` holds both forms to it.
 */
export function useArrival(
  target: RefObject<HTMLDivElement | null>,
  sectionAnchor: string,
  keyEvent?: string,
) {
  const tracked = useRef(false)
  useEffect(() => {
    return setupArrival(target.current, sectionAnchor, keyEvent, tracked)
  }, [target, sectionAnchor, keyEvent])
}

/**
 * In-place reset handler for the "Send another …" link on a received panel. Returns true when
 * the form was found and reset in place, or false to let the anchor navigate normally.
 */
export function resetOutcomeForm(
  event: { preventDefault: () => void },
  options: {
    formId: string
    resetEventName?: string
    focusSelector?: string
    onReset: () => void
  },
  doc: Pick<Document, 'getElementById'> = document,
): boolean {
  const form = doc.getElementById(options.formId) as HTMLFormElement | null
  if (!form) return false
  event.preventDefault()
  form.reset()
  form.hidden = false
  if (options.resetEventName) {
    form.dispatchEvent(new CustomEvent(options.resetEventName))
  }
  options.onReset()
  const first =
    (options.focusSelector ? form.querySelector<HTMLElement>(options.focusSelector) : null) ??
    form.querySelector<HTMLElement>(DEFAULT_FOCUS_SELECTOR)
  first?.focus()
  return true
}

/** Shared success panel after a form Send: replaces the hidden form and lets the visitor reset it. */
export function FormReceivedPanel({
  id,
  sectionAnchor,
  formId,
  thanks,
  resetHref,
  resetLabel,
  keyEvent,
  resetEventName,
  focusSelector,
  children,
}: {
  id: string
  sectionAnchor: string
  formId: string
  thanks: string
  resetHref: string
  resetLabel: string
  keyEvent?: string
  resetEventName?: string
  focusSelector?: string
  children?: ReactNode
}) {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const panel = useRef<HTMLDivElement>(null)
  const again = useRef<HTMLAnchorElement>(null)
  const [shown, setShown] = useState(true)
  useArrival(panel, sectionAnchor, keyEvent)

  /*
   * ⚠️ "SEND ANOTHER …" IS A REAL LINK, AND THE SCRIPT ONLY SHORTENS ITS TRIP. Without scripting
   * it loads the form page whose form is empty. With scripting the address no longer carries
   * `?sent=1`, so following the same link would only jump to the anchor and leave this panel up —
   * the click therefore shows the hidden form in place. Attached here rather than as `onClick`
   * because the element stays a link to a place, which is what it is (Biome's useValidAnchor).
   */
  useEffect(() => {
    const link = again.current
    if (!link) return
    const onClick = (event: MouseEvent) => {
      resetOutcomeForm(event, {
        formId,
        resetEventName,
        focusSelector,
        onReset: () => setShown(false),
      })
    }
    link.addEventListener('click', onClick)
    return () => link.removeEventListener('click', onClick)
  }, [formId, resetEventName, focusSelector])

  if (!shown) return null
  const titleId = `${id}-title`
  return (
    <div
      ref={panel}
      id={id}
      className="form-notice form-notice--ok inquiry-done"
      tabIndex={-1}
      aria-labelledby={titleId}
      role="region"
    >
      {/*
       * The tick that draws itself (polish MO5, as the owner tried it in the report's D7 v2):
       * `pathLength="1"` lets one dash the length of the stroke run from hidden to drawn
       * (site.css), whatever the path's real length. Decoration: the heading says it in words.
       */}
      <svg className="inquiry-done__tick" viewBox="0 0 54 54" aria-hidden="true" focusable="false">
        <circle cx="27" cy="27" r="25" />
        <path d="M15 28l8 8 16-17" pathLength={1} />
      </svg>
      <h3 className="inquiry-done__title" id={titleId}>
        {ru ? RECEIVED_HEADING_RU : RECEIVED_HEADING}
      </h3>
      <p className="inquiry-done__text">{thanks}</p>
      {children}
      <a ref={again} className="btn btn--ghost" href={resetHref}>
        {resetLabel}
      </a>
    </div>
  )
}

/** Shared refusal alert: focused and announced on arrival while the form stays below it. */
export function FormProblemPanel({
  id,
  sectionAnchor,
  children,
}: {
  id: string
  sectionAnchor: string
  children: ReactNode
}) {
  const notice = useRef<HTMLDivElement>(null)
  useArrival(notice, sectionAnchor)
  return (
    <div ref={notice} id={id} className="form-notice form-notice--bad" role="alert" tabIndex={-1}>
      {children}
    </div>
  )
}
