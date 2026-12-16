import { expect, test } from '@playwright/test'

const CASES = [
  {
    lang: 'en',
    path: '/products/n001/wine',
    share: 'Share link',
    copied: 'Link copied',
    print: 'Print spec sheet',
  },
  {
    lang: 'ru',
    path: '/ru/products/n001/wine',
    share: 'Поделиться ссылкой',
    copied: 'Ссылка скопирована',
    print: 'Распечатать спецификацию',
  },
] as const

for (const { lang, path, share, print } of CASES) {
  for (const width of [320, 1280]) {
    test(`share and print buttons are visible without horizontal overflow (${lang}, ${width}px)`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const specRow = page.locator('[data-garment-actions]')
      const contactRow = page.locator('.contact__buttons')
      await expect(specRow.getByRole('button', { name: share })).toBeVisible()
      await expect(specRow.getByRole('button', { name: print })).toBeVisible()
      await expect(contactRow.getByRole('button', { name: share })).toBeVisible()
      await expect(contactRow.getByRole('button', { name: print })).toBeVisible()

      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(sideways, 'horizontal overflow').toBeLessThanOrEqual(0)

      const clipped = await page
        .locator('[data-garment-actions] button, .contact__buttons button')
        .evaluateAll((buttons) =>
          buttons
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => (el.textContent ?? '').trim()),
        )
      expect(clipped, 'button text overflow').toEqual([])
    })
  }
}

test('share copies current URL with live feedback and print hides both button rows on paper', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const copied: string[] = []
    const printed = 0
    ;(window as unknown as { __copied: string[]; __printed: number }).__copied = copied
    ;(window as unknown as { __printed: number }).__printed = printed
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          copied.push(text)
        },
      },
      configurable: true,
    })
    window.print = () => {
      ;(window as unknown as { __printed: number }).__printed += 1
    }
  })

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/products/n001/wine')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const specRow = page.locator('[data-garment-actions]')
  await specRow.getByRole('button', { name: 'Share link' }).click()
  await expect(specRow.getByRole('button', { name: 'Link copied' })).toBeVisible()
  await expect(specRow.locator('[role="status"]')).toHaveText('Link copied')

  const copied = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)
  expect(copied).toEqual([page.url()])

  await specRow.getByRole('button', { name: 'Print spec sheet' }).click()
  const printed = await page.evaluate(() => (window as unknown as { __printed: number }).__printed)
  expect(printed).toBe(1)

  // On paper: beforeprint unmounts the spec-section button row, and @media print hides .contact.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await page.emulateMedia({ media: 'print' })
  await expect(specRow).toHaveCount(0)
  await expect(page.locator('.contact')).toBeHidden()

  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await expect(specRow).toHaveCount(1)
})
