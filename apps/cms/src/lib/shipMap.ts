import { type Box, type LatLon, type PlacedLabel, placeLabels, ROUTES } from './globe'
import type { Locale } from './locale'
import { mapPoint, WORLD_MAP } from './worldMap'

/**
 * The home page's "Where we ship" strip as a flat dotted map WITH route lines (owner, 28 Nov 2026:
 * "Use the flat dotted map at the homepage and 3d globe at contact page. But both need further
 * refinements"). The dotted land stays `public/world-map.svg`; this works out what is drawn over it,
 * in the SVG's own units (`WORLD_MAP`, 256 x 94), so the server draws it and no script is needed.
 *
 * ⚠️ THE SAME DESTINATIONS AS THE CONTACT GLOBE, AND THE SAME NAMES (`ROUTES` in globe.ts): fourteen
 * cities on every inhabited continent, each line labelled with its COUNTRY, never the city (the
 * owner's rule of 29 Sep 2026, widened to countries on 28 Nov 2026). A country with two cities is
 * named once. "Wherever your team is", not a customer list.
 *
 * ⚠️ NO NAME OVERLAPS ANOTHER, THE WORKS' NAME OR A DOT (`placeLabels`, the globe's own placer, with
 * the four corners round a dot tried after its four sides), at the size it is READ: SVG text grows
 * and shrinks with the map, so the names are placed twice, once for the computer's map and once for a
 * phone's, each sized to stay about 11px on screen, and site.css shows the set that fits the map's
 * width (a container query). A name MAY cross a line: every line west of the works runs over Europe,
 * and keeping names off lines left the United Kingdom and the United States unnamed (7 of 13 names
 * placed on a computer's map, 4 on a phone's, measured 28 Nov 2026). site.css draws each name on a
 * halo of the slab's own colour, the cartographer's way, so a line breaks round its letters. A name
 * with no clear place is left out; its line and dot still show. The United States is tried first, so
 * a phone's small map gives up a smaller name instead (it lost the US, 28 Nov 2026). The rough
 * version of 28 Nov (contact-forms session) printed city names over each other; these are the
 * refinements.
 */

/**
 * The label sets: the map width (CSS px) each is sized for, and the narrowest map it is shown on
 * (site.css's `@container` rules), smallest last. The pin and its name keep their CSS size whatever
 * the map's, so they are kept clear at `min`, where they cover the most map (visual audit, 17 Dec
 * 2026: sized for 300px, the phone's set put "UAE" under the pin on a 320px screen's 232px map).
 */
export const SHIP_MAP_LABEL_SETS = [
  /** A computer's or tablet's map, 520px wide and up. */
  { name: 'wide', width: 520, min: 520, fontPx: 11 },
  /** A phone's, 290-519px wide: a 390px screen and up. */
  { name: 'narrow', width: 300, min: 290, fontPx: 10 },
  /** A 320-375px screen's, 232-289px: the phone's names, kept clear of the pin at its true size. */
  { name: 'small', width: 300, min: 232, fontPx: 10 },
] as const

/**
 * The set whose map is too narrow for the works' name AND its arrow: site.css hides the arrow there.
 * With it, "SIALKOT →" ended at the card's edge on a 320px screen (visual audit, 17 Dec 2026); the
 * pin stays the link and says where it goes. Under the pin instead, the name took the room of three
 * countries' names, the United Kingdom's among them.
 */
export const SHIP_MAP_NO_ARROW: ShipMapLabelSet = 'small'

export type ShipMapLabelSet = (typeof SHIP_MAP_LABEL_SETS)[number]['name']

/** IBM Plex Mono's advance (0.6em) plus the labels' tracking, `--tracking-caps-compact` (0.06em). */
const ADVANCE_EM = 0.66
/** The works' name: the same advance plus `--tracking-caps-wide` (0.14em). */
const WORKS_ADVANCE_EM = 0.74
/** What follows the works' name on the page (FactsBento.tsx): its arrow, in the name's own type. */
const WORKS_ARROW = ' →'
/** The pin's dot and its ring, from its centre (site.css: 8px, a 1px outline 3px out), plus 1px. */
const PIN_RING_PX = 9
/** The name tried before the others (see the header). */
const FIRST_NAMED = 'United States'
/** How far a line bows north, as a share of its length. */
const BOW = 0.22

export interface ShipMapRoute {
  /** An SVG path from the works to the destination. */
  d: string
  end: { x: number; y: number }
}

export interface ShipMapDrawing {
  works: { x: number; y: number }
  routes: ShipMapRoute[]
  labels: Record<ShipMapLabelSet, PlacedLabel[]>
  /** The works' own name, right of its pin, per set: kept clear by every other name. */
  worksName: Record<ShipMapLabelSet, PlacedLabel>
  /** Each set's letter size, in the map's units. */
  fontSize: Record<ShipMapLabelSet, number>
}

const round = (n: number) => n.toFixed(2)

/** The map's units for `px` CSS pixels, on a map `width` px wide. */
const units = (px: number, width: number) => (px * WORLD_MAP.width) / width

export function shipMapDrawing(
  worksAt: LatLon,
  locale: Locale,
  worksLabel = locale === 'ru' ? 'Сиалкот' : 'Sialkot',
): ShipMapDrawing {
  const toMap = (place: LatLon) => {
    const share = mapPoint(place)
    return { x: share.x * WORLD_MAP.width, y: share.y * WORLD_MAP.height }
  }
  const works = toMap(worksAt)
  const routes = ROUTES.map((route) => {
    const end = toMap(route.location)
    const length = Math.hypot(end.x - works.x, end.y - works.y)
    // North of both ends, by a share of its length, but never off the map's top edge.
    const control = {
      x: (works.x + end.x) / 2,
      y: Math.max(0, Math.min(works.y, end.y) - length * BOW),
    }
    return {
      d: `M${round(works.x)} ${round(works.y)} Q${round(control.x)} ${round(control.y)} ${round(end.x)} ${round(end.y)}`,
      end,
    }
  })
  const bounds: Box = { x: 0, y: 0, w: WORLD_MAP.width, h: WORLD_MAP.height }
  const labels = {} as Record<ShipMapLabelSet, PlacedLabel[]>
  const worksName = {} as Record<ShipMapLabelSet, PlacedLabel>
  const fontSize = {} as Record<ShipMapLabelSet, number>
  for (const set of SHIP_MAP_LABEL_SETS) {
    const size = units(set.fontPx, set.width)
    const gap = units(6, set.width)
    // An end dot's half-width, with a pixel to spare, at this set's scale.
    const dot = units(3, set.width)
    const measure = (text: string) => ({ w: text.length * size * ADVANCE_EM, h: size * 1.2 })
    // Drawn by site.css at 12px in wide tracking (`.ship-map__name`), whatever the map's width, so
    // measured at the narrowest map the set is shown on, where it covers the most of it.
    const ownSize = units(12, set.min)
    const arrow = set.name === SHIP_MAP_NO_ARROW ? '' : WORKS_ARROW
    const own = {
      w: (worksLabel.length + arrow.length) * ownSize * WORKS_ADVANCE_EM,
      // Its capitals' height, 1em: the line box is 18px, but its letters (no descenders) fill 12.
      h: ownSize,
    }
    // The works' name sits right of its pin, as it always has (12px from the dot's centre).
    const ownX = works.x + units(12, set.min)
    const ownY = works.y - own.h / 2
    worksName[set.name] = {
      text: worksLabel,
      x: ownX,
      y: ownY,
      w: own.w,
      h: own.h,
      textX: ownX,
      textY: ownY + own.h / 2,
    }
    const ring = units(PIN_RING_PX, set.min)
    fontSize[set.name] = size
    const candidates = ROUTES.map((route, i) => {
      const text = locale === 'ru' ? route.country.ru : route.country.en
      const box = measure(text.toUpperCase())
      const first = route.country.en === FIRST_NAMED
      return { text, x: routes[i]?.end.x ?? 0, y: routes[i]?.end.y ?? 0, w: box.w, h: box.h, first }
    })
    labels[set.name] = placeLabels(
      [...candidates.filter((c) => c.first), ...candidates.filter((c) => !c.first)],
      {
        bounds,
        // Clear of the works' name, its pin and every line's end dot; a name may cross a LINE, which
        // breaks round its letters (site.css draws each name on a halo of the slab's colour).
        reserved: [
          worksName[set.name],
          { x: works.x - ring, y: works.y - ring, w: ring * 2, h: ring * 2 },
          ...routes.map(({ end }) => ({ x: end.x - dot, y: end.y - dot, w: dot * 2, h: dot * 2 })),
        ],
        gap,
        corners: true,
      },
    )
  }
  return { works, routes, labels, worksName, fontSize }
}
