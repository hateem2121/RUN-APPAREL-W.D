'use client'

import { useEffect, useRef, useState } from 'react'
import { bringIntoView } from '../../lib/bringIntoView'
import { countryByName, type DialState, editDialCode, nextDialCode } from '../../lib/dialCode'
import { careersFieldError, careersNotice } from '../../lib/careersForm'
import { careersMessageRu } from '../../lib/careersForm.ru'
import { joinPhone, LOOKS_LIKE_EMAIL, looksLikePhone } from '../../lib/inquiry'
import {
  allowlistedFieldKeys,
  announcedQuarter,
  familyFromHash,
  familyProductCategoryFromHash,
  familyStarterFromHash,
  fieldError,
  inquiryNotice,
  linkedSubjectId,
  PROGRESS_HEADER,
  SEND_SILENCE_MS,
  SENDING_LABEL,
  SUBJECT_IDS,
  subjectFromHash,
  SUMMARY_HEADING,
  UPLOAD_DROPPED,
  UPLOAD_FINISHING,
  UPLOAD_UNCONFIRMED,
  uploadPercent,
  uploadProgressLabel,
  VERIFYING_STATUS,
} from '../../lib/inquiryForm'
import {
  familyProductCategoryFromHashRu,
  familyStarterFromHashRu,
  fieldErrorRu,
  inquiryNoticeRu,
  SENDING_LABEL_RU,
  SUMMARY_HEADING_RU,
  UPLOAD_DROPPED_RU,
  UPLOAD_FINISHING_RU,
  UPLOAD_UNCONFIRMED_RU,
  uploadProgressLabelRu,
  VERIFYING_STATUS_RU,
} from '../../lib/inquiryForm.ru'
import { useLocale } from '../../lib/i18n/uiClient'

type Checked = HTMLInputElement | HTMLTextAreaElement
type Problem = { id: string; text: string }

/** The fields that can be wrong: the three required ones and the file picker. */
const CHECKED = '[data-check]'

/** Allowlisted contact field names mapped to their static DOM ids for inline server refusals. */
const INQUIRY_FIELD_IDS = {
  name: 'inquiry-name',
  email: 'inquiry-email',
  phone: 'inquiry-phone',
  message: 'inquiry-message',
} as const

/** Allowlisted careers field names mapped to their static DOM ids for inline server refusals. */
const CAREERS_FIELD_IDS = {
  name: 'application-name',
  phone: 'application-phone',
  email: 'application-email',
  role: 'application-role',
  roleOther: 'application-role-own',
} as const

/** The helper's own words in each language (Russian section, 2026-11-15); module constants, so stable. */
/** `careersFieldError` in Russian: the same rules, each English sentence looked up (careersForm.ru.ts). */
const careersFieldErrorRu: typeof careersFieldError = (...args) => {
  const english = careersFieldError(...args)
  return english === null ? null : careersMessageRu(english)
}

const WORDS_EN = {
  sending: SENDING_LABEL,
  verifying: VERIFYING_STATUS,
  summary: SUMMARY_HEADING,
  dropped: UPLOAD_DROPPED,
  finishing: UPLOAD_FINISHING,
  unconfirmed: UPLOAD_UNCONFIRMED,
  progress: uploadProgressLabel,
}
const WORDS_RU: typeof WORDS_EN = {
  sending: SENDING_LABEL_RU,
  verifying: VERIFYING_STATUS_RU,
  summary: SUMMARY_HEADING_RU,
  dropped: UPLOAD_DROPPED_RU,
  finishing: UPLOAD_FINISHING_RU,
  unconfirmed: UPLOAD_UNCONFIRMED_RU,
  progress: uploadProgressLabelRu,
}

/**
 * The single-step contact form's behaviour (visual audit VA-02, owner-approved 2026-10-01),
 * mounted INSIDE the server-rendered `<form>` and acting on it.
 *
 * ⚠️ THE FORM IS COMPLETE WITHOUT THIS. The server sends every field, one Send button and the
 * browser's own checks (`required`, `type="text"` with `inputMode="email"` and
 * `pattern={EMAIL_INPUT_PATTERN}` derived from `LOOKS_LIKE_EMAIL`, `maxlength`), so a visitor
 * without JavaScript sends exactly as before. This adds four things on top:
 *
 * 1. A field LEFT wrongly filled says what is wrong underneath it (NN/g: show an error once
 *    the person has left the field, never while they are still typing), and the message
 *    disappears as soon as the value is right.
 * 2. Send with mistakes lists them at the top of the form, each a link to its field, and moves
 *    focus to that list (GOV.UK error summary, updated Feb 2025).
 * 3. While the inquiry is sending the button says "Sending…" and a second press does nothing.
 *    With files attached, a bar under it shows how much has gone (2026-10-14, below at `upload`).
 * 4. The browser's own pop-up bubbles are replaced by those sentences.
 * 5. Since polish D7 (2026-10-05): a whole country name fills the phone's code, which stays the
 *    buyer's to change (owner, 2026-09-29; the rule is `nextDialCode`, unit-tested); Send pressed
 *    with mistakes gives the button one small shake (MO5; not played with reduced motion,
 *    site.css); and `data-enhanced` on the form lets the styles put the drop area in place of the
 *    browser's grey file button (X6), which without scripting stays.
 * 6. Since 10 Dec 2026 (owner): a link whose `#` names a subject opens the form with that answer
 *    chosen (`linkedSubjectId`, `lib/inquiryForm.ts`).
 *
 * ⚠️ VALIDATION STAYS THE BROWSER'S. No `noValidate`: the form still refuses to submit while a
 * required field is empty, which `e2e/inquiry.spec.ts` asserts with the constraint API. This
 * component only CANCELS the `invalid` events — that hides the bubbles and leaves the refusal.
 * It reads `validity.valid`, never `checkValidity()`, because `checkValidity()` fires `invalid`
 * again and would feed its own listener.
 */
export function InquiryFormEnhancer({
  form: which = 'inquiry',
}: {
  /**
   * Whose words a field's sentence comes from: the contact form's by default; the careers form's
   * owner-approved words (`careersFieldError`, 2026-10-07) otherwise. A NAME, not a function: the
   * pages that draw this are server components, and a function cannot cross into a client one.
   */
  form?: 'inquiry' | 'careers'
} = {}) {
  // The page's language, from its address (no words as props: they would be copied into the HTML).
  const ru = useLocale() === 'ru'
  const words = ru ? WORDS_RU : WORDS_EN
  const messages =
    which === 'careers'
      ? ru
        ? careersFieldErrorRu
        : careersFieldError
      : ru
        ? fieldErrorRu
        : fieldError
  const anchor = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const refusalBox = useRef<HTMLDivElement>(null)
  const [problems, setProblems] = useState<Problem[]>([])
  const [refusal, setRefusal] = useState<{ text: string; seq: number } | null>(null)
  const refusalSeq = useRef(0)
  const focusList = useRef(false)

  useEffect(() => {
    const form = anchor.current?.closest('form')
    if (!form) return
    const fields = () => [...form.querySelectorAll<Checked>(CHECKED)]
    const touched = new WeakSet<Element>()
    const pendingFrames = new Map<HTMLElement, number>()
    let batch: number | null = null
    let sending = false
    form.dataset.enhanced = ''

    const cancelPendingFrame = (node: HTMLElement) => {
      const frame = pendingFrames.get(node)
      if (frame !== undefined) {
        window.cancelAnimationFrame(frame)
        pendingFrames.delete(node)
      }
    }

    /*
     * ⚠️ A BOX NEEDED FOR ONE ANSWER ONLY — the careers form's "Something else" (2026-10-07).
     * `required` on a box out of sight would block every other answer, and no `required` let an
     * empty "Something else" reach the server, whose refusal reloaded the page and cost the
     * applicant everything typed (found in the owner's picture). So `data-needed-when="role=other"`
     * is switched here with the choice; without scripting the server still refuses it.
     */
    const needed = () => [...form.querySelectorAll<HTMLInputElement>('[data-needed-when]')]
    const syncNeeded = () => {
      for (const box of needed()) {
        const [group, value] = (box.dataset.neededWhen ?? '').split('=')
        box.required =
          form.querySelector<HTMLInputElement>(`[name="${group}"]:checked`)?.value === value
      }
    }
    /*
     * A link that names a subject (`/contact#inquiry-subject-samples`, owner, 10 Dec 2026) or an
     * allowlisted product family (`/contact#inquiry-family-teamwear-uniforms`): choose the linked
     * answer unless one is chosen already, and seed an untouched message box with the allowlisted
     * category sentence without ever echoing raw URL text.
     */
    if (which === 'inquiry') {
      const linkedSubject = subjectFromHash(window.location.hash)
      const linked = linkedSubjectId(
        window.location.hash,
        form.querySelector('input[name="subject"]:checked') !== null,
      )
      const answer = linked
        ? form.querySelector<HTMLInputElement>(
            `input[type="radio"][name="subject"][id="${linked}"]`,
          )
        : null
      if (linkedSubject) {
        const target =
          answer ??
          form.querySelector<HTMLInputElement>(
            `input[type="radio"][name="subject"][id="${SUBJECT_IDS[linkedSubject]}"]`,
          )
        const disclosure = target?.closest('details')
        if (disclosure) disclosure.open = true
      }
      if (answer) answer.checked = true

      const message = form.querySelector<HTMLTextAreaElement>('textarea[name="message"]')
      const starter = message
        ? (ru ? familyStarterFromHashRu : familyStarterFromHash)(
            window.location.hash,
            message.value,
          )
        : null
      if (message && starter) message.value = starter
      const productCategory = form.querySelector<HTMLInputElement>('input[name="productCategory"]')
      const category = productCategory
        ? (ru ? familyProductCategoryFromHashRu : familyProductCategoryFromHash)(
            window.location.hash,
            productCategory.value,
          )
        : null
      if (productCategory && category) productCategory.value = category
      if (familyFromHash(window.location.hash)) {
        document.getElementById('inquiry')?.scrollIntoView({ block: 'start' })
      }
    }

    // Also on a form restored by Back, which keeps its choice.
    syncNeeded()

    /*
     * ⚠️ THE PHONE/CODE FIELD IS NEVER CONTROLLED, ON PURPOSE (it was PhoneField's rule, kept): a
     * value reset on hydration would wipe a number a quick buyer typed before the script arrived.
     */
    let dial: DialState = { dial: '', edited: false }
    let lastAutoPrefix = ''
    const code = form.querySelector<HTMLInputElement>('[name="phoneCode"]')
    const nameField = form.querySelector<HTMLInputElement>(
      which === 'careers' ? '#application-name' : '#inquiry-name',
    )
    const emailField = form.querySelector<HTMLInputElement>(
      which === 'careers' ? '#application-email' : '#inquiry-email',
    )
    const phoneField = form.querySelector<HTMLInputElement>(
      which === 'careers' ? '#application-phone' : '#inquiry-phone',
    )
    const messageField =
      which === 'inquiry' ? form.querySelector<HTMLTextAreaElement>('#inquiry-message') : null
    const roleOtherField =
      which === 'careers' ? form.querySelector<HTMLInputElement>('#application-role-own') : null

    const syncNonBlankValidity = (field: Checked | null) => {
      if (!field) return
      if (!field.value || !field.required) {
        field.setCustomValidity('')
        return
      }
      field.setCustomValidity(field.value.trim() ? '' : 'blank')
    }

    const syncEmailValidity = () => {
      if (!emailField) return
      const trimmed = emailField.value.trim()
      if (!trimmed) {
        emailField.setCustomValidity('')
        return
      }
      emailField.setCustomValidity(LOOKS_LIKE_EMAIL.test(trimmed) ? '' : 'invalid')
    }

    const syncPhoneValidity = () => {
      if (!phoneField) return
      if (!phoneField.value) {
        phoneField.setCustomValidity('')
        return
      }
      const combined = joinPhone(code?.value ?? '', phoneField.value)
      phoneField.setCustomValidity(looksLikePhone(combined) ? '' : 'invalid')
    }

    const syncFieldValidity = (field: Checked) => {
      if (field === nameField || field === messageField || field === roleOtherField)
        syncNonBlankValidity(field)
      else if (field === emailField) syncEmailValidity()
      else if (field === phoneField) syncPhoneValidity()
    }

    // Also sync values restored by Back or typed before hydration.
    syncNonBlankValidity(nameField)
    syncEmailValidity()
    syncPhoneValidity()
    syncNonBlankValidity(messageField)
    syncNonBlankValidity(roleOtherField)

    const refreshPhoneAfterCodeChange = () => {
      syncPhoneValidity()
      if (!phoneField) return
      if (
        phoneField.getAttribute('aria-invalid') === 'true' ||
        (phoneField.value !== '' && touched.has(phoneField))
      ) {
        refresh(phoneField, { announce: true })
      }
    }

    const onCountry = (event: Event) => {
      const field = event.target as HTMLInputElement
      if (field.name === 'phoneCode') {
        dial = editDialCode(field.value)
        refreshPhoneAfterCodeChange()
        return
      }
      if (field.name !== 'country') return
      if (code) {
        dial = nextDialCode(dial, countryByName(field.value)?.code ?? '')
        if (!dial.edited) {
          code.value = dial.dial ? `+${dial.dial}` : ''
          refreshPhoneAfterCodeChange()
        }
        return
      }
      // Unified international phone input: only prefill when #inquiry-phone is empty and untouched
      // (or still holds only the last auto-prefilled dial prefix), never overwriting buyer input.
      if (!phoneField || touched.has(phoneField)) return
      if (phoneField.value !== '' && phoneField.value !== lastAutoPrefix) return
      dial = nextDialCode(dial, countryByName(field.value)?.code ?? '')
      if (!dial.edited) {
        const nextPrefix = dial.dial ? `+${dial.dial} ` : ''
        phoneField.value = nextPrefix
        lastAutoPrefix = nextPrefix
        syncPhoneValidity()
      }
    }

    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')
    /** One small shake of the Send button (MO5), restarted if pressed again while it plays. */
    const shake = () => {
      if (!button) return
      button.classList.remove('is-refused')
      // Reading the size makes the browser drop the old animation before the class returns.
      void button.offsetWidth
      button.classList.add('is-refused')
    }
    const onShaken = (event: AnimationEvent) => {
      if (event.animationName === 'inquiry-shake') button?.classList.remove('is-refused')
    }

    /** Show or clear one field's sentence, and say so to assistive technology. */
    const mark = (
      field: Checked,
      { announce = false }: { announce?: boolean } = {},
    ): string | null => {
      const text = messages(field.name, field.validity, field.validationMessage)
      const note = document.getElementById(`${field.id}-error`)
      if (!note) return text
      // FilePicker and CvPicker own their FieldError live regions via React state; skipping
      // imperative writes on file inputs avoids React text-node conflicts and double speech.
      const live =
        field.type === 'file'
          ? null
          : form.querySelector<HTMLElement>(`[data-field-error-live="${note.id}"]`)
      // Only this note's id is added or removed, so a field's other descriptions survive.
      const others = (field.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .filter((id) => id && id !== note.id)
      if (text) {
        note.textContent = text
        note.hidden = false
        field.setAttribute('aria-invalid', 'true')
        field.setAttribute('aria-describedby', [...others, note.id].join(' '))
        if (live) {
          cancelPendingFrame(live)
          if (announce) {
            if (live.textContent === text) {
              // Clearing and re-setting on the next animation frame prompts AT to re-announce
              // when the visitor blurs the same invalid field again with an unchanged sentence.
              live.textContent = ''
              const frame = window.requestAnimationFrame(() => {
                pendingFrames.delete(live)
                live.textContent = text
              })
              pendingFrames.set(live, frame)
            } else {
              live.textContent = text
            }
          }
        }
      } else {
        note.textContent = ''
        note.hidden = true
        field.removeAttribute('aria-invalid')
        if (others.length > 0) field.setAttribute('aria-describedby', others.join(' '))
        else field.removeAttribute('aria-describedby')
        if (live) {
          cancelPendingFrame(live)
          live.textContent = ''
        }
      }
      return text
    }

    /** The list at the top: every field that is still wrong, in page order. */
    const collect = (): Problem[] =>
      fields().flatMap((field) => {
        const text = messages(field.name, field.validity, field.validationMessage)
        return text ? [{ id: field.id, text }] : []
      })

    const onInvalid = (event: Event) => {
      const field = event.target as Checked
      if (!field.matches?.(CHECKED)) return
      event.preventDefault()
      touched.add(field)
      // Do not announce per-field alerts on submit: the focused error summary announces once.
      mark(field, { announce: false })
      // One list per attempt: every `invalid` of one Send fires before this timer runs.
      if (batch === null) {
        setRefusal(null)
        // The robot check had the button on "Sending…" and a field was broken meanwhile: nothing went.
        // Never during a real send (`sending`), or a second copy could go.
        if (!sending && button?.hasAttribute('aria-disabled')) onReset()
        shake()
        batch = window.setTimeout(() => {
          batch = null
          focusList.current = true
          setProblems(collect())
        }, 0)
      }
    }

    const onInput = (event: Event) => {
      const field = event.target as Checked
      if (!field.matches?.(CHECKED)) return
      touched.add(field)
      if (field === phoneField) lastAutoPrefix = ''
      syncFieldValidity(field)
      // Corrections are acknowledged at once; new complaints wait for the field to be left.
      if (field.getAttribute('aria-invalid') === 'true' && field.validity.valid) {
        mark(field, { announce: false })
        setProblems((open) => (open.length > 0 ? collect() : open))
      }
    }

    /** One field's sentence again, and the list again if it is showing. */
    const refresh = (field: Checked, options?: { announce?: boolean }) => {
      mark(field, options)
      setProblems((open) => (open.length > 0 ? collect() : open))
    }

    const onLeave = (event: Event) => {
      const field = event.target as Checked
      if (!field.matches?.(CHECKED) || !touched.has(field)) return
      syncFieldValidity(field)
      // Clicking Send blurs the focused field on mousedown; showing its inline error here shifts
      // the button down before mouseup in Firefox, swallowing the click. Submit's `invalid` runs next.
      if ((event as FocusEvent).relatedTarget === button) return
      refresh(field, { announce: true })
    }

    /*
     * ⚠️ THE FILE PICKER DECIDES TWICE, AND BOTH ANSWERS ARRIVE AFTER `change` REACHES THIS FORM.
     * Its count-and-size check runs in React's own `change` handler, which sits at the page's
     * root, ABOVE this form — so this listener runs first and would read the previous pick; a
     * zero timer waits for it. Its byte check finishes later still and announces itself with
     * `inquiry-checked` (FilePicker.tsx). Without both, a corrected pick left the list showing
     * the old file's refusal (caught by `e2e/inquiry.spec.ts` on 2026-10-01).
     */
    const onChange = (event: Event) => {
      const field = event.target as Checked
      if (field.type === 'radio') {
        syncNeeded()
        // A sentence already showing goes when its need goes; a new one waits for Send or a leave.
        for (const box of needed()) {
          syncNonBlankValidity(box)
          if (box.getAttribute('aria-invalid') === 'true') refresh(box, { announce: false })
        }
        // Only a group's first answer carries `data-check` (CareersForm.tsx), so any answer clears it.
        const watched = fields().find(
          (each) => each.type === 'radio' && each.name === field.name && each !== field,
        )
        if (watched?.getAttribute('aria-invalid') === 'true') refresh(watched, { announce: false })
      }
      if (field.matches?.(CHECKED) && field.type === 'file') {
        touched.add(field)
        window.setTimeout(() => refresh(field, { announce: false }), 0)
      }
    }
    const onChecked = (event: Event) => {
      const field = event.target as Checked
      if (field.matches?.(CHECKED)) refresh(field, { announce: false })
    }

    const label = button?.textContent ?? ''
    const ready = () => {
      sending = false
      if (button) {
        button.textContent = label
        button.removeAttribute('aria-disabled')
      }
    }

    /*
     * ⚠️ THE UPLOAD'S PROGRESS (2026-10-14). A buyer on a phone sent two tech packs (over 12 MB)
     * and watched "Sending…" for about 100 seconds with nothing moving (PostHog replay,
     * 2026-10-08); NN/g: past 10 seconds, show how much is done, or people press again or leave.
     * A plain post cannot report progress, so WITH FILES ATTACHED the page sends the form itself
     * with `XMLHttpRequest` (the one browser API with upload progress) and the route answers with
     * the result's address as data (`lib/formResult.ts`), which the page then opens — the same
     * panel, focus and count as the plain post. Without files, or without scripting, the form
     * posts exactly as before.
     *
     * Plain DOM, not React, like the button above: a browser translating the page replaces text
     * nodes, and React removing one it no longer finds is what crashed a garment page
     * (facebook/react#11538). `textContent` replaces the whole text and cannot be stranded.
     */
    const progress = document.createElement('div')
    progress.className = 'form-progress'
    progress.hidden = true
    const bar = document.createElement('progress')
    bar.className = 'form-progress__bar'
    bar.max = 100
    // The words beside it say the same; a screen reader hears them from `said`, by the quarter.
    bar.setAttribute('aria-hidden', 'true')
    const line = document.createElement('p')
    line.setAttribute('aria-hidden', 'true')
    const said = document.createElement('p')
    said.className = 'visually-hidden'
    said.setAttribute('role', 'status')
    // `replaceChildren` / `insertBefore`, not `append` / `after`: this package also loads the
    // Workers types, whose HTMLRewriter `Element` redeclares those two and shadows the DOM's.
    progress.replaceChildren(bar, line, said)
    const below = button?.closest('.site-actions') ?? button
    below?.parentNode?.insertBefore(progress, below.nextSibling)

    const attachedBytes = () =>
      [...form.querySelectorAll<HTMLInputElement>('input[type="file"]')]
        .flatMap((input) => [...(input.files ?? [])])
        .reduce((sum, file) => sum + file.size, 0)

    const upload = (bytes: number) => {
      let quarter = -1
      let arrived = false
      const hasFiles = bytes > 0
      progress.classList.remove('form-notice', 'form-notice--bad')
      progress.hidden = !hasFiles
      bar.hidden = !hasFiles
      const show = (loaded: number, total: number) => {
        const percent = uploadPercent(loaded, total)
        bar.value = percent
        line.textContent = words.progress(loaded, total)
        if (announcedQuarter(percent) !== quarter) {
          quarter = announcedQuarter(percent)
          said.textContent = line.textContent
        }
      }
      const fail = () => {
        ready()
        progress.hidden = false
        bar.hidden = true
        progress.classList.add('form-notice', 'form-notice--bad')
        // Once every byte is in, the server may well have stored it: never invite a second copy.
        line.textContent = arrived ? words.unconfirmed : words.dropped
        said.textContent = line.textContent
      }
      if (hasFiles) show(0, bytes)

      const xhr = new XMLHttpRequest()
      // Silence has an end (24 Dec 2026): with no limit a dead connection left "Sending…" for good.
      let silence = 0
      const heard = () => {
        window.clearTimeout(silence)
        silence = window.setTimeout(() => xhr.abort(), SEND_SILENCE_MS)
      }
      xhr.addEventListener('loadend', () => window.clearTimeout(silence))
      xhr.open('POST', form.action)
      xhr.setRequestHeader(PROGRESS_HEADER, '1')
      xhr.responseType = 'json'
      if (hasFiles) {
        xhr.upload.addEventListener('progress', (event) => {
          heard()
          show(event.loaded, event.lengthComputable ? event.total : bytes)
        })
      }
      xhr.upload.addEventListener('load', () => {
        heard()
        arrived = true
        if (!hasFiles) return
        bar.value = 100
        line.textContent = words.finishing
        said.textContent = words.finishing
      })
      xhr.addEventListener('load', () => {
        arrived = true
        const to = (xhr.response as { to?: unknown } | null)?.to
        // Only an address on this site, never a protocol-relative one: `//elsewhere.example`.
        if (xhr.status === 200 && typeof to === 'string' && /^\/(?!\/)/.test(to)) {
          const target = new URL(to, window.location.origin)
          if (target.searchParams.has('sent')) {
            window.location.assign(to)
            return
          }
          if (target.searchParams.has('error')) {
            ready()
            progress.hidden = true
            const query = {
              error: target.searchParams.get('error') ?? undefined,
              reason: target.searchParams.get('reason') ?? undefined,
              fields: target.searchParams.getAll('fields'),
            }
            const notice =
              which === 'careers'
                ? (() => {
                    const english = careersNotice(query)
                    return english && ru
                      ? { ...english, text: careersMessageRu(english.text) }
                      : english
                  })()
                : ru
                  ? inquiryNoticeRu(query)
                  : inquiryNotice(query)
            const problemId = which === 'careers' ? 'application-problem' : 'inquiry-problem'
            const existing = document.getElementById(problemId)
            if (existing && !form.contains(existing)) existing.hidden = true
            if (query.error === 'invalid') {
              if (which === 'careers') {
                for (const key of allowlistedFieldKeys(query.fields, CAREERS_FIELD_IDS)) {
                  document
                    .getElementById(CAREERS_FIELD_IDS[key])
                    ?.setAttribute('aria-invalid', 'true')
                }
              } else {
                for (const key of allowlistedFieldKeys(query.fields, INQUIRY_FIELD_IDS)) {
                  document
                    .getElementById(INQUIRY_FIELD_IDS[key])
                    ?.setAttribute('aria-invalid', 'true')
                }
              }
            }
            setProblems([])
            if (notice) {
              refusalSeq.current += 1
              setRefusal({ text: notice.text, seq: refusalSeq.current })
            }
            form.dispatchEvent(new CustomEvent('inquiry-refused'))
            return
          }
          window.location.assign(to)
          return
        }
        fail()
      })
      xhr.addEventListener('error', fail)
      xhr.addEventListener('abort', fail)
      xhr.addEventListener('timeout', fail)
      heard()
      xhr.send(new FormData(form))
    }

    const onTurnstileWait = () => {
      if (sending) return
      setRefusal(null)
      setProblems([])
      if (button) {
        button.textContent = words.sending
        button.setAttribute('aria-disabled', 'true')
      }
      progress.classList.remove('form-notice', 'form-notice--bad')
      progress.hidden = false
      bar.hidden = true
      line.textContent = words.verifying
      said.textContent = words.verifying
    }
    const onReset = () => {
      ready()
      progress.hidden = true
      line.textContent = ''
      said.textContent = ''
    }
    const onSubmit = (event: SubmitEvent) => {
      if (sending) {
        event.preventDefault()
        return
      }
      sending = true
      setRefusal(null)
      setProblems([])
      if (button) {
        button.textContent = words.sending
        button.setAttribute('aria-disabled', 'true')
      }
      const bytes = attachedBytes()
      if (typeof XMLHttpRequest === 'function') {
        event.preventDefault()
        upload(bytes)
      }
    }
    // Back from the result page restores the form from the page cache: make it usable again.
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      ready()
      progress.hidden = true
    }

    form.addEventListener('invalid', onInvalid, true)
    form.addEventListener('input', onInput)
    form.addEventListener('focusout', onLeave)
    form.addEventListener('change', onChange)
    form.addEventListener('inquiry-checked', onChecked)
    form.addEventListener('inquiry-turnstile-wait', onTurnstileWait)
    form.addEventListener('inquiry-reset', onReset)
    form.addEventListener('submit', onSubmit)
    form.addEventListener('input', onCountry)
    form.addEventListener('change', onCountry)
    button?.addEventListener('animationend', onShaken)
    window.addEventListener('pageshow', onShow)
    return () => {
      if (batch !== null) window.clearTimeout(batch)
      for (const frame of pendingFrames.values()) window.cancelAnimationFrame(frame)
      pendingFrames.clear()
      progress.remove()
      delete form.dataset.enhanced
      form.removeEventListener('input', onCountry)
      form.removeEventListener('change', onCountry)
      button?.removeEventListener('animationend', onShaken)
      form.removeEventListener('invalid', onInvalid, true)
      form.removeEventListener('input', onInput)
      form.removeEventListener('focusout', onLeave)
      form.removeEventListener('change', onChange)
      form.removeEventListener('inquiry-checked', onChecked)
      form.removeEventListener('inquiry-turnstile-wait', onTurnstileWait)
      form.removeEventListener('inquiry-reset', onReset)
      form.removeEventListener('submit', onSubmit)
      window.removeEventListener('pageshow', onShow)
    }
  }, [messages, ru, which, words])

  useEffect(() => {
    if (focusList.current && problems.length > 0) list.current?.focus()
    focusList.current = false
  }, [problems])

  useEffect(() => {
    if (!refusal) return
    const box = refusalBox.current
    if (!box) return
    bringIntoView(box)
    box.focus({ preventScroll: true })
  }, [refusal])

  return (
    <div ref={anchor} className="inquiry-summary-slot">
      {refusal ? (
        <div
          ref={refusalBox}
          id={which === 'careers' ? 'application-problem' : 'inquiry-problem'}
          className="form-notice form-notice--bad"
          role="alert"
          tabIndex={-1}
        >
          {refusal.text}
        </div>
      ) : null}
      {problems.length > 0 ? (
        <div
          ref={list}
          className="form-notice form-notice--bad inquiry-summary"
          role="alert"
          tabIndex={-1}
          aria-labelledby="inquiry-summary-title"
        >
          <p className="inquiry-summary__title" id="inquiry-summary-title">
            {words.summary}
          </p>
          <ul className="inquiry-summary__list">
            {problems.map((problem) => (
              <li key={problem.id}>
                <a
                  href={`#${problem.id}`}
                  onClick={(event) => {
                    // A link to an input scrolls to it in every browser but focuses it in few.
                    // Most fields use sibling `<label htmlFor>` rather than wrapping labels (and
                    // `#inquiry-files` is visually hidden behind its drop-zone label), so fall back
                    // from the field wrapper / wrapping label to `labels?.[0]` and finally the field.
                    event.preventDefault()
                    const field = document.getElementById(problem.id)
                    if (!field) return
                    const scrollTarget =
                      field.closest('.inquiry-form__field, .inquiry-form__own, label') ??
                      (field as HTMLInputElement | HTMLTextAreaElement).labels?.[0] ??
                      field
                    bringIntoView(scrollTarget)
                    field.focus({ preventScroll: true })
                  }}
                >
                  {problem.text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
