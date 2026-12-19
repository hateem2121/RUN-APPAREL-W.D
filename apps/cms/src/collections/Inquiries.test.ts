import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Access, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'
import { Inquiries } from './Inquiries'

type Principal = { role?: string; _strategy?: string } | null
const ask = (rule: unknown, user: Principal) =>
  (rule as Access)({ req: { user } as unknown as PayloadRequest })

const adminPerson = { role: 'admin', _strategy: 'local-jwt' }
const editorPerson = { role: 'editor', _strategy: 'local-jwt' }
const adminRobot = { role: 'admin', _strategy: 'api-key' }

/**
 * An inquiry's stage (owner, 2026-11-15): "Qualified", "Sample sent" and "Ordered" join "New",
 * "Replied" and "Archived", so the team can see which inquiries became orders, the one number
 * that says whether the site earns work. Before that day the list stopped at "Replied".
 *
 * What would have to break for these to fail: a stage dropped or renamed (its stored value is
 * what old rows keep), the stages out of an order's order, the spam stage moved off the end, or
 * the generated types not carrying a new value (the admin would refuse to save it).
 */
const status = Inquiries.fields.find((field) => 'name' in field && field.name === 'status')
const options =
  status && 'options' in status
    ? status.options.map((option) => (typeof option === 'string' ? option : option.value))
    : []

describe('an inquiry’s stage (2026-11-15)', () => {
  it('runs from New to Ordered, then Archived, with Spam last', () => {
    expect(options).toEqual([
      'new',
      'replied',
      'qualified',
      'sample-sent',
      'ordered',
      'archived',
      'spam',
    ])
    expect(status && 'defaultValue' in status ? status.defaultValue : null).toBe('new')
  })

  it('names the three new stages in plain words', () => {
    const labels =
      status && 'options' in status
        ? status.options.map((option) => (typeof option === 'string' ? option : option.label))
        : []
    expect(labels).toEqual(expect.arrayContaining(['Qualified', 'Sample sent', 'Ordered']))
  })

  // Plain text in D1 (20260907_120000_add_inquiries.ts), so no migration; the types are by hand.
  it('the generated types carry every stage', () => {
    const types = readFileSync(join(import.meta.dirname, '..', 'payload-types.ts'), 'utf8')
    const line = types.match(/status: 'new' \|[^;]*;/)?.[0] ?? ''
    for (const value of options) expect(line, value).toContain(`'${value}'`)
  })
})

describe('an inquiry is a record: only its status may be changed', () => {
  it('no save can overwrite recorded fields; only status stays writable by a signed-in person', () => {
    const updateRule = (name: string) => {
      const field = Inquiries.fields.find((f) => 'name' in f && f.name === name) as
        | { access?: { update?: (args: unknown) => unknown } }
        | undefined
      return field?.access?.update
    }
    // The `files` join field is virtual (read back from inquiry-files), not a stored column.
    const stored = Inquiries.fields.flatMap((f) =>
      'name' in f && f.type !== 'join' ? [f.name] : [],
    )
    expect(stored.length).toBeGreaterThan(10)
    for (const name of stored) {
      if (name === 'status') continue
      for (const user of [adminPerson, editorPerson]) {
        expect(updateRule(name)?.({ req: { user } }), `${name} (${user.role})`).toBe(false)
      }
    }
    // NEGATIVE CONTROL: status has no field-level update lock so staff can triage inquiries,
    // and the virtual files join field is not wrapped with access.update.
    expect(updateRule('status')).toBeUndefined()
    expect(updateRule('files')).toBeUndefined()
    expect(ask(Inquiries.access?.update, adminPerson)).toBe(true)
    expect(ask(Inquiries.access?.update, editorPerson)).toBe(true)
    expect(ask(Inquiries.access?.update, adminRobot)).toBe(false)
    expect(ask(Inquiries.access?.update, null)).toBe(false)
  })

  it('includes all eight read-only attribution fields and shows acquisitionChannel in admin list', () => {
    const attributionNames = [
      'acquisitionChannel',
      'landingPage',
      'sourcePage',
      'referrerDomain',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'locale',
    ]
    for (const name of attributionNames) {
      const field = Inquiries.fields.find((f) => 'name' in f && f.name === name) as
        | { admin?: { readOnly?: boolean }; access?: { update?: (args: unknown) => unknown } }
        | undefined
      expect(field, `missing ${name}`).toBeDefined()
      expect(field?.admin?.readOnly, `${name} must be readOnly in admin`).toBe(true)
      expect(
        field?.access?.update?.({ req: { user: adminPerson } }),
        `${name} must be recorded`,
      ).toBe(false)
    }
    expect(Inquiries.admin?.defaultColumns).toContain('acquisitionChannel')
  })
})
