import type { CollectionConfig } from 'payload'
import { isAdminPerson } from '../access/roles'
import {
  MAX_CLS,
  MAX_INP_MS,
  MAX_LCP_MS,
  MAX_MODEL_BYTES,
  MAX_MODEL_DURATION_MS,
} from '../endpoints/events'

/**
 * First-party viewer telemetry sink — analytics events, diagnostics and
 * client errors from the public viewer. Rows are written ONLY by the public
 * `/api/public/events` endpoint (Local API, overrideAccess), never through the
 * admin/REST API — hence create and update are closed. Admins read and prune.
 *
 * Deliberately stores NO IP address and NO personal data — only a coarse,
 * length-capped user-agent string and the named event plus product/variant
 * context. This is the single consumer of the viewer's analytics seam.
 */
export const Events: CollectionConfig = {
  slug: 'events',
  // See Products.ts — pinned against Payload v4 flipping the default to ON.
  // Especially unwanted here: this is the highest-volume table in the database.
  versions: false,
  admin: {
    group: 'System',
    // Admin-only to read anyway; hiding it keeps the editor's sidebar to three.
    hidden: ({ user }) => (user as { role?: string } | null | undefined)?.role !== 'admin',
    useAsTitle: 'event',
    defaultColumns: ['type', 'event', 'product', 'variant', 'createdAt'],
    description:
      'Anonymous viewer analytics, diagnostics and client errors. No IP or personal data is stored. Written only by the public events endpoint; prune periodically.',
  },
  access: {
    // A person, never an API key: the robot's key is an admin's too (roles.ts, isAdminPerson).
    read: isAdminPerson,
    create: () => false, // endpoint-only via the Local API (overrideAccess)
    update: () => false,
    // A person, never an API key (health check 2026-12-03): the robot's key is an admin's,
    // and nothing deletes these by key (robotKeyDeletes.test.ts lists who does, and how).
    delete: isAdminPerson,
  },
  fields: [
    {
      name: 'type',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'Analytics', value: 'analytics' },
        { label: 'Diagnostic', value: 'diagnostic' },
        { label: 'Error', value: 'error' },
      ],
    },
    { name: 'event', type: 'text', required: true, index: true },
    { name: 'product', type: 'text' },
    { name: 'variant', type: 'text' },
    { name: 'placement', type: 'text' },
    {
      name: 'message',
      type: 'text',
      admin: { description: 'Client error message (errors only).' },
    },
    {
      name: 'ua',
      type: 'text',
      admin: { description: 'Coarse, truncated user-agent. No IP is stored.' },
    },
    /*
     * A page-speed report's numbers (audit PF-05b, 2026-09-17; `inpMs` joined with VA-14,
     * 2026-10-02). Set ONLY on `analytics` / `web_vitals` rows, and bounded, by
     * endpoints/events.ts; every other row leaves them empty. The bounds are IMPORTED from
     * there (M4, 2026-09-23), not repeated as literals, so an out-of-range number is refused
     * even if a future write skips the endpoint, and the two can never quietly drift apart —
     * a field tighter than the endpoint would fail payload.create and drop the whole row
     * silently.
     */
    {
      name: 'lcpMs',
      type: 'number',
      min: 0,
      max: MAX_LCP_MS,
      admin: {
        description:
          'Page speed (web vitals only): milliseconds until the largest element painted.',
      },
    },
    {
      name: 'cls',
      type: 'number',
      min: 0,
      max: MAX_CLS,
      admin: {
        description: 'Page steadiness (web vitals only): the layout-shift score for the visit.',
      },
    },
    {
      name: 'inpMs',
      type: 'number',
      min: 0,
      max: MAX_INP_MS,
      admin: {
        // The owner's choice of words, 2026-10-02 (VA-14): taps, clicks and key presses, so a
        // reading from a computer visit is described too.
        description:
          'Page response (web vitals only): milliseconds the slowest tap, click or key press of the visit took to show on screen.',
      },
    },
    {
      name: 'durationMs',
      type: 'number',
      min: 0,
      max: MAX_MODEL_DURATION_MS,
      admin: {
        description:
          '3D model load time (model_loaded only): milliseconds from download start until the garment finished loading.',
      },
    },
    {
      name: 'bytes',
      type: 'number',
      min: 0,
      max: MAX_MODEL_BYTES,
      admin: {
        description:
          '3D model size (model_loaded only): total bytes downloaded when the response reported content-length.',
      },
    },
  ],
}
