import { describe, expect, it } from 'vitest'
import { FACTS, STANDARD_MINIMUM, WHAT_WE_MAKE } from './companyFacts'
import { FOOTBALL_KIT_MINIMUM } from './footballKit'
import {
  announcedQuarter,
  BUYER_PAGE_FAMILY_SLUGS,
  CONTACT_INQUIRY_HREF,
  contactInquiryHref,
  FAMILY_INQUIRY_STARTERS,
  FAMILY_PRODUCT_CATEGORIES,
  FILE_BOX_NOTE,
  FILE_FIELD_LABEL,
  familyFromHash,
  familyInquiryHref,
  familyProductCategoryFromHash,
  familyStarterFromHash,
  fieldError,
  fileRemovedStatus,
  inquiryAdminUrl,
  inquiryNotice,
  isContactPath,
  linkedSubjectId,
  MESSAGE_FIELD_NOTE,
  NEED_US_SOONER,
  PHONE_FIELD_NOTE,
  pickedFileProblem,
  pickProblem,
  PRODUCT_CATEGORIES,
  QUANTITY_TIERS,
  RECEIVED_HEADING,
  SEND_ANOTHER,
  REQUIRED_KEY,
  SENDING_LABEL,
  SUBJECT_IDS,
  SUBJECT_OTHER_LABEL,
  SUBJECTS,
  subjectFromHash,
  subjectHref,
  SUMMARY_HEADING,
  TARGET_DELIVERIES,
  UPLOAD_DROPPED,
  UPLOAD_FINISHING,
  UPLOAD_UNCONFIRMED,
  uploadPercent,
  uploadProgressLabel,
} from './inquiryForm'
import { EMAIL_INPUT_PATTERN, LOOKS_LIKE_EMAIL } from './inquiry'
import { FAMILY_PAGES } from './familyPages'
import { MAX_FILES, MAX_TOTAL_BYTES } from './inquiryFiles'
import { INQUIRY_FILE_ACCEPT } from './inquiryFileTypes'
import {
  canonicalizeScopeValue,
  FAMILY_INQUIRY_STARTERS_RU,
  FILE_FIELD_LABEL_RU,
  familyProductCategoryFromHashRu,
  familyStarterFromHashRu,
  fieldErrorRu,
  fileRemovedStatusRu,
  inquiryNoticeRu,
  MESSAGE_FIELD_NOTE_RU,
  PHONE_FIELD_NOTE_RU,
  PRODUCT_CATEGORY_LABELS_RU,
  QUANTITY_TIER_LABELS_RU,
  TARGET_DELIVERY_LABELS_RU,
} from './inquiryForm.ru'

const MB = 1024 * 1024

const fine = {
  valid: true,
  valueMissing: false,
  typeMismatch: false,
  patternMismatch: false,
  customError: false,
}
const empty = { ...fine, valid: false, valueMissing: true }
const malformed = { ...fine, valid: false, typeMismatch: true }
const patternBad = { ...fine, valid: false, patternMismatch: true }
const customBad = { ...fine, valid: false, customError: true }

describe('the form says exactly the words the owner approved (W1–W10, D7)', () => {
  it('keeps each approved line word for word', () => {
    expect(SUMMARY_HEADING).toBe('Check these before sending:')
    expect(SENDING_LABEL).toBe('Sending…')
    // D7 v2, as the owner tried it in the report (3 Oct): "Got it." with a tick that draws itself.
    expect(RECEIVED_HEADING).toBe('Got it.')
    expect(SEND_ANOTHER).toBe('Send another inquiry')
    expect(NEED_US_SOONER).toBe('Need us sooner?')
  })

  it("marks the three needed boxes with a * and says so once, never writing 'optional' (Q17)", () => {
    expect(REQUIRED_KEY).toBe('Fields marked * are needed. Everything else helps us reply faster.')
    expect(REQUIRED_KEY).not.toMatch(/optional/i)
  })

  it('offers the six subjects the owner approved, the last opening a box of their own (Q15, Q43)', () => {
    expect([...SUBJECTS, SUBJECT_OTHER_LABEL]).toEqual([
      'Request a quote',
      'Develop a new product',
      'Samples',
      'Private label & branding',
      'Repeat or bulk order',
      'Something else…',
    ])
  })

  it('aligns quantity tiers, product categories, and delivery suggestions to company facts with full RU parity', () => {
    const firstOrderMin = FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value
    expect(QUANTITY_TIERS).toEqual([
      `Test run (${firstOrderMin} pcs)`,
      `${STANDARD_MINIMUM}-500 pcs`,
      '500-2,000 pcs',
      '2,000+ pcs',
      `Football kits (${FOOTBALL_KIT_MINIMUM}+)`,
    ])
    for (const category of PRODUCT_CATEGORIES) {
      expect(WHAT_WE_MAKE.toLowerCase()).toContain(category.toLowerCase())
    }
    expect(TARGET_DELIVERIES).toEqual(['4-6 weeks', '6-8 weeks', '2-3 months', 'Flexible'])
    expect(TARGET_DELIVERIES.join(' ')).not.toMatch(/21.?45\s*days/i)

    for (const tier of QUANTITY_TIERS) {
      expect(QUANTITY_TIER_LABELS_RU[tier]).toBeTruthy()
      expect(canonicalizeScopeValue('quantityTier', QUANTITY_TIER_LABELS_RU[tier])).toBe(tier)
    }
    for (const category of PRODUCT_CATEGORIES) {
      expect(PRODUCT_CATEGORY_LABELS_RU[category]).toBeTruthy()
      expect(canonicalizeScopeValue('productCategory', PRODUCT_CATEGORY_LABELS_RU[category])).toBe(
        category,
      )
    }
    for (const delivery of TARGET_DELIVERIES) {
      expect(TARGET_DELIVERY_LABELS_RU[delivery]).toBeTruthy()
      expect(canonicalizeScopeValue('targetDelivery', TARGET_DELIVERY_LABELS_RU[delivery])).toBe(
        delivery,
      )
    }
  })
})

describe('fieldError — the sentence under a wrongly filled field', () => {
  it('tells the buyer what to do for each required field left empty (W2, W3, W5)', () => {
    expect(fieldError('name', empty)).toBe('Enter your name.')
    expect(fieldError('email', empty)).toBe('Enter your email address.')
    expect(fieldError('message', empty)).toBe(
      'Tell us what you are making. One sentence is enough.',
    )
  })

  it('shows what a valid email looks like when one is mistyped (W4)', () => {
    expect(fieldError('email', malformed)).toBe('Enter an email address like name@company.com.')
    expect(fieldError('email', patternBad)).toBe('Enter an email address like name@company.com.')
    expect(fieldError('email', customBad)).toBe('Enter an email address like name@company.com.')
    expect(fieldErrorRu('email', malformed)).toBe('Укажите адрес в виде name@company.com.')
    expect(fieldErrorRu('email', patternBad)).toBe('Укажите адрес в виде name@company.com.')
    expect(fieldErrorRu('email', customBad)).toBe('Укажите адрес в виде name@company.com.')
  })

  it('gives phone format instructions when phone fails pattern or custom validation', () => {
    expect(fieldError('phone', empty)).toBe('Enter a phone number we can call or WhatsApp.')
    expect(fieldError('phone', patternBad)).toBe(
      'Enter a phone number with 7 to 15 digits, like +44 7700 900123.',
    )
    expect(fieldError('phone', customBad)).toBe(
      'Enter a phone number with 7 to 15 digits, like +44 7700 900123.',
    )
    expect(fieldErrorRu('phone', patternBad)).toBe(
      'Укажите номер телефона из 7–15 цифр, например +44 7700 900123.',
    )
    expect(fieldErrorRu('phone', customBad)).toBe(
      'Укажите номер телефона из 7–15 цифр, например +44 7700 900123.',
    )
  })

  it('treats whitespace-only name and message as missing in EN and RU', () => {
    expect(fieldError('name', patternBad)).toBe('Enter your name.')
    expect(fieldError('name', customBad)).toBe('Enter your name.')
    expect(fieldError('message', customBad)).toBe(
      'Tell us what you are making. One sentence is enough.',
    )
    expect(fieldErrorRu('name', patternBad)).toBe('Укажите имя.')
    expect(fieldErrorRu('name', customBad)).toBe('Укажите имя.')
    expect(fieldErrorRu('message', customBad)).toBe(
      'Расскажите, что вам нужно сшить. Достаточно одного предложения.',
    )
  })

  it('derives EMAIL_INPUT_PATTERN from LOOKS_LIKE_EMAIL so browser and server rules match', () => {
    const htmlPattern = new RegExp(`^(?:${EMAIL_INPUT_PATTERN})$`, 'v')
    const cases = [
      'dana@northfield.example',
      'dana+rfq@mail.northfield.co.uk',
      'ivan@почта.рф',
      'иван@mail.ru',
      'dana@mail.com.',
      ' dana@northfield.example ',
      'dana@localhost',
      'dana@',
      'not-an-email',
      '   ',
    ]
    for (const value of cases) {
      expect(htmlPattern.test(value), `pattern mismatch for ${JSON.stringify(value)}`).toBe(
        LOOKS_LIKE_EMAIL.test(value.trim()),
      )
    }
  })

  it("passes the file picker's own explanation through unchanged", () => {
    const refused = { ...fine, valid: false }
    expect(fieldError('files', refused, 'You chose 6 files.')).toBe('You chose 6 files.')
  })

  // NEGATIVE CONTROLS: a valid field, an optional field and an unknown failure say nothing.
  it('says nothing about a field that is fine, or one it has no words for', () => {
    expect(fieldError('name', fine)).toBeNull()
    expect(fieldError('email', fine)).toBeNull()
    expect(fieldError('company', empty)).toBeNull()
    expect(fieldError('files', { ...fine, valid: false })).toBeNull()
  })
})

describe('pickProblem — the file picker stops a pick the server would refuse', () => {
  it('says nothing about an acceptable pick', () => {
    expect(pickProblem([])).toBeNull()
    expect(pickProblem(Array.from({ length: MAX_FILES }, () => ({ size: MB })))).toBeNull()
    expect(pickProblem([{ size: MAX_TOTAL_BYTES }])).toBeNull()
  })

  it('refuses a sixth file and says how many can go', () => {
    const problem = pickProblem(Array.from({ length: MAX_FILES + 1 }, () => ({ size: 1 })))
    expect(problem).toMatch(/6 files/)
    expect(problem).toMatch(/up to 5/i)
  })

  it('refuses 25 MB and one byte, and offers the link route instead', () => {
    const problem = pickProblem([{ size: MAX_TOTAL_BYTES }, { size: 1 }])
    expect(problem).toMatch(/25 MB/)
    expect(problem).toMatch(/WeTransfer or Drive link/)
  })
})

describe('inquiryNotice — what the page says after a submission', () => {
  it('thanks the buyer when the inquiry was stored', () => {
    expect(inquiryNotice({ sent: '1' })).toEqual({
      kind: 'ok',
      text: 'Thank you. Your inquiry is with us. We reply within 24 hours.',
    })
  })

  it('shows nothing on a plain visit', () => {
    expect(inquiryNotice({})).toBeNull()
  })

  it('keeps the three messages the page already had', () => {
    expect(inquiryNotice({ error: 'too-many' })?.text).toMatch(/wait a few minutes/)
    expect(inquiryNotice({ error: 'storage' })?.text).toMatch(/could not save your message/)
    expect(inquiryNotice({ error: 'invalid' })?.text).toMatch(/was not filled in/)
  })

  it('says why the files were refused, and that the message was NOT sent', () => {
    for (const reason of ['too-many', 'too-big', 'type', 'empty', undefined]) {
      const notice = inquiryNotice({ error: 'files', reason })
      expect(notice?.kind).toBe('bad')
      expect(notice?.text, `reason ${reason}`).toMatch(/has not been sent/)
    }
    expect(inquiryNotice({ error: 'files', reason: 'too-big' })?.text).toMatch(/25 MB/)
    expect(inquiryNotice({ error: 'files', reason: 'type' })?.text).toMatch(/PDF/)
  })

  it('names allowlisted rejected fields in EN and RU on ?error=invalid', () => {
    expect(inquiryNotice({ error: 'invalid', fields: 'phone' })).toEqual({
      kind: 'bad',
      text: 'Your message has not been sent. Please check your phone number and send again.',
    })
    expect(inquiryNotice({ error: 'invalid', fields: 'email,phone,phone' })).toEqual({
      kind: 'bad',
      text: 'Your message has not been sent. Please check your email address and phone number and send again.',
    })
    expect(inquiryNotice({ error: 'invalid', fields: 'name,email,phone,message' })?.text).toBe(
      'Your message has not been sent. Please check your name, email address, phone number and message and send again.',
    )
    expect(inquiryNoticeRu({ error: 'invalid', fields: 'phone' })).toEqual({
      kind: 'bad',
      text: 'Сообщение не отправлено. Проверьте номер телефона, затем отправьте форму ещё раз.',
    })
    expect(inquiryNoticeRu({ error: 'invalid', fields: 'email,phone' })).toEqual({
      kind: 'bad',
      text: 'Сообщение не отправлено. Проверьте адрес электронной почты и номер телефона, затем отправьте форму ещё раз.',
    })
  })

  it('handles repeated fields query params arriving as string[] without throwing', () => {
    expect(inquiryNotice({ error: 'invalid', fields: ['email', 'phone'] })).toEqual({
      kind: 'bad',
      text: 'Your message has not been sent. Please check your email address and phone number and send again.',
    })
    expect(
      inquiryNotice({ error: 'invalid', fields: ['email,phone', 'phone', 'name'] })?.text,
    ).toBe(
      'Your message has not been sent. Please check your email address, phone number and name and send again.',
    )
    expect(inquiryNotice({ error: 'invalid', fields: ['<script>', 'phone'] })?.text).toBe(
      'Your message has not been sent. Please check your phone number and send again.',
    )
    expect(inquiryNoticeRu({ error: 'invalid', fields: ['email', 'phone'] })).toEqual({
      kind: 'bad',
      text: 'Сообщение не отправлено. Проверьте адрес электронной почты и номер телефона, затем отправьте форму ещё раз.',
    })
  })

  it('never echoes a query value back onto the page', () => {
    const hostile = '<script>alert(1)</script>'
    expect(inquiryNotice({ error: hostile })?.text).not.toContain('script')
    expect(inquiryNotice({ error: 'files', reason: hostile })?.text).not.toContain('script')
    expect(inquiryNotice({ error: 'invalid', fields: hostile })?.text).toBe(
      'Something in the form was not filled in. Please check and send again.',
    )
    expect(
      inquiryNotice({ error: 'invalid', fields: 'constructor,__proto__,toString' })?.text,
    ).toBe('Something in the form was not filled in. Please check and send again.')
    expect(inquiryNotice({ error: 'invalid', fields: `phone,${hostile}` })?.text).toBe(
      'Your message has not been sent. Please check your phone number and send again.',
    )
    expect(inquiryNoticeRu({ error: 'invalid', fields: hostile })?.text).toBe(
      'Одно из полей формы не заполнено. Проверьте форму и отправьте её ещё раз.',
    )
    expect(inquiryNoticeRu({ error: 'invalid', fields: `email,${hostile}` })?.text).toBe(
      'Сообщение не отправлено. Проверьте адрес электронной почты, затем отправьте форму ещё раз.',
    )
  })
})

describe('inquiryAdminUrl — the link in the notification email', () => {
  it('opens the inquiry on the admin host, never the public site', () => {
    expect(inquiryAdminUrl(42)).toBe('https://cms.wear-run.help/admin/collections/inquiries/42')
  })

  it('cannot be bent into another path by the id', () => {
    expect(inquiryAdminUrl('../users/1')).toBe(
      'https://cms.wear-run.help/admin/collections/inquiries/..%2Fusers%2F1',
    )
  })
})

/*
 * The picker reads each chosen file's first bytes with the SERVER's own check (final review,
 * 2026-09-29): a phone photo saved as ".jpg" or a renamed program used to upload in full, be
 * refused, and cost the buyer the message they had typed. Now the send is blocked before it goes.
 */
describe('pickedFileProblem — the picker checks what a file really is before it is sent', () => {
  const pdf = new File(
    [
      new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x78, 0x72, 0x65, 0x66, 0x0a, 0x25,
        0x25, 0x45, 0x4f, 0x46,
      ]),
    ],
    'pack.pdf',
    { type: 'application/pdf' },
  )
  const exeAsPdf = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'pack.pdf', {
    type: 'application/pdf',
  })
  const png = new File(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    'swatch.jpg',
    { type: 'image/jpeg' },
  )

  it('names a file whose bytes are not what its name says, and keeps the message safe', async () => {
    const problem = await pickedFileProblem([exeAsPdf])
    expect(problem).toMatch(/“pack\.pdf”/)
    expect(problem).toMatch(/not a kind we accept/)
    expect(await pickedFileProblem([png])).toMatch(/“swatch\.jpg”/)
  })

  it('names an empty file', async () => {
    expect(await pickedFileProblem([new File([], 'blank.pdf')])).toMatch(/“blank\.pdf” is empty/)
  })

  it('still refuses a sixth file before reading any bytes', async () => {
    const six = Array.from({ length: MAX_FILES + 1 }, () => pdf)
    expect(await pickedFileProblem(six)).toMatch(/6 files/)
  })

  // NEGATIVE CONTROL: a real file passes, so the check is not simply refusing everything.
  it('says nothing about a real PDF, or about no files at all', async () => {
    expect(await pickedFileProblem([pdf])).toBeNull()
    expect(await pickedFileProblem([])).toBeNull()
  })
})

/*
 * Found 2026-10-22: the refusal said "We accept … Word, Excel, PowerPoint" while the accept list
 * is .docx/.xlsx/.pptx only, so a buyer with an old .doc was told it was a kind we take and then
 * refused. Owner chose to keep refusing the old formats and say so (2026-10-22).
 */
describe('the words about accepted file kinds match what is really accepted', () => {
  const OLD_OFFICE = /\b(Word|Excel|PowerPoint)\b(?! \(\.(docx|xlsx|pptx)\))/

  it('names the Office kinds by their accepted extension, in the picker and the notice', async () => {
    const mislabelled = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'pack.pdf')
    const picker = (await pickedFileProblem([mislabelled])) ?? ''
    const notice = inquiryNotice({ error: 'files', reason: 'type' })?.text ?? ''
    for (const text of [picker, notice]) {
      expect(text).toContain('Word (.docx), Excel (.xlsx), PowerPoint (.pptx)')
      expect(text).not.toMatch(OLD_OFFICE)
    }
  })

  it('only claims extensions the accept list really holds, and none of the old ones', () => {
    const accepted = INQUIRY_FILE_ACCEPT.split(',')
    for (const ext of ['.docx', '.xlsx', '.pptx']) expect(accepted).toContain(ext)
    for (const ext of ['.doc', '.xls', '.ppt']) expect(accepted).not.toContain(ext)
  })

  it('says the same about Office files under the file box', () => {
    expect(FILE_BOX_NOTE).toContain('Word (.docx), Excel (.xlsx), PowerPoint (.pptx)')
    expect(FILE_BOX_NOTE).not.toMatch(OLD_OFFICE)
  })
})

describe('file picker label and removal status announcements (EN and RU)', () => {
  it('exports localized visual labels for the file field', () => {
    expect(FILE_FIELD_LABEL).toBe('Files')
    expect(FILE_FIELD_LABEL_RU).toBe('Файлы')
  })

  it('formats English removal status for zero, singular, and plural remaining counts', () => {
    expect(fileRemovedStatus('pack.pdf', 0)).toBe('Removed pack.pdf. No files attached.')
    expect(fileRemovedStatus('pack.pdf', 1)).toBe('Removed pack.pdf. 1 file remaining.')
    expect(fileRemovedStatus('pack.pdf', 2)).toBe('Removed pack.pdf. 2 files remaining.')
    expect(fileRemovedStatus('pack.pdf', 5)).toBe('Removed pack.pdf. 5 files remaining.')
    expect(fileRemovedStatus('pack.pdf', -1)).toBe('Removed pack.pdf. No files attached.')
  })

  it('formats Russian removal status with Russian plural forms', () => {
    expect(fileRemovedStatusRu('pack.pdf', 0)).toBe(
      'Файл pack.pdf удалён. Прикреплённых файлов нет.',
    )
    expect(fileRemovedStatusRu('pack.pdf', 1)).toBe('Файл pack.pdf удалён. Остался 1 файл.')
    expect(fileRemovedStatusRu('pack.pdf', 2)).toBe('Файл pack.pdf удалён. Осталось 2 файла.')
    expect(fileRemovedStatusRu('pack.pdf', 4)).toBe('Файл pack.pdf удалён. Осталось 4 файла.')
    expect(fileRemovedStatusRu('pack.pdf', 5)).toBe('Файл pack.pdf удалён. Осталось 5 файлов.')
    expect(fileRemovedStatusRu('pack.pdf', 11)).toBe('Файл pack.pdf удалён. Осталось 11 файлов.')
    expect(fileRemovedStatusRu('pack.pdf', 21)).toBe('Файл pack.pdf удалён. Остался 21 файл.')
    expect(fileRemovedStatusRu('pack.pdf', 22)).toBe('Файл pack.pdf удалён. Осталось 22 файла.')
    expect(fileRemovedStatusRu('pack.pdf', -1)).toBe(
      'Файл pack.pdf удалён. Прикреплённых файлов нет.',
    )
  })
})

describe("the upload's words (U1–U4)", () => {
  it('says how much has gone, in the sizes the file picker uses', () => {
    expect(uploadProgressLabel(5.6 * MB, 12.4 * MB)).toBe('Sending 5.6 MB of 12.4 MB (45%)')
    expect(uploadProgressLabel(300 * 1024, 12.4 * MB)).toBe('Sending 300 KB of 12.4 MB (2%)')
  })

  it('never reads past 100% or below 0%, and copes with an unknown total', () => {
    expect(uploadPercent(1010, 1000)).toBe(100)
    expect(uploadPercent(-5, 1000)).toBe(0)
    expect(uploadPercent(10, 0)).toBe(0)
  })

  it('tells a screen reader only each quarter', () => {
    expect([0, 24, 25, 49, 74, 99, 100].map(announcedQuarter)).toEqual([0, 0, 25, 25, 50, 75, 100])
  })

  it('never invites a second copy once the files have arrived', () => {
    expect(UPLOAD_FINISHING).toBe('Files received. Finishing…')
    expect(UPLOAD_DROPPED).toContain('nothing was sent')
    expect(UPLOAD_UNCONFIRMED).toContain('before sending again')
    expect(UPLOAD_UNCONFIRMED).not.toMatch(/press Send again/)
  })
})

/*
 * A link that opens the form with its subject chosen (owner, 10 Dec 2026: "Request a sample"). What
 * would have to break for these to fail: a subject with no id, or two sharing one (the link would
 * choose the wrong answer), an id the browser cannot land on, or a `#` the visitor typed being
 * accepted. `components/site/requestSample.test.ts` holds the form's radios to the same ids.
 */
describe('a link can open the form on one subject, and only on one the form offers', () => {
  it('gives every subject its own id, safe to use as an address and a selector', () => {
    expect(Object.keys(SUBJECT_IDS)).toEqual([...SUBJECTS])
    const ids = Object.values(SUBJECT_IDS)
    expect(new Set(ids).size).toBe(SUBJECTS.length)
    for (const id of ids) expect(id).toMatch(/^inquiry-subject-[a-z]+(?:-[a-z]+)*$/)
  })

  it('writes the samples link the buyer pages and the samples guide use', () => {
    expect(subjectHref('Samples')).toBe('/contact#inquiry-subject-samples')
  })

  it('reads back each subject from its own address', () => {
    for (const subject of SUBJECTS) {
      expect(subjectFromHash(new URL(subjectHref(subject), 'https://wear-run.com').hash)).toBe(
        subject,
      )
    }
  })

  // NEGATIVE CONTROL: anything else a visitor could put after the `#` chooses nothing.
  it.each([
    '',
    '#',
    '#inquiry',
    '#samples',
    '#Samples',
    '#inquiry-subject-Samples',
    '#inquiry-subject-samples ',
    '#inquiry-subject-samples&x=1',
    '#inquiry-subject-other',
    '#constructor',
    '#__proto__',
    'inquiry-subject-samples',
    '?subject=samples',
  ])('chooses nothing for %j', (hash) => {
    expect(subjectFromHash(hash)).toBeNull()
    expect(linkedSubjectId(hash, false)).toBeNull()
  })

  it('chooses the linked answer only when none is chosen yet', () => {
    expect(linkedSubjectId('#inquiry-subject-samples', false)).toBe('inquiry-subject-samples')
    // A reload, Back, or a tap before the script arrived keeps the visitor's own answer.
    expect(linkedSubjectId('#inquiry-subject-samples', true)).toBeNull()
  })
})

describe('a buyer-page link can pre-fill category context from an allowlisted hash only', () => {
  const SLUGS = [
    'sportswear',
    'teamwear-uniforms',
    'casual-wear',
    'outerwear',
    'sports-accessories',
  ] as const

  it('covers all five product families in English and Russian', () => {
    expect(Object.keys(FAMILY_INQUIRY_STARTERS).sort()).toEqual([...SLUGS].sort())
    expect(Object.keys(FAMILY_INQUIRY_STARTERS_RU).sort()).toEqual([...SLUGS].sort())
    expect(Object.keys(FAMILY_PRODUCT_CATEGORIES).sort()).toEqual([...SLUGS].sort())
    for (const slug of SLUGS) {
      expect(PRODUCT_CATEGORIES).toContain(FAMILY_PRODUCT_CATEGORIES[slug])
    }
  })

  it('builds /contact#inquiry-family-<slug> and resolves subject + starter + productCategory for each allowlisted family', () => {
    for (const slug of SLUGS) {
      const href = familyInquiryHref(slug)
      expect(href).toBe(`/contact#inquiry-family-${slug}`)
      const hash = new URL(href, 'https://wear-run.com').hash
      expect(familyFromHash(hash)).toBe(slug)
      expect(familyStarterFromHash(hash, '')).toBe(FAMILY_INQUIRY_STARTERS[slug])
      expect(familyStarterFromHash(hash, '   ')).toBe(FAMILY_INQUIRY_STARTERS[slug])
      expect(familyStarterFromHash(hash, 'Already typed')).toBeNull()
      expect(familyStarterFromHashRu(hash, '')).toBe(FAMILY_INQUIRY_STARTERS_RU[slug])
      expect(familyStarterFromHashRu(hash, 'Уже написано')).toBeNull()
      const expectedCategory = FAMILY_PRODUCT_CATEGORIES[slug]
      expect(familyProductCategoryFromHash(hash, '')).toBe(expectedCategory)
      expect(familyProductCategoryFromHash(hash, '   ')).toBe(expectedCategory)
      expect(familyProductCategoryFromHash(hash, 'Teamwear')).toBeNull()
      expect(familyProductCategoryFromHashRu(hash, '')).toBe(
        PRODUCT_CATEGORY_LABELS_RU[expectedCategory],
      )
      expect(familyProductCategoryFromHashRu(hash, 'Верхняя одежда')).toBeNull()
      expect(linkedSubjectId(hash, false)).toBe(SUBJECT_IDS['Request a quote'])
      expect(linkedSubjectId(hash, true)).toBeNull()
    }
  })

  it('keeps phone and message guidance notes concise and free of the word optional', () => {
    expect(PHONE_FIELD_NOTE).toMatch(/WhatsApp/i)
    expect(PHONE_FIELD_NOTE).toContain('+44 7700 900123')
    expect(PHONE_FIELD_NOTE).not.toMatch(/\boptional\b/i)
    expect(PHONE_FIELD_NOTE_RU).toContain('WhatsApp')
    expect(PHONE_FIELD_NOTE_RU).toContain('+44 7700 900123')
    expect(MESSAGE_FIELD_NOTE).not.toMatch(/\boptional\b/i)
    expect(MESSAGE_FIELD_NOTE_RU.length).toBeGreaterThan(10)
  })

  it('falls back to /contact#inquiry for an unknown family slug', () => {
    expect(familyInquiryHref('injected')).toBe('/contact#inquiry')
    expect(familyInquiryHref('__proto__')).toBe('/contact#inquiry')
  })

  // NEGATIVE CONTROL: arbitrary or hostile hash values never produce a starter or subject choice.
  it.each([
    '',
    '#',
    '#inquiry',
    '#inquiry-family-',
    '#inquiry-family-injected',
    '#inquiry-family-<script>alert(1)</script>',
    '#inquiry-family-teamwear-uniforms&x=1',
    '#inquiry-family-__proto__',
    '#inquiry-family-constructor',
    'inquiry-family-teamwear-uniforms',
  ])('ignores non-allowlisted hash %j', (hash) => {
    expect(familyFromHash(hash)).toBeNull()
    expect(familyStarterFromHash(hash, '')).toBeNull()
    expect(familyStarterFromHashRu(hash, '')).toBeNull()
    expect(familyProductCategoryFromHash(hash, '')).toBeNull()
    expect(familyProductCategoryFromHashRu(hash, '')).toBeNull()
    expect(linkedSubjectId(hash, false)).toBeNull()
  })
})

describe('isContactPath and contactInquiryHref — shared contact CTA resolver', () => {
  it('recognizes /contact and /ru/contact (including trailing slashes) and rejects other paths', () => {
    expect(isContactPath('/contact')).toBe(true)
    expect(isContactPath('/contact/')).toBe(true)
    expect(isContactPath('/ru/contact')).toBe(true)
    expect(isContactPath('/ru/contact/')).toBe(true)
    expect(isContactPath('/')).toBe(false)
    expect(isContactPath('/ru')).toBe(false)
    expect(isContactPath('/products')).toBe(false)
    expect(isContactPath('/ru/products')).toBe(false)
    expect(isContactPath('/contact-us')).toBe(false)
    expect(isContactPath(null)).toBe(false)
    expect(isContactPath(undefined)).toBe(false)
  })

  it('maps every buyer landing page in FAMILY_PAGES (EN and RU) to its allowlisted family hash', () => {
    expect(Object.keys(BUYER_PAGE_FAMILY_SLUGS).sort()).toEqual(
      FAMILY_PAGES.map((page) => page.path).sort(),
    )
    for (const page of FAMILY_PAGES) {
      const expected = familyInquiryHref(page.familySlug)
      expect(expected).toMatch(/^\/contact#inquiry-family-/)
      expect(contactInquiryHref(page.path)).toBe(expected)
      expect(contactInquiryHref(`${page.path}/`)).toBe(expected)
      expect(contactInquiryHref(`/ru${page.path}`)).toBe(expected)
      expect(contactInquiryHref(`/ru${page.path}/`)).toBe(expected)
    }
  })

  it('falls back to /contact#inquiry for non-buyer pages and empty paths', () => {
    for (const path of [
      '/',
      '/ru',
      '/products',
      '/ru/products',
      '/about',
      '/ru/about',
      '/guides/tech-pack-template',
      '/ru/guides/tech-pack-template',
      null,
      undefined,
    ]) {
      expect(contactInquiryHref(path)).toBe(CONTACT_INQUIRY_HREF)
    }
  })
})
