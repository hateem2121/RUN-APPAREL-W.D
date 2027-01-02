import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetRefusalCounts, REFUSAL_COUNTS_PER_MINUTE } from '../../../../lib/formRefusals'
import { __resetInquiryRate, MAX_PER_IP } from '../../../../lib/inquiryRate'
import { INQUIRY_PROOF_SCOPE, verifySubmissionProof } from '../../../../lib/submissionProof'

/**
 * `POST /contact/submit`, held end to end with Payload and Resend replaced by recorders.
 *
 * Written 2026-10-25 BEFORE the contact and careers routes shared their sending code, to pin what
 * a buyer is told and what is stored, so the shared module could be proven to change neither.
 * The browser suite (`e2e/inquiry.spec.ts`, `e2e/inquirySecurity.spec.ts`) holds the same routes
 * against a real server; this one reaches the branches a browser cannot (a Resend outage, a file
 * that will not save, a database that is down).
 */

const { payload, getCloudflareContext, getProductCards } = vi.hoisted(() => ({
  payload: {
    create: vi.fn(),
    update: vi.fn(),
    findGlobal: vi.fn(),
    find: vi.fn(),
  },
  getCloudflareContext: vi.fn(),
  getProductCards: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext }))
vi.mock('../../../../lib/content', () => ({ getProductCards }))

const fetchMock = vi.fn()

import { POST } from './route'

/** A PDF that ENDS like one (the byte check reads `%%EOF` and `xref`). */
const PDF = '%PDF-1.7\n1 0 obj<<>>endobj\nxref\n0 1\ntrailer<<>>\nstartxref\n9\n%%EOF\n'

const GOOD = {
  name: 'Amy Buyer',
  email: 'amy@example.com',
  phoneCode: '44',
  phone: '7700 900123',
  message: 'Hoodies for a club.',
}

function post(
  fields: Record<string, string> = GOOD,
  options: { ip?: string; files?: File[]; headers?: Record<string, string> } = {},
): Promise<Response> {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  for (const file of options.files ?? []) form.append('files', file)
  const headers: Record<string, string> = { ...options.headers }
  if (options.ip) headers['cf-connecting-ip'] = options.ip
  return POST(
    new Request('https://wear-run.com/contact/submit', {
      method: 'POST',
      body: form,
      headers,
    }) as NextRequest,
  )
}

const where = (res: Response) => res.headers.get('location')
/** Nothing stored but refusal counts (WEB-02): true too when nothing at all was written. */
const storedOnlyRefusalCounts = () =>
  payload.create.mock.calls.every(
    ([args]) => args.collection === 'events' && args.data.event === 'form_refused',
  )
const rowsOf = (collection: string) =>
  payload.create.mock.calls.filter(([args]) => args.collection === collection)
const emailBody = () => JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)

beforeEach(() => {
  __resetInquiryRate()
  __resetRefusalCounts()
  getCloudflareContext.mockReset().mockRejectedValue(new Error('no cloudflare context'))
  payload.create.mockReset().mockResolvedValue({ id: 7 })
  payload.update.mockReset().mockResolvedValue({})
  payload.findGlobal.mockReset().mockResolvedValue({ email: ' sales@example.com ' })
  payload.find.mockReset().mockResolvedValue({ docs: [] })
  getProductCards.mockReset().mockResolvedValue([])
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('a good inquiry', () => {
  it('is stored, emailed and counted, and the buyer is sent to the thank-you panel', async () => {
    const res = await post({ ...GOOD, company: 'Club Co', subject: 'Teamwear' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    expect(rowsOf('inquiries')).toHaveLength(1)
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({
      data: {
        name: 'Amy Buyer',
        email: 'amy@example.com',
        company: 'Club Co',
        status: 'new',
        notified: false,
      },
      overrideAccess: true,
    })

    // Two emails since 2026-11-10 (owner): the team's notice, then the buyer's receipt.
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.resend.com/emails')
    expect(fetchMock.mock.calls[0]?.[1].headers).toEqual({
      authorization: 'Bearer test-key',
      'content-type': 'application/json',
    })
    expect(emailBody()).toMatchObject({
      from: 'RUN APPAREL inquiries <inquiries@wear-run.help>',
      to: ['sales@example.com'],
      reply_to: 'amy@example.com',
      subject: 'RA-00007 · Club Co — Teamwear',
    })
    expect(emailBody().text).toContain(
      'Open:    https://cms.wear-run.help/admin/collections/inquiries/7',
    )
    expect(emailBody().html).toContain('RA-00007')

    // The receipt goes to the buyer, and a reply to it reaches the team's inbox.
    const receipt = JSON.parse(fetchMock.mock.calls[1]?.[1].body as string)
    expect(receipt).toMatchObject({
      from: 'RUN APPAREL <inquiries@wear-run.help>',
      to: ['amy@example.com'],
      reply_to: 'sales@example.com',
      subject: 'We have your inquiry — RUN APPAREL (RA-00007)',
    })
    // It repeats nothing the buyer typed: not their name, not their message.
    expect(receipt.html).not.toContain('Amy')
    expect(receipt.html).not.toContain('Hoodies for a club.')

    expect(payload.update).toHaveBeenCalledWith({
      collection: 'inquiries',
      id: 7,
      data: { notified: true },
      overrideAccess: true,
    })
    expect(rowsOf('events')[0]?.[0]).toMatchObject({
      data: { type: 'analytics', event: 'inquiry_submitted', placement: 'site-contact-form' },
      overrideAccess: true,
    })
  })

  it('stores the inquiry BEFORE mail is attempted', async () => {
    const order: string[] = []
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      order.push(`create:${collection}`)
      return { id: 7 }
    })
    fetchMock.mockImplementation(async () => {
      order.push('mail')
      return new Response('{}')
    })
    await post()
    expect(order.indexOf('create:inquiries')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('create:inquiries')).toBeLessThan(order.indexOf('mail'))
  })

  it('gets the address as data, not a redirect, when the page uploads it itself', async () => {
    const res = await post(GOOD, { headers: { 'x-form-progress': '1' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ to: '/contact?sent=1#inquiry-done' })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('stores an attached file against its inquiry, in the private collection, and names it in the email', async () => {
    const res = await post(GOOD, { files: [new File([PDF], 'tech pack.pdf')] })
    expect(where(res)).toContain('sent=1')
    const stored = rowsOf('inquiry-files')
    expect(stored).toHaveLength(1)
    expect(stored[0]?.[0]).toMatchObject({
      data: { inquiry: 7 },
      file: { mimetype: 'application/pdf', size: PDF.length },
      overrideAccess: true,
    })
    expect(Buffer.isBuffer(stored[0]?.[0].file.data)).toBe(true)
    expect(emailBody().text).toMatch(/Files: {3}.*\.pdf \(1 KB\)/)
  })

  it('falls back to the default recipient when the site settings cannot be read', async () => {
    payload.findGlobal.mockRejectedValue(new Error('db down'))
    const res = await post()
    expect(where(res)).toContain('sent=1')
    expect(emailBody().to).toHaveLength(1)
    expect(emailBody().to[0]).toMatch(/@/)
  })

  it('prepends populated scope fields to the stored D1 message and renders dedicated team email rows', async () => {
    const res = await post({
      ...GOOD,
      subject: 'Request a quote',
      quantityTier: 'Test run (50 pcs)',
      productCategory: 'Teamwear',
      targetDelivery: '6-8 weeks',
    })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    const stored = rowsOf('inquiries')[0]?.[0]?.data
    expect(stored.message).toBe(
      [
        'Order quantity: Test run (50 pcs)',
        'Product category: Teamwear',
        'Target delivery: 6-8 weeks',
        '',
        GOOD.message,
      ].join('\n'),
    )
    expect(stored).not.toHaveProperty('quantityTier')
    expect(stored).not.toHaveProperty('productCategory')
    expect(stored).not.toHaveProperty('targetDelivery')

    expect(emailBody().text).toContain('Quantity: Test run (50 pcs)')
    expect(emailBody().text).toContain('Category: Teamwear')
    expect(emailBody().text).toContain('Delivery: 6-8 weeks')
    expect(emailBody().html).toContain('Test run (50 pcs)')
    expect(emailBody().html).toContain('Teamwear')
    expect(emailBody().html).toContain('6-8 weeks')

    // Buyer receipt must stay free of raw user-typed scope values.
    const receipt = JSON.parse(fetchMock.mock.calls[1]?.[1].body as string)
    expect(receipt.html).not.toContain('Teamwear')
    expect(receipt.html).not.toContain('6-8 weeks')
    expect(receipt.text).not.toContain('Teamwear')
  })

  it('canonicalizes Russian scope selections to English for D1 storage and the team email', async () => {
    const res = await post({
      ...GOOD,
      lang: 'ru',
      quantityTier: '250-500 pcs',
      productCategory: 'Верхняя одежда',
      targetDelivery: '2–3 месяца',
    })
    expect(where(res)).toBe('https://wear-run.com/ru/contact?sent=1#inquiry-done')

    const stored = rowsOf('inquiries')[0]?.[0]?.data
    expect(stored.message).toBe(
      [
        'Order quantity: 250-500 pcs',
        'Product category: Outerwear',
        'Target delivery: 2-3 months',
        '',
        GOOD.message,
      ].join('\n'),
    )
    expect(emailBody().text).toContain('Quantity: 250-500 pcs')
    expect(emailBody().text).toContain('Category: Outerwear')
    expect(emailBody().text).toContain('Delivery: 2-3 months')
  })
})

describe('a bad or missing field', () => {
  it('names the failing fields in the address, and stores and sends nothing', async () => {
    const res = await post({ name: '', email: 'nope', message: '' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe(
      'https://wear-run.com/contact?error=invalid&fields=name,email,message,phone#inquiry-problem',
    )
    expect(storedOnlyRefusalCounts()).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('treats a POST with nothing in it as invalid, never a 500', async () => {
    const res = await post({})
    expect(res.status).toBe(303)
    expect(where(res)).toContain('error=invalid')
  })

  it('answers a body that is not a form with error=unreadable', async () => {
    const res = await POST(
      new Request('https://wear-run.com/contact/submit', {
        method: 'POST',
        body: 'plain text',
        headers: { 'content-type': 'text/plain' },
      }) as NextRequest,
    )
    expect(where(res)).toBe('https://wear-run.com/contact?error=unreadable#inquiry-problem')
    expect(storedOnlyRefusalCounts()).toBe(true)
  })

  it('thanks a bot that fills the hidden field, and stores and sends nothing', async () => {
    const res = await post({ ...GOOD, website: 'https://spam.example' })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(storedOnlyRefusalCounts()).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

/*
 * The robot that sent 61 of production's 69 spam inquiries (2026-11-10), in shape: a lower-case
 * "google", one sentence in both the job and the subject box, and a calling code no country has.
 */
const ROBOT = {
  name: 'RobertFot',
  company: 'google',
  jobTitle: 'Hallo i write about prices',
  subject: 'Hallo i write about prices',
  email: 'robot@example.com',
  phoneCode: '8316',
  phone: '89528415162',
  message: 'Hai, saya ingin tahu harga Anda.',
}

describe('a spam inquiry (owner, 2026-11-10)', () => {
  it('is thanked like anyone, kept as spam with its reasons, and NOT emailed or counted', async () => {
    const res = await post(ROBOT)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')).toHaveLength(1)
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({
      data: {
        status: 'spam',
        notified: false,
        notifyError:
          'Not emailed: held as spam (robot-company, job-is-subject, unknown-dial-code).',
      },
      overrideAccess: true,
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rowsOf('events')).toHaveLength(0)
  })

  /*
   * WEB-14 (audit, 29 Nov 2026; owner, 30 Nov: keep the files of held messages too). A held message
   * used to lose its files, so a real buyer caught by mistake could be let out of the hold without
   * the tech pack they sent. The files go to the same PRIVATE collection, against the held row, and
   * still nothing is emailed.
   */
  it('keeps its files, against the held row, in the private collection, and emails nothing', async () => {
    payload.create.mockImplementation(async (args: { collection: string }) =>
      args.collection === 'inquiries' ? { id: 41 } : { id: 1 },
    )
    await post(ROBOT, { files: [new File([PDF], 'prices.pdf', { type: 'application/pdf' })] })
    expect(rowsOf('inquiry-files')).toHaveLength(1)
    expect(rowsOf('inquiry-files')[0]?.[0]).toMatchObject({
      collection: 'inquiry-files',
      data: { inquiry: 41 },
      file: { name: 'prices.pdf', mimetype: 'application/pdf' },
      overrideAccess: true,
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rowsOf('events')).toHaveLength(0)
  })

  it('writes a file that will not save onto the held row, and still thanks the sender', async () => {
    payload.create.mockImplementation(async (args: { collection: string }) => {
      if (args.collection === 'inquiry-files') throw new Error('R2 down')
      return { id: 41 }
    })
    const res = await post(ROBOT, { files: [new File([PDF], 'prices.pdf')] })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'inquiries',
        id: 41,
        data: { filesError: expect.stringContaining('R2 down') },
      }),
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  // The control: the same post with ONE field made human is a normal, emailed inquiry.
  it('a buyer who differs from it in every signal is emailed as usual', async () => {
    await post({ ...ROBOT, company: 'Google', jobTitle: 'Merch lead', phoneCode: '44' })
    expect(rowsOf('inquiries')[0]?.[0].data.status).toBe('new')
    expect(fetchMock).toHaveBeenCalledTimes(2) // the notice and the receipt
  })
})

describe('a refused file', () => {
  it('refuses a program renamed .pdf whole, with the reason as a code, and stores nothing', async () => {
    const exe = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'tech.pdf')
    const res = await post(GOOD, { files: [exe] })
    expect(where(res)).toBe('https://wear-run.com/contact?error=files&reason=type#inquiry-problem')
    expect(storedOnlyRefusalCounts()).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a sixth file', async () => {
    const files = Array.from({ length: 6 }, (_, i) => new File([PDF], `p${i}.pdf`))
    const res = await post(GOOD, { files })
    expect(where(res)).toContain('error=files&reason=too-many')
    expect(storedOnlyRefusalCounts()).toBe(true)
  })
})

/*
 * WEB-02 (audit, 29 Nov 2026): a refused attempt used to leave no trace, so a form refusing every
 * buyer of one kind looked like a quiet week. Each refusal is now one `events` row with the reason
 * code alone, which the weekly digest counts (`diagnosticsDigest.test.ts` runs that SQL).
 */
describe('a refusal is counted, by its reason alone (WEB-02)', () => {
  const counts = () =>
    rowsOf('events')
      .map(([args]) => args.data)
      .filter((data) => data.event === 'form_refused')

  it('counts a refused file by its reason, and nothing the sender typed or named', async () => {
    const exe = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'Amy Buyer CV.pdf')
    await post(GOOD, { files: [exe], ip: '203.0.113.50' })
    expect(counts()).toEqual([
      {
        type: 'analytics',
        event: 'form_refused',
        placement: 'site-contact-form',
        message: 'files-type',
      },
    ])
    const stored = JSON.stringify(rowsOf('events'))
    for (const personal of ['Amy', 'amy@example.com', 'Hoodies', 'CV.pdf', '203.0.113.50'])
      expect(stored).not.toContain(personal)
  })

  it('counts a missing field with the field names only', async () => {
    await post({ ...GOOD, email: 'nope', name: '' })
    expect(counts()).toEqual([
      expect.objectContaining({ message: 'invalid', variant: 'email,name' }),
    ])
  })

  it('counts each kind of refusal under its own code', async () => {
    await post(GOOD, { files: Array.from({ length: 6 }, (_, i) => new File([PDF], `p${i}.pdf`)) })
    for (let i = 0; i <= MAX_PER_IP; i += 1) await post(GOOD, { ip: '203.0.113.51' })
    expect(counts().map((row) => row.message)).toEqual(['files-too-many', 'too-many'])
  })

  it('a refusal still reaches the sender when the count cannot be written', async () => {
    payload.create.mockRejectedValue(new Error('D1 down'))
    const res = await post({ ...GOOD, email: 'nope' })
    expect(where(res)).toContain('error=invalid')
  })

  it('counts at most 60 a minute in one Worker, so a robot cannot flood the table', async () => {
    for (let i = 0; i < 65; i += 1) await post({ ...GOOD, email: 'nope' })
    expect(counts()).toHaveLength(60)
  })
})

describe('a rate-limited sender', () => {
  it('refuses the sixth inquiry from one address, and not another address', async () => {
    for (let i = 0; i < MAX_PER_IP; i += 1) {
      expect(where(await post(GOOD, { ip: '203.0.113.9' })), `inquiry ${i + 1}`).toContain('sent=1')
    }
    const sixth = await post(GOOD, { ip: '203.0.113.9' })
    expect(where(sixth)).toBe('https://wear-run.com/contact?error=too-many#inquiry-problem')
    expect(rowsOf('inquiries')).toHaveLength(MAX_PER_IP)

    expect(where(await post(GOOD, { ip: '203.0.113.10' }))).toContain('sent=1')
  })

  it('does not spend the allowance on refused forms: after six refusals a good one goes', async () => {
    for (let i = 0; i < MAX_PER_IP + 1; i += 1) {
      const refused = await post({ ...GOOD, email: 'nope' }, { ip: '203.0.113.11' })
      expect(where(refused)).toContain('error=invalid')
    }
    expect(where(await post(GOOD, { ip: '203.0.113.11' }))).toContain('sent=1')
  })

  it('reads the address from x-forwarded-for when cf-connecting-ip is absent', async () => {
    for (let i = 0; i < MAX_PER_IP; i += 1) {
      await post(GOOD, { headers: { 'x-forwarded-for': '203.0.113.12' } })
    }
    const sixth = await post(GOOD, { headers: { 'x-forwarded-for': '203.0.113.12' } })
    expect(where(sixth)).toContain('error=too-many')
  })
})

describe('when something fails after the form is accepted', () => {
  it('says so, and sends nothing, when the inquiry cannot be stored', async () => {
    payload.create.mockRejectedValue(new Error('D1 is down'))
    const res = await post()
    expect(where(res)).toBe('https://wear-run.com/contact?error=storage#inquiry-problem')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('still thanks the buyer when Resend refuses, and writes the reason onto the row', async () => {
    fetchMock.mockResolvedValue(new Response('domain not verified', { status: 403 }))
    const res = await post()
    expect(where(res)).toContain('sent=1')
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'inquiries',
      id: 7,
      data: { notified: false, notifyError: 'Resend answered 403: domain not verified' },
      overrideAccess: true,
    })
  })

  it('still thanks the buyer when Resend cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('network down'))
    const res = await post()
    expect(where(res)).toContain('sent=1')
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { notified: false, notifyError: 'Error: network down' },
      }),
    )
  })

  it('still thanks the buyer, and says why, when the Worker holds no Resend key', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    const res = await post()
    expect(where(res)).toContain('sent=1')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { notified: false, notifyError: 'RESEND_API_KEY is not set on this Worker' },
      }),
    )
  })

  it('records a file that will not save, names it in the email, and still thanks the buyer', async () => {
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'inquiry-files') throw new Error('R2 refused')
      return { id: 7 }
    })
    const res = await post(GOOD, { files: [new File([PDF], 'tech.pdf')] })
    expect(where(res)).toContain('sent=1')
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'inquiries',
      id: 7,
      data: { filesError: 'Not saved: tech.pdf (Error: R2 refused)' },
      overrideAccess: true,
    })
    expect(emailBody().text).toContain('Files NOT saved: Not saved: tech.pdf (Error: R2 refused)')
  })

  it('still thanks the buyer when the row cannot be annotated or the count cannot be written', async () => {
    payload.update.mockRejectedValue(new Error('locked'))
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'events') throw new Error('events down')
      return { id: 7 }
    })
    const res = await post()
    expect(where(res)).toContain('sent=1')
  })
})

/*
 * The security review of 2026-11-10: the receipt goes to an unproven address, so a robot could
 * have us mail a stranger over and over. One receipt per address per day, counted in the database.
 */
describe('the buyer receipt is bounded per mailbox', () => {
  it('is sent for the first inquiry from a mailbox in a day, read from the database', async () => {
    await post(GOOD)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(payload.find.mock.calls[0]?.[0]).toMatchObject({
      collection: 'inquiries',
      where: { and: [expect.anything(), { id: { not_equals: 7 } }] },
      select: { email: true },
    })
  })

  it('is NOT sent again to the same mailbox, however its address is spelt', async () => {
    payload.find.mockResolvedValue({ docs: [{ email: 'Amy+quotes@Example.com' }] })
    await post(GOOD)
    expect(fetchMock).toHaveBeenCalledTimes(1) // the team's notice only
    expect(emailBody().to).toEqual(['sales@example.com'])
  })

  it('is not sent when the day\u2019s inquiries cannot be read, and the buyer is still thanked', async () => {
    payload.find.mockRejectedValue(new Error('D1 down'))
    const res = await post(GOOD)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

/*
 * Turnstile (owner, 11 Nov 2026; `lib/turnstile.ts`). `fetchMock` answers Cloudflare's siteverify
 * by URL and Resend otherwise, so each case is the request production would make.
 */
describe('Turnstile on the contact form', () => {
  const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
  const cloudflareSays = (success: boolean, status = 200) =>
    fetchMock.mockImplementation(async (url: string) =>
      String(url) === SITEVERIFY
        ? new Response(JSON.stringify({ success }), { status })
        : new Response('{}', { status: 200 }),
    )
  const toResend = () => fetchMock.mock.calls.filter(([url]) => String(url) !== SITEVERIFY)
  const toCloudflare = () => fetchMock.mock.calls.filter(([url]) => String(url) === SITEVERIFY)

  it('a token Cloudflare accepts: stored and emailed as usual', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(true)
    const res = await post({ ...GOOD, 'cf-turnstile-response': 'good-token' })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({ data: { status: 'new' } })
    expect(toCloudflare()).toHaveLength(1)
    expect(toResend().length).toBeGreaterThan(0)
  })

  it('a token Cloudflare rejects: thanked, kept as spam with the reason, and sends one metadata-only team alert', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(false)
    const res = await post({ ...GOOD, 'cf-turnstile-response': 'forged' })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({
      data: { status: 'spam', notifyError: 'Not emailed: held as spam (turnstile-failed).' },
    })
    expect(toResend()).toHaveLength(1)
    const alert = JSON.parse(toResend()[0]?.[1].body as string)
    expect(alert.to).toEqual(['sales@example.com'])
    expect(alert.subject).toContain('RA-00007')
    expect(alert.subject).toContain('turnstile-failed')
    expect(alert.text).toContain('RA-00007')
    expect(alert.text).toContain('held for: turnstile-failed · 0 files')
    expect(alert.text).toContain('https://cms.wear-run.help/admin/collections/inquiries/7')
    expect(alert.html).toBeUndefined()
    // Zero buyer PII or message text in the metadata-only alert.
    const serialized = JSON.stringify(alert)
    for (const pii of [GOOD.name, GOOD.email, GOOD.phone, GOOD.message])
      expect(serialized).not.toContain(pii)
    expect(rowsOf('events')).toHaveLength(0)
  })

  // Held for the robot check alone, it may be a buyer: until 2 Jan 2027 they were thanked and nothing was saved.
  it('held for the robot check alone and not stored: the buyer is told, not thanked', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(true)
    payload.create.mockRejectedValue(new Error('D1 is down'))
    expect(where(await post(GOOD))).toBe(
      'https://wear-run.com/contact?error=storage#inquiry-problem',
    )
    // A robot its own words give away still learns nothing.
    expect(where(await post({ ...GOOD, company: 'google' }))).toBe(
      'https://wear-run.com/contact?sent=1#inquiry-done',
    )
  })

  it('no token at all (a robot posting directly, or scripting off): kept as spam, never refused, sends metadata-only alert', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(true)
    const res = await post(GOOD)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({
      data: { status: 'spam', notifyError: 'Not emailed: held as spam (turnstile-missing).' },
    })
    expect(toCloudflare()).toHaveLength(0)
    expect(toResend()).toHaveLength(1)
    const alert = JSON.parse(toResend()[0]?.[1].body as string)
    expect(alert.text).toContain('RA-00007')
    expect(alert.text).toContain('held for: turnstile-missing · 0 files')
    expect(alert.text).toContain('https://cms.wear-run.help/admin/collections/inquiries/7')
  })

  /*
   * WEB-14's case from production: in November 1 of 25 held messages was held ONLY for
   * `turnstile-missing`, a buyer-shaped message with no other spam sign. Its tech pack is kept,
   * and an immediate metadata-only alert goes to the team with the file count and admin link
   * (no buyer PII or message text).
   */
  it('a buyer-shaped message held only for a missing token keeps its tech pack and sends one metadata-only alert', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(true)
    payload.create.mockImplementation(async (args: { collection: string }) =>
      args.collection === 'inquiries' ? { id: 52 } : { id: 1 },
    )
    await post(GOOD, { files: [new File([PDF], 'Tech pack')] })
    expect(rowsOf('inquiries')[0]?.[0].data.status).toBe('spam')
    expect(rowsOf('inquiry-files')[0]?.[0]).toMatchObject({
      data: { inquiry: 52 },
      file: { name: 'Tech pack.pdf' },
    })
    expect(toResend()).toHaveLength(1)
    const alert = JSON.parse(toResend()[0]?.[1].body as string)
    expect(alert.to).toEqual(['sales@example.com'])
    expect(alert.text).toContain('RA-00052')
    expect(alert.text).toContain('held for: turnstile-missing · 1 file')
    expect(alert.text).toContain('https://cms.wear-run.help/admin/collections/inquiries/52')
    const serialized = JSON.stringify(alert)
    for (const pii of [GOOD.name, GOOD.email, GOOD.phone, GOOD.message, 'Tech pack'])
      expect(serialized).not.toContain(pii)
  })

  it('a real token minted on another site (WEB-16): thanked, HELD with its own reason, sends one metadata-only alert', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    fetchMock.mockImplementation(async (url: string) =>
      String(url) === SITEVERIFY
        ? new Response(JSON.stringify({ success: true, hostname: 'evil.example' }))
        : new Response('{}', { status: 200 }),
    )
    const res = await post({ ...GOOD, 'cf-turnstile-response': 'borrowed' })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({
      data: { status: 'spam', notifyError: 'Not emailed: held as spam (turnstile-mismatch).' },
    })
    expect(toResend()).toHaveLength(1)
    const alert = JSON.parse(toResend()[0]?.[1].body as string)
    expect(alert.text).toContain('held for: turnstile-mismatch · 0 files')
  })

  it('content spam with a missing or failed Turnstile token still sends NO instant email', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(false)
    const res = await post({ ...ROBOT, 'cf-turnstile-response': 'forged' })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({
      data: {
        status: 'spam',
        notifyError:
          'Not emailed: held as spam (robot-company, job-is-subject, unknown-dial-code, turnstile-failed).',
      },
    })
    expect(toResend()).toHaveLength(0)
  })

  it('offloads the immediate Turnstile-only hold alert via ctx.waitUntil when available', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(true)
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    const res = await post(GOOD)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(waitUntil).toHaveBeenCalledTimes(1)
    await pending
    expect(toResend()).toHaveLength(1)
  })

  it('Cloudflare down: the inquiry goes on as before Turnstile', async () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret')
    cloudflareSays(false, 503)
    const res = await post({ ...GOOD, 'cf-turnstile-response': 'tok' })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({ data: { status: 'new' } })
    expect(toResend().length).toBeGreaterThan(0)
  })

  it('no secret set yet: nothing is checked and a token-less inquiry is emailed as before', async () => {
    const res = await post(GOOD)
    expect(rowsOf('inquiries')[0]?.[0]).toMatchObject({ data: { status: 'new' } })
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(toCloudflare()).toHaveLength(0)
  })
})

describe('a form sent from the Russian page (Russian section, 2026-11-15)', () => {
  it('sends a Russian buyer with a missing field back to /ru/contact, not the English page', async () => {
    const res = await post({ lang: 'ru' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe(
      'https://wear-run.com/ru/contact?error=invalid&fields=name,email,message,phone#inquiry-problem',
    )
    expect(rowsOf('inquiries')).toHaveLength(0)
  })

  it('thanks a Russian buyer on /ru/contact, and tells the team the form was Russian', async () => {
    const res = await post({ ...GOOD, lang: 'ru' })
    expect(where(res)).toBe('https://wear-run.com/ru/contact?sent=1#inquiry-done')
    expect(emailBody().text).toContain('Language: Russian (/ru/contact)')
    expect(emailBody().html).toContain('Russian (/ru/contact)')
    // The stored row is the English page's: no new column, nothing the admin does not know.
    expect(rowsOf('inquiries')[0]?.[0].data).not.toHaveProperty('lang')
  })

  it('sends a Russian buyer the Russian receipt, and an English buyer the English one', async () => {
    await post({ ...GOOD, lang: 'ru' })
    const russian = JSON.parse(fetchMock.mock.calls[1]?.[1].body as string)
    expect(russian.to).toEqual(['amy@example.com'])
    expect(russian.subject).toBe('Мы получили ваш запрос\u00a0— RUN APPAREL (RA-00007)')
    expect(russian.html).toContain('<html lang="ru">')
    fetchMock.mockClear()
    await post(GOOD)
    const english = JSON.parse(fetchMock.mock.calls[1]?.[1].body as string)
    expect(english.subject).toBe('We have your inquiry — RUN APPAREL (RA-00007)')
    expect(english.html).toContain('<html lang="en">')
  })

  it('leaves an English form exactly as it was: no language line, the English page', async () => {
    const res = await post(GOOD)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(emailBody().text).not.toContain('Language:')
  })
})

describe('post-save offloading via waitUntil and memoized settings', () => {
  const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

  it('reads site-settings at most once per submission across team notice and buyer receipt', async () => {
    const res = await post(GOOD)
    expect(res.status).toBe(303)
    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(payload.findGlobal).toHaveBeenCalledWith({ slug: 'site-settings', depth: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('returns 303 immediately after storing the row and files, and finishes post-save work in ctx.waitUntil', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    let releaseBackground!: () => void
    const backgroundGate = new Promise<void>((resolve) => {
      releaseBackground = resolve
    })
    fetchMock.mockImplementation(async () => {
      await backgroundGate
      return new Response('{}', { status: 200 })
    })

    const res = await post(GOOD, { files: [new File([PDF], 'tech.pdf')] })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    // Inquiry and attachment are already persisted before returning confirmation.
    expect(rowsOf('inquiries')).toHaveLength(1)
    expect(rowsOf('inquiry-files')).toHaveLength(1)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(pending).toBeInstanceOf(Promise)
    // Notification annotation has not completed yet because Resend is still pending.
    expect(payload.update).not.toHaveBeenCalled()

    releaseBackground()
    await pending

    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'inquiries',
      id: 7,
      data: { notified: true },
      overrideAccess: true,
    })
    expect(rowsOf('events')).toHaveLength(1)
  })

  it('returns 200 JSON immediately for x-form-progress: 1 while offloading post-save work', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    const res = await post(GOOD, { headers: { 'x-form-progress': '1' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ to: '/contact?sent=1#inquiry-done' })
    expect(waitUntil).toHaveBeenCalledTimes(1)

    await pending
    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('records notified: false in the background when Resend fails during a waitUntil request', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })
    fetchMock.mockRejectedValue(new Error('Resend outage'))

    const res = await post(GOOD)
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    expect(waitUntil).toHaveBeenCalledTimes(1)

    await pending
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'inquiries',
      id: 7,
      data: { notified: false, notifyError: 'Error: Resend outage' },
      overrideAccess: true,
    })
  })

  it('does not include Resend or post-save D1 latency in confirmation response time when ctx.waitUntil is present', async () => {
    const D1_MS = 35
    const RESEND_MS = 120
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    payload.create.mockImplementation(async () => {
      await delay(D1_MS)
      return { id: 7 }
    })
    payload.findGlobal.mockImplementation(async () => {
      await delay(D1_MS)
      return { email: 'sales@example.com' }
    })
    payload.find.mockImplementation(async () => {
      await delay(D1_MS)
      return { docs: [] }
    })
    payload.update.mockImplementation(async () => {
      await delay(D1_MS)
      return {}
    })
    fetchMock.mockImplementation(async () => {
      await delay(RESEND_MS)
      return new Response('{}', { status: 200 })
    })

    const started = performance.now()
    const res = await post(GOOD)
    const elapsed = performance.now() - started

    expect(res.status).toBe(303)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    // Only the single inquiries create (~35 ms) ran before responding; waiting for Resend (120 ms)
    // or post-save D1 queries would push elapsed well past RESEND_MS.
    expect(elapsed).toBeLessThan(RESEND_MS)

    await pending
    expect(payload.findGlobal).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(rowsOf('events')).toHaveLength(1)
  })

  it('offloads refusal telemetry writes to ctx.waitUntil without delaying the refusal response', async () => {
    const D1_MS = 120
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    payload.create.mockImplementation(async () => {
      await delay(D1_MS)
      return { id: 7 }
    })

    const started = performance.now()
    const res = await post({ ...GOOD, email: 'not-an-email' })
    const elapsed = performance.now() - started

    expect(res.status).toBe(303)
    expect(where(res)).toBe(
      'https://wear-run.com/contact?error=invalid&fields=email#inquiry-problem',
    )
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(pending).toBeInstanceOf(Promise)
    expect(elapsed).toBeLessThan(D1_MS)

    await pending
    expect(payload.create).toHaveBeenCalledWith({
      collection: 'events',
      data: {
        type: 'analytics',
        event: 'form_refused',
        placement: 'site-contact-form',
        message: 'invalid',
        variant: 'email',
      },
      overrideAccess: true,
    })
  })

  it('resolves the waitUntil refusal promise cleanly when payload.create rejects', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })
    payload.create.mockRejectedValue(new Error('D1 down'))

    const res = await post({ ...GOOD, email: 'not-an-email' })
    expect(res.status).toBe(303)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    await expect(pending).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      '[site-contact-form] refusal not counted:',
      'invalid',
      expect.any(Error),
    )
  })

  it('returns before calling getCloudflareContext once the per-minute refusal cap is reached', async () => {
    const waitUntil = vi.fn()
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    for (let i = 0; i < REFUSAL_COUNTS_PER_MINUTE; i += 1) {
      await post({ ...GOOD, email: 'not-an-email' })
    }
    expect(waitUntil).toHaveBeenCalledTimes(REFUSAL_COUNTS_PER_MINUTE)
    expect(getCloudflareContext).toHaveBeenCalledTimes(REFUSAL_COUNTS_PER_MINUTE)

    const capped = await post({ ...GOOD, email: 'not-an-email' })
    expect(capped.status).toBe(303)
    expect(waitUntil).toHaveBeenCalledTimes(REFUSAL_COUNTS_PER_MINUTE)
    expect(getCloudflareContext).toHaveBeenCalledTimes(REFUSAL_COUNTS_PER_MINUTE)
  })
})

describe('unreadable POST locale fallback', () => {
  const postUnreadable = (headers: Record<string, string> = {}) =>
    POST(
      new Request('https://wear-run.com/contact/submit', {
        method: 'POST',
        body: 'not-multipart',
        headers: { 'content-type': 'multipart/form-data; boundary=broken', ...headers },
      }) as NextRequest,
    )

  it('redirects Russian visitors back to /ru/contact when the same-origin Referer is Russian', async () => {
    const res = await postUnreadable({ referer: 'https://wear-run.com/ru/contact' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/ru/contact?error=unreadable#inquiry-problem')
    expect(storedOnlyRefusalCounts()).toBe(true)
  })

  it('defaults safely to /contact when Referer is missing, malformed, English, or cross-origin', async () => {
    const cases: Record<string, string>[] = [
      {},
      { referer: 'not a valid url' },
      { referer: 'https://wear-run.com/contact' },
      { referer: 'https://evil.example/ru/contact' },
    ]
    for (const headers of cases) {
      const res = await postUnreadable(headers)
      expect(res.status).toBe(303)
      expect(where(res)).toBe('https://wear-run.com/contact?error=unreadable#inquiry-problem')
    }
  })
})

describe('HMAC submission proof', () => {
  const SECRET = 'contact-route-proof-secret-12345'

  it('appends a valid inquiry-scoped proof only after a genuine status:new D1 insert (EN, RU, and JS progress)', async () => {
    vi.stubEnv('PAYLOAD_SECRET', SECRET)

    const enRes = await post(GOOD)
    const enUrl = new URL(where(enRes) ?? '')
    expect(enUrl.pathname).toBe('/contact')
    expect(enUrl.searchParams.get('sent')).toBe('1')
    expect(enUrl.hash).toBe('#inquiry-done')
    const enProof = enUrl.searchParams.get('proof') ?? undefined
    expect(await verifySubmissionProof(enProof, INQUIRY_PROOF_SCOPE)).toBe(true)

    const ruRes = await post({ ...GOOD, lang: 'ru' })
    const ruUrl = new URL(where(ruRes) ?? '')
    expect(ruUrl.pathname).toBe('/ru/contact')
    expect(
      await verifySubmissionProof(
        ruUrl.searchParams.get('proof') ?? undefined,
        INQUIRY_PROOF_SCOPE,
      ),
    ).toBe(true)

    const jsRes = await post(GOOD, { headers: { 'x-form-progress': '1' } })
    const { to } = (await jsRes.json()) as { to: string }
    const jsUrl = new URL(to, 'https://wear-run.com')
    expect(jsUrl.searchParams.get('sent')).toBe('1')
    expect(
      await verifySubmissionProof(
        jsUrl.searchParams.get('proof') ?? undefined,
        INQUIRY_PROOF_SCOPE,
      ),
    ).toBe(true)
  })

  it('omits proof for honeypot, content spam, Turnstile spam holds, and refused submissions', async () => {
    vi.stubEnv('PAYLOAD_SECRET', SECRET)

    const honeypot = await post({ ...GOOD, website: 'https://spam.example' })
    expect(where(honeypot)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    const contentSpam = await post(ROBOT)
    expect(where(contentSpam)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    vi.stubEnv('TURNSTILE_SECRET', 'turnstile-secret')
    const turnstileHold = await post(GOOD)
    expect(where(turnstileHold)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    vi.stubEnv('TURNSTILE_SECRET', '')

    const invalid = await post({ ...GOOD, email: 'bad' })
    expect(new URL(where(invalid) ?? '').searchParams.has('proof')).toBe(false)

    payload.create.mockRejectedValueOnce(new Error('D1 down'))
    const storageFail = await post(GOOD)
    expect(new URL(where(storageFail) ?? '').searchParams.has('proof')).toBe(false)
  })
})

describe('multi-garment quote submission', () => {
  const CATALOG = [
    {
      slug: 'r-snp',
      productName: 'Raglan Training Top',
      productCode: 'R-SNP',
      category: 'Teamwear',
      garmentType: '',
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug: 'scrum-olive',
      colourNames: ['Scrum Olive'],
      colours: [{ slug: 'scrum-olive', name: 'Scrum Olive', swatch: null, image: null }],
      updatedAt: null,
      model: null,
    },
    {
      slug: 'rxps',
      productName: 'Performance Short',
      productCode: 'RXPS',
      category: 'Teamwear',
      garmentType: '',
      shortDescription: '',
      posterUrl: null,
      posterAlt: '',
      defaultColourSlug: 'wine',
      colourNames: ['Wine'],
      colours: [{ slug: 'wine', name: 'Wine', swatch: null, image: null }],
      updatedAt: null,
      model: null,
    },
  ]

  function postForm(form: FormData): Promise<Response> {
    return POST(
      new Request('https://wear-run.com/contact/submit', {
        method: 'POST',
        body: form,
      }) as NextRequest,
    )
  }

  it('resolves published garments server-side, ignores unknown slugs, sets default subject, and appends kit list', async () => {
    getProductCards.mockResolvedValue(CATALOG)
    const form = new FormData()
    for (const [k, v] of Object.entries(GOOD)) form.set(k, v)
    form.append('garments', 'r-snp:scrum-olive')
    form.append('garments', 'rxps:wine')
    form.append('garments', 'draft-only:black')
    form.set('garmentQty:r-snp:scrum-olive', '250')
    form.set('garmentQty:rxps:wine', '120')

    const res = await postForm(form)
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    const stored = rowsOf('inquiries')[0]?.[0].data
    expect(stored.subject).toBe('Quote for 2 garments: R-SNP, RXPS')
    expect(stored.message).toContain('Hoodies for a club.')
    expect(stored.message).toContain('Selected garments:')
    expect(stored.message).toContain('- Raglan Training Top (R-SNP) — Scrum Olive (qty: 250)')
    expect(stored.message).toContain('- Performance Short (RXPS) — Wine (qty: 120)')
    expect(stored.message).not.toContain('draft-only')
  })

  // The two together were cut at 5,000 characters, so a long spec lost its garments (audit, 2 Jan 2027).
  it('keeps every garment and quantity under a message of the full length', async () => {
    getProductCards.mockResolvedValue(CATALOG)
    const form = new FormData()
    for (const [k, v] of Object.entries(GOOD)) form.set(k, v)
    form.set('message', 'x'.repeat(5000))
    form.append('garments', 'r-snp:scrum-olive')
    form.set('garmentQty:r-snp:scrum-olive', '250')
    await postForm(form)
    const { message } = rowsOf('inquiries')[0]?.[0].data ?? {}
    expect(message).toContain('x'.repeat(5000))
    expect(message).toMatch(/Scrum Olive \(qty: 250\)$/)
  })

  // The catalogue reader answers a failed read with no garments; the buyer's choice was then dropped.
  it('keeps the chosen garments by their addresses when the catalogue cannot be read', async () => {
    getProductCards.mockResolvedValue([])
    const form = new FormData()
    for (const [k, v] of Object.entries(GOOD)) form.set(k, v)
    form.append('garments', 'r-snp:scrum-olive')
    form.append('garments', 'rxps:wine')
    form.set('garmentQty:r-snp:scrum-olive', '250')
    form.append('garments', '<a href="//x.example">y</a>:now')

    const res = await postForm(form)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')
    const { message } = rowsOf('inquiries')[0]?.[0].data ?? {}
    expect(message).toContain('Hoodies for a club.')
    expect(message).toContain('- /products/r-snp/scrum-olive (qty: 250)')
    expect(message).toContain('- /products/rxps/wine')
    // An edited form can put letters, digits and hyphens there, never a link or markup.
    expect(message).not.toMatch(/[<>"]|x\.example/)
  })

  it('persists the full multi-garment inquiry with notified: false when Resend fails', async () => {
    getProductCards.mockResolvedValue(CATALOG)
    fetchMock.mockRejectedValue(new Error('Resend outage'))

    const form = new FormData()
    for (const [k, v] of Object.entries(GOOD)) form.set(k, v)
    form.append('garments', 'r-snp:scrum-olive')
    form.append('garments', 'rxps:wine')
    form.set('garmentQty:r-snp:scrum-olive', '250')

    const res = await postForm(form)
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    expect(rowsOf('inquiries')).toHaveLength(1)
    expect(rowsOf('inquiries')[0]?.[0].data).toMatchObject({
      subject: 'Quote for 2 garments: R-SNP, RXPS',
      status: 'new',
      notified: false,
    })
    expect(rowsOf('inquiries')[0]?.[0].data.message).toContain(
      '- Raglan Training Top (R-SNP) — Scrum Olive (qty: 250)',
    )
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'inquiries',
      id: 7,
      data: { notified: false, notifyError: 'Error: Resend outage' },
      overrideAccess: true,
    })
  })
})

describe('first-party inquiry attribution', () => {
  it('derives AI Search server-side, ignores client-tampered channel, stores all fields, and emails sales without leaking into buyer receipt', async () => {
    const res = await post({
      ...GOOD,
      acquisitionChannel: 'Tampered Channel',
      landingPage: '/custom-outerwear-manufacturer?utm_source=chatgpt.com',
      // Not the fallback (`/contact`), so a server that ignored the field would fail here.
      sourcePage: '/products/r-taz/coral',
      referrerDomain: 'https://www.chatgpt.com/c/1234',
      utmSource: 'chatgpt.com',
      utmMedium: 'ai',
      utmCampaign: 'outerwear',
    })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    expect(rowsOf('inquiries')).toHaveLength(1)
    expect(rowsOf('inquiries')[0]?.[0].data).toMatchObject({
      acquisitionChannel: 'AI Search',
      landingPage: '/custom-outerwear-manufacturer',
      sourcePage: '/products/r-taz/coral',
      referrerDomain: 'chatgpt.com',
      utmSource: 'chatgpt.com',
      utmMedium: 'ai',
      utmCampaign: 'outerwear',
      locale: 'en',
      status: 'new',
    })

    // Sales email includes acquisition summary in both plain text and HTML.
    const teamMail = emailBody()
    expect(teamMail.text).toContain('Channel: AI Search')
    expect(teamMail.text).toContain('Landing: /custom-outerwear-manufacturer')
    expect(teamMail.text).toContain('Source:  /products/r-taz/coral')
    expect(teamMail.text).toContain('UTM source: chatgpt.com')
    expect(teamMail.html).toContain('>Acquisition<')
    expect(teamMail.html).toContain('AI Search')
    expect(teamMail.html).toContain('/custom-outerwear-manufacturer')

    // Buyer receipt must NEVER echo attribution fields or URLs.
    const receiptMail = JSON.parse(fetchMock.mock.calls[1]?.[1].body as string)
    expect(receiptMail.text).not.toContain('AI Search')
    expect(receiptMail.text).not.toContain('chatgpt.com')
    expect(receiptMail.text).not.toContain('/custom-outerwear-manufacturer')
    expect(receiptMail.html).not.toContain('AI Search')
    expect(receiptMail.html).not.toContain('chatgpt.com')
    expect(receiptMail.html).not.toContain('/custom-outerwear-manufacturer')
  })

  it('stores attribution metadata on spam-held inquiries without sending instant sales emails', async () => {
    const res = await post({
      ...GOOD,
      message: 'Buy cheap SEO backlinks and crypto guest posts at https://spam.example',
      landingPage: '/custom-outerwear-manufacturer',
      sourcePage: '/contact',
      utmSource: 'chatgpt.com',
    })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/contact?sent=1#inquiry-done')

    expect(rowsOf('inquiries')).toHaveLength(1)
    expect(rowsOf('inquiries')[0]?.[0].data).toMatchObject({
      status: 'spam',
      notified: false,
      acquisitionChannel: 'AI Search',
      landingPage: '/custom-outerwear-manufacturer',
      sourcePage: '/contact',
      utmSource: 'chatgpt.com',
      locale: 'en',
    })
    // Content-spam holds send no instant sales email and no buyer receipt.
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
