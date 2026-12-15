import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { templateProofScope, verifySubmissionProof } from '../../../../../lib/submissionProof'
import { __resetTemplateDownloadRate, MAX_PER_IP } from '../../../../../lib/templateDownloadRate'

/**
 * `POST /guides/tech-pack-template/download`, held end to end with Payload and Resend replaced by
 * recorders (the contact route's test pattern). What it pins: a good request is stored as waiting,
 * then noticed to inquiry@ and the owner, then counted, and thanked with NO file (owner, 11 Dec 2026:
 * a template is a request he decides); a refused one stores nothing and is sent back by code; and a
 * yes to updates is recorded only when given.
 */

const payload = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  findGlobal: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))

const fetchMock = vi.fn()

import { POST } from './route'

const GOOD = {
  name: 'Amy Buyer',
  email: 'amy@clubco.example',
  company: 'Club Co',
  country: 'Canada',
}

function post(
  fields: Record<string, string> = GOOD,
  options: { ip?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  const headers: Record<string, string> = { ...options.headers }
  if (options.ip) headers['cf-connecting-ip'] = options.ip
  return POST(
    new Request('https://wear-run.com/guides/tech-pack-template/download', {
      method: 'POST',
      body: form,
      headers,
    }) as NextRequest,
  )
}

const where = (res: Response) => res.headers.get('location')
const rowsOf = (collection: string) =>
  payload.create.mock.calls.filter(([args]) => args.collection === collection)
const emailBody = () => JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)
const THANKS = 'https://wear-run.com/guides/tech-pack-template?sent=1#template-problem'
/** The thanks, and nothing to save: no file, no attachment header, an empty body. */
const isTheThanks = async (res: Response, to = THANKS) =>
  res.status === 303 &&
  where(res) === to &&
  res.headers.get('content-disposition') === null &&
  (await res.arrayBuffer()).byteLength === 0

beforeEach(() => {
  __resetTemplateDownloadRate()
  payload.create.mockReset().mockResolvedValue({ id: 12 })
  payload.update.mockReset().mockResolvedValue({})
  payload.findGlobal.mockReset().mockResolvedValue({ email: ' inquiry@example.com ' })
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  vi.stubEnv('TEMPLATE_NOTICE_OWNER', 'owner@example.com')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('a good request', () => {
  it('is stored as waiting, then noticed to inquiry@ and the owner, then counted, and thanked with no file', async () => {
    const res = await post({ ...GOOD, jobTitle: 'Buyer', whatsapp: '+1 416 555 0100' })
    expect(await isTheThanks(res)).toBe(true)

    expect(rowsOf('template-downloads')).toHaveLength(1)
    expect(rowsOf('template-downloads')[0]?.[0]).toMatchObject({
      data: {
        template: 'tech-pack',
        name: 'Amy Buyer',
        email: 'amy@clubco.example',
        company: 'Club Co',
        country: 'Canada',
        jobTitle: 'Buyer',
        whatsapp: '+1 416 555 0100',
        updates: false,
        notified: false,
        requestStatus: 'requested',
        language: 'en',
      },
      overrideAccess: true,
    })
    // An unticked box leaves no consent time behind.
    expect(rowsOf('template-downloads')[0]?.[0].data).not.toHaveProperty('updatesAt')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const mail = emailBody()
    expect(mail.to).toEqual(['inquiry@example.com', 'owner@example.com'])
    expect(mail.reply_to).toBe('amy@clubco.example')
    expect(mail.subject).toBe('Template request — Club Co (Canada)')
    expect(mail.attachments).toBeUndefined()
    expect(mail.text.split('\n')[0]).toBe(
      'A request for the tech pack template. Nothing is sent until you approve it.',
    )
    expect(mail.text).toContain('Updates:   no — send them nothing unless they write to us first')
    expect(mail.text).toContain('https://cms.wear-run.help/admin/collections/template-downloads/12')

    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 12,
        data: { notified: true },
      }),
    )
    expect(rowsOf('events')[0]?.[0].data).toEqual({
      type: 'analytics',
      event: 'template_download',
      placement: 'tech-pack-guide',
    })
  })

  it('records a yes to updates, with its time, only when the box sent exactly its value', async () => {
    await post({ ...GOOD, updates: 'yes' })
    const yes = rowsOf('template-downloads')[0]?.[0].data
    expect(yes.updates).toBe(true)
    expect(typeof yes.updatesAt).toBe('string')
    expect(emailBody().text).toContain('YES, they asked for occasional updates')

    // NEGATIVE CONTROL: anything but the box's own value is a no ("on", "true" are not consent).
    for (const crafted of ['on', 'true', 'YES', '1']) {
      payload.create.mockClear()
      await post({ ...GOOD, updates: crafted })
      expect(rowsOf('template-downloads')[0]?.[0].data.updates, crafted).toBe(false)
    }
  })

  it('still thanks them, and records why, when the notice cannot be sent', async () => {
    fetchMock.mockResolvedValue(new Response('domain not verified', { status: 403 }))
    const res = await post()
    expect(await isTheThanks(res)).toBe(true)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { notified: false, notifyError: expect.stringContaining('Resend answered 403') },
      }),
    )
  })

  it('sends the notice to inquiry@ alone when the Worker has no owner address', async () => {
    vi.stubEnv('TEMPLATE_NOTICE_OWNER', '')
    await post()
    expect(emailBody().to).toEqual(['inquiry@example.com'])
  })
})

describe('a refused download', () => {
  it('names the empty and malformed fields by code, never by value, and stores nothing', async () => {
    const res = await post({ name: '', email: 'not-an-email', company: 'Club Co', country: '' })
    expect(res.status).toBe(303)
    expect(where(res)).toBe(
      'https://wear-run.com/guides/tech-pack-template?error=invalid&fields=name,email,country#template-problem',
    )
    expect(where(res)).not.toContain('not-an-email')
    expect(payload.create).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says so when the request cannot be saved', async () => {
    payload.create.mockRejectedValueOnce(new Error('D1 is down'))
    const res = await post()
    expect(where(res)).toBe(
      'https://wear-run.com/guides/tech-pack-template?error=storage#template-problem',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a tripped honeypot looks like success, and nothing is stored or sent', async () => {
    const res = await post({ ...GOOD, website: 'http://spam.example' })
    expect(await isTheThanks(res)).toBe(true)
    expect(payload.create).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it(`the ${MAX_PER_IP + 1}th request from one address in the window is refused; another address is not`, async () => {
    for (let i = 0; i < MAX_PER_IP; i++) {
      expect(where(await post(GOOD, { ip: '203.0.113.9' }))).toBe(THANKS)
    }
    expect(where(await post(GOOD, { ip: '203.0.113.9' }))).toContain('?error=too-many')
    expect(where(await post(GOOD, { ip: '198.51.100.4' }))).toBe(THANKS)
  })

  it("the page's own script gets the refusal as data, not a redirect", async () => {
    const res = await post({ ...GOOD, email: '' }, { headers: { 'x-form-progress': '1' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      to: '/guides/tech-pack-template?error=invalid&fields=email#template-problem',
    })
  })
})

/*
 * The Russian guide's form posts `lang=ru` (Russian section, 2026-11-15). What would have to break
 * for these to fail: a Russian visitor's refusal landing on the English page, the team's email not
 * saying the form was the Russian page's, or the English flow changing.
 */
describe('from the Russian guide', () => {
  it('sends a refusal back to the Russian page, by the same code', async () => {
    const res = await post({
      name: '',
      email: 'amy@clubco.example',
      company: 'Club Co',
      country: 'Canada',
      lang: 'ru',
    })
    expect(where(res)).toBe(
      'https://wear-run.com/ru/guides/tech-pack-template?error=invalid&fields=name#template-problem',
    )
    payload.create.mockRejectedValueOnce(new Error('D1 is down'))
    expect(where(await post({ ...GOOD, lang: 'ru' }))).toBe(
      'https://wear-run.com/ru/guides/tech-pack-template?error=storage#template-problem',
    )
  })

  it('thanks them on the Russian page, keeps the language, and tells the team', async () => {
    const res = await post({ ...GOOD, lang: 'ru' })
    expect(
      await isTheThanks(
        res,
        'https://wear-run.com/ru/guides/tech-pack-template?sent=1#template-problem',
      ),
    ).toBe(true)
    expect(rowsOf('template-downloads')[0]?.[0].data.language).toBe('ru')
    expect(emailBody().text).toContain('Language:  Russian (/ru/guides/tech-pack-template)')
  })

  it('leaves an English request in English', async () => {
    await post()
    expect(emailBody().text).not.toContain('Language:')
    const res = await post({
      name: '',
      email: 'amy@clubco.example',
      company: 'Club Co',
      country: 'Canada',
    })
    expect(where(res)).toBe(
      'https://wear-run.com/guides/tech-pack-template?error=invalid&fields=name#template-problem',
    )
  })
})

describe('HMAC submission proof', () => {
  const SECRET = 'test-template-proof-secret-123456'

  it('appends a valid tech-pack-scoped proof only after a genuine D1 insert (EN, RU, and JS progress)', async () => {
    vi.stubEnv('PAYLOAD_SECRET', SECRET)

    const enRes = await post(GOOD)
    const enUrl = new URL(where(enRes) ?? '')
    expect(enUrl.pathname).toBe('/guides/tech-pack-template')
    expect(enUrl.searchParams.get('sent')).toBe('1')
    expect(enUrl.hash).toBe('#template-problem')
    const enProof = enUrl.searchParams.get('proof') ?? undefined
    expect(await verifySubmissionProof(enProof, templateProofScope('tech-pack'))).toBe(true)
    expect(await verifySubmissionProof(enProof, templateProofScope('size-chart'))).toBe(false)

    const ruRes = await post({ ...GOOD, lang: 'ru' })
    const ruUrl = new URL(where(ruRes) ?? '')
    expect(ruUrl.pathname).toBe('/ru/guides/tech-pack-template')
    expect(
      await verifySubmissionProof(
        ruUrl.searchParams.get('proof') ?? undefined,
        templateProofScope('tech-pack'),
      ),
    ).toBe(true)

    const jsRes = await post(GOOD, { headers: { 'x-form-progress': '1' } })
    const { to } = (await jsRes.json()) as { to: string }
    const jsUrl = new URL(to, 'https://wear-run.com')
    expect(jsUrl.searchParams.get('sent')).toBe('1')
    expect(
      await verifySubmissionProof(
        jsUrl.searchParams.get('proof') ?? undefined,
        templateProofScope('tech-pack'),
      ),
    ).toBe(true)
  })

  it('omits proof on honeypot and refused submissions even when PAYLOAD_SECRET is set', async () => {
    vi.stubEnv('PAYLOAD_SECRET', SECRET)

    const honeypot = await post({ ...GOOD, website: 'http://spam.example' })
    expect(where(honeypot)).toBe(THANKS)
    expect(new URL(where(honeypot) ?? '').searchParams.has('proof')).toBe(false)

    const honeypotJs = await post(
      { ...GOOD, website: 'http://spam.example' },
      { headers: { 'x-form-progress': '1' } },
    )
    expect(await honeypotJs.json()).toEqual({
      to: '/guides/tech-pack-template?sent=1#template-problem',
    })

    payload.create.mockRejectedValueOnce(new Error('D1 down'))
    const storageFail = await post(GOOD)
    expect(new URL(where(storageFail) ?? '').searchParams.has('proof')).toBe(false)

    const invalid = await post({ ...GOOD, email: 'bad' })
    expect(new URL(where(invalid) ?? '').searchParams.has('proof')).toBe(false)
  })
})
