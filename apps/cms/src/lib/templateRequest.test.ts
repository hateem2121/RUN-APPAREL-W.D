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
 * would have to break for these to fail: a template emailed without a press, emailed twice, emailed
 * to anyone but the person who asked, sent with another template's file or in the wrong language, a
 * failed send recorded as sent, or a declined request that writes to the person.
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
const payload = {
  findByID: vi.fn(),
  findGlobal: vi.fn(),
  update: vi.fn(),
}
const asPayload = payload as unknown as Parameters<typeof approveRequest>[0]
const OWNER = { id: 1, email: 'owner@example.com' }
const NOW = new Date('2026-12-11T09:30:00.000Z')
const sent = () => JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  payload.findByID.mockReset().mockResolvedValue({ ...ROW })
  payload.findGlobal.mockReset().mockResolvedValue({ email: 'inquiry@example.com' })
  payload.update.mockReset().mockResolvedValue({})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('approve and send', () => {
  it('emails the person their own template, attached, then records who sent it and when', async () => {
    expect(await approveRequest(asPayload, 7, OWNER, NOW)).toEqual({ ok: true, status: 'sent' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const mail = sent()
    expect(mail.to).toEqual(['amy@clubco.example'])
    expect(mail.reply_to).toBe('inquiry@example.com')
    expect(mail.subject).toBe('Your costing sheet from RUN APPAREL')
    expect(mail.text).toContain('Hello Amy Buyer,')
    expect(mail.attachments).toHaveLength(1)
    expect(mail.attachments[0].filename).toBe(TEMPLATE_CATALOG['costing-sheet'].fileName)
    expect(Buffer.from(mail.attachments[0].content, 'base64')).toEqual(
      Buffer.from(TEMPLATE_FILES['costing-sheet']()),
    )

    expect(payload.update).toHaveBeenCalledTimes(1)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 7,
        data: {
          requestStatus: 'sent',
          decidedAt: NOW.toISOString(),
          decidedBy: 'owner@example.com',
          sendError: null,
        },
      }),
    )
  })

  it('writes in Russian to a request from a Russian guide', async () => {
    payload.findByID.mockResolvedValue({ ...ROW, template: 'tech-pack', language: 'ru' })
    await approveRequest(asPayload, 7, OWNER, NOW)
    const mail = sent()
    expect(mail.subject).toBe('Ваш шаблон технического задания (ТЗ, техпакета) от RUN APPAREL')
    expect(mail.text).toContain('Здравствуйте, Amy Buyer!')
    expect(mail.attachments[0].filename).toBe(TEMPLATE_CATALOG['tech-pack'].fileName)
  })

  it('leaves the request waiting, with the reason, when the email is not accepted', async () => {
    fetchMock.mockResolvedValue(new Response('domain not verified', { status: 403 }))
    const result = await approveRequest(asPayload, 7, OWNER, NOW)
    expect(result).toMatchObject({ ok: false, status: 502 })
    expect(payload.update).toHaveBeenCalledTimes(1)
    const [call] = payload.update.mock.calls[0] ?? []
    const { data } = call as { data: Record<string, unknown> }
    expect(data).not.toHaveProperty('requestStatus')
    expect(String(data.sendError)).toContain('Resend answered 403')
  })
})

describe('only a request still waiting is decided', () => {
  for (const requestStatus of ['sent', 'declined', null]) {
    it(`a request ${requestStatus ?? 'from before requests'} is refused, and nothing is sent or changed`, async () => {
      payload.findByID.mockResolvedValue({ ...ROW, requestStatus })
      for (const decide of [approveRequest, declineRequest]) {
        expect(await decide(asPayload, 7, OWNER, NOW)).toMatchObject({ ok: false, status: 409 })
      }
      expect(fetchMock).not.toHaveBeenCalled()
      expect(payload.update).not.toHaveBeenCalled()
    })
  }

  it('a request that does not exist is a 404, and nothing is sent', async () => {
    payload.findByID.mockRejectedValue(new Error('Not Found'))
    expect(await approveRequest(asPayload, 99, OWNER, NOW)).toMatchObject({
      ok: false,
      status: 404,
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('decline', () => {
  it('sends nothing to the person and records who declined it and when', async () => {
    expect(await declineRequest(asPayload, 7, OWNER, NOW)).toEqual({ ok: true, status: 'declined' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 7,
        data: {
          requestStatus: 'declined',
          decidedAt: NOW.toISOString(),
          decidedBy: 'owner@example.com',
        },
      }),
    )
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
