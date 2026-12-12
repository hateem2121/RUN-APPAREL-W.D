import { sql } from '@payloadcms/db-d1-sqlite'
import type { Payload } from 'payload'
import { addCalendarYears, KEEP_YEARS } from '../../templateDownloadRetention.mjs'
import { sendNotification } from './formSubmission'
import { costingSheet, factoryChecklist, sizeChartTemplate } from './freeTemplates'
import { inquiryRecipient } from './inquiry'
import { TEMPLATE_CATALOG, type TemplateId } from './templateCatalog'
import { TEMPLATE_NAMES_RU, TEMPLATE_SENT_EMAIL_RU } from './templateRequest.ru'
import { techPackTemplate } from './techPackTemplate'

/**
 * A free template is a REQUEST the owner decides (owner, 11 Dec 2026: "you are not meant to send them
 * directly. Treat it as a request that comes to me and I decide"). The form stores the request and
 * tells the team (`templateDownloadRoute.ts`); nothing leaves until a person presses "Approve and
 * send" on the request in the admin (`TemplateRequestDecision.tsx`), which calls `approveRequest`
 * here: the template goes to the visitor by email, from the site's address, in the language of the
 * page they asked on. "Decline" sends nothing (his choice that day) and is recorded the same way.
 *
 * ⚠️ A DECISION CLAIMS THE REQUEST FIRST, IN ONE STATEMENT. `UPDATE … WHERE request_status =
 * 'requested'` (or `'unsure'`, below) changes the row for the first press only; a second press, a second tab, another admin
 * or a Decline racing an Approve finds nothing to change and is refused, so a template is never
 * emailed twice (review pass, 11 Dec 2026: a read-then-write check could be raced). A row stored
 * before requests existed (an empty status: it was downloaded at once) is never a request.
 *
 * ⚠️ ONE IDEMPOTENCY KEY PER REQUEST. Resend keeps the key `template-request/<id>` for 24 hours and
 * answers a repeat without sending it again (resend.com/docs, "Idempotency keys", read 11 Dec 2026),
 * so a second press within a day after an email that did go out sends nothing more.
 *
 * ⚠️ NO ANSWER IS NOT A REFUSAL (second review pass, 11 Dec 2026). If Resend does not answer within our
 * 8 seconds, it may still have sent the email, and the key above lasts only 24 hours. Such a request
 * becomes `unsure` ("May have been sent: check Resend"), and the panel says so before either button
 * acts, rather than offering a fresh press as if nothing had gone. Only a CLEAR REFUSAL puts a request
 * back to waiting: a 4xx answer other than 409 (a repeat while the first is still running) and 429
 * (too many); a 5xx, a 409, a 429 or no answer may mean it went, so the request is `unsure`.
 *
 * ⚠️ `unsure` STAYS `unsure` (third review pass, 11 Dec 2026). A request that may have been sent is
 * never put back to plain waiting by a later attempt, whatever that attempt's answer, or a press a
 * day later, after the key has gone, would send a second copy with no warning left. Only a sent email
 * or a decline ends it.
 *
 * ⚠️ `sending` IS A CLAIM, NOT A RESULT. It becomes `sent` once Resend accepted the email, or goes back
 * as above, with the reason and its time in `sendError`.
 */

/** The request's state. Empty (`null`) is a row from before requests: downloaded at once. */
export const REQUEST_STATUSES = ['requested', 'sending', 'unsure', 'sent', 'declined'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

/** Each template's workbook, built in the Worker when it is sent. */
export const TEMPLATE_FILES: Readonly<Record<TemplateId, () => Uint8Array>> = {
  'tech-pack': techPackTemplate,
  'size-chart': sizeChartTemplate,
  'costing-sheet': costingSheet,
  'factory-checklist': factoryChecklist,
}

/** What a request needs for its email; the stored row has these and more. */
export type TemplateRequestRow = {
  id: string | number
  template: TemplateId
  name: string
  email: string
  language?: 'en' | 'ru' | null
  requestStatus?: RequestStatus | null
}

/** The visitor's email when their request is approved, in the language of the page they asked on. */
export function templateSentEmail(row: Pick<TemplateRequestRow, 'template' | 'name' | 'language'>) {
  const entry = TEMPLATE_CATALOG[row.template]
  if (row.language === 'ru') {
    const name = TEMPLATE_NAMES_RU[row.template]
    return {
      subject: TEMPLATE_SENT_EMAIL_RU.subject(name),
      text: TEMPLATE_SENT_EMAIL_RU.text(row.name, name),
    }
  }
  return {
    subject: `Your ${entry.name} from RUN APPAREL`,
    text: [
      `Hello ${row.name},`,
      '',
      `Thank you for your request. Your ${entry.name} is attached.`,
      '',
      'If you have a project in mind, reply to this email and we will help.',
      '',
      'RUN APPAREL',
      'wear-run.com',
    ].join('\n'),
  }
}

export type Decision =
  | { ok: true; status: RequestStatus }
  | { ok: false; status: number; error: string }

/** Who pressed the button, as the record keeps it: the account's email, or its id. */
const deciderOf = (user: { email?: unknown; id?: unknown }) =>
  typeof user.email === 'string' && user.email ? user.email : String(user.id ?? 'unknown')

/** How many rows one statement changed, as D1 (and SQLite) report it. */
const changesOf = (result: unknown): number => {
  const r = result as { meta?: { changes?: number }; changes?: number; rowsAffected?: number }
  return Number(r?.meta?.changes ?? r?.changes ?? r?.rowsAffected ?? 0)
}

/**
 * Move a request from `from` to `to`, in one statement that changes it only while it is still in
 * `from`. True when this call is the one that moved it.
 */
async function claim(
  payload: Payload,
  id: string | number,
  from: 'requested' | 'unsure',
  to: 'sending' | 'declined',
) {
  const db = (payload.db as unknown as { drizzle: { run: (query: unknown) => Promise<unknown> } })
    .drizzle
  const result = await db.run(
    sql`UPDATE template_downloads SET request_status = ${to} WHERE id = ${id} AND request_status = ${from}`,
  )
  return changesOf(result) === 1
}

/** Claim a decidable request: which state it was in, or null when this press got nothing. */
async function claimEither(payload: Payload, id: string | number, to: 'sending' | 'declined') {
  if (await claim(payload, id, 'requested', to)) return 'requested' as const
  if (await claim(payload, id, 'unsure', to)) return 'unsure' as const
  return null
}

/** A refusal Resend answered that means the email did not go: a 4xx, but not 409 or 429. */
const refusedForCertain = (status: number | undefined) =>
  status !== undefined && status >= 400 && status < 500 && status !== 409 && status !== 429

/** Why a request could not be claimed, read after the claim failed. */
async function refusal(payload: Payload, id: string | number): Promise<Decision> {
  let row: TemplateRequestRow
  try {
    row = (await payload.findByID({
      collection: 'template-downloads',
      id,
      depth: 0,
      overrideAccess: true,
    })) as unknown as TemplateRequestRow
  } catch {
    return { ok: false, status: 404, error: 'No such request.' }
  }
  const why =
    row.requestStatus === 'sent'
      ? 'This template was already sent.'
      : row.requestStatus === 'sending'
        ? 'This template is being sent now.'
        : row.requestStatus === 'declined'
          ? 'This request was already declined.'
          : row.requestStatus === 'requested' || row.requestStatus === 'unsure'
            ? 'Someone else is deciding this request; reload the page.'
            : 'This was downloaded before requests existed; there is nothing to decide.'
  return { ok: false, status: 409, error: why }
}

/** "Approve and send": claim the request, email the template, then record who sent it and when. */
export async function approveRequest(
  payload: Payload,
  id: string | number,
  user: { email?: unknown; id?: unknown },
  now = new Date(),
): Promise<Decision> {
  const was = await claimEither(payload, id, 'sending')
  if (!was) return refusal(payload, id)
  const row = (await payload.findByID({
    collection: 'template-downloads',
    id,
    depth: 0,
    overrideAccess: true,
  })) as unknown as TemplateRequestRow
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0 }).catch(() => null)
  const mail = templateSentEmail(row)
  const outcome = await sendNotification({
    fromName: 'RUN APPAREL',
    to: row.email,
    // A reply reaches the team's mailbox, not the robot.
    replyTo: inquiryRecipient(settings as Record<string, unknown> | null),
    subject: mail.subject,
    text: mail.text,
    attachments: [
      {
        filename: TEMPLATE_CATALOG[row.template].fileName,
        content: TEMPLATE_FILES[row.template](),
      },
    ],
    idempotencyKey: `template-request/${row.id}`,
  })
  // Certainly not delivered: never handed to Resend (no key), or a clear refusal it answered.
  const notDelivered = outcome.attempted === false || refusedForCertain(outcome.status)
  if (!outcome.notified && (was === 'unsure' || !notDelivered)) {
    // It may have gone (now or on an earlier attempt): say so, and leave the next step to a person
    // who has checked.
    const error = `${now.toISOString()}: it may have been delivered (${outcome.notifyError ?? 'no answer'})`
    await payload.update({
      collection: 'template-downloads',
      id,
      data: { requestStatus: 'unsure', sendError: error },
      overrideAccess: true,
    })
    return {
      ok: false,
      status: 504,
      error: `The email service did not confirm it. It may have been delivered: check Resend for ${row.email} before pressing again.`,
    }
  }
  if (!outcome.notified) {
    const error = `${now.toISOString()}: ${outcome.notifyError ?? 'The email was not accepted.'}`
    // Refused for certain: back to waiting, with the reason and its time, so the owner can press again.
    await payload.update({
      collection: 'template-downloads',
      id,
      data: { requestStatus: 'requested', sendError: error },
      overrideAccess: true,
    })
    return { ok: false, status: 502, error: `Not sent: ${error}` }
  }
  await payload.update({
    collection: 'template-downloads',
    id,
    data: {
      requestStatus: 'sent',
      decidedAt: now.toISOString(),
      decidedBy: deciderOf(user),
      sendError: null,
      // Sending the template is a contact: the 2 years run from it (the privacy page's promise).
      deleteAfter: addCalendarYears(now, KEEP_YEARS).toISOString(),
    },
    overrideAccess: true,
  })
  // Counted where every form is counted, with no personal data, so funnel reporting separates
  // requests (`template_download`) from owner-approved sends (`template_approved`).
  try {
    await payload.create({
      collection: 'events',
      data: {
        type: 'analytics',
        event: 'template_approved',
        placement: TEMPLATE_CATALOG[row.template].placement,
      },
      overrideAccess: true,
    })
  } catch (err) {
    console.error('[template-request] approved but not counted:', err)
  }
  return { ok: true, status: 'sent' }
}

/** "Decline": nothing is sent (owner, 11 Dec 2026); who declined it and when is recorded. */
export async function declineRequest(
  payload: Payload,
  id: string | number,
  user: { email?: unknown; id?: unknown },
  now = new Date(),
): Promise<Decision> {
  if (!(await claimEither(payload, id, 'declined'))) return refusal(payload, id)
  await payload.update({
    collection: 'template-downloads',
    id,
    data: { decidedAt: now.toISOString(), decidedBy: deciderOf(user) },
    overrideAccess: true,
  })
  return { ok: true, status: 'declined' }
}
