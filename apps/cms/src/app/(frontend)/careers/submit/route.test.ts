import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetApplicationRate, MAX_PER_IP } from '../../../../lib/applicationRate'
import { __resetRefusalCounts } from '../../../../lib/formRefusals'
import { __resetInquiryRate } from '../../../../lib/inquiryRate'

/**
 * `POST /careers/submit`, held end to end with Payload and Resend replaced by recorders.
 *
 * Written 2026-10-25 BEFORE the careers and contact routes shared their sending code, to pin what
 * an applicant is told and what is stored, so the shared module could be proven to change
 * neither. `route.test.ts` in `contact/submit/` is its twin; what differs here is the inbox
 * (always `hr@`), the optional email, the one CV and the counters of its own.
 */

const { payload, getCloudflareContext } = vi.hoisted(() => ({
  payload: {
    create: vi.fn(),
    update: vi.fn(),
    findGlobal: vi.fn(),
  },
  getCloudflareContext: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext }))

const fetchMock = vi.fn()

import { POST } from './route'

/** A PDF that ENDS like one (the byte check reads `%%EOF` and `xref`). */
const PDF = '%PDF-1.7\n1 0 obj<<>>endobj\nxref\n0 1\ntrailer<<>>\nstartxref\n9\n%%EOF\n'

/** A floor applicant: name, phone and role alone. */
const GOOD = { name: 'Imran Bashir', phone: '300 1234567', phoneCode: '+92', role: 'Cutting' }

function post(
  fields: Record<string, string> = GOOD,
  options: { ip?: string; cv?: File[]; headers?: Record<string, string> } = {},
): Promise<Response> {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  for (const file of options.cv ?? []) form.append('cv', file)
  const headers: Record<string, string> = { ...options.headers }
  if (options.ip) headers['cf-connecting-ip'] = options.ip
  return POST(
    new Request('https://wear-run.com/careers/submit', {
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
  __resetApplicationRate()
  __resetInquiryRate()
  __resetRefusalCounts()
  getCloudflareContext.mockReset().mockRejectedValue(new Error('no cloudflare context'))
  payload.create.mockReset().mockResolvedValue({ id: 9 })
  payload.update.mockReset().mockResolvedValue({})
  payload.findGlobal.mockReset().mockResolvedValue({ email: 'sales@example.com' })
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

describe('a good application', () => {
  it('is stored, emailed to hr@ and counted, and the applicant is sent to the thank-you panel', async () => {
    const res = await post()
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/careers?sent=1#application-done')

    expect(rowsOf('job-applications')).toHaveLength(1)
    expect(rowsOf('job-applications')[0]?.[0]).toMatchObject({
      data: {
        name: 'Imran Bashir',
        phone: '+92 300 1234567',
        role: 'Cutting',
        status: 'new',
        notified: false,
      },
      overrideAccess: true,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.resend.com/emails')
    expect(fetchMock.mock.calls[0]?.[1].headers).toEqual({
      authorization: 'Bearer test-key',
      'content-type': 'application/json',
    })
    expect(emailBody()).toMatchObject({
      from: 'RUN APPAREL careers <inquiries@wear-run.help>',
      to: ['hr@wear-run.com'],
      subject: 'Job application — Cutting — Imran Bashir',
    })
    expect(emailBody().text).toContain(
      'Open:    https://cms.wear-run.help/admin/collections/job-applications/9',
    )
    // The settings' inbox belongs to the contact form; applications never read it.
    expect(payload.findGlobal).not.toHaveBeenCalled()

    expect(payload.update).toHaveBeenCalledWith({
      collection: 'job-applications',
      id: 9,
      data: { notified: true },
      overrideAccess: true,
    })
    expect(rowsOf('events')[0]?.[0]).toMatchObject({
      data: { type: 'analytics', event: 'application_submitted', placement: 'site-careers-form' },
      overrideAccess: true,
    })
  })

  it('sets no reply-to without an email, and sets one when the applicant gave an email', async () => {
    await post()
    expect(emailBody()).not.toHaveProperty('reply_to')

    fetchMock.mockClear()
    await post({ ...GOOD, email: 'imran@example.com' })
    expect(emailBody().reply_to).toBe('imran@example.com')
  })

  it('stores the application BEFORE mail is attempted', async () => {
    const order: string[] = []
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      order.push(`create:${collection}`)
      return { id: 9 }
    })
    fetchMock.mockImplementation(async () => {
      order.push('mail')
      return new Response('{}')
    })
    await post()
    expect(order.indexOf('create:job-applications')).toBeGreaterThanOrEqual(0)
    expect(order.indexOf('create:job-applications')).toBeLessThan(order.indexOf('mail'))
  })

  it('gets the address as data, not a redirect, when the page uploads it itself', async () => {
    const res = await post(GOOD, { headers: { 'x-form-progress': '1' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ to: '/careers?sent=1#application-done' })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('stores a CV against its application, in the private collection, and names it in the email', async () => {
    const res = await post(GOOD, { cv: [new File([PDF], 'my cv.pdf')] })
    expect(where(res)).toContain('sent=1')
    const stored = rowsOf('application-files')
    expect(stored).toHaveLength(1)
    expect(stored[0]?.[0]).toMatchObject({
      data: { application: 9 },
      file: { mimetype: 'application/pdf', size: PDF.length },
      overrideAccess: true,
    })
    expect(Buffer.isBuffer(stored[0]?.[0].file.data)).toBe(true)
    expect(emailBody().text).toMatch(/CV: {6}.*\.pdf \(1 KB\)/)
  })

  it('takes an empty picker (one empty part) as no CV at all', async () => {
    const res = await post(GOOD, { cv: [new File([], '')] })
    expect(where(res)).toContain('sent=1')
    expect(rowsOf('application-files')).toHaveLength(0)
  })
})

describe('a bad or missing field', () => {
  it('names the failing fields in the address, and stores and sends nothing', async () => {
    const res = await post({ name: '', phone: '12', role: 'not-a-role', email: 'nope' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe(
      'https://wear-run.com/careers?error=invalid&fields=name,phone,role,email#application-problem',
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
      new Request('https://wear-run.com/careers/submit', {
        method: 'POST',
        body: 'plain text',
        headers: { 'content-type': 'text/plain' },
      }) as NextRequest,
    )
    expect(where(res)).toBe('https://wear-run.com/careers?error=unreadable#application-problem')
    expect(storedOnlyRefusalCounts()).toBe(true)
  })

  it('thanks a bot that fills the hidden field, and stores and sends nothing', async () => {
    const res = await post({ ...GOOD, website: 'https://spam.example' })
    expect(where(res)).toBe('https://wear-run.com/careers?sent=1#application-done')
    expect(storedOnlyRefusalCounts()).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('a refused CV', () => {
  it('refuses a program renamed .pdf whole, with the reason as a code, and stores nothing', async () => {
    const exe = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'cv.pdf')
    const res = await post(GOOD, { cv: [exe] })
    expect(where(res)).toBe(
      'https://wear-run.com/careers?error=files&reason=type#application-problem',
    )
    expect(storedOnlyRefusalCounts()).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a second file (one CV only)', async () => {
    const res = await post(GOOD, { cv: [new File([PDF], 'a.pdf'), new File([PDF], 'b.pdf')] })
    expect(where(res)).toContain('error=files&reason=too-many')
    expect(storedOnlyRefusalCounts()).toBe(true)
  })

  // WEB-02: the careers form's refusals are counted too, under its own name, by reason alone.
  it('counts a refusal as the careers form’s, with nothing the applicant typed', async () => {
    await post({ ...GOOD, name: '' }, { cv: [new File([PDF], 'Imran Bashir CV.pdf')] })
    const counted = rowsOf('events').map(([args]) => args.data)
    expect(counted).toEqual([
      {
        type: 'analytics',
        event: 'form_refused',
        placement: 'site-careers-form',
        message: 'invalid',
        variant: 'name',
      },
    ])
    expect(JSON.stringify(counted)).not.toMatch(/Imran|Bashir|300 1234567/)
  })

  it('refuses a design file the contact form would take', async () => {
    const psd = new File([new Uint8Array([0x38, 0x42, 0x50, 0x53, 0, 1])], 'portfolio.psd')
    const res = await post(GOOD, { cv: [psd] })
    expect(where(res)).toContain('error=files&reason=type')
  })
})

describe('a rate-limited sender', () => {
  it('refuses the sixth application from one address, and not another address', async () => {
    for (let i = 0; i < MAX_PER_IP; i += 1) {
      expect(where(await post(GOOD, { ip: '203.0.113.9' })), `application ${i + 1}`).toContain(
        'sent=1',
      )
    }
    const sixth = await post(GOOD, { ip: '203.0.113.9' })
    expect(where(sixth)).toBe('https://wear-run.com/careers?error=too-many#application-problem')
    expect(rowsOf('job-applications')).toHaveLength(MAX_PER_IP)

    expect(where(await post(GOOD, { ip: '203.0.113.10' }))).toContain('sent=1')
  })

  it('does not spend the allowance on refused forms: after six refusals a good one goes', async () => {
    for (let i = 0; i < MAX_PER_IP + 1; i += 1) {
      const refused = await post({ ...GOOD, phone: '12' }, { ip: '203.0.113.11' })
      expect(where(refused)).toContain('error=invalid')
    }
    expect(where(await post(GOOD, { ip: '203.0.113.11' }))).toContain('sent=1')
  })

  it('counts apart from the contact form: a spent inquiry allowance does not block an application', async () => {
    const { checkInquiryRate } = await import('../../../../lib/inquiryRate')
    for (let i = 0; i < MAX_PER_IP; i += 1) checkInquiryRate('203.0.113.13', Date.now())
    expect(checkInquiryRate('203.0.113.13', Date.now())).toBe(false)
    expect(where(await post(GOOD, { ip: '203.0.113.13' }))).toContain('sent=1')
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
  it('says so, and sends nothing, when the application cannot be stored', async () => {
    payload.create.mockRejectedValue(new Error('D1 is down'))
    const res = await post()
    expect(where(res)).toBe('https://wear-run.com/careers?error=storage#application-problem')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('still thanks the applicant when Resend refuses, and writes the reason onto the row', async () => {
    fetchMock.mockResolvedValue(new Response('domain not verified', { status: 403 }))
    const res = await post()
    expect(where(res)).toContain('sent=1')
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'job-applications',
      id: 9,
      data: { notified: false, notifyError: 'Resend answered 403: domain not verified' },
      overrideAccess: true,
    })
  })

  it('still thanks the applicant when Resend cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('network down'))
    const res = await post()
    expect(where(res)).toContain('sent=1')
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { notified: false, notifyError: 'Error: network down' },
      }),
    )
  })

  it('still thanks the applicant, and says why, when the Worker holds no Resend key', async () => {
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

  it('records a CV that will not save, names it in the email, and still thanks the applicant', async () => {
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'application-files') throw new Error('R2 refused')
      return { id: 9 }
    })
    const res = await post(GOOD, { cv: [new File([PDF], 'cv.pdf')] })
    expect(where(res)).toContain('sent=1')
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'job-applications',
      id: 9,
      data: { filesError: 'Not saved: cv.pdf (Error: R2 refused)' },
      overrideAccess: true,
    })
    expect(emailBody().text).toContain('CV NOT saved: Not saved: cv.pdf (Error: R2 refused)')
  })

  /*
   * INF-14 (audit, 29 Nov 2026): a CV's file name is often the applicant's own name, and it reached
   * the Worker's logs (Workers Logs, kept by Cloudflare) when the CV would not save. The row and the
   * email to hr@ still name the file: they are where the team needs it, behind a login.
   */
  it('logs a CV that will not save WITHOUT its file name', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'application-files') throw new Error('R2 refused')
      return { id: 9 }
    })
    await post(GOOD, { cv: [new File([PDF], 'Imran Bashir CV.pdf')] })
    const lines = logged.mock.calls.map((call) => call.map(String).join(' '))
    expect(lines.some((line) => line.includes('the CV was not'))).toBe(true)
    expect(lines.join('\n')).not.toContain('Imran Bashir')
  })

  it('still thanks the applicant when the row cannot be annotated or the count cannot be written', async () => {
    payload.update.mockRejectedValue(new Error('locked'))
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'events') throw new Error('events down')
      return { id: 9 }
    })
    const res = await post()
    expect(where(res)).toContain('sent=1')
  })
})

describe('post-save offloading via waitUntil', () => {
  const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

  it('returns 303 immediately after storing the application and CV, and finishes post-save work in ctx.waitUntil', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    let releaseMail!: () => void
    const mailGate = new Promise<void>((resolve) => {
      releaseMail = resolve
    })
    fetchMock.mockImplementation(async () => {
      await mailGate
      return new Response('{}', { status: 200 })
    })

    const res = await post(GOOD, { cv: [new File([PDF], 'cv.pdf')] })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/careers?sent=1#application-done')
    expect(rowsOf('job-applications')).toHaveLength(1)
    expect(rowsOf('application-files')).toHaveLength(1)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(payload.update).not.toHaveBeenCalled()

    releaseMail()
    await pending

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(payload.update).toHaveBeenCalledWith({
      collection: 'job-applications',
      id: 9,
      data: { notified: true },
      overrideAccess: true,
    })
    expect(rowsOf('events')).toHaveLength(1)
  })

  it('does not include Resend or analytics latency in confirmation response time when ctx.waitUntil is present', async () => {
    const D1_MS = 35
    const RESEND_MS = 120
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    payload.create.mockImplementation(async () => {
      await delay(D1_MS)
      return { id: 9 }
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
    expect(elapsed).toBeLessThan(RESEND_MS)

    await pending
    expect(fetchMock).toHaveBeenCalledTimes(1)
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
      return { id: 9 }
    })

    const started = performance.now()
    const res = await post({ ...GOOD, phone: '12' })
    const elapsed = performance.now() - started

    expect(res.status).toBe(303)
    expect(where(res)).toBe(
      'https://wear-run.com/careers?error=invalid&fields=phone#application-problem',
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
        placement: 'site-careers-form',
        message: 'invalid',
        variant: 'phone',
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

    const res = await post({ ...GOOD, phone: '12' })
    expect(res.status).toBe(303)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    await expect(pending).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(
      '[site-careers-form] refusal not counted:',
      'invalid',
      expect.any(Error),
    )
  })
})

describe('unreadable POST locale fallback', () => {
  const postUnreadable = (headers: Record<string, string> = {}) =>
    POST(
      new Request('https://wear-run.com/careers/submit', {
        method: 'POST',
        body: 'not-multipart',
        headers: { 'content-type': 'multipart/form-data; boundary=broken', ...headers },
      }) as NextRequest,
    )

  it('redirects Russian visitors back to /ru/careers when the same-origin Referer is Russian', async () => {
    const res = await postUnreadable({ referer: 'https://wear-run.com/ru/careers' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe('https://wear-run.com/ru/careers?error=unreadable#application-problem')
    expect(storedOnlyRefusalCounts()).toBe(true)
  })

  it('defaults safely to /careers when Referer is missing, malformed, English, or cross-origin', async () => {
    const cases: Record<string, string>[] = [
      {},
      { referer: 'not a valid url' },
      { referer: 'https://wear-run.com/careers' },
      { referer: 'https://evil.example/ru/careers' },
    ]
    for (const headers of cases) {
      const res = await postUnreadable(headers)
      expect(res.status).toBe(303)
      expect(where(res)).toBe('https://wear-run.com/careers?error=unreadable#application-problem')
    }
  })
})
