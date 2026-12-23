import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

/** The admin's own screens, drawn from plain data: what each says when there is work, and when a read fails. */
const form = vi.hoisted(() => ({ fields: {} as Record<string, { value?: unknown }> }))
vi.mock('@payloadcms/ui', () => ({
  Gutter: ({ children }: { children: ReactNode }) => createElement('div', null, children),
  useForm: () => ({ addFieldRow: vi.fn() }),
  useFormFields: (read: (state: unknown[]) => unknown) => read([form.fields]),
}))
const { Dashboard } = await import('./views/Dashboard')
const { DocumentVisitsSummary } = await import('./collections/DocumentVisitsSummary')
const { ImportColoursFromFile } = await import('./fields/ImportColoursFromFile')

const logger = { error: vi.fn() }
const nothing = { docs: [], totalDocs: 0 }
afterEach(() => logger.error.mockClear())

describe('the dashboard', () => {
  const draw = async (count: (args: { collection: string }) => Promise<{ totalDocs: number }>) => {
    const payload = { count, find: async () => nothing, logger }
    const props = { payload, initPageResult: { req: {} } }
    return renderToStaticMarkup(
      await Dashboard(props as unknown as Parameters<typeof Dashboard>[0]),
    )
  }

  it('counts what people sent and nobody has dealt with, each linked to its own list', async () => {
    const waiting: Record<string, number> = {
      inquiries: 8,
      'template-downloads': 2,
      'job-applications': 5,
    }
    const count = vi.fn(async ({ collection }: { collection: string }) => ({
      totalDocs: waiting[collection] ?? -1,
    }))
    const html = await draw(count)
    expect(html).toMatch(/inquiries\?where\[status\]\[equals\]=new">New buyer inquiries<\/a>: 8/)
    expect(html).toMatch(
      /template-downloads\?where\[requestStatus\]\[equals\]=requested">[^<]+<\/a>: 2/,
    )
    expect(html).toMatch(/job-applications\?where\[status\]\[equals\]=new">[^<]+<\/a>: 5/)
    // As the person signed in, never past their rights.
    for (const [args] of count.mock.calls) expect(args).toMatchObject({ overrideAccess: false })
  })

  it('still shows the others when one list cannot be read', async () => {
    const html = await draw(async ({ collection }) => {
      if (collection === 'inquiries') throw new Error('D1 is away')
      return { totalDocs: 3 }
    })
    expect(html).toContain('New buyer inquiries</a>: could not load right now')
    expect(html).toContain('New job applications</a>: 3')
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('D1 is away'))
  })
})

describe('the document visits summary', () => {
  const draw = async (find: () => Promise<unknown>) =>
    renderToStaticMarkup(
      await DocumentVisitsSummary({ payload: { find, logger } } as unknown as Parameters<
        typeof DocumentVisitsSummary
      >[0]),
    )

  it('is four rows, one for each document and period', async () => {
    const html = await draw(async () => nothing)
    expect(html.match(/<th scope="row"/g)).toHaveLength(4)
    expect(html).toContain('Catalogue, last 7 days')
    expect(html).toContain('Company profile, last 30 days')
    expect(html).toContain('Read past halfway')
  })

  it('says so when it cannot load, and the list below still opens', async () => {
    const html = await draw(async () => {
      throw new Error('D1 is away')
    })
    expect(html).toContain('Could not load the summary right now')
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('D1 is away'))
  })
})

describe('the colours found in a file', () => {
  it('offers no button to press until a colour is ticked', () => {
    form.fields = {
      fileColourDetails: {
        value: [{ variantId: 'Colorway 1', hex: '#7a1f2b', name: 'Wine', confidence: 'high' }],
      },
      colourways: { value: 0 },
    }
    const Panel = ImportColoursFromFile as unknown as () => ReactNode
    const html = renderToStaticMarkup(createElement(Panel))
    expect(html).toContain('We found 1 colour')
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>Add the ticked colours/)
    expect(html).toContain('role="status"')
  })
})
