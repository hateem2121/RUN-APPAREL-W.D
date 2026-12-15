/**
 * Pure camera-step arithmetic for `<model-viewer>` single-pointer controls (WCAG 2.5.1 & 2.5.7).
 *
 * Shared between `apps/viewer` (`Stage`) and `apps/cms` (`LiveGarment`) so orbit clamping,
 * field-of-view limits, and screen-aligned pan steps never drift between the two surfaces.
 */

export const MIN_ORBIT_PHI_DEG = 20
export const MAX_ORBIT_PHI_DEG = 160
export const MIN_FOV_DEG = 1
export const DEFAULT_MAX_FOV_DEG = 45
export const DEFAULT_ORBIT_STEP_DEG = 30
export const HOLD_ORBIT_STEP_DEG = 12
export const DEFAULT_FOV_STEP_RATIO = 0.8
export const DEFAULT_PAN_FRACTION = 0.12
export const DEFAULT_MAX_PAN_OFFSET_M = 0.75

export type StepDirection = 'up' | 'down' | 'left' | 'right'
export type ZoomDirection = 'in' | 'out'

export interface SphericalOrbit {
  /** Azimuth in radians (`getCameraOrbit().theta`). */
  theta: number
  /** Polar angle in radians (`getCameraOrbit().phi`). */
  phi: number
  /** Distance from camera target in metres (`getCameraOrbit().radius`). */
  radius: number
}

export interface Vector3D {
  x: number
  y: number
  z: number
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

/**
 * Parse a `<model-viewer>` `camera-orbit` string (`"<theta> <phi> <radius>"`).
 */
export function parseCameraOrbit(orbit: string): {
  thetaDeg: number
  phiDeg: number
  radius: string
} {
  const parts = orbit.trim().split(/\s+/)
  return {
    thetaDeg: parseAngleDeg(parts[0], 0),
    phiDeg: parseAngleDeg(parts[1], 75),
    radius: parts[2] || 'auto',
  }
}

/**
 * Parse a `<model-viewer>` `camera-target` string (`"<x> <y> <z>"`, metres or centimetres).
 * Returns `null` when any axis is `"auto"` or non-numeric.
 */
export function parseCameraTarget(target: string | undefined): Vector3D | null {
  if (!target) return null
  const parts = target.trim().split(/\s+/)
  if (parts.length < 3) return null
  const values: number[] = []
  for (let i = 0; i < 3; i += 1) {
    const raw = parts[i]?.trim().toLowerCase() ?? ''
    if (!raw || raw === 'auto') return null
    let scale = 1
    let numeric = raw
    if (raw.endsWith('cm')) {
      scale = 0.01
      numeric = raw.slice(0, -2)
    } else if (raw.endsWith('mm')) {
      scale = 0.001
      numeric = raw.slice(0, -2)
    } else if (raw.endsWith('m')) {
      numeric = raw.slice(0, -1)
    }
    const parsed = Number.parseFloat(numeric)
    if (!Number.isFinite(parsed)) return null
    values.push(parsed * scale)
  }
  return { x: values[0]!, y: values[1]!, z: values[2]! }
}

/** Format spherical coordinates for `<model-viewer>.cameraOrbit`. */
export function formatCameraOrbit(orbit: SphericalOrbit): string {
  return `${round(orbit.theta)}rad ${round(orbit.phi)}rad ${round(orbit.radius)}m`
}

/** Format a 3D point in metres for `<model-viewer>.cameraTarget`. */
export function formatCameraTarget(target: Vector3D): string {
  return `${round(target.x)}m ${round(target.y)}m ${round(target.z)}m`
}

/** Normalize an orbit azimuth in radians to a displayable integer degree in `[0, 359]`. */
export function formatAzimuthDeg(thetaRad: number): number {
  if (!Number.isFinite(thetaRad)) return 0
  const deg = Math.round(thetaRad * RAD_TO_DEG)
  return ((deg % 360) + 360) % 360
}

/** Compute an integer zoom percentage relative to the garment's default (max) field of view. */
export function formatZoomPercent(fovDeg: number, maxFovDeg = DEFAULT_MAX_FOV_DEG): number {
  if (!Number.isFinite(fovDeg) || fovDeg <= 0 || !Number.isFinite(maxFovDeg) || maxFovDeg <= 0) {
    return 100
  }
  return Math.max(100, Math.round((maxFovDeg / fovDeg) * 100))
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

/**
 * Step `<model-viewer>` camera target in screen-aligned directions (`left`, `right`, `up`, `down`),
 * scaled by the current visible frame height and clamped around `baseTarget`.
 */
export function stepCameraTarget(
  current: Vector3D,
  direction: StepDirection,
  context: {
    thetaRad: number
    fovDeg: number
    radiusMeters: number
    baseTarget: Vector3D
    fraction?: number
    maxOffsetMeters?: number
  },
): { target: Vector3D; cameraTarget: string } {
  const fraction = context.fraction ?? DEFAULT_PAN_FRACTION
  const maxOffset = Math.max(0.05, context.maxOffsetMeters ?? DEFAULT_MAX_PAN_OFFSET_M)
  const fovRad = clamp(context.fovDeg, MIN_FOV_DEG, 120) * DEG_TO_RAD
  const radius = Math.max(0.05, context.radiusMeters)
  const visibleHeight = 2 * radius * Math.tan(fovRad / 2)
  const step = visibleHeight * fraction

  // Camera right unit vector in Y-up coordinates for spherical azimuth `thetaRad`:
  // model-viewer places the camera at (r*sin(phi)*sin(theta), r*cos(phi), r*sin(phi)*cos(theta)),
  // so looking toward the origin puts screen-right along (+cos(theta), 0, -sin(theta)).
  const rightX = Math.cos(context.thetaRad)
  const rightZ = -Math.sin(context.thetaRad)

  let dx = 0
  let dy = 0
  let dz = 0
  if (direction === 'right') {
    dx = rightX * step
    dz = rightZ * step
  } else if (direction === 'left') {
    dx = -rightX * step
    dz = -rightZ * step
  } else if (direction === 'up') {
    dy = step
  } else {
    dy = -step
  }

  const rawX = current.x + dx
  const rawY = current.y + dy
  const rawZ = current.z + dz
  const target: Vector3D = {
    x: round(clamp(rawX, context.baseTarget.x - maxOffset, context.baseTarget.x + maxOffset)),
    y: round(clamp(rawY, context.baseTarget.y - maxOffset, context.baseTarget.y + maxOffset)),
    z: round(clamp(rawZ, context.baseTarget.z - maxOffset, context.baseTarget.z + maxOffset)),
  }
  return {
    target,
    cameraTarget: formatCameraTarget(target),
  }
}
