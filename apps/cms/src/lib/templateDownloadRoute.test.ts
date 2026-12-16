import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEMPLATE_CATALOG, type TemplateId } from './templateCatalog'
import { __resetTemplateDownloadRate } from './templateDownloadRate'

/**
 * A REQUEST, NOT A FILE, since 11 Dec 2026 (owner: "Treat it as a request that comes to me and I
 * decide"): each route stores the request as waiting, tells the team, and thanks the visitor; no
 * template leaves until the owner approves it (`templateRequest.test.ts`).
 *
 * The three download routes of 10 Dec 2026, each imported from its own route file, held end to end
 * with Payload and Resend replaced by recorders (the tech pack route's test pattern; that test still
 * holds the tech pack route). What would have to break for these to fail: a route storing another
 * template's id, handing out any file at all, storing a request not marked as waiting, sending a
 * refusal or the thanks to another guide, or an email that does not say which template was asked for.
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

import { POST as costPost } from '../app/(frontend)/guides/cost-to-start-an-activewear-brand/download/route'
import { POST as vettingPost } from '../app/(frontend)/guides/how-to-vet-a-clothing-manufacturer/download/route'
import { POST as patternPost } from '../app/(frontend)/guides/sportswear-pattern-making/download/route'

type Case = {
  template: Exclude<TemplateId, 'tech-pack'>
  post: (request: NextRequest) => Promise<Response>
  /** The email's first line, naming the template, and its last, naming the guide. */
  first: string
  last: string
}

const CASES: Case[] = [
  {
    template: 'size-chart',
    post: patternPost,
    first:
      'A request for the size chart and grading template. Nothing is sent until you approve it.',
    last: '— sent from the pattern making guide on wear-run.com',
  },
  {
    template: 'costing-sheet',
    post: costPost,
    first: 'A request for the costing sheet. Nothing is sent until you approve it.',
    last: '— sent from the cost guide on wear-run.com',
  },
  {
    template: 'factory-checklist',
    post: vettingPost,
    first: 'A request for the factory checklist. Nothing is sent until you approve it.',
    last: '— sent from the factory vetting guide on wear-run.com',
  },
]

const GOOD = {
  name: 'Amy Buyer',
  email: 'amy@clubco.example',
  company: 'Club Co',
  country: 'Canada',
}

function send(
  c: Case,
  fields: Record<string, string> = GOOD,
  headers: Record<string, string> = {},
): Promise<Response> {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  const page = TEMPLATE_CATALOG[c.template].page
  return c.post(
    new Request(`https://wear-run.com${page}/download`, {
      method: 'POST',
      body: form,
      headers,
    }) as NextRequest,
  )
}

const rowsOf = (collection: string) =>
  payload.create.mock.calls.filter(([args]) => args.collection === collection)
const emailBody = () => JSON.parse(fetchMock.mock.calls[0]?.[1].body as string)

beforeEach(() => {
  __resetTemplateDownloadRate()
  getCloudflareContext.mockReset().mockRejectedValue(new Error('no cloudflare context'))
  payload.create.mockReset().mockResolvedValue({ id: 31 })
  payload.update.mockReset().mockResolvedValue({})
  payload.findGlobal.mockReset().mockResolvedValue({ email: 'inquiry@example.com' })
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

describe.each(CASES)('POST $template', (c) => {
  const page = TEMPLATE_CATALOG[c.template].page

  it('stores the request as waiting under its own template, emails the team, and thanks them with no file', async () => {
    const res = await send(c, { ...GOOD, updates: 'yes' })
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(`https://wear-run.com${page}?sent=1#template-problem`)
    expect(res.headers.get('content-disposition')).toBeNull()
    expect((await res.arrayBuffer()).byteLength).toBe(0)
    const scripted = await send(c, GOOD, { 'x-form-progress': '1' })
    expect(await scripted.json()).toEqual({ to: `${page}?sent=1#template-problem` })

    // Two requests: the plain post and the scripted one.
    expect(rowsOf('template-downloads')).toHaveLength(2)
    const stored = rowsOf('template-downloads')[0]?.[0]
    expect(stored).toMatchObject({
      data: {
        template: c.template,
        name: 'Amy Buyer',
        updates: true,
        notified: false,
        requestStatus: 'requested',
        language: 'en',
      },
      overrideAccess: true,
    })
    expect(typeof stored.data.updatesAt).toBe('string')

    const mail = emailBody()
    expect(mail.to).toEqual(['inquiry@example.com', 'owner@example.com'])
    expect(mail.attachments).toBeUndefined()
    expect(mail.reply_to).toBe('amy@clubco.example')
    const lines = (mail.text as string).split('\n')
    expect(lines[0]).toBe(c.first)
    expect(lines.at(-1)).toBe(c.last)
    expect(mail.text).toContain('https://cms.wear-run.help/admin/collections/template-downloads/31')

    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 31,
        data: { notified: true },
      }),
    )
    expect(rowsOf('events')[0]?.[0].data).toEqual({
      type: 'analytics',
      event: 'template_download',
      placement: TEMPLATE_CATALOG[c.template].placement,
    })
  })

  it('sends a refusal back to its own guide, English or Russian, and stores nothing', async () => {
    const empty = { ...GOOD, name: '' }
    expect((await send(c, empty)).headers.get('location')).toBe(
      `https://wear-run.com${page}?error=invalid&fields=name#template-problem`,
    )
    expect((await send(c, { ...empty, lang: 'ru' })).headers.get('location')).toBe(
      `https://wear-run.com/ru${page}?error=invalid&fields=name#template-problem`,
    )
    const scripted = await send(c, empty, { 'x-form-progress': '1' })
    expect(await scripted.json()).toEqual({
      to: `${page}?error=invalid&fields=name#template-problem`,
    })
    expect(payload.create).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('says so when the request cannot be saved, and the honeypot is thanked like a person', async () => {
    payload.create.mockRejectedValueOnce(new Error('D1 is down'))
    expect((await send(c)).headers.get('location')).toBe(
      `https://wear-run.com${page}?error=storage#template-problem`,
    )
    const bot = await send(c, { ...GOOD, website: 'http://spam.example' })
    expect(bot.headers.get('location')).toBe(`https://wear-run.com${page}?sent=1#template-problem`)
    expect(rowsOf('template-downloads')).toHaveLength(1) // only the failed save above
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tells the team when the form was the Russian guide’s, keeps it, and thanks them there', async () => {
    const res = await send(c, { ...GOOD, lang: 'ru' })
    expect(res.headers.get('location')).toBe(
      `https://wear-run.com/ru${page}?sent=1#template-problem`,
    )
    expect(rowsOf('template-downloads')[0]?.[0].data.language).toBe('ru')
    expect(emailBody().text).toContain(`Language:  Russian (/ru${page})`)
  })

  it('keeps Russian visitors on /ru when an unreadable POST has a same-origin Russian Referer', async () => {
    const postUnreadable = (headers: Record<string, string> = {}) =>
      c.post(
        new Request(`https://wear-run.com${page}/download`, {
          method: 'POST',
          body: 'not-multipart',
          headers: { 'content-type': 'multipart/form-data; boundary=broken', ...headers },
        }) as NextRequest,
      )

    const ruRes = await postUnreadable({ referer: `https://wear-run.com/ru${page}` })
    expect(ruRes.status).toBe(303)
    expect(ruRes.headers.get('location')).toBe(
      `https://wear-run.com/ru${page}?error=unreadable#template-problem`,
    )

    const cases: Record<string, string>[] = [
      {},
      { referer: 'not a valid url' },
      { referer: `https://wear-run.com${page}` },
      { referer: `https://evil.example/ru${page}` },
    ]
    for (const headers of cases) {
      const enRes = await postUnreadable(headers)
      expect(enRes.status).toBe(303)
      expect(enRes.headers.get('location')).toBe(
        `https://wear-run.com${page}?error=unreadable#template-problem`,
      )
    }
  })
})

it('one rate limit covers every template, so a bot gets no fresh allowance on another guide', async () => {
  const { MAX_PER_IP } = await import('./templateDownloadRate')
  const from = { 'cf-connecting-ip': '203.0.113.7' }
  for (let i = 0; i < MAX_PER_IP; i++) {
    const c = CASES[i % CASES.length] as Case
    expect((await send(c, GOOD, from)).headers.get('location')).toContain('?sent=1')
  }
  for (const c of CASES) {
    expect((await send(c, GOOD, from)).headers.get('location')).toContain('?error=too-many')
  }
})

describe('post-save waitUntil offloading', () => {
  const sample = CASES[0] as Case
  const page = TEMPLATE_CATALOG[sample.template].page

  it('returns immediately while sendNotification is pending and registers one promise with ctx.waitUntil', async () => {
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

    const res = await send(sample)

    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toBe(`https://wear-run.com${page}?sent=1#template-problem`)
    expect(rowsOf('template-downloads')).toHaveLength(1)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    expect(pending).toBeInstanceOf(Promise)
    expect(payload.update).not.toHaveBeenCalled()

    releaseMail()
    await pending

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 31,
        data: { notified: true },
      }),
    )
    expect(rowsOf('events')).toHaveLength(1)
  })

  it('runs the notification chain and events insert concurrently inside ctx.waitUntil', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    let releaseMail!: () => void
    const mailGate = new Promise<void>((resolve) => {
      releaseMail = resolve
    })
    let eventsCreated!: () => void
    const eventsDone = new Promise<void>((resolve) => {
      eventsCreated = resolve
    })

    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'events') eventsCreated()
      return { id: 31 }
    })
    fetchMock.mockImplementation(async () => {
      await mailGate
      return new Response('{}', { status: 200 })
    })

    const res = await send(sample)
    expect(res.status).toBe(303)

    // The events branch completes while Resend is still blocked on mailGate.
    await eventsDone
    expect(rowsOf('events')).toHaveLength(1)
    expect(payload.update).not.toHaveBeenCalled()

    releaseMail()
    await pending

    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 31,
        data: { notified: true },
      }),
    )
  })

  it('isolates failures across branches so no unhandled rejection escapes ctx.waitUntil', async () => {
    let pending: Promise<unknown> | undefined
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending = promise
    })
    getCloudflareContext.mockResolvedValue({ ctx: { waitUntil } })

    // Failure in events insert does not cancel notification or reject waitUntil.
    payload.create.mockImplementation(async ({ collection }: { collection: string }) => {
      if (collection === 'events') throw new Error('events table unavailable')
      return { id: 31 }
    })

    const res1 = await send(sample)
    expect(res1.status).toBe(303)
    expect(waitUntil).toHaveBeenCalledTimes(1)
    await expect(pending).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 31,
        data: { notified: true },
      }),
    )
    expect(console.error).toHaveBeenCalledWith(
      '[template-download] stored but not counted:',
      expect.any(Error),
    )

    // Failure in notification branch (findGlobal, fetch, and annotate) does not cancel events insert.
    payload.create.mockReset().mockResolvedValue({ id: 32 })
    payload.findGlobal.mockRejectedValueOnce(new Error('settings exploded'))
    payload.update.mockRejectedValueOnce(new Error('annotate locked'))
    fetchMock.mockRejectedValueOnce(new Error('resend down'))

    const res2 = await send(sample)
    expect(res2.status).toBe(303)
    expect(waitUntil).toHaveBeenCalledTimes(2)
    await expect(pending).resolves.toBeUndefined()
    expect(rowsOf('events')).toHaveLength(1)
    expect(console.error).toHaveBeenCalledWith(
      '[template-download] stored but not notified:',
      'Error: resend down',
    )
  })

  it('awaits post-save work directly when ctx.waitUntil is absent', async () => {
    getCloudflareContext.mockResolvedValue({})

    const res = await send(sample)

    expect(res.status).toBe(303)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'template-downloads',
        id: 31,
        data: { notified: true },
      }),
    )
    expect(rowsOf('events')).toHaveLength(1)
  })
})
