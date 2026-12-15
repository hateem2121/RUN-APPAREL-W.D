import config from '@payload-config'
import type { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { formResult } from './formResult'
import { annotate, clientAddress, runInBackground, sendNotification } from './formSubmission'
import { inquiryRecipient, isHoneypotTripped, LOOKS_LIKE_EMAIL } from './inquiry'
import { ruPath } from './locale'
import { TEMPLATE_CATALOG, type TemplateId } from './templateCatalog'
import {
  formatTemplateDownloadEmail,
  TEMPLATE_PROBLEM_ID,
  templateDownloadAdminUrl,
  templateDownloadSubject,
  validateTemplateDownload,
} from './templateDownload'
import { checkTemplateDownloadRate } from './templateDownloadRate'

/**
 * `POST <guide>/download` — a REQUEST for a free template (owner, 11 Dec 2026: "you are not meant to
 * send them directly. Treat it as a request that comes to me and I decide"). Until then it was the
 * template's only way out. The tech pack template's route (C1, owner
 * approved 6 Nov 2026: "an email address is required to download; each email is saved in the CMS and
 * also emailed to the owner"), shared on 10 Dec 2026 by the size chart, costing sheet and factory
 * checklist routes, so the four behave as one: each route file is `templateDownloadPost(<its id>)`.
 *
 * The contact form's posture, for its reasons (`contact/submit/route.ts`): a route handler, not on
 * `/api`; errors come back as a CODE in the query string, never the typed values; nothing is kept on
 * the visitor's device. Stored first, emailed second: a mail outage costs a notice, never the record.
 *
 * ⚠️ NO FILE LEAVES HERE. A good post stores the request (`requestStatus: requested`, with the page's
 * language) and tells the team; the answer is the guide again with `?sent=1`, whose notice says the
 * request is being reviewed (a plain post is sent there, the page's script is told where). The
 * template goes out only when a person presses "Approve and send" on the request in the admin
 * (`templateRequest.ts`).
 *
 * ⚠️ A FAILED SAVE IS A FAILED REQUEST: the visitor is told so, rather than thanked for a request
 * nobody will ever see.
 *
 * ⚠️ ONE RATE LIMIT FOR ALL FOUR (`templateDownloadRate.ts`): a bot does not get four allowances by
 * walking the guides.
 */

/** The owner's own copy, when the Worker has his address (`TEMPLATE_NOTICE_OWNER`). */
function ownerCopy(): string[] {
  const address = process.env.TEMPLATE_NOTICE_OWNER?.trim()
  return address && LOOKS_LIKE_EMAIL.test(address) ? [address] : []
}

export function templateDownloadPost(
  template: TemplateId,
): (request: NextRequest) => Promise<NextResponse> {
  const entry = TEMPLATE_CATALOG[template]

  /**
   * Back to the page the form was on: the Russian guide sends `lang=ru` (Russian section, 2026-11-15),
   * as the contact form does, so a Russian visitor's notice is in Russian on the Russian page. A post
   * that cannot be read at all has no fields to say so, and goes to the English page.
   */
  const refused = (request: NextRequest, params: string, russian = false) =>
    formResult(
      request,
      new URL(
        `${russian ? ruPath(entry.page) : entry.page}${params}#${TEMPLATE_PROBLEM_ID}`,
        request.url,
      ),
    )

  /**
   * The thanks: back to the guide, at the notice itself (`#template-problem`, the box a refusal also
   * lands on), so with scripting off it is in view, not above the form under the bar (second review
   * pass, 11 Dec 2026).
   */
  const received = (request: NextRequest, russian = false) =>
    formResult(
      request,
      new URL(
        `${russian ? ruPath(entry.page) : entry.page}?sent=1#${TEMPLATE_PROBLEM_ID}`,
        request.url,
      ),
    )

  return async function post(request: NextRequest): Promise<NextResponse> {
    let raw: Record<string, unknown> = {}
    try {
      raw = Object.fromEntries((await request.formData()).entries())
    } catch {
      return refused(request, '?error=unreadable')
    }

    // A tripped honeypot gets what a person gets, so the bot learns nothing; nothing is stored or sent.
    if (isHoneypotTripped(raw)) return received(request, raw.lang === 'ru')

    const russian = raw.lang === 'ru'
    const result = validateTemplateDownload(raw)
    if (!result.ok) {
      return refused(
        request,
        `?error=invalid&fields=${Object.keys(result.errors).join(',')}`,
        russian,
      )
    }

    // Spent only by a download that passed every check (the contact form's rule, final review 2026-09-29).
    if (!checkTemplateDownloadRate(clientAddress(request), Date.now())) {
      return refused(request, '?error=too-many', russian)
    }

    const receivedAt = new Date()
    const { value } = result
    let id: string | number
    try {
      const payload = await getPayload({ config })
      // `overrideAccess: true` is the only way in: `TemplateDownloads.access.create` is closed to all.
      const created = await payload.create({
        collection: 'template-downloads',
        data: {
          template,
          name: value.name,
          email: value.email,
          company: value.company,
          country: value.country,
          jobTitle: value.jobTitle,
          whatsapp: value.whatsapp,
          updates: value.updates,
          // The record of a yes, and only of a yes (owner: "record each yes").
          ...(value.updates ? { updatesAt: receivedAt.toISOString() } : {}),
          // A request for the owner to decide (11 Dec 2026), and the language its email will use.
          requestStatus: 'requested',
          language: russian ? 'ru' : 'en',
          notified: false,
        },
        overrideAccess: true,
      })
      id = created.id
    } catch (err) {
      console.error('[template-download] could not be stored:', err)
      return refused(request, '?error=storage', russian)
    }

    // Post-save work (team email + row annotation + anonymous analytics event) runs concurrently
    // inside `ctx.waitUntil` on Cloudflare Workers so Resend latency never stalls the buyer's
    // confirmation response, and is awaited inline in Vitest / `next start` (`formSubmission.ts`).
    await runInBackground(async () => {
      const notifyTeam = async (): Promise<void> => {
        try {
          // The notice: inquiry@ (the address the site shows) and the owner. Never fails the download.
          const settings = await getPayload({ config })
            .then((p) => p.findGlobal({ slug: 'site-settings', depth: 0 }))
            .catch(() => null)
          const adminUrl = templateDownloadAdminUrl(id)
          const outcome = await sendNotification({
            fromName: 'RUN APPAREL website',
            to: [inquiryRecipient(settings as Record<string, unknown> | null), ...ownerCopy()],
            // Reply answers the person who downloaded it, as the contact form's notice does.
            replyTo: value.email,
            subject: templateDownloadSubject(value),
            text: formatTemplateDownloadEmail(
              value,
              receivedAt,
              adminUrl,
              russian ? 'ru' : 'en',
              template,
            ),
          })
          if (!outcome.notified)
            console.error('[template-download] stored but not notified:', outcome.notifyError)
          await annotate(
            'template-downloads',
            id,
            outcome.notified
              ? { notified: true }
              : { notified: false, notifyError: outcome.notifyError },
          )
        } catch (err) {
          console.error('[template-download] stored but not notified:', err)
        }
      }

      const recordCount = async (): Promise<void> => {
        // Counted where every form is counted, with no personal data (audit FA-I-16).
        try {
          const payload = await getPayload({ config })
          await payload.create({
            collection: 'events',
            data: { type: 'analytics', event: 'template_download', placement: entry.placement },
            overrideAccess: true,
          })
        } catch (err) {
          console.error('[template-download] stored but not counted:', err)
        }
      }

      await Promise.allSettled([notifyTeam(), recordCount()])
    })

    return received(request, russian)
  }
}
