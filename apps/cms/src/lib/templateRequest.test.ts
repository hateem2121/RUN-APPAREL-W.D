import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEMPLATE_CATALOG } from './templateCatalog'
import {
  approveRequest,
  declineRequest,
  TEMPLATE_FILES,
  templateSentEmail,
} from './templateRequest'

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))

/**
 * "Approve and send" and "Decline" (owner, 11 Dec 2026: a template is a request he decides). What
 * would have to break for these to fail: a template emailed without a press, emailed twice (two
 * presses, or a retry after a late answer), emailed to anyone but the person who asked, sent with
 * another template's file or in the wrong language, a failed send recorded as sent, or a declined
 * request that writes to the person.
 */

const ROW = {
  id: 7,
  template: 'costing-sheet' as const,
  name: 'Amy Buyer',
  email: 'amy@clubco.example',
  company: 'Club Co',
  country: 'Canada',
  language: 'en' as const,
  requestStatus: 'requested' as const,
}

const fetchMock = vi.fn()
const run = vi.fn()
const payload = {
  findByID: vi.fn(),
  findGlobal: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  db: { drizzle: { run } },
}
const asPayload = payload as unknown as Parameters<typeof approveRequest>[0]
const OWNER = { id: 1, email: 'owner@example.com' }
const NOW = new Date('2026-12-11T09:30:00.000Z')
const sent = () => JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)
/** The one statement a decision runs, as text, to read what it changes and when. */
const statement = (call = 0) => JSON.stringify(run.mock.calls[call]?.[0])
/** D1's answer to an UPDATE that changed `n` rows. */
const changed = (n: number) => ({ meta: { changes: n } })
const updateData = (call = 0) => {
  const [args] = payload.update.mock.calls[call] ?? []
  return (args as { data: Record<string, unknown> }).data
}

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  payload.findByID.mockReset().mockResolvedValue({ ...ROW })
  payload.findGlobal.mockReset().mockResolvedValue({ email: 'inquiry@example.com' })
  payload.update.mockReset().mockResolvedValue({})
  payload.create.mockReset().mockResolvedValue({ id: 1 })
  run.mockReset().mockResolvedValue(changed(1))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('approve and send', () => {
  it('claims the request, emails the person their own template, then records who sent it and when', async () => {
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toEqual({ ok: true, status: 'sent' })

    // One statement moves it to sending, only while it is still waiting, before anything is sent.
    expect(run).toHaveBeenCalledTimes(1)
    expect(statement()).toContain('UPDATE template_downloads SET request_status = ')
    expect(statement()).toContain('sending')
    // Only while it is still in the state it was claimed from: here, waiting.
    expect(statement()).toContain('AND request_status = ')
    expect(statement()).toContain('"requested"')
    expect(run.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0] ?? 0)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const mail = sent()
    expect(mail.to).toEqual(['amy@clubco.example'])
    expect(mail.reply_to).toBe('inquiry@example.com')
    expect(mail.subject).toBe('Your costing sheet from RUN APPAREL')
    expect(mail.text).toContain('Hello Amy Buyer,')
    expect(mail.text).toContain('Thank you for your request. Your costing sheet is attached.')
    // A retry within 24 hours is answered by Resend without a second email.
    expect(fetchMock.mock.calls[0]?.[1].headers['idempotency-key']).toBe('template-request/7')
    expect(mail.attachments).toHaveLength(1)
    expect(mail.attachments[0].filename).toBe(TEMPLATE_CATALOG['costing-sheet'].fileName)
    expect(Buffer.from(mail.attachments[0].content, 'base64')).toEqual(
      Buffer.from(TEMPLATE_FILES['costing-sheet']()),
    )

    expect(payload.update).toHaveBeenCalledTimes(1)
    expect(updateData()).toEqual({
      requestStatus: 'sent',
      decidedAt: NOW.toISOString(),
      decidedBy: 'owner@example.com',
      sendError: null,
      // Sending it is a contact: the 2 years run from now.
      deleteAfter: '2028-12-11T09:30:00.000Z',
    })

    expect(payload.create).toHaveBeenCalledTimes(1)
    const eventCall = payload.create.mock.calls[0]?.[0] as {
      collection: string
      data: Record<string, unknown>
      overrideAccess: boolean
    }
    expect(eventCall).toEqual({
      collection: 'events',
      data: {
        type: 'analytics',
        event: 'template_approved',
        placement: TEMPLATE_CATALOG['costing-sheet'].placement,
      },
      overrideAccess: true,
    })
    expect(JSON.stringify(eventCall.data)).not.toContain(ROW.email)
    expect(JSON.stringify(eventCall.data)).not.toContain(ROW.name)
    expect(JSON.stringify(eventCall.data)).not.toContain(ROW.company)
  })

  it('still succeeds when recording the template_approved event fails', async () => {
    payload.create.mockRejectedValue(new Error('events unavailable'))
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toEqual({ ok: true, status: 'sent' })
  })

  it('writes in Russian to a request from a Russian guide', async () => {
    payload.findByID.mockResolvedValue({ ...ROW, template: 'tech-pack', language: 'ru' })
    await approveRequest(asPayload, 7, OWNER, NOW)
    const mail = sent()
    expect(mail.subject).toBe('Ваш шаблон технического задания (ТЗ, техпакета) от RUN APPAREL')
    expect(mail.text).toContain('Здравствуйте, Amy Buyer!')
    expect(mail.attachments[0].filename).toBe(TEMPLATE_CATALOG['tech-pack'].fileName)
  })

  it('puts the request back to waiting, with the reason and its time, when the email is not accepted', async () => {
    fetchMock.mockResolvedValue(new Response('domain not verified', { status: 403 }))
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toMatchObject({ ok: false, status: 502 })
    expect(payload.update).toHaveBeenCalledTimes(1)
    const data = updateData()
    expect(data.requestStatus).toBe('requested')
    expect(String(data.sendError)).toContain('Resend answered 403')
    expect(String(data.sendError)).toContain(NOW.toISOString())
    expect(data).not.toHaveProperty('decidedAt')
  })

  for (const status of [500, 409, 429]) {
    it(`marks it "may have been sent" on a ${status} answer, which may not mean it did not go`, async () => {
      fetchMock.mockResolvedValue(new Response('try later', { status }))
      expect(await approveRequest(asPayload, 7, OWNER, NOW)).toMatchObject({
        ok: false,
        status: 504,
      })
      expect(updateData().requestStatus).toBe('unsure')
    })
  }

  it('with no email key on the Worker nothing was attempted, so the request simply waits again', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toMatchObject({ ok: false, status: 502 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(updateData().requestStatus).toBe('requested')
  })

  it('a request that may have been sent stays so, even when a later attempt is clearly refused', async () => {
    // Claimed from "unsure": the first statement (from waiting) changes nothing, the second does.
    run.mockResolvedValueOnce(changed(0)).mockResolvedValueOnce(changed(1))
    payload.findByID.mockResolvedValue({ ...ROW, requestStatus: 'sending' })
    fetchMock.mockResolvedValue(new Response('invalid', { status: 422 }))
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toMatchObject({ ok: false, status: 504 })
    expect(statement(1)).toContain('"unsure"')
    // Never back to plain waiting: a press a day later must still see the warning.
    expect(updateData().requestStatus).toBe('unsure')
  })

  it('marks it "may have been sent" when the email service does not answer, not waiting', async () => {
    // A timeout or a network error: Resend may still have sent it, and its key lasts only 24 hours.
    fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'))
    const result = await approveRequest(asPayload, 7, OWNER, NOW)
    expect(result).toMatchObject({ ok: false, status: 504 })
    expect((result as { error: string }).error).toContain('check Resend for amy@clubco.example')
    const data = updateData()
    expect(data.requestStatus).toBe('unsure')
    expect(String(data.sendError)).toContain('it may have been delivered')
    expect(String(data.sendError)).toContain(NOW.toISOString())
  })

  it('a press that finds the request already claimed sends nothing and changes nothing', async () => {
    // Another tab or another admin got there first: the statement changed no row.
    run.mockResolvedValue(changed(0))
    payload.findByID.mockResolvedValue({ ...ROW, requestStatus: 'sending' })
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toEqual({
      ok: false,
      status: 409,
      error: 'This template is being sent now.',
    })
    expect(await declineRequest(asPayload, 7, OWNER, NOW)).toMatchObject({ ok: false, status: 409 })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(payload.update).not.toHaveBeenCalled()
  })
})

describe('only a request still waiting is decided', () => {
  for (const requestStatus of ['sent', 'declined', null]) {
    it(`a request ${requestStatus ?? 'from before requests'} is refused, and nothing is sent or changed`, async () => {
      run.mockResolvedValue(changed(0))
      payload.findByID.mockResolvedValue({ ...ROW, requestStatus })
      for (const decide of [approveRequest, declineRequest]) {
        expect(await decide(asPayload, 7, OWNER, NOW)).toMatchObject({ ok: false, status: 409 })
      }
      expect(fetchMock).not.toHaveBeenCalled()
      expect(payload.update).not.toHaveBeenCalled()
    })
  }

  it('a request that does not exist is a 404, and nothing is sent', async () => {
    run.mockResolvedValue(changed(0))
    payload.findByID.mockRejectedValue(new Error('Not Found'))
    expect(await approveRequest(asPayload, 99, OWNER, NOW)).toMatchObject({
      ok: false,
      status: 404,
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('decline', () => {
  it('claims it as declined in one statement, sends nothing, and records who and when', async () => {
    expect(await declineRequest(asPayload, 7, OWNER, NOW)).toEqual({
      ok: true,
      status: 'declined',
    })
    expect(statement()).toContain('declined')
    // Only while it is still in the state it was claimed from: here, waiting.
    expect(statement()).toContain('AND request_status = ')
    expect(statement()).toContain('"requested"')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
    expect(updateData()).toEqual({ decidedAt: NOW.toISOString(), decidedBy: 'owner@example.com' })
  })
})

it('every template has a file, an English email and a Russian one', () => {
  for (const template of Object.keys(TEMPLATE_CATALOG) as (keyof typeof TEMPLATE_CATALOG)[]) {
    expect(TEMPLATE_FILES[template]().byteLength, template).toBeGreaterThan(1000)
    for (const language of ['en', 'ru'] as const) {
      const mail = templateSentEmail({ template, name: 'Amy', language })
      expect(mail.subject, `${template} ${language}`).toMatch(/RUN APPAREL$/)
      expect(mail.text, `${template} ${language}`).toContain('wear-run.com')
    }
  }
})
