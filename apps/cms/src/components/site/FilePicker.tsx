'use client'

import { useEffect, useRef, useState } from 'react'
import { bringIntoView } from '../../lib/bringIntoView'
import { formatBytes, MAX_FILES, MAX_TOTAL_BYTES } from '../../lib/inquiryFiles'
import { INQUIRY_FILE_ACCEPT } from '../../lib/inquiryFileTypes'
import { useLocale } from '../../lib/i18n/uiClient'
import {
  FILE_BOX_NOTE,
  FILE_FIELD_LABEL,
  fileRemovedStatus,
  pickedFileProblem,
  pickProblem,
} from '../../lib/inquiryForm'
import {
  FILE_BOX_NOTE_RU,
  FILE_FIELD_LABEL_RU,
  fileRemovedStatusRu,
  formatBytesRu,
  pickedFileProblemRu,
  pickProblemRu,
} from '../../lib/inquiryForm.ru'
import { FieldError } from './FieldError'

/**
 * The contact form's file field (owner, 2026-09-29: up to 5 files, 25 MB in total).
 *
 * ⚠️ A PLAIN `<input type="file">` FIRST. Without scripting it uploads as part of the one form
 * post, and the note under it is server-rendered, so the limits are known before anything is
 * picked. The script adds the list of what was chosen and stops a pick the server would refuse,
 * through `setCustomValidity` — so the browser's own validation blocks the send, exactly as it
 * does for an empty required field, and the buyer never waits on a 25 MB upload to be told no.
 *
 * ⚠️ IT READS EACH FILE'S FIRST BYTES TOO, with the server's own check (`pickedFileProblem`),
 * because a refusal after the upload cost the buyer their typed message. The count and size
 * answer at once; the byte check follows a moment later, and only the LATEST pick's answer is
 * applied, so a slow read of an earlier pick cannot clear or block a newer one.
 *
 * ⚠️ A PLACE TO DROP FILES, AND EACH ONE CAN BE TAKEN OFF AGAIN (polish D7 and X6, 2026-10-05).
 * The browser's grey "Choose Files / No file chosen" was one of the two plain grey controls left
 * on the site. The area is the input's own <label>, so pressing it opens the picker as the button
 * did; the input stays in the page, focusable and named, and goes out of sight only once the
 * form's script has run (`[data-enhanced]`, site.css), so without scripting the plain control
 * still shows. A drop, or a × on one file, rebuilds the input's own file list (MDN, "File drag
 * and drop", 22 Aug 2026) and fires `change`, so every check above runs exactly as for a pick.
 *
 * ⚠️ THE SERVER STILL DECIDES. `checkFiles` in the route re-checks everything.
 */
/** A mouse or trackpad that hovers: where dragging a file onto a page is something people do. */
const FINE_POINTER = '(hover: hover) and (pointer: fine)'

export function FilePicker() {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const pendingFocus = useRef<number | null>(null)
  const [chosen, setChosen] = useState<{ name: string; size: number }[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [over, setOver] = useState(false)
  const latest = useRef(0)
  const alert = useRef<HTMLParagraphElement>(null)
  /** What is attached now. The browser empties the field on every pick, so the last list is kept here. */
  const attached = useRef<File[]>([])
  const placing = useRef(false)

  // "Send another inquiry" empties the form: nothing kept here may come back with the next pick.
  useEffect(() => {
    const form = input.current?.form
    const forget = () => {
      attached.current = []
      setChosen([])
      setProblem(null)
      input.current?.setCustomValidity('')
    }
    form?.addEventListener('reset', forget)
    return () => form?.removeEventListener('reset', forget)
  }, [])

  // A refusal is shown where the visitor can see it, not under the screen's edge (audit 28 Nov).
  useEffect(() => {
    if (problem) bringIntoView(alert.current)
  }, [problem])

  // Post-commit focus handoff after removing an attached file (WCAG 2.2 SC 2.4.3 / Technique G59):
  // removing a list item unmounts its focused button, so focus moves to the next remaining remove
  // button (or the last one when the tail item was removed), or back to `#inquiry-files` once empty.
  useEffect(() => {
    const targetIndex = pendingFocus.current
    if (targetIndex === null) return
    pendingFocus.current = null
    if (chosen.length === 0) {
      input.current?.focus()
      return
    }
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('.inquiry-files__remove')
    const next = buttons?.[Math.min(targetIndex, chosen.length - 1)]
    if (next) next.focus()
    else input.current?.focus()
  }, [chosen])

  /** Put these files in the input, as a pick would, and let every check see the change. */
  const place = (files: readonly File[]) => {
    const field = input.current
    if (!field) return
    const data = new DataTransfer()
    for (const file of files) data.items.add(file)
    field.files = data.files
    placing.current = true
    field.dispatchEvent(new Event('change', { bubbles: true }))
    placing.current = false
  }

  /**
   * ⚠️ A SECOND PICK ADDS TO THE FIRST, AS A DROP ALWAYS DID (22 Dec 2026): it used to replace it
   * without a word, and a phone, which cannot drop, had no way to attach files from two folders. A
   * file already refused gives way to the new pick; a cancelled pick changes nothing.
   */
  const add = async (picked: readonly File[]) => {
    const before = attached.current
    const refused = problem
      ? await Promise.all(before.map((file) => pickedFileProblem([file])))
      : []
    const kept = before.filter((_, index) => !refused[index])
    const isKept = (file: File) =>
      kept.some(
        (one) =>
          one.name === file.name &&
          one.size === file.size &&
          one.lastModified === file.lastModified,
      )
    place([...kept, ...picked.filter((file) => !isKept(file))])
  }

  /*
   * A file dropped beside the area must not make the browser leave the page to open it (MDN): the
   * whole window takes a file drag while this form is on show, and only the area adds the files.
   */
  useEffect(() => {
    const hold = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    window.addEventListener('dragover', hold)
    window.addEventListener('drop', hold)
    return () => {
      window.removeEventListener('dragover', hold)
      window.removeEventListener('drop', hold)
    }
  }, [])

  /*
   * ⚠️ "DROP … HERE" ONLY WHERE A FILE CAN BE DROPPED (WEB-09, audit 29 Nov 2026). A phone cannot drag
   * a file onto a page, and the old words told every phone visitor to. The server draws the words that
   * are true everywhere ("Add … / choose files"); a mouse-and-keyboard computer, where dragging is
   * normal, is told it may drop once the script has run. The area takes a drop either way.
   */
  const [canDrop, setCanDrop] = useState(false)
  useEffect(() => {
    setCanDrop(window.matchMedia(FINE_POINTER).matches)
  }, [])

  return (
    <div className="inquiry-form__field">
      <span className="inquiry-form__label" aria-hidden="true">
        {ru ? FILE_FIELD_LABEL_RU : FILE_FIELD_LABEL}
      </span>
      <input
        ref={input}
        className="inquiry-form__input inquiry-form__file"
        // The id is where the form's list of mistakes links to; `data-check` puts this field
        // in that list (InquiryFormEnhancer.tsx), with the explanation shown just below.
        id="inquiry-files"
        data-check
        type="file"
        name="files"
        multiple
        accept={INQUIRY_FILE_ACCEPT}
        aria-describedby="inquiry-files-note"
        // Named by the drop area's words, which are hidden from screen readers so they are read
        // once, on the field (visual audit, 17 Dec 2026; ContactPage.tsx says why).
        aria-labelledby="inquiry-files-drop"
        onChange={(event) => {
          const field = event.currentTarget
          const picked = [...(field.files ?? [])]
          if (!placing.current && attached.current.length > 0) {
            void add(picked)
            return
          }
          attached.current = picked
          const files = picked.map(({ name, size }) => ({ name, size }))
          const pick = ++latest.current
          // Clear prior removal status on non-removal picks or drops so re-attaching and removing
          // an identically named file triggers a fresh live-region mutation.
          if (pendingFocus.current === null) setStatus('')
          const found = (ru ? pickProblemRu : pickProblem)(files)
          field.setCustomValidity(found ?? '')
          setChosen(files)
          setProblem(found)
          if (found) return
          void (ru ? pickedFileProblemRu : pickedFileProblem)(picked).then((late) => {
            if (pick !== latest.current) return
            field.setCustomValidity(late ?? '')
            setProblem(late)
            // The form's list of mistakes listens for this (InquiryFormEnhancer.tsx).
            field.dispatchEvent(new Event('inquiry-checked', { bubbles: true }))
          })
        }}
      />
      <label
        className="inquiry-form__drop"
        htmlFor="inquiry-files"
        id="inquiry-files-drop"
        aria-hidden="true"
        data-over={over ? '' : undefined}
        onClick={(event) => {
          // Open the native picker directly on tap/click so mobile browsers do not rely on
          // forwarding a tap onto the visually hidden 1x1px input (PostHog mobile dead-click fix).
          event.preventDefault()
          input.current?.click()
        }}
        onDragEnter={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          const dropped = [...(event.dataTransfer?.files ?? [])]
          if (dropped.length === 0) return
          place([...(input.current?.files ?? []), ...dropped])
        }}
      >
        {ru ? (
          <>
            <b className="inquiry-form__drop-title">
              {canDrop ? 'Перетащите сюда эскизы, ТЗ или фото' : 'Добавьте эскизы, ТЗ или фото'}
            </b>
            <span className="inquiry-form__drop-line">
              {canDrop ? 'или ' : ''}
              <u>выберите файлы</u> · до {MAX_FILES} файлов, всего до{' '}
              {MAX_TOTAL_BYTES / (1024 * 1024)} МБ
            </span>
          </>
        ) : (
          <>
            <b className="inquiry-form__drop-title">
              {canDrop
                ? 'Drop sketches, tech packs or photos here'
                : 'Add sketches, tech packs or photos'}
            </b>
            <span className="inquiry-form__drop-line">
              {canDrop ? 'or ' : ''}
              <u>{canDrop ? 'choose files' : 'Choose files'}</u> · up to {MAX_FILES} files,{' '}
              {MAX_TOTAL_BYTES / (1024 * 1024)} MB in total
            </span>
          </>
        )}
      </label>
      <p className="inquiry-form__note" id="inquiry-files-note">
        {ru ? FILE_BOX_NOTE_RU : FILE_BOX_NOTE}
      </p>
      {chosen.length > 0 ? (
        <ul ref={list} className="inquiry-files">
          {chosen.map((file, index) => (
            // Two files may share a name; the position is what tells them apart.
            // biome-ignore lint/suspicious/noArrayIndexKey: the list is replaced whole on each pick
            <li key={`${index}-${file.name}`} className="inquiry-files__item">
              <span className="inquiry-files__name">{file.name}</span>
              <span className="inquiry-files__size">
                {ru ? formatBytesRu(file.size) : formatBytes(file.size)}
              </span>
              <button
                type="button"
                className="inquiry-files__remove"
                aria-label={ru ? `Удалить ${file.name}` : `Remove ${file.name}`}
                onClick={() => {
                  const field = input.current
                  if (!field) return
                  const files = [...(field.files ?? [])]
                  const removed = files[index]
                  files.splice(index, 1)
                  pendingFocus.current = index
                  setStatus(
                    removed
                      ? (ru ? fileRemovedStatusRu : fileRemovedStatus)(removed.name, files.length)
                      : '',
                  )
                  place(files)
                }}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <span className="visually-hidden" role="status" aria-atomic="true" data-file-picker-status="">
        {status}
      </span>
      <FieldError
        id="inquiry-files-error"
        message={problem}
        politeness="assertive"
        className={problem ? 'form-notice form-notice--bad' : 'inquiry-form__error'}
        ref={alert}
      />
    </div>
  )
}
