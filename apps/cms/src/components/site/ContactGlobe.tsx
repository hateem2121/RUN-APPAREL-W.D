'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  type Box,
  clampView,
  createViewRotator,
  directionsUrl,
  homeView,
  isVisible,
  type LatLon,
  type LabelCandidate,
  landDots,
  parseCoordinates,
  placeLabels,
  ROUTES,
  routePath,
  routeShare,
  unitVector,
  type Vec3,
  type View,
} from '../../lib/globe'
import { useLocale } from '../../lib/i18n/uiClient'
import { cssTimeMs } from '../../lib/cssTime'
import { landShare } from '../../lib/landMask'

/**
 * Sialkot on a globe, with lines running out to countries on every continent (owner, 2026-09-29:
 * "customers can be new and from anywhere").
 *
 * ⚠️ REBUILT 28 NOV 2026, THE OWNER'S PICK. The audit of that day found the cobe globe "made by a
 * complete beginner" (the owner's words): lines that stopped in mid-air with no named end, lines
 * poking past the rim, the works' pin left at the rim after a drag, a flat cream ball in a white
 * halo, and dots smearing towards the edge. Two rough versions were built side by side, this globe
 * and a flat dotted map, and the owner chose the globe for this page with four refinements:
 * country names that never clash, lines that draw in and then rest, a softer ball with finer land,
 * and a phone layout with names large enough to read. So the page now draws the globe itself on a
 * 2D canvas; every rule of its geometry is in `lib/globe.ts`, proved there without a browser.
 * No library, no WebGL (so no GPU can refuse it), no map tiles, fonts, cookies or storage: the
 * privacy notice and the CSP are untouched.
 *
 * ⚠️ THE SERVER MARKUP IS THE WHOLE ANSWER; THE CANVAS IS DECORATION ON TOP. The address, the
 * coordinates as text and the directions link are rendered on the server and stay when scripting
 * is off or the coordinates are blank or unreadable. The canvas is `aria-hidden`: the country
 * names on it are a picture of "wherever your team is", not information a screen reader lacks.
 * With no coordinates in the CMS there is no globe at all, never a Sialkot hard-coded here.
 *
 * ⚠️ IT DRAWS IN, THEN RESTS. The first time it is seen, the lines grow from the works one after
 * another across `--showpiece`, the pin pulses three times (4.8 s, under WCAG 2.2.2's five), and
 * then nothing moves and the frame loop stops. A drag turns it within `DRAG_LIMIT`; let go, and it
 * eases home after a moment. Under reduced motion it is one finished frame, and a drag turns it and
 * leaves it (DESIGN.md §5: "a hard stop, not a slowdown"). `navigator.webdriver` does the same, as
 * `CountUp` and the cursor do; `e2e/globe.spec.ts` lifts the flag to watch it move.
 *
 * ⚠️ IT ONLY WORKS WHILE SEEN. Nothing is built until it is within half a screen, and the loop runs
 * only while the canvas is on screen and the tab is visible.
 */

/** Points tried on the sphere; about 8,700 land on land. Finer than cobe's 16,000 (2,900 on land). */
const SAMPLES = 30000
/** The ball's radius as a share of the square: the CSS disc behind it is the same (site.css). */
const BALL = 0.4
const PULSES = 3
const PULSE_MS = 1600
const DRAG_PER_PIXEL = 0.3
const TILT_PER_PIXEL = 0.25
const RETURN_AFTER_MS = 1200

interface Colours {
  text: string
  muted: string
  wash: string
  raised: string
  line: string
  accent: string
}

/** A token, resolved by the browser to a real colour for the CURRENT theme (`light-dark()` and all). */
function readColours(probe: HTMLElement): Colours {
  const read = (token: string) => {
    probe.style.color = `var(${token})`
    return getComputedStyle(probe).color
  }
  return {
    text: read('--text'),
    muted: read('--muted'),
    wash: read('--wash'),
    raised: read('--raised'),
    line: read('--line-control'),
    accent: read('--dimension'),
  }
}

interface Route {
  label: string
  at: Vec3
  path: Vec3[]
}

/** Draws the globe on `canvas` until the returned function is called. */
function startGlobe(
  works: LatLon,
  town: string,
  ru: boolean,
  canvas: HTMLCanvasElement,
  holder: HTMLElement,
): (() => void) | null {
  const context = canvas.getContext('2d')
  if (!context) return null
  const ctx: CanvasRenderingContext2D = context
  const still = navigator.webdriver || matchMedia('(prefers-reduced-motion: reduce)').matches
  const probe = document.createElement('span')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.display = 'none'
  holder.appendChild(probe)

  // ⚠️ The served stylesheet writes "1.4s": read with parseFloat (until 10 Dec 2026) it was 1.4, and
  // the routes drew in 1.4ms on the live site. `cssTimeMs` reads the unit (lib/cssTime.ts).
  const drawIn = still
    ? 0
    : cssTimeMs(getComputedStyle(document.documentElement).getPropertyValue('--showpiece'), 1400)
  const worksAt = unitVector(works)
  const land = landDots(SAMPLES, landShare).map(unitVector)
  const routes: Route[] = ROUTES.map((route) => {
    const at = unitVector(route.location)
    return { label: ru ? route.country.ru : route.country.en, at, path: routePath(worksAt, at) }
  })
  const home = homeView(works)
  const fontFamily = getComputedStyle(holder).getPropertyValue('--font-mono') || 'monospace'
  const worksName = town.toUpperCase()

  let colours = readColours(probe)
  let view: View = { ...home }
  let size = 0
  let ratio = 1
  let started: number | null = null
  let visible = false
  let raf = 0
  let last = 0
  let dragging = false
  let dirty = false
  let dragX = 0
  let dragY = 0
  let releasedAt: number | null = null
  let gone = false
  let lastPin = ''
  let lastLabelsKey = ''

  /*
   * The land is the heavy part (thousands of dots) and changes only when the view, the size or the
   * theme does, so it is drawn once into a canvas of its own and copied in each frame.
   */
  const landLayer = document.createElement('canvas')
  let landKey = ''

  const resize = () => {
    ratio = Math.min(window.devicePixelRatio || 1, 2)
    size = Math.max(1, Math.round(holder.clientWidth))
    canvas.width = Math.round(size * ratio)
    canvas.height = Math.round(size * ratio)
    landLayer.width = canvas.width
    landLayer.height = canvas.height
    landKey = ''
  }

  const drawLand = (R: number, c: number, rotate: (point: Vec3) => Vec3) => {
    const key = `${view.lat.toFixed(3)},${view.lon.toFixed(3)},${size},${colours.text},${colours.wash}`
    if (key === landKey) return
    landKey = key
    const g = landLayer.getContext('2d')
    if (!g) return
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.clearRect(0, 0, size, size)
    /*
     * ⚠️ THE BALL IS LIT, NOT FLAT, AND HAS NO HALO (audit, 28 Nov 2026: "flat cream ball with a
     * white halo"). The token ground, raised where the light falls on the upper left, a faint ink
     * shade towards the rim, and a hairline edge in the control line's colour.
     */
    const light = g.createRadialGradient(
      c - R * 0.4,
      c - R * 0.45,
      0,
      c - R * 0.1,
      c - R * 0.1,
      R * 1.1,
    )
    light.addColorStop(0, colours.raised)
    light.addColorStop(0.3, colours.wash)
    light.addColorStop(1, colours.wash)
    g.beginPath()
    g.arc(c, c, R, 0, Math.PI * 2)
    g.fillStyle = light
    g.fill()
    const shade = g.createRadialGradient(c, c, R * 0.72, c, c, R)
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)')
    shade.addColorStop(1, colours.text)
    g.globalAlpha = 0.07
    g.fillStyle = shade
    g.fill()
    g.globalAlpha = 0.5
    g.lineWidth = 1
    g.strokeStyle = colours.line
    g.stroke()
    // Land: round dots, smaller and fainter towards the rim, so none smears (audit, 28 Nov 2026).
    g.fillStyle = colours.text
    const scale = size / 520
    for (const dot of land) {
      const [x, y, z] = rotate(dot)
      if (z <= 0.02) continue
      g.globalAlpha = 0.14 + 0.46 * Math.min(1, z / 0.5)
      g.beginPath()
      g.arc(c + x * R, c - y * R, Math.max(0.45, 0.9 * Math.sqrt(z) * scale), 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
  }

  /** One frame. Returns true while something is still moving by itself. */
  const paint = (now: number): boolean => {
    const R = size * BALL
    const c = size / 2
    const scale = size / 520
    const rotate = createViewRotator(view)
    drawLand(R, c, rotate)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(landLayer, 0, 0)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)

    const elapsed = started === null ? 0 : now - started
    const project = (p: Vec3): [number, number] => [c + p[0] * R, c - p[1] * R]

    // The lines, each cut wherever it goes behind the ball or past its rim (`isVisible`).
    ctx.strokeStyle = colours.accent
    ctx.lineWidth = Math.max(1, 1.4 * scale)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const drawnLines: [number, number][][] = []
    const ends: LabelCandidate[] = []
    let drawing = false
    routes.forEach((route, index) => {
      const share = routeShare(index, routes.length, elapsed, drawIn)
      if (share < 1) drawing = true
      if (share <= 0) return
      const lastPoint = Math.round(share * (route.path.length - 1))
      let run: [number, number][] = []
      const runs: [number, number][][] = []
      for (let k = 0; k <= lastPoint; k++) {
        const turned = rotate(route.path[k] as Vec3)
        if (!isVisible(turned)) {
          if (run.length > 1) runs.push(run)
          run = []
          continue
        }
        run.push(project(turned))
      }
      if (run.length > 1) runs.push(run)
      ctx.globalAlpha = 0.85
      for (const points of runs) {
        ctx.beginPath()
        for (const [i, [x, y]] of points.entries()) {
          if (i) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
        }
        ctx.stroke()
        drawnLines.push(points)
      }
      ctx.globalAlpha = 1
      if (share >= 1) {
        const end = rotate(route.at)
        if (end[2] > 0.08) {
          const [x, y] = project(end)
          ctx.globalAlpha = Math.min(1, end[2] / 0.3)
          ctx.fillStyle = colours.accent
          ctx.beginPath()
          ctx.arc(x, y, Math.max(2, 2.4 * scale), 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = 1
          ends.push({ text: route.label, x, y, w: 0, h: 0 })
        }
      }
    })

    // The works: a filled pin, a ring that pulses a few times and stops, and the town's name.
    const pin = rotate(worksAt)
    const [px, py] = project(pin)
    const pinRadius = Math.max(3.5, 4.5 * scale)
    const pulse = still || started === null ? 1 : elapsed / (PULSES * PULSE_MS)
    if (pulse < 1) {
      const t = (elapsed % PULSE_MS) / PULSE_MS
      ctx.strokeStyle = colours.accent
      ctx.lineWidth = 1.2
      ctx.globalAlpha = 0.6 * (1 - t)
      ctx.beginPath()
      ctx.arc(px, py, pinRadius + 14 * t * Math.max(scale, 0.7), 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = colours.accent
    ctx.beginPath()
    ctx.arc(px, py, pinRadius, 0, Math.PI * 2)
    ctx.fill()

    // ⚠️ NAMES STAY READABLE ON A PHONE (owner, 28 Nov 2026): never under 10px however small.
    const labelSize = Math.max(10, Math.round(11 * scale))
    const worksSize = Math.max(11, Math.round(12 * scale))
    ctx.textBaseline = 'middle'
    ctx.font = `600 ${worksSize}px ${fontFamily}`
    const pinBox: Box = { x: px - pinRadius, y: py - pinRadius, w: pinRadius * 2, h: pinRadius * 2 }
    const bounds: Box = { x: 2, y: 2, w: size - 4, h: size - 4 }
    /*
     * The town's name takes the first of its four places that no line crosses; lines leave the pin
     * in every direction, so when none is clear it sits below and to the right, as it always did.
     */
    const worksCandidate = {
      text: worksName,
      x: px,
      y: py,
      w: ctx.measureText(worksName).width,
      h: worksSize + 4,
    }
    const worksPlaced = placeLabels([worksCandidate], {
      bounds,
      reserved: [pinBox],
      lines: drawnLines,
      gap: 10,
    })[0] ?? {
      ...worksCandidate,
      x: px + 10,
      y: py + 8,
      textX: px + 10,
      textY: py + 8 + worksCandidate.h / 2,
    }
    /*
     * Every name sits on a thin halo of the ball's own colour, as a printed map's names do, so a
     * line passing behind one never runs through its letters.
     */
    const write = (text: string, x: number, y: number, colour: string) => {
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = colours.wash
      ctx.strokeText(text, x, y)
      ctx.fillStyle = colour
      ctx.fillText(text, x, y)
    }
    if (worksName) write(worksName, worksPlaced.textX, worksPlaced.textY, colours.text)
    ctx.font = `${labelSize}px ${fontFamily}`
    for (const end of ends) {
      end.text = end.text.toUpperCase()
      end.w = ctx.measureText(end.text).width
      end.h = labelSize + 4
    }
    const placed = placeLabels(ends, {
      bounds,
      reserved: [worksPlaced, pinBox],
      lines: drawnLines,
    })
    for (const label of placed) write(label.text, label.textX, label.textY, colours.muted)

    const returning =
      !still &&
      !dragging &&
      releasedAt !== null &&
      (Math.abs(view.lon - home.lon) > 0.05 || Math.abs(view.lat - home.lat) > 0.05)

    // Read by `e2e/globe.spec.ts`: where the pin is, and every name's box, in shares of the square.
    // Skip DOM writes while dragging and skip `JSON.stringify` while routes or return easing move.
    if (!dragging) {
      const nextPin = `${(px / size).toFixed(3)},${(py / size).toFixed(3)}`
      if (nextPin !== lastPin) {
        lastPin = nextPin
        holder.dataset.pin = nextPin
      }
      if (!drawing && !returning) {
        const labelsKey = `${view.lat.toFixed(3)},${view.lon.toFixed(3)},${size}`
        if (labelsKey !== lastLabelsKey) {
          lastLabelsKey = labelsKey
          holder.dataset.labels = JSON.stringify(
            [{ ...worksPlaced, text: worksName }, ...placed].map((b) => ({
              text: b.text,
              x: +(b.x / size).toFixed(4),
              y: +(b.y / size).toFixed(4),
              w: +(b.w / size).toFixed(4),
              h: +(b.h / size).toFixed(4),
            })),
          )
        }
      }
    }

    return drawing || pulse < 1 || returning
  }

  const frame = (now: number) => {
    raf = 0
    const pending = dirty
    dirty = false
    if (gone || document.hidden || (!visible && !pending)) return
    if (started === null && visible) started = now
    const dt = last ? Math.min(now - last, 64) : 16
    last = now
    // After a drag, a moment's pause, then home (never under reduced motion: `still`).
    if (!still && !dragging && releasedAt !== null && now - releasedAt > RETURN_AFTER_MS) {
      const k = 1 - Math.exp(-dt / 260)
      view = {
        lat: view.lat + (home.lat - view.lat) * k,
        lon: view.lon + (home.lon - view.lon) * k,
      }
      if (Math.abs(view.lon - home.lon) < 0.05 && Math.abs(view.lat - home.lat) < 0.05) {
        view = { ...home }
        releasedAt = null
      }
    }
    if ((paint(now) && visible) || dirty) raf = requestAnimationFrame(frame)
  }
  const kick = () => {
    if (gone || raf || !visible || document.hidden) return
    last = 0
    raf = requestAnimationFrame(frame)
  }
  const scheduleDragFrame = () => {
    if (gone || raf || document.hidden) return
    last = 0
    raf = requestAnimationFrame(frame)
  }

  const observer = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting)
    if (visible) kick()
  })
  observer.observe(holder)
  document.addEventListener('visibilitychange', kick)

  const repaint = () => {
    if (raf) return
    paint(performance.now())
  }
  const retheme = () => {
    colours = readColours(probe)
    landKey = ''
    repaint()
  }
  const themeWatch = new MutationObserver(retheme)
  themeWatch.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
  const scheme = matchMedia('(prefers-color-scheme: dark)')
  scheme.addEventListener('change', retheme)

  const sizeWatch = new ResizeObserver(() => {
    if (Math.max(1, Math.round(holder.clientWidth)) === size) return
    resize()
    repaint()
  })
  sizeWatch.observe(holder)

  const down = (event: PointerEvent) => {
    dragging = true
    releasedAt = null
    dragX = event.clientX
    dragY = event.clientY
    canvas.setPointerCapture?.(event.pointerId)
    holder.dataset.dragging = 'true'
  }
  const move = (event: PointerEvent) => {
    if (!dragging) return
    view = clampView(
      {
        lon: view.lon - (event.clientX - dragX) * DRAG_PER_PIXEL,
        lat: view.lat + (event.clientY - dragY) * TILT_PER_PIXEL,
      },
      home,
    )
    dragX = event.clientX
    dragY = event.clientY
    dirty = true
    scheduleDragFrame()
  }
  const up = () => {
    if (!dragging) return
    dragging = false
    releasedAt = performance.now()
    delete holder.dataset.dragging
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    dirty = false
    if (paint(releasedAt)) kick()
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  resize()
  paint(performance.now())
  // The first frame is on the canvas: the land, the ball and, when still, every line and name.
  holder.dataset.globe = 'ready'

  return () => {
    gone = true
    if (raf) cancelAnimationFrame(raf)
    observer.disconnect()
    themeWatch.disconnect()
    sizeWatch.disconnect()
    scheme.removeEventListener('change', retheme)
    document.removeEventListener('visibilitychange', kick)
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', up)
    canvas.removeEventListener('pointercancel', up)
    delete holder.dataset.globe
    delete holder.dataset.pin
    delete holder.dataset.labels
    probe.remove()
  }
}

export function ContactGlobe({
  coordinates,
  address,
  name = '',
}: {
  coordinates: string
  address: string
  /** The company's name as its Google listing carries it: the directions' destination. */
  name?: string
}) {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const ru = useLocale() === 'ru'
  const works = useMemo<LatLon | null>(() => parseCoordinates(coordinates), [coordinates])
  // The street on a line of its own, the town and country under it, as a letter is addressed.
  const [street, ...town] = address.split(', ')
  const townName = town[0] ?? ''
  const [live, setLive] = useState(false)
  const [near, setNear] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  // Decide once, after mount, whether the picture can exist at all: it needs the coordinates.
  useEffect(() => {
    if (works) setLive(true)
  }, [works])

  /*
   * ⚠️ NOTHING IS BUILT UNTIL THE GLOBE IS WITHIN HALF A SCREEN (2026-09-29). Built at page load,
   * the old globe was one long task (175 ms on the reference phone profile, e2e/perfBudgets.spec.ts
   * PF-04) landing while a visitor at the top of /contact was typing their name. The globe is the
   * page's last section, so on arrival it is screens away.
   */
  useEffect(() => {
    if (!live || near) return
    const element = root.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setNear(true)
      },
      { rootMargin: '50% 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [live, near])

  useEffect(() => {
    if (!live || !near || !works) return
    const element = canvas.current
    const holder = stage.current
    if (!element || !holder) return
    const teardown = startGlobe(works, townName, ru, element, holder)
    if (!teardown) setLive(false)
    return () => teardown?.()
  }, [live, near, works, townName, ru])

  return (
    <div className="contact-globe" ref={root}>
      <div className="contact-globe__copy">
        <address className="contact-globe__address">
          <span className="contact-globe__street">{street}</span>
          {/* A space between the lines, so a copy or a screen reader does not run them together. */}{' '}
          {town.length > 0 ? <span>{town.join(', ')}</span> : null}
        </address>
        {works ? <p className="contact-globe__coords">{coordinates}</p> : null}
        <a
          className="btn btn--ghost contact-globe__link"
          href={directionsUrl(name, address)}
          rel="noopener"
        >
          {ru ? 'Как добраться' : 'Get directions'} <span aria-hidden="true">↗</span>
        </a>
      </div>
      {live ? (
        <div className="contact-globe__stage" ref={stage}>
          {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus; the rule assumes it does because it carries pointer handlers. */}
          <canvas ref={canvas} className="contact-globe__canvas" aria-hidden="true" />
        </div>
      ) : null}
    </div>
  )
}
