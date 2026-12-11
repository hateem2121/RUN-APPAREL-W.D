import { type Access, type PayloadRequest, validations } from 'payload'
import { describe, expect, it, vi } from 'vitest'
import { TEMPLATE_IDS } from '../lib/templateCatalog'
import { migratedDatabase } from '../migrationReplay/migrated'
import { KEEP_YEARS } from '../../templateDownloadRetention.mjs'
import { setDeleteAfter, TemplateDownloads } from './TemplateDownloads'

// The decisions themselves are `templateRequest.test.ts`'s; here only which one each button reaches.
const decisions = vi.hoisted(() => ({
  approveRequest: vi.fn(async () => ({ ok: true, status: 'sent' })),
  declineRequest: vi.fn(async () => ({ ok: true, status: 'declined' })),
}))
vi.mock('../lib/templateRequest', () => decisions)

type Principal = { role?: string; _strategy?: string } | null
const ask = (rule: unknown, user: Principal) =>
  (rule as Access)({ req: { user } as unknown as PayloadRequest })

const adminPerson = { role: 'admin', _strategy: 'local-jwt' }
const adminRobot = { role: 'admin', _strategy: 'api-key' }

describe('who downloaded the tech-pack template', () => {
  it('only a signed-in person reads it, and nothing creates it through the API', () => {
    const access = TemplateDownloads.access ?? {}
    expect(ask(access.read, adminPerson)).toBe(true)
    // The robot's API key has no business reading who downloaded what (as for inquiries).
    expect(ask(access.read, adminRobot)).toBe(false)
    expect(ask(access.read, null)).toBe(false)
    // The download route writes with the local API after its own checks; the REST API cannot.
    expect(ask(access.create, adminPerson)).toBe(false)
    expect(ask(access.create, null)).toBe(false)
  })

  it('keeps the details for exactly 2 calendar years, and a later save does not move the date', () => {
    expect(KEEP_YEARS).toBe(2)
    const at = new Date('2026-11-07T10:00:00.000Z')
    expect(setDeleteAfter({ data: {}, operation: 'create', now: at }).deleteAfter).toBe(
      '2028-11-07T10:00:00.000Z',
    )
    // 29 February has no same date two years on: 1 March, never shorter than 2 years.
    const leap = new Date('2028-02-29T10:00:00.000Z')
    expect(setDeleteAfter({ data: {}, operation: 'create', now: leap }).deleteAfter).toBe(
      '2030-03-01T10:00:00.000Z',
    )
    // An update keeps whatever the person set: the 2 years count from the LAST contact.
    const moved = { deleteAfter: '2029-01-01T00:00:00.000Z' }
    expect(setDeleteAfter({ data: moved, operation: 'update', now: at }).deleteAfter).toBe(
      '2029-01-01T00:00:00.000Z',
    )
  })

  it('no save can change what was recorded; only the date to delete by moves', () => {
    const updateRule = (name: string) => {
      const field = TemplateDownloads.fields.find((f) => 'name' in f && f.name === name) as
        | { access?: { update?: (args: unknown) => unknown } }
        | undefined
      return field?.access?.update
    }
    // The decision panel (a 'ui' field) is drawn, not stored, so it has nothing to lock.
    const named = TemplateDownloads.fields.flatMap((f) =>
      'name' in f && f.type !== 'ui' ? [f.name] : [],
    )
    expect(named.length).toBeGreaterThan(10)
    for (const name of named) {
      if (name === 'deleteAfter' || name === 'updatesStoppedAt') continue
      // A signed-in admin's REST PATCH is refused field by field (security review, 6 Nov 2026).
      expect(updateRule(name)?.({ req: { user: adminPerson } }), name).toBe(false)
    }
    // NEGATIVE CONTROL: the two fields a person sets have no such rule, and the consent record
    // beside the stop date keeps its lock.
    expect(updateRule('deleteAfter')).toBeUndefined()
    expect(updateRule('updatesStoppedAt')).toBeUndefined()
    expect(updateRule('updates')?.({ req: { user: adminPerson } })).toBe(false)
    expect(updateRule('updatesAt')?.({ req: { user: adminPerson } })).toBe(false)
  })

  it('a signed-in person may stop the updates; the stop is a labelled, plain-words date field', () => {
    const field = TemplateDownloads.fields.find(
      (f) => 'name' in f && f.name === 'updatesStoppedAt',
    ) as { type?: string; label?: string; admin?: { readOnly?: boolean; description?: string } }
    expect(field.type).toBe('date')
    expect(field.label).toBe('Updates stopped on')
    expect(field.admin?.readOnly).toBeUndefined()
    expect(field.admin?.description).toMatch(/today's date/)
    // The collection lets a signed-in person (not the robot) save a change.
    const access = TemplateDownloads.access ?? {}
    expect(ask(access.update, adminPerson)).toBe(true)
    expect(ask(access.update, adminRobot)).toBe(false)
  })

  it('records the yes to updates as read-only facts', () => {
    const field = (name: string) =>
      TemplateDownloads.fields.find((f) => 'name' in f && f.name === name) as
        | { admin?: { readOnly?: boolean }; defaultValue?: unknown }
        | undefined
    expect(field('updates')?.admin?.readOnly).toBe(true)
    expect(field('updates')?.defaultValue).toBe(false)
    expect(field('updatesAt')?.admin?.readOnly).toBe(true)
    // The date to delete by is the one field a person moves.
    expect(field('deleteAfter')?.admin?.readOnly).toBeUndefined()
  })

  it('the table gives no row a consent time or a delete date it was not given', async () => {
    const database = await migratedDatabase()
    const columns = database.prepare('PRAGMA table_info(template_downloads)').all() as unknown as {
      name: string
      dflt_value: unknown
    }[]
    const defaultOf = (column: string) => columns.find((c) => c.name === column)?.dflt_value
    expect(columns.length, 'the migration did not build the table').toBeGreaterThan(0)
    // A default here would stamp an unticked download with a consent time (the migration's header).
    expect(defaultOf('updates_at')).toBeNull()
    expect(defaultOf('delete_after')).toBeNull()
    // A default on the stop date would mark every download as stopped, and the clean-up would strip
    // each person's details.
    expect(defaultOf('updates_stopped_at')).toBeNull()
    // A default on the request's status would put every download from before requests in front of
    // the owner as waiting, and his button would email a template a second time (the 20261211
    // migration's header); the other four have nothing to default to.
    for (const column of ['request_status', 'decided_at', 'decided_by', 'language', 'send_error']) {
      expect(
        columns.some((c) => c.name === column),
        `${column} missing`,
      ).toBe(true)
      expect(defaultOf(column), column).toBeNull()
    }
    // NEGATIVE CONTROL: the same reading sees a default where there is one.
    expect(String(defaultOf('created_at'))).toContain('strftime')
    database.close()
  })

  /*
   * Three templates joined the tech pack's on 10 Dec 2026 with NO migration. That is honest only if
   * the column holds any of them: Payload's D1 adapter writes a select as plain `text` (drizzle's
   * `text(name, { enum })` adds no CHECK), and the options are checked in Payload's validation. This
   * writes every option into the table the migrations really build, and reads each one back.
   */
  it('the table stores every template id as it is, with no migration and no CHECK to refuse one', async () => {
    const field = TemplateDownloads.fields.find((f) => 'name' in f && f.name === 'template') as {
      options: { value: string }[]
    }
    expect(field.options.map((option) => option.value)).toEqual(TEMPLATE_IDS)
    const database = await migratedDatabase()
    const table = database
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'template_downloads'")
      .get() as { sql: string }
    expect(table.sql).toMatch(/`template` text DEFAULT 'tech-pack' NOT NULL/)
    expect(table.sql).not.toMatch(/CHECK/i)
    const insert = database.prepare(
      'INSERT INTO template_downloads (template, name, email, company, country) VALUES (?, ?, ?, ?, ?)',
    )
    for (const id of TEMPLATE_IDS) insert.run(id, 'A', 'a@b.example', 'C', 'D')
    const stored = (
      database.prepare('SELECT template FROM template_downloads ORDER BY id').all() as {
        template: string
      }[]
    ).map((row) => row.template)
    expect(stored).toEqual(TEMPLATE_IDS)
    database.close()

    // NEGATIVE CONTROL: had the column carried a CHECK on the old option, the same insert is refused,
    // so the reading above would have seen a migration was needed.
    const checked = await migratedDatabase()
    checked.exec("CREATE TABLE checked (template text NOT NULL CHECK (template IN ('tech-pack')))")
    expect(() =>
      checked.prepare('INSERT INTO checked (template) VALUES (?)').run('costing-sheet'),
    ).toThrow(/CHECK constraint failed/)
    checked.close()

    // What does refuse an unknown id is Payload's own select check, run on every save, with these
    // options: each id passes, and a made-up one is refused.
    const check = (value: string) =>
      validations.select(value, {
        options: field.options,
        req: { t: (key: string) => key },
      } as unknown as Parameters<typeof validations.select>[1])
    for (const id of TEMPLATE_IDS) expect(check(id), id).toBe(true)
    expect(check('price-list')).toBe('validation:invalidSelection')
  })

  it('every field the collection names has its column', async () => {
    const database = await migratedDatabase()
    const names = (
      database.prepare('PRAGMA table_info(template_downloads)').all() as unknown as {
        name: string
      }[]
    ).map((c) => c.name)
    const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
    for (const field of TemplateDownloads.fields) {
      if ('name' in field && field.type !== 'ui')
        expect(names, field.name).toContain(snake(field.name))
    }
    const locks = (
      database.prepare('PRAGMA table_info(payload_locked_documents_rels)').all() as unknown as {
        name: string
      }[]
    ).map((c) => c.name)
    expect(locks).toContain('template_downloads_id')
    database.close()
  })
})

/*
 * "Approve and send" and "Decline" (owner, 11 Dec 2026). What would have to break for these to fail:
 * anyone but a signed-in admin reaching a button that emails a stranger, the robot's key (which is an
 * admin's) among them, or a call that names no request.
 */
describe('the decision endpoints', () => {
  const endpoint = (path: string) =>
    (TemplateDownloads.endpoints || []).find((e) => e.path === path && e.method === 'post')

  it('exist for approve and decline', () => {
    expect(endpoint('/:id/approve')).toBeDefined()
    expect(endpoint('/:id/decline')).toBeDefined()
  })

  for (const path of ['/:id/approve', '/:id/decline']) {
    it(`${path} refuses anyone but an admin signed in as a person, before it looks at the request`, async () => {
      const findByID = async () => {
        throw new Error('the request was looked at')
      }
      for (const user of [null, adminRobot, { role: 'editor', _strategy: 'local-jwt' }]) {
        const res = await endpoint(path)?.handler({
          user,
          routeParams: { id: 7 },
          payload: { findByID },
        } as unknown as PayloadRequest)
        expect(res?.status, JSON.stringify(user)).toBe(403)
      }
      expect(decisions.approveRequest).not.toHaveBeenCalled()
      expect(decisions.declineRequest).not.toHaveBeenCalled()
    })
  }

  // POSITIVE CONTROL: a check that refused everyone would pass the test above and leave both buttons
  // dead (review pass, 11 Dec 2026). An admin signed in as a person is let through, and each button
  // reaches its own decision, with the request named in the address and the person who pressed.
  it('an admin signed in as a person is let through, and each button reaches its own decision', async () => {
    decisions.approveRequest.mockClear()
    decisions.declineRequest.mockClear()
    const user = { ...adminPerson, id: 1, email: 'owner@example.com' }
    const req = { user, routeParams: { id: 7 }, payload: {} } as unknown as PayloadRequest

    const approved = await endpoint('/:id/approve')?.handler(req)
    expect(approved?.status).toBe(200)
    expect(decisions.approveRequest).toHaveBeenCalledWith(req.payload, 7, user)
    expect(decisions.declineRequest).not.toHaveBeenCalled()

    const declined = await endpoint('/:id/decline')?.handler(req)
    expect(declined?.status).toBe(200)
    expect(decisions.declineRequest).toHaveBeenCalledWith(req.payload, 7, user)
    expect(decisions.approveRequest).toHaveBeenCalledTimes(1)
  })
})
