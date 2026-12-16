import type { TemplateId } from './templateCatalog'

/**
 * Stateless, short-lived HMAC-SHA256 submission proofs for lead forms (contact inquiry and free
 * template requests).
 *
 * WHY: Any direct visit to `?sent=1` used to trigger `inquiry_sent` or `template_downloaded`
 * without server proof, allowing synthetic probes and honeypot/spam-held submissions to inflate
 * PostHog lead counts. Issuing a short-lived HMAC token in the redirect query string only after a
 * genuine D1 insert (and verifying it server-side before firing the event, then stripping it after
 * `load`) keeps zero pre-consent cookies and zero PII in URLs while preserving bot stealth.
 *
 * Format: `<expiresAtMs>.<nonceHex>.<base64urlHmacSha256>`
 * Signed message: `${scope}|${expiresAtMs}|${nonceHex}`
 */

export const INQUIRY_PROOF_SCOPE = 'inquiry'
export const templateProofScope = (template: TemplateId): string => `template:${template}`

/** Five minutes is ample for a 303 redirect and page render while keeping copied URLs short-lived. */
export const SUBMISSION_PROOF_TTL_MS = 5 * 60 * 1000
/** Reject tokens claiming an expiry further in the future than the maximum allowed TTL + small skew. */
const MAX_FUTURE_MS = 10 * 60 * 1000

const EXPIRY_RE = /^\d{1,16}$/
const NONCE_RE = /^[0-9a-f]{32}$/
const SIG_RE = /^[A-Za-z0-9_-]{43}$/

const encoder = new TextEncoder()

export type SubmissionProofOptions = {
  secret?: string
  now?: number
  ttlMs?: number
}

function resolveSecret(override?: string): string {
  if (override !== undefined) return override.trim()
  return process.env.SUBMISSION_PROOF_SECRET?.trim() || process.env.PAYLOAD_SECRET?.trim() || ''
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded =
      value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
    const binary = atob(padded)
    const buffer = new ArrayBuffer(binary.length)
    const out = new Uint8Array(buffer)
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
    // Reject non-canonical trailing bits in base64url (prevents signature malleability).
    if (toBase64Url(out) !== value) return null
    return out
  } catch {
    return null
  }
}

function randomNonceHex(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

async function importHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  )
}

/**
 * Sign a short-lived submission proof for `scope`. Returns null if no signing secret is configured
 * (fail closed: callers omit `proof` rather than issuing an unverified token).
 */
export async function signSubmissionProof(
  scope: string,
  options: SubmissionProofOptions = {},
): Promise<string | null> {
  const secret = resolveSecret(options.secret)
  if (!secret || !scope) return null
  const now = options.now ?? Date.now()
  const ttlMs = options.ttlMs ?? SUBMISSION_PROOF_TTL_MS
  const expiresAt = Math.floor(now + ttlMs)
  const nonce = randomNonceHex()
  const key = await importHmacKey(secret, 'sign')
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${scope}|${expiresAt}|${nonce}`),
  )
  return `${expiresAt}.${nonce}.${toBase64Url(new Uint8Array(mac))}`
}

/**
 * Verify a submission proof against `expectedScope` using Web Crypto constant-time HMAC
 * verification. Fails closed on missing secret, malformed shape, wrong scope, tampered signature,
 * or expired timestamp.
 */
export async function verifySubmissionProof(
  token: string | readonly string[] | undefined,
  expectedScope: string,
  options: SubmissionProofOptions = {},
): Promise<boolean> {
  if (typeof token !== 'string' || !token || !expectedScope) return false
  const secret = resolveSecret(options.secret)
  if (!secret) return false

  const parts = token.split('.')
  if (parts.length !== 3) return false
  const [expStr, nonce, sigStr] = parts
  if (!expStr || !nonce || !sigStr) return false
  if (!EXPIRY_RE.test(expStr) || !NONCE_RE.test(nonce) || !SIG_RE.test(sigStr)) return false

  const expiresAt = Number(expStr)
  const now = options.now ?? Date.now()
  if (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt > now + MAX_FUTURE_MS) {
    return false
  }

  const sigBytes = fromBase64Url(sigStr)
  if (!sigBytes || sigBytes.byteLength !== 32) return false

  try {
    const key = await importHmacKey(secret, 'verify')
    return await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(`${expectedScope}|${expStr}|${nonce}`),
    )
  } catch {
    return false
  }
}
