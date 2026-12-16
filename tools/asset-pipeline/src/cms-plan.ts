import {
  assertSafeBase,
  CMS_PRODUCTION_BASE,
  resolveCmsBase,
  resolveCmsKey,
} from '../../../scripts/cms-client.mjs'

export interface CmsPlan {
  productCode: string
  colours: { displayName: string; slug: string; variantId: string }[]
  variantIds: string[]
}

export interface FetchCmsPlanOptions {
  env?: Record<string, string | undefined>
  argv?: readonly string[]
  note?: (message: string) => void
  fetchImpl?: typeof fetch
}

/**
 * Fetch a product's colour plan from the CMS.
 *
 * The CMS is the only place that knows what a product's colours are, so it is
 * what names the variants — rather than the operator retyping IDs at a terminal
 * and hoping they match, which is precisely how colour buttons used to end up
 * dead on the live page.
 *
 * Kept in its own module (imported only by `cli.ts` and tests) so the shrink
 * container — which copies `tools/asset-pipeline` without `scripts/` — never
 * loads `scripts/cms-client.mjs`.
 */
export async function fetchCmsPlan(
  productSlug: string,
  options: FetchCmsPlanOptions = {},
): Promise<CmsPlan> {
  const base = resolveCmsBase({
    fallback: CMS_PRODUCTION_BASE,
    ...(options.env !== undefined ? { env: options.env } : {}),
    ...(options.argv !== undefined ? { argv: options.argv } : {}),
    ...(options.note !== undefined ? { note: options.note } : {}),
  })
  assertSafeBase(base)

  const apiKey = resolveCmsKey({
    base,
    ...(options.env !== undefined ? { env: options.env } : {}),
    ...(options.note !== undefined ? { note: options.note } : {}),
  })
  if (!apiKey) {
    throw new Error(
      'CMS_API_KEY is not set, so --from-cms cannot read the colour names.\n' +
        '  Create an API key on an editor user in the CMS, then:\n' +
        '    export CMS_API_KEY=...\n' +
        `  (Set CMS_API_BASE too if you are not pointing at ${CMS_PRODUCTION_BASE}; CMS_URL is a deprecated fallback.)`,
    )
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const url = `${base}/api/pipeline/plan/${encodeURIComponent(productSlug)}`
  let res: Response
  try {
    res = await fetchImpl(url, {
      headers: { Authorization: `users API-Key ${apiKey}`, accept: 'application/json' },
    })
  } catch (error: unknown) {
    const raw = error instanceof Error ? error.message : String(error)
    const safe = raw.split(apiKey).join('[redacted]')
    throw new Error(`Could not reach the CMS at ${base}: ${safe}`)
  }

  if (res.status === 401) {
    throw new Error(
      'The CMS rejected CMS_API_KEY. Check the key belongs to an admin or editor user.',
    )
  }
  if (res.status === 404) {
    throw new Error(`No product at ${base} has the web address word "${productSlug}".`)
  }
  if (!res.ok) {
    throw new Error(`The CMS returned ${res.status} for ${url}.`)
  }

  const plan = (await res.json()) as CmsPlan
  if (!plan?.variantIds?.length) {
    throw new Error(
      `Product "${productSlug}" has no colours switched on in the CMS, so there is nothing to merge.\n` +
        "  Add them on the product's Colours tab first.",
    )
  }
  return plan
}
