import { afterCurtain } from './curtain'
import { expect, type Page, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * Turnstile on the contact form loads ONLY once a visitor starts filling it in (owner, 2026-11-11;
 * `src/components/site/TurnstileOnInteract.tsx`). The privacy notice promises a plain visit
 * contacts nobody, and `consent.spec.ts` checks every page for that; this pins the other half:
 * that touching the form is what loads it, and that an expired or empty token resets cleanly so
 * buyers who take over 5 minutes are not held as `turnstile-missing`. Cloudflare is stubbed: no
 * test reaches the network.
 */

const TURNSTILE_HOST = 'challenges.cloudflare.com'

/**
 * `slow`: every check, the first one included, takes `delayMs`, and a reset throws the running one
 * away and starts over, as Cloudflare's does. The other three answer the first check at once, so none
 * of them could show a Send pressed while it was still running (24 Dec 2026).
 */
type ResetMode = 'sync' | 'async' | 'hang' | 'slow'

type TurnstileStubControl = {
  expire: () => void
  error: () => void
  timeout: () => void
  setResetMode: (mode: ResetMode, delayMs?: number) => void
  state: () => {
    widgetId: string | null
    resetCalls: (string | undefined)[]
    removeCalls: (string | undefined)[]
    currentInputValue: string
  }
}

const liftAutomationGate = (page: Page) =>
  page.context().addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })

async function watchTurnstile(page: Page) {
  const asked: string[] = []
  await page.route(
    (url) => url.host === TURNSTILE_HOST,
    (route) => {
      asked.push(new URL(route.request().url()).pathname)
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
    },
  )
  return asked
}

function buildTurnstileStubScript(initialMode: ResetMode, initialDelayMs: number) {
  return `(() => {
    let mode = ${JSON.stringify(initialMode)};
    let delayMs = ${JSON.stringify(initialDelayMs)};
    let widgetId = null;
    let options = null;
    let input = null;
    const resetCalls = [];
    const removeCalls = [];

    let running = 0;

    const setToken = (value) => {
      if (input) input.value = value;
    };

    const check = (token) => {
      window.clearTimeout(running);
      running = window.setTimeout(() => {
        setToken(token);
        if (typeof options.callback === 'function') options.callback(token);
      }, delayMs);
    };

    window.turnstile = {
      render(el, opts) {
        widgetId = 'widget-1';
        options = opts;
        const fieldName = typeof opts['response-field-name'] === 'string'
          ? opts['response-field-name']
          : 'cf-turnstile-response';
        input = document.createElement('input');
        input.type = 'hidden';
        input.name = fieldName;
        el.appendChild(input);
        if (mode === 'slow') {
          check('initial-token');
          return widgetId;
        }
        setToken('initial-token');
        if (typeof opts.callback === 'function') opts.callback('initial-token');
        return widgetId;
      },
      reset(id) {
        resetCalls.push(id);
        setToken('');
        if (!options) return;
        const nextToken = 'refreshed-token-' + resetCalls.length;
        if (mode === 'sync') {
          setToken(nextToken);
          if (typeof options.callback === 'function') options.callback(nextToken);
        } else if (mode === 'slow') {
          check(nextToken);
        } else if (mode === 'async') {
          window.setTimeout(() => {
            setToken(nextToken);
            if (typeof options.callback === 'function') options.callback(nextToken);
          }, delayMs);
        }
      },
      remove(id) {
        removeCalls.push(id);
      },
    };

    window.__turnstileStub = {
      expire() {
        setToken('');
        if (options && typeof options['expired-callback'] === 'function') {
          options['expired-callback']();
        }
      },
      error() {
        setToken('');
        if (options && typeof options['error-callback'] === 'function') {
          options['error-callback']();
        }
      },
      timeout() {
        setToken('');
        if (options && typeof options['timeout-callback'] === 'function') {
          options['timeout-callback']();
        }
      },
      setResetMode(nextMode, nextDelayMs = 250) {
        mode = nextMode;
        delayMs = nextDelayMs;
      },
      state() {
        return {
          widgetId,
          resetCalls: resetCalls.slice(),
          removeCalls: removeCalls.slice(),
          currentInputValue: input ? input.value : '',
        };
      },
    };
  })();`
}

async function stubTurnstile(page: Page, mode: ResetMode = 'sync', delayMs = 250) {
  await page.route(
    (url) => url.host === TURNSTILE_HOST,
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: buildTurnstileStubScript(mode, delayMs),
      }),
  )
}

function extractTurnstileToken(body: string): string {
  const match = /name="cf-turnstile-response"\r?\n\r?\n([^\r\n]*)/.exec(body)
  return match?.[1] ?? ''
}

async function interceptContactSubmit(page: Page) {
  const submissions: { token: string }[] = []
  await page.route('**/contact/submit', (route) => {
    const postData = route.request().postData() ?? ''
    submissions.push({ token: extractTurnstileToken(postData) })
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><p id="stub-submitted">ok</p>',
    })
  })
  return submissions
}

async function fillRequiredFields(page: Page) {
  await page.fill('#inquiry-form [name="name"]', 'Dana Okafor')
  await page.fill('#inquiry-form [name="email"]', 'dana@northfield.example')
  await page.fill('#inquiry-form [name="phone"]', '+44 7700 900123')
  await page.fill('#inquiry-form [name="message"]', '400 training tops.')
}

const stubState = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __turnstileStub?: TurnstileStubControl }).__turnstileStub?.state(),
  )

test.describe('Turnstile on the contact form', () => {
  test('a plain visit to /contact asks Cloudflare for nothing', async ({ page }) => {
    await liftAutomationGate(page)
    const asked = await watchTurnstile(page)
    await page.goto('/contact')
    await page.waitForLoadState('networkidle')
    expect(asked).toEqual([])
  })

  test('starting to fill in the form loads Turnstile, once', async ({ page }) => {
    await liftAutomationGate(page)
    const asked = await watchTurnstile(page)
    await page.goto('/contact')
    await page.waitForLoadState('networkidle')
    await page.locator('#inquiry-form input[name="name"]').focus()
    await expect.poll(() => asked).toEqual(['/turnstile/v0/api.js'])
    await page.locator('#inquiry-form input[name="email"]').focus()
    await page.waitForTimeout(300)
    expect(asked).toEqual(['/turnstile/v0/api.js'])
  })

  test('under automation it stays out of the way (as the site’s other scripted pieces do)', async ({
    page,
  }) => {
    const asked = await watchTurnstile(page)
    await page.goto('/contact')
    await page.locator('#inquiry-form input[name="name"]').focus()
    await page.waitForTimeout(500)
    expect(asked).toEqual([])
  })

  test('resets the widget after expired-callback and submits with a fresh token', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'sync')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        widgetId: 'widget-1',
        currentInputValue: 'initial-token',
      })

    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.expire(),
    )

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        resetCalls: ['widget-1'],
        currentInputValue: 'refreshed-token-1',
      })

    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect.poll(() => submissions).toEqual([{ token: 'refreshed-token-1' }])
  })

  test('refreshes an empty token asynchronously during submit within WAIT_MS', async ({ page }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'async', 250)
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        widgetId: 'widget-1',
        currentInputValue: 'initial-token',
      })

    // Simulate a failed challenge leaving the token empty and not currently refreshing.
    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.error(),
    )

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        resetCalls: [],
        currentInputValue: '',
      })

    const startedAt = Date.now()
    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect
      .poll(() => submissions, { timeout: 5_000 })
      .toEqual([{ token: 'refreshed-token-1' }])
    expect(Date.now() - startedAt).toBeLessThan(3_500)
  })

  /**
   * 24 Dec 2026: Send called `reset`, which threw the running check away and started another. With a
   * check of 5 s the 4 s wait then ran out and the inquiry went without a token, held as spam. Now it
   * waits for the check that is already running (Cloudflare: reset is for a widget that "timed out
   * or expired").
   */
  for (const seconds of [3, 5]) {
    test(`a Send during a first check of ${seconds} s waits for that check and posts its token once`, async ({
      page,
    }) => {
      await liftAutomationGate(page)
      await stubTurnstile(page, 'slow', seconds * 1000)
      const submissions = await interceptContactSubmit(page)

      await page.goto('/contact')
      await scriptsHaveRun(page)
      await afterCurtain(page)
      await fillRequiredFields(page)
      await page.locator('#inquiry-form button[type="submit"]').click()

      await expect.poll(() => submissions, { timeout: 9_000 }).toEqual([{ token: 'initial-token' }])
      await page.waitForTimeout(300)
      expect(submissions).toHaveLength(1)
    })
  }

  test('a Send that never touched the form first (a screen reader’s press) still gets its check', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'slow', 500)
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    // Filled and sent by script: no pointerdown and no focus, so nothing has loaded the check yet.
    await page.evaluate(() => {
      const form = document.getElementById('inquiry-form') as HTMLFormElement
      const set = (name: string, value: string) => {
        const field = form.elements.namedItem(name) as HTMLInputElement
        field.value = value
        field.dispatchEvent(new Event('input', { bubbles: true }))
      }
      set('name', 'Dana Okafor')
      set('email', 'dana@northfield.example')
      set('phone', '+44 7700 900123')
      set('message', '400 training tops.')
      form.requestSubmit()
    })
    await expect.poll(() => submissions, { timeout: 5_000 }).toEqual([{ token: 'initial-token' }])
  })

  test('a browser that blocks the check sends at once, without waiting for it', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    let blocked = 0
    await page.route(
      (url) => url.host === TURNSTILE_HOST,
      (route) => {
        blocked += 1
        return route.abort()
      },
    )
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)
    await expect.poll(() => blocked).toBe(1)
    await page.waitForTimeout(200)

    const startedAt = Date.now()
    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect.poll(() => submissions, { timeout: 10_000 }).toEqual([{ token: '' }])
    expect(Date.now() - startedAt).toBeLessThan(2_000)
  })

  test('falls back to submitting once after WAIT_MS when reset never resolves', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'hang')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        widgetId: 'widget-1',
        currentInputValue: 'initial-token',
      })

    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.expire(),
    )

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        resetCalls: ['widget-1'],
        currentInputValue: '',
      })

    const startedAt = Date.now()
    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect.poll(() => submissions, { timeout: 12_000 }).toEqual([{ token: '' }])
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(7_500)
    await page.waitForTimeout(300)
    expect(submissions).toHaveLength(1)
  })

  test('resets Turnstile after an inline server refusal so the retry sends a fresh token', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'sync')
    const submissions: { token: string }[] = []
    await page.route('**/contact/submit', (route) => {
      const postData = route.request().postData() ?? ''
      submissions.push({ token: extractTurnstileToken(postData) })
      if (submissions.length === 1) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ to: '/contact?error=too-many#inquiry-problem' }),
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ to: '/contact?sent=1#inquiry-done' }),
      })
    })

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        widgetId: 'widget-1',
        currentInputValue: 'initial-token',
      })

    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect(page.locator('#inquiry-problem[role="alert"]')).toBeVisible()
    await expect
      .poll(() => stubState(page))
      .toMatchObject({
        resetCalls: ['widget-1'],
        currentInputValue: 'refreshed-token-1',
      })

    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect
      .poll(() => submissions)
      .toEqual([{ token: 'initial-token' }, { token: 'refreshed-token-1' }])
  })

  test('starts loading Turnstile on first pointerdown inside #inquiry-form', async ({ page }) => {
    await liftAutomationGate(page)
    const asked = await watchTurnstile(page)
    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    expect(asked).toEqual([])
    await page.locator('#inquiry-form').dispatchEvent('pointerdown', { bubbles: true })
    await expect.poll(() => asked).toEqual(['/turnstile/v0/api.js'])
  })

  test('shows Sending… with aria-disabled="true" and verifying status immediately while Turnstile holds submit', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'hang')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({ widgetId: 'widget-1', currentInputValue: 'initial-token' })

    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.expire(),
    )

    const button = page.locator('#inquiry-form button[type="submit"]')
    await button.click()

    await expect(button).toHaveText('Sending…')
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(page.locator('#inquiry-form .form-progress')).toBeVisible()
    await expect(page.locator('#inquiry-form .form-progress [role="status"]')).toHaveText(
      'Completing quick check before sending…',
    )
    expect(submissions).toHaveLength(0)
  })

  test('shows Отправляем… with aria-disabled="true" immediately on /ru/contact while Turnstile holds submit', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'hang')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/ru/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({ widgetId: 'widget-1', currentInputValue: 'initial-token' })

    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.expire(),
    )

    const button = page.locator('#inquiry-form button[type="submit"]')
    await button.click()

    await expect(button).toHaveText('Отправляем…')
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(page.locator('#inquiry-form .form-progress [role="status"]')).toHaveText(
      'Завершаем быструю проверку перед отправкой…',
    )
    expect(submissions).toHaveLength(0)
  })

  test('releases a waiting submit in under 200 ms when error-callback fires', async ({ page }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'hang')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({ widgetId: 'widget-1', currentInputValue: 'initial-token' })

    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.expire(),
    )

    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect(page.locator('#inquiry-form button[type="submit"]')).toHaveText('Sending…')

    const releaseStart = Date.now()
    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.error(),
    )
    await expect.poll(() => submissions, { timeout: 1_000 }).toEqual([{ token: '' }])
    expect(Date.now() - releaseStart).toBeLessThan(200)
    await page.waitForTimeout(200)
    expect(submissions).toHaveLength(1)
  })

  test('releases a waiting submit in under 200 ms when timeout-callback fires', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'hang')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({ widgetId: 'widget-1', currentInputValue: 'initial-token' })

    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.expire(),
    )

    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect(page.locator('#inquiry-form button[type="submit"]')).toHaveText('Sending…')

    const releaseStart = Date.now()
    await page.evaluate(() =>
      (window as unknown as { __turnstileStub: TurnstileStubControl }).__turnstileStub.timeout(),
    )
    await expect.poll(() => submissions, { timeout: 1_000 }).toEqual([{ token: '' }])
    expect(Date.now() - releaseStart).toBeLessThan(200)
    await page.waitForTimeout(200)
    expect(submissions).toHaveLength(1)
  })

  /**
   * 25 Dec 2026: Send pressed while the check runs keeps the form open to typing for up to 8 s. A field
   * emptied or broken meanwhile stopped the send with only `invalid` fired, and nothing took back
   * "Sending…" and the check's line: the list of mistakes stood above a button that looked busy for good.
   */
  for (const { path, sending } of [
    { path: '/contact', sending: 'Sending…' },
    { path: '/ru/contact', sending: 'Отправляем…' },
  ]) {
    test(`a field broken during the check gives the button back, and the corrected form sends once with its token (${path})`, async ({
      page,
    }) => {
      await liftAutomationGate(page)
      await stubTurnstile(page, 'slow', 1500)
      const submissions = await interceptContactSubmit(page)

      await page.goto(path)
      await scriptsHaveRun(page)
      await afterCurtain(page)
      const button = page.locator('#inquiry-form button[type="submit"]')
      const label = (await button.textContent()) ?? ''
      await fillRequiredFields(page)
      await button.click()
      await expect(button).toHaveText(sending)
      await page.fill('#inquiry-form [name="email"]', 'dana@')

      await expect(page.locator('.inquiry-summary')).toBeVisible({ timeout: 5_000 })
      await expect(button).toHaveText(label)
      await expect(button).not.toHaveAttribute('aria-disabled', 'true')
      await expect(page.locator('#inquiry-form .form-progress')).toBeHidden()
      expect(submissions).toHaveLength(0)

      await page.fill('#inquiry-form [name="email"]', 'dana@northfield.example')
      await button.click()
      await expect.poll(() => submissions, { timeout: 5_000 }).toEqual([{ token: 'initial-token' }])
      await page.waitForTimeout(300)
      expect(submissions).toHaveLength(1)
    })
  }

  test('a second Send that finds a mistake ends the wait: nothing goes by itself while the buyer corrects it', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'slow', 2500)
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    const button = page.locator('#inquiry-form button[type="submit"]')
    await fillRequiredFields(page)
    await button.click()
    await page.fill('#inquiry-form [name="email"]', 'dana@')
    // By key: `aria-disabled` makes Playwright's click wait, and a forced one misses while the page
    // still scrolls to the list of mistakes (CI, Firefox, 25 Dec 2026).
    await button.press('Enter')
    await expect(page.locator('.inquiry-summary')).toBeVisible({ timeout: 1_000 })
    await page.fill('#inquiry-form [name="email"]', 'dana@northfield.example')

    await expect
      .poll(() => stubState(page), { timeout: 5_000 })
      .toMatchObject({ currentInputValue: 'initial-token' })
    await page.waitForTimeout(300)
    expect(submissions).toHaveLength(0)
    await button.click()
    await expect.poll(() => submissions).toEqual([{ token: 'initial-token' }])
  })

  test('a mistake found when the 8 s wait runs out does not cost the next Send its robot check', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'slow', 11_000)
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact')
    await scriptsHaveRun(page)
    await afterCurtain(page)
    await fillRequiredFields(page)
    await page.locator('#inquiry-form button[type="submit"]').click()
    await page.fill('#inquiry-form [name="email"]', 'dana@')
    await expect(page.locator('.inquiry-summary')).toBeVisible({ timeout: 10_000 })
    await page.fill('#inquiry-form [name="email"]', 'dana@northfield.example')
    await page.locator('#inquiry-form button[type="submit"]').press('Enter')
    await expect.poll(() => submissions, { timeout: 8_000 }).toEqual([{ token: 'initial-token' }])
  })

  test('resets Turnstile wait and release state when clicking Send another inquiry', async ({
    page,
  }) => {
    await liftAutomationGate(page)
    await stubTurnstile(page, 'sync')
    const submissions = await interceptContactSubmit(page)

    await page.goto('/contact?sent=1#inquiry-done')
    await scriptsHaveRun(page)
    await afterCurtain(page)

    await page.getByRole('link', { name: 'Send another inquiry' }).click()
    await expect(page.locator('#inquiry-form')).toBeVisible()
    await fillRequiredFields(page)

    await expect
      .poll(() => stubState(page))
      .toMatchObject({ widgetId: 'widget-1', currentInputValue: 'initial-token' })

    // Simulate a prior release, then trigger Send another inquiry's inquiry-reset event so a
    // second inquiry on the same page gets a fresh token instead of reusing a spent one.
    await page.evaluate(() => {
      document.getElementById('inquiry-form')?.dispatchEvent(new CustomEvent('inquiry-reset'))
    })
    await expect
      .poll(() => stubState(page))
      .toMatchObject({ resetCalls: ['widget-1'], currentInputValue: 'refreshed-token-1' })

    await page.locator('#inquiry-form button[type="submit"]').click()
    await expect.poll(() => submissions).toEqual([{ token: 'refreshed-token-1' }])
  })
})
