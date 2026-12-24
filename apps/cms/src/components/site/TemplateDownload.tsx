'use client'

import {
  buildContextualWhatsAppUrl,
  DEFAULT_SITE_SETTINGS,
  TEMPLATE_DOWNLOADED_EVENT,
  type TrackerWindow,
  trackerEvent,
} from '@run-apparel/shared'
import {
  type FocusEvent,
  type FormEvent,
  type MouseEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import { russianCountryName } from '../../lib/dialCode'
import { COUNTRIES } from '../../lib/dialCodes'
import {
  EMAIL_INPUT_PATTERN,
  HONEYPOT_FIELD,
  LOOKS_LIKE_EMAIL,
  MAX_LENGTHS,
  NON_BLANK_INPUT_PATTERN,
} from '../../lib/inquiry'
import {
  allowlistedFieldKeys,
  PROGRESS_HEADER,
  SEND_SILENCE_MS,
  SENDING_LABEL,
} from '../../lib/inquiryForm'
import { SENDING_LABEL_RU } from '../../lib/inquiryForm.ru'
import {
  TEMPLATE_CATALOG,
  type TemplateId,
  templateDownloadAction,
} from '../../lib/templateCatalog'
import {
  TEMPLATE_FORM_ID,
  TEMPLATE_FORM_WORDS,
  TEMPLATE_INVALID_FIELDS,
  TEMPLATE_PROBLEM_ID,
  type TemplateNotice,
  templateFieldError,
  templateNotice,
  UPDATES_VALUE,
} from '../../lib/templateDownload'
import { TEMPLATE_FORM_WORDS_RU } from '../../lib/templateDownload.ru'
import { TEMPLATE_NAMES_RU } from '../../lib/templateRequest.ru'
import { localHref } from '../../lib/i18n/localHref'
import { useLocale } from '../../lib/i18n/uiClient'
import { type Locale, ruPath } from '../../lib/locale'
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
    inputMode: undefined,
    pattern: NON_BLANK_INPUT_PATTERN,
    auto: 'name',
    max: MAX_LENGTHS.name,
    needed: true,
  },
  {
    name: 'email',
    id: 'template-email',
    label: 'email',
    type: 'text',
    inputMode: 'email' as const,
    pattern: EMAIL_INPUT_PATTERN,
    auto: 'email',
    max: MAX_LENGTHS.email,
    needed: true,
  },
  {
    name: 'company',
    id: 'template-company',
    label: 'company',
    type: 'text',
    inputMode: undefined,
    pattern: NON_BLANK_INPUT_PATTERN,
    auto: 'organization',
    max: MAX_LENGTHS.company,
    needed: true,
  },
  {
    name: 'country',
    id: 'template-country',
    label: 'country',
    type: 'text',
    inputMode: undefined,
    pattern: NON_BLANK_INPUT_PATTERN,
    auto: 'country-name',
    max: MAX_LENGTHS.country,
    needed: true,
  },
  {
    name: 'jobTitle',
    id: 'template-job',
    label: 'jobTitle',
    type: 'text',
    inputMode: undefined,
    pattern: undefined,
    auto: 'organization-title',
    max: MAX_LENGTHS.jobTitle,
    needed: false,
  },
  {
    name: 'whatsapp',
    id: 'template-whatsapp',
    label: 'whatsapp',
    type: 'tel',
    inputMode: undefined,
    pattern: undefined,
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

/** Submit button label for `TemplateDownload` in idle and in-flight (`busy`) states (EN and RU). */
export function templateSubmitLabel(busy: boolean, locale: Locale): string {
  if (busy) return locale === 'ru' ? SENDING_LABEL_RU : SENDING_LABEL
  return locale === 'ru' ? TEMPLATE_FORM_WORDS_RU.button : TEMPLATE_FORM_WORDS.button
}

export function TemplateDownload({
  notice,
  verifiedSubmission = false,
  template,
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  notice: TemplateNotice | null
  /** True only when the server verified a scoped HMAC submission proof for `?sent=1`. */
  verifiedSubmission?: boolean
  /** Which template this form gives (the guide's `download` block). */
  template: TemplateId
  /** Live WhatsApp number from CMS site settings (falls back to default only if omitted). */
  whatsappNumber?: string
}) {
  const locale = useLocale()
  const WORDS = locale === 'ru' ? TEMPLATE_FORM_WORDS_RU : TEMPLATE_FORM_WORDS
  const sendingLabel = locale === 'ru' ? SENDING_LABEL_RU : SENDING_LABEL
  const templateName =
    locale === 'ru' ? TEMPLATE_NAMES_RU[template] : TEMPLATE_CATALOG[template].name
  const form = useRef<HTMLFormElement>(null)
  const problem = useRef<HTMLDivElement>(null)
  const confirmation = useRef<HTMLDivElement>(null)
  const summaryRef = useRef<HTMLDivElement>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const touched = useRef<Set<string>>(new Set())
  const focusNameAfterReset = useRef(false)
  const inlineNoticeSeq = useRef(0)
  const redirectTracked = useRef(false)
  const submittingRef = useRef(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [announcedErrors, setAnnouncedErrors] = useState<Record<string, string>>({})
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [summaryFocusSeq, setSummaryFocusSeq] = useState(0)
  const [serverInvalid, setServerInvalid] = useState<ReadonlySet<string>>(() => new Set())
  const [inlineNotice, setInlineNotice] = useState<{ notice: TemplateNotice; seq: number } | null>(
    null,
  )
  const [dismissedNotice, setDismissedNotice] = useState(false)
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState<{ email: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const activeNotice = submitted
    ? null
    : (inlineNotice?.notice ?? (dismissedNotice ? null : notice))
  const confirmationActive = Boolean(submitted) || activeNotice?.kind === 'ok'
  const summaryItems = summaryOpen
    ? FIELDS.flatMap((field) =>
        errors[field.name] ? [{ id: field.id, text: errors[field.name] }] : [],
      )
    : []
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, locale, {
    kind: 'template',
    name: templateName,
  })
  const resetHref = `${
    locale === 'ru' ? ruPath(TEMPLATE_CATALOG[template].page) : TEMPLATE_CATALOG[template].page
  }#${TEMPLATE_FORM_ID}`

  // The script checks the boxes itself, in the contact form's words, so the browser's own bubbles
  // stay away; without the script they are the check.
  useEffect(() => {
    if (form.current) form.current.noValidate = true
  }, [])

  // A refused or received post lands on its notice: focus it, queue the key event once when
  // received with a server-verified proof (before stripping `?sent=1&proof=...`, matching
  // `InquiryOutcome.tsx` so late-loading analytics scripts still receive it), and take the code
  // and proof out of the address after `load`.
  useEffect(() => {
    if (!notice) return
    if (notice.kind === 'ok') {
      confirmation.current?.focus()
      if (verifiedSubmission && !redirectTracked.current) {
        redirectTracked.current = true
        trackerEvent(window as unknown as TrackerWindow, TEMPLATE_DOWNLOADED_EVENT, {
          template,
          stage: 'requested',
        })
      }
    } else {
      problem.current?.focus()
    }
    const tidy = () =>
      window.history.replaceState(null, '', `${window.location.pathname}#${TEMPLATE_FORM_ID}`)
    if (document.readyState === 'complete') tidy()
    else window.addEventListener('load', tidy, { once: true })
    return () => window.removeEventListener('load', tidy)
  }, [notice, template, verifiedSubmission])

  // Focus `#template-problem` after an inline server refusal without touching browser history.
  useEffect(() => {
    if (!inlineNotice) return
    problem.current?.scrollIntoView({ block: 'center' })
    problem.current?.focus({ preventScroll: true })
  }, [inlineNotice])

  // Move keyboard focus and viewport to the confirmation panel after a JavaScript submit so a
  // buyer never sees a silent reset with the status off-screen.
  useEffect(() => {
    if (!submitted) return
    confirmation.current?.scrollIntoView({ block: 'center' })
    confirmation.current?.focus({ preventScroll: true })
  }, [submitted])

  // Focus the top error summary after React commits `aria-invalid="true"` and inline errors so
  // assistive technology announces the summary once without flooding per-field alerts.
  useEffect(() => {
    if (summaryFocusSeq === 0 || !summaryOpen || summaryItems.length === 0) return
    summaryRef.current?.scrollIntoView({ block: 'center' })
    summaryRef.current?.focus({ preventScroll: true })
  }, [summaryFocusSeq, summaryOpen, summaryItems.length])

  // After resetting from confirmation, move focus to the first input once the form is unhidden.
  useEffect(() => {
    if (confirmationActive || !focusNameAfterReset.current) return
    focusNameAfterReset.current = false
    document.getElementById('template-name')?.focus()
  }, [confirmationActive])

  function validateField(field: (typeof FIELDS)[number], input: HTMLInputElement): string | null {
    if (field.name === 'email') {
      const trimmed = input.value.trim()
      if (!input.value) input.setCustomValidity('')
      else if (!trimmed) input.setCustomValidity('blank')
      else input.setCustomValidity(LOOKS_LIKE_EMAIL.test(trimmed) ? '' : 'invalid')
    } else if (field.needed) {
      if (!input.value) input.setCustomValidity('')
      else input.setCustomValidity(input.value.trim() ? '' : 'blank')
    }
    return templateFieldError(field.name, input.validity, locale)
  }

  function onFieldBlur(field: (typeof FIELDS)[number], event: FocusEvent<HTMLInputElement>) {
    if (!field.needed || !touched.current.has(field.name)) return
    // Clicking the submit button blurs the focused field on mousedown; showing an inline error here
    // would shift the button down before mouseup, swallowing the click (`InquiryFormEnhancer.tsx`).
    if (event.relatedTarget === submitButton.current) return
    const message = validateField(field, event.currentTarget)
    setErrors((prev) => {
      if (message) return prev[field.name] === message ? prev : { ...prev, [field.name]: message }
      if (!(field.name in prev)) return prev
      const { [field.name]: _gone, ...rest } = prev
      return rest
    })
    setAnnouncedErrors((prev) => {
      if (message) return { ...prev, [field.name]: message }
      if (!(field.name in prev)) return prev
      const { [field.name]: _gone, ...rest } = prev
      return rest
    })
  }

  function onResetRequest(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    focusNameAfterReset.current = true
    touched.current.clear()
    setSubmitted(null)
    setDismissedNotice(true)
    setInlineNotice(null)
    setErrors({})
    setAnnouncedErrors({})
    setSummaryOpen(false)
    setServerInvalid(new Set())
    setFailed(false)
    form.current?.reset()
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current) return
    const element = event.currentTarget
    const found: Record<string, string> = {}
    for (const field of FIELDS) {
      const input = element.elements.namedItem(field.name)
      if (!(input instanceof HTMLInputElement)) continue
      if (field.needed) touched.current.add(field.name)
      const message = validateField(field, input)
      if (message) found[field.name] = message
    }
    setErrors(found)
    setAnnouncedErrors({})
    setServerInvalid(new Set())
    if (Object.keys(found).length > 0) {
      setInlineNotice(null)
      setFailed(false)
      setSummaryOpen(true)
      setSummaryFocusSeq((seq) => seq + 1)
      return
    }
    setSummaryOpen(false)
    const formData = new FormData(element)
    const submittedEmail = String(formData.get('email') ?? '').trim()
    submittingRef.current = true
    setBusy(true)
    setFailed(false)
    setInlineNotice(null)
    try {
      const res = await fetch(element.action, {
        method: 'POST',
        body: formData,
        headers: { [PROGRESS_HEADER]: '1' },
        // `?.`: Safari before 16 has no `timeout`, and there the request simply has no limit, as before.
        signal: AbortSignal.timeout?.(SEND_SILENCE_MS),
      })
      if (!res.ok) throw new Error(`answered ${res.status}`)
      const { to } = (await res.json()) as { to: string }
      const target = new URL(to, window.location.href)
      if (target.searchParams.get('sent') !== '1') {
        const error = target.searchParams.get('error') ?? undefined
        const fields = target.searchParams.getAll('fields')
        const nextNotice = templateNotice({ error, fields }, locale)
        if (error === 'invalid') {
          setServerInvalid(new Set(allowlistedFieldKeys(fields, TEMPLATE_INVALID_FIELDS)))
        }
        if (nextNotice) {
          inlineNoticeSeq.current += 1
          setInlineNotice({ notice: nextNotice, seq: inlineNoticeSeq.current })
        } else {
          setFailed(true)
        }
        return
      }
      setDismissedNotice(true)
      setInlineNotice(null)
      setServerInvalid(new Set())
      setSubmitted({ email: submittedEmail })
      touched.current.clear()
      element.reset()
      // A lead (owner, 10 Dec 2026): Google and PostHog hear it, only if the visitor accepted and
      // the server returned a proof token (honeypot responses omit `proof` while still showing
      // confirmation). Since 11 Dec 2026 the event means a request was sent.
      if (target.searchParams.get('proof')?.trim()) {
        trackerEvent(window as unknown as TrackerWindow, TEMPLATE_DOWNLOADED_EVENT, {
          template,
          stage: 'requested',
        })
      }
    } catch {
      setFailed(true)
    } finally {
      submittingRef.current = false
      setBusy(false)
    }
  }

  function renderField(field: (typeof FIELDS)[number]) {
    const errorId = `${field.id}-error`
    const isInvalid = Boolean(errors[field.name]) || serverInvalid.has(field.name)
    const input = (
      <input
        className="inquiry-form__input"
        id={field.id}
        type={field.type}
        inputMode={field.inputMode}
        name={field.name}
        required={field.needed}
        pattern={field.pattern}
        maxLength={field.max}
        autoComplete={field.auto}
        list={field.name === 'country' ? 'inquiry-countries' : undefined}
        {...(field.name === 'email'
          ? { spellCheck: false, autoCapitalize: 'none', autoCorrect: 'off' }
          : {})}
        {...(field.needed
          ? {
              'aria-describedby': errorId,
              'aria-invalid': isInvalid ? true : undefined,
            }
          : {})}
        onFocus={() => {
          if (field.needed) touched.current.add(field.name)
        }}
        onBlur={(event) => onFieldBlur(field, event)}
        onInput={(event) => {
          if (field.needed) touched.current.add(field.name)
          event.currentTarget.setCustomValidity('')
          if (errors[field.name]) {
            setErrors(({ [field.name]: _gone, ...rest }) => rest)
          }
          if (announcedErrors[field.name]) {
            setAnnouncedErrors(({ [field.name]: _gone, ...rest }) => rest)
          }
          if (serverInvalid.has(field.name)) {
            setServerInvalid((prev) => {
              const next = new Set(prev)
              next.delete(field.name)
              return next
            })
          }
        }}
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
            <FieldError
              id={errorId}
              message={errors[field.name]}
              announced={announcedErrors[field.name] ?? ''}
              politeness="assertive"
            />
          </>
        ) : (
          input
        )}
      </div>
    )
  }

  return (
    <div className="template-download">
      {!confirmationActive ? <p className="template-download__sla">{WORDS.sla}</p> : null}

      {activeNotice?.kind === 'bad' ? (
        <div
          ref={problem}
          id={TEMPLATE_PROBLEM_ID}
          className="form-notice form-notice--bad"
          role="alert"
          tabIndex={-1}
        >
          {activeNotice.text}
        </div>
      ) : null}

      <form
        ref={form}
        className="inquiry-form template-form"
        id={TEMPLATE_FORM_ID}
        method="post"
        action={templateDownloadAction(template)}
        hidden={confirmationActive}
        onSubmit={onSubmit}
      >
        {summaryItems.length > 0 ? (
          <div
            ref={summaryRef}
            className="form-notice form-notice--bad inquiry-summary"
            role="alert"
            tabIndex={-1}
            aria-labelledby="template-summary-title"
          >
            <p className="inquiry-summary__title" id="template-summary-title">
              {WORDS.summaryHeading}
            </p>
            <ul className="inquiry-summary__list">
              {summaryItems.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    onClick={(event) => {
                      event.preventDefault()
                      const field = document.getElementById(item.id)
                      if (!field) return
                      const scrollTarget =
                        field.closest('.inquiry-form__field') ??
                        (field as HTMLInputElement).labels?.[0] ??
                        field
                      scrollTarget.scrollIntoView({ block: 'center' })
                      field.focus({ preventScroll: true })
                    }}
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="inquiry-form__key">
          {WORDS.key[0]} <span className="inquiry-form__req">{WORDS.key[1]}</span> {WORDS.key[2]}
        </p>

        {REQUIRED_PAIRS.map((pair) => (
          <div className="inquiry-form__pair" key={pair.map((field) => field.name).join('-')}>
            {pair.map(renderField)}
          </div>
        ))}

        <datalist id="inquiry-countries">
          {COUNTRIES.map((country) => (
            <option
              key={country.code}
              value={locale === 'ru' ? russianCountryName(country) : country.name}
            />
          ))}
        </datalist>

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
          {/* One of the site's agreed primary labels (CT-08, `e2e/copy.spec.ts`).
              Uses `aria-disabled` with `submittingRef` rather than HTML `disabled` so keyboard
              focus stays on the button during and after a failed request (WCAG 2.2 SC 2.4.3). */}
          <button
            ref={submitButton}
            className="btn btn--primary"
            type="submit"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
          >
            {templateSubmitLabel(busy, locale)}
          </button>
          <ExternalContactLink
            className="btn btn--ghost"
            href={whatsappHref}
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
        {busy ? (
          <p className="visually-hidden">{sendingLabel}</p>
        ) : confirmationActive ? (
          <div
            ref={confirmation}
            id={TEMPLATE_PROBLEM_ID}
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
                <dt>{WORDS.sentReply}</dt>
                <dd>{WORDS.sentReplyValue}</dd>
              </div>
              {submitted?.email ? (
                <div className="template-download__confirmation-row">
                  <dt>{WORDS.sentEmail}</dt>
                  <dd>{submitted.email}</dd>
                </div>
              ) : null}
            </dl>
            <div className="site-actions">
              <a className="btn btn--ghost" href={resetHref} onClick={onResetRequest}>
                {WORDS.requestAnother}
              </a>
              <ExternalContactLink
                className="btn btn--ghost"
                href={whatsappHref}
                place="template"
                locale={locale}
              >
                {WORDS.whatsapp}
              </ExternalContactLink>
            </div>
          </div>
        ) : failed ? (
          <p className="form-notice form-notice--bad">{WORDS.failed}</p>
        ) : null}
      </div>
    </div>
  )
}
