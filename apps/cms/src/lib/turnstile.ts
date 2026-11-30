/**
 * Cloudflare Turnstile on the contact form (owner, 11 Nov 2026, after the Cloudflare audit).
 *
 * ⚠️ THIS REVERSES PART OF 10 NOV, KNOWINGLY. `inquirySpam.ts` records that the owner chose checks of
 * our own over Turnstile so the privacy notice could say a visit contacts nobody. Asked again on
 * 11 Nov with that decision and its numbers in front of him (69 of 69 spam caught, 0 of 4 buyers),
 * the owner chose to add it. The promise is kept as far as it can be: Turnstile loads only once a
 * visitor starts filling in the form (`TurnstileOnInteract.tsx`), so a plain visit to any page,
 * /contact included, still contacts nobody, and `e2e/consent.spec.ts` still holds that.
 *
 * ⚠️ A CATCH IS QUARANTINED, NEVER DROPPED, AS WITH `inquirySpam.ts`. A failed or missing token marks
 * the inquiry "spam": stored, not emailed, visible in the admin. A missing token is also what a buyer
 * with scripting off sends, which is why it must never be refused outright.
 *
 * ⚠️ AN OUTAGE IS NEVER THE BUYER'S FAULT. No secret set, a network error, a 5xx or a slow answer
 * all read "unchecked", and the inquiry goes on exactly as before Turnstile existed.
 */

/** The widget made 11 Nov 2026 (invisible, domain wear-run.com). Public by design: it is in the page. */
export const TURNSTILE_SITEKEY = '0x4AAAAAAF8kW9pIU3Z62udl'

/** Explicit rendering, so nothing runs until `TurnstileOnInteract` asks (Cloudflare: load from this exact URL). */
export const TURNSTILE_SCRIPT =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

/** The hidden field Turnstile adds to the form with its token. */
export const TURNSTILE_FIELD = 'cf-turnstile-response'

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/** Longer than this, checking costs the buyer more than the check is worth. */
const VERIFY_TIMEOUT_MS = 3000

/**
 * WEB-16 (audit, 29 Nov 2026; Cloudflare "Validate the token", updated 16 Nov 2026, read 30 Nov): the
 * answer names the `hostname` the widget ran on and the `action` it was given, and a token is only
 * ours if both are. The contact page is drawn on the site's address alone: every other hostname
 * forwards /contact there (`siteHostRules.mjs`; the front door serves wear-run.com since 21 Nov).
 * www. forwards too, and is listed because a widget there would still be ours.
 *
 * ⚠️ A WRONG LIST WOULD HOLD EVERY REAL MESSAGE (the failure WEB-14 fixed), so:
 *   - a mismatch is HELD as spam under its own reason, `turnstile-mismatch`, never refused, and it
 *     shows in the team's daily list of held messages (`heldInquiryList.mjs`);
 *   - only a WRONG value holds: a field Cloudflare leaves out is not the sender's doing;
 *   - an empty action passes, because a page opened before the widget was given its action sends one.
 * `turnstile.test.ts` pins this list against `siteHostRules.mjs`.
 */
// Written out, not imported: this file reaches the browser through the widget, and siteHostRules.mjs
// would bring its page tables with it. The test holds the two equal.
export const TURNSTILE_HOSTNAMES: readonly string[] = ['wear-run.com', 'www.wear-run.com']

/** The action `TurnstileOnInteract` gives the widget (Cloudflare: up to 32 of a-z, 0-9, - and _). */
export const TURNSTILE_ACTION = 'contact'

export type TurnstileVerdict = 'passed' | 'failed' | 'missing' | 'mismatch' | 'unchecked'

/**
 * Ask Cloudflare whether the form's token is real (Turnstile, "Validate the token", read 11 Nov 2026:
 * server-side validation is mandatory; tokens last 300 s and are single-use).
 */
export async function checkTurnstile({
  token,
  secret,
  remoteip,
  fetcher = fetch,
  timeoutMs = VERIFY_TIMEOUT_MS,
}: {
  token: unknown
  secret: string | undefined
  remoteip?: string | null
  fetcher?: typeof fetch
  timeoutMs?: number
}): Promise<TurnstileVerdict> {
  if (!secret?.trim()) return 'unchecked'
  if (typeof token !== 'string' || token.trim() === '') return 'missing'
  const body = new URLSearchParams({ secret: secret.trim(), response: token.trim() })
  if (remoteip) body.set('remoteip', remoteip)
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    const res = await fetcher(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: abort.signal,
    })
    if (!res.ok) {
      console.error(`[turnstile] siteverify answered ${res.status}; inquiry not judged`)
      return 'unchecked'
    }
    const data = (await res.json()) as { success?: unknown; hostname?: unknown; action?: unknown }
    if (data.success !== true) return 'failed'
    const hostname = typeof data.hostname === 'string' ? data.hostname : ''
    const action = typeof data.action === 'string' ? data.action : ''
    if (hostname && !TURNSTILE_HOSTNAMES.includes(hostname)) return 'mismatch'
    if (action && action !== TURNSTILE_ACTION) return 'mismatch'
    return 'passed'
  } catch (error) {
    console.error('[turnstile] siteverify unreachable; inquiry not judged', error)
    return 'unchecked'
  } finally {
    clearTimeout(timer)
  }
}

/** The spam reasons a verdict adds (stored with the inquiry, so the admin shows why it was held). */
export function turnstileSpamReasons(verdict: TurnstileVerdict): string[] {
  return verdict === 'failed' || verdict === 'missing' || verdict === 'mismatch'
    ? [`turnstile-${verdict}`]
    : []
}
