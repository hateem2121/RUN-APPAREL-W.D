import { describe, expect, it } from 'vitest'
import { ROUTES } from './globe'
import { SHIP_MAP_LABEL_SETS, shipMapDrawing } from './shipMap'
import { WORLD_MAP } from './worldMap'

/*
 * The home page's "Where we ship" strip as the flat dotted map WITH route lines (owner, 28 Nov 2026:
 * "Use the flat dotted map at the homepage and 3d globe at contact page"). Country names at the line
 * ends; never a city or a customer (owner, 29 Sep 2026, and 28 Nov 2026 for countries).
 */
const SIALKOT: [number, number] = [32.41, 74.46]
const overlaps = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

describe('shipMapDrawing', () => {
  const drawing = shipMapDrawing(SIALKOT, 'en')

  it('draws one line from the works to every destination, each ending on the map', () => {
    expect(drawing.routes).toHaveLength(ROUTES.length)
    for (const route of drawing.routes) {
      expect(
        route.d.startsWith(`M${drawing.works.x.toFixed(2)} ${drawing.works.y.toFixed(2)} Q`),
      ).toBe(true)
      expect(route.end.x).toBeGreaterThan(0)
      expect(route.end.x).toBeLessThan(WORLD_MAP.width)
      expect(route.end.y).toBeGreaterThan(0)
      expect(route.end.y).toBeLessThan(WORLD_MAP.height)
    }
    // The works stands where the CMS's coordinates fall on the strip.
    expect(drawing.works.x).toBeCloseTo(((74.46 + 180) / 360) * WORLD_MAP.width, 1)
  })

  it('every line bows north and stays on the map, so none pokes past its edge', () => {
    for (const route of drawing.routes) {
      const [, , cy] = route.d.match(/Q([\d.]+) ([\d.]+)/)?.map(Number) ?? []
      expect(cy).toBeLessThan(Math.min(drawing.works.y, route.end.y))
      expect(cy).toBeGreaterThanOrEqual(0)
    }
  })

  it('names countries only: never a city, each country once', () => {
    for (const set of SHIP_MAP_LABEL_SETS) {
      const texts = drawing.labels[set.name].map((label) => label.text)
      expect(texts.length).toBeGreaterThan(0)
      expect(new Set(texts).size).toBe(texts.length)
      for (const text of texts) {
        expect(ROUTES.some((route) => route.country.en === text)).toBe(true)
        expect(
          ROUTES.filter((route) => route.name !== route.country.en).some(
            (route) => route.name === text,
          ),
        ).toBe(false)
      }
    }
  })

  it('no two names overlap, none covers the works’ own name, and every one fits on the map', () => {
    for (const set of SHIP_MAP_LABEL_SETS) {
      const labels = drawing.labels[set.name]
      for (const [i, a] of labels.entries()) {
        expect(overlaps(a, drawing.worksName[set.name]), `${set.name} ${a.text}`).toBe(false)
        expect(a.x).toBeGreaterThanOrEqual(0)
        expect(a.x + a.w).toBeLessThanOrEqual(WORLD_MAP.width)
        for (const b of labels.slice(i + 1))
          expect(overlaps(a, b), `${a.text}/${b.text}`).toBe(false)
      }
    }
  })

  // Measured 28 Nov 2026: names kept off every line placed 7 of 13 (4 on a phone) and left out the
  // United Kingdom and the United States; with the halo and the corners, all 13 and 10.
  it('names every country on a computer’s map, and at least ten, the US and the UK among them, on a phone’s', () => {
    const countries = new Set(ROUTES.map((route) => route.country.en))
    expect(drawing.labels.wide).toHaveLength(countries.size)
    const narrow = drawing.labels.narrow.map((label) => label.text)
    expect(narrow.length).toBeGreaterThanOrEqual(10)
    expect(narrow).toContain('United States')
    expect(narrow).toContain('United Kingdom')
  })

  it('a phone gets fewer, larger names than a computer, never more', () => {
    const wide = drawing.labels.wide
    const narrow = drawing.labels.narrow
    expect(narrow.length).toBeLessThanOrEqual(wide.length)
    expect(narrow[0]?.h).toBeGreaterThan(wide[0]?.h ?? Number.POSITIVE_INFINITY)
  })

  it('names the countries in Russian on the Russian page', () => {
    const ru = shipMapDrawing(SIALKOT, 'ru').labels.wide.map((label) => label.text)
    expect(ru.length).toBeGreaterThan(0)
    for (const text of ru) expect(ROUTES.some((route) => route.country.ru === text)).toBe(true)
  })
})
