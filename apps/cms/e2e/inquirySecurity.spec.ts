import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'
import { expectedContactNotice } from '../../../scripts/contact-error-messages.mjs'

/**
 * Contact-form security and error-route robots — SE-11, SE-12, SE-13, SE-14, RO-09.
 *
 * A NEW FILE, never `apps/cms/e2e/inquiry.spec.ts` itself, which is being edited in
 * parallel on its own branch. `inquiry.spec.ts` already covers most of SE-11/SE-12/
 * SE-14's SURFACE; this file tags those same assertions with their audit IDs, tightens
 * one of them, and adds SE-13 (the rate limit), which had no integration proof at all
 * before this.
 *
 * SHARED-FILE NOTE for anyone extending this later (2026-09-24): every `describe`/`test`
 * name below is stable and may be extended by name without editing this file's existing
 * bodies. The honeypot- and
 * error-route helpers are deliberately NOT re-exported for reuse beyond
 * `scripts/contact-error-messages.mjs`, which is already a separate, shared module.
 *
 * LOCAL-ONLY, NEVER PRODUCTION, for SE-11/SE-12/SE-13/SE-14 — each of those POSTs to
 * `/contact/submit`, which the repo's hard limits forbid doing against
 * `wear-run.help`. RO-09 is the one exception: it is a plain GET reading query-string
 * state the page already renders with no submission at all, so it is safe against
 * production too — see its own section below.
 */

/** A honeypot-clear, otherwise-valid submission. Each call gets unique contact details
 * so distinct rows are easy to tell apart in the admin, though nothing here reads them
 * back — `Inquiries.read` is authenticated, same limit `inquiry.spec.ts` documents. */
function validInquiry(tag: string) {
  return {
    name: `Test Contact ${tag}`,
    company: 'Automated Test Co',
    email: `qa-${tag}@example.com`,
    phone: '+44 7700 900123',
    message: `Automated inquiry-security check ${tag}.`,
  }
}

/**
 * A fresh TEST-NET-2 address (198.51.100.0/24, RFC 5737, never a real one) for a POST that
 * must NOT share `checkInquiryRate`'s per-IP bucket with any other test.
 *
 * Measured 2026-09-24, both Chromium and Firefox together: with no address header, every
 * fixture POST in this file and in `inquiry.spec.ts` falls back to the same socket address,
 * so the two suites' empty-POST and malformed-email checks landed in ONE bucket alongside
 * `inquiry.spec.ts`'s own empty-POST test. `MAX_PER_IP` is 5 per 10-minute window
 * (`apps/cms/src/lib/inquiryRate.ts`), so the 6th counted POST in that window was answered
 * `error=too-many` — Firefox's run of both these tests, in that order, both failed on
 * exactly that: `expect(location).toContain('error=invalid')` received `error=too-many`.
 * A disjoint block from SE-13's TEST-NET-3 (203.0.113.0/24) keeps the two describe blocks'
 * addresses from ever colliding with each other either.
 */
function freshTestAddress() {
  return `198.51.100.${1 + Math.floor(Math.random() * 254)}`
}

test.describe('SE-11 — a tripped honeypot is indistinguishable from success', () => {
  test('a tripped honeypot redirects exactly like a real success', async ({ request }) => {
    const res = await request.post('/contact/submit', {
      form: { ...validInquiry('se11-bot'), website: 'https://spam.example' },
      headers: { 'cf-connecting-ip': freshTestAddress() },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('sent=1')
  })

  /**
   * The accessibility shape `inquiry.spec.ts` already proves for the page's static HTML,
   * reasserted here under its audit ID: a bot that trips the trap must be one that reads
   * neither ARIA nor tab order, or the field would fail this same visitor first.
   */
  test('the honeypot field stays unreachable by keyboard and hidden from assistive technology', async ({
    page,
  }) => {
    await page.goto('/contact')
    const trap = page.locator('[name="website"]')
    await expect(trap).toHaveAttribute('tabindex', '-1')
    expect(
      await trap.evaluate((el) => Boolean(el.closest('[aria-hidden="true"]'))),
      'the honeypot is reachable by assistive technology — SE-11 depends on it not being',
    ).toBe(true)
  })
})

test.describe('SE-12 — a POST with nothing in it fails safely and specifically', () => {
  /**
   * ⚠️ TIGHTENED FROM `inquiry.spec.ts`'s OWN VERSION, which only checks the redirect
   * contains "error=" — true of every failure code, so it would not notice a truly empty
   * POST quietly starting to redirect to `error=storage` or `error=too-many` instead.
   *
   * ⚠️ `error=invalid` IS ONLY GUARANTEED FROM AN ADDRESS THAT STILL HAS ALLOWANCE LEFT.
   * The route checks the rate limit BEFORE validation (`contact/submit/route.ts:114-120`),
   * so `validateInquiry({})`'s own refusal never runs for an address that has already used
   * its five — that address gets `error=too-many` for an empty POST too. This request
   * carries its own address (`freshTestAddress()`) for exactly that reason, rather than
   * relying on the Playwright fixture's shared socket address staying under the limit.
   */
  test('a POST with nothing in it redirects to error=invalid specifically', async ({ request }) => {
    const res = await request.post('/contact/submit', {
      form: {},
      headers: { 'cf-connecting-ip': freshTestAddress() },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('error=invalid')
  })
})

test.describe('SE-14 — validation runs on both sides, independently', () => {
  /** Tagged copy of `inquiry.spec.ts`'s own browser-side assertion. */
  test('an empty form is refused by the browser, not by the server', async ({ page }) => {
    await page.goto('/contact')
    const state = await page.locator('.inquiry-form').evaluate((form) => {
      let submitted = 0
      form.addEventListener('submit', (e) => {
        submitted += 1
        e.preventDefault()
      })
      ;(form as HTMLFormElement).requestSubmit()
      return {
        submitted,
        formValid: (form as HTMLFormElement).checkValidity(),
      }
    })
    expect(state.formValid).toBe(false)
    expect(state.submitted).toBe(0)
    await expect(page).toHaveURL(/\/contact$/)
  })

  /**
   * The SERVER half: `required`/`type="email"` only stop a BROWSER submission. A
   * hand-crafted request bypasses all of it, and `validateInquiry`'s own
   * `LOOKS_LIKE_EMAIL` check (apps/cms/src/lib/inquiry.ts) is the thing that must still
   * refuse it — defence in depth, not decoration.
   */
  test('a malformed email is refused by the server even with the browser bypassed', async ({
    request,
  }) => {
    const res = await request.post('/contact/submit', {
      form: { ...validInquiry('se14-bad-email'), email: 'not-an-email-address' },
      headers: { 'cf-connecting-ip': freshTestAddress() },
      maxRedirects: 0,
    })
    expect(res.status()).toBe(303)
    expect(res.headers().location).toContain('error=invalid')
  })
})

test.describe('SE-13 — the rate limit', () => {
  /**
   * `checkInquiryRate`'s state (apps/cms/src/lib/inquiryRate.ts) is per-ISOLATE memory,
   * shared across every test in this file and `inquiry.spec.ts` that runs in the same
   * `next start` process. A distinct, test-reserved `cf-connecting-ip` — which the route
   * reads before `x-forwarded-for` — isolates this sequence from every other test's own
   * count within that shared state, rather than needing a fresh server process.
   *
   * ⚠️ THE ADDRESS PAIR IS RANDOM PER RUN, NOT FIXED, and a planted-fault proof is why:
   * a fixed address means a Playwright RETRY of a genuinely failing attempt reuses the
   * SAME server-side counter the first attempt already consumed, so the retry's own
   * assertion failure is confusing (it fails one request earlier, for a second, different
   * reason) even though the underlying finding was already correctly caught on attempt
   * one. Measured while proving this test: `MAX_PER_IP` raised to 10 correctly failed
   * attempt 1 at "the sixth request… expected error=too-many, got sent=1", then attempt 2
   * (same IP, same still-open 10-minute window) failed at request 5/5 instead — a real
   * but avoidable confusion. A fresh, random last octet per test run keeps a retry
   * independent of whatever an earlier attempt already spent.
   *
   * ⚠️ THE RANGE IS SPLIT BY PROJECT TOO, NOT ONLY RANDOM. Chromium and Firefox share
   * ONE `next start` process and therefore one `checkInquiryRate` bucket per address, and
   * each project picked its random octet independently — so roughly 1 run in 110 the two
   * projects drew the SAME address, and whichever ran second saw the other's already-spent
   * allowance (a flake, not a real finding). `test.info().project.name` is only readable
   * from inside a running test, which is why the addresses are computed in the test body
   * rather than at this describe block's top level.
   */
  // Both addresses stay inside 203.0.113.0/24 — TEST-NET-3, RFC 5737, never a real one —
  // in four disjoint 50-address bands (two per project) so neither project, and neither
  // address within a project, can ever collide with another.
  const randomOctet = (min: number, max: number) => min + Math.floor(Math.random() * (max - min))
  function testAddresses(projectName: string) {
    const [rateLimitBase, otherBase] = projectName === 'firefox' ? [60, 180] : [10, 130]
    return {
      rateLimitTestIp: `203.0.113.${randomOctet(rateLimitBase, rateLimitBase + 50)}`,
      otherIp: `203.0.113.${randomOctet(otherBase, otherBase + 50)}`,
    }
  }

  test('the sixth inquiry from one address in the window is refused; a seventh from a different address is not', async ({
    request,
  }, testInfo) => {
    const { rateLimitTestIp, otherIp } = testAddresses(testInfo.project.name)
    // MAX_PER_IP is 5 (apps/cms/src/lib/inquiryRate.ts) — five honeypot-clear, valid
    // submissions from the SAME address must all succeed.
    for (let i = 0; i < 5; i++) {
      const res = await request.post('/contact/submit', {
        form: validInquiry(`se13-a-${i}`),
        headers: { 'cf-connecting-ip': rateLimitTestIp },
        maxRedirects: 0,
      })
      expect(res.status(), `request ${i + 1}/5 from the rate-limit address`).toBe(303)
      expect(res.headers().location, `request ${i + 1}/5 from the rate-limit address`).toContain(
        'sent=1',
      )
    }

    // The sixth from the SAME address: refused.
    const sixth = await request.post('/contact/submit', {
      form: validInquiry('se13-a-6'),
      headers: { 'cf-connecting-ip': rateLimitTestIp },
      maxRedirects: 0,
    })
    expect(sixth.status()).toBe(303)
    expect(sixth.headers().location).toContain('error=too-many')

    // A seventh, from a DIFFERENT address: the ceiling is per-IP, not global.
    const seventh = await request.post('/contact/submit', {
      form: validInquiry('se13-b-7'),
      headers: { 'cf-connecting-ip': otherIp },
      maxRedirects: 0,
    })
    expect(seventh.status()).toBe(303)
    expect(seventh.headers().location).toContain('sent=1')
  })

  /*
   * Final review, 2026-09-29: the allowance was spent BEFORE the form was checked, so a buyer
   * whose attempts were refused (a missing field, a mislabelled file) could be locked out of the
   * one that was right. Only an inquiry that passes every check is counted now. Its own band
   * (203.0.113.231–254) so it cannot meet the test above.
   */
  test('refused forms do not use up the allowance: after six refusals a good inquiry still goes', async ({
    request,
  }, testInfo) => {
    const ip = `203.0.113.${testInfo.project.name === 'firefox' ? randomOctet(243, 254) : randomOctet(231, 242)}`
    for (let i = 0; i < 6; i++) {
      const refused = await request.post('/contact/submit', {
        form: { ...validInquiry(`se13-c-${i}`), email: 'not-an-address' },
        headers: { 'cf-connecting-ip': ip },
        maxRedirects: 0,
      })
      expect(refused.headers().location, `refusal ${i + 1}/6`).toContain('error=invalid')
    }
    const good = await request.post('/contact/submit', {
      form: validInquiry('se13-c-good'),
      headers: { 'cf-connecting-ip': ip },
      maxRedirects: 0,
    })
    expect(good.headers().location).toContain('sent=1')
  })
})

test.describe('RO-09 — every contact-form error route renders its own message', () => {
  /**
   * PURE GETS, SAFE AGAINST PRODUCTION TOO (unlike every describe block above): the page
   * renders these messages from `searchParams` alone
   * (`apps/cms/src/app/(frontend)/contact/page.tsx`), server-rendered on a plain page
   * load with no form submission at all — confirmed live 2026-09-23 by GET, before this
   * batch started. Built here for proximity to the rest of the form's behaviour, using
   * the SAME mapping (`scripts/contact-error-messages.mjs`) a live check would reuse.
   */
  const CASES: { name: string; query: string; params: { sent?: string; error?: string } }[] = [
    { name: 'sent=1', query: '?sent=1', params: { sent: '1' } },
    { name: 'error=invalid', query: '?error=invalid', params: { error: 'invalid' } },
    { name: 'error=too-many', query: '?error=too-many', params: { error: 'too-many' } },
    { name: 'error=storage', query: '?error=storage', params: { error: 'storage' } },
    // Deliberately the SAME text as error=invalid — the page's own `else` branch covers
    // both, confirmed live; asserting it here pins that it stays that way on purpose
    // rather than drifting into "no message at all" for an unrecognised code.
    { name: 'error=unreadable', query: '?error=unreadable', params: { error: 'unreadable' } },
  ]

  for (const { name, query, params } of CASES) {
    test(`${name} renders the expected notice`, async ({ page }) => {
      await page.goto(`/contact${query}`)
      const expected = expectedContactNotice(params)
      if (!expected) throw new Error(`test case "${name}" has no expected notice — fix the fixture`)
      // A successful Send is answered by the confirmation that replaces the form (VA-27).
      const notice = page.locator(params.sent ? '.inquiry-done__text' : '.form-notice--bad')
      await expect(notice).toBeVisible()
      await expect(notice).toHaveText(expected)
    })
  }

  test('a plain visit with neither param shows no notice at all', async ({ page }) => {
    await page.goto('/contact')
    await expect(page.locator('.form-notice')).toHaveCount(0)
  })
})

/**
 * AC-12 — every contact-form field has a real `<label>` (not just a placeholder,
 * per `page.tsx`'s own comment on why it carries none) and a sensible `autocomplete`
 * value.
 *
 * ⚠️ "REQUIRED FIELDS ARE MARKED IN WORDS" IS NOT ASSERTED HERE — a real gap, not an
 * oversight: today only Company carries an explicit "(optional)" word; Name, Email
 * and Message have no visible "(required)"/asterisk text at all, only the native
 * `required` attribute. Adding that word is a visible-copy change, which this batch's
 * brief reserves for an owner decision rather than an invented string — flagged in
 * the build report, not guessed at here.
 */
test.describe('AC-12 — contact-form fields carry a real label and sensible autocomplete', () => {
  // The second case opens the garment kit with two rows, after the page's script has run: the
  // rows' quantity boxes exist only then, and one shipped with an aria-label and no <label>
  // (#870, found by the combined batch's review on 16 Dec 2026) while the plain page stayed green.
  for (const [path, waitForScript, garmentRows] of [
    ['/contact', false, 0],
    ['/contact?garments=n001:wine,n001:black#inquiry', true, 2],
  ] as const) {
    test(`every input/textarea has an associated label and a non-empty autocomplete (${path})`, async ({
      page,
    }) => {
      await page.goto(path)
      if (waitForScript) await scriptsHaveRun(page)
      if (garmentRows > 0) {
        await expect(page.locator('.garment-picker__row .garment-picker__qty')).toHaveCount(
          garmentRows,
        )
      }
      const fields = await page.evaluate(() => {
        const controls = [
          ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
            '.inquiry-form input, .inquiry-form textarea',
          ),
          // The honeypot deliberately shares the same label pattern — included so a
          // regression there is caught by the same sweep, not a separate one.
          // A hidden input carries data, not a field a visitor fills: the kit's rows post their
          // garment and the chosen subject that way once its script runs.
        ].filter((el) => el.type !== 'submit' && el.type !== 'hidden')
        return controls.map((el) => {
          const label = el.closest('label') ?? document.querySelector(`label[for="${el.id}"]`)
          return {
            name: el.name,
            hasLabel: Boolean(label && (label.textContent ?? '').trim().length > 0),
            // The ATTRIBUTE, not the `.autocomplete` property: measured 2026-09-25, Playwright's
            // Firefox returns "" from the property for every autofill token (name,
            // organization, email) while the attribute carries it; only "off" came through.
            // The attribute is what the page ships and what autofill reads.
            autocomplete: el.getAttribute('autocomplete') ?? '',
          }
        })
      })
      expect(fields.length, 'no form fields found on /contact').toBeGreaterThan(0)
      const unlabelled = fields.filter((f) => !f.hasLabel)
      expect(
        unlabelled,
        `fields with no associated <label> text: ${JSON.stringify(unlabelled)}`,
      ).toEqual([])
      // The honeypot's autocomplete is "off" on purpose (page.tsx's own comment). "message"
      // is excluded too — a free-text "what are you making?" field has no applicable
      // WHATWG autocomplete token at all (name/email/tel/organization etc. are for a
      // known, structured PURPOSE; free prose is not one), so requiring a value there
      // would be inventing a requirement the spec itself does not make. Every other,
      // structured field must carry a real, non-empty, non-"off" value.
      // Added 2026-09-29 with the form's new optional fields, on the same reasoning: "subject" is
      // free text like "message", and `autocomplete` does not apply to a file input at all (HTML's
      // autofill applies to text-entry controls). Every other new field carries a real token:
      // organization-title, country-name, tel-country-code, tel-national.
      // Added 2026-12-16 on the same reasoning: #832's order quantity (radios, like the subject),
      // product category and target delivery (free text with suggestions), and #870's garment kit
      // (its search box, which has no name, the garment checkboxes and each garment's quantity)
      // have no WHATWG autofill token either.
      const noToken = [
        'website',
        'message',
        'subject',
        'subjectOther',
        'files',
        'quantityTier',
        'productCategory',
        'targetDelivery',
        'garments',
        '',
      ]
      const missingAutocomplete = fields.filter(
        (f) =>
          !noToken.includes(f.name) &&
          !f.name.startsWith('garmentQty:') &&
          (!f.autocomplete || f.autocomplete === 'off'),
      )
      expect(
        missingAutocomplete,
        `fields with no sensible autocomplete: ${JSON.stringify(missingAutocomplete)}`,
      ).toEqual([])
    })
  }
})

/**
 * AC-13 — the honeypot is imperceptible on BOTH axes together: `aria-hidden="true"`
 * (already proven in SE-11 above, by ancestor) AND visually imperceptible via the
 * `.inquiry-form__trap` clip pattern (`site.css`'s own comment: "VISUALLY HIDDEN, NOT
 * display: none" — a bot that skips CSS-hidden fields still fills this one in). Both
 * together, not just one: a field that is only `aria-hidden` but visually normal-sized
 * could still be filled in by a SIGHTED human tabbing past it by accident (it has
 * `tabIndex={-1}` too, but this test is about the visual half specifically).
 */
test.describe('AC-13 — the honeypot is imperceptible on both axes', () => {
  test('aria-hidden AND a near-zero, clipped visual footprint, together', async ({ page }) => {
    await page.goto('/contact')
    const trap = page.locator('.inquiry-form__trap')
    const state = await trap.evaluate((el) => {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      return {
        ariaHidden: el.getAttribute('aria-hidden'),
        width: box.width,
        height: box.height,
        overflow: style.overflow,
        position: style.position,
      }
    })
    expect(state.ariaHidden, 'the honeypot wrapper lost aria-hidden').toBe('true')
    expect(state.width, `honeypot width is ${state.width}px, not near-zero`).toBeLessThanOrEqual(2)
    expect(state.height, `honeypot height is ${state.height}px, not near-zero`).toBeLessThanOrEqual(
      2,
    )
    expect(state.overflow, 'the honeypot is not clipped').toBe('hidden')
  })
})
