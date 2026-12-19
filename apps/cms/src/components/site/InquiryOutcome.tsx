'use client'

import type { ReactNode } from 'react'
import { useLocale } from '../../lib/i18n/uiClient'
import { NEED_US_SOONER, SEND_ANOTHER } from '../../lib/inquiryForm'
import { NEED_US_SOONER_RU, SEND_ANOTHER_RU } from '../../lib/inquiryForm.ru'
import { ExternalContactLink } from './ExternalContactLink'
import { FormProblemPanel, FormReceivedPanel } from './FormOutcome'

/** The form's place after a successful Send: the form is gone, this is all that shows (VA-27). */
export function InquiryReceived({
  thanks,
  email,
  whatsappHref,
  whatsappLabel,
  verifiedSubmission = false,
}: {
  thanks: string
  email: string
  whatsappHref: string
  whatsappLabel: string
  /** True only when the server verified a short-lived HMAC proof from a genuine `status: 'new'` save. */
  verifiedSubmission?: boolean
}) {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  return (
    <FormReceivedPanel
      id="inquiry-done"
      sectionAnchor="inquiry"
      formId="inquiry-form"
      thanks={thanks}
      resetHref={ru ? '/ru/contact#inquiry' : '/contact#inquiry'}
      resetLabel={ru ? SEND_ANOTHER_RU : SEND_ANOTHER}
      keyEvent={verifiedSubmission ? 'inquiry_sent' : undefined}
      resetEventName="inquiry-reset"
      focusSelector='[name="name"]'
    >
      <p className="inquiry-done__line" data-contact-place="inquiry-done">
        {ru ? NEED_US_SOONER_RU : NEED_US_SOONER} <a href={`mailto:${email}`}>{email}</a> ·{' '}
        <ExternalContactLink href={whatsappHref} place="inquiry-done" locale={ru ? 'ru' : 'en'}>
          WhatsApp {whatsappLabel}
          <span aria-hidden="true"> ↗</span>
        </ExternalContactLink>
      </p>
    </FormReceivedPanel>
  )
}

/** A refused Send: the reason, focused and announced; the form stays below it to try again. */
export function InquiryProblem({ children }: { children: ReactNode }) {
  return (
    <FormProblemPanel id="inquiry-problem" sectionAnchor="inquiry">
      {children}
    </FormProblemPanel>
  )
}
