import { STANDARD_MINIMUM } from './companyFacts'
import { FOOTBALL_KIT_MINIMUM } from './footballKit'
import { checkFiles, formatBytes, MAX_FILES, MAX_TOTAL_BYTES } from './inquiryFiles'

/**
 * The contact form's small decisions, pure so each is a unit test: the words the single-step
 * form shows, the message under a wrongly filled field, the file picker's early warning, the
 * message after a submission and the admin link in the email. Imported by the form's client
 * islands and by the page, so nothing here may touch Node.
 *
 * ⚠️ ONE STEP SINCE 2026-10-01 (owner, visual audit VA-02). The two-step form and its progress
 * bar (2026-09-29) were replaced by one column with every field showing; the bar's arithmetic
 * left with it. Every new line of wording below was approved by the owner as W1–W10.
 */

/**
 * "25 MB", as the page and the note under the picker say it (formatBytes would give "25.0 MB").
 * Exported, with `ACCEPTED_KINDS`, for the guides (owner, 2026-10-26, site check): they say what the
 * form takes from these words.
 */
export const LIMIT = `${MAX_TOTAL_BYTES / (1024 * 1024)} MB`

/**
 * The line at the top of the form that says what the red * means (polish D7, the owner's answer
 * Q17, 2026-10-03): only Name, Email and Message must be filled (and Phone since 2026-11-10, owner), and the word "optional" appears
 * nowhere. This reverses the site's earlier rule of marking the optional boxes (W1, "Optional
 * details", 2026-10-01): the owner chose it, seeing three boxes to mark against six.
 */
export const REQUIRED_KEY = 'Fields marked * are needed. Everything else helps us reply faster.'
/**
 * Summary label for the progressive disclosure holding Company, Country, Job title and Subject
 * (native `<details className="inquiry-form__more">`, matching `TemplateDownload.tsx`). Never uses
 * the word "optional" (Q17). When `?garment=...&colour=...` already names the subject, the
 * Subject fieldset is omitted and the summary names job title instead.
 */
export const MORE_DETAILS_SUMMARY = 'Add company, country or subject'
export const MORE_DETAILS_SUMMARY_WITHOUT_SUBJECT = 'Add company, country or job title'
/**
 * The subjects a buyer taps (D7: the owner's answers Q15 and Q43), one at a time, then the one
 * that opens a box for their own words. The chosen answer's words are what the route stores.
 */
export const SUBJECTS = [
  'Request a quote',
  'Develop a new product',
  'Samples',
  'Private label & branding',
  'Repeat or bulk order',
] as const
export const SUBJECT_OTHER_LABEL = 'Something else…'

export type Subject = (typeof SUBJECTS)[number]

/**
 * Order quantity tiers shown as quick-select radio chips below Subject, aligned to the confirmed
 * minimums in `companyFacts.ts` (50-piece first-order test run, 250-piece standard minimum) and
 * `footballKit.ts` (20+ kits).
 */
export const QUANTITY_TIERS = [
  'Test run (50 pcs)',
  `${STANDARD_MINIMUM}-500 pcs`,
  '500-2,000 pcs',
  '2,000+ pcs',
  `Football kits (${FOOTBALL_KIT_MINIMUM}+)`,
] as const

export type QuantityTier = (typeof QUANTITY_TIERS)[number]

/**
 * Product category suggestions for the `<datalist>` input, matching the five families in
 * `WHAT_WE_MAKE` (`companyFacts.ts`).
 */
export const PRODUCT_CATEGORIES = [
  'Teamwear',
  'Activewear',
  'Casual wear',
  'Outerwear',
  'Sports accessories',
] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]

/**
 * Flexible delivery horizon suggestions for the `<datalist>` input (never the removed fixed
 * "21-45 days" window).
 */
export const TARGET_DELIVERIES = ['4-6 weeks', '6-8 weeks', '2-3 months', 'Flexible'] as const

export type TargetDelivery = (typeof TARGET_DELIVERIES)[number]

/*
 * ⚠️ A LINK CAN OPEN THE FORM WITH ITS SUBJECT CHOSEN (owner, 10 Dec 2026: "Request a sample" on
 * the buyer pages and the samples guide). Until then nothing did, though one guide said so.
 *
 * WHY THE ADDRESS'S `#`, NOT A `?subject=`. The server never sees what follows `#`, so `/contact`
 * is drawn and kept exactly once for everyone (`pageCache.mjs`: any query other than tracking tags
 * skips the kept copy, so the page would be drawn again for every visit: 2.20–4.05 s to the first
 * byte in the live measurements it cites, 3 Nov and 9 Dec 2026). And the `#` names a real element, the answer's own radio, so the browser lands on that
 * answer by itself, with or without scripting; the form helper then chooses it
 * (`InquiryFormEnhancer`). The radios carry these ids (`ContactPage.tsx`).
 *
 * ⚠️ ONLY THESE NAMES ARE ACCEPTED. The address is the visitor's to edit, so its words are never
 * put on the page: a `#` that is not exactly one of these chooses nothing.
 */
export const SUBJECT_IDS: Readonly<Record<Subject, string>> = {
  'Request a quote': 'inquiry-subject-quote',
  'Develop a new product': 'inquiry-subject-new-product',
  Samples: 'inquiry-subject-samples',
  'Private label & branding': 'inquiry-subject-private-label',
  'Repeat or bulk order': 'inquiry-subject-repeat-order',
}

/**
 * Allowlisted product-family hash targets (`#inquiry-family-<slug>`), keeping `/contact` free of
 * query parameters so Cloudflare edge caching (`pageCache.mjs`) stays intact. Only these five
 * slugs are accepted; raw URL text is never echoed into the form.
 */
export const FAMILY_INQUIRY_STARTERS = {
  sportswear: 'Inquiry about custom sportswear: ',
  'teamwear-uniforms': 'Inquiry about custom teamwear & uniforms: ',
  'casual-wear': 'Inquiry about custom casual wear: ',
  outerwear: 'Inquiry about custom outerwear: ',
  'sports-accessories': 'Inquiry about custom sports accessories: ',
} as const

export type FamilyInquirySlug = keyof typeof FAMILY_INQUIRY_STARTERS

/**
 * Canonical `PRODUCT_CATEGORIES` value for each allowlisted `#inquiry-family-<slug>` hash.
 * Keeps category pre-fill strictly allowlisted so raw URL text is never echoed into the form.
 */
export const FAMILY_PRODUCT_CATEGORIES: Readonly<Record<FamilyInquirySlug, ProductCategory>> = {
  sportswear: 'Activewear',
  'teamwear-uniforms': 'Teamwear',
  'casual-wear': 'Casual wear',
  outerwear: 'Outerwear',
  'sports-accessories': 'Sports accessories',
}

const FAMILY_INQUIRY_PREFIX = '#inquiry-family-'

/** Default contact form anchor target for sitewide primary contact CTAs. */
export const CONTACT_INQUIRY_HREF = '/contact#inquiry'

/**
 * Buyer landing page paths mapped to their allowlisted inquiry family slug.
 * Kept as a lightweight map here so client islands (e.g. MobileContactBar) do not pull the full
 * `familyPages.ts` prose into client bundles; `inquiryForm.test.ts` pins parity with `FAMILY_PAGES`.
 */
export const BUYER_PAGE_FAMILY_SLUGS: Readonly<Record<string, FamilyInquirySlug>> = {
  '/custom-teamwear-manufacturer': 'teamwear-uniforms',
  '/custom-activewear-manufacturer': 'sportswear',
  '/custom-outerwear-manufacturer': 'outerwear',
  '/private-label-casual-wear-manufacturer': 'casual-wear',
  '/custom-sports-accessories-manufacturer': 'sports-accessories',
  '/custom-soccer-ball-manufacturer': 'sports-accessories',
  '/custom-football-kit-manufacturer': 'teamwear-uniforms',
  '/custom-american-football-uniform-manufacturer': 'teamwear-uniforms',
  '/custom-leggings-and-sports-bra-manufacturer': 'sportswear',
  '/custom-hoodie-and-tracksuit-manufacturer': 'casual-wear',
  '/custom-sublimation-sportswear-manufacturer': 'teamwear-uniforms',
  '/low-moq-sportswear-manufacturer': 'sportswear',
}

function normalizePathname(pathname: string | null | undefined): string {
  if (!pathname) return '/'
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
}

/** Whether the current pathname is the contact page (English or Russian). */
export function isContactPath(pathname: string | null | undefined): boolean {
  const normalized = normalizePathname(pathname)
  return normalized === '/contact' || normalized === '/ru/contact'
}

/**
 * Resolves the primary contact CTA target for the given page pathname.
 * Maps all seven buyer landing pages (English and `/ru/*` twins) to their allowlisted
 * `#inquiry-family-<slug>` hash, and returns `/contact#inquiry` everywhere else.
 * Always returns an unprefixed `/contact#...` path so `IntentLink` (`localHref`) prefixes `/ru`
 * on Russian routes while preserving the fragment.
 */
export function contactInquiryHref(pathname: string | null | undefined): string {
  const normalized = normalizePathname(pathname)
  const basePath = normalized.startsWith('/ru/') ? normalized.slice(3) : normalized
  const slug = Object.hasOwn(BUYER_PAGE_FAMILY_SLUGS, basePath)
    ? BUYER_PAGE_FAMILY_SLUGS[basePath]
    : undefined
  return slug ? familyInquiryHref(slug) : CONTACT_INQUIRY_HREF
}

/** The contact form's address with an allowlisted family hash, e.g. `/contact#inquiry-family-outerwear`. */
export function familyInquiryHref(slug: string): string {
  return Object.hasOwn(FAMILY_INQUIRY_STARTERS, slug)
    ? `/contact#inquiry-family-${slug}`
    : CONTACT_INQUIRY_HREF
}

/** The allowlisted family slug named by `location.hash`, or null for anything else. */
export function familyFromHash(hash: string): FamilyInquirySlug | null {
  if (!hash.startsWith(FAMILY_INQUIRY_PREFIX)) return null
  const slug = hash.slice(FAMILY_INQUIRY_PREFIX.length)
  return Object.hasOwn(FAMILY_INQUIRY_STARTERS, slug) ? (slug as FamilyInquirySlug) : null
}

/**
 * Starter sentence for an untouched message box when arriving from a buyer page's family hash,
 * or null if the hash is not allowlisted or the visitor has already typed a message.
 */
export function familyStarterFromHash(hash: string, currentMessage: string): string | null {
  if (currentMessage.trim().length > 0) return null
  const slug = familyFromHash(hash)
  return slug ? FAMILY_INQUIRY_STARTERS[slug] : null
}

/**
 * Canonical product category for an untouched category box when arriving from an allowlisted
 * `#inquiry-family-<slug>` hash, or null if the hash is not allowlisted or a value is already set.
 */
export function familyProductCategoryFromHash(
  hash: string,
  currentCategory: string,
): ProductCategory | null {
  if (currentCategory.trim().length > 0) return null
  const slug = familyFromHash(hash)
  return slug ? FAMILY_PRODUCT_CATEGORIES[slug] : null
}

/** The contact form's address with one subject chosen, e.g. `/contact#inquiry-subject-samples`. */
export function subjectHref(subject: Subject): string {
  return `/contact#${SUBJECT_IDS[subject]}`
}

/** The subject an address's `#…` names (`location.hash`, with its `#`), or null for anything else. */
export function subjectFromHash(hash: string): Subject | null {
  for (const subject of SUBJECTS) {
    if (hash === `#${SUBJECT_IDS[subject]}`) return subject
  }
  return null
}

/**
 * The id of the radio the form helper should choose on arrival, or null. Never over an answer
 * already chosen: a reload or Back keeps the visitor's own choice, and a quick buyer may have
 * tapped one before the script arrived.
 */
export function linkedSubjectId(hash: string, alreadyChosen: boolean): string | null {
  if (alreadyChosen) return null
  const subject = subjectFromHash(hash)
  if (subject) return SUBJECT_IDS[subject]
  return familyFromHash(hash) ? SUBJECT_IDS['Request a quote'] : null
}
/** W6, the heading of the list of mistakes shown on Send. */
export const SUMMARY_HEADING = 'Check these before sending:'
/** W7, the Send button while the inquiry is on its way. */
export const SENDING_LABEL = 'Sending…'
/** Quiet status line under Send while Turnstile finishes its quick check before submitting. */
export const VERIFYING_STATUS = 'Completing quick check before sending…'

/*
 * THE UPLOAD'S WORDS (U1–U4, approved by the owner 2026-10-14 from screenshots). A buyer on a phone sent
 * two tech packs (over 12 MB) and watched "Sending…" for about 100 seconds with nothing moving
 * (PostHog replay, 2026-10-08). NN/g (Progress Indicators, 2014): past 10 seconds show how much is
 * done, because people who see nothing assume the press did not register and press again or leave.
 */

/**
 * The header the form's own script sends when it posts the form itself to show progress; the
 * routes then answer with the result's address as data (`formResult.ts`, which is server-only, so
 * the name lives here where the page can import it).
 */
export const PROGRESS_HEADER = 'x-form-progress'

/** U1, under Send while the files go: "Sending 5.6 MB of 12.4 MB (45%)". */
export function uploadProgressLabel(loaded: number, total: number): string {
  return `Sending ${formatBytes(loaded)} of ${formatBytes(total)} (${uploadPercent(loaded, total)}%)`
}
/** Whole percent done, 0–100, never more (a browser can report a few bytes past the total). */
export function uploadPercent(loaded: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.max(0, Math.floor((loaded / total) * 100)))
}
/**
 * The quarter a screen reader is told about (0, 25, 50, 75, 100): the line is a live region, and
 * a browser reports progress many times a second, which would be read out without pause.
 */
export function announcedQuarter(percent: number): number {
  return Math.floor(percent / 25) * 25
}
/** The longest a send waits with nothing moving, uploading or answering, before the page says so. */
export const SEND_SILENCE_MS = 30_000

/** U2, once every byte has arrived and the server is storing them. */
export const UPLOAD_FINISHING = 'Files received. Finishing…'
/** U3, the connection dropped before the upload finished: the server cannot have stored it. */
export const UPLOAD_DROPPED =
  'The connection stopped before everything arrived, so nothing was sent. Check your connection and press Send again.'
/**
 * U4, the upload finished but no answer came back: it may well be stored, so do not invite a
 * second copy.
 */
export const UPLOAD_UNCONFIRMED =
  'Everything reached us, but no confirmation came back. Email us to check before sending again.'
/**
 * W8, the heading of the confirmation that replaces the form: "Got it." with a tick that draws
 * itself, as the owner tried it in the report's D7 v2 (3 Oct; it was "Inquiry received.").
 */
export const RECEIVED_HEADING = 'Got it.'
/** W9, the link under the confirmation that shows an empty form again. */
export const SEND_ANOTHER = 'Send another inquiry'
/** W10's opening words; the email address and WhatsApp number follow it. */
export const NEED_US_SOONER = 'Need us sooner?'

/** The parts of `ValidityState` the form's messages depend on. */
export type FieldValidity = Pick<
  ValidityState,
  'valid' | 'valueMissing' | 'typeMismatch' | 'patternMismatch' | 'customError'
>

/** W2, W3 and W5: a required field left empty. */
const MISSING: Record<string, string> = {
  name: 'Enter your name.',
  email: 'Enter your email address.',
  message: 'Tell us what you are making. One sentence is enough.',
  // Required since 2026-11-10 (owner).
  phone: 'Enter a phone number we can call or WhatsApp.',
}

/**
 * The sentence shown under a field and in the list at the top of the form, or null when the
 * field is fine. Written as instructions, in the field's own words (GOV.UK error message
 * guidance, updated Jan 2024).
 *
 * ⚠️ THE FILE FIELD SPEAKS FOR ITSELF. The picker already explains a refused pick in its own
 * words (`pickedFileProblem`) and puts the same text in the field's custom validity, so that text
 * is passed through here unchanged rather than replaced by a second, vaguer sentence.
 */
export function fieldError(
  name: string,
  validity: FieldValidity,
  customMessage = '',
): string | null {
  if (validity.valid) return null
  if (name === 'files') return customMessage || null
  if (validity.valueMissing) return MISSING[name] ?? null
  if ((name === 'name' || name === 'message') && (validity.patternMismatch || validity.customError))
    return MISSING[name] ?? null
  // W4.
  if (
    name === 'email' &&
    (validity.typeMismatch || validity.patternMismatch || validity.customError)
  )
    return 'Enter an email address like name@company.com.'
  if (name === 'phone' && (validity.patternMismatch || validity.customError))
    return 'Enter a phone number with 7 to 15 digits, like +44 7700 900123.'
  return null
}

/**
 * What the file picker says before a pick is sent, or null when the server would accept its
 * count and size. The server checks again (`checkFiles`): this only saves a buyer a wasted
 * upload and a retyped message.
 */
export function pickProblem(files: readonly { size: number }[]): string | null {
  if (files.length > MAX_FILES)
    return `You chose ${files.length} files. Up to ${MAX_FILES} can be attached. Email the rest, or paste a WeTransfer or Drive link in your message.`
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > MAX_TOTAL_BYTES)
    return `These files come to ${formatBytes(total)}. Up to ${LIMIT} in total can be attached. For larger files, paste a WeTransfer or Drive link in your message.`
  return null
}

/**
 * The kinds the contact form takes, in words. ⚠️ THE OFFICE KINDS CARRY THEIR EXTENSION BECAUSE
 * THE OLD FORMATS ARE REFUSED: the accept list (`inquiryFileTypes.ts`) holds .docx, .xlsx and
 * .pptx and not .doc, .xls or .ppt, yet this line used to say "Word, Excel, PowerPoint", so a
 * buyer with an old .doc was told it was a kind we take and then refused (site check-up,
 * 2026-10-22; owner chose to keep refusing and fix the wording).
 */
export const ACCEPTED_KINDS =
  'photos (JPG, PNG, WebP, HEIC), PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), Keynote, Illustrator and Photoshop files'

/** Short format and usage note under the required phone box, linked via `aria-describedby`. */
export const PHONE_FIELD_NOTE =
  'Include country code (e.g. +44 7700 900123). Used only for your quote and WhatsApp follow-up.'

/** Persistent guidance under the message textarea (never a disappearing placeholder). */
export const MESSAGE_FIELD_NOTE =
  'Include garment type, rough quantity, and target timing if you have them.'

/** The visual label above the contact form's file box. */
export const FILE_FIELD_LABEL = 'Files'

/** The line under the file box, from the same words. */
export const FILE_BOX_NOTE =
  'Photos, PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), Keynote, Illustrator or Photoshop. Larger? Paste a WeTransfer or Drive link in your message.'

/**
 * Polite `role="status"` announcement spoken when a visitor removes an attached file from the
 * contact form (WCAG 2.2 SC 4.1.3, Technique ARIA22).
 */
export function fileRemovedStatus(name: string, remaining: number): string {
  const count = Math.max(0, Math.floor(remaining))
  if (count === 0) return `Removed ${name}. No files attached.`
  if (count === 1) return `Removed ${name}. 1 file remaining.`
  return `Removed ${name}. ${count} files remaining.`
}

/**
 * The picker's full check: the count and size above, then every file's first bytes through the
 * SERVER's own `checkFiles`, so the browser refuses exactly what the route would.
 *
 * ⚠️ WHY IN THE BROWSER TOO (final review, 2026-09-29). The route refuses the whole inquiry on a
 * bad file, after up to 25 MB has uploaded, and the page it returns to cannot refill what was
 * typed (the values never travel in the URL). A phone photo saved as ".jpg" or a PDF without its
 * ending cost the buyer their message. Checked here, the send is blocked before it goes and the
 * message is still on the screen. The server still decides.
 */
export async function pickedFileProblem(files: readonly File[]): Promise<string | null> {
  const counted = pickProblem(files)
  if (counted) return counted
  const check = await checkFiles(files)
  if (check.ok) return null
  if (check.reason === 'empty') return `“${check.name}” is empty. Please choose it again.`
  if (check.reason === 'type')
    return `“${check.name}” is not a kind we accept, or its contents do not match its name. We accept ${ACCEPTED_KINDS}.`
  return pickProblem(files)
}

export type Notice = { kind: 'ok' | 'bad'; text: string }

const NOT_SENT = 'Your message has not been sent.'

/**
 * ⚠️ EVERY MESSAGE IS CHOSEN FROM THIS TABLE BY CODE; NO QUERY VALUE IS EVER SHOWN. The codes
 * come back in the URL (`contact/submit/route.ts` explains why never the typed values), and a
 * URL can be written by anyone, so an unknown code gets the generic line rather than itself.
 */
const WRONG_KIND = `${NOT_SENT} One of the files is not a kind we accept, or could not be read. We accept ${ACCEPTED_KINDS}.`

const FILE_REASONS: Record<string, string> = {
  'too-many': `${NOT_SENT} Up to ${MAX_FILES} files can be attached. Please send it again with fewer, or email the rest.`,
  'too-big': `${NOT_SENT} The files came to more than ${LIMIT} in total. Please send it again with smaller files, or paste a WeTransfer or Drive link in your message.`,
  empty: `${NOT_SENT} One of the files was empty. Please choose it again and send.`,
  type: WRONG_KIND,
}

const INVALID_FIELDS: Readonly<Record<string, string>> = {
  name: 'name',
  email: 'email address',
  phone: 'phone number',
  message: 'message',
}

/**
 * Return unique allowlisted keys from a comma-separated `fields` query parameter.
 * Never echoes raw query text; unknown and duplicate keys are ignored.
 */
export function allowlistedFieldKeys<K extends string>(
  raw: string | readonly string[] | undefined,
  allowed: Readonly<Record<K, string>>,
): K[] {
  if (!raw) return []
  const chunks = Array.isArray(raw) ? raw : [raw]
  const seen = new Set<string>()
  const out: K[] = []
  for (const chunk of chunks) {
    for (const part of chunk.split(',')) {
      const key = part.trim()
      if (!Object.hasOwn(allowed, key) || seen.has(key)) continue
      seen.add(key)
      out.push(key as K)
    }
  }
  return out
}

/**
 * Map a comma-separated `fields` query parameter to static labels from an allowlist.
 * Never echoes raw query text; unknown and duplicate keys are ignored.
 */
export function allowlistedFieldLabels(
  raw: string | readonly string[] | undefined,
  labels: Readonly<Record<string, string>>,
): string[] {
  return allowlistedFieldKeys(raw, labels).map((key) => labels[key]!)
}

function joinList(items: readonly string[], conjunction: string): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`
}

export function inquiryNotice(query: {
  sent?: string
  error?: string
  reason?: string
  fields?: string | readonly string[]
}): Notice | null {
  if (query.sent) {
    return { kind: 'ok', text: 'Thank you. Your inquiry is with us. We reply within 24 hours.' }
  }
  if (!query.error) return null
  if (query.error === 'files') {
    return { kind: 'bad', text: FILE_REASONS[query.reason ?? ''] ?? WRONG_KIND }
  }
  if (query.error === 'too-many') {
    return {
      kind: 'bad',
      text: 'That is several inquiries in a short time. Please wait a few minutes, or email us directly.',
    }
  }
  if (query.error === 'storage') {
    return {
      kind: 'bad',
      text: 'We could not save your message. Please email us directly so it is not lost.',
    }
  }
  if (query.error === 'invalid') {
    const labels = allowlistedFieldLabels(query.fields, INVALID_FIELDS)
    if (labels.length > 0) {
      return {
        kind: 'bad',
        text: `${NOT_SENT} Please check your ${joinList(labels, 'and')} and send again.`,
      }
    }
  }
  return {
    kind: 'bad',
    text: 'Something in the form was not filled in. Please check and send again.',
  }
}

/**
 * Copy for the inline multi-garment quote picker inside the contact form.
 * Zero use of the word "optional" (D7, Q17) and American spelling throughout.
 */
export const GARMENT_PICKER_COPY = {
  heading: (count: number, max: number) => `Garments in this inquiry (${count} of ${max})`,
  noscriptSummary: 'Select garments for your quote',
  searchLabel: 'Search published garments',
  searchPlaceholder: 'Search and add a garment (up to 10)…',
  searchPlaceholderMore: 'Search and add another garment (up to 10)…',
  addButton: '+ Add',
  emptyList: 'No garments selected yet. Search above to build a kit, or write your brief below.',
  noMatches: 'No published garments match your search.',
  limitReached: 'Up to 10 garments can be listed in one inquiry.',
  colourLabel: (code: string) => `Color for ${code}`,
  quantityLabel: (code: string) => `Quantity for ${code}`,
  quantityPlaceholder: 'Qty',
  removeLabel: (code: string) => `Remove ${code}`,
  addedStatus: (garment: string) => `${garment} added.`,
  removedStatus: (code: string) => `${code} removed.`,
} as const

/**
 * The inquiry's own screen in the admin. Files are opened there (they download, behind the
 * sign-in) and are never attached to the email, so this link is how the owner reaches them.
 * The admin lives on cms.wear-run.help only: the public site answers `/admin` with the 404.
 */
export function inquiryAdminUrl(id: string | number): string {
  return `https://cms.wear-run.help/admin/collections/inquiries/${encodeURIComponent(String(id))}`
}
