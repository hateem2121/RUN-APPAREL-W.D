/**
 * The menu bar's opening and closing, read FRAME BY FRAME (owner's job of 24 Dec 2026, D63).
 *
 * Both apps' browser suites use it (apps/cms/e2e/menuMotion.spec.ts, apps/viewer/e2e/menuMotion.spec.ts),
 * and so did the readings of the live site before and after, so all of them are one method.
 *
 * ⚠️ THE CLOCK IS STOPPED AND MOVED BY HAND, 8 ms at a time, in ONE task: every running transition is
 * paused and given its `currentTime`, so no timer and no slow machine can fall between two readings.
 * Real frames were tried first: on a busy Mac they came 16 to 80 ms apart and missed the fault.
 *
 * ⚠️ THE EDGES ARE FOUND BY HIT-TESTING, not by reading `clip-path`: a point is on the panel only if
 * the browser would give it the tap, which is what a visitor sees and presses.
 */

/** Runs inside the page. Opens or closes the menu and returns what each frame shows. */
export function sweepMenu({ opening, step = 8, end = 520 }) {
  const menu = document.getElementById('site-menu')
  const bar = document.querySelector('.notch')
  const shell = document.querySelector('.notch-shell')

  const onPanel = (x, y) => menu.contains(document.elementFromPoint(x, y))
  /** The furthest point from `from` towards `to` that is still on the panel. */
  const edge = (from, to, at) => {
    if (!onPanel(...at(from))) return from
    let [inside, outside] = [from, to]
    while (Math.abs(outside - inside) > 0.25) {
      const middle = (inside + outside) / 2
      if (onPanel(...at(middle))) inside = middle
      else outside = middle
    }
    return inside
  }
  const textLeft = (element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return range.getBoundingClientRect().left
  }
  const name = document.querySelector('.notch__wordmark')
  const read = (t) => {
    const b = bar.getBoundingClientRect()
    const m = menu.getBoundingClientRect()
    const style = getComputedStyle(menu)
    const drawn = m.height > 0
    const middle = b.left + b.width / 2
    const under = b.bottom + 3
    const foot = drawn ? edge(b.bottom + 0.5, m.bottom + 2, (y) => [middle, y]) : b.bottom
    const depth = Math.max(0, foot - b.bottom)
    return {
      t,
      width: b.width,
      height: b.height,
      depth,
      seen: drawn && style.visibility === 'visible' && Number(style.opacity) > 0.02,
      join: drawn ? m.top - b.bottom : 0,
      // Under a round corner of the bar, where only a panel standing out from the shape can be.
      feet: drawn && depth < 14 && onPanel(b.left + 1.5, b.bottom + 0.5),
      column: depth > 6 ? textLeft(menu.children[0]) - textLeft(name) : null,
      left: depth > 6 ? edge(middle, b.left - 40, (x) => [x, under]) - b.left : null,
      right: depth > 6 ? b.right - edge(middle, b.right + 40, (x) => [x, under]) : null,
      rows: [...menu.children].map((row) => ({
        drawn: row.offsetHeight > 0,
        height: row.offsetHeight,
        lit: Number(getComputedStyle(row).opacity),
      })),
    }
  }
  /** The bar's own transitions; a scroll-driven one keeps the scroll's clock, not ours. */
  const running = () =>
    document
      .getAnimations()
      .filter(
        (a) => !(a.timeline && 'source' in a.timeline) && shell.contains(a.effect?.target ?? null),
      )

  const before = read(-1)
  if (opening) menu.showPopover()
  else menu.hidePopover()
  const animations = running()
  for (const animation of animations) animation.pause()
  const frames = []
  for (let t = 0; t <= end; t += step) {
    for (const animation of animations) animation.currentTime = t
    frames.push(read(t))
  }
  for (const animation of animations) animation.finish()
  return { before, frames, after: read(end + step) }
}

const px = (value) => Math.round(value * 10) / 10

/** What is wrong with a sweep, as sentences. Empty means one shape, moving one way. */
export function menuMotionFaults({ before, frames, after }, { opening }) {
  const faults = []
  const say = (text) => faults.push(text)
  const sign = opening ? 1 : -1
  const open = opening ? after : before
  const travel = Math.abs(after.width - before.width)

  const widest = frames.reduce((a, b) => (b.width > a.width ? b : a))
  if (widest.width > open.width + 0.5) {
    say(`at ${widest.t}ms the bar is ${px(widest.width)}px wide; open it is ${px(open.width)}px`)
  }
  let last = before
  for (const frame of frames) {
    if (sign * (frame.width - last.width) < -0.5) {
      say(`at ${frame.t}ms the bar turns back: ${px(last.width)}px, then ${px(frame.width)}px`)
      break
    }
    last = frame
  }
  // One frame at 120 Hz is 8ms: a bar that is there in one step was never seen to move.
  last = before
  for (const frame of frames) {
    if (travel > 20 && Math.abs(frame.width - last.width) > travel * 0.45) {
      say(
        `at ${frame.t}ms the bar jumps from ${px(last.width)} to ${px(frame.width)}px in one step`,
      )
      break
    }
    last = frame
  }
  last = before
  for (const frame of frames) {
    if (Math.abs(frame.height - last.height) > 3) {
      say(`at ${frame.t}ms the bar's height jumps from ${px(last.height)} to ${px(frame.height)}px`)
      break
    }
    last = frame
  }

  const between = frames.filter((f) => f.depth > 6 && f.depth < open.depth - 6)
  if (between.length < 3) say('the panel is never seen part way between the bar and its full depth')
  for (const frame of frames) {
    if (!frame.seen) continue
    const gone = open.rows.findIndex((row, i) => row.drawn && !frame.rows[i]?.drawn)
    if (gone >= 0) {
      say(`at ${frame.t}ms row ${gone + 1} is gone while the panel is still drawn`)
      break
    }
    const changed = open.rows.findIndex(
      (row, i) => Math.abs(row.height - frame.rows[i].height) > 0.5,
    )
    if (changed >= 0) {
      say(
        `at ${frame.t}ms row ${changed + 1} is ${frame.rows[changed].height}px tall, not ${open.rows[changed].height}`,
      )
      break
    }
  }
  const apart = frames.find(
    (f) => f.left !== null && Math.max(Math.abs(f.left), Math.abs(f.right)) > 1.5,
  )
  if (apart) {
    say(
      `at ${apart.t}ms the panel's sides are ${px(apart.left)} and ${px(apart.right)}px off the bar's`,
    )
  }
  const feet = frames.find((f) => f.feet)
  if (feet) say(`at ${feet.t}ms the panel's corners stand out under the bar's round ones`)
  const astray = frames.find((f) => f.column !== null && Math.abs(f.column) > 1.5)
  if (astray)
    say(`at ${astray.t}ms the first row starts ${px(astray.column)}px from the name's edge`)
  const gap = frames.find((f) => f.depth > 6 && (f.join > 0.1 || f.join < -1.6))
  if (gap) say(`at ${gap.t}ms the panel starts ${px(gap.join)}px from the bar's foot`)

  if (opening) {
    const full = frames.find((f) => f.depth >= open.depth * 0.98)?.t ?? Number.POSITIVE_INFINITY
    const lit = frames.find((f) => f.rows.every((row) => !row.drawn || row.lit > 0.98))?.t
    if (lit === undefined) say('a row never lights up')
    else if (lit > full + 40) say(`the last row lands at ${lit}ms, after the panel (${full}ms)`)
  }
  return faults
}
