import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FOOTER_FACTS, type FooterFacts, problems } from '../../../scripts/apply-footer-facts.mjs'
import { FACTS, LEAD_TIME, STANDARD_MINIMUM } from './lib/companyFacts'
import { buildLlmsTxt, PROFILES } from './lib/llmsTxt'

/**
 * The owner's footer facts, checked BEFORE they are entered in the live CMS.
 *
 * Why this exists rather than trusting Payload to refuse a bad value: Site Settings can be
 * changed only by a signed-in admin in the CMS admin UI (12 Dec 2026, owner decision "All
 * Settings, people only"; previously the owner ran `apply-footer-facts.mjs` with an API key).
 * Every rule the CMS enforces is restated in `problems()` so a bad value fails here instead —
 * on a read-only check, in CI, with a sentence that says which value and why — before anyone
 * types it into `/admin/globals/site-settings` or drifts `FOOTER_FACTS` away from the schema.
 *
 * Each rule is shown CATCHING its fault as well as passing the real values, because a
 * validator that returns [] for everything passes every test written against it. Same
 * standard as `copyRules.test.ts`.
 */

const CMS_ROOT = join(import.meta.dirname, '..')
const settingsSource = readFileSync(join(CMS_ROOT, 'src', 'globals', 'SiteSettings.ts'), 'utf8')

/** A deep copy, so a broken variant cannot leak into the next case. */
const variant = (change: (f: FooterFacts) => void): FooterFacts => {
  const copy = structuredClone(FOOTER_FACTS)
  change(copy)
  return copy
}

describe('the footer facts the owner supplied, 2026-09-16', () => {
  it('are storable exactly as they stand', () => {
    expect(problems()).toEqual([])
  })

  it('link the Instagram account that exists, never the one Meta disabled', () => {
    // Meta permanently disabled `run_apparel_` on 2026-11-25; the owner swapped in
    // `runapparel.official` on 2026-12-08. Keeping the old row here would put the dead
    // profile back into the reference list checked against the footer and Organization `sameAs`.
    const urls = FOOTER_FACTS.socialLinks.map((l) => l.url)
    expect(urls).toContain('https://www.instagram.com/runapparel.official')
    expect(urls.join(' ')).not.toContain('run_apparel_')
  })

  it("link RUN's own Facebook Page, never the lost one or another company's", () => {
    // 2026-12-08: the owner put the new Page (owned by RUN's Meta business portfolio) back in
    // the footer. facebook.com/run.apparel.pvt.ltd is the Page whose login was lost in October;
    // facebook.com/runapparel belongs to a different company. Exact match, so a typo that
    // drops "official" (and lands on that other company) fails here.
    // By host, not by substring: CodeQL (js/incomplete-url-substring-sanitization) flags a
    // substring test, and facebook.com.example.test would pass one.
    const facebook = FOOTER_FACTS.socialLinks.filter((l) =>
      ['facebook.com', 'www.facebook.com', 'm.facebook.com'].includes(new URL(l.url).hostname),
    )
    expect(facebook).toEqual([
      { label: 'Facebook', url: 'https://www.facebook.com/runapparelofficial' },
    ])
  })

  it('are the same profiles, in the same order, that /llms.txt names', () => {
    // llms.txt is built with no database, so it carries its own copy (`PROFILES`). This keeps
    // that copy equal to the script, which the six-hourly probe keeps equal to the live footer.
    expect(PROFILES).toEqual(FOOTER_FACTS.socialLinks)
    const text = buildLlmsTxt('https://wear-run.com')
    for (const { label, url } of FOOTER_FACTS.socialLinks) {
      expect(text).toContain(`- [${label}](${url})`)
    }
  })

  it("carry the owner's own words, not the field help text's example", () => {
    // 2026-12-11 standard MOQ rule: 250 pieces per style standard clothing MOQ with a
    // 50-piece first-order test run (46 characters, within the 48-character CMS limit).
    const firstOrderMinimum =
      FACTS.find((entry) => entry.label.startsWith('Minimum order'))?.value ?? ''
    expect(FOOTER_FACTS.capacity.moq).toBe('250 pieces per style (50 first-order test run)')
    expect(FOOTER_FACTS.capacity.moq).toContain(STANDARD_MINIMUM)
    expect(FOOTER_FACTS.capacity.moq).toContain(firstOrderMinimum)
    // F16 (owner, 2026-10-07): "usually", as the live footer has said since that day.
    expect(FOOTER_FACTS.capacity.leadTime).toBe('usually 2–4 weeks from order confirmation')
  })

  it('say the lead time the site says, so the daily probe cannot fall behind the CMS again', () => {
    // 2026-10-07: the owner's lead time changed in the CMS ("usually 2–4 weeks…", F16), this
    // file kept the old words, and `footer-facts-probe.mjs`, which checks the live footer
    // against them, failed the daily uptime run and opened an "Outage" issue (#144) for a
    // footer that was right. The site's own sentence is the reference both must follow.
    expect(LEAD_TIME.toLowerCase().startsWith(FOOTER_FACTS.capacity.leadTime.toLowerCase())).toBe(
      true,
    )
  })

  it('store days as select CODES, not the numbers the footer renders', () => {
    /*
     * `projectHours()` maps 'mon' through DAY_INDEX to 0–6 for `formatHours`, so a fixture
     * showing `firstDay: 1` is the PROJECTED shape. Writing a number here would be refused
     * by the select, and the owner would be the one reading the error.
     */
    expect(FOOTER_FACTS.capacity.hoursFirstDay).toBe('mon')
    expect(FOOTER_FACTS.capacity.hoursLastDay).toBe('sat')
    expect(problems(variant((f) => Object.assign(f.capacity, { hoursFirstDay: '1' })))).toEqual([
      'hoursFirstDay "1" is not a day code',
    ])
  })

  it('pad the hour to two digits, because the CMS demands it', () => {
    // The owner wrote "8:00–17:00". `validateClock` is /^([01]\d|2[0-3]):[0-5]\d$/.
    expect(FOOTER_FACTS.capacity.hoursOpen).toBe('08:00')
    expect(problems(variant((f) => Object.assign(f.capacity, { hoursOpen: '8:00' })))).toEqual([
      'hoursOpen "8:00" is not 24-hour HH:MM',
    ])
  })

  it('refuse a value too long for its field', () => {
    expect(problems(variant((f) => Object.assign(f.capacity, { moq: 'x'.repeat(49) })))).toEqual([
      'capacity.moq is over 48 characters',
    ])
    expect(
      problems(variant((f) => Object.assign(f, { worksCoordinates: 'x'.repeat(41) }))),
    ).toEqual(['worksCoordinates is over 40 characters'])
    expect(
      problems(
        variant((f) =>
          Object.assign(f.socialLinks[0] as { label: string }, { label: 'x'.repeat(25) }),
        ),
      ),
    ).toEqual(['social label "xxxxxxxxxxxxxxxxxxxxxxxxx" is over 24 characters'])
  })

  it('refuse a standard that does not say whose it is', () => {
    /*
     * ⚠️ THE POINT OF THE WHOLE BLOCK. RUN APPAREL holds no certification in its own name;
     * the parent is SEDEX-registered and SMETA-audited and the suppliers hold OEKO-TEX,
     * GOTS and GRS. A bare "GOTS" under the footer's Standards block reads as the company's
     * own, which is a claim its buyers may ask it to prove. The owner asked three times for
     * the bare names before ruling on the qualified form, so this guard is load-bearing.
     */
    expect(FOOTER_FACTS.certifications.map((r) => r.name)).toEqual([
      // "Sister company", never "Parent" (owner, 2026-11-04).
      'Sister company: SEDEX-registered, SMETA-audited',
      // Owner, 2026-09-29 (corrected the same evening): ISO 9001 and amfori BSCI are the
      // SUPPLIERS', and both companies are SECP-registered. Two supplier rows, because one
      // would be 53 characters, five over the field's 48.
      'Suppliers: ISO 9001, OEKO-TEX, GRS',
      'Suppliers: amfori BSCI audits',
      'Both companies: registered with the SECP',
    ])
    expect(
      problems(
        variant((f) =>
          Object.assign(f.certifications[0] as { name: string }, { name: 'OEKO-TEX' }),
        ),
      ),
    ).toEqual(['certification "OEKO-TEX" does not say whose standard it is'])
  })

  // Owner, 2026-11-04. NEGATIVE CONTROL: the two rows the live footer carried until that day.
  it('refuse "Parent", "Group" and any GOTS claim', () => {
    expect(problems(FOOTER_FACTS)).toEqual([])
    expect(
      problems(
        variant((f) =>
          Object.assign(f.certifications[0] as { name: string }, {
            name: 'Parent: SEDEX-registered, SMETA-audited',
          }),
        ),
      ),
    ).toEqual([
      'certification "Parent: SEDEX-registered, SMETA-audited" says "Parent": DURUS INDUSTRIES is a sister company',
    ])
    expect(
      problems(
        variant((f) =>
          Object.assign(f.certifications[1] as { name: string }, {
            name: 'Suppliers: ISO 9001, OEKO-TEX, GOTS, GRS',
          }),
        ),
      ),
    ).toEqual([
      'certification "Suppliers: ISO 9001, OEKO-TEX, GOTS, GRS" names GOTS, which RUN APPAREL may not claim',
    ])
    // The SECP row said "Group" until 2026-11-04 (owner): the two are not a corporate group.
    expect(
      problems(
        variant((f) =>
          Object.assign(f.certifications[3] as { name: string }, {
            name: 'Group: registered with the SECP',
          }),
        ),
      ),
    ).toEqual([
      'certification "Group: registered with the SECP" says "Group": say "Both companies"',
    ])
  })

  it('refuse a social link that is not https', () => {
    // A plain-http profile would be a mixed-content warning on the public site.
    expect(
      problems(
        variant((f) =>
          Object.assign(f.socialLinks[0] as { url: string }, { url: 'http://x.test' }),
        ),
      ),
    ).toEqual(['social url "http://x.test" must start with https://'])
  })

  it('still agree with the field limits the CMS actually declares', () => {
    /*
     * The drift guard, and the reason this test reads the source. `problems()` restates the
     * CMS's rules, and a restatement can go stale silently: lower `maxLength` in
     * SiteSettings.ts and this script would keep passing values the server now refuses,
     * with the owner meeting the error. These fail if the two disagree.
     */
    expect(settingsSource).toContain("{ label: 'Monday', value: 'mon' }")
    expect(settingsSource).toContain("{ label: 'Saturday', value: 'sat' }")
    expect(settingsSource).toMatch(/\/\^\(\[01\]\\d\|2\[0-3\]\):\[0-5\]\\d\$\//)
    expect(settingsSource).toMatch(/name: 'worksCoordinates',[\s\S]{0,80}maxLength: 40/)
    expect(settingsSource).toMatch(/name: 'certifications',[\s\S]{0,400}maxLength: 48/)
    expect(settingsSource).toMatch(/name: 'socialLinks',[\s\S]{0,200}maxLength: 24/)
  })
})
