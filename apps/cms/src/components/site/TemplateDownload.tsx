'use client'

import {
  DEFAULT_SITE_SETTINGS,
  normalizeWhatsAppNumber,
  TEMPLATE_DOWNLOADED_EVENT,
  type TrackerWindow,
  trackerEvent,
} from '@run-apparel/shared'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { HONEYPOT_FIELD, MAX_LENGTHS } from '../../lib/inquiry'
import { PROGRESS_HEADER } from '../../lib/inquiryForm'
import {
  TEMPLATE_CATALOG,
  type TemplateId,
  templateDownloadAction,
} from '../../lib/templateCatalog'
import {
  TEMPLATE_FORM_ID,
  TEMPLATE_FORM_WORDS,
  TEMPLATE_PROBLEM_ID,
  type TemplateNotice,
  templateFieldError,
  UPDATES_VALUE,
} from '../../lib/templateDownload'
import { TEMPLATE_FORM_WORDS_RU } from '../../lib/templateDownload.ru'
import { TEMPLATE_NAMES_RU } from '../../lib/templateRequest.ru'
import { localHref } from '../../lib/i18n/localHref'
import { useLocale } from '../../lib/i18n/uiClient'
import { ruPath } from '../../lib/locale'
import { ExternalContactLink } from './ExternalContactLink'
import { FieldError } from './FieldError'

/**
 * The free tech-pack template's download form (C1, owner approved 6 Nov 2026), in the guide's "The
 * free template" section. Since 10 Dec 2026 the same form, word for word, offers the size chart and
 * grading template, the costing sheet and the factory checklist on their guides (`template` says
 * which; `templateCatalog.ts`), and each posts to its own guide's `download` route.
 *
 * ⚠️ A REQUEST, NOT A DOWNLOAD (owner, 11 Dec 2026: "Treat it as a request that comes to me and I
 * decide"). The answer to a good post is the thanks, never the file: the owner approves each request in
 * the admin, and only then is the template emailed (`lib/templateRequest.ts`).
 *
 * ⚠️ IT WORKS WITH SCRIPTING OFF, as the contact form does (`contact/page.tsx` says why): a plain
 * `<form method="post">`, `required` and `type="email"` checked by the browser, and a good post is
 * sent back to the guide with `?sent=1`, whose notice thanks them. With scripting on, this component
 * checks the boxes in the contact form's words, posts the same form, and shows the same thanks in place.
 *
 * ⚠️ FOUR BOXES ARE NEEDED AND MARKED *, AND "OPTIONAL" IS WRITTEN NOWHERE (the owner's rule for the
 * contact form, Q17). The updates box starts unticked and sends `yes` only when ticked: the route
 * records a yes from that value alone (owner: "record each yes").
 *
 * On the Russian guide (2026-11-15) the same form in Russian (`templateDownload.ru.ts`): the page's
 * language from its address (`useLocale`), a hidden `lang=ru` so the route sends a refusal back to
 * the Russian page in Russian, and the privacy link to the Russian notice. The workbook is English.
 *
 * ⚠️ THE LINE BESIDE THE BUTTON IS THE NOTICE THE LAW ASKS FOR WHERE THE DETAILS ARE TAKEN (GDPR
 * Art 13; the owner's approved words, 6 Nov 2026), with its link to the privacy page's section.
 */
const FIELDS = [
  {
    name: 'name',
    id: 'template-name',
    label: 'name',
    type: 'text',
    auto: 'name',
    max: MAX_LENGTHS.name,
    needed: true,
  },
  {
    name: 'email',
    id: 'template-email',
    label: 'email',
    type: 'email',
    auto: 'email',
    max: MAX_LENGTHS.email,
    needed: true,
  },
  {
    name: 'company',
    id: 'template-company',
    label: 'company',
    type: 'text',
    auto: 'organization',
    max: MAX_LENGTHS.company,
    needed: true,
  },
  {
    name: 'country',
    id: 'template-country',
    label: 'country',
    type: 'text',
    auto: 'country-name',
    max: MAX_LENGTHS.country,
    needed: true,
  },
  {
    name: 'jobTitle',
    id: 'template-job',
    label: 'jobTitle',
    type: 'text',
    auto: 'organization-title',
    max: MAX_LENGTHS.jobTitle,
    needed: false,
  },
  {
    name: 'whatsapp',
    id: 'template-whatsapp',
    label: 'whatsapp',
    type: 'tel',
    auto: 'tel',
    max: MAX_LENGTHS.phone,
    needed: false,
  },
] as const

/** Required inputs stay visible in two-up rows (Q16); optional inputs live in the disclosure below. */
const REQUIRED_PAIRS = [FIELDS.slice(0, 2), FIELDS.slice(2, 4)]
const OPTIONAL_FIELDS = FIELDS.slice(4)

function Tick() {
  return (
    <svg className="inquiry-form__tick" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  )
}

export function TemplateDownload({
  notice,
  template,
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  notice: TemplateNotice | null
  /** Which template this form gives (the guide's `download` block). */
  template: TemplateId
  /** Live WhatsApp number from CMS site settings (falls back to default only if omitted). */
  whatsappNumber?: string
}) {
  const locale = useLocale()
  const WORDS = locale === 'ru' ? TEMPLATE_FORM_WORDS_RU : TEMPLATE_FORM_WORDS
  const templateName =
    locale === 'ru' ? TEMPLATE_NAMES_RU[template] : TEMPLATE_CATALOG[template].name
  const form = useRef<HTMLFormElement>(null)
  const problem = useRef<HTMLDivElement>(null)
  const confirmation = useRef<HTMLDivElement>(null)
  const focusErrorId = useRef<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState<{ email: string } | null>(null)
  const [failed, setFailed] = useState(false)

  // The script checks the boxes itself, in the contact form's words, so the browser's own bubbles
  // stay away; without the script they are the check.
  useEffect(() => {
    if (form.current) form.current.noValidate = true
  }, [])

  // A refused or received post lands on its notice: focus it, and take the code out of the address
  // after `load` (the contact form's arrival, `InquiryOutcome.tsx`, for the same reasons).
  useEffect(() => {
    if (!notice) return
    problem.current?.focus()
    const tidy = () =>
      window.history.replaceState(null, '', `${window.location.pathname}#${TEMPLATE_FORM_ID}`)
    if (document.readyState === 'complete') tidy()
    else window.addEventListener('load', tidy, { once: true })
    return () => window.removeEventListener('load', tidy)
  }, [notice])

  // Move keyboard focus and viewport to the confirmation panel after a JavaScript submit so a
  // buyer never sees a silent reset with the status off-screen.
  useEffect(() => {
    if (!submitted) return
    confirmation.current?.scrollIntoView({ block: 'center' })
    confirmation.current?.focus({ preventScroll: true })
  }, [submitted])

  useEffect(() => {
    const targetId = focusErrorId.current
    if (targetId && Object.keys(errors).length > 0) {
      document.getElementById(targetId)?.focus()
    }
    focusErrorId.current = null
  }, [errors])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const element = event.currentTarget
    const found: Record<string, string> = {}
    for (const field of FIELDS) {
      const input = element.elements.namedItem(field.name)
      if (!(input instanceof HTMLInputElement)) continue
      const message = templateFieldError(field.name, input.validity, locale)
      if (message) found[field.name] = message
    }
    setErrors(found)
    const first = FIELDS.find((field) => found[field.name])
    if (first) {
      // Focus after `errors` commits so `aria-invalid="true"` and `#template-*-error` are already
      // in the DOM when assistive technology announces the focused input (ARIA21 / G83).
      focusErrorId.current = first.id
      return
    }
    const formData = new FormData(element)
    const submittedEmail = String(formData.get('email') ?? '').trim()
    setBusy(true)
    setFailed(false)
    try {
      const res = await fetch(element.action, {
        method: 'POST',
        body: formData,
        headers: { [PROGRESS_HEADER]: '1' },
      })
      if (!res.ok) throw new Error(`answered ${res.status}`)
      const { to } = (await res.json()) as { to: string }
      if (!new URL(to, window.location.href).searchParams.has('sent')) {
        // A refusal: go where a plain post would have gone, so the page shows the same notice.
        window.location.assign(to)
        return
      }
      setSubmitted({ email: submittedEmail })
      element.reset()
      // A lead (owner, 10 Dec 2026): Google and PostHog hear it, only if the visitor accepted, with
      // this form's template, so the four templates are counted apart. Since 11 Dec 2026 the event
      // means a request was sent (its name stays, so the counts before and after read as one series).
      trackerEvent(window as unknown as TrackerWindow, TEMPLATE_DOWNLOADED_EVENT, {
        template,
        stage: 'requested',
      })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  function renderField(field: (typeof FIELDS)[number]) {
    const errorId = `${field.id}-error`
    const input = (
      <input
        className="inquiry-form__input"
        id={field.id}
        type={field.type}
        name={field.name}
        required={field.needed}
        maxLength={field.max}
        autoComplete={field.auto}
        {...(field.type === 'email' ? { spellCheck: false, autoCapitalize: 'off' } : {})}
        {...(field.needed
          ? {
              'aria-describedby': errorId,
              'aria-invalid': errors[field.name] ? true : undefined,
            }
          : {})}
        onInput={() => errors[field.name] && setErrors(({ [field.name]: _gone, ...rest }) => rest)}
      />
    )
    return (
      <div className="inquiry-form__field" key={field.name}>
        <label className="inquiry-form__label" htmlFor={field.id}>
          {WORDS.labels[field.label]}
          {field.needed ? (
            <>
              {' '}
              <span className="inquiry-form__req" aria-hidden="true">
                *
              </span>
            </>
          ) : null}
        </label>
        {field.needed ? (
          <>
            <div className="inquiry-form__control">
              {input}
              <Tick />
            </div>
            <FieldError id={errorId} message={errors[field.name]} politeness="assertive" />
          </>
        ) : (
          input
        )}
      </div>
    )
  }

  return (
    <div className="template-download">
      {notice ? (
        <div
          ref={problem}
          id={TEMPLATE_PROBLEM_ID}
          className={`form-notice form-notice--${notice.kind}`}
          role={notice.kind === 'bad' ? 'alert' : 'status'}
          tabIndex={-1}
        >
          {notice.text}
        </div>
      ) : null}

      <form
        ref={form}
        className="inquiry-form template-form"
        id={TEMPLATE_FORM_ID}
        method="post"
        action={templateDownloadAction(template)}
        onSubmit={onSubmit}
      >
        <p className="inquiry-form__key">
          {WORDS.key[0]} <span className="inquiry-form__req">{WORDS.key[1]}</span> {WORDS.key[2]}
        </p>

        {REQUIRED_PAIRS.map((pair) => (
          <div className="inquiry-form__pair" key={pair.map((field) => field.name).join('-')}>
            {pair.map(renderField)}
          </div>
        ))}

        <details className="template-form__more">
          <summary className="template-form__more-summary">
            <span>{WORDS.moreDetails}</span>
            <svg
              className="template-form__more-chevron"
              viewBox="0 0 20 20"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M5 7.5l5 5 5-5" />
            </svg>
          </summary>
          <div className="inquiry-form__pair template-form__more-fields">
            {OPTIONAL_FIELDS.map(renderField)}
          </div>
        </details>

        <div className="template-form__updates">
          <input id="template-updates" type="checkbox" name="updates" value={UPDATES_VALUE} />
          <label htmlFor="template-updates">{WORDS.updates}</label>
        </div>

        <div className="site-actions">
          {/* One of the site's agreed primary labels (CT-08, `e2e/copy.spec.ts`). */}
          <button className="btn btn--primary" type="submit" disabled={busy} aria-busy={busy}>
            {WORDS.button}
          </button>
          <ExternalContactLink
            className="btn btn--ghost"
            href={`https://wa.me/${normalizeWhatsAppNumber(whatsappNumber)}`}
            place="template"
            locale={locale}
          >
            {WORDS.whatsapp}
          </ExternalContactLink>
        </div>

        <p className="template-form__notice">
          {WORDS.notice}{' '}
          <a href={localHref('/privacy#template-downloads', locale === 'ru' ? ruPath('/') : '/')}>
            {WORDS.privacyLink}
          </a>
        </p>

        <div className="inquiry-form__trap" aria-hidden="true">
          <label htmlFor="template-website">Website</label>
          <input
            id="template-website"
            type="text"
            name={HONEYPOT_FIELD}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>
        {/* The route sends a Russian visitor's refusal back to the Russian page (download/route.ts). */}
        {locale === 'ru' ? <input type="hidden" name="lang" value="ru" /> : null}
      </form>

      {/* A live region from the start, so the change is spoken (it is empty until there is news). */}
      <div className="template-download__status" role="status">
        {submitted ? (
          <div
            ref={confirmation}
            className="form-notice form-notice--ok template-download__confirmation"
            tabIndex={-1}
          >
            <p className="template-download__confirmation-text">{WORDS.sent}</p>
            <dl className="template-download__confirmation-meta">
              <div className="template-download__confirmation-row">
                <dt>{WORDS.sentTemplate}</dt>
                <dd>{templateName}</dd>
              </div>
              <div className="template-download__confirmation-row">
                <dt>{WORDS.sentEmail}</dt>
                <dd>{submitted.email}</dd>
              </div>
            </dl>
          </div>
        ) : failed ? (
          <p className="form-notice form-notice--bad">{WORDS.failed}</p>
        ) : null}
      </div>
    </div>
  )
}
