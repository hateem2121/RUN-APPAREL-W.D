import { describe, expect, it } from 'vitest'
import {
  cameraTargetBounds,
  DEFAULT_MAX_FOV_DEG,
  fieldOfViewBounds,
  formatCameraOrbit,
  formatCameraTarget,
  MAX_ORBIT_PHI_DEG,
  MIN_FOV_DEG,
  MIN_ORBIT_PHI_DEG,
  orbitPolarBounds,
  parseAngleDeg,
  parseCameraOrbit,
  parseCameraTarget,
  parseFieldOfViewDeg,
  stepCameraOrbit,
  stepCameraTarget,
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

  it('parses camera-orbit and field-of-view strings', () => {
    expect(parseCameraOrbit('0deg 75deg 105%')).toEqual({
      thetaDeg: 0,
      phiDeg: 75,
      radius: '105%',
    })
    expect(parseCameraOrbit('180deg auto auto')).toEqual({
      thetaDeg: 180,
      phiDeg: 75,
      radius: 'auto',
    })
    expect(parseFieldOfViewDeg('28deg')).toBe(28)
    expect(parseFieldOfViewDeg('auto', 35)).toBe(35)
    expect(parseFieldOfViewDeg(undefined)).toBe(DEFAULT_MAX_FOV_DEG)
  })

  it('parses camera-target strings in m, cm, mm and rejects auto', () => {
    expect(parseCameraTarget('0m 0.5m -0.25m')).toEqual({ x: 0, y: 0.5, z: -0.25 })
    expect(parseCameraTarget('10cm 20cm 0cm')).toEqual({ x: 0.1, y: 0.2, z: 0 })
    expect(parseCameraTarget('500mm 0mm 0mm')).toEqual({ x: 0.5, y: 0, z: 0 })
    expect(parseCameraTarget('auto auto auto')).toBeNull()
    expect(parseCameraTarget('0m auto 0m')).toBeNull()
    expect(parseCameraTarget(undefined)).toBeNull()
  })

  it('formats orbit and target strings cleanly', () => {
    expect(formatCameraOrbit({ theta: 0, phi: Math.PI / 2, radius: 1.5 })).toBe(
      '0rad 1.5708rad 1.5m',
    )
    expect(formatCameraTarget({ x: -0, y: 0.123456, z: -0.5 })).toBe('0m 0.1235m -0.5m')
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

describe('stepCameraTarget', () => {
  const baseTarget = { x: 0, y: 0.8, z: 0 }

  it('pans horizontally along camera right vector and vertically along world Y', () => {
    // At theta = 0 (front view), right is +X.
    const frontRight = stepCameraTarget(baseTarget, 'right', {
      thetaRad: 0,
      fovDeg: 30,
      radiusMeters: 2,
      baseTarget,
    })
    expect(frontRight.target.x).toBeGreaterThan(0)
    expect(frontRight.target.z).toBe(0)
    expect(frontRight.target.y).toBe(0.8)

    // At theta = pi/2 (side view), right is -Z.
    const sideRight = stepCameraTarget(baseTarget, 'right', {
      thetaRad: Math.PI / 2,
      fovDeg: 30,
      radiusMeters: 2,
      baseTarget,
    })
    expect(sideRight.target.x).toBeCloseTo(0, 4)
    expect(sideRight.target.z).toBeLessThan(0)

    const up = stepCameraTarget(baseTarget, 'up', {
      thetaRad: 0,
      fovDeg: 30,
      radiusMeters: 2,
      baseTarget,
    })
    expect(up.target.y).toBeGreaterThan(baseTarget.y)
    expect(up.cameraTarget).toMatch(/^0m .*m 0m$/)
  })

  it('scales pan step smaller when zoomed in and clamps within maxOffsetMeters', () => {
    const wide = stepCameraTarget(baseTarget, 'up', {
      thetaRad: 0,
      fovDeg: 30,
      radiusMeters: 2,
      baseTarget,
    })
    const tight = stepCameraTarget(baseTarget, 'up', {
      thetaRad: 0,
      fovDeg: 5,
      radiusMeters: 2,
      baseTarget,
    })
    expect(tight.target.y - baseTarget.y).toBeLessThan(wide.target.y - baseTarget.y)

    const clamped = stepCameraTarget({ x: 0.9, y: 0.8, z: 0 }, 'right', {
      thetaRad: 0,
      fovDeg: 45,
      radiusMeters: 2,
      baseTarget,
      maxOffsetMeters: 0.5,
    })
    expect(clamped.target.x).toBe(0.5)
    expect(clamped.clamped).toBe(true)
    expect(clamped.clampedX).toBe(true)
    expect(clamped.clampedY).toBe(false)
    expect(clamped.clampedZ).toBe(false)

    const unclamped = stepCameraTarget(baseTarget, 'up', {
      thetaRad: 0,
      fovDeg: 20,
      radiusMeters: 2,
      baseTarget,
      maxOffsetMeters: 0.75,
    })
    expect(unclamped.clamped).toBe(false)
    expect(unclamped.clampedY).toBe(false)
  })
})

describe('orbitPolarBounds and cameraTargetBounds', () => {
  it('reports polar rotation limits at 20deg and 160deg including 4-digit radian rounding', () => {
    expect(orbitPolarBounds((75 * Math.PI) / 180)).toEqual({
      canRotateUp: true,
      canRotateDown: true,
    })
    // 0.3491 rad is round(20deg, 4)
    expect(orbitPolarBounds(0.3491)).toEqual({
      canRotateUp: false,
      canRotateDown: true,
    })
    // 2.7925 rad is round(160deg, 4)
    expect(orbitPolarBounds(2.7925)).toEqual({
      canRotateUp: true,
      canRotateDown: false,
    })
  })

  it('reports pan limits along camera right/left and world up/down axes', () => {
    const baseTarget = { x: 0, y: 0.8, z: 0 }
    expect(cameraTargetBounds(baseTarget, { thetaRad: 0, baseTarget })).toEqual({
      canPanLeft: true,
      canPanRight: true,
      canPanUp: true,
      canPanDown: true,
    })

    // At +maxOffset on X and Y while facing front (theta = 0): right and up are blocked.
    expect(cameraTargetBounds({ x: 0.75, y: 1.55, z: 0 }, { thetaRad: 0, baseTarget })).toEqual({
      canPanLeft: true,
      canPanRight: false,
      canPanUp: false,
      canPanDown: true,
    })

    // At theta = pi/2 (side view), screen-right is -Z so z = -0.75 blocks right.
    expect(
      cameraTargetBounds({ x: 0, y: 0.8, z: -0.75 }, { thetaRad: Math.PI / 2, baseTarget }),
    ).toEqual({
      canPanLeft: true,
      canPanRight: false,
      canPanUp: true,
      canPanDown: true,
    })
  })
})
