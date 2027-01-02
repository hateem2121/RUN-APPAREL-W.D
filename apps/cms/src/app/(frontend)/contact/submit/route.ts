import config from '@payload-config'
import { askAboutGarmentsSubject } from '@run-apparel/shared'
import type { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { composeHeldAlert } from '../../../../../heldInquiryList.mjs'
import {
  formatSubmittedKitBlock,
  formatUnreadKitBlock,
  parseSubmittedGarments,
  resolveGarmentPairs,
  type SubmittedGarmentPair,
} from '../../../../lib/askAboutGarment'
import { getProductCards } from '../../../../lib/content'
import { fallbackFormLocale, formResult } from '../../../../lib/formResult'
import { countRefusal } from '../../../../lib/formRefusals'
import {
  annotate,
  clientAddress,
  completeSubmission,
  runInBackground,
  type SubmissionStorage,
  saveFiles,
  sendNotification,
} from '../../../../lib/formSubmission'
import {
  formatInquiryEmail,
  formatStoredInquiryMessage,
  inquiryRecipient,
  isHoneypotTripped,
  validateInquiry,
} from '../../../../lib/inquiry'
import { extractInquiryAttribution } from '../../../../lib/inquiryAttribution'
import { checkFiles } from '../../../../lib/inquiryFiles'
import { buyerReceipt, teamEmailHtml, teamSubject } from '../../../../lib/inquiryEmailHtml'
import { inquiryAdminUrl } from '../../../../lib/inquiryForm'
import { checkInquiryRate } from '../../../../lib/inquiryRate'
import { RECEIPT_WINDOW_MS, RECEIPTS_PER_DAY, receiptAllowed } from '../../../../lib/inquiryReceipt'
import { spamReasons } from '../../../../lib/inquirySpam'
import { INQUIRY_PROOF_SCOPE, signSubmissionProof } from '../../../../lib/submissionProof'
import { checkTurnstile, TURNSTILE_FIELD, turnstileSpamReasons } from '../../../../lib/turnstile'

export const dynamic = 'force-dynamic'

const INQUIRY_STORAGE: SubmissionStorage = {
  collection: 'inquiries',
  filesCollection: 'inquiry-files',
  ownerField: 'inquiry',
}

/**
 * `POST /contact/submit` — the contact form's only entry point.
 *
 * Owner decision 2026-09-07 (D3, FA-I-06). The audit's case against a form was that one
 * which silently drops a buyer's message is worse than a mailto link that works. The
 * answer is the ORDER of the two writes below: the inquiry is stored, and only then is
 * mail attempted. A mail outage costs a notification; it can never cost the inquiry.
 *
 * ⚠️ A ROUTE HANDLER, NOT A SERVER ACTION, AND NOT ON `/api`.
 *
 * `/api/*` belongs to Payload's own catch-all, and the launch host rules answer `/api` on
 * the public address with the 404 — so a form posting there would break the moment the
 * site moved to its real address. A Server Action would give inline errors without
 * JavaScript, and was not chosen: this stack has already been bitten once this week by
 * assuming a framework feature server-renders when it does not (vercel/next.js#62228, the
 * blank 404), and a plain `<form method="post">` to a plain handler has no such question
 * hanging over it.
 *
 * ⚠️ ERRORS COME BACK AS A CODE IN THE QUERY STRING AND NEVER AS THE TYPED VALUES.
 * Putting a name, an employer or a message in a URL writes them into browser history,
 * every proxy log and every `Referer` header on the way out. Preserving them across the
 * redirect instead would need a cookie — and this site's privacy notice gets to say it
 * stores NOTHING on the visitor's device, which is measured (FA-O-74) and is why it needs
 * no consent banner. One cookie would end that.
 *
 * The cost is that a rejected inquiry is retyped. It is kept small by native HTML
 * validation — `required`, `type="email"`, `maxlength` — which the browser enforces with
 * scripting off, so the ordinary mistakes never reach here at all.
 */

/*
 * ⚠️ EVERY RETURN NAMES THE RESULT ITSELF AS ITS ANCHOR (visual audit VA-01). Without an anchor
 * the page reloaded at the top and the result sat a screen or more below the hero: 37px of it
 * visible at 1440x900, none at all on a phone held sideways.
 *
 * ⚠️ THE RESULT, NOT THE SECTION. With `#inquiry` (the section) Chromium applied the anchor after
 * the page's script had focused the result and, the section not being focusable, dropped focus
 * to <body> — 10 of 10 runs under load, measured 2026-10-01, a race the script cannot win. The
 * result panels are focusable (`tabIndex={-1}`, `InquiryOutcome.tsx`), so with the anchor on them
 * the browser itself moves focus there, with scripting off as well.
 */
// A 303 for a plain post; the address as data for the page's own upload (`lib/formResult.ts`).
/**
 * Back to the page the form was on (Russian section, 2026-11-15): a form sent from /ru/contact
 * carries `lang=ru` and lands on /ru/contact, in Russian; anything else lands where it always has.
 * When the body cannot be read at all, `fallbackFormLocale` checks the same-origin `Referer` path.
 */
const back = (
  request: NextRequest,
  params: string,
  anchor: 'inquiry-done' | 'inquiry-problem',
  lang: 'en' | 'ru',
) =>
  formResult(
    request,
    new URL(`${lang === 'ru' ? '/ru/contact' : '/contact'}${params}#${anchor}`, request.url),
  )

export async function POST(request: NextRequest): Promise<NextResponse> {
  let raw: Record<string, unknown> = {}
  let attached: unknown[] = []
  let submittedGarments: SubmittedGarmentPair[] = []
  const lang = (): 'en' | 'ru' => (raw.lang === 'ru' ? 'ru' : 'en')
  const sent = (request: NextRequest, proof?: string | null) =>
    back(
      request,
      proof ? `?sent=1&proof=${encodeURIComponent(proof)}` : '?sent=1',
      'inquiry-done',
      lang(),
    )
  // Every refusal is counted by its reason code alone (WEB-02, `countRefusal`).
  const refused = async (request: NextRequest, params: string, overrideLang?: 'en' | 'ru') => {
    await countRefusal('site-contact-form', params)
    return back(request, params, 'inquiry-problem', overrideLang ?? lang())
  }
  try {
    const form = await request.formData()
    raw = Object.fromEntries(form.entries())
    attached = form.getAll('files')
    submittedGarments = parseSubmittedGarments(form)
  } catch {
    return refused(request, '?error=unreadable', fallbackFormLocale(request))
  }

  /*
   * ⚠️ A TRIPPED HONEYPOT IS ANSWERED WITH SUCCESS, ON PURPOSE. Telling a bot it was
   * detected is how the next version of it learns to skip the field. Nothing is stored
   * and nothing is sent; it simply sees the same thank-you a person does.
   */
  if (isHoneypotTripped(raw)) return sent(request)

  const result = validateInquiry(raw)
  if (!result.ok)
    return refused(request, `?error=invalid&fields=${Object.keys(result.errors).join(',')}`)

  /*
   * ⚠️ RESOLVE SUBMITTED GARMENTS SERVER-SIDE AGAINST PUBLISHED CATALOG DATA ONLY.
   * Never trust or echo raw submitted display names; look up canonical productName, productCode,
   * and colourName from published ProductCard records, and ignore unknown, draft, or malformed
   * slugs. A catalog read failure never blocks storing the inquiry.
   */
  if (submittedGarments.length > 0) {
    try {
      const cards = await getProductCards()
      const resolved = resolveGarmentPairs(submittedGarments, cards, 'en')
      // `getProductCards` answers a failed read with no garments at all, never with an error.
      const kitBlock =
        cards.length === 0
          ? formatUnreadKitBlock(submittedGarments)
          : formatSubmittedKitBlock(resolved)
      if (kitBlock) {
        // Never cut: the message is held to 5,000 characters already, and the list to ten garments.
        result.value.message = `${result.value.message}\n\n${kitBlock}`
      }
      if (resolved.length > 0 && !result.value.subject) {
        result.value.subject = askAboutGarmentsSubject(resolved)
      }
    } catch (err) {
      console.error('[inquiry] could not resolve submitted garments:', err)
    }
  }

  /*
   * ⚠️ FILES ARE CHECKED BEFORE THE INQUIRY IS STORED, AND A REFUSAL STORES NOTHING. A program
   * renamed `.pdf`, a sixth file or 25 MB and a byte is refused whole, with the reason as a CODE
   * (`lib/inquiryForm.ts` turns it into words, and the page says the message was NOT sent). The
   * alternative — store the text and drop the file — would thank a buyer for a tech pack that
   * never arrived.
   */
  const files = await checkFiles(attached)
  if (!files.ok) return refused(request, `?error=files&reason=${files.reason}`)

  /*
   * ⚠️ THE ALLOWANCE IS SPENT ONLY BY AN INQUIRY THAT PASSED EVERY CHECK (final review,
   * 2026-09-29). It used to be checked first, so a buyer whose tries were refused — a missing
   * field, a mislabelled file — could be locked out of the one that was right. The form is
   * already read by this point either way, so checking later costs nothing, and a refused
   * attempt stores nothing and sends nothing to limit.
   */
  if (!checkInquiryRate(clientAddress(request), Date.now()))
    return refused(request, '?error=too-many')

  const receivedAt = new Date()

  // The address the site shows, read AFTER the inquiry is stored so a settings outage can never
  // cost the inquiry; when it cannot be read, `inquiryRecipient` answers with the default.
  // Memoized per request so team notification, held alerts, and buyer receipt share one read.
  let recipientPromise: Promise<string> | undefined
  const recipient = () => {
    recipientPromise ??= getPayload({ config })
      .then((p) => p.findGlobal({ slug: 'site-settings', depth: 0 }))
      .catch(() => null)
      .then((settings) => inquiryRecipient(settings as Record<string, unknown> | null))
    return recipientPromise
  }

  /*
   * ⚠️ SPAM IS KEPT, NOT EMAILED, AND THANKED LIKE ANYONE ELSE (owner, 2026-11-10). 69 of the 75
   * inquiries in production were spam and every one reached the team's inbox. A caught one is
   * stored with status "spam" and the reasons, no email goes out and it is not counted — and it
   * sees the same thank-you, for the honeypot's reason above.
   *
   * ⚠️ ITS FILES ARE KEPT TOO, AND THE TEAM IS TOLD EVERY DAY (WEB-14; owner, 30 Nov 2026). A held
   * message used to lose its files, and nothing told anybody it was held: in November 1 of 25 held
   * messages was held only for a missing Turnstile token, with no other spam sign. Now its files go
   * to the same private collection against the held row, and the Worker's daily job emails the team
   * a list of the day's held messages with links into the admin (`heldInquiryList.mjs`). That list
   * carries no message text, so spam still never reaches the inbox.
   *
   * ⚠️ TURNSTILE-ONLY HOLDS ALSO SEND ONE IMMEDIATE METADATA-ONLY ALERT. When `spamReasons` is
   * empty and the hold came solely from Turnstile (`turnstile-missing`, `turnstile-failed`, or
   * `turnstile-mismatch`), the team gets an immediate plain-text review email in the same
   * no-content format (reference, timestamp, reason code, file count, admin URL; zero message text
   * or buyer PII) so a real buyer whose browser blocked or timed out Turnstile is seen in minutes
   * rather than waiting up to 24 hours for the daily digest. Content-spam matches still send no
   * instant email.
   */
  /*
   * ⚠️ TURNSTILE JOINS THE SPAM CHECKS, NEVER THE REFUSALS (owner, 11 Nov 2026; `lib/turnstile.ts`).
   * A failed or missing token is held as spam like the rest, so a buyer with scripting off is still
   * stored; an unset secret or a Cloudflare outage judges nothing and the inquiry goes on as before.
   */
  const human = await checkTurnstile({
    token: raw[TURNSTILE_FIELD],
    secret: process.env.TURNSTILE_SECRET,
    remoteip: clientAddress(request),
  })
  const { quantityTier: _q, productCategory: _c, targetDelivery: _d, ...baseInquiry } = result.value
  const locale = lang()
  const attribution = extractInquiryAttribution(raw, {
    locale,
    fallbackSourcePage: locale === 'ru' ? '/ru/contact' : '/contact',
  })
  const storedInquiry = {
    ...baseInquiry,
    ...attribution,
    message: formatStoredInquiryMessage(result.value),
  }

  const contentSpam = spamReasons(result.value)
  const turnstileSpam = turnstileSpamReasons(human)
  const spam: string[] = [...contentSpam, ...turnstileSpam]
  if (spam.length > 0) {
    let held: { id: string | number } | null = null
    try {
      const payload = await getPayload({ config })
      held = await payload.create({
        collection: 'inquiries',
        data: {
          ...storedInquiry,
          status: 'spam',
          notified: false,
          notifyError: `Not emailed: held as spam (${spam.join(', ')}).`,
        },
        overrideAccess: true,
      })
      // The same saving as a sent inquiry's (`lib/formSubmission.ts`): never throws, and a file
      // that will not save is written onto the row. No buyer receipt and no analytics count follow.
      let savedFileCount = 0
      if (files.files.length > 0) {
        const stored = await saveFiles(
          INQUIRY_STORAGE,
          Number(held.id),
          files.files,
          'inquiry',
          'a file',
        )
        savedFileCount = stored.saved.length
        if (stored.filesError)
          await annotate('inquiries', held.id, { filesError: stored.filesError })
      }
      if (contentSpam.length === 0 && turnstileSpam.length > 0) {
        const alert = composeHeldAlert({
          id: held.id,
          createdAt: receivedAt,
          reasons: turnstileSpam,
          files: savedFileCount,
        })
        await runInBackground(async () => {
          try {
            const to = await recipient()
            const outcome = await sendNotification({
              fromName: 'RUN APPAREL website',
              to,
              subject: alert.subject,
              text: alert.text,
            })
            if (!outcome.notified)
              console.error('[inquiry] held alert not sent:', outcome.notifyError)
          } catch (err) {
            console.error('[inquiry] held alert not sent:', err)
          }
        })
      }
    } catch (err) {
      console.error('[inquiry] could not store a spam catch:', err)
      // Held for the robot check alone, it may be a buyer: never thank them for what was not saved.
      if (!held && contentSpam.length === 0) return refused(request, '?error=storage')
    }
    return sent(request)
  }

  let created: { id: string | number } | null = null
  try {
    const payload = await getPayload({ config })
    /*
     * ⚠️ `overrideAccess: true` IS WHAT LETS THIS WRITE AT ALL, and it is why
     * `Inquiries.access.create` is closed to everyone. The only path into that collection
     * is this function, which has already checked the honeypot, the shape of the input,
     * the files and the rate limit. Opening `create` instead would put the collection's REST
     * endpoint on the internet with none of those.
     */
    created = await payload.create({
      collection: 'inquiries',
      data: { ...storedInquiry, status: 'new', notified: false },
      overrideAccess: true,
    })
  } catch (err) {
    // The one genuinely bad outcome: nothing stored. Say so rather than thanking them.
    console.error('[inquiry] could not be stored:', err)
    return refused(request, '?error=storage')
  }

  const id = created.id
  const withEmailExtras = <T extends object>(
    extras: T,
  ): T & { language?: 'ru'; attribution: typeof attribution } =>
    locale === 'ru' ? { ...extras, language: 'ru', attribution } : { ...extras, attribution }

  // The files, the email, what happened to it, the count, and the buyer receipt:
  // `lib/formSubmission.ts`, shared with the careers form. Files are awaited first; the
  // independent post-save work runs concurrently inside `ctx.waitUntil` when available so D1 and
  // Resend latency never stalls the confirmation response. Never throws past here.
  await completeSubmission({
    storage: INQUIRY_STORAGE,
    id,
    files: files.files,
    logTag: 'inquiry',
    fileNoun: 'a file',
    recipient,
    compose: (extras) => ({
      fromName: 'RUN APPAREL inquiries',
      // Hitting Reply in any mail client answers the customer, not the robot.
      replyTo: result.value.email,
      // The reference leads, so a thread and its admin row match at a glance (owner, 2026-11-10).
      subject: teamSubject(result.value, id),
      text: formatInquiryEmail(result.value, receivedAt, withEmailExtras(extras)),
      html: teamEmailHtml({
        value: result.value,
        id,
        receivedAt,
        extras: withEmailExtras(extras),
      }),
    }),
    adminUrl: inquiryAdminUrl(id),
    count: { event: 'inquiry_submitted', placement: 'site-contact-form' },
    afterSave: async () => {
      /*
       * ⚠️ THE BUYER'S RECEIPT GOES ONLY HERE: after every check, and never to spam (owner,
       * 2026-11-10). It repeats nothing they typed (`lib/inquiryEmailHtml.ts` says why), and a
       * reply to it reaches the team's inbox. Like the notice it never throws, and a failure is
       * logged, not shown: the inquiry is stored and the team has it either way.
       */
      /*
       * ⚠️ ONE RECEIPT PER MAILBOX PER DAY, AND A CEILING FOR THE SITE (security reviews,
       * 2026-11-10). The receipt goes to an address nobody has proven is theirs;
       * `lib/inquiryReceipt.ts` has the two bounds and why. The day's other inquiries are read
       * from the database (every Worker sees the same rows; the rate limit lives in one isolate's
       * memory), spam rows included. When they cannot be read, no receipt: the team still has the
       * inquiry.
       */
      try {
        const earlier = await getPayload({ config })
          .then((p) =>
            p.find({
              collection: 'inquiries',
              where: {
                and: [
                  {
                    createdAt: {
                      greater_than: new Date(
                        receivedAt.getTime() - RECEIPT_WINDOW_MS,
                      ).toISOString(),
                    },
                  },
                  { id: { not_equals: id } },
                ],
              },
              select: { email: true },
              depth: 0,
              limit: RECEIPTS_PER_DAY,
              pagination: false,
              overrideAccess: true,
            }),
          )
          .then((found) => found.docs.map((doc) => String(doc.email ?? '')))
          .catch(() => null)
        if (receiptAllowed(result.value.email, earlier)) {
          // In the sender's language: an inquiry from /ru/contact gets the Russian receipt (owner, 2026-11-15).
          const receipt = buyerReceipt({ id, subject: result.value.subject, lang: lang() })
          const confirmed = await sendNotification({
            fromName: 'RUN APPAREL',
            to: result.value.email,
            replyTo: await recipient(),
            ...receipt,
          })
          if (!confirmed.notified)
            console.error('[inquiry] receipt not sent:', confirmed.notifyError)
        }
      } catch (err) {
        console.error('[inquiry] receipt not sent:', err)
      }
    },
  })

  // The visitor's experience does not depend on the email. Their message is safe either way.
  // Only a genuine `status: 'new'` insert receives a short-lived HMAC proof; honeypot and
  // spam-held paths return `?sent=1` without `proof` so bot stealth stays intact without firing
  // `inquiry_sent`.
  const proof = await signSubmissionProof(INQUIRY_PROOF_SCOPE)
  return sent(request, proof)
}
