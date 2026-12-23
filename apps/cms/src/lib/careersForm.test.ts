import { describe, expect, it } from 'vitest'
import {
  CV_HELP,
  OLD_WORD_FILE,
  careersFieldError,
  careersNotice,
  PHONE_HELP,
  pickedCvProblem,
  PRIVACY_LINE,
  RECEIVED_TEXT,
  SEND_ANOTHER_APPLICATION,
  SEND_APPLICATION,
} from './careersForm'
import { CV_HELP_RU, careersMessageRu, OLD_WORD_FILE_RU, pickedCvProblemRu } from './careersForm.ru'

/**
 * The careers form's words (owner-approved 2026-10-07, drafts/careers-form-words.md and
 * drafts/privacy-job-applications.md). Every sentence the form can show is pinned here, so a
 * word changed without the owner's yes fails a test.
 */

const ok = {
  valid: true,
  valueMissing: false,
  typeMismatch: false,
  patternMismatch: false,
  customError: false,
}
const missing = { ...ok, valid: false, valueMissing: true }

describe('the approved fixed words', () => {
  it('button, help lines, received text and privacy line', () => {
    expect(SEND_APPLICATION).toBe('Send application')
    expect(PHONE_HELP).toBe('We will call you on this number.')
    // "Word (.docx)": an old .doc is refused (2026-10-22), so the line names what is taken.
    expect(CV_HELP).toBe('Needed for office roles. PDF, Word (.docx), JPG or PNG, up to 10 MB.')
    expect(RECEIVED_TEXT).toBe(
      'Thank you — your application is with our HR team. We keep good candidates on file for future openings.',
    )
    expect(SEND_ANOTHER_APPLICATION).toBe('Send another application')
    expect(PRIVACY_LINE).toBe(
      'We keep your application for up to 12 months, then delete it. See our privacy notice.',
    )
  })
})

describe('a box left wrong', () => {
  it('says what to do, in the box’s own words', () => {
    expect(careersFieldError('name', missing)).toBe('Enter your name.')
    expect(careersFieldError('phone', missing)).toBe('Enter a phone number we can call.')
    expect(careersFieldError('role', missing)).toBe('Choose what you do.')
    expect(careersFieldError('roleOther', missing)).toBe('Tell us what you do.')
    expect(careersFieldError('phone', { ...ok, valid: false, patternMismatch: true })).toBe(
      'Enter a phone number with its country code, like +92 300 1234567.',
    )
    // Out of range, a fraction or letters: the browser's own flags for a number box differ.
    expect(careersFieldError('years', { ...ok, valid: false })).toBe(
      'Enter your years of experience as a whole number, 0 to 60.',
    )
    expect(careersFieldError('years', ok)).toBeNull()
    expect(careersFieldError('email', { ...ok, valid: false, typeMismatch: true })).toBe(
      'Enter an email address like name@company.com.',
    )
  })

  it('handles customError from client validity sync using the approved words', () => {
    const custom = { ...ok, valid: false, customError: true }
    expect(careersFieldError('name', custom)).toBe('Enter your name.')
    expect(careersFieldError('roleOther', custom)).toBe('Tell us what you do.')
    expect(careersFieldError('phone', custom)).toBe(
      'Enter a phone number with its country code, like +92 300 1234567.',
    )
    expect(careersFieldError('email', custom)).toBe('Enter an email address like name@company.com.')
  })

  it('says nothing about a box that is fine, and passes the CV’s own words through', () => {
    expect(careersFieldError('name', ok)).toBeNull()
    expect(careersFieldError('cv', { ...ok, valid: false }, 'Choose one file only.')).toBe(
      'Choose one file only.',
    )
  })
})

describe('the CV, checked before it is sent', () => {
  const pdf = new File(
    [
      new TextEncoder().encode(
        '%PDF-1.7\n1 0 obj<<>>endobj\nxref\n0 1\ntrailer<<>>\nstartxref\n9\n%%EOF\n',
      ),
    ],
    'cv.pdf',
  )

  it('accepts one good file, and no file', async () => {
    expect(await pickedCvProblem([pdf])).toBeNull()
    expect(await pickedCvProblem([])).toBeNull()
  })

  it('refuses two files, a big file, a wrong kind and an empty file in the approved words', async () => {
    expect(await pickedCvProblem([pdf, pdf])).toBe('Choose one file only.')
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'cv.pdf')
    expect(await pickedCvProblem([big])).toBe(
      'Your CV is 11.0 MB. Up to 10 MB can be attached — please send a smaller file.',
    )
    expect(await pickedCvProblem([new File([new Uint8Array([0x4d, 0x5a])], 'cv.pdf')])).toBe(
      '“cv.pdf” is not a kind we accept, or its contents do not match its name. We accept PDF, Word (.docx), JPG or PNG. Older Word file (.doc)? Save it as PDF first.',
    )
    expect(await pickedCvProblem([new File([], 'cv.pdf')])).toBe(
      '“cv.pdf” is empty — please choose it again.',
    )
  })
})

describe('what the page says after "Send application"', () => {
  const NOT_SENT = 'Your application has not been sent.'

  it('thanks the applicant when it was received', () => {
    expect(careersNotice({ sent: '1' })).toEqual({ kind: 'ok', text: RECEIVED_TEXT })
  })

  it('names each refusal by its code, never by a value from the address', () => {
    expect(careersNotice({ error: 'invalid' })?.text).toBe(
      `${NOT_SENT} Something in the form was not filled in. Please check and send again.`,
    )
    expect(careersNotice({ error: 'files', reason: 'too-many' })?.text).toBe(
      `${NOT_SENT} Choose one file only.`,
    )
    // After sending, only a CODE comes back (no file name, no size), so the approved lines'
    // placeholders are filled with "Your CV" and the sentence that needs the size is left out.
    expect(careersNotice({ error: 'files', reason: 'type' })?.text).toBe(
      `${NOT_SENT} Your CV is not a kind we accept, or its contents do not match its name. We accept PDF, Word (.docx), JPG or PNG. Older Word file (.doc)? Save it as PDF first.`,
    )
    expect(careersNotice({ error: 'files', reason: 'too-big' })?.text).toBe(
      `${NOT_SENT} Up to 10 MB can be attached — please send a smaller file.`,
    )
    expect(careersNotice({ error: 'files', reason: 'empty' })?.text).toBe(
      `${NOT_SENT} Your CV is empty — please choose it again.`,
    )
    expect(careersNotice({ error: 'too-many' })?.text).toBe(
      'That is several applications in a short time. Please wait a few minutes and try again.',
    )
    expect(careersNotice({ error: 'storage' })?.text).toBe(
      'We could not save your application — please try again later, or write to us at the address below.',
    )
    // An address anyone can type: an unknown code gets the general line, never itself.
    expect(careersNotice({ error: '<script>' })?.text).toContain(NOT_SENT)
    expect(careersNotice({ error: '<script>' })?.text).not.toContain('<script>')
    expect(careersNotice({})).toBeNull()
  })
})

/*
 * An old Word file (.doc) stays refused (owner, 17 Dec 2026: .doc files can carry macros), so the
 * applicant is told the way through: save it as PDF. Hateem chose the words that day ("Short
 * question"). What would have to break: the line leaves the help text or the refusal, or the
 * Russian page loses it (its server notice is looked up by the EXACT English, so changing the
 * English without the key shows English on /ru/careers).
 */
describe('an older Word file (.doc) is told to become a PDF', () => {
  // A real .doc starts with the Office "compound file" signature, D0 CF 11 E0 A1 B1 1A E1.
  const doc = new File(
    [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0])],
    'cv.doc',
    { type: 'application/msword' },
  )

  it('in the approved words, English and Russian', () => {
    expect(OLD_WORD_FILE).toBe('Older Word file (.doc)? Save it as PDF first.')
    expect(OLD_WORD_FILE_RU).toBe('Старый файл Word (.doc)? Сначала сохраните его в PDF.')
    // The help line itself is unchanged; the .doc line is drawn under it (CvPicker.tsx).
    expect(CV_HELP_RU).toBe(
      'Нужно для офисных должностей. PDF, Word (.docx), JPG или PNG, до 10 МБ.',
    )
  })

  it('a picked .doc is refused with the way through, in both languages', async () => {
    expect(await pickedCvProblem([doc])).toBe(
      `“cv.doc” is not a kind we accept, or its contents do not match its name. We accept PDF, Word (.docx), JPG or PNG. ${OLD_WORD_FILE}`,
    )
    expect(await pickedCvProblemRu([doc])).toBe(
      `Мы не принимаем файлы такого типа, или содержимое «cv.doc» не соответствует названию файла. Мы принимаем PDF, Word (.docx), JPG или PNG. ${OLD_WORD_FILE_RU}`,
    )
  })

  it('the refusal after sending says it too, and in Russian on /ru/careers', () => {
    const english = careersNotice({ error: 'files', reason: 'type' })?.text ?? ''
    expect(english.endsWith(OLD_WORD_FILE)).toBe(true)
    expect(careersMessageRu(english)).toBe(
      `Ваша заявка не отправлена. Мы не принимаем файлы такого типа, или содержимое резюме не соответствует названию файла. Мы принимаем PDF, Word (.docx), JPG или PNG. ${OLD_WORD_FILE_RU}`,
    )
  })
})
