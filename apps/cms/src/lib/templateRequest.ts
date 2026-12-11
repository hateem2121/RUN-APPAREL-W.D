import type { Payload } from 'payload'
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
 * ⚠️ ONLY A REQUEST STILL WAITING CAN BE DECIDED. A request already sent or declined is refused, so a
 * second press, a second tab or a replayed call never emails a template twice; a row stored before
 * requests existed (an empty status: it was downloaded at once) is not a request at all.
 *
 * ⚠️ SENT FIRST, RECORDED SECOND, AND A FAILED SEND IS RECORDED AS ONE. The status becomes `sent` only
 * once Resend accepted the email; a refusal leaves the request waiting, with the reason in
 * `sendError`, so the owner sees it and can press again.
 */

/** The request's state. Empty (`null`) is a row from before requests: downloaded at once. */
export const REQUEST_STATUSES = ['requested', 'sent', 'declined'] as const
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
  const name = entry.name.charAt(0).toUpperCase() + entry.name.slice(1)
  return {
    subject: `Your ${entry.name} from RUN APPAREL`,
    text: [
      `Hello ${row.name},`,
      '',
      `Thank you for your request. ${name} is attached.`,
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

async function waiting(
  payload: Payload,
  id: string | number,
): Promise<{ row: TemplateRequestRow } | { error: Decision }> {
  let row: TemplateRequestRow
  try {
    row = (await payload.findByID({
      collection: 'template-downloads',
      id,
      depth: 0,
      overrideAccess: true,
    })) as unknown as TemplateRequestRow
  } catch {
    return { error: { ok: false, status: 404, error: 'No such request.' } }
  }
  if (row.requestStatus !== 'requested') {
    const why =
      row.requestStatus === 'sent'
        ? 'This template was already sent.'
        : row.requestStatus === 'declined'
          ? 'This request was already declined.'
          : 'This was downloaded before requests existed; there is nothing to decide.'
    return { error: { ok: false, status: 409, error: why } }
  }
  return { row }
}

/** "Approve and send": email the template, then record who sent it and when. */
export async function approveRequest(
  payload: Payload,
  id: string | number,
  user: { email?: unknown; id?: unknown },
  now = new Date(),
): Promise<Decision> {
  const found = await waiting(payload, id)
  if ('error' in found) return found.error
  const { row } = found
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
  })
  if (!outcome.notified) {
    const error = outcome.notifyError ?? 'The email was not accepted.'
    await payload.update({
      collection: 'template-downloads',
      id,
      data: { sendError: error },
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
    },
    overrideAccess: true,
  })
  return { ok: true, status: 'sent' }
}

/** "Decline": nothing is sent (owner, 11 Dec 2026); who declined it and when is recorded. */
export async function declineRequest(
  payload: Payload,
  id: string | number,
  user: { email?: unknown; id?: unknown },
  now = new Date(),
): Promise<Decision> {
  const found = await waiting(payload, id)
  if ('error' in found) return found.error
  await payload.update({
    collection: 'template-downloads',
    id,
    data: { requestStatus: 'declined', decidedAt: now.toISOString(), decidedBy: deciderOf(user) },
    overrideAccess: true,
  })
  return { ok: true, status: 'declined' }
}
