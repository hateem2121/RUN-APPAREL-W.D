/**
 * Pure camera-step arithmetic for `<model-viewer>` single-pointer controls (WCAG 2.5.1 & 2.5.7).
 *
 * Used by `apps/cms` (`LiveGarment`) to clamp orbit angles and field-of-view zoom steps.
 */

export const MIN_ORBIT_PHI_DEG = 20
export const MAX_ORBIT_PHI_DEG = 160
export const MIN_FOV_DEG = 1
export const DEFAULT_MAX_FOV_DEG = 45
export const DEFAULT_ORBIT_STEP_DEG = 20
const DEFAULT_FOV_STEP_RATIO = 0.8

type ZoomDirection = 'in' | 'out'

export interface SphericalOrbit {
  /** Azimuth in radians (`getCameraOrbit().theta`). */
  theta: number
  /** Polar angle in radians (`getCameraOrbit().phi`). */
  phi: number
  /** Distance from camera target in metres (`getCameraOrbit().radius`). */
  radius: number
}

const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const EPSILON = 1e-3

function clamp(value: number, min: number, max: number): number {
  if (min > max) return min
  return Math.min(max, Math.max(min, value))
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits
  const rounded = Math.round(value * factor) / factor
  return Object.is(rounded, -0) ? 0 : rounded
}

/**
 * Parse a `<model-viewer>` angle token (`"45deg"`, `"0.5rad"`, or `"auto"`).
 * Returns `fallbackDeg` when the token is `"auto"` or cannot be parsed.
 */
export function parseAngleDeg(token: string | undefined, fallbackDeg: number): number {
  if (!token) return fallbackDeg
  const trimmed = token.trim().toLowerCase()
  if (!trimmed || trimmed === 'auto') return fallbackDeg
  if (trimmed.endsWith('deg')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -3))
    return Number.isFinite(parsed) ? parsed : fallbackDeg
  }
  if (trimmed.endsWith('rad')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -3))
    return Number.isFinite(parsed) ? parsed * RAD_TO_DEG : fallbackDeg
  }
  const parsed = Number.parseFloat(trimmed)
  return Number.isFinite(parsed) ? parsed : fallbackDeg
}

/**
 * Parse a `<model-viewer>` `field-of-view` string (e.g. `"30deg"`, `"auto"`) into degrees.
 */
export function parseFieldOfViewDeg(
  fov: string | undefined,
  fallbackDeg = DEFAULT_MAX_FOV_DEG,
): number {
  return parseAngleDeg(fov, fallbackDeg)
}

/** Format spherical coordinates for `<model-viewer>.cameraOrbit`. */
export function formatCameraOrbit(orbit: SphericalOrbit): string {
  return `${round(orbit.theta)}rad ${round(orbit.phi)}rad ${round(orbit.radius)}m`
}

/**
 * Step a `<model-viewer>` camera orbit by `deltaThetaDeg` (azimuth) and `deltaPhiDeg` (polar),
 * clamping `phi` to `[minPhiDeg, maxPhiDeg]` (matching Stage's `20deg`–`160deg` bounds).
 */
export function stepCameraOrbit(
  current: SphericalOrbit,
  deltaThetaDeg: number,
  deltaPhiDeg: number,
  bounds?: { minPhiDeg?: number; maxPhiDeg?: number },
): SphericalOrbit & { orbit: string; clampedPhi: boolean } {
  const minPhiRad = (bounds?.minPhiDeg ?? MIN_ORBIT_PHI_DEG) * DEG_TO_RAD
  const maxPhiRad = (bounds?.maxPhiDeg ?? MAX_ORBIT_PHI_DEG) * DEG_TO_RAD
  const theta = current.theta + deltaThetaDeg * DEG_TO_RAD
  const rawPhi = current.phi + deltaPhiDeg * DEG_TO_RAD
  const phi = clamp(rawPhi, minPhiRad, maxPhiRad)
  const next: SphericalOrbit = { theta, phi, radius: current.radius }
  return {
    ...next,
    orbit: formatCameraOrbit(next),
    clampedPhi: Math.abs(phi - rawPhi) > 1e-9,
  }
}

/**
 * Step `<model-viewer>` field of view in or out, clamping to `[minDeg, maxDeg]`.
 */
export function stepFieldOfView(
  currentDeg: number,
  direction: ZoomDirection,
  bounds?: { minDeg?: number; maxDeg?: number; ratio?: number },
): { fovDeg: number; fieldOfView: string; atMin: boolean; atMax: boolean } {
  const minDeg = bounds?.minDeg ?? MIN_FOV_DEG
  const maxDeg = Math.max(minDeg, bounds?.maxDeg ?? DEFAULT_MAX_FOV_DEG)
  const ratio = bounds?.ratio ?? DEFAULT_FOV_STEP_RATIO
  const safeCurrent = Number.isFinite(currentDeg) ? currentDeg : maxDeg
  const raw = direction === 'in' ? safeCurrent * ratio : safeCurrent / ratio
  const fovDeg = round(clamp(raw, minDeg, maxDeg), 3)
  return {
    fovDeg,
    fieldOfView: `${fovDeg}deg`,
    atMin: fovDeg <= minDeg + EPSILON,
    atMax: fovDeg >= maxDeg - EPSILON,
  }
}

/**
 * The field of view that draws the garment `scale` times as large, within `[minDeg, maxDeg]`.
 *
 * Size on screen goes with `1 / tan(fov / 2)`, so the tangent is divided, never the angle: halving the
 * angle from 30deg draws 2.04x, and model-viewer widens the angle on a narrow screen by a factor on
 * the tangent (`adjustedFoV`), which cancels out only this way.
 */
export function scaleFieldOfView(
  currentDeg: number,
  scale: number,
  bounds: { minDeg: number; maxDeg: number },
): number {
  const tan = Math.tan((currentDeg / 2) * DEG_TO_RAD) / scale
  return round(clamp(2 * Math.atan(tan) * RAD_TO_DEG, bounds.minDeg, bounds.maxDeg))
}

/** Whether field of view can still zoom in or out within `[minDeg, maxDeg]`. */
export function fieldOfViewBounds(
  currentDeg: number,
  bounds?: { minDeg?: number; maxDeg?: number },
): { canZoomIn: boolean; canZoomOut: boolean } {
  const minDeg = bounds?.minDeg ?? MIN_FOV_DEG
  const maxDeg = Math.max(minDeg, bounds?.maxDeg ?? DEFAULT_MAX_FOV_DEG)
  const safeCurrent = Number.isFinite(currentDeg) ? currentDeg : maxDeg
  return {
    canZoomIn: safeCurrent > minDeg + EPSILON,
    canZoomOut: safeCurrent < maxDeg - EPSILON,
  }
}
