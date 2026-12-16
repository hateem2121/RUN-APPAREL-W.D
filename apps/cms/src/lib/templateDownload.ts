import type { Locale } from './locale'
import {
  TEMPLATE_EMAIL_FORMAT_RU,
  TEMPLATE_FORM_WORDS_RU,
  TEMPLATE_INVALID_FIELDS_RU,
  TEMPLATE_MISSING_RU,
  TEMPLATE_NOTICES_RU,
  templateInvalidFieldsNoticeRu,
} from './templateDownload.ru'
import { clean, LOOKS_LIKE_EMAIL, MAX_LENGTHS } from './inquiry'
import { allowlistedFieldLabels, SENDING_LABEL, SUMMARY_HEADING } from './inquiryForm'
import { TEMPLATE_CATALOG, type TemplateId } from './templateCatalog'

/**
 * The free templates' download form (C1, owner approved 6 Nov 2026 for the tech-pack template; the
 * same form, word for word, for the three templates approved on 10 Dec 2026, `templateCatalog.ts`).
 *
 * Four details are required, two are optional, and a separate box starts unticked (the owner's
 * answers of 5 Nov: "Name, Job title, Company Email, whatsapp number company, country"; the split
 * was left to the build, and the privacy page's "Template requests" names the same four). The
 * honeypot, the cleaning and the email check are the contact form's (`inquiry.ts`), so the two forms
 * refuse and accept the same input.
 */

/** The form's anchor on the guide, and the two result panels' (the contact form's pattern). */
export const TEMPLATE_FORM_ID = 'template-download'
export const TEMPLATE_PROBLEM_ID = 'template-problem'
/** The value the updates box sends when ticked. Anything else is a no. */
export const UPDATES_VALUE = 'yes'

export type TemplateDownloadInput = {
  name: string
  email: string
  company: string
  country: string
  jobTitle: string
  /** As typed, with the country code first. */
  whatsapp: string
  /** True only when the person ticked "Send me occasional updates". */
  updates: boolean
}

export type RequiredField = 'name' | 'email' | 'company' | 'country'

export type TemplateDownloadResult =
  | { ok: true; value: TemplateDownloadInput }
  | { ok: false; errors: Partial<Record<RequiredField, string>> }

export function validateTemplateDownload(raw: Record<string, unknown>): TemplateDownloadResult {
  const value: TemplateDownloadInput = {
    name: clean(raw.name, MAX_LENGTHS.name),
    email: clean(raw.email, MAX_LENGTHS.email),
    company: clean(raw.company, MAX_LENGTHS.company),
    country: clean(raw.country, MAX_LENGTHS.country),
    jobTitle: clean(raw.jobTitle, MAX_LENGTHS.jobTitle),
    whatsapp: clean(raw.whatsapp, MAX_LENGTHS.phone),
    // ⚠️ A YES IS ONLY THE EXACT VALUE OF A TICKED BOX. "on", "true" or a crafted value is a no:
    // consent is recorded only when the person gave it (owner: "record each yes").
    updates: raw.updates === UPDATES_VALUE,
  }
  const errors: Partial<Record<RequiredField, string>> = {}
  if (!value.name) errors.name = 'missing'
  if (!value.email) errors.email = 'missing'
  else if (!LOOKS_LIKE_EMAIL.test(value.email)) errors.email = 'invalid'
  if (!value.company) errors.company = 'missing'
  if (!value.country) errors.country = 'missing'
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value }
}

/** A subject a mail client can scan in a list without opening. */
export function templateDownloadSubject(value: TemplateDownloadInput): string {
  return `Template request — ${value.company} (${value.country})`.slice(0, 160)
}

/**
 * The notice, as plain text, for the reason `formatInquiryEmail` gives: every value is typed by a
 * stranger, and plain text cannot carry their markup into a mail client. Its first line names the
 * template that was downloaded, and its last the guide it came from.
 */
export function formatTemplateDownloadEmail(
  value: TemplateDownloadInput,
  receivedAt: Date,
  adminUrl: string,
  locale: Locale = 'en',
  template: TemplateId = 'tech-pack',
): string {
  const entry = TEMPLATE_CATALOG[template]
  const optional: [string, string][] = [
    ['Job:      ', value.jobTitle],
    ['WhatsApp: ', value.whatsapp],
  ]
  return [
    // A request the owner decides (11 Dec 2026): nothing has been sent to them yet.
    `A request for the ${entry.name}. Nothing is sent until you approve it.`,
    '',
    `Name:      ${value.name}`,
    `Company:   ${value.company}`,
    `Email:     ${value.email}`,
    `Country:   ${value.country}`,
    ...optional.filter(([, text]) => text).map(([label, text]) => `${label}${text}`),
    // The one line that decides whether we may write to them (the privacy page's promise).
    `Updates:   ${value.updates ? 'YES, they asked for occasional updates' : 'no — send them nothing unless they write to us first'}`,
    // The team's email stays English; it says when the form was the Russian page's (Russian
    // section, 2026-11-15), as the contact form's does (`RUSSIAN_FORM_LINE`, inquiry.ts).
    ...(locale === 'ru' ? [`Language:  Russian (/ru${entry.page})`] : []),
    `When:      ${receivedAt.toISOString()}`,
    `Decide:    ${adminUrl}`,
    '',
    `— sent from the ${entry.guide} on wear-run.com`,
  ].join('\n')
}

/** The record's own screen in the admin (cms.wear-run.help only: the site answers `/admin` 404). */
export function templateDownloadAdminUrl(id: string | number): string {
  return `https://cms.wear-run.help/admin/collections/template-downloads/${encodeURIComponent(String(id))}`
}

/** What a field says when it is wrong, under the field and in the list at the top. */
const MISSING: Record<RequiredField, string> = {
  name: 'Enter your name.',
  email: 'Enter your company email address.',
  company: 'Enter your company’s name.',
  country: 'Enter your country.',
}

export type TemplateFieldValidity = Pick<ValidityState, 'valid' | 'valueMissing' | 'typeMismatch'> &
  Partial<Pick<ValidityState, 'patternMismatch' | 'customError'>>

export function templateFieldError(
  name: string,
  validity: TemplateFieldValidity,
  locale: Locale = 'en',
): string | null {
  if (validity.valid) return null
  const missing = locale === 'ru' ? TEMPLATE_MISSING_RU : MISSING
  if (validity.valueMissing && name in missing) return missing[name as RequiredField]
  if (
    (name === 'name' || name === 'company' || name === 'country') &&
    (validity.patternMismatch || validity.customError)
  ) {
    return missing[name]
  }
  if (
    name === 'email' &&
    (validity.typeMismatch || validity.patternMismatch || validity.customError)
  ) {
    return locale === 'ru'
      ? TEMPLATE_EMAIL_FORMAT_RU
      : 'Enter an email address like name@company.com.'
  }
  return null
}

/**
 * The form's fixed words, in one place so the guides' word checks read them (`guides.test.ts`).
 * The notice beside the button and the box's words are the owner's (approved 6 Nov 2026); the
 * rest is the form's working words, listed for him with the rest of PR 2.
 */
export const TEMPLATE_FORM_WORDS = {
  sla: 'Manual review. We check each request and reply by email within 1 working day.',
  key: ['Fields marked', '*', 'are needed.'],
  labels: {
    name: 'Name',
    email: 'Company email',
    company: 'Company',
    country: 'Country',
    jobTitle: 'Job title',
    whatsapp: 'WhatsApp number',
  },
  moreDetails: 'Add job title or WhatsApp',
  updates: 'Send me occasional updates',
  // A request the owner decides (11 Dec 2026), so the button asks rather than downloads.
  button: 'Request the template',
  sending: SENDING_LABEL,
  summaryHeading: SUMMARY_HEADING,
  whatsapp: 'WhatsApp us',
  notice:
    'We use these details to review your request, email you the template if we approve it, and know who asked for it. We keep them for 2 years from our last contact with you. Apart from the template, we do not email, message or call you unless you tick the box or write to us first.',
  privacyLink: 'Privacy notice.',
  // After a request (manual review SLA): clear 1-working-day timeframe while preserving the
  // owner's manual approval policy ("if we can share it").
  sent: 'Thank you. We review each request and email the template within 1 working day if we can share it.',
  sentTemplate: 'Template',
  sentReply: 'Reply time',
  sentReplyValue: 'Within 1 working day',
  sentEmail: 'Email',
  requestAnother: 'Request another template',
  failed: 'Your request did not go through. Please check your connection and try again.',
} as const

/** Every one of them, for the word checks. */
export const templateFormWords = (): string[] => [
  TEMPLATE_FORM_WORDS.sla,
  TEMPLATE_FORM_WORDS.key.join(' '),
  ...Object.values(TEMPLATE_FORM_WORDS.labels),
  TEMPLATE_FORM_WORDS.moreDetails,
  TEMPLATE_FORM_WORDS.updates,
  TEMPLATE_FORM_WORDS.button,
  TEMPLATE_FORM_WORDS.sending,
  TEMPLATE_FORM_WORDS.summaryHeading,
  TEMPLATE_FORM_WORDS.notice,
  TEMPLATE_FORM_WORDS.privacyLink,
  TEMPLATE_FORM_WORDS.sent,
  TEMPLATE_FORM_WORDS.sentTemplate,
  TEMPLATE_FORM_WORDS.sentReply,
  TEMPLATE_FORM_WORDS.sentReplyValue,
  TEMPLATE_FORM_WORDS.sentEmail,
  TEMPLATE_FORM_WORDS.requestAnother,
  TEMPLATE_FORM_WORDS.failed,
  ...Object.values(MISSING),
  'Enter an email address like name@company.com.',
]

export type TemplateNotice = { kind: 'bad' | 'ok'; text: string }

export const TEMPLATE_INVALID_FIELDS: Readonly<Record<RequiredField, string>> = {
  name: 'name',
  email: 'company email address',
  company: 'company',
  country: 'country',
}

function joinListEn(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/**
 * The page's message after a refused download, chosen from this table by CODE. No query value is ever
 * shown: a URL can be written by anyone (the contact form's rule, `inquiryForm.ts`).
 */
export function templateNotice(
  query: { error?: string; sent?: string; fields?: string | readonly string[] },
  locale: Locale = 'en',
): TemplateNotice | null {
  // A request received (`?sent=1`, owner 11 Dec 2026): the same thanks the page's script shows.
  if (!query.error && query.sent === '1') {
    return {
      kind: 'ok',
      text: locale === 'ru' ? TEMPLATE_FORM_WORDS_RU.sent : TEMPLATE_FORM_WORDS.sent,
    }
  }
  if (!query.error) return null
  if (locale === 'ru') {
    if (query.error === 'invalid') {
      const labels = allowlistedFieldLabels(query.fields, TEMPLATE_INVALID_FIELDS_RU)
      if (labels.length > 0) {
        return { kind: 'bad', text: templateInvalidFieldsNoticeRu(labels) }
      }
    }
    const code = query.error === 'too-many' || query.error === 'storage' ? query.error : 'invalid'
    return { kind: 'bad', text: TEMPLATE_NOTICES_RU[code] }
  }
  if (query.error === 'too-many') {
    return {
      kind: 'bad',
      text: 'That is several requests in a short time. Please wait a few minutes and try again.',
    }
  }
  if (query.error === 'storage') {
    return {
      kind: 'bad',
      text: 'We could not save your details, so your request was not sent. Please try again in a few minutes.',
    }
  }
  if (query.error === 'invalid') {
    const labels = allowlistedFieldLabels(query.fields, TEMPLATE_INVALID_FIELDS)
    if (labels.length > 0) {
      return {
        kind: 'bad',
        text: `Your request has not been sent. Please check your ${joinListEn(labels)} and try again.`,
      }
    }
  }
  return {
    kind: 'bad',
    text: 'Something in the form was not filled in. Please check it and try again.',
  }
}
