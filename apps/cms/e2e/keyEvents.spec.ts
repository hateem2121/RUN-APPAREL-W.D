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
  for (const { path, anchor, name } of [
    { path: '/contact', anchor: 'inquiry-done', name: 'inquiry_sent' },
    { path: '/careers', anchor: 'application-done', name: 'job_application_sent' },
  ]) {
    test(`${path}: the thank-you panel queues "${name}" once, for a visitor who accepted`, async ({
      page,
    }) => {
      await markTrackersStarted(page)
      await page.goto(`${path}?sent=1#${anchor}`)
      await expect(page.locator(`#${anchor}`)).toBeVisible()
      expect(await queuedEvents(page, path)).toEqual([name])
    })

    test(`${path}: nothing is queued for a visitor who has not accepted`, async ({ page }) => {
      await page.goto(`${path}?sent=1#${anchor}`)
      await expect(page.locator(`#${anchor}`)).toBeVisible()
      expect(await queuedEvents(page, path)).toEqual([])
    })
  }

  test('/contact: sent=held does NOT queue "inquiry_sent" even when consented', async ({
    page,
  }) => {
    await markTrackersStarted(page)
    await page.goto('/contact?sent=held&ref=RA-00082#inquiry-done')
    await expect(page.locator('#inquiry-done')).toBeVisible()
    expect(await queuedEvents(page, '/contact')).toEqual([])
  })

  test('a refused form counts nothing', async ({ page }) => {
    await markTrackersStarted(page)
    await page.goto('/careers?error=too-many#application-problem')
    expect(await queuedEvents(page, '/careers')).toEqual([])
  })

  test('/guides/tech-pack-template: ?sent=1 queues "template_downloaded" once with template and stage when consented', async ({
    page,
  }) => {
    await markTrackersStarted(page)
    await page.goto('/guides/tech-pack-template?sent=1#template-problem')
    await expect(page.locator('#template-problem')).toBeVisible()
    expect(await queuedEventEntries(page, '/guides/tech-pack-template')).toEqual([
      {
        name: 'template_downloaded',
        params: { template: 'tech-pack', stage: 'requested' },
      },
    ])
  })

  test('/guides/tech-pack-template: ?sent=1 queues nothing when consent is absent', async ({
    page,
  }) => {
    await page.goto('/guides/tech-pack-template?sent=1#template-problem')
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
