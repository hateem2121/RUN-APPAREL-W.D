import type {
  CollectionAfterDeleteHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  CollectionSlug,
  Field,
} from 'payload'
import { isAdminPerson, isSignedInPerson } from '../access/roles'

/**
 * Shared access posture for form-submission collections (`Inquiries`, `JobApplications`,
 * `TemplateDownloads`):
 * - `read` / `update`: signed-in people only (never the shrink robot's API key).
 * - `create`: closed to everyone on the REST API; public route handlers write via the local API
 *   with `overrideAccess: true` after validation, honeypot and rate-limit checks.
 * - `delete`: signed-in admin people only, never an API key (`robotKeyDeletes.test.ts`).
 */
export const SUBMISSION_ACCESS = {
  read: isSignedInPerson,
  create: () => false,
  update: isSignedInPerson,
  delete: isAdminPerson,
} satisfies NonNullable<CollectionConfig['access']>

/**
 * ⚠️ A RECORD, NOT A FORM: NO SAVE MAY CHANGE IT.
 * `admin.readOnly` only hides the control on the admin screen; a signed-in person's REST PATCH
 * could still rewrite what the visitor sent or overwrite audit flags. Field-level
 * `update: () => false` makes Payload drop such a change on every path, while local API calls
 * running with `overrideAccess: true` can still annotate outcomes.
 */
const recorded = <F extends Field>(field: F): F => ({ ...field, access: { update: () => false } })

/**
 * Locks every stored field against updates except virtual `join`/`ui` fields and explicitly
 * named editable fields.
 */
export const lockRecordedFields = (
  fields: Field[],
  editableNames: Iterable<string> = [],
): Field[] => {
  const editable = new Set(editableNames)
  return fields.map((field) =>
    field.type === 'join' || field.type === 'ui' || ('name' in field && editable.has(field.name))
      ? field
      : recorded(field),
  )
}

/**
 * Shared read-only notification audit fields recording whether the notification email was
 * accepted for delivery and, if not, why.
 */
export const notificationAuditFields = (notifyErrorDescription: string): Field[] => [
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
      description: notifyErrorDescription,
    },
  },
]

type AttachmentDeleteHooksOptions = {
  fileCollection: CollectionSlug
  relationField: string
  contextKey: string
}

/**
 * ⚠️ TWO-PHASE ATTACHMENT DELETION:
 * Linked file rows are found BEFORE the parent delete (because the database nulls their foreign
 * key `ON DELETE set null` as the parent row goes) and deleted AFTER it, so a failed parent
 * delete leaves the attachments intact. Deleting each file through Payload also removes its
 * object from R2 via the storage adapter's own `afterDelete`.
 */
export const createAttachmentDeleteHooks = ({
  fileCollection,
  relationField,
  contextKey,
}: AttachmentDeleteHooksOptions): {
  beforeDelete: CollectionBeforeDeleteHook
  afterDelete: CollectionAfterDeleteHook
} => {
  const beforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
    const { docs } = await req.payload.find({
      collection: fileCollection,
      where: { [relationField]: { equals: id } },
      depth: 0,
      limit: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    const pending = (req.context[contextKey] ?? {}) as Record<string, (string | number)[]>
    pending[String(id)] = docs.map((doc) => doc.id)
    req.context[contextKey] = pending
  }

  const afterDelete: CollectionAfterDeleteHook = async ({ id, req }) => {
    const pending = (req.context[contextKey] ?? {}) as Record<string, (string | number)[]>
    for (const fileId of pending[String(id)] ?? []) {
      await req.payload.delete({
        collection: fileCollection,
        id: fileId,
        overrideAccess: true,
        req,
      })
    }
    delete pending[String(id)]
  }

  return { beforeDelete, afterDelete }
}
