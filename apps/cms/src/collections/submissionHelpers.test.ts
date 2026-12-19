import type { Access, Field, PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'
import {
  createAttachmentDeleteHooks,
  lockRecordedFields,
  notificationAuditFields,
  SUBMISSION_ACCESS,
} from './submissionHelpers'

type Principal = { role?: string; _strategy?: string } | null
const ask = (rule: unknown, user: Principal) =>
  (rule as Access)({ req: { user } as unknown as PayloadRequest })

const adminPerson = { role: 'admin', _strategy: 'local-jwt' }
const editorPerson = { role: 'editor', _strategy: 'local-jwt' }
const adminRobot = { role: 'admin', _strategy: 'api-key' }

describe('SUBMISSION_ACCESS', () => {
  it('allows only signed-in people to read and update, closes create, and restricts delete to admin people', () => {
    expect(ask(SUBMISSION_ACCESS.read, adminPerson)).toBe(true)
    expect(ask(SUBMISSION_ACCESS.read, editorPerson)).toBe(true)
    expect(ask(SUBMISSION_ACCESS.read, adminRobot)).toBe(false)
    expect(ask(SUBMISSION_ACCESS.read, null)).toBe(false)

    for (const user of [adminPerson, editorPerson, adminRobot, null]) {
      expect(ask(SUBMISSION_ACCESS.create, user)).toBe(false)
    }

    expect(ask(SUBMISSION_ACCESS.update, adminPerson)).toBe(true)
    expect(ask(SUBMISSION_ACCESS.update, editorPerson)).toBe(true)
    expect(ask(SUBMISSION_ACCESS.update, adminRobot)).toBe(false)
    expect(ask(SUBMISSION_ACCESS.update, null)).toBe(false)

    expect(ask(SUBMISSION_ACCESS.delete, adminPerson)).toBe(true)
    expect(ask(SUBMISSION_ACCESS.delete, editorPerson)).toBe(false)
    expect(ask(SUBMISSION_ACCESS.delete, adminRobot)).toBe(false)
    expect(ask(SUBMISSION_ACCESS.delete, null)).toBe(false)
  })
})

describe('lockRecordedFields', () => {
  it('locks stored fields while skipping join, ui, and named editable fields', () => {
    const input: Field[] = [
      { name: 'name', type: 'text', required: true },
      { name: 'status', type: 'select', options: ['new', 'done'] },
      { name: 'files', type: 'join', collection: 'inquiry-files', on: 'inquiry' },
      { name: 'decision', type: 'ui', admin: { components: {} } },
      { name: 'notified', type: 'checkbox', defaultValue: false },
    ]

    const locked = lockRecordedFields(input, ['status'])
    const byName = (name: string) =>
      locked.find((field) => 'name' in field && field.name === name) as
        | { access?: { update?: (args: unknown) => unknown } }
        | undefined

    expect(byName('name')?.access?.update?.({ req: { user: adminPerson } })).toBe(false)
    expect(byName('notified')?.access?.update?.({ req: { user: editorPerson } })).toBe(false)
    expect(byName('status')?.access?.update).toBeUndefined()
    expect(byName('files')?.access?.update).toBeUndefined()
    expect(byName('decision')?.access?.update).toBeUndefined()
    // Does not mutate input fields in place.
    expect((input[0] as { access?: unknown }).access).toBeUndefined()
  })

  it('locks all non-virtual fields when editableNames is omitted', () => {
    const locked = lockRecordedFields([{ name: 'email', type: 'email' }])
    const emailField = locked[0] as { access?: { update?: (args: unknown) => unknown } }
    expect(emailField.access?.update?.({ req: { user: adminPerson } })).toBe(false)
  })
})

describe('notificationAuditFields', () => {
  it('returns read-only notified and notifyError fields with the given error description', () => {
    const fields = notificationAuditFields('Custom error copy.')
    expect(fields).toEqual([
      {
        name: 'notified',
        type: 'checkbox',
        defaultValue: false,
        admin: {
          readOnly: true,
          description: 'Whether the notification email was accepted for delivery.',
        },
      },
      {
        name: 'notifyError',
        type: 'text',
        admin: {
          readOnly: true,
          description: 'Custom error copy.',
        },
      },
    ])
  })
})

describe('createAttachmentDeleteHooks', () => {
  const fakeReq = (filesByParent: Record<string, number[]>) => {
    const find = vi.fn(async (args: { where: Record<string, { equals: string | number }> }) => {
      const parentId = String(Object.values(args.where)[0]?.equals)
      return { docs: (filesByParent[parentId] ?? []).map((id) => ({ id })) }
    })
    const remove = vi.fn(async (_args: { collection: string; id: string | number }) => ({}))
    const req = { context: {}, payload: { find, delete: remove } } as unknown as PayloadRequest
    return { req, find, remove }
  }

  it('finds linked files in beforeDelete and removes them in afterDelete with overrideAccess', async () => {
    const { beforeDelete, afterDelete } = createAttachmentDeleteHooks({
      fileCollection: 'inquiry-files',
      relationField: 'inquiry',
      contextKey: 'testFilesToDelete',
    })
    const { req, find, remove } = fakeReq({ '7': [11, 12] })
    const args = { id: 7, req, collection: {} as never, context: req.context } as never

    await beforeDelete(args)
    expect(find).toHaveBeenCalledWith({
      collection: 'inquiry-files',
      where: { inquiry: { equals: 7 } },
      depth: 0,
      limit: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    expect(remove).not.toHaveBeenCalled()

    await afterDelete(args)
    expect(remove).toHaveBeenCalledTimes(2)
    expect(remove).toHaveBeenNthCalledWith(1, {
      collection: 'inquiry-files',
      id: 11,
      overrideAccess: true,
      req,
    })
    expect(remove).toHaveBeenNthCalledWith(2, {
      collection: 'inquiry-files',
      id: 12,
      overrideAccess: true,
      req,
    })
    expect((req.context.testFilesToDelete as Record<string, unknown>)['7']).toBeUndefined()
  })

  it('deletes nothing when beforeDelete did not run (negative control)', async () => {
    const { afterDelete } = createAttachmentDeleteHooks({
      fileCollection: 'application-files',
      relationField: 'application',
      contextKey: 'testFilesToDelete',
    })
    const { req, remove } = fakeReq({ '9': [21] })

    await afterDelete({ id: 9, req, collection: {} as never, context: req.context } as never)
    expect(remove).not.toHaveBeenCalled()
  })

  it('isolates concurrent deletes on the same req.context by String(id)', async () => {
    const { beforeDelete, afterDelete } = createAttachmentDeleteHooks({
      fileCollection: 'inquiry-files',
      relationField: 'inquiry',
      contextKey: 'concurrentFilesToDelete',
    })
    const { req, remove } = fakeReq({ '1': [101], '2': [201, 202] })

    await beforeDelete({ id: 1, req, collection: {} as never, context: req.context } as never)
    await beforeDelete({ id: 2, req, collection: {} as never, context: req.context } as never)

    await afterDelete({ id: 1, req, collection: {} as never, context: req.context } as never)
    expect(remove.mock.calls.map(([arg]) => arg.id)).toEqual([101])

    await afterDelete({ id: 2, req, collection: {} as never, context: req.context } as never)
    expect(remove.mock.calls.map(([arg]) => arg.id)).toEqual([101, 201, 202])
  })
})
