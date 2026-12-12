#!/usr/bin/env node
/**
 * Store the footer facts the owner supplied on 2026-09-16 in the CMS.
 *
 * Three of the site footer's four blocks — Capacity, Standards and Elsewhere — render
 * nothing at all while their fields are blank, which is the code being right rather than
 * broken (`SiteFooter.tsx`: a blank claim renders no block and never an example). They have
 * been blank since the footer was built on 2026-09-05. This fills them.
 *
 * ⚠️ CLAUDE NEVER SEES THE KEY, BY THE OWNER'S CHOICE (2026-09-15, "You run 2 short
 * commands"). The owner creates a key in the CMS, exports it in their own terminal, runs
 * this, and switches the key off afterwards.
 *
 * ⚠️ EVERY WRITE IS READ BACK (`?depth=0`). A 200 from Payload means the request was
 * accepted, not that the field was stored — apps/cms/CLAUDE.md, "A PATCH naming a projected
 * field returns 200 and stores nothing". That trap cost eleven silent no-ops on 2026-09-04.
 *
 * ⚠️ `certifications` AND `socialLinks` ARE ARRAYS, AND A WRITE REPLACES THE WHOLE ARRAY.
 * Both are empty today, so nothing is lost; --apply still prints what is there first, so a
 * surprise is visible before it is overwritten rather than after.
 *
 * ⚠️ THE DRY RUN CANNOT SHOW CURRENT VALUES. Unlike products, a global is not public, so
 * reading it needs the key. The dry run therefore validates locally and prints exactly what
 * would be sent; --apply reads before, writes, and reads back.
 *
 * Usage:
 *   node scripts/apply-footer-facts.mjs   # read-only check against CMS field rules, no key needed
 *
 * ⚠️ SITE SETTINGS IS ADMIN-UI-ONLY TO CHANGE (security finding, 12 Dec 2026).
 * `SiteSettings.access.update` is `isAdminPerson`, which refuses every API key (including an
 * admin's own key, because Payload marks all API-key requests `_strategy: 'api-key'`). Apply
 * changes to footer facts by signing in as an admin in the CMS admin UI (`/admin/globals/site-settings`).
 *
 * ⚠️ DO NOT PUT THE KEY ON THE COMMAND LINE. This block used to read
 * `CMS_API_KEY=… node …`, and on 2026-09-16 that shape failed twice: a command block is
 * something you run, not something you edit first, so the placeholder went through as the
 * key both times. It also writes the key into the shell history in plain text, where it
 * outlives the minute it was needed for. `CMS_API_KEY` still works when it is already
 * exported, for CI; it is no longer what anyone is handed.
 */

import { realpathSync } from 'node:fs'
import {
  createCmsClient,
  defaultCmsBase,
  exitIfBaseUnsafe,
  explainPayloadError as explain,
  resolveCmsKey,
} from './cms-client.mjs'

const APPLY = process.argv.includes('--apply')
/** The CMS global these facts live in (`globals/SiteSettings.ts`). */
const GLOBAL_SLUG = 'site-settings'

/**
 * The owner's words, 2026-09-16, mapped onto the field names in `globals/SiteSettings.ts`.
 *
 * ⚠️ `hoursFirstDay` / `hoursLastDay` are the STORED select codes, not the numbers the
 * footer renders. `projectHours()` maps 'mon' through DAY_INDEX to 0-6 for `formatHours`,
 * so a test fixture showing `firstDay: 1` is the projected shape; writing a number here
 * would be refused by the select.
 *
 * ⚠️ `certifications` DELIBERATELY DOES NOT LIST BARE STANDARD NAMES. RUN APPAREL holds no
 * certification in its own name — `lib/companyFacts.ts` CERTIFICATION says so and is live —
 * so each entry carries whose standard it is. The block is headed "Standards" for the same
 * reason. The owner ruled this on 2026-09-16 after asking three times for the bare names.
 */
export const FOOTER_FACTS = {
  capacity: {
    moq: '50 pieces per style',
    leadTime: 'usually 2–4 weeks from order confirmation',
    hoursFirstDay: 'mon',
    hoursLastDay: 'sat',
    hoursOpen: '08:00',
    hoursClose: '17:00',
  },
  worksCoordinates: '32.41° N · 74.46° E',
  certifications: [
    // "Sister company", never "Parent" (owner, 2026-11-04): DURUS INDUSTRIES is not RUN's
    // holding company. 47 characters, one under the field's 48, which is why it names the
    // relationship and not the company; the site's pages name DURUS INDUSTRIES.
    { name: 'Sister company: SEDEX-registered, SMETA-audited' },
    // Owner, 2026-09-29, corrected the same evening: ISO 9001 is the SUPPLIERS', so it joins
    // their row. Two supplier rows, because one would run over the field's 48 characters. SECP
    // is a regulator: "Both companies", 40 characters (owner, 2026-11-04; "Group" until then,
    // which reads as a corporate group the two companies are not). No GOTS since 2026-11-04 (owner): GOTS's sign
    // rules v4.0 s.3.3.1 bar an uncertified maker from "any claims referring to GOTS".
    { name: 'Suppliers: ISO 9001, OEKO-TEX, GRS' },
    { name: 'Suppliers: amfori BSCI audits' },
    { name: 'Both companies: registered with the SECP' },
  ],
  // Kept equal to the CMS list, because --apply REPLACES the whole array: with only the first
  // two rows here, a re-run on 2026-10-11 would have deleted Google Maps and Crunchbase from
  // the footer and from the Organization `sameAs`. Read back from the CMS that day. Facebook
  // was removed the same day by owner decision (the page's login was lost), and stayed out
  // until the new Page below.
  // Instagram: Meta permanently disabled `run_apparel_` on 2026-11-25 (no appeal), so the
  // footer linked a dead profile. The owner made `runapparel.official` and chose to swap it in
  // (2026-12-08). The other three rows were read off the live footer that day, unchanged.
  // Facebook is back the same day: a new Page, facebook.com/runapparelofficial, owned by RUN's
  // Meta business portfolio rather than by one person's login (the way the old Page was lost).
  // The owner chose footer + `sameAs` (2026-12-08). Not facebook.com/run.apparel.pvt.ltd (the
  // lost Page) and not facebook.com/runapparel (a different company). Third, after Instagram:
  // the CMS row goes in the same place, because llms.txt promises the footer's order and the
  // two-column Elsewhere (packages/ui/src/footer.css) was measured with Crunchbase in column one.
  socialLinks: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/company/run-apparel-pvt-ltd' },
    { label: 'Instagram', url: 'https://www.instagram.com/runapparel.official' },
    { label: 'Facebook', url: 'https://www.facebook.com/runapparelofficial' },
    { label: 'Google Maps', url: 'https://www.google.com/maps?cid=4820576127932193003' },
    {
      label: 'Crunchbase',
      url: 'https://www.crunchbase.com/organization/run-apparel-private-limited',
    },
  ],
}

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
const HTTPS = /^https:\/\/\S+$/

/**
 * Re-state the CMS's own field rules so a bad value fails HERE, on a dry run, instead of on
 * the owner's machine as a Payload validation error they did not write and cannot read.
 * Kept in step with `globals/SiteSettings.ts` by `apps/cms/src/footerFacts.test.ts`.
 *
 * @param {typeof FOOTER_FACTS} [facts]
 * @returns {string[]} one line per violation; empty means every value is storable
 */
export function problems(facts = FOOTER_FACTS) {
  const found = []
  const cap = facts.capacity
  const long = (label, value, max) => {
    if ([...String(value)].length > max) found.push(`${label} is over ${max} characters`)
  }
  long('capacity.moq', cap.moq, 48)
  long('capacity.leadTime', cap.leadTime, 48)
  long('worksCoordinates', facts.worksCoordinates, 40)
  if (!DAYS.includes(cap.hoursFirstDay))
    found.push(`hoursFirstDay "${cap.hoursFirstDay}" is not a day code`)
  if (!DAYS.includes(cap.hoursLastDay))
    found.push(`hoursLastDay "${cap.hoursLastDay}" is not a day code`)
  if (!CLOCK.test(cap.hoursOpen)) found.push(`hoursOpen "${cap.hoursOpen}" is not 24-hour HH:MM`)
  if (!CLOCK.test(cap.hoursClose)) found.push(`hoursClose "${cap.hoursClose}" is not 24-hour HH:MM`)
  for (const row of facts.certifications) {
    if (!row.name) found.push('a certification row has no name')
    long(`certification "${row.name}"`, row.name, 48)
    // The heading above these is "Standards", not "Certified", and the company holds none
    // in its own name. An unqualified standard name under that block is the false claim
    // the whole shape exists to prevent.
    if (/^Parent:/.test(String(row.name))) {
      // DURUS INDUSTRIES is RUN's sister company, not its parent (owner, 2026-11-04).
      found.push(`certification "${row.name}" says "Parent": DURUS INDUSTRIES is a sister company`)
    } else if (/^Group:/.test(String(row.name))) {
      // Two separate companies of one family are not a corporate group (owner, 2026-11-04).
      found.push(`certification "${row.name}" says "Group": say "Both companies"`)
    } else if (!/^(Sister company|Suppliers|Both companies|Facility):/.test(String(row.name))) {
      found.push(`certification "${row.name}" does not say whose standard it is`)
    }
    // GOTS's sign rules v4.0 s.3.3.1: no claim referring to GOTS by an uncertified maker.
    if (/\bGOTS\b/i.test(String(row.name))) {
      found.push(`certification "${row.name}" names GOTS, which RUN APPAREL may not claim`)
    }
  }
  for (const row of facts.socialLinks) {
    if (!row.label) found.push('a social link has no label')
    long(`social label "${row.label}"`, row.label, 24)
    if (!HTTPS.test(String(row.url))) found.push(`social url "${row.url}" must start with https://`)
  }
  return found
}

const show = (label, value) => console.log(`  ${label.padEnd(24)} ${JSON.stringify(value)}`)

async function main() {
  // Resolved here, not at import: apps/cms/src/footerFacts.test.ts and
  // scripts/footer-facts-probe.mjs import this file and must not print a "renamed" note.
  const base = defaultCmsBase()
  exitIfBaseUnsafe(base)
  const bad = problems()
  if (bad.length > 0) {
    console.error('These values would be refused by the CMS:')
    for (const line of bad) console.error(`  - ${line}`)
    process.exit(2)
  }
  console.log('Values check out against the CMS field rules. This is what goes in:\n')
  show('capacity.moq', FOOTER_FACTS.capacity.moq)
  show('capacity.leadTime', FOOTER_FACTS.capacity.leadTime)
  show(
    'hours',
    `${FOOTER_FACTS.capacity.hoursFirstDay}–${FOOTER_FACTS.capacity.hoursLastDay} ${FOOTER_FACTS.capacity.hoursOpen}–${FOOTER_FACTS.capacity.hoursClose}`,
  )
  show('worksCoordinates', FOOTER_FACTS.worksCoordinates)
  show(
    'certifications',
    FOOTER_FACTS.certifications.map((r) => r.name),
  )
  show(
    'socialLinks',
    FOOTER_FACTS.socialLinks.map((r) => `${r.label} ${r.url}`),
  )

  if (!APPLY) {
    console.log(
      '\nRead-only check passed. Site Settings can be changed only by a signed-in admin in the CMS admin UI.',
    )
    console.log('Apply footer facts there (/admin/globals/site-settings).')
    return
  }

  /*
   * ⚠️ THE KEY IS ASKED FOR, NOT PUT ON THE COMMAND LINE, AND THAT IS A FIX FOR TWO FAULTS.
   *
   * The written instruction used to be `CMS_API_KEY=… node scripts/apply-footer-facts.mjs`.
   * On 2026-09-16 the owner ran it twice with the placeholder still in place — first
   * `paste-your-key-here`, then `your-real-key` — because a command block is something you
   * run, not something you edit first. That is an instruction-design fault, not a user
   * error, and no amount of pattern-matching the placeholder fixes the shape of it.
   *
   * The second fault is worse and was never mentioned: `CMS_API_KEY=<secret> node …` writes
   * the key into the shell history in plain text, where it outlives the minute it was
   * needed for. Asking for it leaves the command free of secrets.
   *
   * The environment variable still wins when it is set, so CI and any existing habit keep
   * working; it simply stops being what the owner is handed.
   */
  let key = resolveCmsKey()

  if (!key) {
    /*
     * Hidden entry. `readline/promises` is the repo's existing prompt (see
     * `find-orphan-media.mjs`), but it ECHOES — correct for a `[y/N]`, wrong for a secret —
     * and muting it means reaching for `_writeToOutput`, which is private. Raw mode is
     * documented, so the characters are assembled here instead. Iterated per character
     * because a paste arrives as one chunk that may carry its own newline.
     */
    const readHidden = (promptText) =>
      new Promise((resolve, reject) => {
        const input = process.stdin
        process.stdout.write(promptText)
        input.setRawMode(true)
        input.resume()
        input.setEncoding('utf8')
        let typed = ''
        const finish = (done) => {
          input.setRawMode(false)
          input.pause()
          input.off('data', onData)
          process.stdout.write('\n')
          done()
        }
        const onData = (chunk) => {
          for (const ch of chunk) {
            if (ch === '\r' || ch === '\n' || ch === '') return finish(() => resolve(typed))
            if (ch === '') return finish(() => reject(new Error('cancelled')))
            if (ch === '' || ch === '\b') typed = typed.slice(0, -1)
            else typed += ch
          }
        }
        input.on('data', onData)
      })

    if (!process.stdin.isTTY) {
      console.error('\nNo key, and this is not an interactive terminal.')
      console.error('Run it in your own Terminal so it can ask, or set CMS_API_KEY.')
      process.exit(2)
    }
    console.log('\nThe key is needed to read and change Settings. It is not shown as you type,')
    console.log('and it is not stored anywhere — not in this command, not in your history.\n')
    key = (await readHidden('CMS API key (admin user): ')).trim()
    if (!key) {
      console.error('Nothing entered.')
      process.exit(2)
    }
  }

  /*
   * Backstop for the environment-variable route only. Narrow on purpose: whitespace, or
   * wording that appears in instructions and cannot occur in an opaque token. Still no
   * length or character-set floor — guessing a key's format risks rejecting a valid key
   * and stranding whoever is running it.
   */
  /*
   * ⚠️ NO BARE ENGLISH WORDS HERE. A first pass at this listed `your`, `here` and `example`
   * on their own, which contradicts the paragraph above it: that is a format assumption by
   * the back door, and a real key containing `here` would strand whoever is running it with
   * no way round. Every pattern below needs BOTH halves of a placeholder, or a character a
   * token cannot contain.
   */
  if (/\s/.test(key) || /paste|placeholder|your[-\w]*key|real[-_]?key|[<>]/i.test(key)) {
    console.error('\nThat looks like instruction text rather than a key:')
    console.error(`  ${key}`)
    console.error('Run without CMS_API_KEY set and the script will ask for it instead.')
    process.exit(2)
  }
  const client = createCmsClient({ base, key, apply: true })

  const before = await client.get(`/api/globals/${GLOBAL_SLUG}?depth=0`)
  if (!before.ok) {
    console.error(`\nCould not read Settings (${before.status}): ${explain(before.json)}`)
    /*
     * ⚠️ A REFUSAL HERE IS THE KEY, NOT THE ROLE, and the message Payload sends says the
     * opposite. `SiteSettings.access.read` is `isAuthenticated` — ANY signed-in user
     * passes, editor included — so being refused means the key was not recognised as a
     * user at all. Only `update` requires a signed-in admin person (`isAdminPerson`), and
     * that gate is further down.
     */
    if (before.status === 401 || before.status === 403) {
      console.error('  Reading Settings needs only a recognised key, so this is the key itself.')
      console.error(
        '  In the CMS: Generate new API key, then SAVE. Generating alone stores nothing.',
      )
    }
    process.exit(1)
  }
  console.log('\nBefore:')
  show('capacity', before.json?.capacity ?? null)
  show('worksCoordinates', before.json?.worksCoordinates ?? null)
  show(
    'certifications',
    (before.json?.certifications ?? []).map((r) => r?.name),
  )
  show(
    'socialLinks',
    (before.json?.socialLinks ?? []).map((r) => r?.label),
  )

  // The client sends it, then reads the global back (`depth=0`) and runs this comparison.
  // A 200 is not storage: it compares what actually landed.
  const saved = await client.updateGlobal(GLOBAL_SLUG, FOOTER_FACTS, {
    verify: (stored) => {
      const got = stored ?? {}
      const mismatches = []
      for (const [field, value] of Object.entries(FOOTER_FACTS.capacity)) {
        if (got?.capacity?.[field] !== value)
          mismatches.push(`capacity.${field}: stored ${JSON.stringify(got?.capacity?.[field])}`)
      }
      if (got.worksCoordinates !== FOOTER_FACTS.worksCoordinates) {
        mismatches.push(`worksCoordinates: stored ${JSON.stringify(got.worksCoordinates)}`)
      }
      const names = (rows) => (rows ?? []).map((r) => r?.name ?? r?.label)
      if (names(got.certifications).join('|') !== names(FOOTER_FACTS.certifications).join('|')) {
        mismatches.push(`certifications: stored ${JSON.stringify(names(got.certifications))}`)
      }
      // Label AND address: until 2026-12-08 only the labels were compared, so a write that
      // changed just the Instagram address could not have been seen to land or fail.
      const links = (rows) => (rows ?? []).map((r) => `${r?.label} ${r?.url}`)
      if (links(got.socialLinks).join('|') !== links(FOOTER_FACTS.socialLinks).join('|')) {
        mismatches.push(`socialLinks: stored ${JSON.stringify(links(got.socialLinks))}`)
      }
      return mismatches
    },
  })
  if (saved.stage === 'write') {
    console.error(`\nRefused (${saved.status}): ${saved.detail}`)
    /*
     * ⚠️ THIS GATE REFUSES EVERY API KEY (security finding, 12 Dec 2026).
     * `SiteSettings.access` is `read: isAuthenticated` but `update: isAdminPerson`, so an
     * API key passes the read and is refused here — even an admin's own key, because Payload
     * marks every API-key request `_strategy: 'api-key'`. Site Settings can be changed only
     * by a signed-in admin in the CMS admin UI, so footer facts are applied there.
     */
    if (saved.status === 401 || saved.status === 403) {
      console.error(
        '  Reading Settings worked, so the key is real — API keys cannot change Site Settings.',
      )
      console.error(
        '  Site Settings can be changed only by a signed-in admin in the CMS admin; apply footer facts there.',
      )
    }
    process.exit(1)
  }

  if (saved.stage === 'read') {
    console.error(`\nWrote, but could not read back (${saved.status}): ${saved.detail}`)
    process.exit(1)
  }
  if (!saved.ok) {
    console.error('\nThe CMS accepted the write but stored something else:')
    for (const line of saved.mismatches) console.error(`  - ${line}`)
    process.exit(1)
  }
  console.log('\nWritten and read back — every field matches. The footer blocks will appear.')
  console.log('The public site caches content for up to 60 seconds, so give it a minute.')
}

// Only when run, never when imported: apps/cms/src/footerFacts.test.ts and
// scripts/footer-facts-probe.mjs import FOOTER_FACTS, and an unguarded main() started a
// dry run against the live CMS inside each of them.
if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  main().catch((error) => {
    console.error(`apply-footer-facts: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
}
