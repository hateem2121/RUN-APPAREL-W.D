/**
 * The contact page's globe, minus the browser: the parts that can be proved without a GPU.
 *
 * ⚠️ THE WORKS' COORDINATES COME FROM THE CMS AND ARE NEVER DEFAULTED. `worksCoordinates` is
 * one of the seven claim fields that carry no default on purpose (`projectFooter()`), so a
 * blank or unreadable value means NO globe and the plain address — never a hard-coded
 * Sialkot that could drift from what the owner typed.
 */

export type LatLon = [number, number]

/**
 * `"32.41° N · 74.46° E"` → `[32.41, 74.46]`; south and west come out negative. The letters
 * are required and must be in latitude-then-longitude order: a bare pair of numbers could be
 * either way round, and a globe pinned to the wrong ocean is worse than no globe.
 */
export function parseCoordinates(value: string): LatLon | null {
  const match =
    /^\s*(\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])\s*[·,;]?\s*(\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])\s*$/i.exec(
      value,
    )
  if (!match) return null
  const lat =
    Number.parseFloat(match[1] as string) * ((match[2] as string).toUpperCase() === 'S' ? -1 : 1)
  const lon =
    Number.parseFloat(match[3] as string) * ((match[4] as string).toUpperCase() === 'W' ? -1 : 1)
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return [lat, lon]
}

export interface Route {
  /** The city the line lands on. Never printed: the country is (owner, 28 Nov 2026). */
  name: string
  location: LatLon
  /** What the end of the line is labelled with, in the page's language. */
  country: { en: string; ru: string }
}

/**
 * Where the lines land: fourteen big cities on every inhabited continent, each labelled with its
 * COUNTRY.
 *
 * ⚠️ THIS IS "WHEREVER YOUR TEAM IS", NOT A CUSTOMER LIST (owner, 2026-09-29: "customers can be
 * new and from anywhere"; `SHIPS_TO` reads "Worldwide — wherever your team is."). Until 28 Nov
 * 2026 no name was printed at all. The audit of that day found the lines "stop in mid-air with no
 * named destinations", and the owner chose country names ("Country names can also work"): a line
 * lands somewhere a visitor recognises, and no city reads as a named customer. Two cities in one
 * country carry the name once (`placeLabels` keeps the first).
 */
export const ROUTES: readonly Route[] = [
  {
    name: 'London',
    location: [51.51, -0.13],
    country: { en: 'United Kingdom', ru: 'Великобритания' },
  },
  { name: 'Berlin', location: [52.52, 13.41], country: { en: 'Germany', ru: 'Германия' } },
  { name: 'Stockholm', location: [59.33, 18.07], country: { en: 'Sweden', ru: 'Швеция' } },
  { name: 'New York', location: [40.71, -74.01], country: { en: 'United States', ru: 'США' } },
  { name: 'Toronto', location: [43.65, -79.38], country: { en: 'Canada', ru: 'Канада' } },
  { name: 'Los Angeles', location: [34.05, -118.24], country: { en: 'United States', ru: 'США' } },
  { name: 'Mexico City', location: [19.43, -99.13], country: { en: 'Mexico', ru: 'Мексика' } },
  { name: 'São Paulo', location: [-23.55, -46.63], country: { en: 'Brazil', ru: 'Бразилия' } },
  { name: 'Johannesburg', location: [-26.2, 28.05], country: { en: 'South Africa', ru: 'ЮАР' } },
  { name: 'Dubai', location: [25.2, 55.27], country: { en: 'UAE', ru: 'ОАЭ' } },
  { name: 'Singapore', location: [1.35, 103.82], country: { en: 'Singapore', ru: 'Сингапур' } },
  { name: 'Tokyo', location: [35.68, 139.69], country: { en: 'Japan', ru: 'Япония' } },
  { name: 'Sydney', location: [-33.87, 151.21], country: { en: 'Australia', ru: 'Австралия' } },
  {
    name: 'Auckland',
    location: [-36.85, 174.76],
    country: { en: 'New Zealand', ru: 'Новая Зеландия' },
  },
]

/**
 * "Get directions": to the company's own Google listing, by name and address.
 *
 * ⚠️ NOT TO THE COORDINATES (polish X24, the owner's answer Q49, 2026-10-03). The link went to the
 * CMS's `worksCoordinates`, "32.41° N · 74.46° E", rounded to two places: about half a kilometre
 * from the pin of the company's Google listing, "RUN APPAREL (PVT) LTD" at 32.4140092, 74.4567305
 * (read 2026-10-05). Google's directions link (Maps URLs: `dir`, `api=1`, a `destination` that is
 * a place's name or address; documentation of 28 September 2026) resolves the listing's name and
 * address to the listing itself, checked on 2026-10-05 with exactly this text: "Your location to
 * RUN APPAREL (PVT) LTD". With no name, the address alone.
 */
export function directionsUrl(name: string, address: string): string {
  const destination = name ? `${name}, ${address}` : address
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
}

/*
 * ---------------------------------------------------------------------------------------------
 * THE GLOBE'S GEOMETRY (rebuilt 28 Nov 2026, the owner's pick of the audit's two options).
 *
 * The globe is drawn by the page on a 2D canvas, as an orthographic view of a unit sphere: x to
 * the right, y up, z towards the viewer. Everything below is plain arithmetic, proved in
 * `globe.test.ts` without a browser; `ContactGlobe.tsx` only paints what these return.
 * ---------------------------------------------------------------------------------------------
 */

export type Vec3 = [number, number, number]

/** Which point of the planet faces the viewer, in degrees. */
export interface View {
  lat: number
  lon: number
}

const RAD = Math.PI / 180

/** A place as a point on the unit sphere (0° N 0° E faces +z). */
export function unitVector([lat, lon]: LatLon): Vec3 {
  return [
    Math.cos(lat * RAD) * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
    Math.cos(lat * RAD) * Math.cos(lon * RAD),
  ]
}

/**
 * Builds a rotator for one `view`, precomputing its four trig terms once instead of eight times
 * per point across the ~9,393 dots, route samples, endpoints and pin drawn in a single frame.
 */
export function createViewRotator(view: View): (point: Vec3) => Vec3 {
  const l = -view.lon * RAD
  const p = view.lat * RAD
  const cosL = Math.cos(l)
  const sinL = Math.sin(l)
  const cosP = Math.cos(p)
  const sinP = Math.sin(p)
  return ([x, y, z]: Vec3): Vec3 => {
    const x1 = x * cosL + z * sinL
    const z1 = -x * sinL + z * cosL
    return [x1, y * cosP - z1 * sinP, y * sinP + z1 * cosP]
  }
}

/** Turns the planet so `view` faces the viewer: the result's z is how far a point faces them. */
export function rotateToView(point: Vec3, view: View): Vec3 {
  return createViewRotator(view)(point)
}

/**
 * Where the globe rests: the works a little right of and above the middle, so Europe and Africa
 * have the room on the left and Japan stays on the near side (measured on the 28 Nov mock-ups).
 */
export function homeView(works: LatLon): View {
  return { lat: works[0] - 8, lon: works[1] - 14 }
}

/**
 * ⚠️ A DRAG CANNOT TAKE THE WORKS TO THE RIM (audit, 28 Nov 2026: "after a drag the Sialkot marker
 * sits at the rim"). A visitor may turn the planet 55° either way and tip it a little; turned the
 * full 55°, the pin sits at most sin 55° = 0.82 of the radius from the middle, never on the rim.
 * After they let go it eases home, unless they asked for less motion.
 */
export const DRAG_LIMIT = { lon: 55, latUp: 25, latDown: 20 } as const

export function clampView(view: View, home: View): View {
  return {
    lon: Math.min(home.lon + DRAG_LIMIT.lon, Math.max(home.lon - DRAG_LIMIT.lon, view.lon)),
    lat: Math.min(home.lat + DRAG_LIMIT.latUp, Math.max(home.lat - DRAG_LIMIT.latDown, view.lat)),
  }
}

/**
 * The line from `a` to `b`: the shorter way round the planet (a great circle), lifted off the
 * ground in the middle by a little, more for a longer flight. `steps + 1` points, |p| >= 1.
 *
 * ⚠️ LOW ON PURPOSE (audit, 28 Nov 2026: "lines poke past the rim"). cobe's arcs rose 0.1 of the
 * radius whatever their length; these rise 0.02 plus 0.05 at most, and `isVisible` cuts each one
 * at the rim, so no line shows against the paper beside the ball.
 */
export function routePath(a: Vec3, b: Vec3, steps = 64): Vec3[] {
  const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const angle = Math.acos(cos)
  const sin = Math.sin(angle)
  const lift = 0.02 + 0.05 * (angle / Math.PI)
  const points: Vec3[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    // Two places a whisker apart (or the same place) have no circle between them: a straight line.
    const ka = sin < 1e-6 ? 1 - t : Math.sin((1 - t) * angle) / sin
    const kb = sin < 1e-6 ? t : Math.sin(t * angle) / sin
    const h = 1 + lift * Math.sin(Math.PI * t)
    points.push([
      (ka * a[0] + kb * b[0]) * h,
      (ka * a[1] + kb * b[1]) * h,
      (ka * a[2] + kb * b[2]) * h,
    ])
  }
  return points
}

/**
 * Is a turned point drawn? Only on the near side AND inside the ball's outline. The second half is
 * the fix for lines showing past the rim: a lifted point just behind the horizon is geometrically
 * in view, but drawn there it reads as a line hanging off the planet.
 */
export function isVisible([x, y, z]: Vec3): boolean {
  return z >= 0 && x * x + y * y < 0.995
}

/**
 * The land, as dots evenly spread over the sphere (a Fibonacci lattice: every dot has the same
 * room, so nothing bunches or smears towards the edge, the audit's "dots smear near the edge").
 * `landShare` says how much of a place is land; over a half makes a dot. The Arctic band and
 * Antarctica, which the mask draws as solid land, are left out, as on the home page's strip.
 */
export function landDots(
  samples: number,
  landShare: (lat: number, lon: number) => number,
): LatLon[] {
  const golden = Math.PI * (3 - Math.sqrt(5))
  const dots: LatLon[] = []
  for (let i = 0; i < samples; i++) {
    const y = 1 - (i / (samples - 1)) * 2
    const lat = Math.asin(y) / RAD
    if (lat < -58 || lat > 80) continue
    const lon = (((((i * golden) / RAD) % 360) + 540) % 360) - 180
    if (landShare(lat, lon) > 0.5) dots.push([lat, lon])
  }
  return dots
}

/**
 * How much of line `index` (of `total`) is drawn `elapsed` ms in, 0 to 1. Each line grows from the
 * works over `grow` ms, one starting after another, and the last finishes at `duration`
 * (`--showpiece`). With no duration (reduced motion, automation) every line is whole.
 */
export function routeShare(
  index: number,
  total: number,
  elapsed: number,
  duration: number,
): number {
  if (duration <= 0 || total <= 0) return 1
  const grow = Math.min(600, duration / 2)
  const stagger = total > 1 ? (duration - grow) / (total - 1) : 0
  return Math.min(1, Math.max(0, (elapsed - index * stagger) / grow))
}

/** A box on the canvas, in CSS pixels. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface LabelCandidate {
  /** What it says; the same text twice (two US cities) is placed once. */
  text: string
  /** The dot it belongs to. */
  x: number
  y: number
  /** The text's measured size. */
  w: number
  h: number
}

export interface PlacedLabel extends Box {
  text: string
  /** Where the text starts, for `fillText` with a middle baseline. */
  textX: number
  textY: number
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** Does the segment p→q cross box `r`? (Liang–Barsky clipping.) */
function segmentHitsBox(p: [number, number], q: [number, number], r: Box): boolean {
  let t0 = 0
  let t1 = 1
  const dx = q[0] - p[0]
  const dy = q[1] - p[1]
  const sides: [number, number][] = [
    [-dx, p[0] - r.x],
    [dx, r.x + r.w - p[0]],
    [-dy, p[1] - r.y],
    [dy, r.y + r.h - p[1]],
  ]
  for (const [pp, qq] of sides) {
    if (pp === 0) {
      if (qq < 0) return false
      continue
    }
    const t = qq / pp
    if (pp < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return false
  }
  return true
}

/**
 * ⚠️ NO TWO NAMES OVERLAP AND NONE SITS ON A LINE (owner, 28 Nov 2026: "Country names, no
 * clashes"). Each name tries four places round its dot (right, left, above, below) and takes the
 * first that is inside `bounds`, clear of every name already placed, clear of `reserved` (the
 * works' own name) and crossed by no line in `lines`. A name with no clear place is left out; its
 * dot and line still show. Names are tried in the order given, so put the ones that matter first.
 */
export function placeLabels(
  candidates: readonly LabelCandidate[],
  options: {
    bounds: Box
    reserved?: readonly Box[]
    lines?: readonly (readonly [number, number][])[]
    gap?: number
    /**
     * Also try the four corners round the dot, after the four sides: the home page's flat map
     * (`lib/shipMap.ts`), where seven cities crowd Europe and North America. Off for the globe.
     */
    corners?: boolean
  },
): PlacedLabel[] {
  const gap = options.gap ?? 6
  const placed: PlacedLabel[] = []
  const taken: Box[] = [...(options.reserved ?? [])]
  const seen = new Set<string>()
  const { bounds } = options
  for (const c of candidates) {
    if (seen.has(c.text)) continue
    const spots: PlacedLabel[] = [
      {
        text: c.text,
        x: c.x + gap,
        y: c.y - c.h / 2,
        w: c.w,
        h: c.h,
        textX: c.x + gap,
        textY: c.y,
      },
      {
        text: c.text,
        x: c.x - gap - c.w,
        y: c.y - c.h / 2,
        w: c.w,
        h: c.h,
        textX: c.x - gap - c.w,
        textY: c.y,
      },
      {
        text: c.text,
        x: c.x - c.w / 2,
        y: c.y - gap - c.h,
        w: c.w,
        h: c.h,
        textX: c.x - c.w / 2,
        textY: c.y - gap - c.h / 2,
      },
      {
        text: c.text,
        x: c.x - c.w / 2,
        y: c.y + gap,
        w: c.w,
        h: c.h,
        textX: c.x - c.w / 2,
        textY: c.y + gap + c.h / 2,
      },
    ]
    if (options.corners) {
      for (const [dx, dy] of [
        [1, -1],
        [1, 1],
        [-1, -1],
        [-1, 1],
      ] as const) {
        const x = dx > 0 ? c.x + gap * 0.7 : c.x - gap * 0.7 - c.w
        const y = dy > 0 ? c.y + gap * 0.7 : c.y - gap * 0.7 - c.h
        spots.push({ text: c.text, x, y, w: c.w, h: c.h, textX: x, textY: y + c.h / 2 })
      }
    }
    const spot = spots.find(
      (s) =>
        s.x >= bounds.x &&
        s.y >= bounds.y &&
        s.x + s.w <= bounds.x + bounds.w &&
        s.y + s.h <= bounds.y + bounds.h &&
        !taken.some((t) => overlaps(s, t)) &&
        !(options.lines ?? []).some((line) =>
          line.some(
            (point, i) => i > 0 && segmentHitsBox(line[i - 1] as [number, number], point, s),
          ),
        ),
    )
    if (!spot) continue
    seen.add(c.text)
    placed.push(spot)
    taken.push(spot)
  }
  return placed
}
