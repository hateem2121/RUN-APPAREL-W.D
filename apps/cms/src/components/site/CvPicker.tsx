'use client'

import { useEffect, useRef, useState } from 'react'
import { APPLICATION_FILE_ACCEPT } from '../../lib/applicationFileTypes'
import { bringIntoView } from '../../lib/bringIntoView'
import { CV_HELP, pickedCvProblem } from '../../lib/careersForm'
import { CAREERS_LABELS_RU, CV_HELP_RU, pickedCvProblemRu } from '../../lib/careersForm.ru'
import { useLocale } from '../../lib/i18n/uiClient'
import { FieldError } from './FieldError'

/**
 * The careers form's CV: ONE optional file (owner, F23, 2026-10-07). A plain file box, so it
 * works without scripting; with it, the pick is checked at once by the SERVER's own byte check
 * (`pickedCvProblem`), so a wrong file is refused while the applicant's typing is still on the
 * screen — the contact form's FilePicker reasoning, for one file and none of its drag-and-drop.
 *
 * The sentence goes into the box's custom validity, so the form's list of mistakes
 * (`InquiryFormEnhancer`, `form="careers"`) shows it under the box and at the top, and Send
 * is refused until it is fixed.
 */
export function CvPicker() {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const latest = useRef(0)
  const [problem, setProblem] = useState<string | null>(null)
  const error = useRef<HTMLParagraphElement>(null)
  // A refusal is shown where the applicant can see it, not under the screen's edge (audit 28 Nov).
  useEffect(() => {
    if (problem) bringIntoView(error.current)
  }, [problem])
  return (
    <div className="inquiry-form__field">
      <label className="inquiry-form__label" htmlFor="application-cv">
        {ru ? CAREERS_LABELS_RU.cv : 'CV'}
      </label>
      <p className="inquiry-form__note" id="application-cv-hint">
        {ru ? CV_HELP_RU : CV_HELP}
      </p>
      <input
        className="inquiry-form__input inquiry-form__cv"
        id="application-cv"
        data-check
        type="file"
        name="cv"
        accept={APPLICATION_FILE_ACCEPT}
        aria-describedby="application-cv-hint application-cv-error"
        onChange={(event) => {
          const field = event.currentTarget
          const pick = ++latest.current
          void (ru ? pickedCvProblemRu : pickedCvProblem)([...(field.files ?? [])]).then(
            (found) => {
              if (pick !== latest.current) return
              field.setCustomValidity(found ?? '')
              setProblem(found)
              // The form's list of mistakes listens for this (InquiryFormEnhancer.tsx).
              field.dispatchEvent(new Event('inquiry-checked', { bubbles: true }))
            },
          )
        }}
      />
      <FieldError id="application-cv-error" message={problem} politeness="assertive" ref={error} />
    </div>
  )
}
