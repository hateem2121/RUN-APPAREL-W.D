import { expect, test } from './offlineMedia'
import { scriptsHaveRun } from './pageReady'

/**
 * Each contact-form field is read once (visual audit, 17 Dec 2026). VoiceOver swiped onto every
 * label as a line of text of its own and then onto its field, which said the same words again: one
 * extra swipe a field, thirteen on the form. The labels are now hidden from screen readers and each
 * field takes its name from its label's words (`ContactPage.tsx` says how).
 *
 * Read from the accessibility tree, the thing VoiceOver reads, two ways: Playwright's snapshot of
 * the form in every engine (no label's words as a line of text of their own; every field named),
 * and in Chromium the browser's own tree through the DevTools protocol, so a name Playwright
 * computes and the browser does not cannot pass.
 */
const FIELDS = [
  'inquiry-name',
  'inquiry-email',
  'inquiry-phone-code',
  'inquiry-phone',
  'inquiry-message',
  'garment-picker-search',
  'inquiry-company',
  'inquiry-country',
  'inquiry-job',
  'inquiry-subject-own',
  'inquiry-product-category',
  'inquiry-target-delivery',
  'inquiry-files',
]

/** A name as its letters: no spaces, no "*", lower case. */
const letters = (text: string) => text.toLowerCase().replace(/[\s*]/g, '')

for (const path of ['/contact', '/ru/contact']) {
  test(`${path}: every field has its name once, on the field, not again as text`, async ({
    page,
    browserName,
  }) => {
    await page.goto(path)
    await scriptsHaveRun(page)
    // The optional fields sit in a closed disclosure: open it, as a buyer adding a company does.
    await page.locator('.inquiry-form__more-summary').click()
    await expect(page.locator('#inquiry-company')).toBeVisible()
    // "Your subject" shows once "Something else" is chosen (the radio without an id).
    await page.locator('label.inquiry-form__answer:has(input[name="subject"]:not([id]))').click()
    await expect(page.locator('#inquiry-subject-own')).toBeVisible()

    // What each field should be called: its label's words, as a sighted reader sees them (the
    // label's text without the * that marks a needed field; the field says "required" itself).
    const expected = await page
      .evaluate((ids) => {
        const words = (id: string) => {
          const label = document.querySelector<HTMLElement>(`label[for="${id}"]`)
          if (!label) return ''
          return label.textContent ?? ''
        }
        return Object.fromEntries(ids.map((id) => [id, words(id)]))
      }, FIELDS)
      .then((all) =>
        // Compared as letters only: the labels are drawn in capitals (CSS), and the engines differ on
        // the spaces between a label's parts (WebKit's "Country Code", Chromium's "5 files,25 MB").
        Object.fromEntries(Object.entries(all).map(([id, text]) => [id, letters(text)])),
      )

    for (const id of FIELDS) {
      expect(expected[id], `#${id} has no label with words`).not.toBe('')
      const pattern = [...(expected[id] ?? '')]
        .map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s*')
      await expect(page.locator(`#${id}`), `#${id}`).toHaveAccessibleName(
        new RegExp(`^\\s*${pattern}\\s*$`, 'i'),
      )
    }

    // No label's words stand in the tree as a line of text of their own.
    const snapshot = await page.locator('form.inquiry-form').ariaSnapshot()
    const textLines = snapshot
      .split('\n')
      .map((line) => /^\s*- text: (.*)$/.exec(line)?.[1]?.trim())
      .filter((line): line is string => Boolean(line))
    const echoed = textLines.filter((line) =>
      Object.values(expected).some((name) => letters(line) === name),
    )
    expect(echoed, 'labels read as text before their fields').toEqual([])

    if (browserName !== 'chromium') return
    // The browser's own names, and no label of these fields left in its tree.
    const cdp = await page.context().newCDPSession(page)
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as {
      nodes: {
        ignored: boolean
        name?: { value?: string }
        role?: { value?: string }
        backendDOMNodeId?: number
      }[]
    }
    for (const id of FIELDS) {
      const { node } = (await cdp.send('DOM.describeNode', {
        objectId: (
          (await cdp.send('Runtime.evaluate', {
            expression: `document.getElementById(${JSON.stringify(id)})`,
          })) as { result: { objectId: string } }
        ).result.objectId,
      })) as { node: { backendNodeId: number } }
      const own = nodes.find((n) => n.backendDOMNodeId === node.backendNodeId)
      expect(own?.ignored, `#${id} is not in Chromium's tree`).toBe(false)
      expect(letters(own?.name?.value ?? ''), `#${id} in Chromium`).toBe(expected[id])
    }
    const candidates = nodes.filter(
      (n) =>
        !n.ignored &&
        (n.role?.value === 'StaticText' || n.role?.value === 'LabelText') &&
        Object.values(expected).includes(letters(n.name?.value ?? '')),
    )
    // Only those inside the form: "Email" may stand in the footer, rightly.
    const inForm: string[] = []
    for (const n of candidates) {
      if (n.backendDOMNodeId === undefined) continue
      const { object } = (await cdp.send('DOM.resolveNode', {
        backendNodeId: n.backendDOMNodeId,
      })) as { object: { objectId: string } }
      const { result } = (await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration:
          'function () { return Boolean(document.querySelector("form.inquiry-form")?.contains(this)) }',
        returnByValue: true,
      })) as { result: { value: boolean } }
      if (result.value) inForm.push(n.name?.value ?? '')
    }
    expect(inForm, 'label words left in Chromium’s tree').toEqual([])
  })
}
