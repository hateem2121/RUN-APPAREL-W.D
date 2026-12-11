import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { migratedDatabase } from '../migrationReplay/migrated'
import { approveRequest, declineRequest } from './templateRequest'

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))

/**
 * The claim that stops a template being emailed twice (review pass, 11 Dec 2026), run as the real
 * statement against the table the migrations really build (`migrationReplay`), not a recorder. What
 * would have to break for this to fail: the statement naming a wrong column or value, or changing
 * the row whatever its status, so that two presses, or an Approve and a Decline, both go ahead.
 */

const dialect = new SQLiteSyncDialect()
const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('RESEND_API_KEY', 'test-key')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function setup(status: string | null) {
  const database = await migratedDatabase()
  const { lastInsertRowid } = database
    .prepare(
      `INSERT INTO template_downloads (template, name, email, company, country, language, request_status)
       VALUES ('size-chart', 'Amy Buyer', 'amy@clubco.example', 'Club Co', 'Canada', 'en', ?)`,
    )
    .run(status)
  const id = Number(lastInsertRowid)
  const statusOf = () =>
    (
      database.prepare('SELECT request_status FROM template_downloads WHERE id = ?').get(id) as {
        request_status: string | null
      }
    ).request_status
  const payload = {
    db: {
      drizzle: {
        // The statement as Payload's D1 driver sends it: drizzle's SQLite text and its parameters.
        run: async (query: Parameters<SQLiteSyncDialect['sqlToQuery']>[0]) => {
          const { sql, params } = dialect.sqlToQuery(query)
          return {
            meta: { changes: Number(database.prepare(sql).run(...(params as never[])).changes) },
          }
        },
      },
    },
    findByID: async () => ({
      id,
      template: 'size-chart',
      name: 'Amy Buyer',
      email: 'amy@clubco.example',
      language: 'en',
      requestStatus: statusOf(),
    }),
    findGlobal: async () => ({ email: 'inquiry@example.com' }),
    update: async () => ({}),
  } as unknown as Parameters<typeof approveRequest>[0]
  return { database, id, payload, statusOf }
}

const OWNER = { id: 1, email: 'owner@example.com' }

it('two presses at once: one claims the request and sends; the other is refused and sends nothing', async () => {
  const { database, id, payload, statusOf } = await setup('requested')
  const results = await Promise.all([
    approveRequest(payload, id, OWNER),
    approveRequest(payload, id, OWNER),
  ])
  expect(results.filter((r) => r.ok)).toHaveLength(1)
  expect(results.filter((r) => !r.ok)).toEqual([expect.objectContaining({ status: 409 })])
  expect(fetchMock).toHaveBeenCalledTimes(1)
  // The recorder for the final write is a no-op here, so the claim itself is what the row shows.
  expect(statusOf()).toBe('sending')
  database.close()
})

it('a Decline racing an Approve: only one of them changes the request', async () => {
  const { database, id, payload, statusOf } = await setup('requested')
  const [approved, declined] = await Promise.all([
    approveRequest(payload, id, OWNER),
    declineRequest(payload, id, OWNER),
  ])
  expect([approved.ok, declined.ok].filter(Boolean)).toHaveLength(1)
  expect(['sending', 'declined']).toContain(statusOf())
  expect(fetchMock).toHaveBeenCalledTimes(approved.ok ? 1 : 0)
  database.close()
})

it('a request marked "may have been sent" can be decided once more, by one press only', async () => {
  const { database, id, payload, statusOf } = await setup('unsure')
  const results = await Promise.all([
    approveRequest(payload, id, OWNER),
    declineRequest(payload, id, OWNER),
  ])
  expect(results.filter((r) => r.ok)).toHaveLength(1)
  expect(['sending', 'declined']).toContain(statusOf())
  database.close()
})

for (const status of ['sent', 'declined', 'sending', null]) {
  it(`a request ${status ?? 'from before requests'} is not claimed and nothing is sent`, async () => {
    const { database, id, payload, statusOf } = await setup(status)
    expect(await approveRequest(payload, id, OWNER)).toMatchObject({ ok: false, status: 409 })
    expect(await declineRequest(payload, id, OWNER)).toMatchObject({ ok: false, status: 409 })
    expect(statusOf()).toBe(status)
    expect(fetchMock).not.toHaveBeenCalled()
    database.close()
  })
}
