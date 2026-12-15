import type { Access, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'
import { JobApplications } from './JobApplications'

type Principal = { role?: string; _strategy?: string } | null
const ask = (rule: unknown, user: Principal) =>
  (rule as Access)({ req: { user } as unknown as PayloadRequest })

const adminPerson = { role: 'admin', _strategy: 'local-jwt' }
const editorPerson = { role: 'editor', _strategy: 'local-jwt' }
const adminRobot = { role: 'admin', _strategy: 'api-key' }

describe('a job application is a record: only its status may be changed', () => {
  it('no save can overwrite recorded fields; only status stays writable by a signed-in person', () => {
    const updateRule = (name: string) => {
      const field = JobApplications.fields.find((f) => 'name' in f && f.name === name) as
        | { access?: { update?: (args: unknown) => unknown } }
        | undefined
      return field?.access?.update
    }
    // The `files` join field is virtual (read back from application-files), not a stored column.
    const stored = JobApplications.fields.flatMap((f) =>
      'name' in f && f.type !== 'join' ? [f.name] : [],
    )
    expect(stored.length).toBeGreaterThan(9)
    for (const name of stored) {
      if (name === 'status') continue
      for (const user of [adminPerson, editorPerson]) {
        expect(updateRule(name)?.({ req: { user } }), `${name} (${user.role})`).toBe(false)
      }
    }
    // Defense-in-depth alongside setDeleteAfter: deleteAfter is also locked at field access level.
    expect(updateRule('deleteAfter')?.({ req: { user: adminPerson } })).toBe(false)
    // NEGATIVE CONTROL: status has no field-level update lock so staff can mark applications
    // reviewed or contacted, and the virtual files join field is not wrapped with access.update.
    expect(updateRule('status')).toBeUndefined()
    expect(updateRule('files')).toBeUndefined()
    expect(ask(JobApplications.access?.update, adminPerson)).toBe(true)
    expect(ask(JobApplications.access?.update, editorPerson)).toBe(true)
    expect(ask(JobApplications.access?.update, adminRobot)).toBe(false)
    expect(ask(JobApplications.access?.update, null)).toBe(false)
  })
})
