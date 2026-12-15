import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  INQUIRY_PROOF_SCOPE,
  SUBMISSION_PROOF_TTL_MS,
  signSubmissionProof,
  templateProofScope,
  verifySubmissionProof,
} from './submissionProof'

const SECRET = 'test-signing-secret-0123456789abcdef'
const NOW = 1_765_800_000_000

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('submissionProof', () => {
  it('signs and verifies a valid inquiry proof within its TTL', async () => {
    const token = await signSubmissionProof(INQUIRY_PROOF_SCOPE, { secret: SECRET, now: NOW })
    expect(token).toMatch(/^\d+\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/)
    expect(
      await verifySubmissionProof(token ?? undefined, INQUIRY_PROOF_SCOPE, {
        secret: SECRET,
        now: NOW + 1000,
      }),
    ).toBe(true)
  })

  it('signs and verifies a scoped template proof and rejects a different template scope', async () => {
    const scope = templateProofScope('tech-pack')
    const token = await signSubmissionProof(scope, { secret: SECRET, now: NOW })
    expect(token).not.toBeNull()
    expect(
      await verifySubmissionProof(token ?? undefined, scope, { secret: SECRET, now: NOW + 1000 }),
    ).toBe(true)
    expect(
      await verifySubmissionProof(token ?? undefined, templateProofScope('size-chart'), {
        secret: SECRET,
        now: NOW + 1000,
      }),
    ).toBe(false)
    expect(
      await verifySubmissionProof(token ?? undefined, INQUIRY_PROOF_SCOPE, {
        secret: SECRET,
        now: NOW + 1000,
      }),
    ).toBe(false)
  })

  it('rejects expired, tampered, malformed, missing, and array tokens', async () => {
    const token = (await signSubmissionProof(INQUIRY_PROOF_SCOPE, {
      secret: SECRET,
      now: NOW,
    })) as string
    const [exp, nonce, sig] = token.split('.')

    // Expired
    expect(
      await verifySubmissionProof(token, INQUIRY_PROOF_SCOPE, {
        secret: SECRET,
        now: NOW + SUBMISSION_PROOF_TTL_MS,
      }),
    ).toBe(false)

    // Tampered signature
    const badSig = `${sig?.slice(0, -1)}${sig?.endsWith('A') ? 'B' : 'A'}`
    expect(
      await verifySubmissionProof(`${exp}.${nonce}.${badSig}`, INQUIRY_PROOF_SCOPE, {
        secret: SECRET,
        now: NOW + 1000,
      }),
    ).toBe(false)

    // Tampered expiry
    expect(
      await verifySubmissionProof(`${Number(exp) + 1}.${nonce}.${sig}`, INQUIRY_PROOF_SCOPE, {
        secret: SECRET,
        now: NOW + 1000,
      }),
    ).toBe(false)

    // Tampered nonce
    const badNonce = `${nonce?.slice(0, -1)}${nonce?.endsWith('0') ? '1' : '0'}`
    expect(
      await verifySubmissionProof(`${exp}.${badNonce}.${sig}`, INQUIRY_PROOF_SCOPE, {
        secret: SECRET,
        now: NOW + 1000,
      }),
    ).toBe(false)

    // Wrong secret
    expect(
      await verifySubmissionProof(token, INQUIRY_PROOF_SCOPE, {
        secret: 'different-secret',
        now: NOW + 1000,
      }),
    ).toBe(false)

    // Missing / malformed / repeated query param array
    for (const bad of [undefined, '', 'not-a-token', 'a.b', ['token1', 'token2']]) {
      expect(
        await verifySubmissionProof(bad, INQUIRY_PROOF_SCOPE, {
          secret: SECRET,
          now: NOW + 1000,
        }),
      ).toBe(false)
    }
  })

  it('uses SUBMISSION_PROOF_SECRET first, falls back to PAYLOAD_SECRET, and fails closed when neither is set', async () => {
    vi.stubEnv('SUBMISSION_PROOF_SECRET', '')
    vi.stubEnv('PAYLOAD_SECRET', '')
    expect(await signSubmissionProof(INQUIRY_PROOF_SCOPE, { now: NOW })).toBeNull()
    expect(await verifySubmissionProof('123.abc.def', INQUIRY_PROOF_SCOPE, { now: NOW })).toBe(
      false,
    )

    vi.stubEnv('PAYLOAD_SECRET', 'payload-fallback-secret')
    const fromPayload = await signSubmissionProof(INQUIRY_PROOF_SCOPE, { now: NOW })
    expect(fromPayload).not.toBeNull()
    expect(
      await verifySubmissionProof(fromPayload ?? undefined, INQUIRY_PROOF_SCOPE, { now: NOW + 50 }),
    ).toBe(true)

    vi.stubEnv('SUBMISSION_PROOF_SECRET', 'dedicated-proof-secret')
    expect(
      await verifySubmissionProof(fromPayload ?? undefined, INQUIRY_PROOF_SCOPE, { now: NOW + 50 }),
    ).toBe(false)
    const fromDedicated = await signSubmissionProof(INQUIRY_PROOF_SCOPE, { now: NOW })
    expect(
      await verifySubmissionProof(fromDedicated ?? undefined, INQUIRY_PROOF_SCOPE, {
        now: NOW + 50,
      }),
    ).toBe(true)
  })
})
