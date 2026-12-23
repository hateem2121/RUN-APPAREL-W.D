/**
 * The doc this script writes from is OLDER than the live text of 41 garments, and a Russian text
 * shows only while its English matches. So a write that forgets to name its garments puts old
 * English back and hides the Russian on all of them (review of 23 Dec 2026). A pretend CMS counts
 * the requests: a refusal is proved by silence, not by the message.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./apply-customisation-copy.mjs', import.meta.url))

/** Runs the script against a pretend CMS on this machine. `store` decides what a PATCH keeps. */
async function run(args, store = (doc, patch) => ({ ...doc, ...patch })) {
  const requests = []
  const docs = new Map()
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const url = new URL(request.url, 'http://x')
    const patch = body ? JSON.parse(body) : null
    requests.push({ method: request.method, path: url.pathname, patch })
    const slug = url.searchParams.get('where[slug][equals]')
    const id = slug ?? url.pathname.split('/').pop()
    let doc = docs.get(id) ?? { id, slug: id, garmentFit: '' }
    if (request.method === 'PATCH') doc = store(doc, patch)
    docs.set(id, doc)
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(slug ? { docs: [doc] } : doc))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { CMS_ORIGIN: _origin, CMS_URL: _url, ...env } = process.env
  const child = spawn(process.execPath, [SCRIPT, ...args], {
    env: {
      ...env,
      CMS_API_BASE: `http://127.0.0.1:${server.address().port}`,
      CMS_API_KEY: 'pretend-key',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  const status = await new Promise((resolve) => child.on('close', resolve))
  server.close()
  return { status, stderr, requests }
}

for (const args of [
  ['--apply'],
  ['--apply', '--only'],
  ['--only', '--apply'],
  ['--apply', '--only', ','],
  ['--apply', '--only', 'nope'],
  ['--apply', '--only', 'r-avn,nope'],
]) {
  test(`${args.join(' ')} is refused before any request`, async () => {
    const { status, stderr, requests } = await run(args)
    assert.deepEqual(requests, [])
    assert.equal(status, 2)
    assert.match(stderr, /--only/)
  })
}

// Also the control for the tests above: the pretend CMS does hear a write that is allowed.
test('a write touches the named garments only, and only the two text fields', async () => {
  const { status, requests } = await run(['--apply', '--only', 'r-avn,r-tt'])
  assert.equal(status, 0)
  const writes = requests.filter((r) => r.method !== 'GET')
  assert.deepEqual(
    writes.map((r) => [r.method, r.path, Object.keys(r.patch).sort()]),
    ['r-avn', 'r-tt'].map((slug) => [
      'PATCH',
      `/api/products/${slug}`,
      ['customisationIntro', 'customisationSteps'],
    ]),
  )
})

// The 4 Sep 2026 run lost ten of eleven intros behind a 200 and still reported success.
for (const [fault, spoil] of [
  ['drops the intro', (kept) => ({ ...kept, customisationIntro: null })],
  ['drops the steps', (kept) => ({ ...kept, customisationSteps: [] })],
  ...['title', 'body'].map((part) => [
    `keeps another step ${part}`,
    (kept) => ({
      ...kept,
      customisationSteps: kept.customisationSteps.map((s) => ({ ...s, [part]: 'old words' })),
    }),
  ]),
]) {
  test(`a CMS that ${fault} is a failure, not a success`, async () => {
    const { status } = await run(['--apply', '--only', 'r-avn'], (doc, patch) =>
      spoil({ ...doc, ...patch }),
    )
    assert.equal(status, 1)
  })
}
