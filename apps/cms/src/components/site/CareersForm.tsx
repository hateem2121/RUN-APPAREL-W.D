import { HONEYPOT_FIELD, MAX_LENGTHS, ROLE_OPTIONS, ROLE_OTHER } from '../../lib/application'
import { careersNotice, PHONE_HELP, PRIVACY_LINE, SEND_APPLICATION } from '../../lib/careersForm'
import {
  CAREERS_LABELS_RU,
  careersMessageRu,
  PHONE_HELP_RU,
  PRIVACY_LINE_RU,
  PRIVACY_LINK_RU,
  ROLE_LABELS_RU,
  SEND_APPLICATION_RU,
} from '../../lib/careersForm.ru'
import { REQUIRED_KEY } from '../../lib/inquiryForm'
import { REQUIRED_KEY_RU } from '../../lib/inquiryForm.ru'
import type { Locale } from '../../lib/locale'
import { ApplicationProblem, ApplicationReceived } from './ApplicationOutcome'
import { CvPicker } from './CvPicker'
import { FieldError } from './FieldError'
import { InquiryFormEnhancer } from './InquiryFormEnhancer'

/** The tick in a needed box once rightly filled (contact/page.tsx, polish MO5). Decoration. */
function Tick() {
  return (
    <svg className="inquiry-form__tick" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  )
}

/**
 * The careers application form (owner, F23 and the approved words of 2026-10-07), on /careers
 * under "How to apply". It is the contact form's markup and behaviour — a plain
 * `<form method="post">` that works without scripting, enhanced by `InquiryFormEnhancer`
 * (`form="careers"` for its words) — with the careers fields: name, phone and what you do are
 * needed; email, years, a note and ONE CV are not. It posts to `careers/submit/route.ts`, which
 * stores the application first and only then emails HR.
 *
 * ⚠️ PHONE, NOT EMAIL, IS THE WAY BACK: many floor applicants do not use email (F23), so the
 * phone is required and its help line says so; email is optional. The `pattern` lets the browser
 * refuse a phone with letters before sending; the route checks again (7–15 digits).
 */
export function CareersForm({
  query,
  locale = 'en',
}: {
  query: { sent?: string; error?: string; reason?: string }
  /** Russian section (2026-11-15): the form's words in Russian; what it sends stays English. */
  locale?: Locale
}) {
  const ru = locale === 'ru'
  const english = careersNotice(query)
  const notice = english && ru ? { ...english, text: careersMessageRu(english.text) } : english
  const requiredKey = ru ? REQUIRED_KEY_RU : REQUIRED_KEY
  const L = ru ? CAREERS_LABELS_RU : null
  return (
    <>
      {notice?.kind === 'ok' ? (
        <ApplicationReceived thanks={notice.text} />
      ) : notice ? (
        <ApplicationProblem>{notice.text}</ApplicationProblem>
      ) : null}

      <form
        className="inquiry-form"
        id="application-form"
        method="post"
        action="/careers/submit"
        encType="multipart/form-data"
        hidden={notice?.kind === 'ok'}
      >
        <InquiryFormEnhancer form="careers" />
        {/* Russian section (2026-11-15): the server answers a Russian form on /ru/careers. */}
        {ru ? <input type="hidden" name="lang" value="ru" /> : null}

        <p className="inquiry-form__key">
          {requiredKey.split('*')[0]}
          <span className="inquiry-form__req">*</span>
          {requiredKey.split('*')[1]}
        </p>

        <div className="inquiry-form__pair">
          <div className="inquiry-form__field">
            <label className="inquiry-form__label" htmlFor="application-name">
              {L ? L.name : 'Name'}{' '}
              <span className="inquiry-form__req" aria-hidden="true">
                *
              </span>
            </label>
            <div className="inquiry-form__control">
              <input
                className="inquiry-form__input"
                id="application-name"
                type="text"
                name="name"
                required
                maxLength={MAX_LENGTHS.name}
                autoComplete="name"
                data-check
              />
              <Tick />
            </div>
            <FieldError id="application-name-error" message={null} politeness="assertive" />
          </div>

          <div className="inquiry-form__field">
            {/*
             * "Code" over the code, "Phone" over the number (ContactPage.tsx pattern, site check
             * I-09): a visible label for `#application-phone-code` (WCAG 2.2 SC 3.3.2), while
             * keeping "Country Code" / "Код страны" as its accessible name (WCAG 2.5.3).
             */}
            <div className="inquiry-form__phone-labels">
              <label className="inquiry-form__label" htmlFor="application-phone-code">
                {L ? (
                  <>
                    {L.countryCode}
                    <span className="visually-hidden"> {L.countryCodeOf}</span>
                  </>
                ) : (
                  <>
                    <span className="visually-hidden">Country </span>Code
                  </>
                )}
              </label>
              <label className="inquiry-form__label" htmlFor="application-phone">
                {L ? L.phone : 'Phone'}{' '}
                <span className="inquiry-form__req" aria-hidden="true">
                  *
                </span>
              </label>
            </div>
            <div className="inquiry-form__phone">
              <input
                className="inquiry-form__code"
                id="application-phone-code"
                type="text"
                name="phoneCode"
                inputMode="tel"
                autoComplete="tel-country-code"
                maxLength={5}
                defaultValue="+92"
              />
              <input
                className="inquiry-form__number"
                id="application-phone"
                type="tel"
                name="phone"
                required
                // Escaped for the `v` mode browsers now read `pattern` in, where ( ) - inside a
                // class are syntax: unescaped, the whole pattern is ignored without a word.
                pattern="[0-9+\(\)\- ]{7,}"
                autoComplete="tel-national"
                maxLength={40}
                aria-describedby="application-phone-note application-phone-error"
                data-check
              />
            </div>
            <p className="inquiry-form__note" id="application-phone-note">
              {ru ? PHONE_HELP_RU : PHONE_HELP}
            </p>
            <FieldError id="application-phone-error" message={null} politeness="assertive" />
          </div>
        </div>

        <div className="inquiry-form__field">
          <label className="inquiry-form__label" htmlFor="application-email">
            {L ? L.email : 'Email'}
          </label>
          <input
            className="inquiry-form__input"
            id="application-email"
            type="email"
            name="email"
            maxLength={MAX_LENGTHS.email}
            autoComplete="email"
            spellCheck={false}
            data-check
          />
          <FieldError id="application-email-error" message={null} politeness="assertive" />
        </div>

        {/*
         * WHAT YOU DO: the owner's roles as answers to tap, the last opening a box for the
         * applicant's own words — the contact form's Subject pattern, revealed by CSS alone
         * (`.inquiry-form__subject:has(input[value="other"]:checked)`), so it works without
         * scripting. Needed: `required` on a radio makes the group needed.
         */}
        <fieldset className="inquiry-form__subject">
          <legend className="inquiry-form__label">
            {L ? L.whatYouDo : 'What you do'}{' '}
            <span className="inquiry-form__req" aria-hidden="true">
              *
            </span>
          </legend>
          <div className="inquiry-form__answers">
            {/*
             * ⚠️ ONE `data-check` FOR THE GROUP, on the first answer, with the group's id: every
             * radio of a group shares one validity, and the form's list of mistakes counts each
             * checked field once — on all eight it said "Choose what you do." eight times.
             */}
            {ROLE_OPTIONS.map((option, index) => (
              <label className="filter-chip inquiry-form__answer" key={option.value}>
                <input
                  type="radio"
                  name="role"
                  value={option.value}
                  required
                  {...(index === 0
                    ? {
                        id: 'application-role',
                        'data-check': true,
                        'aria-describedby': 'application-role-error',
                      }
                    : {})}
                />
                <span>{ru ? (ROLE_LABELS_RU[option.value] ?? option.label) : option.label}</span>
              </label>
            ))}
          </div>
          <div className="inquiry-form__own">
            <label className="inquiry-form__label" htmlFor="application-role-own">
              {L ? L.whatDoYouDo : 'What do you do?'}{' '}
              <span className="inquiry-form__req" aria-hidden="true">
                *
              </span>
            </label>
            <input
              className="inquiry-form__input"
              id="application-role-own"
              type="text"
              name="roleOther"
              maxLength={MAX_LENGTHS.roleOther}
              // Needed only while "Something else" is chosen: the enhancer switches `required`
              // with the choice (a required box out of sight would block every other role).
              data-check
              data-needed-when={`role=${ROLE_OTHER}`}
            />
            <FieldError id="application-role-own-error" message={null} politeness="assertive" />
          </div>
          <FieldError id="application-role-error" message={null} politeness="assertive" />
        </fieldset>

        <div className="inquiry-form__field">
          <label className="inquiry-form__label" htmlFor="application-years">
            {L ? L.years : 'Years of experience'}
          </label>
          <input
            className="inquiry-form__input"
            id="application-years"
            type="number"
            name="years"
            min={0}
            max={60}
            step={1}
            inputMode="numeric"
            data-check
          />
          <FieldError id="application-years-error" message={null} politeness="assertive" />
        </div>

        <div className="inquiry-form__field">
          <label className="inquiry-form__label" htmlFor="application-note">
            {L ? L.note : 'Anything else we should know'}
          </label>
          <textarea
            className="inquiry-form__input inquiry-form__textarea"
            id="application-note"
            name="note"
            rows={4}
            maxLength={MAX_LENGTHS.note}
          />
        </div>

        <CvPicker />

        <div className="site-actions">
          {/* An agreed primary label (CT-08, `e2e/copy.spec.ts`; owner, F23, 2026-10-07). */}
          <button className="btn btn--primary" type="submit">
            {ru ? SEND_APPLICATION_RU : SEND_APPLICATION}
          </button>
        </div>
        <p className="inquiry-form__note">
          {ru ? (
            <>
              {PRIVACY_LINE_RU.replace(`${PRIVACY_LINK_RU}.`, '')}
              <a href="/ru/privacy#job-applications">{PRIVACY_LINK_RU}</a>.
            </>
          ) : (
            <>
              {PRIVACY_LINE.replace(' See our privacy notice.', ' See our ')}
              <a href="/privacy#job-applications">privacy notice</a>.
            </>
          )}
        </p>

        {/* The contact form's honeypot, word for word (contact/page.tsx says why each attribute). */}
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
    </>
  )
}
