import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

/** The admin's own screens, drawn from plain data: what each says when there is work, and when a read fails. */
const form = vi.hoisted(() => ({ fields: {} as Record<string, { value?: unknown }> }))
vi.mock('@payloadcms/ui', () => ({
  Gutter: ({ children }: { children: ReactNode }) => createElement('div', null, children),
  useForm: () => ({ addFieldRow: vi.fn() }),
  useFormFields: (read: (state: unknown[]) => unknown) => read([form.fields]),
  useField: () => ({ setValue: vi.fn(), showError: false, value: '' }),
  SelectInput: () => null,
  FieldLabel: ({ label, htmlFor }: { label?: string; htmlFor?: string }) =>
    createElement('label', { htmlFor }, label),
}))
/** What `useState` starts from, in the order a component asks; empty, its own starting value. */
const state = vi.hoisted(() => ({ next: [] as unknown[] }))
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>()
  return {
    ...react,
    useState: (start: unknown) => [state.next.length > 0 ? state.next.shift() : start, vi.fn()],
  }
})
const { Dashboard } = await import('./views/Dashboard')
const { DocumentVisitsSummary } = await import('./collections/DocumentVisitsSummary')
const { ImportColoursFromFile } = await import('./fields/ImportColoursFromFile')
const { SourceVariantSelect } = await import('./fields/SourceVariantSelect')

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
      /template-downloads\?where\[requestStatus\]\[in\]=requested,unsure">[^<]+<\/a>: 2/,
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

describe('the menu', () => {
  it('keeps what buyers and applicants send apart from the catalogue', async () => {
    const lists = await Promise.all([
      import('./collections/Inquiries').then((m) => m.Inquiries),
      import('./collections/InquiryFiles').then((m) => m.InquiryFiles),
      import('./collections/TemplateDownloads').then((m) => m.TemplateDownloads),
      import('./collections/JobApplications').then((m) => m.JobApplications),
      import('./collections/ApplicationFiles').then((m) => m.ApplicationFiles),
      import('./collections/DocumentVisits').then((m) => m.DocumentVisits),
    ])
    expect(new Set(lists.map((list) => list.admin?.group))).toEqual(
      new Set(['Buyers and applicants']),
    )
  })
})

describe('the colour box before a CLO file is read', () => {
  it('is named by its label and described by the line under it', () => {
    const props = { field: { label: 'Colour in the file' }, path: 'colourways.0.variantId' }
    const html = renderToStaticMarkup(
      createElement(SourceVariantSelect as (p: typeof props) => ReactNode, props),
    )
    const input = /<input[^>]*>/.exec(html)?.[0] ?? ''
    const id = / id="([^"]+)"/.exec(input)?.[1]
    const help = / aria-describedby="([^"]+)"/.exec(input)?.[1]
    expect(id, input).toBeTruthy()
    expect(html).toContain(`<label for="${id}">Colour in the file</label>`)
    expect(help, input).toBeTruthy()
    expect(html).toMatch(new RegExp(`id="${help}"[^>]*>Once your CLO file has been read`))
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
    // Safari does not let the keyboard into a box that scrolls sideways unless it is asked to.
    expect(html).toMatch(/<section(?=[^>]* tabindex="0")(?=[^>]* aria-label="Visit summary")/)
  })

  it('keeps every number the old block had', async () => {
    const day = new Date().toISOString().slice(0, 10)
    const visit = {
      ...{ day, document: 'catalogue', kind: 'person', visitor: 'a', opens: 3, furthestPage: 9 },
      ...{ pagesTotal: 9, downloads: 2, country: 'NL', city: 'Utrecht', device: 'phone' },
    }
    let call = 0
    const html = await draw(async () => (call++ === 0 ? { docs: [visit] } : nothing))
    const row = /Catalogue, last 30 days<\/th>(.*?)<\/tr>/.exec(html)?.[1] ?? ''
    const cells = [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((cell) => cell[1])
    // People, opens, private, downloads, past half, last page, previews, old links, robots, devices, countries.
    expect(cells).toEqual([
      '1',
      '3',
      '0',
      '2',
      '1',
      '1',
      '0',
      '0',
      '0',
      '1 / 0 / 0 / 0',
      'NL: 1 (Utrecht 1)',
    ])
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

    // One ticked: the button works. Two already added while another is left: the page still says so.
    state.next = [{ 'Colorway 1': true }, 2]
    const after = renderToStaticMarkup(createElement(Panel))
    expect(after).toMatch(/<button(?![^>]*disabled)[^>]*>Add the ticked colours/)
    expect(after).toContain('Added 2 colours.')

    // The last one added: the list goes, the message stays where it was (31 Dec 2026).
    form.fields = {}
    state.next = [{}, 1]
    const last = renderToStaticMarkup(createElement(Panel))
    expect(last).not.toContain('<button')
    expect(last).toMatch(/^<div><div class="field-description" role="status" tabindex="-1">Added 1/)
  })
})
