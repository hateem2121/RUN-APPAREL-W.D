import { describe, expect, it } from 'vitest'
import {
  cleanText,
  formatInquiryEmail,
  formatStoredInquiryMessage,
  joinPhone,
  HONEYPOT_FIELD,
  inquiryRecipient,
  isHoneypotTripped,
  MAX_LENGTHS,
  SUBJECT_OTHER,
  validateInquiry,
} from './inquiry'

const good = {
  name: 'Dana Okafor',
  company: 'Northfield Athletic',
  email: 'dana@northfield.example',
  message: 'We need 400 training tops in two colourways for a March delivery.',
  // The phone is required since 2026-11-10 (owner). The other details (2026-09-29) are optional,
  // empty as most inquiries leave them.
  phone: '+44 7700 900123',
  jobTitle: '',
  country: '',
  subject: '',
  quantityTier: '',
  productCategory: '',
  targetDelivery: '',
}

describe('validateInquiry', () => {
  it('accepts a complete inquiry unchanged', () => {
    const result = validateInquiry({ ...good })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value).toEqual(good)
  })

  describe('the subject (D7: six answers to tap, the last opening a box of its own)', () => {
    it('keeps a chosen answer as its words', () => {
      const result = validateInquiry({ ...good, subject: 'Samples' })
      expect(result.ok && result.value.subject).toBe('Samples')
    })

    it('keeps the buyer’s own words when "Something else…" was chosen', () => {
      const result = validateInquiry({
        ...good,
        subject: SUBJECT_OTHER,
        subjectOther: '  Football socks   for a club ',
      })
      expect(result.ok && result.value.subject).toBe('Football socks for a club')
    })

    it('stores no subject when "Something else…" was chosen and nothing typed', () => {
      const result = validateInquiry({ ...good, subject: SUBJECT_OTHER, subjectOther: '' })
      expect(result.ok && result.value.subject).toBe('')
    })

    it('ignores words left in the own box once another answer is chosen', () => {
      const result = validateInquiry({ ...good, subject: 'Samples', subjectOther: 'old words' })
      expect(result.ok && result.value.subject).toBe('Samples')
    })

    it('clips the own words to the subject’s length, like every other field', () => {
      const result = validateInquiry({
        ...good,
        subject: SUBJECT_OTHER,
        subjectOther: 'x'.repeat(400),
      })
      expect(result.ok && result.value.subject.length).toBe(MAX_LENGTHS.subject)
    })
  })

  describe('the optional details (2026-09-29)', () => {
    it('are all optional: none of them can make an inquiry fail', () => {
      const result = validateInquiry({
        ...good,
        jobTitle: ' ',
        country: '',
        subject: '',
      })
      expect(result.ok).toBe(true)
    })

    it('are trimmed and clipped, never refused', () => {
      const result = validateInquiry({
        ...good,
        jobTitle: '  Head\nof   Merchandise ',
        country: 'Pakistan',
        subject: 's'.repeat(500),
      })
      if (!result.ok) throw new Error('refused')
      expect(result.value.jobTitle).toBe('Head of Merchandise')
      expect(result.value.country).toBe('Pakistan')
      expect(result.value.subject).toHaveLength(MAX_LENGTHS.subject)
    })

    it.each([
      ['+92', '300 1234567', '+92 300 1234567'],
      ['92', '300 1234567', '+92 300 1234567'],
      ['+1 ', '(555) 010-0000', '+1 (555) 010-0000'],
      // A code alone is not a number; a number alone is kept as typed.
      ['+44', '', ''],
      ['', '07700 900123', '07700 900123'],
      // The buyer typed the code into the number: do not print it twice.
      ['+44', '+44 7700 900123', '+44 7700 900123'],
      // Letters in the code field are dropped, not trusted.
      ['+9x2', '300', '+92 300'],
    ])('phone: code %j + number %j → %j', (phoneCode, phone, expected) => {
      // How the two boxes are joined, apart from whether the result is long enough to call.
      expect(joinPhone(phoneCode, phone)).toBe(expected)
    })

    it('keeps the phone within its column even with a long code', () => {
      expect(joinPhone('99999999', '1'.repeat(80)).length).toBeLessThanOrEqual(MAX_LENGTHS.phone)
    })
  })

  describe('structured scope fields (quantityTier, productCategory, targetDelivery)', () => {
    it('accepts blank scope fields without errors', () => {
      const result = validateInquiry({
        ...good,
        quantityTier: '',
        productCategory: '  ',
        targetDelivery: '',
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.value.quantityTier).toBe('')
        expect(result.value.productCategory).toBe('')
        expect(result.value.targetDelivery).toBe('')
      }
    })

    it('cleans and clips populated scope fields without refusing', () => {
      const result = validateInquiry({
        ...good,
        quantityTier: '  Test run (50 pcs)  ',
        productCategory: 'c'.repeat(200),
        targetDelivery: 'd'.repeat(200),
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.value.quantityTier).toBe('Test run (50 pcs)')
        expect(result.value.productCategory).toHaveLength(MAX_LENGTHS.productCategory)
        expect(result.value.targetDelivery).toHaveLength(MAX_LENGTHS.targetDelivery)
      }
    })

    it('canonicalizes Russian scope suggestions to English while preserving custom text', () => {
      const result = validateInquiry({
        ...good,
        quantityTier: 'Пробная партия (50 шт.)',
        productCategory: 'Верхняя одежда',
        targetDelivery: '6–8 недель',
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.value.quantityTier).toBe('Test run (50 pcs)')
        expect(result.value.productCategory).toBe('Outerwear')
        expect(result.value.targetDelivery).toBe('6-8 weeks')
      }

      const custom = validateInquiry({
        ...good,
        productCategory: 'Custom cycling kit',
        targetDelivery: 'October 2027',
      })
      expect(custom.ok).toBe(true)
      if (custom.ok) {
        expect(custom.value.productCategory).toBe('Custom cycling kit')
        expect(custom.value.targetDelivery).toBe('October 2027')
      }
    })
  })

  /**
   * ⚠️ COMPANY IS OPTIONAL ON PURPOSE. A club officer, a designer or a school buyer may
   * genuinely not have one, and refusing them an inquiry over it would turn the form into
   * a filter against exactly the small first orders the 50-piece minimum exists to invite.
   */
  it('accepts an inquiry with no company', () => {
    const result = validateInquiry({ ...good, company: '' })
    expect(result.ok).toBe(true)
  })

  it.each([
    ['name', 'Please tell us your name.'],
    ['email', 'Please give us an email address to reply to.'],
    ['message', 'Please tell us what you are making.'],
    // Required since 2026-11-10 (owner).
    ['phone', 'Please give us a phone number to reach you.'],
  ])('requires %s', (field, message) => {
    const result = validateInquiry({ ...good, [field]: '   ' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[field as 'name']).toBe(message)
  })

  it('collects every error at once rather than one at a time', () => {
    const result = validateInquiry({})
    expect(result.ok).toBe(false)
    // A form that reveals its problems one refresh at a time is how people give up.
    if (!result.ok)
      expect(Object.keys(result.errors).sort()).toEqual(['email', 'message', 'name', 'phone'])
  })

  /**
   * ⚠️ THE PERMISSIVE CASES ARE THE POINT OF THIS BLOCK, NOT THE REJECTIONS.
   *
   * A strict address pattern rejects valid addresses — plus-tags, long new TLDs, IDN
   * domains — and the cost of a false rejection is a buyer who cannot make an inquiry,
   * which is the outcome the whole site exists to avoid. Whether an address receives mail
   * is settled by replying to it.
   */
  it.each([
    'a+tag@example.co.uk',
    'first.last@sub.domain.example',
    'someone@example.technology',
    'δοκιμή@παράδειγμα.δοκιμή',
  ])('accepts the valid address %s', (email) => {
    expect(validateInquiry({ ...good, email }).ok).toBe(true)
  })

  it.each(['not-an-address', 'missing@domain', '@example.com', 'two @spaces.com'])(
    'rejects %s, which is not an address at all',
    (email) => {
      const result = validateInquiry({ ...good, email })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.errors.email).toContain('does not look like')
    },
  )

  it('truncates rather than rejecting an over-long field', () => {
    // Refusing a long message loses the inquiry; trimming it keeps the contact details,
    // and the owner can ask for the rest. The cap exists to bound a D1 row, not to police.
    const result = validateInquiry({ ...good, message: 'x'.repeat(9000) })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.message).toHaveLength(MAX_LENGTHS.message)
  })

  it('collapses whitespace so a pasted address does not arrive with a newline in it', () => {
    const result = validateInquiry({ ...good, email: '  dana@northfield.example \n' })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.email).toBe('dana@northfield.example')
  })

  it('ignores non-string input rather than throwing on it', () => {
    // The route handler parses a form body, but a hand-crafted POST can send anything.
    const result = validateInquiry({ name: 42, email: null, message: ['a'], company: {} })
    expect(result.ok).toBe(false)
  })
})

describe('the honeypot', () => {
  it('is untripped when the hidden field is absent or empty', () => {
    expect(isHoneypotTripped({})).toBe(false)
    expect(isHoneypotTripped({ [HONEYPOT_FIELD]: '' })).toBe(false)
    expect(isHoneypotTripped({ [HONEYPOT_FIELD]: '   ' })).toBe(false)
  })

  it('is tripped by anything at all in it', () => {
    expect(isHoneypotTripped({ [HONEYPOT_FIELD]: 'https://spam.example' })).toBe(true)
  })
})

describe('the notification email', () => {
  const at = new Date('2026-09-07T10:30:00.000Z')

  it('carries every field, with the message last so a reply quotes it cleanly', () => {
    const body = formatInquiryEmail(good, at)
    expect(body).toContain('dana@northfield.example')
    expect(body).toContain('Northfield Athletic')
    expect(body).toContain('2026-09-07T10:30:00.000Z')
    expect(body.indexOf(good.message)).toBeGreaterThan(body.indexOf('Sent:'))
  })

  it('says so when no company was given, rather than printing an empty label', () => {
    expect(formatInquiryEmail({ ...good, company: '' }, at)).toContain('(not given)')
  })

  /**
   * ⚠️ PLAIN TEXT, ASSERTED. Every value here is typed by a stranger. HTML mail would
   * mean escaping four fields correctly on every future edit, and getting it wrong once
   * puts attacker-controlled markup in the owner's mail client. This has no such failure
   * mode — the angle brackets below arrive as characters, not as a tag.
   */
  it('does not build HTML out of what a stranger typed', () => {
    const body = formatInquiryEmail({ ...good, name: '<img src=x onerror=alert(1)>' }, at)
    expect(body).toContain('<img src=x onerror=alert(1)>')
    expect(body).not.toContain('<html')
    expect(body).not.toContain('<body')
  })

  const full = {
    ...good,
    jobTitle: 'Head of Merchandise',
    country: 'United Kingdom',
    phone: '+44 7700 900123',
    subject: 'Spring training tops',
    quantityTier: 'Test run (50 pcs)',
    productCategory: 'Teamwear',
    targetDelivery: '6-8 weeks',
  }

  it('lists each optional detail only when given', () => {
    const body = formatInquiryEmail(full, at)
    for (const text of [
      'Head of Merchandise',
      'United Kingdom',
      '+44 7700 900123',
      'Spring',
      'Quantity: Test run (50 pcs)',
      'Category: Teamwear',
      'Delivery: 6-8 weeks',
    ])
      expect(body).toContain(text)
    const bare = formatInquiryEmail(
      {
        ...full,
        jobTitle: '',
        country: '',
        phone: '',
        subject: '',
        quantityTier: '',
        productCategory: '',
        targetDelivery: '',
      },
      at,
    )
    expect(bare).not.toMatch(/Job:|Country:|Phone:|Subject:|Quantity:|Category:|Delivery:/)
  })

  it('prepends populated scope fields onto the stored message and leaves blank scope unchanged', () => {
    expect(formatStoredInquiryMessage(good)).toBe(good.message)
    expect(formatStoredInquiryMessage(full)).toBe(
      [
        'Order quantity: Test run (50 pcs)',
        'Product category: Teamwear',
        'Target delivery: 6-8 weeks',
        '',
        good.message,
      ].join('\n'),
    )
    expect(
      formatStoredInquiryMessage({
        ...good,
        quantityTier: '250-500 pcs',
        productCategory: '',
        targetDelivery: 'Flexible',
      }),
    ).toBe(
      ['Order quantity: 250-500 pcs', 'Target delivery: Flexible', '', good.message].join('\n'),
    )
  })

  it('names the files and links the admin screen, never attaching the files themselves', () => {
    const body = formatInquiryEmail(full, at, {
      files: [
        { name: 'pack.pdf', size: '2.4 MB' },
        { name: 'logo.ai', size: '830 KB' },
      ],
      adminUrl: 'https://cms.wear-run.help/admin/collections/inquiries/7',
    })
    expect(body).toContain('pack.pdf (2.4 MB), logo.ai (830 KB)')
    expect(body).toContain('https://cms.wear-run.help/admin/collections/inquiries/7')
    expect(body.indexOf(good.message)).toBeGreaterThan(body.indexOf('Open:'))
  })

  it('says plainly when a file could not be saved', () => {
    expect(formatInquiryEmail(full, at, { filesError: 'storage refused it' })).toContain(
      'Files NOT saved: storage refused it',
    )
  })

  it('signs off from the site as it is now called', () => {
    // Stale until 2026-09-29: the domain moved to wear-run.com on 2026-09-28.
    const body = formatInquiryEmail(good, at)
    expect(body).toContain('wear-run.com')
    expect(body).not.toContain('wear-run.help')
  })

  it('renders populated acquisition attribution lines and omits blank attribution fields', () => {
    const withAttr = formatInquiryEmail(good, at, {
      attribution: {
        acquisitionChannel: 'AI Search',
        landingPage: '/custom-outerwear-manufacturer',
        sourcePage: '/contact',
        referrerDomain: 'chatgpt.com',
        utmSource: 'chatgpt.com',
        utmMedium: 'ai',
        utmCampaign: 'outerwear-q1',
        locale: 'en',
      },
    })
    for (const line of [
      'Channel: AI Search',
      'Landing: /custom-outerwear-manufacturer',
      'Source:  /contact',
      'Referrer: chatgpt.com',
      'UTM source: chatgpt.com',
      'UTM medium: ai',
      'UTM campaign: outerwear-q1',
      'Locale:  en',
    ]) {
      expect(withAttr).toContain(line)
    }

    const partial = formatInquiryEmail(good, at, {
      attribution: {
        acquisitionChannel: 'AI Search',
        landingPage: '/custom-outerwear-manufacturer',
        sourcePage: '',
        referrerDomain: '',
        utmSource: 'chatgpt.com',
        utmMedium: '',
        utmCampaign: '',
      },
    })
    expect(partial).toContain('Channel: AI Search')
    expect(partial).toContain('Landing: /custom-outerwear-manufacturer')
    expect(partial).toContain('UTM source: chatgpt.com')
    expect(partial).not.toMatch(/Source:|Referrer:|UTM medium:|UTM campaign:|Locale:/)

    const withoutAttr = formatInquiryEmail(good, at)
    expect(withoutAttr).not.toMatch(/Channel:|Landing:|Source:|Referrer:|UTM source:|Locale:/)
  })
  // The mail subject moved to `teamSubject` (inquiryEmailHtml.ts) on 2026-11-10; its tests with it.
})

/*
 * Where the form's notification goes. The break this catches is a fallback that drifts: until
 * 2026-10-11 the route typed its own 'partner@wear-run.com' beside the shared default, so when the
 * Site Settings read failed, a buyer's message was announced to an address the site no longer
 * shows.
 */
describe('inquiryRecipient', () => {
  it('is the email the owner set in the CMS', () => {
    expect(inquiryRecipient({ email: 'sales@example.com' })).toBe('sales@example.com')
  })

  it('is inquiry@wear-run.com when the settings cannot be read or hold no email (owner, 2026-10-11)', () => {
    expect(inquiryRecipient(null)).toBe('inquiry@wear-run.com')
    expect(inquiryRecipient({})).toBe('inquiry@wear-run.com')
    expect(inquiryRecipient({ email: '' })).toBe('inquiry@wear-run.com')
  })

  it('is exactly the address the site shows, trimmed as `mergeSiteSettings` trims it', () => {
    expect(inquiryRecipient({ email: '  sales@example.com ' })).toBe('sales@example.com')
    expect(inquiryRecipient({ email: '   ' })).toBe('inquiry@wear-run.com')
  })
})

/*
 * Found 2026-10-22 (site check-up): an inquiry typed on three lines was stored as one, because
 * `clean()` collapsed every run of whitespace, newlines included, in every field.
 */
describe('the free-text message keeps its line breaks', () => {
  it('stores a three-line message as three lines', () => {
    const typed = 'Hello,\nWe need 400 tops.\nThanks, Dana'
    const result = validateInquiry({ ...good, message: typed })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.message).toBe(typed)
  })

  it('turns Windows and old-Mac line ends into \\n', () => {
    expect(cleanText('a\r\nb\rc', 100)).toBe('a\nb\nc')
  })

  it('collapses spaces and tabs inside a line, and trims each line', () => {
    expect(cleanText('  a \t  b  \n   c   ', 100)).toBe('a b\nc')
  })

  it('allows at most one empty line in a row', () => {
    expect(cleanText('a\n\n\n\n\nb', 100)).toBe('a\n\nb')
    expect(cleanText('a\n \n\t\n\nb', 100)).toBe('a\n\nb')
  })

  it('trims blank lines at both ends and still clips to the maximum', () => {
    expect(cleanText('\n\n a \n\n', 100)).toBe('a')
    expect(cleanText('abc\ndef', 5)).toBe('abc\nd')
    expect(cleanText(42, 5)).toBe('')
  })

  it('leaves a one-line field flat, as before', () => {
    const result = validateInquiry({ ...good, name: 'Dana\nOkafor', subject: 'a\nb' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.name).toBe('Dana Okafor')
      expect(result.value.subject).toBe('a b')
    }
  })

  it('keeps the line breaks in the notification email body', () => {
    const body = formatInquiryEmail({ ...good, message: 'one\ntwo\n\nthree' }, new Date(0))
    expect(body).toContain('\none\ntwo\n\nthree\n')
  })
})

/*
 * Found 2026-10-22: "+92" + "0300 1234567" was stored as "+92 0300 1234567". A national trunk 0
 * is dialled at home and never after a country code.
 */
describe('joinPhone drops the national trunk 0 after a country code', () => {
  it('+92 0300 1234567 becomes +92 300 1234567', () => {
    expect(joinPhone('92', '0300 1234567')).toBe('+92 300 1234567')
  })

  it('+44 07700 900123 becomes +44 7700 900123', () => {
    expect(joinPhone('44', '07700 900123')).toBe('+44 7700 900123')
  })

  it('drops ONE zero only', () => {
    expect(joinPhone('44', '0044 7700')).toBe('+44 044 7700')
  })

  it("keeps Italy's leading 0 (landlines are dialled with it from abroad)", () => {
    expect(joinPhone('39', '06 1234 5678')).toBe('+39 06 1234 5678')
  })

  it('leaves a number alone when there is no code, or it already starts with +', () => {
    expect(joinPhone('', '0300 1234567')).toBe('0300 1234567')
    expect(joinPhone('92', '+44 07700 900123')).toBe('+44 07700 900123')
  })

  it('leaves a number without a leading 0 alone', () => {
    expect(joinPhone('92', '300 1234567')).toBe('+92 300 1234567')
  })
})

describe('the phone (required since 2026-11-10, owner)', () => {
  it.each([
    ['300', 'too short to call back'],
    ['call me', 'words, not a number'],
    ['1'.repeat(16), "longer than E.164's 15 digits"],
  ])('refuses %j: %s', (phone) => {
    const result = validateInquiry({ ...good, phone })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.phone).toBe('That does not look like a phone number.')
  })

  it('refuses a code with no number, which is no phone at all', () => {
    const result = validateInquiry({ ...good, phoneCode: '+44', phone: '' })
    expect(result.ok).toBe(false)
  })

  it('accepts every shape a buyer types', () => {
    for (const [phoneCode, phone] of [
      ['+92', '300 1234567'],
      ['', '07700 900123'],
      ['+1 ', '(555) 010-0000'],
      ['+44', '+44 7700 900123'],
    ])
      expect(validateInquiry({ ...good, phoneCode, phone }).ok, `${phoneCode} ${phone}`).toBe(true)
  })

  it('accepts a full international phone unchanged when phoneCode is omitted', () => {
    const { phoneCode: _omitted, ...withoutCode } = good as typeof good & { phoneCode?: string }
    const result = validateInquiry({ ...withoutCode, phone: '+44 7700 900123' })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.phone).toBe('+44 7700 900123')
  })
})
