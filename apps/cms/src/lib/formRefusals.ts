import config from '@payload-config'
import { getPayload } from 'payload'
import { runInBackground } from './formSubmission'

/**
 * Refused attempts on the contact and careers forms, counted by reason (WEB-02, 30 Nov 2026).
 * Its own module, beside `formSubmission.ts`: that one writes the count of a RECEIVED message, and
 * `inquiryCounting.test.ts` guards that write; this one never sees a received message at all.
 */

/**
 * The reason a form was refused, as a code from the address the visitor is sent back to:
 * `?error=files&reason=type` → `files-type`, `?error=invalid&fields=email,phone` → `invalid` with the
 * field keys. Only lowercase codes and the form's own field keys pass: nothing a visitor typed.
 */
export function refusalReason(params: string): { reason: string; fields?: string } {
  const query = new URLSearchParams(params.replace(/^\?/, ''))
  const code = (value: string | null) => (value && /^[a-z0-9-]{1,30}$/.test(value) ? value : '')
  const error = code(query.get('error')) || 'unknown'
  if (error === 'files') return { reason: `files-${code(query.get('reason')) || 'unknown'}` }
  if (error === 'invalid') {
    const fields = (query.get('fields') ?? '')
      .split(',')
      .filter((field) => /^[A-Za-z]{1,30}$/.test(field))
      .sort()
      .join(',')
    return fields ? { reason: 'invalid', fields } : { reason: 'invalid' }
  }
  return { reason: error }
}

/** At most this many refusals are counted per minute by one copy of the Worker (below). */
export const REFUSAL_COUNTS_PER_MINUTE = 60
let refusalWindow = { start: 0, counted: 0 }
/** Tests only: start the per-minute allowance again. */
export const __resetRefusalCounts = () => {
  refusalWindow = { start: 0, counted: 0 }
}

/**
 * ⚠️ A REFUSED ATTEMPT IS COUNTED, BY ITS REASON ALONE (WEB-02, audit 29 Nov 2026). Until now a
 * refusal stored nothing, so a form that refused every phone buyer's file (WEB-01) or every Russian
 * phone number would have looked exactly like a quiet week. One `events` row per refusal: the form
 * (`placement`) and the reason code (`message`), plus the failing field KEYS for a missing field
 * (`variant`). Never a name, email, message, file name, IP or user-agent, and nothing is stored on
 * the visitor's device (the privacy page promises that). The weekly digest prints the counts.
 *
 * ⚠️ BOUNDED, because a refusal comes before the rate limit: a robot posting broken forms must not
 * turn into thousands of rows. Past REFUSAL_COUNTS_PER_MINUTE in one Worker copy the rest go
 * uncounted; the digest's growth line would still show a flood. Never throws, and hands the D1
 * write to Cloudflare `ctx.waitUntil` via `runInBackground` when a Worker execution context is
 * present (awaiting it inline in Vitest / `next start`) so refusal responses never wait on D1.
 */
export async function countRefusal(placement: string, params: string, now = Date.now()) {
  if (now - refusalWindow.start >= 60_000) refusalWindow = { start: now, counted: 0 }
  if (refusalWindow.counted >= REFUSAL_COUNTS_PER_MINUTE) return
  refusalWindow.counted += 1
  const { reason, fields } = refusalReason(params)
  const writeRefusal = async (): Promise<void> => {
    try {
      const payload = await getPayload({ config })
      await payload.create({
        collection: 'events',
        data: {
          type: 'analytics',
          event: 'form_refused',
          placement,
          message: reason,
          ...(fields ? { variant: fields } : {}),
        },
        overrideAccess: true,
      })
    } catch (err) {
      console.error(`[${placement}] refusal not counted:`, reason, err)
    }
  }
  await runInBackground(writeRefusal)
}
