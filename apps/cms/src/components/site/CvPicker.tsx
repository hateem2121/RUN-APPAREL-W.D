'use client'

import { useEffect, useRef, useState } from 'react'
import { APPLICATION_FILE_ACCEPT } from '../../lib/applicationFileTypes'
import { bringIntoView } from '../../lib/bringIntoView'
import { CV_HELP, OLD_WORD_FILE, pickedCvProblem } from '../../lib/careersForm'
import {
  CAREERS_LABELS_RU,
  CV_HELP_RU,
  OLD_WORD_FILE_RU,
  pickedCvProblemRu,
} from '../../lib/careersForm.ru'
import { useLocale } from '../../lib/i18n/uiClient'
import { formatBytes } from '../../lib/inquiryFiles'
import { formatBytesRu } from '../../lib/inquiryForm.ru'
import { FieldError } from './FieldError'

/**
 * The careers form's CV: ONE optional file (owner, F23, 2026-10-07). A plain file box, so it
 * works without scripting; with it, the pick is checked at once by the SERVER's own byte check
 * (`pickedCvProblem`), so a wrong file is refused while the applicant's typing is still on the
 * screen — the contact form's FilePicker reasoning, for one file and none of its drag-and-drop.
 *
 * The sentence goes into the box's custom validity, so the form's list of mistakes
 * (`InquiryFormEnhancer`, `form="careers"`) shows it under the box and at the top, and Send
 * is refused until it is fixed or removed.
 */
export function CvPicker() {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(0)
  const [chosen, setChosen] = useState<{ name: string; size: number } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const error = useRef<HTMLParagraphElement>(null)
  // A refusal is shown where the applicant can see it, not under the screen's edge (audit 28 Nov).
  useEffect(() => {
    if (problem) bringIntoView(error.current)
  }, [problem])

  /** Clear the selected optional CV so a refused file never traps the applicant. */
  const clear = () => {
    const field = input.current
    if (!field) return
    latest.current += 1
    const data = new DataTransfer()
    field.files = data.files
    field.setCustomValidity('')
    setChosen(null)
    setProblem(null)
    field.dispatchEvent(new Event('change', { bubbles: true }))
    field.dispatchEvent(new Event('inquiry-checked', { bubbles: true }))
    field.focus()
  }

  return (
    <div className="inquiry-form__field">
      <label className="inquiry-form__label" htmlFor="application-cv">
        {ru ? CAREERS_LABELS_RU.cv : 'CV'}
      </label>
      <p className="inquiry-form__note" id="application-cv-hint">
        {ru ? CV_HELP_RU : CV_HELP}
      </p>
      {/* An old .doc stays refused (owner, 17 Dec 2026); this says the way through, before the pick. */}
      <p className="inquiry-form__note" id="application-cv-doc">
        {ru ? OLD_WORD_FILE_RU : OLD_WORD_FILE}
      </p>
      <input
        ref={input}
        className="inquiry-form__input inquiry-form__cv"
        id="application-cv"
        data-check
        type="file"
        name="cv"
        accept={APPLICATION_FILE_ACCEPT}
        aria-describedby="application-cv-hint application-cv-doc application-cv-error"
        onChange={(event) => {
          const field = event.currentTarget
          const picked = [...(field.files ?? [])]
          const first = picked[0]
          setChosen(first ? { name: first.name, size: first.size } : null)
          const pick = ++latest.current
          if (picked.length === 0) {
            field.setCustomValidity('')
            setProblem(null)
            field.dispatchEvent(new Event('inquiry-checked', { bubbles: true }))
            return
          }
          void (ru ? pickedCvProblemRu : pickedCvProblem)(picked).then((found) => {
            if (pick !== latest.current) return
            field.setCustomValidity(found ?? '')
            setProblem(found)
            // The form's list of mistakes listens for this (InquiryFormEnhancer.tsx).
            field.dispatchEvent(new Event('inquiry-checked', { bubbles: true }))
          })
        }}
      />
      {chosen ? (
        <ul className="inquiry-files">
          <li className="inquiry-files__item">
            <span className="inquiry-files__name">{chosen.name}</span>
            <span className="inquiry-files__size">
              {ru ? formatBytesRu(chosen.size) : formatBytes(chosen.size)}
            </span>
            <button
              type="button"
              className="inquiry-files__remove"
              aria-label={ru ? `Удалить ${chosen.name}` : `Remove ${chosen.name}`}
              onClick={clear}
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
      ) : null}
      <FieldError id="application-cv-error" message={problem} politeness="assertive" ref={error} />
    </div>
  )
}
