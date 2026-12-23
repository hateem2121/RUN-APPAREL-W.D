import type { CollectionConfig } from 'payload'
import {
  createAttachmentDeleteHooks,
  lockRecordedFields,
  notificationAuditFields,
  SUBMISSION_ACCESS,
} from './submissionHelpers'

/*
 * ⚠️ AN APPLICATION'S CV GOES WITH IT, IN TWO HALVES.
 * See `createAttachmentDeleteHooks` in `submissionHelpers.ts` for why files are recorded before
 * the delete (`ON DELETE set null`) and deleted after it.
 */
export const {
  beforeDelete: rememberApplicationFilesToDelete,
  afterDelete: deleteRememberedApplicationFiles,
} = createAttachmentDeleteHooks({
  fileCollection: 'application-files',
  relationField: 'application',
  contextKey: 'applicationFilesToDelete',
})

/** Kept for 12 months, then the owner deletes it (F23, 2026-10-07). */
export const KEEP_DAYS = 365

type DeleteAfterArgs = {
  data: Record<string, unknown>
  operation: string
  originalDoc?: Record<string, unknown>
  /** For tests only; Payload never passes it. */
  now?: Date
}

/**
 * ⚠️ SET ONCE, AT RECEIPT, AND NEVER MOVED. A later save (a status change) keeps the date the
 * application arrived with, so marking one "reviewed" cannot quietly keep it another year.
 */
export const setDeleteAfter = ({ data, operation, originalDoc, now }: DeleteAfterArgs) => {
  if (operation === 'create') {
    const at = now ?? new Date()
    data.deleteAfter = new Date(at.getTime() + KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString()
  } else if (originalDoc && 'deleteAfter' in originalDoc) {
    data.deleteAfter = originalDoc.deleteAfter
  }
  return data
}

/**
 * Job applications sent through the careers form (owner, F23, 2026-10-07).
 *
 * The posture is `Inquiries.ts`' word for word, for the same reasons: **stored first, emailed
 * second**, so a mail outage costs a notification and never an application; `create` closed to
 * everyone (the route writes with the local API after its checks); `read` signed-in people only
 * — these rows hold a named person, their phone and their work history. Nothing here is ever
 * rendered on a public page.
 */
export const JobApplications: CollectionConfig = {
  slug: 'job-applications',
  labels: { singular: 'Job application', plural: 'Job applications' },
  access: SUBMISSION_ACCESS,
  admin: {
    group: 'Buyers and applicants',
    useAsTitle: 'name',
    defaultColumns: ['name', 'role', 'phone', 'status', 'createdAt', 'deleteAfter'],
    description:
      'Applications sent through the form on the careers page. Each is saved here BEFORE the notification email is attempted. Keep each one for 12 months, then delete it: the "Delete after" column shows the date.',
    disableCopyToLocale: true,
  },
  hooks: {
    beforeChange: [setDeleteAfter],
    beforeDelete: [rememberApplicationFilesToDelete],
    afterDelete: [deleteRememberedApplicationFiles],
  },
  // Every stored field is locked against updates except `status`, which a signed-in person
  // changes to mark applications reviewed or contacted. The virtual `files` join field is skipped.
  fields: lockRecordedFields(
    [
      { name: 'name', type: 'text', required: true, admin: { readOnly: true } },
      {
        name: 'phone',
        type: 'text',
        required: true,
        admin: { readOnly: true, description: 'Stored as typed, with the country code first.' },
      },
      { name: 'email', type: 'email', admin: { readOnly: true } },
      {
        name: 'role',
        type: 'text',
        required: true,
        admin: {
          readOnly: true,
          description: 'What they do: one of the form’s roles, or their own words.',
        },
      },
      { name: 'years', type: 'number', min: 0, max: 60, admin: { readOnly: true } },
      { name: 'note', type: 'textarea', admin: { readOnly: true } },
      {
        name: 'files',
        type: 'join',
        collection: 'application-files',
        on: 'application',
        admin: { description: 'The CV, if one was sent. It downloads when opened.' },
      },
      {
        name: 'filesError',
        type: 'text',
        admin: {
          readOnly: true,
          description:
            'Why a CV could not be saved, if one could not. The application itself was saved.',
        },
      },
      {
        name: 'status',
        type: 'select',
        required: true,
        defaultValue: 'new',
        options: [
          { label: 'New', value: 'new' },
          { label: 'Reviewed', value: 'reviewed' },
          { label: 'Contacted', value: 'contacted' },
        ],
        admin: { description: 'The one field on this screen you are meant to change.' },
      },
      {
        name: 'deleteAfter',
        type: 'date',
        admin: {
          readOnly: true,
          description: '12 months after it arrived. Delete the application on or after this date.',
        },
      },
      ...notificationAuditFields(
        'Why the notification could not be sent, if it could not. The application is unaffected.',
      ),
    ],
    ['status'],
  ),
}
