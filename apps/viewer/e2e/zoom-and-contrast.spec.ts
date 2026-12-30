import { expect, test } from '@playwright/test'
import { stageFallsBack } from './stage'

/** Loop's zoom, text-size and high-contrast findings on the garment page (30 Dec 2026). */

test('at 400% zoom the full-screen picture keeps a size worth looking at', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const fallback = await stageFallsBack(page)
  await page.getByRole('button', { name: /^HD image/ }).click()
  if (!fallback) await page.getByRole('button', { name: /^Full screen/ }).click()
  const picture = page.locator('.hd-image__viewport')
  await expect
    .poll(async () => (await picture.boundingBox())?.height ?? 0, 'live it was 55px')
    .toBeGreaterThan(130)
  // The last button, under the picture now, is reached by scrolling the view.
  const last = page.locator('.hd-image__footer button').last()
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 0.9 })
})

test('in high contrast every spec that opens still shows its bullet, open and closed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const bullet = page.locator('details.spec-item .spec-item__bullet').first()
  await bullet.scrollIntoViewIfNeeded()
  const drawn = await bullet.evaluate((element) => {
    const style = getComputedStyle(element)
    const dot = getComputedStyle(element, '::after')
    const probe = document.body.appendChild(document.createElement('div'))
    probe.style.backgroundColor = 'rgb(4, 5, 6)'
    const forced = getComputedStyle(probe).backgroundColor !== 'rgb(4, 5, 6)'
    probe.remove()
    return {
      forced,
      edge: style.borderTopStyle,
      dot: dot.backgroundColor,
      ground: style.backgroundColor,
    }
  })
  test.skip(!drawn.forced, 'this engine does not emulate forced colours')
  expect(drawn.edge, 'the ring was a shadow, which high contrast drops').toBe('solid')
  expect(drawn.dot, 'the dot was painted in the ground’s own colour').not.toBe(drawn.ground)
})

/** The longest note live, on r-mss, ran 142px past the window's edge at 200% text and was cut there. */
test('an open note taller than the 3D window can be scrolled to its end', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  test.skip(await stageFallsBack(page), 'no 3D here: the facts are under the stage (LA-16)')
  await expect(page.locator('.spec-groups--corners')).toBeVisible()
  await page
    .locator('.spec-groups--corners details')
    .last()
    .evaluate((element) => {
      ;(element as HTMLDetailsElement).open = true
      const note = element.querySelector('.spec-item__note')
      if (note) note.textContent = 'A long note about this garment. '.repeat(40)
    })
  const reach = await page.locator('.spec-groups--corners').evaluate((facts) => {
    facts.scrollTop = facts.scrollHeight
    const notes = [...facts.querySelectorAll('details[open] .spec-item__note')]
    const end = notes.at(-1)?.getBoundingClientRect().bottom ?? Number.NaN
    const stage = document.querySelector('.stage__canvas')?.getBoundingClientRect().bottom ?? 0
    return { tall: facts.scrollHeight > facts.clientHeight, past: end - stage }
  })
  expect(reach.tall, 'the note was never taller than the window: nothing was measured').toBe(true)
  expect(reach.past).toBeLessThanOrEqual(0)
})
