import type { CollectionConfig } from 'payload'
import { isAdminPerson, isAdminPersonFieldLevel } from '../access/roles'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: {
    // Brute-force protection for the admin login: lock an account for 10
    // minutes after 5 consecutive failed attempts. Built into Payload — no
    // extra infrastructure. (A Cloudflare rate-limit rule on the login route
    // is documented as an optional extra layer in docs/CLOUDFLARE-SETUP.md.)
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
    // Allow API-key auth so the shrink robot (apps/shrink) can create the
    // guardrailed Media doc and update the raw-upload record after processing.
    // The robot user has the ADMIN role, not Editor: it also deletes the unused
    // models it leaves behind, and deleting media is admin-only (Media.ts). As an
    // Editor those deletes are refused and the unused files pile up (checked
    // 2026-10-26; owner kept Admin). Data no robot needs is closed to every key
    // instead (`isSignedInPerson`, `isAdminPerson` in access/roles.ts). Keys are
    // per-user and revocable. Humans still sign in with email/password.
    useAPIKey: true,
    /*
     * ⚠️ THE SIGN-IN COOKIE IS `Secure` IN PRODUCTION (audit CMS-08, 30 Nov 2026). With no
     * `cookies` key, Payload 3.94.0's defaults applied (`collections/config/defaults.js`:
     * `sameSite: 'Lax', secure: false`), and `auth/cookies.js` writes `Secure` only when it is
     * configured (or SameSite is None). HSTS already sends browsers to https on
     * cms.wear-run.help; this is the second lock, for a browser that has never seen that header,
     * so the session token is never sent over plain http.
     *
     * Keyed on NODE_ENV, the same switch `csrf` uses in payload.config.ts. `next start` in the
     * browser suite is a production build on plain http://localhost; it still signs in, because
     * `e2e/journal.spec.ts` sends the token from the login's JSON as a header, never the cookie.
     * `next dev` keeps a plain cookie so a developer's http admin works in every browser.
     * `Users.test.ts` reads the real Set-Cookie line Payload writes from this config.
     */
    cookies: {
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
  // Auth collections are the one place Payload v4 still defaults `versions` to
  // false, but stating it keeps every collection in this config consistent.
  versions: false,
  admin: {
    useAsTitle: 'email',
    group: 'System',
    // Editors can only ever read their own record; showing them a "Users" entry
    // that lists one person is noise. Keeps the editor sidebar to three items.
    hidden: ({ user }) => (user as { role?: string } | null | undefined)?.role !== 'admin',
  },
  access: {
    // Only Admin / Director manages users. Editors may read their own record
    // (needed for the admin UI session) but no one else's.
    //
    // ⚠️ AN ADMIN SIGNED IN AS A PERSON, NEVER AN API KEY (health check 2026-12-03). The shrink
    // robot's key belongs to an ADMIN user (comment under `auth` above), so with `isAdmin` that
    // key could create a human admin account, change the owner's email, password or role, delete
    // a user, or clear a lockout, then sign in as that person and read the inquiries and job
    // applications that `isSignedInPerson` keeps from keys. The robot never calls `/api/users`
    // (apps/shrink/src and scripts/ checked that day), and signing in by key does not go through
    // these rules: Payload's `auth/strategies/apiKey.js` finds the key's user with
    // `overrideAccess: true`.
    create: isAdminPerson,
    // Every account is readable by an admin signed in as a PERSON; the robot's admin key sees
    // only its own record, like an editor (owner, health check 2026-12-03: with `role ===
    // 'admin'` the key could list every account's name, email and role, and nothing reads that
    // list by key).
    read: ({ req }) => {
      if (!req.user) return false
      if (req.user.role === 'admin' && (req.user as { _strategy?: string })._strategy !== 'api-key')
        return true
      return { id: { equals: req.user.id } }
    },
    update: isAdminPerson,
    delete: isAdminPerson,
    /*
     * ⚠️ THE UNPATCHED PAYLOAD ADVISORY, CLOSED BY CONFIGURATION — audit FA-O-71.
     *
     * GHSA-jg8r-5jh2-v2xj, "default account-unlock access allows authenticated users to
     * reset other accounts' lockouts". Affects `payload <= 3.88.0`; this app ran 3.88.0
     * then (3.90.2 since) and **`first_patched_version` was NONE** — read off the GitHub
     * advisory API 2026-09-07. Keep this key whatever a later release patches.
     *
     * ⚠️ AND IT APPLIED HERE ONLY BECAUSE THIS KEY WAS ABSENT. Payload's own source:
     * `collections/config/defaults.js` assigns `unlock: defaultAccess`, and
     * `auth/defaultAccess.js` is `({ req: { user } }) => Boolean(user)` — ANY
     * authenticated principal. `access` above named create/read/update/delete and said
     * nothing about unlock, so the default stood.
     *
     * What that cost, concretely: `maxLoginAttempts: 5` above is this admin panel's only
     * brute-force protection, and an EDITOR — or the shrink robot, which authenticates
     * with `users API-Key` — could clear the lockout on an admin account it was
     * protecting. A lockout anyone signed in can undo is not a lockout.
     *
     * `isAdminPerson` and not `false`: an admin locking themselves out is the case this
     * operation exists for, and a second admin unlocking them is the intended recovery.
     * With `false` the only route back would be a D1 write against production. A PERSON,
     * not `isAdmin`, since the health check of 2026-12-03: the robot's key is an admin's,
     * so `isAdmin` still let that key clear a lockout.
     */
    unlock: isAdminPerson,
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'editor',
      options: [
        { label: 'Admin / Director', value: 'admin' },
        { label: 'Editor', value: 'editor' },
      ],
      access: {
        // Editors can never change roles (their own or anyone's), and neither can an API
        // key: the robot's key is an admin's, so `role === 'admin'` let it make anyone an
        // admin (health check 2026-12-03; roles.ts, isAdminPersonFieldLevel).
        create: isAdminPersonFieldLevel,
        update: isAdminPersonFieldLevel,
      },
      admin: {
        description:
          'Admin / Director: full control including users and configuration. Editor: manages products, colourways and media only.',
      },
    },
  ],
}
