#!/usr/bin/env node
/**
 * The footer facts the owner supplied on 2026-09-16 (and later updates), checked against the
 * CMS's field rules and printed for entry in the CMS admin UI.
 *
 * Three of the site footer's four blocks — Capacity, Standards and Elsewhere — render
 * nothing at all while their fields are blank, which is the code being right rather than
 * broken (`SiteFooter.tsx`: a blank claim renders no block and never an example). They have
 * been blank since the footer was built on 2026-09-05.
 *
 * ⚠️ SITE SETTINGS IS ADMIN-UI-ONLY TO CHANGE (12 Dec 2026, owner decision "All Settings,
 * people only"). `SiteSettings.access.update` is `isAdminPerson`, which refuses every API key
 * (including an admin's own key, because Payload marks all API-key requests
 * `_strategy: 'api-key'`). Apply changes to footer facts by signing in as an admin in the CMS
 * admin UI (`/admin/globals/site-settings`). Passing `--apply` exits non-zero immediately
 * without prompting for a key.
 *
 * ⚠️ `certifications` AND `socialLinks` ARE ARRAYS. When editing them in the CMS admin UI,
 * keep every existing row you want to preserve (the rows below are the full live set).
 *
 * Usage:
 *   node scripts/apply-footer-facts.mjs   # read-only check against CMS field rules, no key needed
 */

import { realpathSync } from 'node:fs'
import { defaultCmsBase, exitIfBaseUnsafe } from './cms-client.mjs'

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
    moq: 'from 50 pieces per style',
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
  // Kept equal to the full CMS list (originally because the old API-key --apply replaced the
  // whole array, and now because `apps/cms/src/footerFacts.test.ts` holds `PROFILES` equal to
  // this list and `scripts/footer-facts-probe.mjs` checks the live footer against it): with only
  // the first two rows here, a re-run on 2026-10-11 would have
  // deleted Google Maps and Crunchbase from the footer and from the Organization `sameAs`. Read
  // back from the CMS that day. Facebook was removed the same day by owner decision (the page's
  // login was lost), and stayed out until the new Page below.
  // Instagram: Meta permanently disabled `run_apparel_` on 2026-11-25 (no appeal), so the
  // footer linked a dead profile. The owner made `runapparel.official` and chose to swap it in
  // (2026-12-08). The other three rows were read off the live footer that day, unchanged.
  // Facebook is back the same day: a new Page, facebook.com/runapparelofficial, owned by RUN's
  // Meta business portfolio rather than by one person's login (the way the old Page was lost).
  // The owner chose footer + `sameAs` (2026-12-08). Not facebook.com/run.apparel.pvt.ltd (the
  // lost Page) and not facebook.com/runapparel (a different company). Third, after Instagram:
  // the CMS row goes in the same place, because llms.txt promises the footer's order and the
  // two-column Elsewhere (packages/ui/src/footer.css) was measured with Crunchbase in column one.
  // YouTube, Pinterest and TikTok are "The Cutting Mat by RUN APPAREL", the teaching video channel
  // (owner, 2026-12-24: linked from the day it was set up). TikTok's handle does end in "films".
  // Crunchbase, the longest name in column one, moved last that day, into column two.
  socialLinks: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/company/run-apparel-pvt-ltd' },
    { label: 'Instagram', url: 'https://www.instagram.com/runapparel.official' },
    { label: 'Facebook', url: 'https://www.facebook.com/runapparelofficial' },
    { label: 'Google Maps', url: 'https://www.google.com/maps?cid=4820576127932193003' },
    { label: 'YouTube', url: 'https://www.youtube.com/@thecuttingmat' },
    { label: 'Pinterest', url: 'https://www.pinterest.com/thecuttingmat' },
    { label: 'TikTok', url: 'https://www.tiktok.com/@thecuttingmatfilms' },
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
 * Re-state the CMS's own field rules so a bad value fails HERE, on a read-only check, instead
 * of in the CMS admin UI as a Payload validation error.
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

  if (APPLY) {
    console.error(
      '\nRefused: Site Settings can be changed only by a signed-in admin in the CMS admin UI.',
    )
    console.error(
      `Open ${base}/admin/globals/${GLOBAL_SLUG} as an admin and enter the facts printed above.`,
    )
    process.exit(1)
  }

  console.log(
    '\nRead-only check passed. Site Settings can be changed only by a signed-in admin in the CMS admin UI.',
  )
  console.log(`Apply footer facts there (${base}/admin/globals/${GLOBAL_SLUG}).`)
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
