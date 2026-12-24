import type { Page } from '@playwright/test'

/**
 * What a visitor would see broken while scrolling a page: the ruler behind `aboutScroll.spec.ts`.
 *
 * WHY IT EXISTS. On 24 Dec 2026 the owner said the About page "looks broken while scrolling", with every
 * test green: they checked that the hero and the timeline moved as designed, and the design was the
 * fault. This looks at each screen as a visitor does, half a screen at a time, and names four faults:
 *
 * - `empty`: the share of the screen with nothing on it. A cell of 24px counts as filled when the
 *   screenshot changes in it by 40 levels of 255 or it lies on a picture; what is within 48px of a
 *   filled cell counts too, so ordinary margins are not "empty". Measured that day: the home page never
 *   passed 33%, the old About page reached 68%.
 * - `cut`: a line of words that runs past the side of the screen.
 * - `edge`: a line of words that lies across the edge of a picture, half on and half off it.
 * - `over`: a line of words on top of another.
 *
 * The bars that float over every page (the menu bar, a phone's contact bar) are hidden first: they
 * belong to no page, and words pass under them by design.
 */
export type ScreenFaults = {
  y: number
  empty: number
  cut: string[]
  edge: string[]
  over: string[]
  /** Words wholly on a picture, with the class of the element that holds them. */
  onPicture: string[]
}

const CELL = 24
const GROW = 2
const FLOATING =
  '.blueprint{background-image:none!important}' +
  ':is(.notch-shell,.site-action-bar,.consent),:is(.notch-shell,.site-action-bar,.consent) *' +
  '{visibility:hidden!important}'

/** Runs in the page: every line of words on this screen, judged against the pictures and each other. */
function readScreen(cell: number) {
  const width = innerWidth
  const height = innerHeight
  const onPicture = (x: number, y: number) =>
    document.elementsFromPoint(x, y).some((el) => el instanceof HTMLImageElement)
  const faults = { cut: [], edge: [], over: [], onPicture: [] } as Record<
    'cut' | 'edge' | 'over' | 'onPicture',
    string[]
  >
  const lines: { text: string; x: number; y: number; w: number; h: number }[] = []
  const walker = document.createTreeWalker(
    document.querySelector('main') ?? document.body,
    NodeFilter.SHOW_TEXT,
  )
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const holder = node.parentElement
    if (!node.data.trim() || !holder) continue
    if (holder.closest('script, style, noscript, [aria-hidden="true"]')) continue
    if (getComputedStyle(holder).visibility === 'hidden') continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const box of range.getClientRects()) {
      if (box.width < 3 || box.height < 5 || box.bottom <= 2 || box.top >= height - 2) continue
      if (box.right <= 0 || box.left >= width) continue
      const text = node.data.trim().slice(0, 40)
      if (box.left < -1 || box.right > width + 1) {
        faults.cut.push(text)
        continue
      }
      lines.push({ text, x: box.left, y: box.top, w: box.width, h: box.height })
      // Fifteen points over the line; a line partly off the top or foot of the screen has fewer.
      const hits = [0.02, 0.25, 0.5, 0.75, 0.98].flatMap((across) =>
        [0.25, 0.5, 0.75].flatMap((down) => {
          const x = box.left + box.width * across
          const y = box.top + box.height * down
          return x < 0 || y < 0 || x >= width || y >= height ? [] : [onPicture(x, y)]
        }),
      )
      const on = hits.filter(Boolean).length
      if (on > 0 && on < hits.length && hits.length === 15) faults.edge.push(text)
      if (on > 0 && on === hits.length) faults.onPicture.push(`${holder.className}: ${text}`)
    }
  }
  for (const [index, a] of lines.entries()) {
    for (const b of lines.slice(index + 1)) {
      const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      // The letters, not the line box: its top and bottom fifths are leading.
      const down =
        Math.min(a.y + a.h * 0.8, b.y + b.h * 0.8) - Math.max(a.y + a.h * 0.2, b.y + b.h * 0.2)
      if (across > 4 && down > 3) faults.over.push(`${a.text} × ${b.text}`)
    }
  }
  const pictures: boolean[] = []
  for (let y = cell / 2; y < height; y += cell) {
    for (let x = cell / 2; x < width; x += cell) pictures.push(onPicture(x, y))
  }
  return { ...faults, pictures, columns: Math.ceil((width - cell / 2) / cell) }
}

/** Runs in a blank page: the share of the screenshot with nothing on it or near it. */
async function emptyShare({
  shot,
  pictures,
  columns,
  cell,
  grow,
}: {
  shot: string
  pictures: boolean[]
  columns: number
  cell: number
  grow: number
}) {
  const image = new Image()
  image.src = `data:image/png;base64,${shot}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) throw new Error('no canvas')
  pen.drawImage(image, 0, 0)
  const { data, width, height } = pen.getImageData(0, 0, image.width, image.height)
  const filled = pictures.map((onPicture, index) => {
    if (onPicture) return true
    const left = (index % columns) * cell
    const top = Math.floor(index / columns) * cell
    let low = 255
    let high = 0
    for (let y = top; y < Math.min(height, top + cell); y += 2) {
      for (let x = left; x < Math.min(width, left + cell); x += 1) {
        const at = (y * width + x) * 4
        const light =
          0.3 * (data[at] ?? 0) + 0.59 * (data[at + 1] ?? 0) + 0.11 * (data[at + 2] ?? 0)
        low = Math.min(low, light)
        high = Math.max(high, light)
      }
    }
    return high - low >= 40
  })
  const rows = Math.ceil(filled.length / columns)
  let empty = 0
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      let near = false
      for (let r = Math.max(0, row - grow); r <= Math.min(rows - 1, row + grow); r += 1) {
        for (let c = Math.max(0, column - grow); c <= Math.min(columns - 1, column + grow); c += 1)
          near ||= filled[r * columns + c] ?? false
      }
      if (!near) empty += 1
    }
  }
  return empty / (rows * columns)
}

/** Scrolls the page's own part, from the top to its footer, half a screen at a time. */
export async function scrollFaults(page: Page): Promise<ScreenFaults[]> {
  await page.addStyleTag({ content: FLOATING })
  const height = await page.evaluate(() => innerHeight)
  const end = await page.evaluate(() => {
    const footer = document.querySelector('.site-footer')?.getBoundingClientRect().top
    return Math.max(0, Math.round((footer ?? document.body.scrollHeight) + scrollY - innerHeight))
  })
  const lab = await page.context().newPage()
  const screens: ScreenFaults[] = []
  for (let y = 0; ; y = Math.min(end, y + Math.round(height / 2))) {
    await page.evaluate(async (top) => {
      scrollTo({ top, behavior: 'instant' })
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      await frame()
      const here = [...document.images].filter((image) => {
        const box = image.getBoundingClientRect()
        return box.bottom > 0 && box.top < innerHeight && box.width > 0
      })
      await Promise.race([
        Promise.all(here.map((image) => image.decode().catch(() => undefined))),
        new Promise((done) => setTimeout(done, 3000)),
      ])
      await frame()
      await frame()
    }, y)
    const { pictures, columns, ...faults } = await page.evaluate(readScreen, CELL)
    const shot = (await page.screenshot({ scale: 'css' })).toString('base64')
    const empty = await lab.evaluate(emptyShare, {
      shot,
      pictures,
      columns,
      cell: CELL,
      grow: GROW,
    })
    screens.push({ y, empty: Math.round(empty * 100), ...faults })
    if (y >= end) break
  }
  await lab.close()
  return screens
}
