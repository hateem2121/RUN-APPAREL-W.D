import type { CollectionConfig, Field, PayloadRequest } from 'payload'
import { isAdminPerson, isSignedInPerson } from '../access/roles'
import { addCalendarYears, KEEP_YEARS } from '../../templateDownloadRetention.mjs'
import { TEMPLATE_IDS, type TemplateId } from '../lib/templateCatalog'
import type { Decision } from '../lib/templateRequest'

/** Each template's name in the admin's list and filters. */
const TEMPLATE_LABELS: Record<TemplateId, string> = {
  'tech-pack': 'Tech pack template',
  'size-chart': 'Size chart and grading template',
  'costing-sheet': 'Costing sheet',
  'factory-checklist': 'Factory checklist',
}

/**
 * ⚠️ A RECORD, NOT A FORM: NO SAVE MAY CHANGE IT (security review of afba25d2, 6 Nov 2026).
 * `admin.readOnly` only hides the control on the admin screen; a signed-in person's REST PATCH could
 * still rewrite what someone typed, or turn an unticked updates box into a recorded yes. Field-level
 * `update: () => false` makes Payload drop such a change on every path. The download route still
 * writes the outcome (`notified`), because its local API calls run with `overrideAccess: true`.
 */
const recorded = <F extends Field>(field: F): F => ({ ...field, access: { update: () => false } })

/**
 * The two fields a person on the team may change. Everything else is a record (`recorded`).
 * `updatesStoppedAt` is NOT behind the lock on purpose: `updates` and `updatesAt` stay the untouched
 * record of the yes, and the stop is a second, separate fact beside it.
 */
const EDITABLE = new Set(['deleteAfter', 'updatesStoppedAt'])

/**
 * "Approve and send" and "Decline" (owner, 11 Dec 2026: a template is a request he decides;
 * `lib/templateRequest.ts`). POST /api/template-downloads/:id/approve or /decline, called by the
 * buttons on the request's screen (`fields/TemplateRequestDecision.tsx`).
 *
 * ⚠️ A CUSTOM ENDPOINT IS OPEN UNLESS IT CHECKS (Payload's REST API docs: "Custom endpoints are not
 * authenticated by default", read 11 Dec 2026). Each checks `isAdminPerson`: an admin signed in as a
 * person, never the shrink robot's key, which is also an admin's (`access/roles.ts`). A press from
 * the admin carries the session cookie, and Payload's `csrf` list holds the admin's own origin.
 */
/*
 * ⚠️ LOADED WHEN PRESSED, NOT AT START: `templateRequest.ts` sends mail through `formSubmission.ts`,
 * which imports the Payload config, which imports this collection; a static import made that a
 * circle (the collection's tests could not load it, 11 Dec 2026).
 */
const decide = (action: 'approveRequest' | 'declineRequest') => async (req: PayloadRequest) => {
  if (!isAdminPerson({ req } as Parameters<typeof isAdminPerson>[0]) || !req.user) {
    return Response.json(
      { ok: false, error: 'Only an admin, signed in, can decide.' },
      { status: 403 },
    )
  }
  const id = req.routeParams?.id
  if (typeof id !== 'string' && typeof id !== 'number') {
    return Response.json({ ok: false, error: 'No request named.' }, { status: 400 })
  }
  const choose = (await import('../lib/templateRequest'))[action]
  const result: Decision = await choose(req.payload, id, req.user)
  return Response.json(result, { status: result.ok ? 200 : result.status })
}

type DeleteAfterArgs = {
  data: Record<string, unknown>
  operation: string
  /** For tests only; Payload never passes it. */
  now?: Date
}

/**
 * ⚠️ SET AT RECEIPT, AND MOVED BY A PERSON, NOT BY A SAVE. The 2 years count from the LAST CONTACT
 * (owner, 6 Nov 2026), so unlike a job application's date this one may be moved on: when the team
 * writes to the person again, they set it 2 years on. A save that does not touch it keeps it.
 */
export const setDeleteAfter = ({ data, operation, now }: DeleteAfterArgs) => {
  if (operation === 'create') {
    const at = now ?? new Date()
    // Exact calendar years (owner, 7 Nov 2026): the same date 2 years on, and 29 Feb gives 1 Mar. The
    // SAME function the daily clean-up uses for its fallback, so the two cannot drift apart.
    data.deleteAfter = addCalendarYears(at, KEEP_YEARS).toISOString()
  }
  return data
}

/**
 * Who downloaded the free tech-pack template (C1, owner approved 6 Nov 2026: "each email is saved in
 * the CMS and also emailed to the owner"), and since 10 Dec 2026 the three templates beside it
 * (`templateCatalog.ts`); `template` says which.
 *
 * The posture is `Inquiries.ts`' word for word, for the same reasons: **stored first, emailed
 * second**, so a mail outage costs a notification and never the record; `create` closed to everyone
 * (the download route writes with the local API after its checks); `read` signed-in PEOPLE only, not
 * the robot's API key — these rows hold a named person, their employer and their email. Nothing here
 * is ever rendered on a public page.
 *
 * ⚠️ THE UPDATES BOX IS A RECORD OF CONSENT, NOT A SETTING (owner, 6 Nov 2026: "record each yes").
 * `updates` and `updatesAt` are what the person ticked and when, so both are read-only. The privacy
 * page promises: no email, message or call unless they ticked it or wrote first; an unsubscribe link
 * in every update; and, once they stop, only their email kept so no update reaches them again.
 */
export const TemplateDownloads: CollectionConfig = {
  slug: 'template-downloads',
  labels: { singular: 'Template download', plural: 'Template downloads' },
  access: {
    read: isSignedInPerson,
    create: () => false,
    update: isSignedInPerson,
    // A person, never an API key (security finding, 12 Dec 2026): the robot's key is an admin's,
    // and nothing deletes these by key (robotKeyDeletes.test.ts lists who does, and how).
    delete: isAdminPerson,
  },
  admin: {
    group: 'Content',
    useAsTitle: 'name',
    defaultColumns: [
      'name',
      'company',
      'template',
      'requestStatus',
      'country',
      'createdAt',
      'deleteAfter',
    ],
    description:
      'Requests for each free template (the tech pack template, the size chart and grading template, the costing sheet and the factory checklist). Nothing is sent until you open a request and press "Approve and send"; "Decline" sends nothing. Each request is saved here BEFORE the notification email is attempted. Rows from before 11 Dec 2026 were downloaded at once and have no status. Keep the details for 2 years from your last contact with the person: the "Delete after" date shows when, and you move it on when you write to each other again. Never email, message or call someone who did not tick "Send me occasional updates" unless they write to us first.',
    disableCopyToLocale: true,
  },
  hooks: {
    beforeChange: [setDeleteAfter],
  },
  endpoints: [
    { path: '/:id/approve', method: 'post', handler: decide('approveRequest') },
    { path: '/:id/decline', method: 'post', handler: decide('declineRequest') },
  ],
  // Every field is a record (`recorded`, above) except the date to delete by and the date updates
  // stopped, which a person sets.
  fields: (
    [
      {
        // The two buttons and what was decided (`fields/TemplateRequestDecision.tsx`).
        name: 'decision',
        type: 'ui',
        admin: { components: { Field: '/fields/TemplateRequestDecision#TemplateRequestDecision' } },
      },
      {
        name: 'requestStatus',
        type: 'select',
        label: 'Request',
        // ⚠️ NO DEFAULT: a row from before requests was downloaded at once (the 20261211 migration).
        options: [
          { label: 'Waiting for your decision', value: 'requested' },
          // A claim while the email goes (`templateRequest.ts`): no second press can act on it.
          { label: 'Being sent', value: 'sending' },
          // No answer from the email service in time: it may have gone (`templateRequest.ts`).
          { label: 'May have been sent: check Resend', value: 'unsure' },
          { label: 'Sent', value: 'sent' },
          { label: 'Declined', value: 'declined' },
        ],
        admin: {
          readOnly: true,
          description:
            'Set only by the "Approve and send" and "Decline" buttons. Empty: downloaded at once, before requests (11 Dec 2026).',
        },
      },
      {
        name: 'decidedAt',
        type: 'date',
        label: 'Decided on',
        admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
      },
      { name: 'decidedBy', type: 'text', label: 'Decided by', admin: { readOnly: true } },
      {
        name: 'language',
        type: 'select',
        options: [
          { label: 'English', value: 'en' },
          { label: 'Russian', value: 'ru' },
        ],
        admin: {
          readOnly: true,
          description: 'The page they asked on; the template’s email goes out in this language.',
        },
      },
      {
        name: 'sendError',
        type: 'text',
        label: 'Why it was not sent',
        admin: {
          readOnly: true,
          description:
            'If "Approve and send" could not send the email, the reason and its time. A clear refusal puts the request back to waiting; if the email may have gone, it shows "May have been sent: check Resend".',
        },
      },
      {
        name: 'template',
        type: 'select',
        required: true,
        defaultValue: 'tech-pack',
        // ⚠️ NO MIGRATION FOR A NEW OPTION (10 Dec 2026). Payload's D1 adapter keeps a select in a
        // plain `text` column: drizzle's `text(name, { enum })` gives the SQL type `text` and no CHECK
        // (`@payloadcms/drizzle` sqlite `buildDrizzleTable`; the 20261106 migration's column, read out
        // of `generate:db-schema`, is `text DEFAULT 'tech-pack' NOT NULL`). The options are checked
        // here, in Payload's own validation, so a value outside them is refused before any write.
        // `templateDownloads.test.ts` stores each option in the migrated table to prove it.
        options: TEMPLATE_IDS.map((value) => ({ label: TEMPLATE_LABELS[value], value })),
        admin: { readOnly: true, description: 'Which template they asked for.' },
      },
      { name: 'name', type: 'text', required: true, admin: { readOnly: true } },
      {
        name: 'email',
        type: 'email',
        required: true,
        admin: { readOnly: true, description: 'Their company email, as typed.' },
      },
      { name: 'company', type: 'text', required: true, admin: { readOnly: true } },
      { name: 'country', type: 'text', required: true, admin: { readOnly: true } },
      { name: 'jobTitle', type: 'text', admin: { readOnly: true } },
      {
        name: 'whatsapp',
        type: 'text',
        admin: { readOnly: true, description: 'Stored as typed, with the country code first.' },
      },
      {
        name: 'updates',
        type: 'checkbox',
        defaultValue: false,
        label: 'Asked for occasional updates',
        admin: {
          readOnly: true,
          description:
            'Whether they ticked "Send me occasional updates". Unticked means we send them nothing unless they write to us first.',
        },
      },
      {
        name: 'updatesAt',
        type: 'date',
        admin: {
          readOnly: true,
          date: { pickerAppearance: 'dayAndTime' },
          description: 'When they ticked it: the record of their yes.',
        },
      },
      {
        name: 'deleteAfter',
        type: 'date',
        admin: {
          description:
            '2 years after our last contact with them. Move it on when you write to each other again. Someone who asked for updates keeps their email and their yes until they stop the updates; after that, keep only their email so no update reaches them again.',
        },
      },
      {
        name: 'updatesStoppedAt',
        type: 'date',
        label: 'Updates stopped on',
        admin: {
          date: { pickerAppearance: 'dayOnly' },
          description:
            "When someone asks to stop the updates, set today's date here. The daily clean-up then keeps only their email address, so that no update reaches them again, and never deletes it.",
        },
      },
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
            'Why the notification to the team could not be sent, if it could not. The request is saved either way.',
        },
      },
    ] as Field[]
  ).map((field) =>
    field.type === 'ui' || ('name' in field && EDITABLE.has(field.name)) ? field : recorded(field),
  ),
}
