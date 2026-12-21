import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  assertSlugAvailable,
  ensureSharePicture,
  fail,
  idOf,
  initPublishCli,
  q,
  SHARE_MIN,
  SITE,
  verifyLivePage,
} from './publish-content-lib.mjs'

class ExitSentinel extends Error {
  constructor(code) {
    super(`exit(${code})`)
    this.code = code
  }
}

class FailSentinel extends Error {}

const throwExit = (code) => {
  throw new ExitSentinel(code)
}

const throwFail = (message) => {
  throw new FailSentinel(message)
}

describe('publish-content-lib basics', () => {
  test('SITE and SHARE_MIN expose expected constants', () => {
    assert.equal(SITE, 'https://wear-run.com')
    assert.deepEqual(SHARE_MIN, { width: 1200, height: 630 })
  })

  test('q percent-encodes Payload where-equals query strings', () => {
    assert.equal(
      q('slug', 'my post/1'),
      'where%5Bslug%5D%5Bequals%5D=my%20post%2F1&depth=0&limit=2',
    )
  })

  test('idOf unwraps object ids and passes primitives through', () => {
    assert.equal(idOf({ id: 42 }), 42)
    assert.equal(idOf(7), 7)
    assert.equal(idOf(null), null)
  })

  test('fail logs message with cross mark and exits with code 1', () => {
    const errors = []
    assert.throws(
      () => fail('boom', { error: (m) => errors.push(m), exit: throwExit }),
      (err) => err instanceof ExitSentinel && err.code === 1,
    )
    assert.deepEqual(errors, ['✗ boom'])
  })
})

describe('initPublishCli', () => {
  test('exits with code 2 and prints usage when no file argument is given', () => {
    const errors = []
    assert.throws(
      () =>
        initPublishCli({
          usage: 'node scripts/publish-case-study.mjs <study.json> [--apply]',
          argv: ['--apply'],
          error: (m) => errors.push(m),
          exit: throwExit,
        }),
      (err) => err instanceof ExitSentinel && err.code === 2,
    )
    assert.deepEqual(errors, ['Usage: node scripts/publish-case-study.mjs <study.json> [--apply]'])
  })

  test('exits with code 2 when no CMS key is available', () => {
    const errors = []
    assert.throws(
      () =>
        initPublishCli({
          usage: 'node scripts/publish-journal-post.mjs <post.json> [--apply]',
          argv: ['post.json'],
          readFile: () => JSON.stringify({ post: { slug: 'hello' } }),
          resolveKey: () => '',
          error: (m) => errors.push(m),
          exit: throwExit,
        }),
      (err) => err instanceof ExitSentinel && err.code === 2,
    )
    assert.match(errors[0], /No CMS key/)
  })

  test('parses file, --apply flag, and constructs CMS client', () => {
    let clientOpts
    const fakeClient = { apply: true }
    const result = initPublishCli({
      usage: 'node scripts/publish-case-study.mjs <study.json> [--apply]',
      argv: ['--apply', 'study.json'],
      readFile: (path, encoding) => {
        assert.equal(path, 'study.json')
        assert.equal(encoding, 'utf8')
        return JSON.stringify({ study: { slug: 'demo' } })
      },
      resolveKey: () => 'secret-key',
      resolveBase: () => 'http://localhost:4174',
      createClient: (opts) => {
        clientOpts = opts
        return fakeClient
      },
    })

    assert.equal(result.apply, true)
    assert.equal(result.file, 'study.json')
    assert.deepEqual(result.data, { study: { slug: 'demo' } })
    assert.equal(result.client, fakeClient)
    assert.deepEqual(clientOpts, {
      base: 'http://localhost:4174',
      key: 'secret-key',
      apply: true,
    })
  })

  test('defaults apply to false when --apply is omitted', () => {
    let clientOpts
    const result = initPublishCli({
      usage: 'node scripts/publish-journal-post.mjs <post.json> [--apply]',
      argv: ['post.json'],
      readFile: () => JSON.stringify({ post: { slug: 'dry' } }),
      resolveKey: () => 'secret-key',
      resolveBase: () => 'http://localhost:4174',
      createClient: (opts) => {
        clientOpts = opts
        return { apply: false }
      },
    })

    assert.equal(result.apply, false)
    assert.equal(clientOpts.apply, false)
  })
})

describe('assertSlugAvailable', () => {
  test('passes and logs when no existing doc matches slug', async () => {
    const logs = []
    const requested = []
    const client = {
      async get(path) {
        requested.push(path)
        return { ok: true, status: 200, json: { docs: [] } }
      },
    }

    await assertSlugAvailable(client, {
      collection: 'case-studies',
      slug: 'dutch-club',
      routePrefix: '/case-studies',
      label: 'case studies',
      itemLabel: 'a case study',
      log: (m) => logs.push(m),
      onFail: throwFail,
    })

    assert.deepEqual(requested, [
      '/api/case-studies?where%5Bslug%5D%5Bequals%5D=dutch-club&depth=0&limit=2&draft=true',
    ])
    assert.deepEqual(logs, ['✓ /case-studies/dutch-club is free'])
  })

  test('refuses when slug already exists', async () => {
    const client = {
      async get() {
        return { ok: true, status: 200, json: { docs: [{ id: 1 }] } }
      },
    }

    await assert.rejects(
      () =>
        assertSlugAvailable(client, {
          collection: 'journal-posts',
          slug: 'wear-run-com-is-live',
          routePrefix: '/journal',
          label: 'journal posts',
          itemLabel: 'a post',
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel &&
        err.message === 'a post at /journal/wear-run-com-is-live already exists',
    )
  })

  test('refuses when CMS read fails', async () => {
    const client = {
      async get() {
        return { ok: false, status: 503, json: {} }
      },
    }

    await assert.rejects(
      () =>
        assertSlugAvailable(client, {
          collection: 'case-studies',
          slug: 'demo',
          routePrefix: '/case-studies',
          label: 'case studies',
          itemLabel: 'a case study',
          log: () => {},
          onFail: throwFail,
        }),
      (err) => err instanceof FailSentinel && err.message === 'could not read case studies: 503',
    )
  })
})

describe('ensureSharePicture', () => {
  test('guards missing pictureFile before reading from disk', async () => {
    let readCalled = false
    const client = {
      apply: true,
      async get() {
        return { ok: true, status: 200, json: { docs: [] } }
      },
    }

    await assert.rejects(
      () =>
        ensureSharePicture(client, {
          filename: 'missing.jpg',
          filePath: undefined,
          alt: 'Some alt',
          readFile: () => {
            readCalled = true
            return Buffer.from('x')
          },
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel &&
        err.message ===
          'no media item "missing.jpg", and no pictureFile + pictureAlt to upload it from',
    )
    assert.equal(readCalled, false)
  })

  test('guards missing pictureAlt before reading from disk', async () => {
    let readCalled = false
    const client = {
      apply: true,
      async get() {
        return { ok: true, status: 200, json: { docs: [] } }
      },
    }

    await assert.rejects(
      () =>
        ensureSharePicture(client, {
          filename: 'missing.webp',
          filePath: '/tmp/missing.webp',
          alt: '',
          readFile: () => {
            readCalled = true
            return Buffer.from('x')
          },
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel &&
        err.message ===
          'no media item "missing.webp", and no pictureFile + pictureAlt to upload it from',
    )
    assert.equal(readCalled, false)
  })

  test('infers MIME types for .jpg, .jpeg, .png, and .webp and verifies SHARE_MIN', async () => {
    const cases = [
      { filename: 'share.jpg', expectedType: 'image/jpeg' },
      { filename: 'share.JPEG', expectedType: 'image/jpeg' },
      { filename: 'share.png', expectedType: 'image/png' },
      { filename: 'share.webp', expectedType: 'image/webp' },
    ]

    for (const { filename, expectedType } of cases) {
      let capturedUpload
      const client = {
        apply: true,
        async get() {
          return { ok: true, status: 200, json: { docs: [] } }
        },
        async uploadMedia(opts) {
          capturedUpload = opts
          return {
            ok: true,
            stage: 'done',
            stored: { id: 99, filename, alt: 'Alt text', width: 1200, height: 630 },
          }
        },
      }

      const picture = await ensureSharePicture(client, {
        filename,
        filePath: `/tmp/${filename}`,
        alt: 'Alt text',
        readFile: () => Buffer.from('fake-image-bytes'),
        log: () => {},
        onFail: throwFail,
      })

      assert.equal(capturedUpload.type, expectedType)
      assert.deepEqual(capturedUpload.fields, { alt: 'Alt text' })
      assert.deepEqual(capturedUpload.expectServed, { byteLength: 16 })
      assert.deepEqual(
        capturedUpload.verifyDoc({ alt: 'Alt text', filename, width: 1200, height: 630 }),
        [],
      )
      assert.deepEqual(
        capturedUpload.verifyDoc({ alt: 'Wrong', filename: 'other', width: 800, height: 400 }),
        ['alt: stored "Wrong"', 'filename: stored "other"', 'size: stored 800 × 400'],
      )
      assert.equal(picture.id, 99)
    }
  })

  test('refuses existing picture below SHARE_MIN dimensions', async () => {
    const client = {
      apply: false,
      async get() {
        return {
          ok: true,
          status: 200,
          json: { docs: [{ id: 5, width: 1199, height: 630 }] },
        }
      },
    }

    await assert.rejects(
      () =>
        ensureSharePicture(client, {
          filename: 'small.webp',
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel &&
        err.message === 'small.webp is 1199 × 630, under the share minimum',
    )
  })

  test('refuses when duplicate media items share the same filename', async () => {
    const client = {
      apply: false,
      async get() {
        return {
          ok: true,
          status: 200,
          json: { docs: [{ id: 1 }, { id: 2 }] },
        }
      },
    }

    await assert.rejects(
      () =>
        ensureSharePicture(client, {
          filename: 'dup.webp',
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel && err.message === 'two media items are named "dup.webp"',
    )
  })

  test('dry-run upload returns synthetic SHARE_MIN dimensions without mutating', async () => {
    const logs = []
    let uploadCalled = false
    const client = {
      apply: false,
      async get() {
        return { ok: true, status: 200, json: { docs: [] } }
      },
      async uploadMedia() {
        uploadCalled = true
        return { ok: true, dryRun: true, stage: 'dry-run' }
      },
    }

    const picture = await ensureSharePicture(client, {
      filename: 'new-share.jpg',
      filePath: '/tmp/new-share.jpg',
      alt: 'Share alt',
      apply: false,
      readFile: () => Buffer.from('bytes'),
      log: (m) => logs.push(m),
      onFail: throwFail,
    })

    assert.equal(uploadCalled, true)
    assert.deepEqual(picture, {
      id: '(new picture)',
      width: SHARE_MIN.width,
      height: SHARE_MIN.height,
    })
    assert.deepEqual(logs, [
      '[dry run] picture upload → dry-run',
      '✓ picture new-share.jpg (id (new picture), 1200 × 630)',
    ])
  })
})

describe('verifyLivePage', () => {
  test('decodes both &#x27; and &#39; apostrophe entities before matching text', async () => {
    const logs = []
    const html = '<h1>Buyer&#x27;s guide</h1><p>We&#39;ve already placed our next order.</p>'
    const client = {
      async fetchServed() {
        return { ok: true, status: 200, bytes: new TextEncoder().encode(html) }
      },
    }

    await verifyLivePage(client, {
      url: `${SITE}/case-studies/demo`,
      expectedTexts: ["Buyer's guide", "We've already placed our next order."],
      shownLabel: 'title and quote shown',
      failureMessage: 'the live page does not show the case study yet',
      log: (m) => logs.push(m),
      onFail: throwFail,
    })

    assert.deepEqual(logs, [
      `live page ${SITE}/case-studies/demo → 200, title and quote shown`,
      '✓ live',
    ])
  })

  test('fails when expected text is missing from live HTML', async () => {
    const client = {
      async fetchServed() {
        return { ok: true, status: 200, bytes: new TextEncoder().encode('<h1>Other</h1>') }
      },
    }

    await assert.rejects(
      () =>
        verifyLivePage(client, {
          url: `${SITE}/journal/demo`,
          expectedTexts: ['Expected Title'],
          shownLabel: 'title shown',
          failureMessage: 'the live page does not show the post yet',
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel && err.message === 'the live page does not show the post yet',
    )
  })

  test('fails when live page returns non-OK status even if text matches', async () => {
    const client = {
      async fetchServed() {
        return {
          ok: false,
          status: 404,
          bytes: new TextEncoder().encode('<h1>Expected Title</h1>'),
        }
      },
    }

    await assert.rejects(
      () =>
        verifyLivePage(client, {
          url: `${SITE}/journal/demo`,
          expectedTexts: ['Expected Title'],
          shownLabel: 'title shown',
          failureMessage: 'the live page does not show the post yet',
          log: () => {},
          onFail: throwFail,
        }),
      (err) =>
        err instanceof FailSentinel && err.message === 'the live page does not show the post yet',
    )
  })
})
