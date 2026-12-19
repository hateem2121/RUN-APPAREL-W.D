/**
 * The contact page itself (moved here from app/(frontend)/contact/page.tsx on 2026-11-15, word for
 * word, so the Russian page at /ru/contact draws the same form; every comment below is the page's own).
 */
import {
  askedGarment,
  buildContextualWhatsAppUrl,
  formatPhoneForDisplay,
  logosFor,
  markBox,
} from '@run-apparel/shared'
import { resolveAskedGarment, resolveAskedGarments } from '../../lib/askAboutGarment'
import { CERTIFICATION_LINES, CERTIFICATION_PROMISE, telHref } from '../../lib/companyFacts'
import { CERTIFICATION_LINES_RU, CERTIFICATION_PROMISE_RU } from '../../lib/companyFacts.ru'
import { getClientQuotes, getProductCards, getSiteSettings } from '../../lib/content'
import { CONTACT_HERO_PHOTO, contactHeroSrc, HERO_PHOTO } from '../../lib/factoryPhotos'
import { COUNTRIES } from '../../lib/dialCodes'
import {
  EMAIL_INPUT_PATTERN,
  HONEYPOT_FIELD,
  MAX_LENGTHS,
  NON_BLANK_INPUT_PATTERN,
  PHONE_INPUT_PATTERN,
  SUBJECT_OTHER,
} from '../../lib/inquiry'
import {
  inquiryNotice,
  MESSAGE_FIELD_NOTE,
  MORE_DETAILS_SUMMARY,
  MORE_DETAILS_SUMMARY_WITHOUT_SUBJECT,
  PHONE_FIELD_NOTE,
  PRODUCT_CATEGORIES,
  QUANTITY_TIERS,
  REQUIRED_KEY,
  SUBJECT_IDS,
  SUBJECT_OTHER_LABEL,
  SUBJECTS,
  TARGET_DELIVERIES,
} from '../../lib/inquiryForm'
import { breadcrumbJsonLd, contactPageJsonLd, formatAddress } from '../../lib/structuredData'
import { INQUIRY_PROOF_SCOPE, verifySubmissionProof } from '../../lib/submissionProof'
import { CertMarkPopover } from './CertMarkPopover'
import { ClientQuotes } from './ClientQuotes'
import { ContactGlobe } from './ContactGlobe'
import { ExternalContactLink } from './ExternalContactLink'
import { FieldError } from './FieldError'
import { FilePicker } from './FilePicker'
import { GarmentQuotePicker } from './GarmentQuotePicker'
import { InquiryAttributionFields } from './InquiryAttributionFields'
import { InquiryFormEnhancer } from './InquiryFormEnhancer'
import { InquiryProblem, InquiryReceived } from './InquiryOutcome'
import { JsonLd } from './JsonLd'
import { TurnstileOnInteract } from './TurnstileOnInteract'
import { CONTACT_STEPS, CONTACT_STEPS_HEADING } from '../../lib/contactSteps'
import { CONTACT_STEPS_HEADING_RU, CONTACT_STEPS_RU } from '../../lib/contactSteps.ru'
import { russianCountryName } from '../../lib/dialCode'
import { CONTACT_HERO_PHOTO_ALT_RU } from '../../lib/factoryPhotos.ru'
import { t } from '../../lib/i18n/ui'
import {
  inquiryNoticeRu,
  MESSAGE_FIELD_NOTE_RU,
  MORE_DETAILS_SUMMARY_RU,
  MORE_DETAILS_SUMMARY_WITHOUT_SUBJECT_RU,
  PHONE_FIELD_NOTE_RU,
  PRODUCT_CATEGORY_LABELS_RU,
  QUANTITY_TIER_LABELS_RU,
  REQUIRED_KEY_RU,
  SUBJECT_LABELS_RU,
  SUBJECT_OTHER_LABEL_RU,
  TARGET_DELIVERY_LABELS_RU,
} from '../../lib/inquiryForm.ru'
import type { Locale } from '../../lib/locale'

/**
 * Registered address, rendered from `lib/structuredData.ts`.
 *
 * It lives there rather than here because the JSON-LD block on this page needs the same
 * address broken into parts, and two copies drift — a visible address that contradicts
 * the structured one is read by Google as a spam signal, not as a typo.
 *
 * Still a constant rather than a CMS field: `site-settings` has no address today, and
 * adding one is a D1 migration this page does not need. When that field exists, read it
 * in `structuredData.ts` and both sides follow.
 */
const ADDRESS = formatAddress()

/** Compact certification mark area for the contact proof block (matches the footer's 36px square). */
const MARK_AREA_CONTACT = 36 * 36

/**
 * The tick inside a needed box once it is rightly filled (polish MO5, "the form feels alive"),
 * shown by CSS on `:user-valid`, so it waits until the buyer has been in the box and needs no
 * script. Decoration only: a screen reader already hears that nothing is wrong.
 */
function Tick() {
  return (
    <svg className="inquiry-form__tick" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  )
}

/**
 * ⚠️ THE FORM'S ONE RULE: THE INQUIRY IS STORED BEFORE ANY MAIL IS ATTEMPTED.
 *
 * This page carried "NO FORM, ON PURPOSE" until 2026-09-07, and the reasoning was sound —
 * a form that silently drops a buyer's message is worse than a mailto link that works.
 * The owner asked for one (D3, FA-I-06), so that reasoning became the DESIGN rather than
 * the objection: `contact/submit/route.ts` writes to the `inquiries` collection first and
 * only then calls Resend, and records the outcome on the row. A mail failure costs a
 * notification and is visible in the admin; it can never cost the inquiry.
 *
 * ⚠️ IT WORKS WITH SCRIPTING OFF, AND EVERY PIECE OF IT IS CHOSEN FOR THAT. A plain
 * `<form method="post">` to a plain route handler — no client component, nothing to
 * hydrate, no Server Action whose server-rendering behaviour would need proving (this
 * stack was bitten by exactly that this week: the blank 404, vercel/next.js#62228).
 * `required`, `type="email"` and `maxlength` are enforced by the BROWSER without
 * JavaScript, so ordinary mistakes are caught before a request is made and the visitor
 * never loses what they typed.
 *
 * ⚠️ THE EMAIL AND WHATSAPP LINKS STAY. The form is an addition, not a replacement: a
 * buyer who wants their own record of what they sent still has one, and both channels are
 * already monitored.
 *
 * ⚠️ AND `?sent=1` / `?error=` CARRY NO TYPED VALUES — never a name, an employer or a
 * message. A URL is written into browser history, proxy logs and outbound `Referer`
 * headers. Preserving the values across the redirect would need a cookie, and this site's
 * privacy notice gets to say it stores NOTHING on the visitor's device (measured,
 * FA-O-74), which is why it needs no consent banner.
 */
export async function ContactPageView({
  searchParams,
  locale = 'en',
}: {
  /** Russian section (2026-11-15): /ru/contact draws this page in Russian; what the form sends stays English. */
  locale?: Locale
  searchParams: Promise<{
    sent?: string
    proof?: string | string[]
    error?: string
    reason?: string
    fields?: string | string[]
    garment?: string | string[]
    colour?: string | string[]
    garments?: string | string[]
  }>
}) {
  const params = await searchParams
  const [settings, cards, quotes] = await Promise.all([
    getSiteSettings(),
    getProductCards(),
    getClientQuotes(),
  ])
  const ru = locale === 'ru'
  const certificationLines = ru ? CERTIFICATION_LINES_RU : CERTIFICATION_LINES
  const certificationPromise = ru ? CERTIFICATION_PROMISE_RU : CERTIFICATION_PROMISE
  const notice = ru ? inquiryNoticeRu(params) : inquiryNotice(params)
  const verifiedSubmission =
    notice?.kind === 'ok' ? await verifySubmissionProof(params.proof, INQUIRY_PROOF_SCOPE) : false
  const steps = ru ? CONTACT_STEPS_RU : CONTACT_STEPS
  const requiredKey = ru ? REQUIRED_KEY_RU : REQUIRED_KEY
  /*
   * "Ask about this garment" (polish S10) and multi-garment quote links (`?garments=slug:colour,...`):
   * looked up strictly among published garments (`lib/askAboutGarment.ts` says why raw URL text is
   * never echoed). Legacy single-garment links keep the `.inquiry-form__about` handoff banner AND
   * pre-populate row 1 of the kit selector.
   */
  const asking = askedGarment(params) ? resolveAskedGarment(params, cards, locale) : null
  // #888: the WhatsApp link opens with the asked-about garment named, or a general hello.
  const whatsapp = buildContextualWhatsAppUrl(
    settings.whatsappNumber,
    locale,
    asking
      ? {
          kind: 'garment',
          garment: {
            productName: asking.productName,
            productCode: asking.productCode,
            colourName: asking.colourName,
          },
        }
      : { kind: 'general' },
  )
  const initialKit = resolveAskedGarments(params, cards, locale)
  const pickerCatalog = cards
    .filter((card) => card.colours.length > 0)
    .map((card) => ({
      slug: card.slug,
      productName: card.productName,
      productCode: card.productCode,
      colours: card.colours.map((colour) => ({
        slug: colour.slug,
        name: colour.name,
        swatch: colour.swatch,
      })),
    }))
  // The Subject question is hidden for a garment link or a preselected kit (#870), so the
  // summary #849 shows must use its no-subject wording in both cases.
  const moreDetailsSummary =
    asking || initialKit
      ? ru
        ? MORE_DETAILS_SUMMARY_WITHOUT_SUBJECT_RU
        : MORE_DETAILS_SUMMARY_WITHOUT_SUBJECT
      : ru
        ? MORE_DETAILS_SUMMARY_RU
        : MORE_DETAILS_SUMMARY
  const [tall640, tall1080] = CONTACT_HERO_PHOTO.widths.heroTall
  const [wide1280] = CONTACT_HERO_PHOTO.widths.heroWide
  // Every wide width, 1,440 and 1,600 among them since 18 Dec 2026 (theme F): a laptop 1,281-1,600
  // px wide at 1x took the 1,920 file, 78 KB where 51 KB covers 1,440 px.
  const wide = (format: 'webp' | 'avif') =>
    CONTACT_HERO_PHOTO.widths.heroWide
      .map((w) => `${contactHeroSrc('heroWide', w, format)} ${w}w`)
      .join(', ')

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd({ title: ru ? 'Контакты' : 'Contact', path: '/contact' }, locale)}
      />
      <JsonLd data={contactPageJsonLd(settings, locale)} />
      {/*
       * ⚠️ THE SHOWROOM BEHIND THE HERO, AS THE HOME PAGE HAS THE STITCHING FLOOR (owner,
       * 2026-09-29). `.site-hero--photo` sets the hero in the dark scheme under an ink wash, so the
       * text needs no per-photo contrast work (`HomeHero.tsx` explains). The photo is this page's
       * largest paint: eager, high priority, and inside <picture> — React 19 adds a preload for a
       * bare eager `<img>` on its own, and `e2e/perfBudgets.spec.ts` allows one hint per page.
       */}
      <section className="site-hero site-hero--photo">
        <picture className="site-hero__photo">
          <source
            type="image/avif"
            media="(max-width: 700px)"
            srcSet={`${contactHeroSrc('heroTall', tall640, 'avif')} ${tall640}w, ${contactHeroSrc('heroTall', tall1080, 'avif')} ${tall1080}w`}
            sizes="100vw"
            width={tall640}
            height={Math.round(tall640 / HERO_PHOTO.aspect.heroTall)}
          />
          <source
            media="(max-width: 700px)"
            srcSet={`${contactHeroSrc('heroTall', tall640)} ${tall640}w, ${contactHeroSrc('heroTall', tall1080)} ${tall1080}w`}
            sizes="100vw"
            width={tall640}
            height={Math.round(tall640 / HERO_PHOTO.aspect.heroTall)}
          />
          <source
            type="image/avif"
            srcSet={wide('avif')}
            sizes="100vw"
            width={wide1280}
            height={Math.round(wide1280 / HERO_PHOTO.aspect.heroWide)}
          />
          <img
            className="site-hero__img"
            src={contactHeroSrc('heroWide', wide1280)}
            srcSet={wide('webp')}
            sizes="100vw"
            width={wide1280}
            height={Math.round(wide1280 / HERO_PHOTO.aspect.heroWide)}
            alt={ru ? CONTACT_HERO_PHOTO_ALT_RU : CONTACT_HERO_PHOTO.alt}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        </picture>
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <p className="label">{t(locale, '[ Contact ]')}</p>
          {ru ? (
            <h1 className="display display--hero">Обсудим производство.</h1>
          ) : (
            <h1 className="display display--hero">Let&rsquo;s talk production.</h1>
          )}
          {/*
           * ⚠️ THE WORDING IS MEASURED, NOT JUST WRITTEN (2026-09-26). "Reach us directly — email
           * or WhatsApp, whichever suits you. We reply within 24 hours." failed CI's font-swap
           * test (e2e/fontSwap.spec.ts, CLS 0.022 at 390px): Chromium on Linux draws every glyph
           * at a whole pixel, which widened its second line to 353px in Archivo and 349px in the
           * stand-in face, against a 350px column, so the swap added a line. Every other engine,
           * on Linux and macOS, measured both fonts within 2px and under 350. This wording breaks
           * the same in both fonts in Chromium, Firefox and WebKit at nine widths, 320–1680px.
           * Re-run that test in CI's image after any change to this sentence.
           */}
          <p className="site-lede">
            {t(
              locale,
              'Reach us directly by email or on WhatsApp, whichever suits you. We reply within 24 hours.',
            )}
          </p>
          {/*
           * The two ways the sentence names, as buttons right under it (owner, 2026-10-26, site
           * check H-08: the address was below the fold on a computer and 2,200px down on a phone,
           * after the form). The garment pages' names for the same two actions; ghost buttons,
           * because a screen has one primary action and "Send inquiry" is this page's (CT-08).
           */}
          <div className="site-actions">
            <a
              className="btn btn--ghost"
              href={`mailto:${settings.email}`}
              data-contact-place="hero"
            >
              {t(locale, 'Email us')}
            </a>
            <ExternalContactLink
              className="btn btn--ghost"
              href={whatsapp}
              place="hero"
              locale={locale}
            >
              {t(locale, 'WhatsApp us')}
              <span aria-hidden="true"> ↗</span>
            </ExternalContactLink>
          </div>
        </div>
      </section>

      {/*
       * ⚠️ THE FORM COMES FIRST, DIRECTLY UNDER THE HERO (owner, 2026-09-29), and `id="inquiry"` is
       * where every "Start a conversation" link on the site lands (`/contact#inquiry`).
       *
       * ⚠️ ONE STEP SINCE 2026-10-01 (owner, visual audit VA-02), every field showing; the two-step
       * form and its progress bar (2026-09-29) are gone. Since polish D7 (2026-10-05) the fields
       * follow the owner's own layout, in pairs (see the form below). On wide screens the heading and the direct contacts
       * stand in a column beside the form, so a buyer who would rather email sees how at once (the
       * Balmoral and Clothing Network contact pages in the audit's benchmarks); on a phone they
       * follow the form. They replace the separate contact block that sat further down (VA-41).
       */}
      <section className="site-section" id="inquiry">
        <div className="site-container inquiry-layout">
          <div className="inquiry-layout__intro">
            <p className="subhead">{t(locale, 'What helps us reply faster')}</p>
            {/* "A&nbsp;sketch": Firefox balanced this as "…you have. a / sketch is enough", the "a"
                alone at a line's end (polish F17, 2026-10-03). */}
            <h2 className="display display--section">
              {ru ? (
                <>
                  Пришлите то, что есть. <span className="serif-accent">достаточно эскиза.</span>
                </>
              ) : (
                <>
                  Send what you have.{' '}
                  <span className="serif-accent">a&nbsp;sketch is&nbsp;enough.</span>
                </>
              )}
            </h2>
            <p className="site-lede">
              {t(
                locale,
                'Styles and quantities, your target fabric or a reference garment, any artwork, and the date you need it by. None of it is required to start the conversation.',
              )}
            </p>
            {/*
             * Direct contact bar for phones landing on `#inquiry`: the hero's WhatsApp and email
             * buttons scroll above the fold on `#inquiry`, so keeping both actions directly above
             * the form lets mobile buyers tap WhatsApp or start typing without scrolling past the
             * 3-step guide. Hidden from 1000px where `.inquiry-layout__details` already sits beside
             * the form; ghost buttons so "Send inquiry" stays the page's sole primary action (CT-08).
             */}
            <div className="inquiry-layout__quick">
              <ExternalContactLink
                className="btn btn--ghost"
                href={whatsapp}
                place="form"
                locale={locale}
              >
                {t(locale, 'WhatsApp us')}
                <span aria-hidden="true"> ↗</span>
              </ExternalContactLink>
              <a
                className="btn btn--ghost"
                href={`mailto:${settings.email}`}
                data-contact-place="form"
              >
                {t(locale, 'Email us')}
              </a>
            </div>
          </div>

          <div className="inquiry-layout__main">
            {/*
             * After Send the confirmation takes the form's place and the form is hidden (VA-27);
             * a refused Send shows its reason above the form. Both take focus on arrival, so a
             * screen reader reads them, and both clear their code from the address (VA-01).
             */}
            {notice?.kind === 'ok' ? (
              <InquiryReceived
                thanks={notice.text}
                email={settings.email}
                whatsappHref={whatsapp}
                whatsappLabel={formatPhoneForDisplay(settings.whatsappNumber)}
                verifiedSubmission={verifiedSubmission}
              />
            ) : notice ? (
              <InquiryProblem>{notice.text}</InquiryProblem>
            ) : null}

            {/*
             * ⚠️ `multipart/form-data` SINCE 2026-09-29, for the files. The route reads it with
             * `request.formData()` either way, so a plain-text post from an old cached page still
             * works.
             *
             * ⚠️ EACH MESSAGE SITS OUTSIDE ITS LABEL, linked by `aria-describedby`. Inside the label
             * it would become part of the field's NAME ("Your name Enter your name."), which a
             * screen reader repeats on every visit to the field (GOV.UK error message pattern).
             */}
            <form
              className="inquiry-form"
              id="inquiry-form"
              method="post"
              action="/contact/submit"
              encType="multipart/form-data"
              hidden={notice?.kind === 'ok'}
            >
              <InquiryFormEnhancer />
              {/* Russian section (2026-11-15): the server answers a Russian form on /ru/contact. */}
              {ru ? <input type="hidden" name="lang" value="ru" /> : null}
              <InquiryAttributionFields locale={locale} />
              {/* Turnstile, loaded only once the visitor starts filling this in (11 Nov 2026). */}
              <TurnstileOnInteract />

              {/*
               * The garment a garment page asked about (polish S10), with the way back to it; the
               * message below opens with the same sentence, and the hidden subject names it in the
               * notification email. Its name and code are the garment's own words (`translate`).
               */}
              {asking ? (
                <p className="inquiry-form__about">
                  <span className="inquiry-form__label">{t(locale, 'Asking about')}</span>{' '}
                  <a href={asking.href}>
                    <span translate="no">
                      {asking.productName} ({asking.productCode})
                    </span>
                    ,{' '}
                    {ru ? (
                      <>
                        расцветка <span translate="no">{asking.colourName}</span>
                      </>
                    ) : (
                      <span translate="no">{asking.colourName}</span>
                    )}
                  </a>
                  <input type="hidden" name="subject" value={asking.subject} />
                </p>
              ) : initialKit ? (
                <input type="hidden" name="subject" value={initialKit.subject} />
              ) : null}

              <p className="inquiry-form__key">
                {requiredKey.split('*')[0]}
                <span className="inquiry-form__req">*</span>
                {requiredKey.split('*')[1]}
              </p>

              {/*
               * Required fields come first in DOM order: Name + Email in the first pair (side by
               * side from 28rem container width, stacked on phones), followed by Code + Phone and
               * Message. Extra context (Company, Country, Job title, Subject) lives below Message
               * in a collapsed native `<details className="inquiry-form__more">` disclosure so
               * mobile buyers reach every required box and Send inquiry without scrolling past
               * optional controls.
               *
               * ⚠️ ONLY NAME, EMAIL, PHONE AND MESSAGE MUST BE FILLED, and each carries a red *
               * that the sentence above explains; "optional" is written nowhere (Q17). The * is
               * hidden from a screen reader, which hears "required" from the field itself.
               */}
              {/*
               * ⚠️ EACH FIELD IS NAMED ONCE (visual audit, 17 Dec 2026: VoiceOver read every label on
               * its own and again on its field, one extra swipe a field). The visible <label> stays,
               * so a tap on it still focuses the field (AC-12), but is hidden from screen readers; the
               * field takes its name from the label's words through `aria-labelledby`, which reads a
               * hidden element. The * is left out of the name: the field itself says "required".
               * e2e/contactLabels.spec.ts reads the accessibility tree.
               */}
              <div className="inquiry-form__pair">
                <div className="inquiry-form__field">
                  <label className="inquiry-form__label" htmlFor="inquiry-name" aria-hidden="true">
                    <span id="inquiry-name-name">{t(locale, 'Name')}</span>{' '}
                    <span className="inquiry-form__req" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="inquiry-form__control">
                    <input
                      className="inquiry-form__input"
                      id="inquiry-name"
                      aria-labelledby="inquiry-name-name"
                      type="text"
                      name="name"
                      required
                      pattern={NON_BLANK_INPUT_PATTERN}
                      maxLength={MAX_LENGTHS.name}
                      autoComplete="name"
                      data-check
                    />
                    <Tick />
                  </div>
                  <FieldError id="inquiry-name-error" message={null} politeness="assertive" />
                </div>
                <div className="inquiry-form__field">
                  <label className="inquiry-form__label" htmlFor="inquiry-email" aria-hidden="true">
                    <span id="inquiry-email-name">{ru ? 'Электронная почта' : 'Email'}</span>{' '}
                    <span className="inquiry-form__req" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="inquiry-form__control">
                    <input
                      className="inquiry-form__input"
                      id="inquiry-email"
                      aria-labelledby="inquiry-email-name"
                      type="text"
                      inputMode="email"
                      name="email"
                      required
                      pattern={EMAIL_INPUT_PATTERN}
                      maxLength={MAX_LENGTHS.email}
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      data-check
                    />
                    <Tick />
                  </div>
                  <FieldError id="inquiry-email-error" message={null} politeness="assertive" />
                </div>
              </div>

              {/*
               * ONE PHONE BOX (D7): the code and the number side by side inside one frame, the code
               * filled from the country and still the buyer's to change (owner, 2026-09-29). Two
               * fields to the route, which joins them (`joinPhone`, lib/inquiry.ts).
               */}
              <div className="inquiry-form__field">
                {/*
                 * "Code" over the code, "Phone" over the number (owner, 2026-10-26, site check
                 * I-09: the code box looked empty and nameless). Its spoken name stays "Country
                 * code", which holds the word a sighted reader sees (WCAG 2.5.3).
                 */}
                <div className="inquiry-form__phone-labels">
                  <label
                    className="inquiry-form__label"
                    htmlFor="inquiry-phone-code"
                    aria-hidden="true"
                  >
                    <span id="inquiry-phone-code-name">
                      {ru ? (
                        <>
                          Код<span className="visually-hidden"> страны</span>
                        </>
                      ) : (
                        <>
                          <span className="visually-hidden">Country </span>Code
                        </>
                      )}
                    </span>
                  </label>
                  {/* Required since 2026-11-10 (owner): the team calls and WhatsApps buyers. */}
                  <label className="inquiry-form__label" htmlFor="inquiry-phone" aria-hidden="true">
                    <span id="inquiry-phone-name">{t(locale, 'Phone')}</span>{' '}
                    <span className="inquiry-form__req" aria-hidden="true">
                      *
                    </span>
                  </label>
                </div>
                <div className="inquiry-form__phone">
                  <input
                    className="inquiry-form__code"
                    id="inquiry-phone-code"
                    aria-labelledby="inquiry-phone-code-name"
                    type="tel"
                    name="phoneCode"
                    inputMode="tel"
                    autoComplete="tel-country-code"
                    maxLength={5}
                  />
                  <input
                    className="inquiry-form__number"
                    id="inquiry-phone"
                    aria-labelledby="inquiry-phone-name"
                    aria-describedby="inquiry-phone-note"
                    type="tel"
                    name="phone"
                    required
                    pattern={PHONE_INPUT_PATTERN}
                    autoComplete="tel-national"
                    maxLength={MAX_LENGTHS.phone}
                    data-check
                  />
                </div>
                <p className="inquiry-form__note" id="inquiry-phone-note">
                  {ru ? PHONE_FIELD_NOTE_RU : PHONE_FIELD_NOTE}
                </p>
                <FieldError id="inquiry-phone-error" message={null} politeness="assertive" />
              </div>

              <div className="inquiry-form__field">
                <label className="inquiry-form__label" htmlFor="inquiry-message" aria-hidden="true">
                  <span id="inquiry-message-name">{t(locale, 'Message')}</span>{' '}
                  <span className="inquiry-form__req" aria-hidden="true">
                    *
                  </span>
                </label>
                <div className="inquiry-form__control">
                  <textarea
                    className="inquiry-form__input inquiry-form__textarea"
                    id="inquiry-message"
                    aria-labelledby="inquiry-message-name"
                    aria-describedby="inquiry-message-note"
                    name="message"
                    required
                    rows={6}
                    maxLength={MAX_LENGTHS.message}
                    // The asked garment or kit intro sentence, then an empty line for the buyer.
                    defaultValue={asking?.message ?? initialKit?.message}
                    data-check
                    /*
                      ⚠️ NO PLACEHOLDER. The first version repeated the paragraph directly
                      above it word for word — the same sentence twice on one phone screen,
                      which a screenshot showed and no test would have. A placeholder is a poor
                      place for guidance anyway: it disappears the moment someone starts
                      typing, exactly when they might want to re-read it.
                    */
                  />
                  <Tick />
                </div>
                <p className="inquiry-form__note" id="inquiry-message-note">
                  {ru ? MESSAGE_FIELD_NOTE_RU : MESSAGE_FIELD_NOTE}
                </p>
                <FieldError id="inquiry-message-error" message={null} politeness="assertive" />
              </div>

              {/*
               * The optional garment kit (#870) comes after the required fields (#849's
               * required-first order) and stays visible, outside the collapsed details below.
               */}
              <GarmentQuotePicker
                catalog={pickerCatalog}
                initialItems={initialKit?.items ?? []}
                locale={locale}
              />

              {/*
               * Progressive disclosure for extra context (reusing TemplateDownload's native
               * `<details>` pattern): starts collapsed without JavaScript, expands on tap or
               * Enter/Space, and auto-opens on allowlisted `#inquiry-subject-*` links.
               */}
              <details className="inquiry-form__more">
                <summary className="inquiry-form__more-summary">
                  <span>{moreDetailsSummary}</span>
                  <svg
                    className="inquiry-form__more-chevron"
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M5 7.5l5 5 5-5" />
                  </svg>
                </summary>
                <div className="inquiry-form__more-fields">
                  <div className="inquiry-form__pair">
                    <div className="inquiry-form__field">
                      <label
                        className="inquiry-form__label"
                        htmlFor="inquiry-company"
                        aria-hidden="true"
                      >
                        <span id="inquiry-company-name">{t(locale, 'Company')}</span>
                      </label>
                      <input
                        className="inquiry-form__input"
                        id="inquiry-company"
                        aria-labelledby="inquiry-company-name"
                        type="text"
                        name="company"
                        maxLength={MAX_LENGTHS.company}
                        autoComplete="organization"
                      />
                    </div>
                    {/*
                     * ⚠️ A BOX THAT SUGGESTS AS THE BUYER TYPES, WHERE A LIST WAS (D7, X6): the browser's
                     * grey list was one of the two plain grey controls left on the site. Without scripting
                     * it is a text box with the same suggestions; with it, a whole country name fills the
                     * phone's code (InquiryFormEnhancer, `countryByName`).
                     */}
                    <div className="inquiry-form__field">
                      <label
                        className="inquiry-form__label"
                        htmlFor="inquiry-country"
                        aria-hidden="true"
                      >
                        <span id="inquiry-country-name">{t(locale, 'Country')}</span>
                      </label>
                      <input
                        className="inquiry-form__input"
                        id="inquiry-country"
                        aria-labelledby="inquiry-country-name"
                        type="text"
                        name="country"
                        list="inquiry-countries"
                        maxLength={MAX_LENGTHS.country}
                        autoComplete="country-name"
                      />
                      <datalist id="inquiry-countries">
                        {COUNTRIES.map((country) => (
                          <option
                            key={country.code}
                            value={ru ? russianCountryName(country) : country.name}
                          />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="inquiry-form__field">
                    <label className="inquiry-form__label" htmlFor="inquiry-job" aria-hidden="true">
                      <span id="inquiry-job-name">{t(locale, 'Job title')}</span>
                    </label>
                    <input
                      className="inquiry-form__input"
                      id="inquiry-job"
                      aria-labelledby="inquiry-job-name"
                      type="text"
                      name="jobTitle"
                      maxLength={MAX_LENGTHS.jobTitle}
                      autoComplete="organization-title"
                    />
                  </div>

                  {/*
                   * SUBJECT: SIX ANSWERS TO TAP (Q15, Q43), one at a time, and the last opens a box for
                   * the buyer's own words (CSS alone, so it works without scripting; GOV.UK Radios, June
                   * 2026: a revealed question kept to one simple box). Radios cannot be un-chosen, which
                   * GOV.UK answers with an escape option; "Something else…" is that, and the subject
                   * is not required. A garment page's "Ask about this garment" already names the subject,
                   * so the answers are not offered then.
                   *
                   * Each answer's id is the `#` a link uses to open the form on it (`SUBJECT_IDS`, owner,
                   * 10 Dec 2026: "Request a sample"): the browser lands on the answer, and the form
                   * helper opens the disclosure and chooses it.
                   */}
                  {asking || initialKit ? null : (
                    <fieldset className="inquiry-form__subject">
                      <legend className="inquiry-form__label">{t(locale, 'Subject')}</legend>
                      <div className="inquiry-form__answers">
                        {SUBJECTS.map((subject) => (
                          <label className="filter-chip inquiry-form__answer" key={subject}>
                            <input
                              type="radio"
                              name="subject"
                              value={subject}
                              id={SUBJECT_IDS[subject]}
                            />
                            <span>{ru ? SUBJECT_LABELS_RU[subject] : subject}</span>
                          </label>
                        ))}
                        <label className="filter-chip inquiry-form__answer">
                          <input type="radio" name="subject" value={SUBJECT_OTHER} />
                          <span>{ru ? SUBJECT_OTHER_LABEL_RU : SUBJECT_OTHER_LABEL}</span>
                        </label>
                      </div>
                      <div className="inquiry-form__own">
                        <label
                          className="inquiry-form__label"
                          htmlFor="inquiry-subject-own"
                          aria-hidden="true"
                        >
                          <span id="inquiry-subject-own-name">{t(locale, 'Your subject')}</span>
                        </label>
                        <input
                          className="inquiry-form__input"
                          id="inquiry-subject-own"
                          aria-labelledby="inquiry-subject-own-name"
                          type="text"
                          name="subjectOther"
                          maxLength={MAX_LENGTHS.subject}
                        />
                      </div>
                    </fieldset>
                  )}

                  <fieldset className="inquiry-form__subject">
                    <legend className="inquiry-form__label">{t(locale, 'Order quantity')}</legend>
                    <div className="inquiry-form__answers">
                      {QUANTITY_TIERS.map((tier) => (
                        <label className="filter-chip inquiry-form__answer" key={tier}>
                          <input type="radio" name="quantityTier" value={tier} />
                          <span>{ru ? QUANTITY_TIER_LABELS_RU[tier] : tier}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="inquiry-form__pair">
                    <div className="inquiry-form__field">
                      <label
                        className="inquiry-form__label"
                        htmlFor="inquiry-product-category"
                        aria-hidden="true"
                      >
                        <span id="inquiry-product-category-name">
                          {t(locale, 'Product category')}
                        </span>
                      </label>
                      <input
                        className="inquiry-form__input"
                        id="inquiry-product-category"
                        aria-labelledby="inquiry-product-category-name"
                        type="text"
                        name="productCategory"
                        list="inquiry-product-categories"
                        maxLength={MAX_LENGTHS.productCategory}
                      />
                      <datalist id="inquiry-product-categories">
                        {PRODUCT_CATEGORIES.map((category) => (
                          <option
                            key={category}
                            value={ru ? PRODUCT_CATEGORY_LABELS_RU[category] : category}
                          />
                        ))}
                      </datalist>
                    </div>
                    <div className="inquiry-form__field">
                      <label
                        className="inquiry-form__label"
                        htmlFor="inquiry-target-delivery"
                        aria-hidden="true"
                      >
                        <span id="inquiry-target-delivery-name">
                          {t(locale, 'Target delivery')}
                        </span>
                      </label>
                      <input
                        className="inquiry-form__input"
                        id="inquiry-target-delivery"
                        aria-labelledby="inquiry-target-delivery-name"
                        type="text"
                        name="targetDelivery"
                        list="inquiry-target-deliveries"
                        maxLength={MAX_LENGTHS.targetDelivery}
                      />
                      <datalist id="inquiry-target-deliveries">
                        {TARGET_DELIVERIES.map((delivery) => (
                          <option
                            key={delivery}
                            value={ru ? TARGET_DELIVERY_LABELS_RU[delivery] : delivery}
                          />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>
              </details>

              <FilePicker />

              <div className="site-actions">
                {/* One of the site's agreed primary labels (CT-08, `e2e/copy.spec.ts`). */}
                <button className="btn btn--primary" type="submit">
                  {t(locale, 'Send inquiry')}
                </button>
                <a
                  className="btn btn--ghost"
                  href={`mailto:${settings.email}`}
                  data-contact-place="form"
                >
                  {t(locale, 'Or email us instead')}
                </a>
                <ExternalContactLink
                  className="btn btn--ghost"
                  href={whatsapp}
                  place="form"
                  locale={locale}
                >
                  {t(locale, 'WhatsApp us')}
                  <span aria-hidden="true"> ↗</span>
                </ExternalContactLink>
              </div>

              {/*
              ⚠️ THE HONEYPOT. Hidden from sight and from assistive technology, and a bot
              that fills every field it can find gives itself away. `aria-hidden` plus
              `tabIndex={-1}` keep it out of the accessibility tree and the tab order, so
              a screen-reader user is never offered a field they must leave blank.
              `autoComplete="off"` stops a browser helpfully filling it in and locking a
              real person out — which is the failure mode that makes honeypots infamous.
              It is not a CAPTCHA and the rate limiter is the real backstop.
            */}
              <div className="inquiry-form__trap" aria-hidden="true">
                <label htmlFor={HONEYPOT_FIELD}>Website</label>
                <input
                  id={HONEYPOT_FIELD}
                  type="text"
                  name={HONEYPOT_FIELD}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>
            </form>
          </div>

          {/*
           * WHAT HAPPENS NEXT (owner, 2026-11-11): who reads it, how the answer comes, and the
           * first real step, in the site's own facts (`lib/contactSteps.ts` says why). Kept as its
           * own grid child (`.inquiry-layout__steps`) so phones see the form first and the 3-step
           * guide directly below it, while screens from 1000px keep it in the left column beside
           * the form. Each step rises in once as it enters the view on the site's existing reveal,
           * which is off for reduced motion and leaves every word in place without scripting.
           */}
          <section
            className="inquiry-steps inquiry-layout__steps"
            aria-labelledby="inquiry-steps-heading"
          >
            <h3 className="label inquiry-steps__heading" id="inquiry-steps-heading">
              {ru ? CONTACT_STEPS_HEADING_RU : CONTACT_STEPS_HEADING}
            </h3>
            <ol className="inquiry-steps__list">
              {steps.map((step) => (
                <li className="inquiry-steps__item" key={step.number} data-site-reveal>
                  <span className="inquiry-steps__number" aria-hidden="true">
                    {step.number}
                  </span>
                  <span className="inquiry-steps__text">
                    <b className="inquiry-steps__title">{step.title}</b> {step.body}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <div className="inquiry-layout__details contact-grid" data-contact-place="details">
            <div className="contact-block">
              <p className="field-label">{t(locale, '[ Partnerships ]')}</p>
              <a className="contact-block__value" href={`mailto:${settings.email}`}>
                {settings.email}
              </a>
              <p className="contact-block__note">
                {t(locale, 'New programs, quotes and samples.')}
              </p>
            </div>
            {/* ONE number for calls and WhatsApp (owner, 2026-10-26: "only have a single
                number"). A second call line had its own [ Call ] box from
                2026-10-08; it is gone from the site and the structured data, and
                singlePhoneNumber.test.ts fails if any other real number comes back. */}
            <div className="contact-block contact-block--stack">
              <p className="field-label">{t(locale, '[ Call or WhatsApp ]')}</p>
              <ExternalContactLink
                className="contact-block__value"
                href={whatsapp}
                place="details"
                locale={locale}
              >
                {formatPhoneForDisplay(settings.whatsappNumber)}
                <span aria-hidden="true"> ↗</span>
              </ExternalContactLink>
              <a className="contact-block__value" href={telHref(settings.whatsappNumber)}>
                {t(locale, 'Call this number')}
              </a>
              <p className="contact-block__note">{t(locale, 'Fastest for a quick question.')}</p>
            </div>
            {/* No address here: "Where we are" below shows it once, with its directions link
                (owner, 2026-10-26, the site check's one-place rule). */}
          </div>

          {/*
           * Inline trust proof beside the form on desktop (>= 1000px) and below direct contact
           * details in the single-column mobile order: compliance marks on the same dark slab
           * surface as FactsBento (the standard SVGs use light ink) plus anonymous ClientQuotes.
           */}
          <aside
            className="inquiry-layout__proof inquiry-trust"
            aria-label={ru ? 'Сертификация и отзывы клиентов' : 'Compliance and client proof'}
          >
            <div className="inquiry-trust__certs">
              <p className="field-label">{ru ? 'Сертификация' : 'Certification'}</p>
              <ul className="cert-list inquiry-trust__cert-list">
                {certificationLines.map((line) => {
                  const markItems = logosFor(line).map((logo) => {
                    const box = markBox(logo, MARK_AREA_CONTACT)
                    return {
                      slug: logo.slug,
                      src: logo.src,
                      width: box.width,
                      height: box.height,
                      alt: logo.alt,
                    }
                  })
                  return (
                    <li className="cert" key={line}>
                      {markItems.length > 0 ? (
                        <CertMarkPopover
                          marks={markItems}
                          line={line}
                          promise={certificationPromise}
                          locale={locale}
                        />
                      ) : null}
                      <span className="inquiry-trust__cert-line">{line}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
            <ClientQuotes quotes={quotes} locale={locale} compact />
          </aside>
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <p className="subhead">{t(locale, 'Where we are')}</p>
          <h2 className="display display--section">
            {ru ? (
              <>
                Из Сиалкота — <span className="serif-accent">туда, где вы.</span>
              </>
            ) : (
              <>
                From Sialkot, <span className="serif-accent">to wherever you&nbsp;are.</span>
              </>
            )}
          </h2>
          <ContactGlobe
            coordinates={settings.footer.worksCoordinates}
            address={ADDRESS}
            name={settings.companyName}
          />
        </div>
      </section>
    </>
  )
}
