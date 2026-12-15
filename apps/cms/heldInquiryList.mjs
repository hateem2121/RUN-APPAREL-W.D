/**
 * The daily list of contact-form messages held as spam, emailed to the team (WEB-14; owner, 30 Nov
 * 2026: "keep the files of held messages too, and send the team a regular list of held messages,
 * with a count and links into the admin").
 *
 * WHY. A held message is stored, not emailed (`contact/submit/route.ts`), and until this job nothing
 * told anybody it existed. In November 1 of 25 held messages was held only for a missing Turnstile
 * token, with no other spam sign: a buyer-shaped message that nobody would ever have opened.
 *
 * ⚠️ THE EMAIL CARRIES NO MESSAGE CONTENT, so spam still never reaches the inbox (owner, 10 Nov). Per
 * held message: its reference (RA-00041), the time, the reasons it was held (fixed codes the server
 * wrote, such as `turnstile-missing`), how many files it kept and the link to it in the admin. The
 * name, email, company and message are never read here, let alone sent: the admin, behind a login,
 * is where a person reads them and lets a real buyer out ("Status" from "Spam" to "New").
 *
 * ⚠️ ONLY ON A DAY WITH A HELD MESSAGE. A quiet day sends nothing, so the email means "look".
 *
 * ⚠️ WHY RAW D1, NOT PAYLOAD: a cron trigger runs `scheduled`, outside any OpenNext request, so
 * Payload cannot start there (`templateDownloadRetention.mjs` explains it in full). Two SELECTs, no
 * write. The window is the last 24 hours, and the job runs daily with the template clean-up
 * (`wrangler.jsonc` `triggers`, 05:35 in Pakistan).
 */

/** The window, matched to the daily cron. */
export const HELD_WINDOW_MS = 24 * 60 * 60 * 1000

/** At most this many are listed one by one; the count and the admin link still cover the rest. */
export const MAX_LISTED = 100

/** Where the team reads a held message. The same address `inquiryAdminUrl` gives the team email. */
const ADMIN = 'https://cms.wear-run.help/admin/collections/inquiries'

/** Every held message in the admin, newest first: Payload's list reads `where` from the address. */
export const HELD_LIST_URL = `${ADMIN}?where%5Bstatus%5D%5Bequals%5D=spam&sort=-createdAt`

/** The address the site shows, when Site Settings holds none (`packages/shared/src/defaults.ts`). */
const DEFAULT_RECIPIENT = 'inquiry@wear-run.com'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

/** The only SQL this job runs. Read-only; no name, email, company or message is selected. */
export const HELD_SQL = {
  held: "SELECT i.id, i.created_at, i.notify_error, (SELECT count(*) FROM inquiry_files f WHERE f.inquiry_id = i.id) AS files FROM inquiries i WHERE i.status = 'spam' AND i.created_at > ?1 ORDER BY i.id LIMIT ?2",
  count: "SELECT count(*) AS n FROM inquiries WHERE status = 'spam' AND created_at > ?1",
  recipient: 'SELECT email FROM site_settings ORDER BY id LIMIT 1',
}

/** RA-00041, the reference the team email and the buyer's receipt use (`inquiryEmailHtml.ts`). */
export const reference = (id) => `RA-${String(id).padStart(5, '0')}`

/**
 * The reasons a message was held, read back from what the route wrote:
 * "Not emailed: held as spam (robot-company, turnstile-missing)." → ['robot-company', 'turnstile-missing'].
 * Only lowercase codes pass, so nothing but the server's own words can reach the email.
 */
export function reasonsOf(notifyError) {
  const inside = /held as spam \(([^)]*)\)/.exec(String(notifyError ?? ''))?.[1] ?? ''
  return inside
    .split(',')
    .map((code) => code.trim())
    .filter((code) => /^[a-z0-9-]{1,40}$/.test(code))
}

/** The time in Sialkot, where the team reads it. */
const pakistanTime = (iso) => {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return 'time unknown'
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at)} (Pakistan)`
}

/**
 * Immediate metadata-only alert for a single inquiry held solely for a Turnstile verdict
 * (`contact/submit/route.ts`). Plain text only, using the exact same no-content format as
 * `composeHeldList`: reference, timestamp, allowlisted reason codes, file count, and admin URL,
 * with zero message text or buyer PII.
 *
 * @param {{ id: string | number, createdAt: string | Date, reasons: readonly string[], files: number }} input
 */
export function composeHeldAlert({ id, createdAt, reasons, files }) {
  const ref = reference(id)
  const safeReasons = reasons
    .map((code) => String(code ?? '').trim())
    .filter((code) => /^[a-z0-9-]{1,40}$/.test(code))
  const reasonText = safeReasons.join(', ') || 'unknown'
  const count = Math.max(0, Number(files) || 0)
  const iso = createdAt instanceof Date ? createdAt.toISOString() : String(createdAt ?? '')
  const subject = `${ref} was held by robot check (${reasonText}) — please check`
  const lines = [
    'A message sent through the website’s contact form was held only because the robot check did not pass, with no other spam signal. Its text is not emailed here.',
    '',
    'Open it in the admin. If it is a real buyer, change its Status from "Spam (not emailed)" to "New" and reply from your inbox. Its files are kept with it.',
    '',
    `${ref} · ${pakistanTime(iso)} · held for: ${reasonText} · ${count} ${count === 1 ? 'file' : 'files'}`,
    `  ${ADMIN}/${encodeURIComponent(String(id))}`,
    '',
    `Every held message: ${HELD_LIST_URL}`,
  ]
  return { subject, text: lines.join('\n') }
}

/**
 * The email, from rows and the full count. Plain text only: every value in it is a number, a
 * date, a fixed code or our own address.
 */
export function composeHeldList(rows, total) {
  const n = Math.max(total, rows.length)
  const subject = `${n} website ${n === 1 ? 'message was' : 'messages were'} held as spam — please check`
  const lines = [
    `${n} ${n === 1 ? 'message' : 'messages'} sent through the website's contact form in the last 24 hours ${n === 1 ? 'was' : 'were'} held as spam, so ${n === 1 ? 'it was' : 'they were'} not emailed to you.`,
    '',
    'Most are robots. But a real buyer can be held by mistake, for example when their browser blocked the robot check. Open each one in the admin. If it is a real buyer, change its Status from "Spam (not emailed)" to "New" and reply from your inbox. Its files are kept with it.',
    '',
  ]
  for (const row of rows) {
    const reasons = reasonsOf(row.notify_error)
    const files = Number(row.files) || 0
    lines.push(
      `${reference(row.id)} · ${pakistanTime(row.created_at)} · held for: ${reasons.join(', ') || 'unknown'} · ${files} ${files === 1 ? 'file' : 'files'}`,
      `  ${ADMIN}/${encodeURIComponent(String(row.id))}`,
    )
  }
  if (n > rows.length) lines.push('', `${n - rows.length} more are not listed here.`)
  lines.push('', `Every held message: ${HELD_LIST_URL}`)
  return { subject, text: lines.join('\n') }
}

/**
 * One run: read, and email when anything was held. Returns `{ held, emailed }`. Throws on a
 * database failure (the caller reports it); a failed email is returned, not thrown.
 */
export async function sendHeldInquiryList(env, now = new Date(), fetcher = fetch) {
  const since = new Date(now.getTime() - HELD_WINDOW_MS).toISOString()
  const counted = await env.D1.prepare(HELD_SQL.count).bind(since).first()
  const held = Number(counted?.n) || 0
  if (held === 0) return { held, emailed: false }
  const { results } = await env.D1.prepare(HELD_SQL.held).bind(since, MAX_LISTED).all()
  const setting = await env.D1.prepare(HELD_SQL.recipient)
    .first()
    .catch(() => null)
  const to = String(setting?.email ?? '').trim() || DEFAULT_RECIPIENT

  const key = String(env.RESEND_API_KEY ?? '').trim()
  if (!key) return { held, emailed: false, error: 'RESEND_API_KEY is not set on this Worker' }
  const from = String(env.INQUIRY_FROM ?? '').trim() || 'inquiries@wear-run.help'
  const mail = composeHeldList(results ?? [], held)
  try {
    const res = await fetcher(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: `RUN APPAREL website <${from}>`,
        to: [to],
        subject: mail.subject,
        text: mail.text,
      }),
      signal: AbortSignal.timeout(8000),
    })
    return res.ok
      ? { held, emailed: true }
      : { held, emailed: false, error: `Resend answered ${res.status}` }
  } catch (error) {
    return { held, emailed: false, error: String(error?.name ?? 'fetch failed') }
  }
}

/**
 * The log line: counts and a status code only, never a name, an address or an id.
 * @param {{ held: number, emailed: boolean, error?: string }} result
 */
export function heldLogLine({ held, emailed, error }) {
  return `[held-inquiries] held ${held}, ${emailed ? 'list emailed' : held === 0 ? 'nothing to send' : `list NOT emailed (${error})`}`
}

/**
 * What the Worker's `scheduled` handler awaits. NEVER THROWS: a database failure or an email that
 * did not go is reported to Sentry and logged, and the Worker's other requests are untouched.
 */
export async function runHeldInquiryList(env, report, now = new Date(), fetcher = fetch) {
  try {
    if (!env.D1) throw new Error('held inquiry list: no D1 binding')
    const result = await sendHeldInquiryList(env, now, fetcher)
    console.log(heldLogLine(result))
    if (result.held > 0 && !result.emailed) {
      // A held list that did not go out is the failure this job exists to end: say so loudly.
      try {
        await report(new Error(`held inquiry list not emailed: ${result.error}`))
      } catch {
        // Reporting is best effort.
      }
    }
    return result
  } catch (error) {
    console.error('[held-inquiries] failed', error?.name)
    try {
      await report(error)
    } catch {
      // Reporting is best effort.
    }
    return null
  }
}
