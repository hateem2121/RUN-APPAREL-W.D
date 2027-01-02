import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  composeHeldAlert,
  composeHeldList,
  HELD_LIST_URL,
  heldLogLine,
  reasonsOf,
  runHeldInquiryList,
  sendHeldInquiryList,
} from '../heldInquiryList.mjs'
import { migratedDatabase } from './migrationReplay/migrated'
import { d1From } from './migrationReplay/sqliteD1'

/**
 * The daily list of held contact-form messages (WEB-14; owner, 30 Nov 2026).
 *
 * Run against the schema every migration builds (`migratedDatabase`), never a hand-typed copy,
 * because the SQL is raw: a column renamed by a migration must fail here, not on the live cron.
 * The case from production: in November 1 of 25 held messages was held ONLY for
 * `turnstile-missing`. That message must be in the list, with its file.
 */

const APP = fileURLToPath(new URL('..', import.meta.url))
const NOW = new Date('2026-11-30T00:35:00.000Z')
const HOUR = 3_600_000
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR).toISOString()

/** A row with every NOT NULL column filled, so the insert follows the real schema. */
function insertInquiry(
  database: DatabaseSync,
  id: number,
  values: { status: string; createdAt: string; notifyError?: string | null },
) {
  const columns = database.prepare('PRAGMA table_info(inquiries)').all() as {
    name: string
    notnull: number
    dflt_value: unknown
  }[]
  const row: Record<string, unknown> = {
    id,
    status: values.status,
    created_at: values.createdAt,
    updated_at: values.createdAt,
    notify_error: values.notifyError ?? null,
    // The content the list must never carry: planted, so the email can be checked against it.
    name: 'Secret Buyer Name',
    email: 'secret.buyer@example.com',
    message: 'SECRET MESSAGE TEXT',
  }
  for (const column of columns) {
    if (!(column.name in row) && column.notnull && column.dflt_value === null) row[column.name] = ''
  }
  const names = Object.keys(row).filter((name) => columns.some((c) => c.name === name))
  database
    .prepare(
      `INSERT INTO inquiries (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    )
    .run(...(names.map((name) => row[name]) as never[]))
}

function insertFile(database: DatabaseSync, id: number, inquiryId: number) {
  const columns = database.prepare('PRAGMA table_info(inquiry_files)').all() as {
    name: string
    notnull: number
    dflt_value: unknown
  }[]
  const row: Record<string, unknown> = { id, inquiry_id: inquiryId, filename: `f${id}.pdf` }
  for (const column of columns) {
    if (!(column.name in row) && column.notnull && column.dflt_value === null) row[column.name] = ''
  }
  const names = Object.keys(row)
  database
    .prepare(
      `INSERT INTO inquiry_files (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    )
    .run(...(names.map((name) => row[name]) as never[]))
}

const resendOk = () => vi.fn(async () => new Response('{}', { status: 200 }))
const sentBody = (fetcher: ReturnType<typeof resendOk>) =>
  JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))

describe('which messages are listed', () => {
  it('lists the day’s held messages, the turnstile-only one included, with its file', async () => {
    const database = await migratedDatabase()
    insertInquiry(database, 41, {
      status: 'spam',
      createdAt: ago(3),
      notifyError: 'Not emailed: held as spam (turnstile-missing).',
    })
    insertFile(database, 1, 41)
    insertInquiry(database, 42, {
      status: 'spam',
      createdAt: ago(20),
      notifyError: 'Not emailed: held as spam (robot-company, unknown-dial-code).',
    })
    // Not listed: a sent inquiry, and a held one from before the window.
    insertInquiry(database, 43, { status: 'new', createdAt: ago(1) })
    insertInquiry(database, 44, {
      status: 'spam',
      createdAt: ago(25),
      notifyError: 'Not emailed: held as spam (turnstile-failed).',
    })
    const fetcher = resendOk()
    const result = await sendHeldInquiryList(
      { D1: d1From(database), RESEND_API_KEY: 'k' },
      NOW,
      fetcher,
    )
    expect(result).toEqual({ held: 2, emailed: true })
    const body = sentBody(fetcher)
    expect(body.subject).toBe('2 website messages were held as spam — please check')
    expect(body.text).toContain('RA-00041')
    expect(body.text).toContain('held for: turnstile-missing · 1 file')
    expect(body.text).toContain('https://cms.wear-run.help/admin/collections/inquiries/41')
    expect(body.text).toContain('RA-00042')
    expect(body.text).not.toContain('RA-00043')
    expect(body.text).not.toContain('RA-00044')
    expect(body.text).toContain(HELD_LIST_URL)
    database.close()
  })

  it('carries no message content: no name, email address or message text', async () => {
    const database = await migratedDatabase()
    insertInquiry(database, 41, {
      status: 'spam',
      createdAt: ago(1),
      notifyError: 'Not emailed: held as spam (turnstile-missing).',
    })
    const fetcher = resendOk()
    await sendHeldInquiryList({ D1: d1From(database), RESEND_API_KEY: 'k' }, NOW, fetcher)
    const text = JSON.stringify(sentBody(fetcher))
    for (const planted of ['Secret Buyer Name', 'secret.buyer@example.com', 'SECRET MESSAGE'])
      expect(text).not.toContain(planted)
    database.close()
  })

  it('goes to the address the site shows, and from the same sender as every inquiry', async () => {
    const database = await migratedDatabase()
    insertInquiry(database, 41, { status: 'spam', createdAt: ago(1) })
    const fetcher = resendOk()
    await sendHeldInquiryList({ D1: d1From(database), RESEND_API_KEY: 'k' }, NOW, fetcher)
    const body = sentBody(fetcher)
    expect(body.to).toHaveLength(1)
    expect(body.to[0]).toMatch(/@wear-run\.com$/)
    expect(body.from).toBe('RUN APPAREL website <inquiries@wear-run.help>')
    database.close()
  })

  it('sends nothing on a day with nothing held', async () => {
    const database = await migratedDatabase()
    insertInquiry(database, 43, { status: 'new', createdAt: ago(1) })
    const fetcher = resendOk()
    const result = await sendHeldInquiryList(
      { D1: d1From(database), RESEND_API_KEY: 'k' },
      NOW,
      fetcher,
    )
    expect(result).toEqual({ held: 0, emailed: false })
    expect(fetcher).not.toHaveBeenCalled()
    database.close()
  })
})

describe('the words', () => {
  it('reads only the server’s own reason codes back out of the row', () => {
    expect(reasonsOf('Not emailed: held as spam (robot-company, turnstile-missing).')).toEqual([
      'robot-company',
      'turnstile-missing',
    ])
    expect(reasonsOf('Not emailed: held as spam (<script>, ok-code).')).toEqual(['ok-code'])
    expect(reasonsOf(null)).toEqual([])
  })

  it('says one message in the singular, and counts those beyond the listed ones', () => {
    expect(composeHeldList([], 1).subject).toBe('1 website message was held as spam — please check')
    expect(composeHeldList([{ id: 1, created_at: ago(1), files: 0 }], 3).text).toContain(
      '2 more are not listed here.',
    )
  })

  it('composes an immediate metadata-only alert for a Turnstile-only hold with no PII', () => {
    const mail = composeHeldAlert({
      id: 52,
      createdAt: NOW,
      reasons: ['turnstile-missing', '<script>alert(1)</script>'],
      files: 1,
    })
    expect(mail.subject).toBe('RA-00052 was held by robot check (turnstile-missing) — please check')
    expect(mail.text).toContain('RA-00052')
    expect(mail.text).toContain('(Pakistan)')
    expect(mail.text).toContain('held for: turnstile-missing · 1 file')
    expect(mail.text).toContain('https://cms.wear-run.help/admin/collections/inquiries/52')
    expect(mail.text).toContain(HELD_LIST_URL)
    expect(mail.text).not.toContain('<script>')

    const zero = composeHeldAlert({
      id: 7,
      createdAt: NOW.toISOString(),
      reasons: ['turnstile-failed'],
      files: 0,
    })
    expect(zero.text).toContain('RA-00007')
    expect(zero.text).toContain('held for: turnstile-failed · 0 files')
  })

  it('logs counts only', () => {
    expect(heldLogLine({ held: 2, emailed: true })).toBe('[held-inquiries] held 2, list emailed')
  })
})

describe('when something fails', () => {
  it('reports a list that could not be emailed, and does not throw', async () => {
    const database = await migratedDatabase()
    insertInquiry(database, 41, { status: 'spam', createdAt: ago(1) })
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const report = vi.fn().mockResolvedValue(true)
    const refused = vi.fn(async () => new Response('no', { status: 403 }))
    const result = await runHeldInquiryList(
      { D1: d1From(database), RESEND_API_KEY: 'k' },
      report,
      NOW,
      refused,
    )
    expect(result).toMatchObject({ held: 1, emailed: false, error: 'Resend answered 403' })
    expect(report).toHaveBeenCalledTimes(1)
    // No key on the Worker is the same failure, said plainly.
    const noKey = await runHeldInquiryList({ D1: d1From(database) }, report, NOW, refused)
    expect(noKey).toMatchObject({
      emailed: false,
      error: 'RESEND_API_KEY is not set on this Worker',
    })
    log.mockRestore()
    database.close()
  })

  it('reports a database failure, and a failing reporter still does not throw', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const boom = new Error('D1 is down')
    const broken = {
      prepare: () => {
        throw boom
      },
    }
    const report = vi.fn().mockResolvedValue(true)
    await expect(runHeldInquiryList({ D1: broken }, report, NOW)).resolves.toBeNull()
    expect(report).toHaveBeenCalledWith(boom)
    await expect(
      runHeldInquiryList({ D1: broken }, async () => Promise.reject(new Error('x')), NOW),
    ).resolves.toBeNull()
    await expect(runHeldInquiryList({}, report, NOW)).resolves.toBeNull()
    error.mockRestore()
  })
})

describe('the Worker is wired to run it', () => {
  it('worker.mjs runs the held list from the daily scheduled handler and reports through Sentry', () => {
    const source = readFileSync(join(APP, 'worker.mjs'), 'utf8')
    expect(source).toContain("from './heldInquiryList.mjs'")
    expect(source).toMatch(/async scheduled\([\s\S]*?runHeldInquiryList\(env/)
    // Counted from the planned time: counted from the real start, a late run skipped the seconds between.
    expect(source).toMatch(
      /planned = new Date\(controller\.scheduledTime\)[\s\S]*?runHeldInquiryList\([^;]*, planned\)/,
    )
    expect(source).toContain("reporter('held-inquiries')")
  })
})
