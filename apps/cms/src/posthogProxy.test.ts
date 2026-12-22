import { gzipSync } from 'node:zlib'
import {
  POSTHOG_API_HOST as CONSENT_API_HOST,
  POSTHOG_PROJECT_TOKEN as CONSENT_TOKEN,
} from '@run-apparel/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  __resetCaptureRate,
  answerPosthog,
  CAPTURE_RATE_MAX_PER_IP,
  POSTHOG_PROJECT_TOKEN,
  POSTHOG_PROXY_PATH,
  posthogHeaders,
  posthogTarget,
} from '../posthogProxy.mjs'

/**
 * PostHog through `wear-run.com/rw` (posthogProxy.mjs says why). Each test is a way the live proxy
 * could fail without anyone seeing it: events at the wrong host, the site's cookies leaving for
 * PostHog, every visitor placed in a Cloudflare data centre, an event's body lost on the way.
 */

type Sent = { url: string; init: RequestInit }

function recorder(answer: () => Response = () => new Response('ok', { status: 200 })) {
  const sent: Sent[] = []
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return answer()
  }) as unknown as typeof fetch
  return { sent, send }
}

describe('the page and the proxy name the same path', () => {
  it('consent.ts sends PostHog to the path this Worker answers', () => {
    expect(CONSENT_API_HOST).toBe(POSTHOG_PROXY_PATH)
  })

  it('serves the settings of the project consent.ts starts, and only that one', () => {
    expect(POSTHOG_PROJECT_TOKEN).toBe(CONSENT_TOKEN)
  })
})

describe('posthogTarget: which PostHog host, or none', () => {
  it.each([
    ['/rw/static/array.js', 'https://us-assets.i.posthog.com/static/array.js'],
    ['/rw/static/recorder.js?v=1.2', 'https://us-assets.i.posthog.com/static/recorder.js?v=1.2'],
    [
      `/rw/array/${POSTHOG_PROJECT_TOKEN}/config.js`,
      `https://us-assets.i.posthog.com/array/${POSTHOG_PROJECT_TOKEN}/config.js`,
    ],
    ['/rw/e/?ip=0&_=1', 'https://us.i.posthog.com/e/?ip=0&_=1'],
    ['/rw/i/v0/e/', 'https://us.i.posthog.com/i/v0/e/'],
    ['/rw/s/', 'https://us.i.posthog.com/s/'],
    ['/rw/flags/?v=2', 'https://us.i.posthog.com/flags/?v=2'],
    ['/rw', 'https://us.i.posthog.com/'],
  ])('%s → %s', (path, target) => {
    expect(posthogTarget(new URL(`https://wear-run.com${path}`))?.toString()).toBe(target)
  })

  it.each([
    'https://wear-run.com/rwanda',
    'https://wear-run.com/products/rw/static/array.js',
    'https://wear-run.com/',
    'https://cms.wear-run.help/rw/static/array.js',
    'https://wear-run.help/rw/e/',
  ])('leaves %s alone', (address) => {
    expect(posthogTarget(new URL(address))).toBeNull()
  })

  /*
   * The page policies admit 'self', so a settings file served here runs as the site's own code.
   * PostHog serves ANY project's as JavaScript: only this site's may pass (commit security review,
   * 26 Nov 2026).
   */
  it.each([
    '/rw/array/phc_attackerProject123/config.js',
    `/rw/array/${POSTHOG_PROJECT_TOKEN}x/config.js`,
    '/rw/array/',
    `/rw/array/${POSTHOG_PROJECT_TOKEN}/other.js`,
  ])("refuses another project's settings: %s", (path) => {
    expect(posthogTarget(new URL(`https://wear-run.com${path}`))).toBeNull()
  })

  /*
   * A second decoding at PostHog could turn an allowed shape into another project's file (a parser
   * differential, commit security review, 26 Nov 2026): no address PostHog's script uses has one.
   */
  it.each([
    `/rw/array/${POSTHOG_PROJECT_TOKEN}/..%2f..%2farray%2fphc_attacker%2fconfig.js`,
    `/rw/array/${POSTHOG_PROJECT_TOKEN}/%2e%2e/phc_attacker/config.js`,
    '/rw/static/..%5carray%5cphc_attacker%5cconfig.js',
    '/rw//array/phc_attacker/config.js',
    '/rw/e/%2F%2Fevil',
  ])('refuses an escaped or doubled separator: %s', (path) => {
    expect(posthogTarget(new URL(`https://wear-run.com${path}`))).toBeNull()
  })

  it.each(['/rw/static/sub/array.js', '/rw/static/array.html', '/rw/static/'])(
    'serves only PostHog files by name from /static/: refuses %s',
    (path) => {
      expect(posthogTarget(new URL(`https://wear-run.com${path}`))).toBeNull()
    },
  )
})

describe('posthogHeaders: what PostHog is told', () => {
  const visitor = new Headers({
    cookie: 'run-consent=accepted; run-theme=dark',
    'cf-connecting-ip': '203.0.113.7',
    'content-type': 'text/plain',
    'content-encoding': 'gzip',
    'user-agent': 'Mozilla/5.0 test',
    host: 'wear-run.com',
  })

  it("never the site's cookies", () => {
    expect(posthogHeaders(visitor).has('cookie')).toBe(false)
  })

  it("the visitor's own IP, so a visit is not placed in a data centre", () => {
    expect(posthogHeaders(visitor).get('x-forwarded-for')).toBe('203.0.113.7')
  })

  it('the body is described as it was sent', () => {
    const headers = posthogHeaders(visitor)
    expect(headers.get('content-type')).toBe('text/plain')
    expect(headers.get('content-encoding')).toBe('gzip')
    expect(headers.get('user-agent')).toBe('Mozilla/5.0 test')
  })

  it("not the site's host: the request is addressed to PostHog", () => {
    expect(posthogHeaders(visitor).has('host')).toBe(false)
  })

  it('a project key goes on; a personal key or anything else does not', () => {
    const withKey = new Headers({ authorization: 'Bearer phc_abc' })
    expect(posthogHeaders(withKey).get('authorization')).toBe('Bearer phc_abc')
    for (const value of ['Bearer phx_personal', 'Bearer phs_secret', 'Basic dXNlcjpwYXNz']) {
      expect(posthogHeaders(new Headers({ authorization: value })).has('authorization')).toBe(false)
    }
  })
})

describe('answerPosthog', () => {
  beforeEach(() => {
    __resetCaptureRate()
  })

  const validCaptureBody = (overrides: Record<string, unknown> = {}) =>
    JSON.stringify({
      api_key: POSTHOG_PROJECT_TOKEN,
      event: 'contact_click',
      distinct_id: 'anon-1',
      properties: {
        method: 'whatsapp',
        location: 'contact_hero',
        $session_id: '019b1234-session-id',
        $process_person_profile: false,
      },
      ...overrides,
    })

  const validCaptureHeaders = (overrides: Record<string, string | undefined> = {}) => {
    const base: Record<string, string | undefined> = {
      origin: 'https://wear-run.com',
      'sec-fetch-site': 'same-origin',
      'user-agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      cookie: 'run-consent=accepted; ph_session=secret',
      'content-type': 'text/plain',
      'cf-connecting-ip': '198.51.100.9',
      ...overrides,
    }
    const headers = new Headers()
    for (const [k, v] of Object.entries(base)) {
      if (v !== undefined) headers.set(k, v)
    }
    return headers
  }
  it('passes a valid base64-encoded event on whole, body and all, and sends the answer back', async () => {
    const { sent, send } = recorder(() => new Response('{"status":1}', { status: 200 }))
    const encoded = btoa(
      JSON.stringify({
        event: '$pageview',
        properties: {
          token: POSTHOG_PROJECT_TOKEN,
          $session_id: '019b1234-session-id',
        },
      }),
    )
    const body = `data=${encodeURIComponent(encoded)}`
    const answer = await answerPosthog(
      new Request('https://wear-run.com/rw/e/?compression=base64', {
        method: 'POST',
        body,
        headers: validCaptureHeaders({
          cookie: 'run-consent=accepted',
          'cf-connecting-ip': '198.51.100.4',
        }),
      }),
      send,
    )
    expect(sent).toHaveLength(1)
    expect(sent[0]?.url).toBe('https://us.i.posthog.com/e/?compression=base64')
    expect(sent[0]?.init.method).toBe('POST')
    expect(new TextDecoder().decode(sent[0]?.init.body as ArrayBuffer)).toBe(body)
    const headers = sent[0]?.init.headers as Headers
    expect(headers.has('cookie')).toBe(false)
    expect(headers.get('x-forwarded-for')).toBe('198.51.100.4')
    expect(answer?.status).toBe(200)
    expect(await answer?.text()).toBe('{"status":1}')
  })

  it('forwards valid POST /rw/capture/ to us.i.posthog.com/capture/ with Cookie stripped and DATA_POLICY applied', async () => {
    const { sent, send } = recorder(
      () =>
        new Response('{"status":1}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )
    const body = validCaptureBody()
    const answer = await answerPosthog(
      new Request('https://wear-run.com/rw/capture/', {
        method: 'POST',
        body,
        headers: validCaptureHeaders(),
      }),
      send,
    )
    expect(sent).toHaveLength(1)
    expect(sent[0]?.url).toBe('https://us.i.posthog.com/capture/')
    expect(sent[0]?.init.method).toBe('POST')
    expect(new TextDecoder().decode(sent[0]?.init.body as ArrayBuffer)).toBe(body)
    const headers = sent[0]?.init.headers as Headers
    expect(headers.has('cookie')).toBe(false)
    expect(headers.get('x-forwarded-for')).toBe('198.51.100.9')
    expect(answer?.status).toBe(200)
    expect(answer?.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox")
    expect(answer?.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('allows POST /rw/capture/ when Referer matches https://wear-run.com and Origin is absent', async () => {
    const { sent, send } = recorder(
      () =>
        new Response('{"status":1}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )
    const answer = await answerPosthog(
      new Request('https://wear-run.com/rw/capture/', {
        method: 'POST',
        body: validCaptureBody(),
        headers: validCaptureHeaders({
          origin: undefined,
          referer: 'https://wear-run.com/contact',
        }),
      }),
      send,
    )
    expect(answer?.status).toBe(200)
    expect(sent).toHaveLength(1)
  })

  it('blocks POST /rw/capture/ with missing or mismatched Origin/Referer or wrong Sec-Fetch-Site', async () => {
    const cases: Array<[string, Record<string, string | undefined>]> = [
      ['missing both origin and referer', { origin: undefined, referer: undefined }],
      ['cross-origin Origin', { origin: 'https://evil.example' }],
      ['cross-origin Referer', { origin: undefined, referer: 'https://evil.example/contact' }],
      ['malformed Referer', { origin: undefined, referer: 'not-a-url' }],
      ['missing Sec-Fetch-Site', { 'sec-fetch-site': undefined }],
      ['cross-site Sec-Fetch-Site', { 'sec-fetch-site': 'cross-site' }],
    ]
    for (const [label, overrides] of cases) {
      const { sent, send } = recorder()
      const answer = await answerPosthog(
        new Request('https://wear-run.com/rw/capture/', {
          method: 'POST',
          body: validCaptureBody(),
          headers: validCaptureHeaders(overrides),
        }),
        send,
      )
      expect(answer?.status, label).toBe(403)
      expect(sent, label).toHaveLength(0)
    }
  })

  it('blocks POST /rw/capture/ with wrong api_key, missing $session_id, or invalid JSON', async () => {
    const bodies: Array<[string, string]> = [
      ['invalid JSON', '{not-json'],
      ['non-object JSON', '[]'],
      ['wrong api_key', validCaptureBody({ api_key: 'phc_wrong_project_key' })],
      [
        'missing $session_id',
        validCaptureBody({ properties: { method: 'whatsapp', $process_person_profile: false } }),
      ],
      [
        'empty $session_id',
        validCaptureBody({ properties: { $session_id: '   ', $process_person_profile: false } }),
      ],
      ['missing properties', validCaptureBody({ properties: null })],
    ]
    for (const [label, body] of bodies) {
      const { sent, send } = recorder()
      const answer = await answerPosthog(
        new Request('https://wear-run.com/rw/capture/', {
          method: 'POST',
          body,
          headers: validCaptureHeaders(),
        }),
        send,
      )
      expect(answer?.status, label).toBe(400)
      expect(sent, label).toHaveLength(0)
    }
  })

  it.each([
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11) Chrome-Lighthouse Safari/537.36',
    'curl/8.7.1',
    'python-requests/2.32.0',
    'Playwright/1.50.0',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  ])('blocks POST /rw/capture/ with automation User-Agent: %s', async (ua) => {
    const { sent, send } = recorder()
    const answer = await answerPosthog(
      new Request('https://wear-run.com/rw/capture/', {
        method: 'POST',
        body: validCaptureBody(),
        headers: validCaptureHeaders({ 'user-agent': ua }),
      }),
      send,
    )
    expect(answer?.status).toBe(403)
    expect(sent).toHaveLength(0)
  })

  it(`rate-limits POST /rw/capture/ after ${CAPTURE_RATE_MAX_PER_IP} requests from one IP`, async () => {
    const { sent, send } = recorder(
      () =>
        new Response('{"status":1}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )
    for (let i = 0; i < CAPTURE_RATE_MAX_PER_IP; i += 1) {
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/capture/', {
          method: 'POST',
          body: validCaptureBody(),
          headers: validCaptureHeaders({ 'cf-connecting-ip': '203.0.113.55' }),
        }),
        send,
      )
      expect(res?.status).toBe(200)
    }
    const blocked = await answerPosthog(
      new Request('https://wear-run.com/rw/capture/', {
        method: 'POST',
        body: validCaptureBody(),
        headers: validCaptureHeaders({ 'cf-connecting-ip': '203.0.113.55' }),
      }),
      send,
    )
    expect(blocked?.status).toBe(429)
    expect(sent).toHaveLength(CAPTURE_RATE_MAX_PER_IP)
  })

  it.each([
    '/rw/capture',
    '/rw/capture/',
    '/rw/e',
    '/rw/e/',
    '/rw/i/v0/e',
    '/rw/i/v0/e/',
    '/rw/batch',
    '/rw/batch/',
  ])(
    'enforces origin, sec-fetch-site, automation UA and payload checks on POST %s',
    async (path) => {
      __resetCaptureRate()
      // Missing Origin/Referer -> 403
      {
        const { sent, send } = recorder()
        const res = await answerPosthog(
          new Request(`https://wear-run.com${path}`, {
            method: 'POST',
            body: validCaptureBody(),
            headers: validCaptureHeaders({ origin: undefined, referer: undefined }),
          }),
          send,
        )
        expect(res?.status, `${path} missing origin`).toBe(403)
        expect(sent).toHaveLength(0)
      }
      // Wrong Sec-Fetch-Site -> 403
      {
        const { sent, send } = recorder()
        const res = await answerPosthog(
          new Request(`https://wear-run.com${path}`, {
            method: 'POST',
            body: validCaptureBody(),
            headers: validCaptureHeaders({ 'sec-fetch-site': 'cross-site' }),
          }),
          send,
        )
        expect(res?.status, `${path} cross-site`).toBe(403)
        expect(sent).toHaveLength(0)
      }
      // Automation UA -> 403
      {
        const { sent, send } = recorder()
        const res = await answerPosthog(
          new Request(`https://wear-run.com${path}`, {
            method: 'POST',
            body: validCaptureBody(),
            headers: validCaptureHeaders({ 'user-agent': 'python-requests/2.32.0' }),
          }),
          send,
        )
        expect(res?.status, `${path} automation UA`).toBe(403)
        expect(sent).toHaveLength(0)
      }
      // Missing $session_id -> 400
      {
        const { sent, send } = recorder()
        const res = await answerPosthog(
          new Request(`https://wear-run.com${path}`, {
            method: 'POST',
            body: validCaptureBody({ properties: { method: 'whatsapp' } }),
            headers: validCaptureHeaders(),
          }),
          send,
        )
        expect(res?.status, `${path} missing $session_id`).toBe(400)
        expect(sent).toHaveLength(0)
      }
      // Valid payload -> 200
      {
        const { sent, send } = recorder(
          () =>
            new Response('{"status":1}', {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        )
        const res = await answerPosthog(
          new Request(`https://wear-run.com${path}`, {
            method: 'POST',
            body: validCaptureBody(),
            headers: validCaptureHeaders(),
          }),
          send,
        )
        expect(res?.status, `${path} valid`).toBe(200)
        expect(sent).toHaveLength(1)
      }
    },
  )

  it("rate-limits only the exit beacon (/capture/), never PostHog's own batches", async () => {
    // #971 review, 19 Dec 2026: real visitors sent up to 125 events in one minute (project 559300,
    // 30 days), so a per-IP limit of 30 on /e/ would drop real visits. 125 from one IP must pass.
    const { sent, send } = recorder(
      () =>
        new Response('{"status":1}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )
    const post = (path: string) =>
      answerPosthog(
        new Request(`https://wear-run.com${path}`, {
          method: 'POST',
          body: validCaptureBody(),
          headers: validCaptureHeaders({ 'cf-connecting-ip': '203.0.113.77' }),
        }),
        send,
      )
    for (let i = 0; i < 125; i += 1) {
      const res = await post(['/rw/e/', '/rw/i/v0/e/', '/rw/batch/'][i % 3] as string)
      expect(res?.status).toBe(200)
    }
    for (let i = 0; i < CAPTURE_RATE_MAX_PER_IP; i += 1) {
      expect((await post('/rw/capture/'))?.status).toBe(200)
    }
    expect((await post('/rw/capture/'))?.status).toBe(429)
    expect((await post('/rw/e/'))?.status).toBe(200)
    expect(sent).toHaveLength(125 + CAPTURE_RATE_MAX_PER_IP + 1)
  })

  it('refuses a small gzip body that unpacks past 1 MiB', async () => {
    const { sent, send } = recorder(() => new Response('{"status":1}', { status: 200 }))
    // Valid JSON once unpacked, so only the size cap can refuse it: 2 MiB of padding in one event.
    const bomb = gzipSync(
      JSON.stringify({
        event: '$pageview',
        properties: {
          token: POSTHOG_PROJECT_TOKEN,
          $session_id: '019b-bomb',
          pad: 'x'.repeat(2 * 1024 * 1024),
        },
      }),
    )
    expect(bomb.byteLength).toBeLessThan(10 * 1024)
    const res = await answerPosthog(
      new Request('https://wear-run.com/rw/e/?compression=gzip-js', {
        method: 'POST',
        body: bomb,
        headers: validCaptureHeaders(),
      }),
      send,
    )
    expect(res?.status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  it('validates batch object payloads and event array payloads on /batch/ and /e/', async () => {
    const okRecorder = () =>
      recorder(
        () =>
          new Response('{"status":1}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      )

    // Valid { api_key, batch: [...] }
    {
      const { sent, send } = okRecorder()
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/batch/', {
          method: 'POST',
          body: JSON.stringify({
            api_key: POSTHOG_PROJECT_TOKEN,
            batch: [
              { event: '$pageview', properties: { $session_id: 'sess-1' } },
              { event: 'contact_click', properties: { $session_id: 'sess-1', method: 'email' } },
            ],
          }),
          headers: validCaptureHeaders(),
        }),
        send,
      )
      expect(res?.status).toBe(200)
      expect(sent).toHaveLength(1)
    }

    // Valid array of events with properties.token (array.js shape)
    {
      const { sent, send } = okRecorder()
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/i/v0/e/', {
          method: 'POST',
          body: JSON.stringify([
            {
              event: '$pageview',
              properties: { token: POSTHOG_PROJECT_TOKEN, $session_id: 'sess-2' },
            },
          ]),
          headers: validCaptureHeaders(),
        }),
        send,
      )
      expect(res?.status).toBe(200)
      expect(sent).toHaveLength(1)
    }

    // Reject invalid batch/array variants
    const invalidBodies: Array<[string, string]> = [
      ['empty batch', JSON.stringify({ api_key: POSTHOG_PROJECT_TOKEN, batch: [] })],
      [
        'batch with wrong api_key',
        JSON.stringify({
          api_key: 'phc_wrong',
          batch: [{ event: '$pageview', properties: { $session_id: 'sess-1' } }],
        }),
      ],
      [
        'batch event missing $session_id',
        JSON.stringify({
          api_key: POSTHOG_PROJECT_TOKEN,
          batch: [
            { event: '$pageview', properties: { $session_id: 'sess-1' } },
            { event: 'inquiry_sent', properties: {} },
          ],
        }),
      ],
      [
        'array event wrong token',
        JSON.stringify([
          { event: '$pageview', properties: { token: 'phc_wrong', $session_id: 'sess-1' } },
        ]),
      ],
      [
        'array event missing $session_id',
        JSON.stringify([{ event: '$pageview', properties: { token: POSTHOG_PROJECT_TOKEN } }]),
      ],
    ]
    for (const [label, body] of invalidBodies) {
      const { sent, send } = recorder()
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/batch/', {
          method: 'POST',
          body,
          headers: validCaptureHeaders(),
        }),
        send,
      )
      expect(res?.status, label).toBe(400)
      expect(sent, label).toHaveLength(0)
    }
  })

  /**
   * PRODUCTION'S FORMAT SINCE array.js 1.467.4 (read live 22 Dec 2026): gzip, `text/plain`, and no
   * label in the address or the headers. The tests around this one all carry `?compression=gzip-js`,
   * so they stayed green while every real page view was refused (19 to 22 Dec).
   */
  it.each(['/e/', '/i/v0/e/'])('sends on a gzip body with no label at %s', async (path) => {
    const post = (event: object) => {
      const { sent, send } = recorder(() => Response.json({ status: 1 }))
      const request = new Request(`https://wear-run.com/rw${path}`, {
        method: 'POST',
        body: gzipSync(JSON.stringify(event)),
        headers: validCaptureHeaders({ 'content-type': 'text/plain' }),
      })
      return answerPosthog(request, send).then((res) => [res?.status, sent.length])
    }
    const properties = { token: POSTHOG_PROJECT_TOKEN, $session_id: '019b-unlabelled' }
    expect(await post({ event: '$pageview', properties })).toEqual([200, 1])
    // The same checks still apply to what was inside.
    expect(await post({ event: '$pageview', properties: { token: 'phc_other' } })).toEqual([400, 0])
  })

  it('decodes and validates compression=gzip-js and compression=base64 payloads from array.js', async () => {
    const validEventJson = JSON.stringify([
      {
        event: '$pageview',
        properties: { token: POSTHOG_PROJECT_TOKEN, $session_id: '019b-gzip-sess' },
      },
    ])
    const invalidEventJson = JSON.stringify([
      {
        event: 'inquiry_sent',
        properties: { token: POSTHOG_PROJECT_TOKEN },
      },
    ])

    // Valid gzip-js payload -> 200
    {
      const { sent, send } = recorder(
        () =>
          new Response('{"status":1}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      )
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/i/v0/e/?compression=gzip-js', {
          method: 'POST',
          body: gzipSync(validEventJson),
          headers: validCaptureHeaders({ 'content-type': 'text/plain' }),
        }),
        send,
      )
      expect(res?.status).toBe(200)
      expect(sent).toHaveLength(1)
    }

    // Forged gzip-js payload (missing $session_id inside gzip) -> 400
    {
      const { sent, send } = recorder()
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/i/v0/e/?compression=gzip-js', {
          method: 'POST',
          body: gzipSync(invalidEventJson),
          headers: validCaptureHeaders({ 'content-type': 'text/plain' }),
        }),
        send,
      )
      expect(res?.status).toBe(400)
      expect(sent).toHaveLength(0)
    }

    // Fake non-gzip body with ?compression=gzip-js -> 400
    {
      const { sent, send } = recorder()
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/e/?compression=gzip-js', {
          method: 'POST',
          body: validEventJson,
          headers: validCaptureHeaders({ 'content-type': 'text/plain' }),
        }),
        send,
      )
      expect(res?.status).toBe(400)
      expect(sent).toHaveLength(0)
    }

    // Invalid base64 payload (missing $session_id) -> 400
    {
      const { sent, send } = recorder()
      const res = await answerPosthog(
        new Request('https://wear-run.com/rw/e/?compression=base64', {
          method: 'POST',
          body: `data=${encodeURIComponent(btoa(invalidEventJson))}`,
          headers: validCaptureHeaders(),
        }),
        send,
      )
      expect(res?.status).toBe(400)
      expect(sent).toHaveLength(0)
    }
  })

  it('fetches the script with no body', async () => {
    const { sent, send } = recorder()
    await answerPosthog(new Request('https://wear-run.com/rw/static/array.js'), send)
    expect(sent[0]?.url).toBe('https://us-assets.i.posthog.com/static/array.js')
    expect(sent[0]?.init.body).toBeUndefined()
  })

  it("keeps PostHog's status and type, marks it unindexable, and drops any cookie it sets", async () => {
    const { send } = recorder(
      () =>
        new Response('nope', {
          status: 400,
          headers: { 'content-type': 'application/json', 'set-cookie': 'a=b' },
        }),
    )
    const answer = await answerPosthog(new Request('https://wear-run.com/rw/e/'), send)
    expect(answer?.status).toBe(400)
    expect(answer?.headers.get('content-type')).toBe('application/json')
    expect(answer?.headers.get('x-robots-tag')).toBe('noindex')
    expect(answer?.headers.has('set-cookie')).toBe(false)
  })

  it("answers another project's settings 404 itself, and PostHog is never asked", async () => {
    const { sent, send } = recorder()
    const answer = await answerPosthog(
      new Request('https://wear-run.com/rw/array/phc_attackerProject123/config.js'),
      send,
    )
    expect(answer?.status).toBe(404)
    expect(answer?.headers.get('x-content-type-options')).toBe('nosniff')
    expect(sent).toHaveLength(0)
  })

  it('marks every answer nosniff, so a data answer never runs as script', async () => {
    const { send } = recorder(
      () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    )
    const answer = await answerPosthog(new Request('https://wear-run.com/rw/flags/?v=2'), send)
    expect(answer?.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it.each(['text/html; charset=utf-8', 'application/javascript', 'text/javascript'])(
    'refuses a data answer that comes back as %s',
    async (type) => {
      const { send } = recorder(
        () =>
          new Response('<script>x</script>', { status: 200, headers: { 'content-type': type } }),
      )
      const answer = await answerPosthog(new Request('https://wear-run.com/rw/e/'), send)
      expect(answer?.status).toBe(404)
    },
  )

  it('lets its own code through as code, without the data policy', async () => {
    const { send } = recorder(
      () =>
        new Response('/* posthog */', {
          status: 200,
          headers: { 'content-type': 'application/javascript' },
        }),
    )
    const answer = await answerPosthog(new Request('https://wear-run.com/rw/static/array.js'), send)
    expect(answer?.status).toBe(200)
    expect(answer?.headers.get('content-type')).toBe('application/javascript')
    expect(answer?.headers.has('content-security-policy')).toBe(false)
  })

  it('locks a data answer down, drops redirects and cross-site headers', async () => {
    const { send } = recorder(
      () =>
        new Response(null, {
          status: 302,
          headers: {
            location: 'https://evil.example/',
            'access-control-allow-origin': '*',
            'access-control-allow-credentials': 'true',
          },
        }),
    )
    const answer = await answerPosthog(new Request('https://wear-run.com/rw/flags/'), send)
    expect(answer?.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox")
    expect(answer?.headers.has('location')).toBe(false)
    expect(answer?.headers.has('access-control-allow-origin')).toBe(false)
    expect(answer?.headers.has('access-control-allow-credentials')).toBe(false)
  })

  it('is null for every other address, and PostHog is never asked', async () => {
    const { sent, send } = recorder()
    expect(await answerPosthog(new Request('https://wear-run.com/guides'), send)).toBeNull()
    expect(await answerPosthog(new Request('https://cms.wear-run.help/rw/e/'), send)).toBeNull()
    expect(sent).toHaveLength(0)
  })
})
