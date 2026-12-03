import type { Access, FieldAccess } from 'payload'
import { generatePayloadCookie } from 'payload/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Users } from './Users'

/**
 * The Users collection's access rules — audit FA-O-71.
 *
 * ⚠️ THE POINT OF THIS FILE IS THE OPERATION THAT IS EASY TO FORGET. `create`, `read`,
 * `update` and `delete` are the four anyone thinks to write, and Payload has a fifth on
 * an auth collection: `unlock`. It was absent, so Payload's default applied —
 * `collections/config/defaults.js` assigns `unlock: defaultAccess`, and
 * `auth/defaultAccess.js` is `({ req: { user } }) => Boolean(user)`, i.e. ANY
 * authenticated principal. That is GHSA-jg8r-5jh2-v2xj, unpatched at `payload <= 3.88.0`
 * with `first_patched_version: NONE` — there is no upgrade, only this configuration.
 *
 * ⚠️ AND THE PRINCIPAL THAT MAKES IT CONCRETE HERE IS NOT A PERSON. The shrink robot
 * authenticates as a user with `users API-Key` (see `auth.useAPIKey` above it). So the
 * capability to clear an admin's brute-force lockout sat behind a key that lives in a
 * Cloudflare secret on a different Worker, held for the entirely unrelated purpose of
 * writing a Media document.
 *
 * These call the access functions directly rather than through Payload. That is the
 * whole surface: an `Access` function is a pure predicate over `req.user`, so exercising
 * it is exercising the rule. What it cannot check is that the KEY IS SPELLED RIGHT and
 * reaches Payload at all — `access.unlokc` would leave the default in place and every
 * assertion below would still pass — so the last test asserts the operation is present
 * on the config by name.
 */

type Principal = { role?: string; id?: string; _strategy?: string } | null

/** The shape Payload passes an `Access` function; only `req.user` is consulted. */
const asUser = (user: Principal) => ({ req: { user } }) as unknown as Parameters<Access>[0]

/** People sign in through the admin: Payload's JWT strategy marks them `local-jwt`. */
const ADMIN: Principal = { role: 'admin', id: '1', _strategy: 'local-jwt' }
const EDITOR: Principal = { role: 'editor', id: '2', _strategy: 'local-jwt' }
/**
 * The shrink robot AS IT REALLY IS: an ADMIN user that signs in with `users API-Key`
 * (D1 `users`, read 2026-10-26; it needs admin to delete media). Payload's
 * `auth/strategies/apiKey.js` marks it `_strategy: 'api-key'`. Until the health check of
 * 2026-12-03 this fixture was an EDITOR, so the tests refused it for its role and never
 * noticed that `isAdmin` let the real, admin key create users, change the owner's
 * password or role, delete users and clear lockouts.
 */
const ROBOT: Principal = { role: 'admin', id: '3', _strategy: 'api-key' }
const ANONYMOUS: Principal = null

const run = (rule: Access | FieldAccess | undefined, user: Principal) => {
  if (!rule) return undefined
  return (rule as Access)(asUser(user))
}

describe('unlock — the unpatched advisory (FA-O-71)', () => {
  it('is declared at all, so Payload’s permissive default cannot apply', () => {
    expect(
      Users.access?.unlock,
      'Users.access has no `unlock`. Payload then uses defaultAccess — Boolean(user) — ' +
        'and any authenticated principal, including the shrink robot’s API key, can clear ' +
        'the lockout that maxLoginAttempts exists to impose. GHSA-jg8r-5jh2-v2xj has no ' +
        'patched version; this key is the whole mitigation.',
    ).toBeTypeOf('function')
  })

  it.each([
    ['an editor', EDITOR],
    ['the shrink robot', ROBOT],
    ['an anonymous request', ANONYMOUS],
  ])('refuses %s', (_name, user) => {
    expect(run(Users.access?.unlock, user)).toBe(false)
  })

  /*
   * The positive control. Every refusal above would also pass against `unlock: () => false`
   * — which would be a different bug: an admin locked out by the five-attempt rule would
   * have no route back except a D1 write against production. A second admin unlocking the
   * first is the recovery this operation exists for.
   */
  it('allows an admin, so a real lockout is still recoverable', () => {
    expect(run(Users.access?.unlock, ADMIN)).toBe(true)
  })
})

describe('the other four, so the fifth is not the only one anybody looks at', () => {
  it.each([
    ['create', 'create'],
    ['update', 'update'],
    ['delete', 'delete'],
  ])('%s is for an admin signed in as a person only', (_name, key) => {
    const rule = Users.access?.[key as 'create' | 'update' | 'delete']
    expect(run(rule, ADMIN)).toBe(true)
    expect(run(rule, EDITOR)).toBe(false)
    expect(run(rule, ANONYMOUS)).toBe(false)
  })

  /*
   * `read` is the one that is not a boolean: an editor gets a QUERY constraint limiting
   * them to their own row, which the admin UI needs for the session. Asserting
   * `toBe(false)` here would be wrong, and asserting only `toBeTruthy()` would accept a
   * rule that returned every user.
   */
  it('read gives an editor their own record and nobody else’s', () => {
    expect(run(Users.access?.read, ADMIN)).toBe(true)
    expect(run(Users.access?.read, ANONYMOUS)).toBe(false)
    expect(run(Users.access?.read, EDITOR)).toEqual({ id: { equals: '2' } })
  })

  // Owner, health check 2026-12-03: the robot's ADMIN key listed every account's name, email
  // and role. It now gets its own row, as an editor does.
  it('read gives the robot key its own record, never the list of accounts', () => {
    expect(run(Users.access?.read, ROBOT)).toEqual({ id: { equals: '3' } })
  })
})

/**
 * Health check 2026-12-03: the robot's key is an ADMIN's, so every Users rule written as
 * `isAdmin` (or `role === 'admin'` on the role field) let that key create a human admin,
 * change the owner's email, password or role, delete a user or clear a lockout, then sign in
 * as that person and read what `isSignedInPerson` keeps from keys. Each operation must refuse
 * the robot as it really is while still admitting an admin person; on the old rules every
 * robot assertion here fails.
 */
describe('the robot key manages no accounts (health check 2026-12-03)', () => {
  it.each(['create', 'update', 'delete', 'unlock'] as const)(
    '%s refuses the admin robot key',
    (key) => {
      expect(run(Users.access?.[key], ROBOT)).toBe(false)
      expect(run(Users.access?.[key], ADMIN)).toBe(true)
    },
  )

  const roleField = Users.fields.find((field) => 'name' in field && field.name === 'role') as
    | { access?: { create?: FieldAccess; update?: FieldAccess } }
    | undefined

  it.each(['create', 'update'] as const)(
    'the role field’s %s refuses the admin robot key',
    (key) => {
      const rule = roleField?.access?.[key]
      expect(rule, `role field has no ${key} rule: Payload would then allow anyone`).toBeTypeOf(
        'function',
      )
      expect(run(rule, ROBOT)).toBe(false)
      expect(run(rule, ADMIN)).toBe(true)
      expect(run(rule, EDITOR)).toBe(false)
      expect(run(rule, ANONYMOUS)).toBe(false)
    },
  )
})

describe('the lockout the unlock rule is protecting', () => {
  /*
   * Without these the unlock rule guards nothing: `maxLoginAttempts` is what creates a
   * lockout in the first place, and it has no default in Payload — omit it and the
   * account never locks, so there is nothing for anyone to clear.
   */
  it('still locks an account after five attempts, for ten minutes', () => {
    expect(Users.auth).toBeTypeOf('object')
    const auth = Users.auth as { maxLoginAttempts?: number; lockTime?: number }
    expect(auth.maxLoginAttempts).toBe(5)
    expect(auth.lockTime).toBe(10 * 60 * 1000)
  })

  it('still issues API keys, which is why the advisory had a non-human principal', () => {
    expect((Users.auth as { useAPIKey?: boolean }).useAPIKey).toBe(true)
  })
})

/**
 * Audit CMS-08 (30 Nov 2026): the admin's sign-in cookie was never `Secure`, because Payload
 * 3.94.0 defaults `auth.cookies.secure` to false. These read the actual `Set-Cookie` line
 * Payload writes (`generatePayloadCookie`, the function its login route calls) from the config
 * as each environment loads it, so a key spelled wrong or moved out of `auth` fails here.
 */
describe('the sign-in cookie (CMS-08)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  async function cookieLineUnder(nodeEnv: string): Promise<string> {
    vi.stubEnv('NODE_ENV', nodeEnv)
    vi.resetModules()
    const { Users: fresh } = await import('./Users')
    const auth = fresh.auth
    if (typeof auth !== 'object') throw new Error('Users.auth must be an object')
    return generatePayloadCookie({
      // Payload merges its defaults in first (`addDefaultsToAuthConfig`, collections/config/
      // defaults.js: cookies `{ sameSite: 'Lax', secure: false, ...auth.cookies }`, token 7200 s).
      collectionAuthConfig: {
        tokenExpiration: 7200,
        ...auth,
        cookies: { sameSite: 'Lax', secure: false, ...auth.cookies },
      } as never,
      cookiePrefix: 'payload',
      token: 'test-token',
    }) as string
  }

  it('is Secure, HttpOnly and SameSite=Lax in production', async () => {
    const line = await cookieLineUnder('production')
    expect(line).toMatch(/^payload-token=test-token;/)
    expect(line).toContain('; Secure')
    expect(line).toContain('; HttpOnly')
    expect(line).toContain('; SameSite=Lax')
  })

  it('stays plain under `next dev`, so an http admin on a laptop still signs in — control', async () => {
    const line = await cookieLineUnder('development')
    expect(line).not.toContain('Secure')
    expect(line).toContain('; SameSite=Lax')
  })
})
