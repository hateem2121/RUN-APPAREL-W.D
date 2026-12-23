/**
 * The decisions behind scripts/smoke-live-copy.mjs, kept free of network and process state
 * so apps/cms/src/liveCopy.test.ts can prove each one both ways.
 */
import {
  findBritishSpellings,
  findBuzzwords,
  findEmoji,
  findPlaceholders,
  GARMENT_TERMS,
} from './copy-rules.mjs'

/** `<title>` and `<meta name="description">` from served HTML; '' when absent. */
export function readHead(html) {
  const title = html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? ''
  const description =
    html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1]?.trim() ?? ''
  return { title, description }
}

/**
 * Every page's title and description must exist, differ from every other page's, and differ
 * from the static shell's — the shell is what a crawler got from the edge cache on
 * 2026-09-10, on two pages, while the per-garment rewrite worked everywhere else.
 */
export function headProblems(pages, shell) {
  const problems = []
  const seen = { title: new Map(), description: new Map() }
  for (const page of pages) {
    for (const key of ['title', 'description']) {
      const value = page[key]
      if (!value) {
        problems.push(`${page.url}: empty ${key}`)
        continue
      }
      if (value === shell[key]) problems.push(`${page.url}: ${key} is the generic shell's`)
      const first = seen[key].get(value)
      if (first) problems.push(`${page.url}: same ${key} as ${first}`)
      else seen[key].set(value, page.url)
    }
  }
  return problems
}

const PLAIN_FIELDS = [
  'productName',
  'fabricComposition',
  'gsm',
  'garmentFit',
  'shortDescription',
  'retiredMessage',
]

/** Each fibre's names, English and Russian (by the stem), so both languages state the same facts. */
const FIBRES = {
  nylon: 'nylon|polyamide|нейлон|полиамид',
  polyester: 'polyester|полиэстер|полиэфир',
  spandex: 'spandex|elastane|спандекс|эластан',
  cotton: 'cotton|хлоп',
  leather: 'leather|кож',
  neoprene: 'polychloroprene|neoprene|полихлоропрен|неопрен',
}
/** A share and its fibre, with up to three words between ("100% textured woven polyester"). */
const SHARE = new RegExp(
  `(\\d+)% ((?:[a-zа-яё-]+ ){0,3}?)(${Object.values(FIBRES).join('|')})`,
  'g',
)
/** A word that promises more than the fibre's name does. */
const CLAIMS = { recycled: /recycled|переработанн/, organic: /organic|органическ/ }

/** Each share of a fibre ("90% nylon", "100% recycled polyester") and each weight a text states. */
function statedFabric(text) {
  const plain = text
    .toLowerCase()
    .replaceAll('–', '-')
    .replace(/(\d+) (?:to|and|до|и) (?=\d+ ?(?:gsm|g\/m|г\/м))/g, '$1-')
  const shares = [...plain.matchAll(SHARE)].map(([, share, words, name]) => {
    const fibre = Object.keys(FIBRES).find((key) => FIBRES[key].split('|').includes(name))
    const claim = Object.keys(CLAIMS).find((key) => CLAIMS[key].test(words))
    return `${share}% ${claim ? `${claim} ` : ''}${fibre}`
  })
  const weights = [...plain.matchAll(/\d+(?:-\d+)?(?= ?(?:gsm|g\/m|г\/м))/g)].map(
    ([w]) => `${w} GSM`,
  )
  return [...shares, ...weights]
}

/**
 * What a text says about the fabric that the garment's own Fabric line does not say.
 *
 * WHY (23 Dec 2026). Three live garments named two fabrics on one page: R-CVN's Fabric line said
 * "100% Polyester, 140–180 GSM" and its second build step "90% nylon / 10% spandex … 160–240 GSM",
 * in English and Russian. Somebody had corrected the line in the CMS, and nothing read the two
 * together. A file cannot see that, so this runs on what the live CMS serves.
 *
 * A text may say LESS than the line ("100% polyester" under "100% Recycled Polyester"), never more:
 * "recycled" or "organic" over a line without the word is a claim nothing on the page supports. A
 * fibre named without its share is not read.
 */
export function otherFabric(text, { fabricComposition, gsm }) {
  const line = statedFabric(`${fabricComposition ?? ''} ${gsm ?? ''}`)
  const own = [...line, ...line.map((fact) => fact.replace(/% (?:recycled|organic) /, '% '))]
  return statedFabric(text).filter((fact) => !own.includes(fact))
}

/**
 * The CMS-authored text of one `GET /api/public/viewer/<slug>` payload, against the copy
 * rules. Garment text may say "seamless" and mean the knitting method (GARMENT_TERMS).
 */
export function payloadCopyProblems(slug, payload) {
  const product = payload?.product ?? {}
  const texts = PLAIN_FIELDS.map((key) => [key, String(product[key] ?? '')])
  for (const [i, feature] of (product.performanceFeatures ?? []).entries()) {
    texts.push([`performanceFeatures[${i}]`, String(feature)])
  }
  texts.push([
    'customisationIntroHtml',
    String(product.customisationIntroHtml ?? '').replace(/<[^>]+>/g, ' '),
  ])
  for (const [i, step] of (product.customisationSteps ?? []).entries()) {
    texts.push([`customisationSteps[${i}].title`, String(step.title ?? '')])
    texts.push([`customisationSteps[${i}].body`, String(step.body ?? '')])
  }
  for (const [i, colourway] of (payload?.colourways ?? []).entries()) {
    texts.push([`colourways[${i}].displayName`, String(colourway.displayName ?? '')])
    texts.push([`colourways[${i}].altText`, String(colourway.altText ?? '')])
  }

  const problems = []
  for (const [field, text] of texts) {
    for (const word of findBritishSpellings(text))
      problems.push(`${slug} ${field}: British spelling "${word}"`)
    for (const word of findBuzzwords(text, { allow: GARMENT_TERMS }))
      problems.push(`${slug} ${field}: buzzword "${word}"`)
    for (const mark of findEmoji(text)) problems.push(`${slug} ${field}: emoji ${mark}`)
    for (const mark of findPlaceholders(text))
      problems.push(`${slug} ${field}: placeholder "${mark}"`)
  }
  // Every sentence about the garment, in both languages, beside its Fabric line (`otherFabric`).
  const aboutTheFabric = [
    ...['shortDescription', 'customisationIntroHtml'].flatMap((key) => [
      [key, product[key]],
      [`${key}Ru`, product[`${key}Ru`]],
    ]),
    ...['customisationSteps', 'customisationStepsRu'].flatMap((key) =>
      (product[key] ?? []).map((step, i) => [`${key}[${i}].body`, step.body]),
    ),
  ]
  for (const [field, text] of aboutTheFabric) {
    for (const fact of otherFabric(String(text ?? ''), product))
      problems.push(`${slug} ${field}: "${fact}" is not on the garment's Fabric line`)
  }
  if (texts.every(([, text]) => !text.trim()))
    problems.push(`${slug}: the payload had no text at all`)
  return problems
}

/**
 * What a whole run means, as ONE decision in one place.
 *
 * ⚠️ PROBLEMS DECIDE FIRST. A refusal explains what could not be measured, never what was.
 * Until 2026-09-16 the runner asked about refusals first, using a single `refusedCount`
 * shared by the viewer-page loop and the CMS-payload loop: so a viewer that bot-blocked our
 * crawler user-agent (403 to a crawler from a datacentre IP is the most challengeable
 * request there is) left `pages` at 0 and `refusedCount` at 80, and the run threw away the
 * 23 genuine CMS findings it had already made and exited 0 saying "inconclusive". The
 * negative control could not catch it: that run had no refusals at all.
 *
 * `refusedCount === -1` means the very first request was refused, so nothing was measured
 * and `problems` is necessarily empty.
 */
export function runVerdict({ problems = [], refusedCount = 0, pages = 0 }) {
  if (problems.length > 0) return 'problems'
  if (refusedCount === -1 || (pages === 0 && refusedCount > 0)) return 'inconclusive'
  return 'clean'
}

/**
 * Codes Node gives a request whose connection was cut or never made, as opposed to one the server
 * answered. A refused connection and a DNS hiccup are included: each is asked again by the loop,
 * and a host that stays unreachable still fails every attempt.
 */
const CUT_CONNECTION = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'EPIPE',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
])

/**
 * One attempt of the check, with a cut connection turned into a problem the attempt loop asks
 * again (uptime run 40414925189, 26 Oct 2026: every check passed, then `read ECONNRESET` crashed
 * the script and the run counted as an outage). `fetch` reports a cut connection as
 * `TypeError: fetch failed` (issue #285, 27 Oct); any other error is a bug and goes through.
 */
export async function attemptResult(check) {
  try {
    return await check()
  } catch (error) {
    const cut =
      (error instanceof TypeError && error.message === 'fetch failed') ||
      CUT_CONNECTION.has(error?.code)
    if (!cut) throw error
    return {
      problems: [`the connection dropped before every check ran: ${error.message}`],
      refusedCount: 0,
      pages: 0,
    }
  }
}
