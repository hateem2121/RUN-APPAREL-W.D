'use client'

import type { ReactNode } from 'react'
import { SEND_ANOTHER_APPLICATION } from '../../lib/careersForm'
import { SEND_ANOTHER_APPLICATION_RU } from '../../lib/careersForm.ru'
import { useLocale } from '../../lib/i18n/uiClient'
import { FormProblemPanel, FormReceivedPanel } from './FormOutcome'

/**
 * The careers form's two results, backed by `FormOutcome.tsx` with the careers ids and words
 * (owner-approved 2026-10-07). Both take focus on arrival — the route sends the browser to
 * `#application-done` / `#application-problem` (VA-01) — and then clear the code from the address,
 * so a refresh or a shared link does not repeat it. A received application is the key event
 * `job_application_sent`.
 */

/** A received application: replaces the form; "Send another application" brings it back. */
export function ApplicationReceived({ thanks }: { thanks: string }) {
  // Russian section (2026-11-15): the page's language from its address.
  const ru = useLocale() === 'ru'
  return (
    <FormReceivedPanel
      id="application-done"
      sectionAnchor="apply"
      formId="application-form"
      thanks={thanks}
      resetHref={ru ? '/ru/careers#apply' : '/careers#apply'}
      resetLabel={ru ? SEND_ANOTHER_APPLICATION_RU : SEND_ANOTHER_APPLICATION}
      keyEvent="job_application_sent"
    />
  )
}

/** A refused Send: the reason, focused and announced; the form stays below it to try again. */
export function ApplicationProblem({ children }: { children: ReactNode }) {
  return (
    <FormProblemPanel id="application-problem" sectionAnchor="apply">
      {children}
    </FormProblemPanel>
  )
}
