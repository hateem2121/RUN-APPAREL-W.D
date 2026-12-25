'use client'

import { useEffect, useRef } from 'react'
import { useLocale } from '../../lib/i18n/uiClient'
import {
  TURNSTILE_ACTION,
  TURNSTILE_FIELD,
  TURNSTILE_SCRIPT,
  TURNSTILE_SITEKEY,
} from '../../lib/turnstile'

/**
 * Cloudflare Turnstile for the contact form, loaded only once the visitor starts filling it in
 * (owner, 11 Nov 2026; why at all: `lib/turnstile.ts`).
 *
 * ⚠️ NOTHING LOADS ON A PLAIN VISIT. The privacy notice promises that a visit contacts nobody and
 * stores nothing unless the visitor chooses, and `e2e/consent.spec.ts` checks every page, /contact
 * included. So the script is added on the form's first `focusin`, when a person is writing to us.
 *
 * ⚠️ A FAST SEND WAITS FOR THE TOKEN, BRIEFLY. Pressing Send focuses the button, which loads
 * Turnstile, so the token may not exist yet. The first submit then waits up to `WAIT_MS` and sends
 * again; past that it sends without one (held as spam, never lost: `contact/submit/route.ts`).
 *
 * ⚠️ IT NEVER RESTARTS A CHECK THAT IS STILL RUNNING (24 Dec 2026). Send used to call `reset` even
 * then, which threw the running check away: with one of 5 s the wait ran out and the inquiry went
 * without a token. Cloudflare's guide (read that day) keeps `reset` for a widget that "timed out or
 * expired", so `checking` is true from the first draw, not only after a reset.
 *
 * Under `navigator.webdriver` it does nothing unless a test lifts the flag, like the site's other
 * scripted pieces, so automated runs post exactly as before.
 */

/** 4 s until 24 Dec 2026: a check of 5 s, begun as Send was pressed, was sent without its token. */
const WAIT_MS = 8000

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | undefined
  reset: (widgetId?: string) => void
  remove?: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

/** Add the script once, resolving when `window.turnstile` is ready. */
function loadScript(): Promise<TurnstileApi> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile)
    let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT}"]`)
    if (!script) {
      script = document.createElement('script')
      script.src = TURNSTILE_SCRIPT
      script.async = true
      document.head.appendChild(script)
    }
    script.addEventListener('load', () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')),
    )
    script.addEventListener('error', () => reject(new Error('turnstile did not load')))
  })
}

export function TurnstileOnInteract() {
  const slot = useRef<HTMLDivElement>(null)
  const ru = useLocale() === 'ru'

  useEffect(() => {
    const el = slot.current
    const form = el?.closest('form')
    if (!el || !form || navigator.webdriver) return

    let started = false
    let token = ''
    let turnstileApi: TurnstileApi | null = null
    let widgetId: string | undefined
    let checking = false
    let blocked = false
    let cancelled = false
    let waiting: (() => void) | null = null
    let waitTimer: number | null = null

    const resetWidget = () => {
      if (!turnstileApi || !widgetId || checking) return
      checking = true
      try {
        turnstileApi.reset(widgetId)
      } catch {
        checking = false
        waiting?.()
      }
    }

    const start = () => {
      if (started) return
      started = true
      loadScript()
        .then((api) => {
          if (cancelled) return
          turnstileApi = api
          checking = true
          widgetId = api.render(el, {
            sitekey: TURNSTILE_SITEKEY,
            // Checked on the server with the hostname (WEB-16, `lib/turnstile.ts`).
            action: TURNSTILE_ACTION,
            // The widget in the page's language on /ru (Russian section); English pages pass
            // nothing, as before, so Cloudflare keeps choosing from the browser.
            ...(ru ? { language: 'ru' } : {}),
            'response-field-name': TURNSTILE_FIELD,
            callback: (value: string) => {
              if (cancelled) return
              token = value
              checking = false
              waiting?.()
            },
            'expired-callback': () => {
              if (cancelled) return
              // Tokens expire after 300 s (`lib/turnstile.ts`): reset immediately so a buyer who
              // spent more than 5 minutes drafting submits with a fresh token instead of being
              // held as `turnstile-missing`.
              token = ''
              resetWidget()
            },
            'timeout-callback': () => {
              if (cancelled) return
              token = ''
              checking = false
              waiting?.()
            },
            'error-callback': () => {
              if (cancelled) return
              token = ''
              checking = false
              waiting?.()
            },
          })
        })
        .catch(() => {
          // Blocked or down: the form still sends, and the server holds a token-less post as spam.
          // At once, too: there is no check to wait for, now or on a later Send.
          blocked = true
          if (!cancelled) waiting?.()
        })
    }

    const stopWaiting = () => {
      waiting = null
      if (waitTimer !== null) {
        window.clearTimeout(waitTimer)
        waitTimer = null
      }
    }

    // Once one wait has ended, the next submit goes straight through: never wait twice (no loop).
    let released = false
    const onSubmit = (event: SubmitEvent) => {
      if (token || released || blocked) return
      // A press that touched nothing first (a screen reader's, a script's) starts the check here.
      start()
      event.preventDefault()
      event.stopImmediatePropagation()
      if (waiting) return
      // Tell `InquiryFormEnhancer` immediately so the button switches to "Sending…" with
      // `aria-disabled="true"` and announces the check instead of looking frozen during the wait.
      form.dispatchEvent(new CustomEvent('inquiry-turnstile-wait'))
      const send = () => {
        stopWaiting()
        released = true
        form.requestSubmit(event.submitter as HTMLElement | null)
      }
      waitTimer = window.setTimeout(send, WAIT_MS)
      waiting = send
      resetWidget()
    }

    // Clear the spent token and refresh the widget after a bfcache restore, an inline server
    // refusal (`InquiryFormEnhancer.tsx`), or "Send another inquiry" (`InquiryOutcome.tsx`) so a
    // retry or second inquiry never submits a spent token or skips the wait.
    const resetForRetry = () => {
      stopWaiting()
      released = false
      token = ''
      checking = false
      resetWidget()
    }
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      resetForRetry()
    }
    // A mistake ends the wait and nothing was sent (25 Dec 2026): never send by itself while the
    // buyer corrects it, and let the next Send wait for its check again. The check keeps running.
    const onInvalid = () => {
      stopWaiting()
      released = false
    }

    form.addEventListener('pointerdown', start)
    form.addEventListener('focusin', start)
    form.addEventListener('submit', onSubmit, true)
    form.addEventListener('invalid', onInvalid, true)
    form.addEventListener('inquiry-refused', resetForRetry)
    form.addEventListener('inquiry-reset', resetForRetry)
    window.addEventListener('pageshow', onShow)
    return () => {
      cancelled = true
      stopWaiting()
      form.removeEventListener('pointerdown', start)
      form.removeEventListener('focusin', start)
      form.removeEventListener('submit', onSubmit, true)
      form.removeEventListener('invalid', onInvalid, true)
      form.removeEventListener('inquiry-refused', resetForRetry)
      form.removeEventListener('inquiry-reset', resetForRetry)
      window.removeEventListener('pageshow', onShow)
      if (turnstileApi && widgetId) {
        try {
          turnstileApi.remove?.(widgetId)
        } catch {
          // Widget already torn down or script unavailable during unmount.
        }
      }
    }
  }, [ru])

  return <div ref={slot} className="turnstile-slot" />
}
