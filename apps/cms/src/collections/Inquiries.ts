import type {
  CollectionAfterDeleteHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  Field,
} from 'payload'
import { isAdminPerson, isSignedInPerson } from '../access/roles'
import { ACQUISITION_CHANNELS } from '../lib/inquiryAttribution'

/**
 * ⚠️ A RECORD, NOT A FORM: NO SAVE MAY CHANGE IT (matching `TemplateDownloads.ts`).
 * `admin.readOnly` only hides the control on the admin screen; a signed-in person's REST PATCH
 * could still rewrite what the buyer sent or overwrite the notification audit flags. Field-level
 * `update: () => false` makes Payload drop such a change on every path. `formSubmission.ts`
 * (`annotate`) still writes `filesError`, `notified` and `notifyError` because its local API calls
 * run with `overrideAccess: true`.
 */
const recorded = <F extends Field>(field: F): F => ({ ...field, access: { update: () => false } })

/** The one field a person on the team may change. Every other stored field is a record (`recorded`). */
const EDITABLE = new Set(['status'])

/*
 * ⚠️ AN INQUIRY'S FILES GO WITH IT (owner, 2026-09-29: "keep until deleted"), IN TWO HALVES.
 * The file rows are found BEFORE the delete, because the database nulls their `inquiry`
 * column as the inquiry row goes (`ON DELETE set null`), after which nothing links them. They
 * are deleted AFTER it, so a delete that fails leaves the files with their inquiry rather
 * than an inquiry whose files are gone. Deleting each through Payload is what removes the
 * object from R2 too (the storage adapter's own afterDelete).
 */
const FILES_TO_DELETE = 'inquiryFilesToDelete'

export const rememberFilesToDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { docs } = await req.payload.find({
    collection: 'inquiry-files',
    where: { inquiry: { equals: id } },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  const pending = (req.context[FILES_TO_DELETE] ?? {}) as Record<string, (string | number)[]>
  pending[String(id)] = docs.map((doc) => doc.id)
  req.context[FILES_TO_DELETE] = pending
}

export const deleteRememberedFiles: CollectionAfterDeleteHook = async ({ id, req }) => {
  const pending = (req.context[FILES_TO_DELETE] ?? {}) as Record<string, (string | number)[]>
  for (const fileId of pending[String(id)] ?? []) {
    await req.payload.delete({ collection: 'inquiry-files', id: fileId, overrideAccess: true, req })
  }
  delete pending[String(id)]
}

/**
 * Inquiries sent through the contact form.
 *
 * Owner decision 2026-09-07 (D3, FA-I-06): **stored first, emailed second**. A mail
 * outage then costs a notification and never the inquiry. The audit's case against a form
 * at all was that one which silently drops a buyer's message is worse than a mailto link
 * that works — this ordering is the answer to it, not a footnote.
 *
 * ⚠️ `create` IS CLOSED TO EVERYONE, INCLUDING THE FORM. That is not an oversight and it
 * is the whole security posture of this collection. The public route handler writes with
 * the local API and `overrideAccess: true`, so the ONLY path in is code that has already
 * validated the input, checked the honeypot and passed the rate limiter. Opening `create`
 * to anonymous requests would put `POST /api/inquiries` on the internet with none of
 * that, and Payload's REST API would happily accept whatever shape it was given.
 *
 * ⚠️ AND `read` IS AUTHENTICATED, WHICH MATTERS MORE HERE THAN ON ANY OTHER COLLECTION.
 * These rows hold a named person, their employer, their address and their commercial
 * intentions — the most sensitive data this system stores, by a distance. `Media.read`
 * was narrowed on 2026-09-05 after it was found enumerating every model URL to anyone;
 * this starts closed rather than being narrowed later.
 *
 * ⚠️ NOTHING HERE IS EVER RENDERED ON A PUBLIC PAGE, and it must stay that way. There is
 * no projection function for this collection and no public endpoint reads it. A "recent
 * inquiries" feature would publish a customer's name and plans to the internet.
 */
export const Inquiries: CollectionConfig = {
  slug: 'inquiries',
  labels: { singular: 'Inquiry', plural: 'Inquiries' },
  access: {
    // People only: the robot's API key has no business reading customers' messages.
    read: isSignedInPerson,
    // See the warning above — the form writes through the local API, not through this.
    create: () => false,
    update: isSignedInPerson,
    // A person, never an API key (health check 2026-12-03): the robot's key is an admin's,
    // and nothing deletes these by key (robotKeyDeletes.test.ts lists who does, and how).
    delete: isAdminPerson,
  },
  admin: {
    group: 'Content',
    useAsTitle: 'name',
    defaultColumns: ['name', 'company', 'email', 'acquisitionChannel', 'status', 'createdAt'],
    description:
      'Messages sent through the form on the contact page. Every one is saved here BEFORE the notification email is attempted, so a mail problem can never lose an inquiry — if the email did not arrive, the message is still on this screen.',
    // Payload's own `createdAt` is the received time; a second field would drift from it.
    disableCopyToLocale: true,
  },
  hooks: {
    beforeDelete: [rememberFilesToDelete],
    afterDelete: [deleteRememberedFiles],
  },
  // Every stored field is a record (`recorded`, above) except `status`, which a signed-in person
  // changes to triage inquiries. The virtual `files` join field is skipped.
  fields: (
    [
      { name: 'name', type: 'text', required: true, admin: { readOnly: true } },
      { name: 'company', type: 'text', admin: { readOnly: true } },
      { name: 'email', type: 'email', required: true, admin: { readOnly: true } },
      { name: 'message', type: 'textarea', required: true, admin: { readOnly: true } },
      // The optional details added to the form on 2026-09-29 (owner). Read-only like the rest:
      // what the buyer sent is a record, not a draft.
      { name: 'jobTitle', type: 'text', admin: { readOnly: true } },
      { name: 'country', type: 'text', admin: { readOnly: true } },
      {
        name: 'phone',
        type: 'text',
        admin: { readOnly: true, description: 'Stored as typed, with the country code first.' },
      },
      { name: 'subject', type: 'text', admin: { readOnly: true } },
      // First-party acquisition attribution (tab-scoped sessionStorage + server-derived channel).
      // All eight fields stay read-only (`recorded`) so signed-in users cannot edit stored buyer attribution.
      {
        name: 'acquisitionChannel',
        type: 'select',
        index: true,
        options: ACQUISITION_CHANNELS.map((channel) => ({ label: channel, value: channel })),
        admin: {
          readOnly: true,
          description: 'Derived server-side from normalized UTM parameters and referrer domain.',
        },
      },
      { name: 'landingPage', type: 'text', admin: { readOnly: true } },
      { name: 'sourcePage', type: 'text', admin: { readOnly: true } },
      { name: 'referrerDomain', type: 'text', admin: { readOnly: true } },
      { name: 'utmSource', type: 'text', admin: { readOnly: true } },
      { name: 'utmMedium', type: 'text', admin: { readOnly: true } },
      { name: 'utmCampaign', type: 'text', admin: { readOnly: true } },
      { name: 'locale', type: 'text', admin: { readOnly: true } },
      /*
       * A JOIN, NOT A STORED LIST: each file row names its inquiry (`InquiryFiles.inquiry`), and
       * this reads them back. So attaching a file is ONE write — no second update of this row that
       * could fail after the file is already stored and leave it unlisted.
       */
      {
        name: 'files',
        type: 'join',
        collection: 'inquiry-files',
        on: 'inquiry',
        admin: { description: 'Files attached to this inquiry. They download when opened.' },
      },
      {
        name: 'filesError',
        type: 'text',
        admin: {
          readOnly: true,
          description:
            'Why an attached file could not be saved, if one could not. The message itself was saved.',
        },
      },
      {
        name: 'status',
        type: 'select',
        required: true,
        defaultValue: 'new',
        options: [
          { label: 'New', value: 'new' },
          { label: 'Replied', value: 'replied' },
          /*
           * An order's stages after the reply (owner, 2026-11-15), so the team can count which
           * inquiries became orders. Plain text in D1 like the others, so no migration.
           */
          { label: 'Qualified', value: 'qualified' },
          { label: 'Sample sent', value: 'sample-sent' },
          { label: 'Ordered', value: 'ordered' },
          { label: 'Archived', value: 'archived' },
          /*
           * Set by the contact route alone, never typed (owner, 2026-11-10): an inquiry the spam
           * rules caught (`lib/inquirySpam.ts`) is kept here with no email sent, so a buyer caught by
           * mistake can still be found and answered. Plain text in D1, so no migration.
           */
          { label: 'Spam (not emailed)', value: 'spam' },
        ],
        admin: { description: 'The one field on this screen you are meant to change.' },
      },
      /*
       * ⚠️ THE NOTIFICATION'S OUTCOME IS RECORDED ON THE ROW, and this is the field that
       * makes "stored first" worth anything. Without it a failed email is invisible: the
       * inquiry is safely in the database and nobody knows to look. `notified: false` with a
       * reason beside it is what turns a silent loss into a visible one.
       */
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
          description:
            'Why the notification could not be sent, if it could not. The inquiry itself is unaffected — it is the message above.',
        },
      },
    ] as Field[]
  ).map((field) =>
    field.type === 'join' || ('name' in field && EDITABLE.has(field.name))
      ? field
      : recorded(field),
  ),
}
