import { expect, type Page, test } from './offlineMedia'

/**
 * The owner's two form key events in Google Analytics: `inquiry_sent` (contact) and
 * `job_application_sent` (careers).
 *
 * ⚠️ WHY A NAMED EVENT, NOT A RULE ON THE PAGE'S ADDRESS (measured on the live site, 2026-10-07).
 * Both key events were Analytics rules matching a page_view whose address contains `?sent=1`. A
 * test application from a browser that had accepted cookies sent ONE page_view, 9.3 s after the
 * page started, with `dl=https://wear-run.com/careers`: the thank-you panel tidies `?sent=1` out of
 * the address at `load` (InquiryOutcome.tsx), and Google's script reads the address only when it
 * arrives, later. The rule could never match, which is why `inquiry_sent` had counted nothing in 90
 * days. A named event queued when the panel shows keeps its name however late the script loads.
 *
 * These pages run under webdriver, where the consent banner starts nothing, so each test marks the
 * trackers started itself (as `consent.test.ts` does) and reads Google's queue; nothing is sent.
 */

/**
 * Every `['event', name]` in Google's queue, once the panel's own script has run.
 *
 * ⚠️ READ AFTER THE TIDY, NOT AT `load` (1 Dec 2026, issue #542). The thank-you panel is the
 * server's, so it shows before the page's scripts run, and the event is queued by the same call
 * that tidies `?sent=1` out of the address (`useArrival` in InquiryOutcome.tsx and
 * ApplicationOutcome.tsx). Read at `load`, a busy CI runner found the queue still empty: the two
 * "queues once" tests needed their retry in 6 CI runs each between 29 Nov and 1 Dec, and the
 * "nothing is queued" tests could pass without the script having run at all. The tidied address is
 * that call's own mark, so waiting for it waits for the thing, on any machine.
 */
async function queuedEvents(page: Page, path: string): Promise<string[]> {
  const tidied =
    path === '/careers' ? 'apply' : path.startsWith('/guides/') ? 'template-download' : 'inquiry'
  await expect(page, "the panel's script never tidied the address").toHaveURL(
    new RegExp(`${path}#${tidied}$`),
  )
  return page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'event')
      .map((args) => String(args[1])),
  )
}

async function queuedEventEntries(
  page: Page,
  path: string,
): Promise<Array<{ name: string; params: Record<string, unknown> | undefined }>> {
  const tidied =
    path === '/careers' ? 'apply' : path.startsWith('/guides/') ? 'template-download' : 'inquiry'
  await expect(page, "the panel's script never tidied the address").toHaveURL(
    new RegExp(`${path}#${tidied}$`),
  )
  return page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'event')
      .map((args) => ({
        name: String(args[1]),
        params: args[2] as Record<string, unknown> | undefined,
      })),
  )
}

const markTrackersStarted = (page: Page) =>
  page.addInitScript(() => {
    ;(window as unknown as { runTrackersStarted: boolean }).runTrackersStarted = true
  })

test.describe('the forms tell Google Analytics a buyer or an applicant got through', () => {
  test('/careers: the thank-you panel queues "job_application_sent" once, for a visitor who accepted', async ({
    page,
  }) => {
    await markTrackersStarted(page)
    await page.goto('/careers?sent=1#application-done')
    await expect(page.locator('#application-done')).toBeVisible()
    expect(await queuedEvents(page, '/careers')).toEqual(['job_application_sent'])
  })

  test('/careers: nothing is queued for a visitor who has not accepted', async ({ page }) => {
    await page.goto('/careers?sent=1#application-done')
    await expect(page.locator('#application-done')).toBeVisible()
    expect(await queuedEvents(page, '/careers')).toEqual([])
  })

  test('/contact: direct visit to ?sent=1 without a valid proof queues zero lead events even when consented', async ({
    page,
  }) => {
    await markTrackersStarted(page)
    await page.goto('/contact?sent=1#inquiry-done')
    await expect(page.locator('#inquiry-done')).toBeVisible()
    expect(await queuedEvents(page, '/contact')).toEqual([])
  })

  test('/contact: a verified submission with a valid proof queues "inquiry_sent" once when consented and strips sent and proof', async ({
    page,
  }) => {
    const res = await page.request.post('/contact/submit', {
      headers: {
        'x-form-progress': '1',
        'cf-connecting-ip': '198.51.100.71',
      },
      multipart: {
        name: 'Key Event Buyer',
        email: 'buyer@clubco.example',
        phoneCode: '44',
        phone: '7700 900123',
        message: 'Checking verified inquiry event.',
      },
    })
    expect(res.status()).toBe(200)
    const { to } = (await res.json()) as { to: string }
    const target = new URL(to, 'http://localhost')
    expect(target.searchParams.get('sent')).toBe('1')
    expect(target.searchParams.get('proof')).toBeTruthy()

    await markTrackersStarted(page)
    await page.goto(to)
    await expect(page.locator('#inquiry-done')).toBeVisible()
    expect(await queuedEvents(page, '/contact')).toEqual(['inquiry_sent'])
  })

  test('/contact: a verified submission queues nothing when consent is absent', async ({
    page,
  }) => {
    const res = await page.request.post('/contact/submit', {
      headers: {
        'x-form-progress': '1',
        'cf-connecting-ip': '198.51.100.72',
      },
      multipart: {
        name: 'Unconsented Buyer',
        email: 'unconsented@clubco.example',
        phoneCode: '44',
        phone: '7700 900124',
        message: 'Checking unconsented verified inquiry.',
      },
    })
    expect(res.status()).toBe(200)
    const { to } = (await res.json()) as { to: string }

    await page.goto(to)
    await expect(page.locator('#inquiry-done')).toBeVisible()
    expect(await queuedEvents(page, '/contact')).toEqual([])
  })

  test('a refused form counts nothing', async ({ page }) => {
    await markTrackersStarted(page)
    await page.goto('/careers?error=too-many#application-problem')
    expect(await queuedEvents(page, '/careers')).toEqual([])
  })

  test('/guides/tech-pack-template: direct visit to ?sent=1 without a valid proof queues zero lead events even when consented', async ({
    page,
  }) => {
    await markTrackersStarted(page)
    await page.goto('/guides/tech-pack-template?sent=1#template-problem')
    await expect(page.locator('#template-problem')).toBeVisible()
    expect(await queuedEvents(page, '/guides/tech-pack-template')).toEqual([])
  })

  test('/guides/tech-pack-template: a verified submission with a valid proof queues "template_downloaded" once with template and stage when consented', async ({
    page,
  }) => {
    const res = await page.request.post('/guides/tech-pack-template/download', {
      headers: {
        'x-form-progress': '1',
        'cf-connecting-ip': '198.51.100.73',
      },
      multipart: {
        name: 'Template Buyer',
        email: 'template@clubco.example',
        company: 'Club Co',
        country: 'Canada',
      },
    })
    expect(res.status()).toBe(200)
    const { to } = (await res.json()) as { to: string }
    const target = new URL(to, 'http://localhost')
    expect(target.searchParams.get('sent')).toBe('1')
    expect(target.searchParams.get('proof')).toBeTruthy()

    await markTrackersStarted(page)
    await page.goto(to)
    await expect(page.locator('#template-problem')).toBeVisible()
    expect(await queuedEventEntries(page, '/guides/tech-pack-template')).toEqual([
      {
        name: 'template_downloaded',
        params: { template: 'tech-pack', stage: 'requested' },
      },
    ])
  })

  test('/guides/tech-pack-template: a verified submission queues nothing when consent is absent', async ({
    page,
  }) => {
    const res = await page.request.post('/guides/tech-pack-template/download', {
      headers: {
        'x-form-progress': '1',
        'cf-connecting-ip': '198.51.100.74',
      },
      multipart: {
        name: 'Unconsented Template Buyer',
        email: 'unconsented-template@clubco.example',
        company: 'Club Co',
        country: 'Canada',
      },
    })
    expect(res.status()).toBe(200)
    const { to } = (await res.json()) as { to: string }

    await page.goto(to)
    await expect(page.locator('#template-problem')).toBeVisible()
    expect(await queuedEvents(page, '/guides/tech-pack-template')).toEqual([])
  })

  test('/guides/tech-pack-template: a refused template request (?error=too-many) queues nothing', async ({
    page,
  }) => {
    await markTrackersStarted(page)
    await page.goto('/guides/tech-pack-template?error=too-many#template-problem')
    await expect(page.locator('#template-problem')).toBeVisible()
    expect(await queuedEvents(page, '/guides/tech-pack-template')).toEqual([])
  })
})
