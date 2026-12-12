import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * The yarn guide's converter (2026-12-04), in English and Russian, in a real browser. Its own file so
 * WebKit runs it too (`playwright.config.ts`, the `webkit` project's list): the other guide tools live
 * in `templateDownload.spec.ts`, which that list leaves out.
 *
 * The figures are ASTM D2260's own example (30 tex is 19.7 cotton count) and rows of the guide's two
 * tables, worked outside the code (`guideTools.test.ts`). What would have to break for these to fail:
 * the tool missing from the guide, a unit chip not switching the sum (planted 2026-12-04: the chips'
 * `onChange` emptied, and every test here failed on "Clicking the checkbox did not change its state"),
 * a wrong factor, or an error not reaching the visitor.
 */

test.describe('the yarn count converter', () => {
  test('gives ASTM’s example and a row of the guide’s denier table', async ({ page }) => {
    await page.goto('/guides/yarn-count-and-denier#yarn-count-converter')
    await scriptsHaveRun(page)
    const tool = page.locator('#yarn-count-converter')
    await expect(tool.getByRole('heading', { name: 'Yarn count converter' })).toBeVisible()
    await tool.getByLabel('Yarn count in tex').fill('30')
    await expect(tool.locator('output')).toHaveText(
      '30 tex is 300.0 dtex, 270.0 denier, 19.7 Ne and 33.3 Nm.',
    )
    await tool.getByRole('radio', { name: 'Denier' }).check()
    await tool.getByLabel('Yarn count in denier').fill('150')
    await expect(tool.locator('output')).toHaveText(
      '150 denier is 16.67 tex, 166.7 dtex, 35.4 Ne and 60.0 Nm.',
    )
  })

  test('says what is wrong with a count of 0, on the box itself', async ({ page }) => {
    await page.goto('/guides/yarn-count-and-denier#yarn-count-converter')
    await scriptsHaveRun(page)
    const tool = page.locator('#yarn-count-converter')
    await tool.getByRole('radio', { name: 'Denier' }).check()
    const box = tool.getByLabel('Yarn count in denier')
    await box.fill('0')
    await expect(tool.locator('#yarn-error')).toBeVisible()
    await expect(tool.locator('#yarn-error')).toHaveText('The yarn count must be more than 0.')
    await expect(box).toHaveAttribute('aria-invalid', 'true')
    await expect(box).toHaveAttribute('aria-describedby', 'yarn-hint yarn-error')
    // NEGATIVE CONTROL: a good count clears the error and its marks.
    await box.fill('150')
    await expect(tool.locator('#yarn-error')).toBeHidden()
    await expect(box).not.toHaveAttribute('aria-invalid', 'true')
  })

  test('speaks Russian on the Russian guide, with the same figures', async ({ page }) => {
    await page.goto('/ru/guides/yarn-count-and-denier#yarn-count-converter')
    await scriptsHaveRun(page)
    const tool = page.locator('#yarn-count-converter')
    await expect(tool.getByRole('heading', { name: 'Конвертер номера пряжи' })).toBeVisible()
    await tool.getByRole('radio', { name: 'Хлопковый номер (Ne)' }).check()
    await tool.getByLabel('Номер пряжи в Ne').fill('20')
    await expect(tool.locator('output')).toHaveText(
      '20 Ne — это 29,53 текс, 295,3 дтекс, 265,7 денье и 33,9 Nm.',
    )
  })
})
