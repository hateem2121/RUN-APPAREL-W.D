import { describe, expect, it, vi } from 'vitest'
import {
  clampView,
  createViewRotator,
  DRAG_LIMIT,
  directionsUrl,
  homeView,
  isVisible,
  type LatLon,
  landDots,
  parseCoordinates,
  placeLabels,
  ROUTES,
  rotateToView,
  routePath,
  routeShare,
  unitVector,
} from './globe'
import { landShare } from './landMask'

describe('parseCoordinates', () => {
  it('reads the CMS field the way the footer prints it', () => {
    expect(parseCoordinates('32.41° N · 74.46° E')).toEqual([32.41, 74.46])
  })
  it('turns south and west negative', () => {
    expect(parseCoordinates('32.41 S · 74.46 W')).toEqual([-32.41, -74.46])
  })
  it('tolerates a comma, a bare space and no degree sign', () => {
    expect(parseCoordinates('32.41 N, 74.46 E')).toEqual([32.41, 74.46])
    expect(parseCoordinates('32.41°N 74.46°E')).toEqual([32.41, 74.46])
  })
  it('returns null for a blank or unreadable field', () => {
    expect(parseCoordinates('')).toBeNull()
    expect(parseCoordinates('   ')).toBeNull()
    expect(parseCoordinates('nonsense')).toBeNull()
    expect(parseCoordinates('32.41° N')).toBeNull()
  })
  it('returns null for a value the planet cannot have', () => {
    expect(parseCoordinates('91.00° N · 74.46° E')).toBeNull()
    expect(parseCoordinates('32.41° N · 180.5° E')).toBeNull()
  })
  it('does not accept the letters in the wrong order', () => {
    // A longitude with a N/S letter would be a typo; refuse rather than guess.
    expect(parseCoordinates('32.41° E · 74.46° N')).toBeNull()
  })
})

describe('ROUTES', () => {
  const continents: Record<string, string[]> = {
    Europe: ['London', 'Berlin', 'Stockholm'],
    'North America': ['New York', 'Toronto', 'Los Angeles', 'Mexico City'],
    'South America': ['São Paulo'],
    Oceania: ['Sydney', 'Auckland'],
    Africa: ['Johannesburg'],
    Asia: ['Dubai', 'Tokyo', 'Singapore'],
  }
  it('reaches many places, not four regions', () => {
    expect(ROUTES.length).toBeGreaterThanOrEqual(10)
    expect(ROUTES.length).toBeLessThanOrEqual(14)
  })
  it('has at least one destination on every inhabited continent', () => {
    const names = new Set(ROUTES.map((route) => route.name))
    for (const [continent, cities] of Object.entries(continents)) {
      expect(
        cities.some((city) => names.has(city)),
        continent,
      ).toBe(true)
    }
  })
  it('has valid, distinct coordinates and unique names', () => {
    expect(new Set(ROUTES.map((r) => r.name)).size).toBe(ROUTES.length)
    expect(new Set(ROUTES.map((r) => r.location.join())).size).toBe(ROUTES.length)
    for (const { location } of ROUTES) {
      expect(Math.abs(location[0])).toBeLessThanOrEqual(90)
      expect(Math.abs(location[1])).toBeLessThanOrEqual(180)
    }
  })
  it('spreads over both hemispheres', () => {
    expect(ROUTES.some((r) => r.location[0] < 0)).toBe(true)
    expect(ROUTES.some((r) => r.location[1] < 0)).toBe(true)
    expect(ROUTES.some((r) => r.location[1] > 100)).toBe(true)
  })
})

describe('directionsUrl', () => {
  it('asks Google for directions to the listing, by its name and address (polish X24)', () => {
    // Exactly the text checked against Google on 2026-10-05: it resolves to the listing.
    expect(
      directionsUrl('RUN APPAREL (PVT) LTD', '13 Km Daska Road, Sialkot, 51040, Pakistan'),
    ).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=RUN%20APPAREL%20(PVT)%20LTD%2C%2013%20Km%20Daska%20Road%2C%20Sialkot%2C%2051040%2C%20Pakistan',
    )
  })
  it('falls back to the address alone when there is no name', () => {
    expect(directionsUrl('', '13 Km Daska Road, Sialkot, 51040, Pakistan')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=13%20Km%20Daska%20Road%2C%20Sialkot%2C%2051040%2C%20Pakistan',
    )
  })
})

describe('ROUTES carry country names (owner, 28 Nov 2026)', () => {
  it('names a country in both languages for every line, never a city', () => {
    for (const route of ROUTES) {
      expect(route.country.en.length, route.name).toBeGreaterThan(0)
      expect(route.country.ru.length, route.name).toBeGreaterThan(0)
      // A city-state is its own country; every other line names the country, not the city.
      if (route.name !== 'Singapore') expect(route.country.en).not.toBe(route.name)
    }
  })
  it('writes the Russian names in Cyrillic', () => {
    for (const route of ROUTES) expect(route.country.ru, route.name).toMatch(/^[А-Яа-яЁё\s-]+$/)
  })
})

const WORKS: LatLon = [32.41, 74.46]
const len = (v: number[]) => Math.hypot(...v)

describe('the turned sphere', () => {
  it('puts the place a view names in the middle, facing the viewer', () => {
    const [x, y, z] = rotateToView(unitVector(WORKS), { lat: WORKS[0], lon: WORKS[1] })
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(0)
    expect(z).toBeCloseTo(1)
  })
  it('turns east to the right and north up (a mirrored planet would pass a length check)', () => {
    const view = { lat: 0, lon: 0 }
    expect(rotateToView(unitVector([0, 30]), view)[0]).toBeGreaterThan(0)
    expect(rotateToView(unitVector([30, 0]), view)[1]).toBeGreaterThan(0)
    // The far side of the planet faces away.
    expect(rotateToView(unitVector([0, 180]), view)[2]).toBeCloseTo(-1)
  })
  it('rests with the works on the near side, a little right of and above the middle', () => {
    const [x, y, z] = rotateToView(unitVector(WORKS), homeView(WORKS))
    expect(z).toBeGreaterThan(0.9)
    expect(x).toBeGreaterThan(0)
    expect(y).toBeGreaterThan(0)
  })
  it('createViewRotator matches rotateToView across representative views and points', () => {
    const views = [
      { lat: 0, lon: 0 },
      { lat: WORKS[0], lon: WORKS[1] },
      homeView(WORKS),
      { lat: -36.85, lon: 174.76 },
      { lat: 51.51, lon: -118.24 },
    ]
    const points = [
      unitVector(WORKS),
      unitVector([0, 0]),
      unitVector([0, 30]),
      unitVector([30, 0]),
      unitVector([0, 180]),
      unitVector([-36.85, 174.76]),
      ...ROUTES.map((route) => unitVector(route.location)),
    ]
    for (const view of views) {
      const rotate = createViewRotator(view)
      for (const point of points) {
        const actual = rotate(point)
        const expected = rotateToView(point, view)
        expect(actual[0]).toBeCloseTo(expected[0], 12)
        expect(actual[1]).toBeCloseTo(expected[1], 12)
        expect(actual[2]).toBeCloseTo(expected[2], 12)
      }
    }
  })
  it('createViewRotator calls Math.sin and Math.cos at most four times across 9,393 points', () => {
    const worksAt = unitVector(WORKS)
    const points = [
      ...landDots(30000, landShare).map(unitVector),
      ...ROUTES.flatMap((route) => routePath(worksAt, unitVector(route.location))),
      ...ROUTES.map((route) => unitVector(route.location)),
      worksAt,
    ]
    expect(points.length).toBeGreaterThanOrEqual(9393)
    const sinSpy = vi.spyOn(Math, 'sin')
    const cosSpy = vi.spyOn(Math, 'cos')
    try {
      const rotate = createViewRotator(homeView(WORKS))
      for (const point of points) rotate(point)
      expect(sinSpy.mock.calls.length + cosSpy.mock.calls.length).toBeLessThanOrEqual(4)
    } finally {
      sinSpy.mockRestore()
      cosSpy.mockRestore()
    }
  })
})

describe('clampView: a drag cannot take the works to the rim (audit 28 Nov)', () => {
  const home = homeView(WORKS)
  it('holds a long drag at the limit, either way', () => {
    expect(clampView({ lat: home.lat, lon: home.lon + 400 }, home).lon).toBe(
      home.lon + DRAG_LIMIT.lon,
    )
    expect(clampView({ lat: home.lat, lon: home.lon - 400 }, home).lon).toBe(
      home.lon - DRAG_LIMIT.lon,
    )
    expect(clampView({ lat: 90, lon: home.lon }, home).lat).toBe(home.lat + DRAG_LIMIT.latUp)
    expect(clampView({ lat: -90, lon: home.lon }, home).lat).toBe(home.lat - DRAG_LIMIT.latDown)
  })
  it('at the furthest a drag goes, the works stay well inside the outline', () => {
    for (const lon of [home.lon - DRAG_LIMIT.lon, home.lon + DRAG_LIMIT.lon]) {
      for (const lat of [home.lat - DRAG_LIMIT.latDown, home.lat + DRAG_LIMIT.latUp]) {
        const [x, y, z] = rotateToView(unitVector(WORKS), clampView({ lat, lon }, home))
        expect(z, `${lat}, ${lon}`).toBeGreaterThan(0.25)
        expect(Math.hypot(x, y), `${lat}, ${lon}`).toBeLessThan(0.97)
      }
    }
  })
  it('CONTROL: without the clamp, the same drag does put the works on the rim', () => {
    const [, , z] = rotateToView(unitVector(WORKS), { lat: home.lat, lon: home.lon + 110 })
    expect(z).toBeLessThan(0.25)
  })
})

describe('routePath', () => {
  const a = unitVector(WORKS)
  const b = unitVector([51.51, -0.13])
  const path = routePath(a, b, 32)
  it('starts at the works and lands on the place', () => {
    expect(path).toHaveLength(33)
    for (const [i, end] of [
      [0, a],
      [32, b],
    ] as const) {
      expect(path[i]?.[0]).toBeCloseTo(end[0])
      expect(path[i]?.[1]).toBeCloseTo(end[1])
      expect(path[i]?.[2]).toBeCloseTo(end[2])
    }
  })
  it('stays low: never more than 0.07 of the radius off the ground', () => {
    const far = routePath(a, unitVector([-36.85, 174.76]))
    for (const p of [...path, ...far]) {
      expect(len(p)).toBeGreaterThanOrEqual(0.999)
      expect(len(p)).toBeLessThanOrEqual(1.07)
    }
  })
  it('copes with two places on the same spot', () => {
    for (const p of routePath(a, a, 4)) expect(len(p)).toBeGreaterThan(0.99)
  })
})

describe('isVisible: only the near side, inside the outline', () => {
  it('draws the near side and hides the far side', () => {
    expect(isVisible([0, 0, 1])).toBe(true)
    expect(isVisible([0, 0, -1])).toBe(false)
  })
  it('hides a lifted point that would show past the rim (audit 28 Nov: "lines poke past the rim")', () => {
    expect(isVisible([1.03, 0, 0.01])).toBe(false)
    expect(isVisible([0, -1.02, 0.05])).toBe(false)
  })
})

describe('landDots', () => {
  const dots = landDots(30000, landShare)
  it('lands on land and leaves the open sea empty', () => {
    expect(dots.length).toBeGreaterThan(6000)
    expect(dots.length).toBeLessThan(12000)
    const near = (place: LatLon, within: number) =>
      dots.some(
        ([lat, lon]) => Math.abs(lat - place[0]) < within && Math.abs(lon - place[1]) < within,
      )
    // Sialkot, central Africa, Brazil, central Australia: land.
    for (const place of [WORKS, [5, 20], [-10, -55], [-25, 134]] as LatLon[]) {
      expect(near(place, 2), place.join()).toBe(true)
    }
    // Mid-Pacific, mid-Atlantic, the southern Indian Ocean: sea.
    for (const place of [
      [0, -150],
      [-30, -20],
      [-35, 80],
    ] as LatLon[]) {
      expect(near(place, 3), place.join()).toBe(false)
    }
  })
  it('leaves out the Arctic band and Antarctica', () => {
    expect(dots.every(([lat]) => lat >= -58 && lat <= 80)).toBe(true)
  })
  it('CONTROL: an all-sea world has no dots, an all-land one has many', () => {
    expect(landDots(2000, () => 0)).toHaveLength(0)
    expect(landDots(2000, () => 1).length).toBeGreaterThan(1500)
  })
})

describe('routeShare', () => {
  it('draws nothing at the start and every line by the end', () => {
    for (let i = 0; i < 14; i++) {
      expect(routeShare(i, 14, 0, 1400)).toBe(0)
      expect(routeShare(i, 14, 1400, 1400)).toBe(1)
    }
  })
  it('draws them one after another', () => {
    expect(routeShare(0, 14, 700, 1400)).toBeGreaterThan(routeShare(13, 14, 700, 1400))
    expect(routeShare(13, 14, 700, 1400)).toBe(0)
  })
  it('shows every line whole when there is no duration (reduced motion)', () => {
    expect(routeShare(13, 14, 0, 0)).toBe(1)
  })
})

describe('placeLabels: no clashes (owner, 28 Nov 2026)', () => {
  const bounds = { x: 0, y: 0, w: 400, h: 400 }
  const label = (text: string, x: number, y: number) => ({ text, x, y, w: 60, h: 12 })
  const clash = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

  it('moves a name that would land on another to a free side', () => {
    const placed = placeLabels([label('Germany', 100, 100), label('Sweden', 104, 102)], { bounds })
    expect(placed).toHaveLength(2)
    expect(clash(placed[0] as never, placed[1] as never)).toBe(false)
  })
  it('places a country once, however many lines land in it', () => {
    const placed = placeLabels([label('United States', 50, 50), label('United States', 50, 200)], {
      bounds,
    })
    expect(placed.map((p) => p.text)).toEqual(['United States'])
  })
  it('keeps clear of the works name and of every line', () => {
    const reserved = [{ x: 106, y: 90, w: 80, h: 14 }]
    const lines = [
      [
        [80, 100],
        [100, 60],
      ] as [number, number][],
    ]
    const [placed] = placeLabels([label('Japan', 100, 100)], { bounds, reserved, lines })
    expect(placed).toBeDefined()
    expect(clash(placed as never, reserved[0] as never)).toBe(false)
    // CONTROL: with the line and the reserved box ignored, it would take the first place, right.
    expect(placeLabels([label('Japan', 100, 100)], { bounds })[0]?.x).toBe(106)
    expect(placed?.x).not.toBe(106)
  })
  it('leaves a name out rather than put it outside the picture or on another', () => {
    // In the corner, no side of the dot has room inside the picture.
    expect(placeLabels([label('New Zealand', 398, 398)], { bounds })).toEqual([])
    const crowded = placeLabels([label('A', 10, 10)], { bounds: { x: 0, y: 0, w: 20, h: 20 } })
    expect(crowded).toEqual([])
  })
})
