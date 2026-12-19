/**
 * The contact form's validation and shaping — pure, so it can be tested without a
 * database, a network or a browser.
 *
 * Owner decision 2026-09-07 (D3, FA-I-06). The audit scored "no contact form" an 8 and
 * called it defensible, on the grounds that a form with nowhere to send its contents is
 * worse than no form at all. That reasoning stands, and it is why the delivery order is
 * part of the decision rather than an implementation detail: **the inquiry is written to
 * the database before any mail is attempted**, so a mail outage costs a notification and
 * never the inquiry itself.
 *
 * ⚠️ THE HONEYPOT IS NOT A CAPTCHA AND MUST NOT BE READ AS ONE. It stops the bots that
 * fill every field they can see, which is most of them, and it costs a visitor nothing —
 * no puzzle, no third-party script, no cookie, and nothing for a screen reader to
 * announce. A determined script reads the CSS and skips it. The real backstop is the rate
 * limiter in the route handler, and the honest position is that neither is protection
 * against a targeted attack.
 *
 * ⚠️ AND WHY NOT A CAPTCHA: Turnstile would be free and effective, and it is a
 * third-party script on a site whose privacy notice currently gets to say it contacts
 * nobody and stores nothing on a plain visit (FA-O-74) — one key, `run-theme`, only
 * after the light/dark switch is pressed. That claim is measured and worth more than
 * the marginal spam it would stop on a B2B inquiry form. Revisit if the spam is ever
 * real rather than anticipated.
 */

import type { InquiryAttribution } from './inquiryAttribution'
import { canonicalizeScopeValue } from './inquiryForm.ru'
import { mergeSiteSettings } from './projectPublic'

export const MAX_LENGTHS = {
  name: 120,
  company: 160,
  email: 254, // RFC 5321's maximum path length; longer is not a real address
  message: 5000,
  // The optional details added on 2026-09-29 (owner). Generous: they are clipped, not refused.
  jobTitle: 120,
  country: 60,
  phone: 40,
  subject: 160,
  quantityTier: 60,
  productCategory: 80,
  targetDelivery: 80,
} as const

/**
 * The value of the subject answer "Something else…" (polish D7): its words come from the box it
 * opens, `subjectOther`, and nothing typed there means no subject at all.
 */
export const SUBJECT_OTHER = 'other'

/** The hidden field a bot fills and a person never sees. */
export const HONEYPOT_FIELD = 'website'

export type InquiryInput = {
  name: string
  company: string
  email: string
  message: string
  jobTitle: string
  country: string
  /** "+92 300 1234567": the country code the form filled (or the buyer edited), then the number. */
  phone: string
  subject: string
  quantityTier: string
  productCategory: string
  targetDelivery: string
}

/** The four fields a buyer must fill. The phone joined them on 2026-11-10 (owner). */
type RequiredField = 'name' | 'email' | 'message' | 'phone'

export type InquiryResult =
  | { ok: true; value: InquiryInput }
  | { ok: false; errors: Partial<Record<RequiredField, string>> }

export const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/**
 * For the one free-text box on each form (the contact `message`, the careers `note`): keeps its
 * line breaks. Found 2026-10-22 (site check-up): an inquiry typed on three lines was stored as one,
 * because `clean` collapses every run of whitespace, newlines included, and it ran on every field.
 *
 * Line ends become `\n`; spaces and tabs inside a line collapse and each line is trimmed; at most
 * one empty line in a row; the ends are trimmed. Every single-line field keeps using `clean`.
 */
export const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? value
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, max)
        .trimEnd()
    : ''

/**
 * ⚠️ DELIBERATELY PERMISSIVE, AND THAT IS THE CORRECT TRADE FOR THIS FORM.
 *
 * A strict address regex rejects valid addresses — plus-tags, new TLDs, quoted local
 * parts, IDN domains — and the cost of a false rejection here is a buyer who cannot make
 * an inquiry, which is the exact outcome the whole site exists to avoid. The only thing
 * worth refusing is input that is plainly not an address at all. Whether the address
 * receives mail is answered by replying to it, not by a pattern.
 */
export const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@.]+\.[^\s@]+$/

/**
 * HTML `pattern` derived from `LOOKS_LIKE_EMAIL`, allowing surrounding whitespace because
 * the server trims `email` with `clean()` before testing `LOOKS_LIKE_EMAIL`. Used on
 * `#inquiry-email` with `type="text" inputMode="email"` so Cyrillic/IDN addresses and trailing
 * dots that the server accepts are never refused by `type="email"`.
 */
export const EMAIL_INPUT_PATTERN = `\\s*${LOOKS_LIKE_EMAIL.source.replace(/^\^|\$$/g, '')}\\s*`

/** HTML `pattern` for `#inquiry-phone`: no ASCII letters and at least one digit (matches `looksLikePhone` without blocking 6-digit national numbers paired with a country code). */
export const PHONE_INPUT_PATTERN = '[^A-Za-z]*[0-9][^A-Za-z]*'

/** HTML `pattern` for single-line required text inputs (`#inquiry-name`): at least one non-whitespace character. */
export const NON_BLANK_INPUT_PATTERN = '.*\\S.*'

/**
 * Seven digits is the shortest number anyone can call back; 15 is E.164's longest. Shared by the
 * contact and careers forms (it lived in `application.ts` until 2026-11-10).
 */
export const looksLikePhone = (phone: string): boolean => {
  if (/[a-z]/i.test(phone)) return false
  const digits = phone.replace(/\D/g, '').length
  return digits >= 7 && digits <= 15
}

/**
 * The phone as one readable string. The form sends the code and the number as two fields
 * (`phoneCode` is filled from the country and stays editable — owner, 2026-09-29). A code
 * alone is not a phone number, so it is dropped; a number alone is kept as typed, because a
 * buyer may have typed the "+44" into it themselves.
 */
export function joinPhone(rawCode: unknown, rawNumber: unknown): string {
  const number = clean(rawNumber, MAX_LENGTHS.phone)
  if (!number) return ''
  const code = clean(rawCode, 8).replace(/\D/g, '').slice(0, 4)
  if (!code || number.startsWith('+')) return number.slice(0, MAX_LENGTHS.phone)
  // A national trunk 0 is what you dial at home and never after a country code: found 2026-10-22,
  // "+92" + "0300 1234567" was stored as "+92 0300 1234567". Drop ONE.
  // ⚠️ ITALY (+39) IS THE EXCEPTION: its landlines keep the leading 0 when dialled from abroad
  // (+39 06 …), so dropping it would turn a Rome number into a different one.
  const national = code !== ITALY_CODE ? number.replace(/^0\s*/, '') : number
  return national ? `+${code} ${national}`.slice(0, MAX_LENGTHS.phone) : ''
}

const ITALY_CODE = '39'

export function validateInquiry(raw: Record<string, unknown>): InquiryResult {
  const value: InquiryInput = {
    name: clean(raw.name, MAX_LENGTHS.name),
    company: clean(raw.company, MAX_LENGTHS.company),
    email: clean(raw.email, MAX_LENGTHS.email),
    message: cleanText(raw.message, MAX_LENGTHS.message),
    jobTitle: clean(raw.jobTitle, MAX_LENGTHS.jobTitle),
    country: clean(raw.country, MAX_LENGTHS.country),
    phone: joinPhone(raw.phoneCode, raw.phone),
    subject: clean(
      raw.subject === SUBJECT_OTHER ? raw.subjectOther : raw.subject,
      MAX_LENGTHS.subject,
    ),
    quantityTier: canonicalizeScopeValue(
      'quantityTier',
      clean(raw.quantityTier, MAX_LENGTHS.quantityTier),
    ),
    productCategory: canonicalizeScopeValue(
      'productCategory',
      clean(raw.productCategory, MAX_LENGTHS.productCategory),
    ),
    targetDelivery: canonicalizeScopeValue(
      'targetDelivery',
      clean(raw.targetDelivery, MAX_LENGTHS.targetDelivery),
    ),
  }

  const errors: Partial<Record<RequiredField, string>> = {}
  if (!value.name) errors.name = 'Please tell us your name.'
  if (!value.email) errors.email = 'Please give us an email address to reply to.'
  else if (!LOOKS_LIKE_EMAIL.test(value.email))
    errors.email = 'That does not look like an email address.'
  if (!value.message) errors.message = 'Please tell us what you are making.'
  // Required since 2026-11-10 (owner): the team calls and WhatsApps buyers. The same test the
  // careers form has used since its first day, so "a phone number" means one thing on both forms.
  if (!value.phone) errors.phone = 'Please give us a phone number to reach you.'
  else if (!looksLikePhone(value.phone)) errors.phone = 'That does not look like a phone number.'
  // `company` is optional: a designer or a club officer may not have one, and refusing
  // them an inquiry over it would be absurd.

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value }
}

/** True when the hidden field was filled — i.e. this was almost certainly a bot. */
export function isHoneypotTripped(raw: Record<string, unknown>): boolean {
  return clean(raw[HONEYPOT_FIELD], 1) !== ''
}

/**
 * The notification email, as plain text.
 *
 * ⚠️ PLAIN TEXT, NOT HTML, AND NOT BECAUSE IT IS SIMPLER. Every value here is typed by a
 * stranger. HTML mail means escaping four fields correctly on every future edit, and
 * getting it wrong once puts attacker-controlled markup in the owner's mail client. Plain
 * text has no such failure mode at all. It also threads and quotes properly, which
 * matters more for a business reply than styling does.
 *
 * The reply-to is the inquirer, so hitting Reply in any mail client answers the customer
 * rather than the robot. That is set by the caller, not here.
 */
export type InquiryEmailExtras = {
  /** The files that were stored, named as stored. */
  files?: readonly { name: string; size: string }[]
  /** Why a file could not be stored, when one could not. */
  filesError?: string
  /** The inquiry's own screen in the admin: files are opened there, never attached to mail. */
  adminUrl?: string
  /**
   * The form's language when it was not English (Russian section, 2026-11-15): the team then knows
   * the buyer wrote from /ru/contact and may prefer an answer in Russian.
   */
  language?: 'ru'
  /** First-party acquisition attribution derived server-side from session entry metadata. */
  attribution?: Partial<InquiryAttribution>
}

/** How the team's email names a Russian form, in its text and its HTML alike. */
export const RUSSIAN_FORM_LINE = 'Russian (/ru/contact)'

/**
 * Prepends populated scope fields as a plain-text header block onto `message` before storing in D1,
 * so the Sialkot team sees structured scope details in the CMS record without a D1 schema migration.
 * Leaves `message` unchanged when all scope fields are blank.
 */
export function formatStoredInquiryMessage(
  value: Pick<InquiryInput, 'message' | 'quantityTier' | 'productCategory' | 'targetDelivery'>,
): string {
  const scopeLines: string[] = []
  if (value.quantityTier) scopeLines.push(`Order quantity: ${value.quantityTier}`)
  if (value.productCategory) scopeLines.push(`Product category: ${value.productCategory}`)
  if (value.targetDelivery) scopeLines.push(`Target delivery: ${value.targetDelivery}`)
  if (scopeLines.length === 0) return value.message
  return `${scopeLines.join('\n')}\n\n${value.message}`
}

export function formatInquiryEmail(
  value: InquiryInput,
  receivedAt: Date,
  extras: InquiryEmailExtras = {},
): string {
  // The optional details appear only when given: a column of "(not given)" buries the rest.
  const optional: [string, string][] = [
    ['Job:    ', value.jobTitle],
    ['Country:', value.country],
    ['Phone:  ', value.phone],
    ['Subject:', value.subject],
    ['Quantity:', value.quantityTier],
    ['Category:', value.productCategory],
    ['Delivery:', value.targetDelivery],
  ]
  const files = extras.files ?? []
  const attribution = extras.attribution
  const acquisitionLines: string[] = attribution
    ? (
        [
          ['Channel:', attribution.acquisitionChannel ?? ''],
          ['Landing:', attribution.landingPage ?? ''],
          ['Source: ', attribution.sourcePage ?? ''],
          ['Referrer:', attribution.referrerDomain ?? ''],
          ['UTM source:', attribution.utmSource ?? ''],
          ['UTM medium:', attribution.utmMedium ?? ''],
          ['UTM campaign:', attribution.utmCampaign ?? ''],
          ['Locale: ', attribution.locale ?? ''],
        ] as [string, string][]
      )
        .filter(([, text]) => text)
        .map(([label, text]) => `${label} ${text}`)
    : []
  return [
    `Name:    ${value.name}`,
    `Company: ${value.company || '(not given)'}`,
    `Email:   ${value.email}`,
    ...optional.filter(([, text]) => text).map(([label, text]) => `${label} ${text}`),
    `Sent:    ${receivedAt.toISOString()}`,
    ...(extras.language === 'ru' ? [`Language: ${RUSSIAN_FORM_LINE}`] : []),
    ...acquisitionLines,
    ...(files.length > 0
      ? [`Files:   ${files.map((file) => `${file.name} (${file.size})`).join(', ')}`]
      : []),
    ...(extras.filesError ? [`Files NOT saved: ${extras.filesError}`] : []),
    ...(extras.adminUrl ? [`Open:    ${extras.adminUrl}`] : []),
    '',
    value.message,
    '',
    // wear-run.com since the domain move of 2026-09-28; this still said .help until 2026-09-29.
    '— sent from the inquiry form on wear-run.com',
  ].join('\n')
}

/**
 * Where the notification goes: the address the site shows, read through `mergeSiteSettings`
 * (`projectPublic.ts`) as the footer and the contact page read it, so the two cannot differ. That
 * is the Site Settings email (inquiry@ since 2026-10-11, owner), trimmed, or `DEFAULT_SITE_SETTINGS`
 * when the settings cannot be read. The route used to type its own 'partner@wear-run.com' beside
 * that default, a copy that goes stale the day the address changes.
 */
export function inquiryRecipient(settings: Record<string, unknown> | null): string {
  return mergeSiteSettings(settings).email
}
