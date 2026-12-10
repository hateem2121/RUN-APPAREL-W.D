import type { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { costingSheet, factoryChecklist, sizeChartTemplate } from './freeTemplates'
import { TEMPLATE_CATALOG, type TemplateId } from './templateCatalog'
import { __resetTemplateDownloadRate } from './templateDownloadRate'
import { TEMPLATE_MIME } from './templateSheets'

/**
 * The three download routes of 10 Dec 2026, each imported from its own route file, held end to end
 * with Payload and Resend replaced by recorders (the tech pack route's test pattern; that test still
 * holds the tech pack route unchanged). What would have to break for these to fail: a route storing
 * another template's id, giving another template's file, sending a refusal to another guide, or an
 * email that does not say which template was downloaded.
 */

const payload = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  findGlobal: vi.fn(),
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))

const fetchMock = vi.fn()

import { POST as costPost } from '../app/(frontend)/guides/cost-to-start-an-activewear-brand/download/route'
import { POST as vettingPost } from '../app/(frontend)/guides/how-to-vet-a-clothing-manufacturer/download/route'
import { POST as patternPost } from '../app/(frontend)/guides/sportswear-pattern-making/download/route'

type Case = {
  template: Exclude<TemplateId, 'tech-pack'>
  post: (request: NextRequest) => Promise<Response>
  file: () => Uint8Array
  /** The email's first line, naming the template, and its last, naming the guide. */
  first: string
  last: string
}

const CASES: Case[] = [
  {
    template: 'size-chart',
    post: patternPost,
    file: sizeChartTemplate,
    first: 'The size chart and grading template was downloaded.',
    last: '— sent from the pattern making guide on wear-run.com',
  },
  {
    template: 'costing-sheet',
    post: costPost,
    file: costingSheet,
    first: 'The costing sheet was downloaded.',
    last: '— sent from the cost guide on wear-run.com',
  },
  {
    template: 'factory-checklist',
    post: vettingPost,
    file: factoryChecklist,
    first: 'The factory checklist was downloaded.',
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

  it('stores the download under its own template, then emails it by name, then gives its own file', async () => {
    const res = await send(c, { ...GOOD, updates: 'yes' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe(TEMPLATE_MIME)
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="${TEMPLATE_CATALOG[c.template].fileName}"`,
    )
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.from(c.file()))).toBe(true)

    expect(rowsOf('template-downloads')).toHaveLength(1)
    const stored = rowsOf('template-downloads')[0]?.[0]
    expect(stored).toMatchObject({
      data: { template: c.template, name: 'Amy Buyer', updates: true, notified: false },
      overrideAccess: true,
    })
    expect(typeof stored.data.updatesAt).toBe('string')

    const mail = emailBody()
    expect(mail.to).toEqual(['inquiry@example.com', 'owner@example.com'])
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

  it('gives no file when the record cannot be saved, and the honeypot learns nothing', async () => {
    payload.create.mockRejectedValueOnce(new Error('D1 is down'))
    expect((await send(c)).headers.get('location')).toBe(
      `https://wear-run.com${page}?error=storage#template-problem`,
    )
    const bot = await send(c, { ...GOOD, website: 'http://spam.example' })
    expect(Buffer.from(await bot.arrayBuffer()).equals(Buffer.from(c.file()))).toBe(true)
    expect(rowsOf('template-downloads')).toHaveLength(1) // only the failed save above
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tells the team when the form was the Russian guide’s', async () => {
    await send(c, { ...GOOD, lang: 'ru' })
    expect(emailBody().text).toContain(`Language:  Russian (/ru${page})`)
  })
})

it('one rate limit covers every template, so a bot gets no fresh allowance on another guide', async () => {
  const { MAX_PER_IP } = await import('./templateDownloadRate')
  const from = { 'cf-connecting-ip': '203.0.113.7' }
  for (let i = 0; i < MAX_PER_IP; i++) {
    const c = CASES[i % CASES.length] as Case
    expect((await send(c, GOOD, from)).status).toBe(200)
  }
  for (const c of CASES) {
    expect((await send(c, GOOD, from)).headers.get('location')).toContain('?error=too-many')
  }
})
