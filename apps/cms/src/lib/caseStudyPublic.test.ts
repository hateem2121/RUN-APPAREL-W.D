import { describe, expect, it, vi } from 'vitest'
import {
  caseStudiesQuery,
  caseStudiesWithGarmentsQuery,
  caseStudyQuery,
  clientQuotes,
  clientQuotesQuery,
  readPublishedCaseStudies,
  readPublishedCaseStudiesWithGarments,
  readPublishedCaseStudy,
  readPublishedClientQuotes,
  toCaseStudy,
} from './caseStudyPublic'
import type { FindArgs } from './journalPublic'

/**
 * What the public case-study pages read (PLAN.md D9, E7, Task 5.3). A planted DRAFT sits beside
 * a published case study in every reader test; the client's name and words appear only with the
 * client's permission.
 */

const picture = (id: number) => ({
  id,
  url: `https://media.wear-run.help/case-${id}.jpg`,
  alt: `Picture ${id}`,
  width: 1600,
  height: 1000,
})

const garment = {
  id: 5,
  status: 'published',
  slug: 'rxps',
  productName: 'Velocity Performance Tee',
  colourways: [{ slug: 'wine', displayName: 'Wine', sourceVariantName: 'Wine' }],
}

const published = {
  id: 1,
  _status: 'published',
  title: 'Team kit for a cycling club',
  slug: 'cycling-club-kit',
  description: 'Jerseys for a club, from sample to delivery.',
  firstPublishedAt: '2026-10-08T09:00:00.000Z',
  updatedAt: '2026-10-09T10:00:00.000Z',
  clientDescription: 'a cycling club in the UK',
  clientNamed: true,
  clientName: 'A Club',
  whatWasMade: 'Jerseys',
  quantity: '120 pieces',
  timeline: 'March 2026',
  challenge: 'First line.\n\nSecond line.',
  whatWeDid: 'We did it.',
  result: 'It worked.',
  clientQuote: 'Great kit.',
  quoteAttribution: 'Club secretary',
  clientPermission: false,
  images: [picture(1), picture(2)],
  shareImage: { ...picture(3), width: 1200, height: 630 },
  relatedProducts: [garment, { ...garment, id: 6, slug: 'draft-garment', status: 'draft' }],
}

const plantedDraft = { ...published, id: 2, _status: 'draft', slug: 'planted-draft' }

function honestFind(rows: ReadonlyArray<Record<string, unknown>>) {
  return vi.fn(async (args: FindArgs) => {
    const where = JSON.stringify(args.where)
    const wantsPublished = where.includes('"_status":{"equals":"published"}')
    const slug = /"slug":\{"equals":"([^"]+)"\}/.exec(where)?.[1]
    return {
      docs: rows.filter(
        (row) => (!wantsPublished || row._status === 'published') && (!slug || row.slug === slug),
      ),
    }
  })
}

describe('the case-study queries and readers', () => {
  it('ask for published rows only, never a draft version, with a 17-key select on the list query', () => {
    const listQuery = caseStudiesQuery()
    expect(listQuery).toEqual({
      collection: 'case-studies',
      where: { _status: { equals: 'published' } },
      draft: false,
      sort: '-firstPublishedAt',
      limit: 100,
      depth: 1,
      pagination: false,
      select: {
        _status: true,
        slug: true,
        title: true,
        description: true,
        firstPublishedAt: true,
        updatedAt: true,
        whatWasMade: true,
        clientDescription: true,
        quantity: true,
        timeline: true,
        clientPermission: true,
        clientNamed: true,
        clientName: true,
        clientQuote: true,
        quoteAttribution: true,
        images: true,
        shareImage: true,
      },
    })
    expect(Object.keys(listQuery.select ?? {})).toHaveLength(17)
    for (const excluded of ['relatedProducts', 'challenge', 'whatWeDid', 'result']) {
      expect(listQuery.select).not.toHaveProperty(excluded)
    }

    const detailQuery = caseStudyQuery('x')
    expect(detailQuery).toMatchObject({
      where: { and: [{ slug: { equals: 'x' } }, { _status: { equals: 'published' } }] },
      draft: false,
      limit: 1,
      depth: 1,
      pagination: false,
    })
    expect(detailQuery.select).toBeUndefined()

    const indexQuery = caseStudiesWithGarmentsQuery()
    expect(indexQuery).toEqual({
      ...listQuery,
      select: {
        ...listQuery.select,
        relatedProducts: true,
      },
    })
    expect(Object.keys(indexQuery.select ?? {})).toHaveLength(18)
    expect(indexQuery.select).toHaveProperty('relatedProducts', true)
    for (const excluded of ['challenge', 'whatWeDid', 'result']) {
      expect(indexQuery.select).not.toHaveProperty(excluded)
    }
  })

  it('list the published case study and not the planted draft, whatever the database does', async () => {
    expect(
      (await readPublishedCaseStudies(honestFind([published, plantedDraft]))).map((c) => c.slug),
    ).toEqual(['cycling-club-kit'])
    const careless = vi.fn(async () => ({ docs: [plantedDraft, published] }))
    expect((await readPublishedCaseStudies(careless)).map((c) => c.slug)).toEqual([
      'cycling-club-kit',
    ])
    expect(await readPublishedCaseStudy(careless, 'planted-draft')).toBeNull()
    expect(await readPublishedCaseStudy(honestFind([published]), '../x')).toBeNull()
  })

  it('honours select projection: returns every hub, sitemap, and quote field while excluding story and garments', async () => {
    const anonymous = { ...published, id: 1, clientPermission: true, clientNamed: false }
    const named = {
      ...published,
      id: 3,
      slug: 'named-club',
      clientPermission: true,
      clientNamed: true,
    }
    const unpermitted = { ...published, id: 4, slug: 'no-permission', clientPermission: false }
    const rows = [anonymous, named, unpermitted, plantedDraft]

    // Honours `select` just like Payload does, so omitting a required field fails this test.
    const selectingFind = vi.fn(async (args: FindArgs) => {
      const { docs } = await honestFind(rows)(args)
      if (!args.select) return { docs }
      const keys = Object.keys(args.select)
      return {
        docs: docs.map((doc) => {
          const row = doc as Record<string, unknown>
          return Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]]))
        }),
      }
    })

    const studies = await readPublishedCaseStudies(selectingFind)
    expect(selectingFind.mock.calls[0]![0].select).toBeDefined()
    expect(studies.map((s) => s.slug)).toEqual(['cycling-club-kit', 'named-club', 'no-permission'])

    expect(studies[0]).toEqual({
      slug: 'cycling-club-kit',
      path: '/case-studies/cycling-club-kit',
      title: published.title,
      description: published.description,
      publishedAt: '2026-10-08T09:00:00.000Z',
      updatedAt: '2026-10-09T10:00:00.000Z',
      facts: [
        { label: 'What was made', value: 'Jerseys' },
        { label: 'For whom', value: 'a cycling club in the UK' },
        { label: 'How many', value: '120 pieces' },
        { label: 'When', value: 'March 2026' },
      ],
      clientName: null,
      quote: { text: 'Great kit.', attribution: 'Club secretary' },
      images: [
        {
          url: 'https://media.wear-run.com/case-1.jpg',
          alt: 'Picture 1',
          width: 1600,
          height: 1000,
        },
        {
          url: 'https://media.wear-run.com/case-2.jpg',
          alt: 'Picture 2',
          width: 1600,
          height: 1000,
        },
      ],
      share: {
        url: 'https://media.wear-run.com/case-3.jpg',
        alt: 'Picture 3',
        width: 1200,
        height: 630,
      },
      // Excluded by `select` so list callers never fetch story prose or hydrate related garments.
      story: [],
      garments: [],
    })

    // Named and unpermitted permission rules stay intact under projection.
    expect(studies[1]?.clientName).toBe('A Club')
    expect(studies[2]?.clientName).toBeNull()
    expect(studies[2]?.quote).toBeNull()

    // Sitemap's `clientQuotes(caseStudies)` matches `readPublishedClientQuotes` and excludes named clients.
    expect(clientQuotes(studies)).toEqual(await readPublishedClientQuotes(selectingFind))
    expect(clientQuotes(studies)).toEqual([
      {
        text: 'Great kit.',
        attribution: 'Club secretary',
        path: '/case-studies/cycling-club-kit',
        title: published.title,
        updatedAt: '2026-10-09T10:00:00.000Z',
      },
    ])
  })

  it('readPublishedCaseStudiesWithGarments hydrates published garments in one query while excluding story and drafts', async () => {
    const anonymous = { ...published, id: 1, clientPermission: true, clientNamed: false }
    const unpermitted = { ...published, id: 4, slug: 'no-permission', clientPermission: false }
    const rows = [anonymous, unpermitted, plantedDraft]

    const selectingFind = vi.fn(async (args: FindArgs) => {
      const { docs } = await honestFind(rows)(args)
      if (!args.select) return { docs }
      const keys = Object.keys(args.select)
      return {
        docs: docs.map((doc) => {
          const row = doc as Record<string, unknown>
          return Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]]))
        }),
      }
    })

    const studies = await readPublishedCaseStudiesWithGarments(selectingFind)
    expect(selectingFind).toHaveBeenCalledTimes(1)
    expect(selectingFind.mock.calls[0]?.[0]).toEqual(caseStudiesWithGarmentsQuery())
    expect(studies.map((s) => s.slug)).toEqual(['cycling-club-kit', 'no-permission'])
    expect(studies[0]?.garments).toEqual([
      { name: 'Velocity Performance Tee', href: '/products/rxps/wine', slug: 'rxps' },
    ])
    expect(studies[0]?.story).toEqual([])
    expect(studies[1]?.clientName).toBeNull()
    expect(studies[1]?.quote).toBeNull()
  })
})

describe('a case study as the page sees it', () => {
  it('keeps the facts and the story in the template’s order, paragraphs split on blank lines', () => {
    const study = toCaseStudy(published)
    expect(study?.facts).toEqual([
      { label: 'What was made', value: 'Jerseys' },
      { label: 'For whom', value: 'a cycling club in the UK' },
      { label: 'How many', value: '120 pieces' },
      { label: 'When', value: 'March 2026' },
    ])
    expect(study?.specs).toBeUndefined()
    expect(study?.story[0]).toEqual({
      label: 'The challenge',
      paragraphs: ['First line.', 'Second line.'],
    })
    expect(study?.path).toBe('/case-studies/cycling-club-kit')
    expect(study?.publishedAt).toBe('2026-10-08T09:00:00.000Z')
  })

  it('projects optional production specification rows when any spec field is populated', () => {
    const study = toCaseStudy({
      ...published,
      fabricWeight: '165 GSM polyester interlock',
      stitchClass: '4-thread overlock, 3-needle flatlock',
      decorationMethod: 'All-over sublimation',
      aqlLevel: 'AQL 2.5 major / 4.0 minor',
      leadTime: '5 weeks from sample approval',
    })
    expect(study?.specs).toEqual([
      { label: 'Fabric weight (GSM)', value: '165 GSM polyester interlock' },
      { label: 'Stitch class', value: '4-thread overlock, 3-needle flatlock' },
      { label: 'Decoration method', value: 'All-over sublimation' },
      { label: 'AQL level', value: 'AQL 2.5 major / 4.0 minor' },
      { label: 'Lead time', value: '5 weeks from sample approval' },
    ])
    // The quantity stays in the facts ("How many"), never repeated in the table.
    expect(study?.facts).toContainEqual({ label: 'How many', value: '120 pieces' })
  })

  it('shows neither the client’s name nor their words without permission', () => {
    const study = toCaseStudy(published)
    expect(study?.clientName).toBeNull()
    expect(study?.quote).toBeNull()
  })

  it('shows them once permission is recorded, and the name only when switched on', () => {
    const study = toCaseStudy({ ...published, clientPermission: true })
    expect(study?.clientName).toBe('A Club')
    expect(study?.quote).toEqual({ text: 'Great kit.', attribution: 'Club secretary' })
    expect(
      toCaseStudy({ ...published, clientPermission: true, clientNamed: false })?.clientName,
    ).toBeNull()
  })

  it('links only published garments, at their default colour’s page', () => {
    expect(toCaseStudy(published)?.garments).toEqual([
      { name: 'Velocity Performance Tee', href: '/products/rxps/wine', slug: 'rxps' },
    ])
  })

  it('is refused without a slug, a title or a first publish date', () => {
    expect(toCaseStudy({ ...published, slug: '' })).toBeNull()
    expect(toCaseStudy({ ...published, title: ' ' })).toBeNull()
    expect(toCaseStudy({ ...published, firstPublishedAt: null })).toBeNull()
  })
})

/**
 * The clients' words on the home page and the buyer pages (owner's choice, 10 Dec 2026): only a quote
 * the case study's own page may show, and never one from a case study that names its client (the
 * owner's standing choice: anonymous proof only).
 */
describe('the quotes the home page and the buyer pages show', () => {
  const studies = (...rows: Array<Record<string, unknown>>) =>
    rows.map(toCaseStudy).filter((study) => study !== null)
  const anonymous = { ...published, clientPermission: true, clientNamed: false }

  it('carries an agreed, anonymous quote with its case study’s address, title and date', () => {
    expect(clientQuotes(studies(anonymous))).toEqual([
      {
        text: 'Great kit.',
        attribution: 'Club secretary',
        path: '/case-studies/cycling-club-kit',
        title: 'Team kit for a cycling club',
        updatedAt: '2026-10-09T10:00:00.000Z',
      },
    ])
  })

  it('carries nothing without the client’s permission, without a quote, or with none published', () => {
    expect(clientQuotes(studies(published))).toEqual([])
    expect(clientQuotes(studies({ ...anonymous, clientQuote: '  ' }))).toEqual([])
    expect(clientQuotes([])).toEqual([])
  })

  it('never carries the quote of a case study that names its client', () => {
    const named = { ...anonymous, slug: 'named-club', clientNamed: true }
    expect(toCaseStudy(named)?.clientName).toBe('A Club')
    expect(clientQuotes(studies(named, anonymous)).map((quote) => quote.path)).toEqual([
      '/case-studies/cycling-club-kit',
    ])
    expect(JSON.stringify(clientQuotes(studies(named, anonymous)))).not.toContain('A Club')
  })

  it('keeps the hub’s order, newest first, as the database gave it', () => {
    const older = { ...anonymous, slug: 'older-kit', clientQuote: 'Older words.' }
    expect(clientQuotes(studies(anonymous, older)).map((quote) => quote.text)).toEqual([
      'Great kit.',
      'Older words.',
    ])
  })

  it('clientQuotesQuery asks for depth 0, no pagination, no drafts, and only the ten scalar fields', () => {
    const query = clientQuotesQuery()
    expect(query).toEqual({
      collection: 'case-studies',
      where: { _status: { equals: 'published' } },
      draft: false,
      sort: '-firstPublishedAt',
      limit: 100,
      depth: 0,
      pagination: false,
      select: {
        _status: true,
        slug: true,
        title: true,
        firstPublishedAt: true,
        updatedAt: true,
        clientPermission: true,
        clientNamed: true,
        clientName: true,
        clientQuote: true,
        quoteAttribution: true,
      },
    })
    expect(Object.keys(query.select ?? {})).toHaveLength(10)
    expect(query.select).not.toHaveProperty('images')
    expect(query.select).not.toHaveProperty('shareImage')
    expect(query.select).not.toHaveProperty('relatedProducts')
  })

  it('readPublishedClientQuotes matches readPublishedCaseStudies + clientQuotes and enforces every guard', async () => {
    const named = { ...anonymous, id: 3, slug: 'named-club', clientNamed: true }
    const unpermitted = { ...published, id: 4, slug: 'no-permission', clientPermission: false }
    const older = {
      ...anonymous,
      id: 5,
      slug: 'older-kit',
      clientQuote: 'Older words.',
      updatedAt: '2026-10-08T12:00:00.000Z',
    }
    const rows = [anonymous, named, unpermitted, plantedDraft, older]

    // Honours `select` just like Payload does, so omitting a required field fails this test.
    const selectingFind = vi.fn(async (args: FindArgs) => {
      const { docs } = await honestFind(rows)(args)
      if (!args.select) return { docs }
      const keys = Object.keys(args.select)
      return {
        docs: docs.map((doc) => {
          const row = doc as Record<string, unknown>
          return Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]]))
        }),
      }
    })

    const fromQuotes = await readPublishedClientQuotes(selectingFind)
    const fromStudies = clientQuotes(await readPublishedCaseStudies(honestFind(rows)))
    expect(fromQuotes).toEqual(fromStudies)
    expect(fromQuotes.map((q) => q.path)).toEqual([
      '/case-studies/cycling-club-kit',
      '/case-studies/older-kit',
    ])
    expect(JSON.stringify(fromQuotes)).not.toContain('A Club')
    expect(JSON.stringify(fromQuotes)).not.toContain('planted-draft')

    // Even if the database ignores `where`, drafts are still refused.
    const careless = vi.fn(async () => ({ docs: [plantedDraft, named, unpermitted, anonymous] }))
    expect((await readPublishedClientQuotes(careless)).map((q) => q.path)).toEqual([
      '/case-studies/cycling-club-kit',
    ])
  })
})
