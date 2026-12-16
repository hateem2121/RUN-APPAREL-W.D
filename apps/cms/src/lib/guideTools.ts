/**
 * The guides' three small tools (C6, owner approved every word on 6 Nov 2026): the sums and the
 * words, kept apart from the components so the draft's known answers are tested here, one by one.
 *
 * ⚠️ EXACT ARITHMETIC, ROUNDED ONCE, 5 UP. Every number is a fraction of two whole numbers (BigInt),
 * built from the digits typed and NIST's exact factors (Special Publication 811: 1 inch = 2.54 cm and
 * 1 foot = 0.3048 m exactly; 1 oz/yd² = 33.90575 g/m², NIST's rounded factor). Only the shown figure
 * is rounded, half up, as each tool says. Binary floating point cannot keep that promise:
 * `(0.0525).toFixed(3)` is "0.052" (re-measured for the draft, 6 Nov 2026), and the 50 × 30 × 35 cm
 * carton must show 0.053. `guideTools.test.ts` holds every row of the draft's tables.
 */

import {
  BALL_WORDS_RU,
  ballResultRu,
  CBM_WORDS_RU,
  cartonLinesRu,
  GSM_WORDS_RU,
  gsmResultRu,
  LESS_THAN_RU,
  measureErrorRu,
  toolHeadingRu,
  toolJumpLabelRu,
  YARN_SHORT_RU,
  YARN_WORDS_RU,
} from './guideTools.ru'
import type { Locale } from './locale'

type Fraction = { n: bigint; d: bigint }

/** "5,3" and "5.3" both read as 5.3; spaces at the ends are ignored. Null when not a number. */
export function readDecimal(raw: string): Fraction | null {
  const text = raw.trim()
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text)
  if (!match) return null
  const whole = match[1] as string
  const part = match[2] ?? ''
  return { n: BigInt(whole + part), d: 10n ** BigInt(part.length) }
}

const isZero = (f: Fraction) => f.n === 0n

/** The fraction rounded to `places` decimals, half up (for positive values), as a whole number. */
function roundedScaled(f: Fraction, places: number): bigint {
  const scale = 10n ** BigInt(places)
  return (2n * f.n * scale + f.d) / (2n * f.d)
}

/** A no-break space: Russian's thousands separator, as `Intl.NumberFormat('ru')` writes it. */
const NBSP = String.fromCharCode(0xa0)

/**
 * 1234567 at 2 places → "12,345.67": a point for decimals and a comma for thousands. In Russian
 * (2026-11-15) "12 345,67": a comma for decimals and a no-break space for thousands.
 */
function formatScaled(value: bigint, places: number, locale: Locale = 'en'): string {
  const digits = value.toString().padStart(places + 1, '0')
  const whole = digits.slice(0, digits.length - places)
  const [point, thousands] = locale === 'ru' ? [',', NBSP] : ['.', ',']
  const part = places > 0 ? `${point}${digits.slice(digits.length - places)}` : ''
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands)}${part}`
}

/** The number as typed, shown back with a point and thousands commas ("5,3" → "5.3"). */
function echo(f: Fraction, locale: Locale = 'en'): string {
  const places = f.d.toString().length - 1
  return formatScaled((f.n * 10n ** BigInt(places)) / f.d, places, locale)
}

const times = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.n, d: a.d * b.d })
const over = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d, d: a.d * b.n })

// ------------------------------------------------------------------ GSM to ounces converter

/** NIST SP 811, Appendix B.9: 1 oz/yd² = 33.90575 g/m². */
const GRAMS_PER_OUNCE_YARD: Fraction = { n: 3390575n, d: 100000n }

export type GsmUnit = 'gsm' | 'oz'

/** Shared secondary CTA copy shown at the bottom of every calculator panel (`GuideTools.tsx`). */
export const TOOL_CTA_WORDS = {
  quote: 'Request a quote',
} as const

export const GSM_WORDS = {
  heading: 'GSM to ounces converter',
  lead: 'Type a fabric weight in either unit to see it in the other.',
  legend: 'Convert from',
  units: {
    gsm: {
      choice: 'Grams per square meter (GSM)',
      label: 'Fabric weight (grams per square meter)',
      hint: 'For example, 180',
    },
    oz: {
      choice: 'Ounces per square yard (oz/yd²)',
      label: 'Fabric weight (ounces per square yard)',
      hint: 'For example, 5.3',
    },
  },
  notANumber: 'Type the fabric weight in digits, like 180 or 5.3.',
  notPositive: 'The fabric weight must be more than 0.',
  rounding:
    'Ounces are rounded to two decimal places and grams to one (5 rounds up), so a result can differ slightly from the table above.',
  credit:
    'Converter by the RUN APPAREL Content Team, using NIST’s rounded factor: 1 ounce per square yard = 33.90575 grams per square meter (Special Publication 811, Appendix B.9).',
} as const

export type ToolAnswer =
  | { result: string; error?: undefined }
  | { result?: undefined; error: string }
  | null

/** The converter's answer for what is typed: a sentence, an error, or nothing (an empty box). */
export function convertWeight(raw: string, from: GsmUnit, locale: Locale = 'en'): ToolAnswer {
  const words = locale === 'ru' ? GSM_WORDS_RU : GSM_WORDS
  if (raw.trim() === '') return null
  if (/^\s*-/.test(raw)) return { error: words.notPositive }
  const value = readDecimal(raw)
  if (!value) return { error: words.notANumber }
  if (isZero(value)) return { error: words.notPositive }
  if (from === 'gsm') {
    const ounces = formatScaled(roundedScaled(over(value, GRAMS_PER_OUNCE_YARD), 2), 2, locale)
    if (locale === 'ru') return { result: gsmResultRu('gsm', echo(value, locale), ounces) }
    return { result: `${echo(value)} GSM is ${ounces} ounces per square yard.` }
  }
  const grams = formatScaled(roundedScaled(times(value, GRAMS_PER_OUNCE_YARD), 1), 1, locale)
  if (locale === 'ru') return { result: gsmResultRu('oz', echo(value, locale), grams) }
  return { result: `${echo(value)} ounces per square yard is ${grams} GSM.` }
}

// ------------------------------------------------------------------ carton volume (CBM) calculator

export type CartonUnit = 'cm' | 'in'
export type Measure = 'length' | 'width' | 'height'
export const MEASURES: readonly Measure[] = ['length', 'width', 'height']

export const CBM_WORDS = {
  heading: 'Carton volume (CBM) calculator',
  lead: 'Measure the outside of one packed carton, then enter its size and how many cartons there are.',
  legend: 'Measured in',
  units: { cm: 'Centimeters', in: 'Inches' },
  measureLabel: (measure: Measure, unit: CartonUnit) =>
    `${measure[0]?.toUpperCase()}${measure.slice(1)}, in ${unit === 'cm' ? 'centimeters' : 'inches'}`,
  countLabel: 'Number of cartons',
  countHint: 'A whole number, such as 10',
  countError: 'The number of cartons must be a whole number, 1 or more.',
  rounding:
    'Cubic meters are rounded to three decimal places and cubic feet to two (5 rounds up). The total is worked out before rounding.',
  closing: 'Your packing list states each carton’s size and the total CBM.',
  credit:
    'Calculator: RUN APPAREL Content Team. It takes an inch as exactly 2.54 centimeters and a foot as exactly 0.3048 meters, as NIST’s Special Publication 811 states.',
} as const

/** "the length", "the length and width", "the length, width and height". */
function named(measures: readonly Measure[]): string {
  if (measures.length === 1) return `the ${measures[0]}`
  const last = measures[measures.length - 1]
  return `the ${measures.slice(0, -1).join(', ')} and ${last}`
}

export function measureError(wrong: readonly Measure[], locale: Locale = 'en'): string {
  if (locale === 'ru') return measureErrorRu(wrong)
  return `Check ${named(wrong)}. Measurements are numbers above 0, like 60 or 40.5.`
}

const CM3_PER_M3: Fraction = { n: 1000000n, d: 1n }
/** 1 in³ = 16.387064 cm³, exact (1 in = 2.54 cm). */
const CM3_PER_IN3: Fraction = { n: 16387064n, d: 1000000n }
/** 1 ft³ = 0.028316846592 m³, exact (1 ft = 0.3048 m). */
const M3_PER_FT3: Fraction = { n: 28316846592n, d: 1000000000000n }

function volumeLine(m3: Fraction, locale: Locale = 'en'): { meters: string; feet: string } {
  const meters = roundedScaled(m3, 3)
  const feet = roundedScaled(over(m3, M3_PER_FT3), 2)
  const less = locale === 'ru' ? LESS_THAN_RU : 'less than'
  return {
    meters:
      meters === 0n ? `${less} ${formatScaled(1n, 3, locale)}` : formatScaled(meters, 3, locale),
    feet: feet === 0n ? `${less} ${formatScaled(1n, 2, locale)}` : formatScaled(feet, 2, locale),
  }
}

export type CartonAnswer = {
  /** One message for the measurements, naming every one in error. */
  measureError?: string
  /** The measurements in error, each marked on its own box. */
  wrong?: readonly Measure[]
  countError?: string
  lines: string[]
}

/**
 * The calculator's answer. A box left empty is neither a result nor an error ("no error until a
 * value is typed"); a result shows only when all four boxes are filled and right.
 */
export function cartonVolume(
  values: Record<Measure, string>,
  count: string,
  unit: CartonUnit,
  locale: Locale = 'en',
): CartonAnswer {
  const wrong: Measure[] = []
  const read: Partial<Record<Measure, Fraction>> = {}
  for (const measure of MEASURES) {
    const raw = values[measure]
    if (raw.trim() === '') continue
    const value = /^\s*-/.test(raw) ? null : readDecimal(raw)
    if (!value || isZero(value)) wrong.push(measure)
    else read[measure] = value
  }
  const countText = count.trim()
  const countOk = /^\d+$/.test(countText) && BigInt(countText) >= 1n
  const answer: CartonAnswer = { lines: [] }
  if (wrong.length > 0) {
    answer.measureError = measureError(wrong, locale)
    answer.wrong = wrong
  }
  if (countText !== '' && !countOk)
    answer.countError = (locale === 'ru' ? CBM_WORDS_RU : CBM_WORDS).countError
  const { length, width, height } = read
  if (!length || !width || !height || !countOk || wrong.length > 0) return answer

  const product = times(times(length, width), height)
  const perCarton =
    unit === 'cm' ? over(product, CM3_PER_M3) : over(times(product, CM3_PER_IN3), CM3_PER_M3)
  const one = volumeLine(perCarton, locale)
  const cartons = BigInt(countText)
  if (locale === 'ru') {
    const all =
      cartons >= 2n
        ? {
            count: cartons,
            shown: formatScaled(cartons, 0, locale),
            ...volumeLine(times(perCarton, { n: cartons, d: 1n }), locale),
          }
        : null
    answer.lines.push(...cartonLinesRu(one, all))
    return answer
  }
  answer.lines.push(`One carton: ${one.meters} cubic meters (CBM), or ${one.feet} cubic feet.`)
  if (cartons >= 2n) {
    // The total from the exact volume, rounded once (NIST: round only the final quantity).
    const all = volumeLine(times(perCarton, { n: cartons, d: 1n }))
    answer.lines.push(
      `All ${formatScaled(cartons, 0)} cartons: ${all.meters} cubic meters, or ${all.feet} cubic feet.`,
    )
  }
  return answer
}

// ------------------------------------------------------------------ yarn count converter

/*
 * The yarn guide's converter (2026-12-04, owner approved adding it that day: Search Console showed
 * 236 impressions and 0 clicks in 90 days for searches such as "convert tex to denier"). Every unit
 * goes through tex, in exact fractions, and only the shown figure is rounded.
 *
 * SOURCES, each read on 2026-12-04:
 * - ASTM D2260-03(2013), Table 1, on ASTM's own page https://store.astm.org/d2260-03r13.html :
 *   tex is g per 1000 m; denier g per 9000 m, so den = 9 × tex; decitex = tex × 10; cotton count is
 *   840 yd lengths per lb; metric count is 1000 m per kg; "1 yard = 0.9144 m, exactly, and 1 lb
 *   (avoirdupois) = 0.453 592 37 kg, exactly"; worked example "30 tex is 590.54 divided by 30, or
 *   19.7 cotton count". The active edition is D2260-24 (https://store.astm.org/d2260-24.html); its
 *   page shows the same scope but not the table, which is sold. Its factors cannot differ: they
 *   follow from the definitions above and the exact yard and pound.
 * - NIST Special Publication 811, Appendix B.8,
 *   https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8 :
 *   tex = 1.0 E-06 kg/m, denier = 1.111 111 E-04 g/m (1/9000), yard = 9.144 E-01 m.
 * ISO 1144 (the Tex System), which the guide also cites, was not re-read: iso.org answered 403.
 */

export type YarnUnit = 'tex' | 'dtex' | 'denier' | 'ne' | 'nm'
export const YARN_UNITS: readonly YarnUnit[] = ['tex', 'dtex', 'denier', 'ne', 'nm']

/**
 * Tex × cotton count, exactly: one pound (453.59237 g) over 840 yards (768.096 m), per 1000 m,
 * = 453592370 / 768096 ≈ 590.5412. ASTM's example rounds it to 590.54; the guide's text to 590.5.
 */
const TEX_TIMES_NE: Fraction = { n: 453592370n, d: 768096n }
/** Tex × metric count: a tex is grams per 1000 m, a metric count meters per gram. */
const TEX_TIMES_NM: Fraction = { n: 1000n, d: 1n }

/** Decimals shown for each unit: tex to two (2.22, as the guide's denier table), the rest to one. */
const YARN_PLACES: Readonly<Record<YarnUnit, number>> = {
  tex: 2,
  dtex: 1,
  denier: 1,
  ne: 1,
  nm: 1,
}

/** The yarn's tex for a count typed in any unit. Ne and Nm are indirect: a bigger number is finer. */
function yarnToTex(value: Fraction, from: YarnUnit): Fraction {
  if (from === 'tex') return value
  if (from === 'dtex') return over(value, { n: 10n, d: 1n })
  if (from === 'denier') return over(value, { n: 9n, d: 1n })
  if (from === 'ne') return over(TEX_TIMES_NE, value)
  return over(TEX_TIMES_NM, value)
}

function texToYarn(tex: Fraction, to: YarnUnit): Fraction {
  if (to === 'tex') return tex
  if (to === 'dtex') return times(tex, { n: 10n, d: 1n })
  if (to === 'denier') return times(tex, { n: 9n, d: 1n })
  if (to === 'ne') return over(TEX_TIMES_NE, tex)
  return over(TEX_TIMES_NM, tex)
}

/** The short name after a figure: the same in English and Russian for Ne and Nm. */
const YARN_SHORT: Readonly<Record<YarnUnit, string>> = {
  tex: 'tex',
  dtex: 'dtex',
  denier: 'denier',
  ne: 'Ne',
  nm: 'Nm',
}

export const YARN_WORDS = {
  heading: 'Yarn count converter',
  lead: 'Type a yarn count in one unit to see it in the other four.',
  legend: 'Convert from',
  units: {
    tex: {
      choice: 'Tex',
      label: 'Yarn count in tex',
      hint: 'For example, 20',
    },
    dtex: {
      choice: 'Decitex (dtex)',
      label: 'Yarn count in decitex',
      hint: 'For example, 167',
    },
    denier: {
      choice: 'Denier',
      label: 'Yarn count in denier',
      hint: 'For example, 150',
    },
    ne: {
      choice: 'Cotton count (Ne)',
      label: 'Yarn count in Ne',
      hint: 'For example, 30',
    },
    nm: {
      choice: 'Metric count (Nm), kilometers per kilogram',
      label: 'Yarn count in Nm',
      hint: 'For example, 50',
    },
  },
  notANumber: 'Type the yarn count in digits, like 30 or 16.7.',
  notPositive: 'The yarn count must be more than 0.',
  rounding:
    'Tex is rounded to two decimal places and the other units to one (5 rounds up), so a result can differ slightly from the tables above.',
  credit:
    'Converter by the RUN APPAREL Content Team. It works in exact fractions from the definitions in ASTM D2260, Table 1, with the yard and the pound that standard takes as exact (the pound as 0.45359237 kilograms). NIST’s Special Publication 811, Appendix B.8, gives the same tex, denier and yard.',
} as const satisfies {
  units: Record<YarnUnit, { choice: string; label: string; hint: string }>
  [key: string]: unknown
}

/** One converted figure with its unit, or "less than 0.01 tex" when it would round to nothing. */
function yarnFigure(value: Fraction, unit: YarnUnit, locale: Locale): string {
  const places = YARN_PLACES[unit]
  const scaled = roundedScaled(value, places)
  const shown =
    scaled === 0n
      ? `${locale === 'ru' ? LESS_THAN_RU : 'less than'} ${formatScaled(1n, places, locale)}`
      : formatScaled(scaled, places, locale)
  const name = locale === 'ru' ? YARN_SHORT_RU[unit] : YARN_SHORT[unit]
  return `${shown} ${name}`
}

/**
 * The converter's answer: "20 Ne is 29.53 tex, 295.3 dtex, 265.7 denier and 33.9 Nm.", an error,
 * or nothing for an empty box. The four other units, always in the order of `YARN_UNITS`.
 */
export function convertYarn(raw: string, from: YarnUnit, locale: Locale = 'en'): ToolAnswer {
  const words = locale === 'ru' ? YARN_WORDS_RU : YARN_WORDS
  if (raw.trim() === '') return null
  if (/^\s*-/.test(raw)) return { error: words.notPositive }
  const value = readDecimal(raw)
  if (!value) return { error: words.notANumber }
  if (isZero(value)) return { error: words.notPositive }
  const tex = yarnToTex(value, from)
  const figures = YARN_UNITS.filter((unit) => unit !== from).map((unit) =>
    yarnFigure(texToYarn(tex, unit), unit, locale),
  )
  const typed = `${echo(value, locale)} ${locale === 'ru' ? YARN_SHORT_RU[from] : YARN_SHORT[from]}`
  const listed = `${figures.slice(0, -1).join(', ')} ${locale === 'ru' ? 'и' : 'and'} ${figures[figures.length - 1]}`
  return { result: locale === 'ru' ? `${typed} — это ${listed}.` : `${typed} is ${listed}.` }
}

// ------------------------------------------------------------------ ball size for an age group

export type BallCountry = 'england' | 'us'

/**
 * ONE list for the ball guide's table AND the lookup, so the two can never disagree (the draft's
 * drift guard). England: The FA's FutureFit table, Under 7 to Under 16. United States: US Youth
 * Soccer's Rule 303, 6 and under to 19 and under (the owner approved the US rows, 6 Nov 2026).
 */
export const BALL_SIZES: Readonly<
  Record<BallCountry, readonly { group: string; size: 3 | 4 | 5 }[]>
> = {
  england: [
    { group: 'Under 7 (Year 2)', size: 3 },
    { group: 'Under 8 (Year 3)', size: 3 },
    { group: 'Under 9 (Year 4)', size: 3 },
    { group: 'Under 10 (Year 5)', size: 3 },
    { group: 'Under 11 (Year 6)', size: 3 },
    { group: 'Under 12 (Year 7)', size: 4 },
    { group: 'Under 13 (Year 8)', size: 4 },
    { group: 'Under 14 (Year 9)', size: 5 },
    { group: 'Under 15 (Year 10)', size: 5 },
    { group: 'Under 16 (Year 11)', size: 5 },
  ],
  us: [
    { group: '6 and under', size: 3 },
    { group: '8 and under', size: 3 },
    { group: '10 and under', size: 4 },
    { group: '11 and under', size: 4 },
    { group: '12 and under', size: 4 },
    { group: '13 and under', size: 5 },
    { group: '14 and under', size: 5 },
    { group: '15 and under', size: 5 },
    { group: '16 and under', size: 5 },
    { group: '17 and under', size: 5 },
    { group: '18 and under', size: 5 },
    { group: '19 and under', size: 5 },
  ],
}

export const BALL_WORDS = {
  heading: 'Ball size for an age group',
  lead: 'Choose where you play, then the age group your league uses.',
  legend: 'Where you play',
  countries: { england: 'England', us: 'United States' },
  listLabel: {
    england: 'Age group, as The FA names it',
    us: 'Age group, as US Youth Soccer names it',
  },
  firstLine: 'Choose an age group',
  source: { england: 'The FA’s FutureFit table', us: 'US Youth Soccer, Rule 303' },
  range:
    'The FA’s table runs from Under 7 to Under 16. US Youth Soccer’s rule starts at 6 and under and ends at 19 and under, except where US Youth Soccer or a state association provides otherwise.',
  credit:
    'Lookup: RUN APPAREL Content Team. Sources: The FA’s FutureFit table; US Youth Soccer’s Rule 303.',
} as const

/**
 * Localized heading for an embedded guide tool, matching `WebApplication` JSON-LD in
 * `structuredData.ts` so hero links, TOC entries and structured data cannot drift.
 */
export function toolHeading(
  tool: 'gsm-converter' | 'cbm-calculator' | 'ball-size-lookup' | 'yarn-count-converter',
  locale: Locale = 'en',
): string {
  if (locale === 'ru') return toolHeadingRu(tool)
  if (tool === 'gsm-converter') return GSM_WORDS.heading
  if (tool === 'cbm-calculator') return CBM_WORDS.heading
  if (tool === 'ball-size-lookup') return BALL_WORDS.heading
  return YARN_WORDS.heading
}

/** Localized hero jump-link copy for an embedded guide tool. */
export function toolJumpLabel(
  tool: 'gsm-converter' | 'cbm-calculator' | 'ball-size-lookup' | 'yarn-count-converter',
  locale: Locale = 'en',
): string {
  if (locale === 'ru') return toolJumpLabelRu(tool)
  return `Jump to the ${toolHeading(tool, 'en')}`
}

/**
 * Every fixed word a tool shows (not its results), for the guides' word checks: `guides.test.ts`
 * holds them to the site's refused words and to "nothing said twice on one page".
 */
export function toolWords(
  tool: 'gsm-converter' | 'cbm-calculator' | 'ball-size-lookup' | 'yarn-count-converter',
  locale: Locale = 'en',
): string[] {
  const GSM = locale === 'ru' ? GSM_WORDS_RU : GSM_WORDS
  const CBM = locale === 'ru' ? CBM_WORDS_RU : CBM_WORDS
  const BALL = locale === 'ru' ? BALL_WORDS_RU : BALL_WORDS
  const YARN = locale === 'ru' ? YARN_WORDS_RU : YARN_WORDS
  if (tool === 'gsm-converter' || tool === 'yarn-count-converter') {
    const { units, ...rest } = tool === 'gsm-converter' ? GSM : YARN
    return [
      ...Object.values<string>(rest),
      ...Object.values<Record<string, string>>(units).flatMap((u) => Object.values<string>(u)),
    ]
  }
  if (tool === 'cbm-calculator') {
    return [
      CBM.heading,
      CBM.lead,
      CBM.legend,
      ...Object.values(CBM.units),
      ...MEASURES.flatMap((m) => [CBM.measureLabel(m, 'cm'), CBM.measureLabel(m, 'in')]),
      CBM.countLabel,
      CBM.countHint,
      CBM.countError,
      measureError(['length'], locale),
      CBM.rounding,
      CBM.closing,
      CBM.credit,
    ]
  }
  return [
    BALL.heading,
    BALL.lead,
    BALL.legend,
    ...Object.values(BALL.countries),
    ...Object.values(BALL.listLabel),
    BALL.firstLine,
    BALL.range,
    BALL.credit,
  ]
}

/** "Under 9 (Year 4): size 3 (The FA’s FutureFit table)." — or null for no choice yet. */
export function ballSize(
  country: BallCountry,
  group: string,
  locale: Locale = 'en',
): string | null {
  const row = BALL_SIZES[country].find((entry) => entry.group === group)
  if (!row) return null
  if (locale === 'ru') return ballResultRu(country, row.group, row.size)
  return `${row.group}: size ${row.size} (${BALL_WORDS.source[country]}).`
}

/**
 * The ball guide's table cell for one size and one country, from the same list: "Under 7 to Under
 * 11", "6 and under and 8 and under", "13 and under to 19 and under". `guides.test.ts` holds the
 * live table to these.
 */
export function ballSizeRange(country: BallCountry, size: 3 | 4 | 5): string {
  const groups = BALL_SIZES[country].filter((entry) => entry.size === size).map((e) => e.group)
  if (groups.length === 0) return ''
  const first = groups[0] as string
  const last = groups[groups.length - 1] as string
  const short = (group: string) => group.replace(/\s*\(Year \d+\)$/, '')
  if (groups.length === 1) return short(first)
  if (groups.length === 2) return `${short(first)} and ${short(last)}`
  return `${short(first)} to ${short(last)}`
}
