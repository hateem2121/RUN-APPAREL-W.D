import config from '@payload-config'
import { getPayload } from 'payload'
import { type CheckedFile, formatBytes } from './inquiryFiles'

/**
 * What the contact form and the careers form do AFTER their row is stored (2026-10-25).
 *
 * The two routes were copies of each other: 84 of the careers route's 133 code lines matched the
 * contact route's. This is the shared half, so a fix to how a file is saved or how a failed email
 * is recorded lands in both. What stays in each route is what is genuinely theirs: the fields, the
 * file rules, the redirect addresses, the counters, the inbox and the wording of the email.
 *
 * ⚠️ THE ORDER IS THE POINT, and it is the contact form's owner decision of 2026-09-07 (D3, FA-I-06):
 * the row is stored first (the caller's job), then its files, then mail, then the count. A mail
 * outage costs a notification and can never cost the inquiry or the application. Every step here
 * therefore NEVER THROWS past this function, except the one read that has always been outside a
 * guard (`getPayload` while saving files), so a received message is never turned into an error page.
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

/**
 * ⚠️ THE ADDRESS MAIL IS SENT FROM MUST BE A DOMAIN VERIFIED IN RESEND, AND THAT IS NOT
 * PROVEN HERE. `RESEND_API_KEY` was found already set on this Worker on 2026-09-07, but
 * `wear-run.help`'s SPF record names Hostinger, Google and SendGrid — not Resend — so the
 * domain may not be verified for it. If it is not, every send fails with a 4xx.
 *
 * That is survivable BY DESIGN rather than by luck: the row is already stored, and the failure is
 * written onto it as `notified: false` with the reason beside it, so it is visible in the admin
 * rather than silent. See docs/OWNER-CHECKLIST.md. One sender for both forms (the careers route
 * kept its own copy of this line until 2026-10-25).
 */
const FROM = process.env.INQUIRY_FROM?.trim() || 'inquiries@wear-run.help'

/**
 * The address a request came from, for the rate limit. Cloudflare's header first, then the
 * proxy's, then one shared 'unknown' key: a caller that strips its own headers is counted
 * together rather than exempted (`inquiryRate.ts`).
 */
export function clientAddress(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for') ?? 'unknown'
  )
}

type MailMessage = {
  /** The sender's display name: "RUN APPAREL inquiries", "RUN APPAREL careers". */
  fromName: string
  /** One address, or several (the template download's notice goes to two, owner 6 Nov 2026). */
  to: string | readonly string[]
  /** Hitting Reply in any mail client answers the person, not the robot. Left out when empty. */
  replyTo?: string
  subject: string
  text: string
  /** The designed version (owner, 2026-11-10). The text is always sent with it, for any client that prefers it. */
  html?: string
  /**
   * Files sent with the message: an approved free template (owner, 11 Dec 2026). Resend takes each as
   * Base64 `content` and a `filename`, up to 40 MB per email after encoding, and refuses executable
   * types only (resend.com/docs: "Send Email" and "What attachment types are not supported?", read
   * 11 Dec 2026; .xlsx is allowed).
   */
  attachments?: readonly { filename: string; content: Uint8Array }[]
  /**
   * Resend's `Idempotency-Key` header: a repeat with the same key and body within 24 hours is answered
   * without sending again (resend.com/docs, "Idempotency keys", read 11 Dec 2026). An approved
   * template's email carries one per request (`templateRequest.ts`).
   */
  idempotencyKey?: string
}

/** Never throws. A notification is a nice-to-have; the stored row is the thing. */
export async function sendNotification(mail: MailMessage): Promise<{
  notified: boolean
  notifyError?: string
  /**
   * No answer came (a timeout or a network error), so Resend may have sent it anyway; a refusal Resend
   * did answer is not this. An approved template treats the two apart (`templateRequest.ts`).
   */
  unanswered?: boolean
  /** The HTTP status Resend answered with, when it answered and refused. */
  status?: number
  /** False when nothing was sent to Resend at all (no key on this Worker): certainly not delivered. */
  attempted?: boolean
}> {
  const key = process.env.RESEND_API_KEY?.trim()
  if (!key) {
    return {
      notified: false,
      notifyError: 'RESEND_API_KEY is not set on this Worker',
      attempted: false,
    }
  }

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        ...(mail.idempotencyKey ? { 'idempotency-key': mail.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: `${mail.fromName} <${FROM}>`,
        to: typeof mail.to === 'string' ? [mail.to] : [...mail.to],
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        subject: mail.subject,
        text: mail.text,
        ...(mail.html ? { html: mail.html } : {}),
        ...(mail.attachments?.length
          ? {
              attachments: mail.attachments.map(({ filename, content }) => ({
                filename,
                content: Buffer.from(content).toString('base64'),
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok) return { notified: true }
    return {
      notified: false,
      notifyError: `Resend answered ${res.status}: ${(await res.text()).slice(0, 200)}`,
      status: res.status,
    }
  } catch (err) {
    return { notified: false, notifyError: String(err).slice(0, 200), unanswered: true }
  }
}

/** The two forms' storage, named once so the pairs below cannot be mixed up. */
export type SubmissionStorage =
  | { collection: 'inquiries'; filesCollection: 'inquiry-files'; ownerField: 'inquiry' }
  | {
      collection: 'job-applications'
      filesCollection: 'application-files'
      ownerField: 'application'
    }

/**
 * Store each checked file against its row. Never throws: the row is already stored, so a file that
 * will not save is written onto it (`filesError`) and named in the email, rather than turning a
 * received message into an error page.
 *
 * ⚠️ ONE WRITE PER FILE, AND IT NAMES ITS OWNER. `Inquiries.files` is a join over
 * `inquiry-files.inquiry`, so there is no second update of the inquiry that could fail after the
 * file is already in R2 and leave it unlisted. The files go through `inquiry-files` /
 * `application-files`, the PRIVATE bucket: never give that storage a `generateFileURL` or
 * `disablePayloadAccessControl` (`.claude/rules/cms-site.md`).
 *
 * ⚠️ EACH FILE IS READ HERE, ONE AT A TIME, AND NOWHERE ELSE. At the 25 MB limit the request
 * already holds the upload; `checkFiles` reads only each file's ends, so the one full copy is the
 * one being stored, and it can be freed before the next file is read. Measured 2026-09-29: with
 * every file copied up front, one 24 MB PDF raised a local Workers runtime's memory by 124 MB.
 */
export async function saveFiles(
  storage: SubmissionStorage,
  // D1 ids are integers; `payload.create` types its result's id loosely.
  owner: number,
  files: readonly CheckedFile[],
  /** Names the file in the log: "a file" for the contact form, "the CV" for careers. */
  logTag: string,
  fileNoun: string,
): Promise<{ saved: CheckedFile[]; filesError?: string }> {
  const saved: CheckedFile[] = []
  const failed: string[] = []
  const payload = await getPayload({ config })
  for (const file of files) {
    try {
      await payload.create({
        collection: storage.filesCollection,
        data: { [storage.ownerField]: owner },
        file: {
          data: Buffer.from(await file.file.arrayBuffer()),
          mimetype: file.type,
          name: file.name,
          size: file.size,
        },
        overrideAccess: true,
      } as Parameters<typeof payload.create>[0])
      saved.push(file)
    } catch (err) {
      /*
       * ⚠️ NO FILE NAME, AND NO ERROR TEXT, IN THE LOG (INF-14, audit 29 Nov 2026). A CV is often
       * named after the applicant ("Imran Bashir CV.pdf"), Workers Logs keep what is printed, and an
       * upload error can repeat the name. The log says which file by position and the error's kind;
       * the name and the reason are written onto the row and into the team's email, behind a login.
       */
      const kind = err instanceof Error ? err.name : typeof err
      console.error(
        `[${logTag}] stored, but ${fileNoun} was not (file ${saved.length + failed.length + 1} of ${files.length}, ${kind}); the reason is on the row`,
      )
      failed.push(`${file.name} (${String(err).slice(0, 80)})`)
    }
  }
  return failed.length > 0
    ? { saved, filesError: `Not saved: ${failed.join('; ')}`.slice(0, 500) }
    : { saved }
}

/** Write the outcome onto the row. Never fails the request: the row exists, and that is what matters. */
export async function annotate(
  collection: SubmissionStorage['collection'] | 'template-downloads',
  id: string | number,
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const payload = await getPayload({ config })
    await payload.update({ collection, id, data, overrideAccess: true } as Parameters<
      typeof payload.update
    >[0])
  } catch {
    // A failed annotation is not worth a 500. The email still names any file problem.
  }
}

/** What the notification email says about the files, as the two formatters take it. */
type EmailExtras = {
  files: { name: string; size: string }[]
  filesError: string | undefined
  adminUrl: string
}

export async function waitUntilOf(): Promise<((promise: Promise<unknown>) => void) | null> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const context = await getCloudflareContext({ async: true })
    return typeof context?.ctx?.waitUntil === 'function'
      ? (promise) => context.ctx.waitUntil(promise)
      : null
  } catch {
    return null
  }
}

/**
 * Offload non-blocking post-save work to Cloudflare `ctx.waitUntil` when available so D1/Resend
 * latency does not stall the confirmation response, or await it directly in Vitest / `next start`.
 */
export async function runInBackground(task: () => Promise<void>): Promise<void> {
  const waitUntil = await waitUntilOf()
  if (waitUntil) waitUntil(task())
  else await task()
}

export type CompletedSubmission = {
  storage: SubmissionStorage
  /** The id Payload returned for the stored row. */
  id: string | number
  files: readonly CheckedFile[]
  /** "inquiry" or "application": the prefix on every log line. */
  logTag: string
  /** How a file reads in the log: "a file", "the CV". */
  fileNoun: string
  /** Read AFTER the files are saved, because the contact form's reads the site settings. */
  recipient: () => Promise<string> | string
  /** The email, from the form's own formatter. The recipient is added here. */
  compose: (extras: EmailExtras) => Omit<MailMessage, 'to'>
  /** The admin screen of the row, linked from the email. */
  adminUrl: string
  /** The count, with NO personal data (audit FA-I-16). */
  count: { event: string; placement: string }
  /**
   * Optional route-specific post-save work (such as the buyer receipt) that runs concurrently
   * with team notification, annotation, and analytics counting inside the same background task.
   */
  afterSave?: () => Promise<void>
}

/**
 * Everything after the row is stored: its files, the email, the outcome written back onto the row,
 * the count, and any route-specific follow-up. Never throws past the one unguarded `getPayload` in
 * `saveFiles` (see the file's header), and never changes what the visitor is told: the caller
 * answers "sent" afterwards.
 *
 * Files are always awaited first so the request body is consumed one file at a time (memory
 * guardrail). Once the row and its files are safely stored, the independent post-save branches run
 * concurrently inside `Promise.allSettled` and are handed to Cloudflare `ctx.waitUntil` when
 * available (so D1 and Resend latency never stalls the confirmation response), or awaited directly
 * when no Worker execution context is present (Vitest, `next start`).
 */
export async function completeSubmission(submission: CompletedSubmission): Promise<void> {
  const { storage, id, logTag } = submission

  // The files, after the row they belong to. A failure here is recorded, never fatal.
  const stored =
    submission.files.length > 0
      ? await saveFiles(storage, Number(id), submission.files, logTag, submission.fileNoun)
      : { saved: [] as CheckedFile[], filesError: undefined }

  const notifyTeam = async (): Promise<void> => {
    try {
      // Only now, and never in a way that can fail the request.
      const to = await submission.recipient()
      const outcome = await sendNotification({
        ...submission.compose({
          files: stored.saved.map((file) => ({ name: file.name, size: formatBytes(file.size) })),
          filesError: stored.filesError,
          adminUrl: submission.adminUrl,
        }),
        to,
      })

      if (!outcome.notified)
        console.error(`[${logTag}] stored but not notified:`, outcome.notifyError)
      await annotate(
        storage.collection,
        id,
        outcome.notified
          ? { notified: true }
          : { notified: false, notifyError: outcome.notifyError },
      )
    } catch (err) {
      console.error(`[${logTag}] stored but not notified:`, err)
    }
  }

  const recordFilesError = async (): Promise<void> => {
    if (stored.filesError) await annotate(storage.collection, id, { filesError: stored.filesError })
  }

  /*
   * ⚠️ COUNT IT WHERE THE VIEWER'S ARE COUNTED — audit FA-I-16. A row in `events`, not a beacon
   * from the page: a client counter would cost `connect-src` widened to reach cms.wear-run.help
   * (the site is served from the apex, where `/api` is deliberately the 404), a CORS surface, and
   * JavaScript on a page whose own client bundle is 6.0 KB gzip. The reasons are written out in
   * full at `contact/submit/route.ts`.
   *
   * ⚠️ AND IT CARRIES NO PERSONAL DATA, deliberately: `Events` is read by anyone who can read
   * events. Never awaited in a way that can fail the request: the row is stored and the visitor
   * served, and a missing count is not worth a 500.
   */
  const recordCount = async (): Promise<void> => {
    try {
      const payload = await getPayload({ config })
      await payload.create({
        collection: 'events',
        data: { type: 'analytics', ...submission.count },
        overrideAccess: true,
      })
    } catch (err) {
      console.error(`[${logTag}] stored but not counted:`, err)
    }
  }

  const runPostSave = async (): Promise<void> => {
    const tasks: Promise<unknown>[] = [notifyTeam(), recordCount()]
    if (stored.filesError) tasks.push(recordFilesError())
    if (submission.afterSave) {
      tasks.push(
        Promise.resolve()
          .then(() => submission.afterSave?.())
          .catch((err) => {
            console.error(`[${logTag}] post-save task failed:`, err)
          }),
      )
    }
    await Promise.allSettled(tasks)
  }

  const waitUntil = await waitUntilOf()
  if (waitUntil) waitUntil(runPostSave())
  else await runPostSave()
}
