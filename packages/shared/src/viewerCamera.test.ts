import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MAX_FOV_DEG,
  fieldOfViewBounds,
  formatCameraOrbit,
  MAX_ORBIT_PHI_DEG,
  MIN_FOV_DEG,
  MIN_ORBIT_PHI_DEG,
  parseAngleDeg,
  parseFieldOfViewDeg,
  stepCameraOrbit,
  stepFieldOfView,
} from './viewerCamera.ts'

describe('viewerCamera parsing and formatting', () => {
  it('parses deg, rad, and auto angle tokens', () => {
    expect(parseAngleDeg('45deg', 10)).toBe(45)
    expect(parseAngleDeg('-15deg', 10)).toBe(-15)
    expect(parseAngleDeg(`${Math.PI}rad`, 10)).toBeCloseTo(180, 5)
    expect(parseAngleDeg('auto', 30)).toBe(30)
    expect(parseAngleDeg(undefined, 30)).toBe(30)
    expect(parseAngleDeg('not-a-number', 30)).toBe(30)
  })

  it('parses field-of-view strings', () => {
    expect(parseFieldOfViewDeg('28deg')).toBe(28)
    expect(parseFieldOfViewDeg('auto', 35)).toBe(35)
    expect(parseFieldOfViewDeg(undefined)).toBe(DEFAULT_MAX_FOV_DEG)
  })

  it('formats orbit strings cleanly', () => {
    expect(formatCameraOrbit({ theta: 0, phi: Math.PI / 2, radius: 1.5 })).toBe(
      '0rad 1.5708rad 1.5m',
    )
  })
})

describe('stepCameraOrbit', () => {
  it('increments azimuth freely and clamps polar angle to stage bounds (20deg–160deg)', () => {
    const start = { theta: 0, phi: (75 * Math.PI) / 180, radius: 2 }
    const turned = stepCameraOrbit(start, 20, 0)
    expect(turned.theta).toBeCloseTo((20 * Math.PI) / 180, 5)
    expect(turned.phi).toBeCloseTo(start.phi, 5)
    expect(turned.clampedPhi).toBe(false)
    expect(turned.orbit).toMatch(/rad .*rad 2m$/)

    const atTop = stepCameraOrbit(start, 0, -100)
    expect(atTop.phi).toBeCloseTo((MIN_ORBIT_PHI_DEG * Math.PI) / 180, 5)
    expect(atTop.clampedPhi).toBe(true)

    const atBottom = stepCameraOrbit(start, 0, 120)
    expect(atBottom.phi).toBeCloseTo((MAX_ORBIT_PHI_DEG * Math.PI) / 180, 5)
    expect(atBottom.clampedPhi).toBe(true)
  })
})

describe('stepFieldOfView and fieldOfViewBounds', () => {
  it('zooms in down to minFieldOfView (1deg) and zooms out up to maxDeg', () => {
    const zoomedIn = stepFieldOfView(30, 'in', { maxDeg: 35 })
    expect(zoomedIn.fovDeg).toBe(24)
    expect(zoomedIn.fieldOfView).toBe('24deg')
    expect(zoomedIn.atMin).toBe(false)
    expect(zoomedIn.atMax).toBe(false)

    const floor = stepFieldOfView(1.1, 'in', { minDeg: MIN_FOV_DEG, maxDeg: 35 })
    expect(floor.fovDeg).toBe(MIN_FOV_DEG)
    expect(floor.atMin).toBe(true)

    const ceiling = stepFieldOfView(34, 'out', { maxDeg: 35 })
    expect(ceiling.fovDeg).toBe(35)
    expect(ceiling.atMax).toBe(true)
  })

  it('reports zoom bounds accurately', () => {
    expect(fieldOfViewBounds(1, { minDeg: 1, maxDeg: 35 })).toEqual({
      canZoomIn: false,
      canZoomOut: true,
    })
    expect(fieldOfViewBounds(35, { minDeg: 1, maxDeg: 35 })).toEqual({
      canZoomIn: true,
      canZoomOut: false,
    })
    expect(fieldOfViewBounds(20, { minDeg: 1, maxDeg: 35 })).toEqual({
      canZoomIn: true,
      canZoomOut: true,
    })
  })
})
